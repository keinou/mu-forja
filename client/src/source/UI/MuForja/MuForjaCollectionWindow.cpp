#include "stdafx.h"
#include "UI/MuForja/MuForjaCollectionWindow.h"
#include "Network/Server/WSclient.h"

#include "Core/Utilities/StringUtils.h"
#include "Engine/Object/ZzzCharacter.h"
#include "Engine/Object/ZzzInterface.h"
#include "UI/Core/WindowSystem.h"
#include "UI/Inventory/MyInventory.h"
#include "UI/Inventory/InventoryCtrl.h"
#include "UI/RmlBridge/RmlPointer.h"
#include "UI/RmlBridge/RmlElementBox.h"
#include "Engine/Object/ZzzInventory.h"
#include "Scenes/SceneCore.h"

#include <RmlUi/Core/DataModelHandle.h>
#include <RmlUi/Core/Element.h>
#include <RmlUi/Core/ElementDocument.h>

#include <algorithm>
#include <cmath>
#include <cstdio>
#include <sstream>

using namespace mu::ui::window;
using namespace mu::ui::window::collection_data;

namespace
{
CMuForjaCollectionWindow* g_CollectionInstance = nullptr;
constexpr int kPageSize = 12;

std::vector<std::string> SplitPipe(const std::string& s)
{
    std::vector<std::string> out;
    std::stringstream ss(s);
    std::string item;
    while (std::getline(ss, item, '|'))
        out.push_back(item);
    return out;
}

const char* TierName(int tier)
{
    switch (tier)
    {
    case 0: return "Base";
    case 1: return "+9";
    case 2: return "+13";
    case 3: return "Excellent";
    case 4: return "Ancient";
    default: return "Não registrado";
    }
}

const char* TierShort(int tier)
{
    switch (tier)
    {
    case 0: return "Base";
    case 1: return "+9";
    case 2: return "+13";
    case 3: return "Exc";
    case 4: return "Anc";
    default: return "";
    }
}

const char* TierCssClass(int tier)
{
    switch (tier)
    {
    case 0: return "tier-base";
    case 1: return "tier-p9";
    case 2: return "tier-p13";
    case 3: return "tier-exc";
    case 4: return "tier-anc";
    default: return "tier-none";
    }
}

float TierMult(int tier)
{
    static constexpr float kMult[5] = { 1.0f, 1.5f, 2.0f, 2.5f, 3.0f };
    if (tier < 0) return 0.0f;
    if (tier > 4) return kMult[4];
    return kMult[tier];
}

int ComputeItemTierLocal(int itemLevel, bool isExc, bool isAnc, int maxTier)
{
    int t = 0;
    if (isAnc) t = 4;
    else if (isExc) t = 3;
    else if (itemLevel >= 13) t = 2;
    else if (itemLevel >= 9) t = 1;
    else t = 0;
    return std::min(t, maxTier);
}

std::string FormatEntryBonus(const EntryDef& e, int tier)
{
    const float v = e.weight * TierMult(tier);
    char buf[64];
    if (e.kind == 0)
        std::snprintf(buf, sizeof(buf), "+%.2f Dano", v);
    else if (e.kind == 5)
        std::snprintf(buf, sizeof(buf), "+%.1f HP", v * 5.0f);
    else
        std::snprintf(buf, sizeof(buf), "+%.2f Def", v);
    return buf;
}

const EntryDef* FindEntryById(int id)
{
    if (id < 1 || id > kEntryCount) return nullptr;
    return &kEntries[id - 1];
}

std::string TruncateLabel(const char* s, size_t maxLen)
{
    std::string out(s ? s : "");
    if (out.size() > maxLen)
        out = out.substr(0, maxLen - 1) + ".";
    return out;
}
} // namespace

bool mu::ui::window::HandleCollectionTelemetryMessage(const wchar_t* wideText)
{
    if (!wideText || !wideText[0]) return false;
    std::string utf8 = StringUtils::WideToNarrow(wideText);
    if (utf8.rfind("000000000", 0) == 0)
        utf8.erase(0, 9);
    if (utf8.rfind("@@CL|", 0) != 0)
        return false;
    if (g_CollectionInstance)
        g_CollectionInstance->OnServerMessage(utf8);
    return true;
}

CMuForjaCollectionWindow::CMuForjaCollectionWindow()
{
    g_CollectionInstance = this;
    m_EntryState.fill(0);
    m_VisibleItemTypes.fill(-1);
}

CMuForjaCollectionWindow::~CMuForjaCollectionWindow()
{
    Release();
    if (g_CollectionInstance == this)
        g_CollectionInstance = nullptr;
}

bool CMuForjaCollectionWindow::Create(CManager* pNewUIMng)
{
    if (!pNewUIMng) return false;
    m_pNewUIMng = pNewUIMng;
    m_pNewUIMng->AddUIObj(INTERFACE_MUFORJA_COLLECTION, this);
    Show(false);
    return true;
}

void CMuForjaCollectionWindow::Release()
{
    if (m_pNewUIMng)
    {
        m_pNewUIMng->RemoveUIObj(INTERFACE_MUFORJA_COLLECTION);
        m_pNewUIMng = nullptr;
    }
    m_ItemTarget.Sync(nullptr, false);
    m_View.Release();
}

void CMuForjaCollectionWindow::Show(bool bShow)
{
    CObject::Show(bShow);
    if (bShow)
    {
        auto& model = m_View.GetModel();
        model.confirm_open = false;
        if (!m_Synced)
        {
            m_AwaitingSync = true;
            m_SyncRequestedAt = WorldTime;
            model.status_warn = false;
            model.status_text = "Carregando a Coleção da Forja...";
        }
        SendCommand("/colecao sync");
        RebuildView();
    }
    SyncVisibility();
}

void CMuForjaCollectionWindow::Toggle()
{
    Show(!IsVisible());
}

void CMuForjaCollectionWindow::SyncVisibility()
{
    if (IsVisible())
    {
        m_View.Ensure();
        if (auto* doc = m_View.Document(); doc && !m_DocShown)
        {
            doc->Show();
            m_DocShown = true;
        }
        RebuildView();
    }
    else if (m_DocShown)
    {
        if (auto* doc = m_View.Document()) doc->Hide();
        m_DocShown = false;
    }
    Rml::ElementDocument* doc = m_View.Document();
    m_ItemTarget.Sync(doc ? doc->GetElementById("cl_item_view") : nullptr, IsVisible());
}

void CMuForjaCollectionWindow::OnServerMessage(const std::string& utf8)
{
    std::lock_guard<std::mutex> lock(m_Mutex);
    m_PendingMessages.push_back(utf8);
}

void CMuForjaCollectionWindow::SendCommand(const std::string& ascii)
{
    if (!SocketClient || !Hero) return;
    std::wstring wide(ascii.begin(), ascii.end());
    SocketClient->ToGameServer()->SendPublicChatMessage(MU_C16(Hero->ID), MU_C16(wide.c_str()));
}

bool CMuForjaCollectionWindow::FindBestInventoryMatch(
    int entryId,
    int& outServerSlot,
    int& outItemLevel,
    int& outTier,
    bool& outExc,
    bool& outAnc) const
{
    const EntryDef* e = FindEntryById(entryId);
    if (!e || !g_pMyInventory) return false;
    CInventoryCtrl* ctrl = g_pMyInventory->GetInventoryCtrl();
    if (!ctrl) return false;

    const int curState = m_EntryState[entryId];
    const int curTier = curState > 0 ? (curState - 1) : -1;
    const int targetType = static_cast<int>(e->group) * MAX_ITEM_INDEX + static_cast<int>(e->number);

    int bestTier = -1;
    int bestSlot = -1;
    int bestLv = 0;
    bool bestExc = false;
    bool bestAnc = false;

    const size_t n = ctrl->GetNumberOfItems();
    for (size_t i = 0; i < n; ++i)
    {
        ITEM* pItem = ctrl->GetItem(static_cast<int>(i));
        if (!pItem || pItem->Type != targetType)
            continue;
        const int lv = (pItem->Level >> 3) & 15;
        const bool exc = pItem->ExcellentFlags != 0;
        const bool anc = pItem->AncientDiscriminator != 0;
        const int t = ComputeItemTierLocal(lv, exc, anc, e->maxTier);
        if (t > curTier && t > bestTier)
        {
            bestTier = t;
            bestSlot = MAX_EQUIPMENT_INDEX + static_cast<int>(pItem->y) * 8 + static_cast<int>(pItem->x);
            bestLv = lv;
            bestExc = exc;
            bestAnc = anc;
        }
    }

    if (bestSlot < 0) return false;
    outServerSlot = bestSlot;
    outItemLevel = bestLv;
    outTier = bestTier;
    outExc = bestExc;
    outAnc = bestAnc;
    return true;
}

void CMuForjaCollectionWindow::ApplyPendingMessages()
{
    std::vector<std::string> batch;
    {
        std::lock_guard<std::mutex> lock(m_Mutex);
        if (m_PendingMessages.empty()) return;
        batch.swap(m_PendingMessages);
    }

    auto& m = m_View.GetModel();
    bool needRebuild = false;

    for (const auto& msg : batch)
    {
        const auto parts = SplitPipe(msg);
        if (parts.size() < 2 || parts[0] != "@@CL") continue;

        if (parts[1] == "OPEN")
        {
            if (!IsVisible())
                Show(true);
            continue;
        }
        if (parts[1] == "ST" || parts[1] == "CH" || parts[1] == "OK" || parts[1] == "ERR")
        {
            m_Synced = true;
            m_AwaitingSync = false;
        }
        else if (parts[1] == "ST" && parts.size() >= 9)
        {
            m_RegisteredCount = std::atoi(parts[2].c_str());
            m_TotalCount = std::atoi(parts[3].c_str());
            m_NormalSets = std::atoi(parts[4].c_str());
            m_AncientSets = std::atoi(parts[5].c_str());
            m_CatsCompleted = std::atoi(parts[6].c_str());
            m_DefBonus = std::atoi(parts[7].c_str());
            m_HpBonus = std::atoi(parts[8].c_str());
            m_DmgBonus = std::atoi(parts[9].c_str());
            needRebuild = true;
        }
        else if (parts[1] == "CH" && parts.size() >= 4)
        {
            const int chunkIdx = std::atoi(parts[2].c_str());
            const std::string& data = parts[3];
            const int baseId = chunkIdx * 153 + 1;
            for (size_t i = 0; i < data.size(); ++i)
            {
                const int id = baseId + static_cast<int>(i);
                if (id >= 1 && id <= kEntryCount)
                {
                    const char ch = data[i];
                    m_EntryState[id] = (ch >= '1' && ch <= '5') ? static_cast<uint8_t>(ch - '0') : 0;
                }
            }
            needRebuild = true;
        }
        else if (parts[1] == "OK" && parts.size() >= 5)
        {
            const int eid = std::atoi(parts[3].c_str());
            const int tier = std::atoi(parts[4].c_str());
            if (eid >= 1 && eid <= kEntryCount)
                m_EntryState[eid] = static_cast<uint8_t>(tier + 1);
            const EntryDef* e = FindEntryById(eid);
            m.status_warn = false;
            m.confirm_open = false;
            m.status_text = std::string("Registrado: ") + (e ? e->name : "Item") + " (" + TierName(tier) + ").";
            needRebuild = true;
        }
        else if (parts[1] == "ERR" && parts.size() >= 3)
        {
            m.status_warn = true;
            m.confirm_open = false;
            m.status_text = parts.size() >= 4 ? parts[3] : ("Ação recusada: " + parts[2]);
            needRebuild = true;
        }
    }

    if (needRebuild)
        RebuildView();
}

void CMuForjaCollectionWindow::SelectEntry(int entryId)
{
    const EntryDef* e = FindEntryById(entryId);
    if (!e) return;
    m_SelectedEntryId = entryId;
    m_View.GetModel().confirm_open = false;

    auto& m = m_View.GetModel();
    m.sel_name = e->name;
    m.sel_cat = kCategories[e->catIndex].label;

    const int curState = m_EntryState[entryId];
    const int curTier = curState > 0 ? (curState - 1) : -1;
    if (curTier >= 0)
    {
        m.sel_tier = std::string("Tier atual: ") + TierName(curTier);
        m.sel_bonus = "Bônus atual: " + FormatEntryBonus(*e, curTier);
    }
    else
    {
        m.sel_tier = "Ainda não registrado";
        m.sel_bonus = "Base: " + FormatEntryBonus(*e, 0);
    }

    if (curTier < static_cast<int>(e->maxTier))
    {
        const int nextT = curTier + 1;
        m.sel_next = std::string("Próximo tier (") + TierName(nextT) + "): " + FormatEntryBonus(*e, nextT);
    }
    else
    {
        m.sel_next = "Tier máximo atingido para esta entrada.";
    }

    int slot = -1, lv = 0, newTier = -1;
    bool exc = false, anc = false;
    if (FindBestInventoryMatch(entryId, slot, lv, newTier, exc, anc))
    {
        m_PendingRegSlot = slot;
        m_PendingRegTier = newTier;
        char buf[128];
        std::snprintf(buf, sizeof(buf), "No inventário: +%d%s%s -> tier %s",
            lv, exc ? " Exc" : "", anc ? " Anc" : "", TierName(newTier));
        m.inv_match_text = buf;
        m.can_register = true;

        char cbuf[180];
        std::snprintf(cbuf, sizeof(cbuf), "Consumir %s (+%d) para registrar em %s? O item some para sempre.",
            e->name, lv, TierName(newTier));
        m.confirm_text = cbuf;
    }
    else
    {
        m_PendingRegSlot = -1;
        m_PendingRegTier = -1;
        m.inv_match_text = curTier >= static_cast<int>(e->maxTier)
            ? "Entrada já está no tier máximo."
            : "Sem cópia melhor no inventário.";
        m.can_register = false;
    }

    {
        static constexpr const char* kAll[] = {
            "summary_counts","summary_sets","summary_bonus","cat_title","page_text","can_prev","can_next",
            "sel_name","sel_cat","sel_tier","sel_bonus","sel_next","inv_match_text","can_register",
            "confirm_open","confirm_text","def_bar_style","hp_bar_style","dmg_bar_style",
            "def_val_text","hp_val_text","dmg_val_text","status_text","status_warn","categories","slots"
        };
        for (const char* f : kAll) m_View.MarkDirty(f);
    }
}

void CMuForjaCollectionWindow::RebuildView()
{
    auto& m = m_View.GetModel();
    char buf[128];

    std::snprintf(buf, sizeof(buf), "%d / %d", m_RegisteredCount, m_TotalCount);
    m.summary_counts = buf;
    std::snprintf(buf, sizeof(buf), "%d/57 normais · %d/38 Anc · %d/18 cat.", m_NormalSets, m_AncientSets, m_CatsCompleted);
    m.summary_sets = buf;
    std::snprintf(buf, sizeof(buf), "+%d/150 Def · +%d/300 HP · +%d/80 Dano", m_DefBonus, m_HpBonus, m_DmgBonus);
    m.summary_bonus = buf;

    const int defPct = std::clamp((m_DefBonus * 100) / 150, 0, 100);
    const int hpPct = std::clamp((m_HpBonus * 100) / 300, 0, 100);
    const int dmgPct = std::clamp((m_DmgBonus * 100) / 80, 0, 100);
    std::snprintf(buf, sizeof(buf), "width: %d%%;", defPct); m.def_bar_style = buf;
    std::snprintf(buf, sizeof(buf), "width: %d%%;", hpPct); m.hp_bar_style = buf;
    std::snprintf(buf, sizeof(buf), "width: %d%%;", dmgPct); m.dmg_bar_style = buf;
    std::snprintf(buf, sizeof(buf), "+%d / 150", m_DefBonus); m.def_val_text = buf;
    std::snprintf(buf, sizeof(buf), "+%d / 300", m_HpBonus); m.hp_val_text = buf;
    std::snprintf(buf, sizeof(buf), "+%d / 80", m_DmgBonus); m.dmg_val_text = buf;

    // Categories
    m.categories.clear();
    m.categories.reserve(kCategoryCount);
    for (int ci = 0; ci < kCategoryCount; ++ci)
    {
        int tot = 0, reg = 0;
        for (int i = 0; i < kEntryCount; ++i)
        {
            if (kEntries[i].catIndex == ci)
            {
                tot++;
                if (m_EntryState[kEntries[i].id] > 0) reg++;
            }
        }
        CatItem item;
        item.index = ci;
        item.label = kCategories[ci].label;
        std::snprintf(buf, sizeof(buf), "%d/%d", reg, tot);
        item.progress = buf;
        item.active = (ci == m_ActiveCategory);
        m.categories.push_back(std::move(item));
    }

    // Active category entries
    std::vector<int> catEntryIds;
    for (int i = 0; i < kEntryCount; ++i)
    {
        if (kEntries[i].catIndex == m_ActiveCategory)
            catEntryIds.push_back(kEntries[i].id);
    }

    const int pageCount = std::max(1, (static_cast<int>(catEntryIds.size()) + kPageSize - 1) / kPageSize);
    m_Page = std::clamp(m_Page, 0, pageCount - 1);
    m.cat_title = kCategories[m_ActiveCategory].label;
    std::snprintf(buf, sizeof(buf), "Pág %d / %d", m_Page + 1, pageCount);
    m.page_text = buf;
    m.can_prev = m_Page > 0;
    m.can_next = (m_Page + 1) < pageCount;

    m.slots.clear();
    m.slots.reserve(kPageSize);
    m_VisibleItemTypes.fill(-1);
    m_VisibleItemLevels.fill(0);
    m_VisibleItemExc.fill(0);
    m_VisibleItemAnc.fill(0);

    const int startIdx = m_Page * kPageSize;
    for (int s = 0; s < kPageSize; ++s)
    {
        GridSlot gs;
        gs.slotIndex = s;
        std::snprintf(buf, sizeof(buf), "cl_slot_%d", s);
        gs.slotDomId = buf;

        const int idx = startIdx + s;
        if (idx < static_cast<int>(catEntryIds.size()))
        {
            const int eid = catEntryIds[idx];
            const EntryDef* e = FindEntryById(eid);
            const int st = m_EntryState[eid];
            const int tier = st > 0 ? (st - 1) : -1;

            gs.visible = true;
            gs.entryId = eid;
            gs.registered = (tier >= 0);
            gs.selected = (eid == m_SelectedEntryId);
            gs.name = TruncateLabel(e->name, 14);
            gs.tierBadge = tier >= 0 ? TierShort(tier) : "";
            gs.tierClass = TierCssClass(tier);

            int dummyS = 0, dummyL = 0, dummyT = 0;
            bool dE = false, dA = false;
            gs.hasMatch = FindBestInventoryMatch(eid, dummyS, dummyL, dummyT, dE, dA);

            m_VisibleItemTypes[s] = static_cast<int>(e->group) * MAX_ITEM_INDEX + static_cast<int>(e->number);
            m_VisibleItemLevels[s] = (tier == 1) ? (9 << 3) : (tier >= 2 ? (13 << 3) : 0);
            m_VisibleItemExc[s] = (tier == 3) ? 1 : 0;
            m_VisibleItemAnc[s] = (tier == 4) ? 1 : 0;
        }
        m.slots.push_back(std::move(gs));
    }

    SelectEntry(m_SelectedEntryId);
}

void CMuForjaCollectionWindow::RenderItems3D()
{
    Rml::ElementDocument* doc = m_View.Document();
    if (!doc || !IsVisible())
        return;

    char idBuf[24];
    for (int s = 0; s < kPageSize; ++s)
    {
        if (m_VisibleItemTypes[s] < 0) continue;
        std::snprintf(idBuf, sizeof(idBuf), "cl_slot_%d", s);
        Rml::Element* el = doc->GetElementById(idBuf);
        Rml::Vector2f offset, size;
        if (!el || !UI::RmlBridge::DrawnContentBox(*el, offset, size) || size.x <= 0.f || size.y <= 0.f)
            continue;
        ::RenderItem3D(
            offset.x,
            offset.y,
            size.x,
            size.y,
            m_VisibleItemTypes[s],
            m_VisibleItemLevels[s],
            m_VisibleItemExc[s],
            m_VisibleItemAnc[s],
            false);
    }
}

void CMuForjaCollectionWindow::BindModel(Rml::DataModelConstructor& c, Model& model)
{
    if (auto catStruct = c.RegisterStruct<CatItem>())
    {
        catStruct.RegisterMember("index", &CatItem::index);
        catStruct.RegisterMember("label", &CatItem::label);
        catStruct.RegisterMember("progress", &CatItem::progress);
        catStruct.RegisterMember("active", &CatItem::active);
    }
    c.RegisterArray<Rml::Vector<CatItem>>();

    if (auto slotStruct = c.RegisterStruct<GridSlot>())
    {
        slotStruct.RegisterMember("slotIndex", &GridSlot::slotIndex);
        slotStruct.RegisterMember("entryId", &GridSlot::entryId);
        slotStruct.RegisterMember("visible", &GridSlot::visible);
        slotStruct.RegisterMember("registered", &GridSlot::registered);
        slotStruct.RegisterMember("selected", &GridSlot::selected);
        slotStruct.RegisterMember("hasMatch", &GridSlot::hasMatch);
        slotStruct.RegisterMember("slotDomId", &GridSlot::slotDomId);
        slotStruct.RegisterMember("name", &GridSlot::name);
        slotStruct.RegisterMember("tierBadge", &GridSlot::tierBadge);
        slotStruct.RegisterMember("tierClass", &GridSlot::tierClass);
    }
    c.RegisterArray<Rml::Vector<GridSlot>>();

    c.Bind("summary_counts", &model.summary_counts);
    c.Bind("summary_sets", &model.summary_sets);
    c.Bind("summary_bonus", &model.summary_bonus);
    c.Bind("cat_title", &model.cat_title);
    c.Bind("page_text", &model.page_text);
    c.Bind("can_prev", &model.can_prev);
    c.Bind("can_next", &model.can_next);

    c.Bind("sel_name", &model.sel_name);
    c.Bind("sel_cat", &model.sel_cat);
    c.Bind("sel_tier", &model.sel_tier);
    c.Bind("sel_bonus", &model.sel_bonus);
    c.Bind("sel_next", &model.sel_next);
    c.Bind("inv_match_text", &model.inv_match_text);
    c.Bind("can_register", &model.can_register);
    c.Bind("confirm_open", &model.confirm_open);
    c.Bind("confirm_text", &model.confirm_text);

    c.Bind("def_bar_style", &model.def_bar_style);
    c.Bind("hp_bar_style", &model.hp_bar_style);
    c.Bind("dmg_bar_style", &model.dmg_bar_style);
    c.Bind("def_val_text", &model.def_val_text);
    c.Bind("hp_val_text", &model.hp_val_text);
    c.Bind("dmg_val_text", &model.dmg_val_text);

    c.Bind("status_text", &model.status_text);
    c.Bind("status_warn", &model.status_warn);
    c.Bind("categories", &model.categories);
    c.Bind("slots", &model.slots);

    c.BindEventCallback("cl_close", [this](Rml::DataModelHandle, Rml::Event&, const Rml::VariantList&) {
        Show(false);
    });
    c.BindEventCallback("cl_refresh", [this](Rml::DataModelHandle, Rml::Event&, const Rml::VariantList&) {
        SendCommand("/colecao sync");
        RebuildView();
    });
    c.BindEventCallback("cl_cat", [this](Rml::DataModelHandle, Rml::Event&, const Rml::VariantList& args) {
        if (args.empty()) return;
        const int idx = args[0].Get<int>();
        if (idx >= 0 && idx < kCategoryCount)
        {
            m_ActiveCategory = idx;
            m_Page = 0;
            for (int i = 0; i < kEntryCount; ++i)
            {
                if (kEntries[i].catIndex == idx)
                {
                    m_SelectedEntryId = kEntries[i].id;
                    break;
                }
            }
            RebuildView();
        }
    });
    c.BindEventCallback("cl_prev", [this](Rml::DataModelHandle, Rml::Event&, const Rml::VariantList&) {
        if (m_Page > 0) { m_Page--; RebuildView(); }
    });
    c.BindEventCallback("cl_next", [this](Rml::DataModelHandle, Rml::Event&, const Rml::VariantList&) {
        m_Page++;
        RebuildView();
    });
    c.BindEventCallback("cl_select", [this](Rml::DataModelHandle, Rml::Event&, const Rml::VariantList& args) {
        if (args.empty()) return;
        const int eid = args[0].Get<int>();
        if (eid >= 1 && eid <= kEntryCount)
        {
            m_SelectedEntryId = eid;
            RebuildView();
        }
    });
    c.BindEventCallback("cl_ask_reg", [this](Rml::DataModelHandle, Rml::Event&, const Rml::VariantList&) {
        if (m_PendingRegSlot >= 12)
        {
            m_View.GetModel().confirm_open = true;
            {
        static constexpr const char* kAll[] = {
            "summary_counts","summary_sets","summary_bonus","cat_title","page_text","can_prev","can_next",
            "sel_name","sel_cat","sel_tier","sel_bonus","sel_next","inv_match_text","can_register",
            "confirm_open","confirm_text","def_bar_style","hp_bar_style","dmg_bar_style",
            "def_val_text","hp_val_text","dmg_val_text","status_text","status_warn","categories","slots"
        };
        for (const char* f : kAll) m_View.MarkDirty(f);
    }
        }
    });
    c.BindEventCallback("cl_cancel_reg", [this](Rml::DataModelHandle, Rml::Event&, const Rml::VariantList&) {
        m_View.GetModel().confirm_open = false;
        {
        static constexpr const char* kAll[] = {
            "summary_counts","summary_sets","summary_bonus","cat_title","page_text","can_prev","can_next",
            "sel_name","sel_cat","sel_tier","sel_bonus","sel_next","inv_match_text","can_register",
            "confirm_open","confirm_text","def_bar_style","hp_bar_style","dmg_bar_style",
            "def_val_text","hp_val_text","dmg_val_text","status_text","status_warn","categories","slots"
        };
        for (const char* f : kAll) m_View.MarkDirty(f);
    }
    });
    c.BindEventCallback("cl_confirm_reg", [this](Rml::DataModelHandle, Rml::Event&, const Rml::VariantList&) {
        if (m_PendingRegSlot >= 12)
        {
            char cmd[64];
            std::snprintf(cmd, sizeof(cmd), "/colecao reg %d", m_PendingRegSlot);
            m_View.GetModel().confirm_open = false;
            {
        static constexpr const char* kAll[] = {
            "summary_counts","summary_sets","summary_bonus","cat_title","page_text","can_prev","can_next",
            "sel_name","sel_cat","sel_tier","sel_bonus","sel_next","inv_match_text","can_register",
            "confirm_open","confirm_text","def_bar_style","hp_bar_style","dmg_bar_style",
            "def_val_text","hp_val_text","dmg_val_text","status_text","status_warn","categories","slots"
        };
        for (const char* f : kAll) m_View.MarkDirty(f);
    }
            SendCommand(cmd);
        }
    });
}

bool CMuForjaCollectionWindow::UpdateMouseEvent()
{
    if (!IsVisible()) return true;
    return !UI::RmlBridge::IsPointerOver(m_View.Document());
}

bool CMuForjaCollectionWindow::UpdateKeyEvent()
{
    if (!IsVisible()) return true;
    if (IsPress(VK_ESCAPE))
    {
        Show(false);
        return false;
    }
    return true;
}

bool CMuForjaCollectionWindow::Update()
{
    ApplyPendingMessages();
    if (IsVisible() && m_AwaitingSync && !m_Synced && (WorldTime - m_SyncRequestedAt) > 4000.0)
    {
        m_AwaitingSync = false;
        auto& model = m_View.GetModel();
        model.status_warn = true;
        model.status_text = "Servidor sem Coleção. A janela abre mesmo assim; os dados aparecem quando o servidor responder.";
        RebuildView();
    }
    SyncVisibility();
    return true;
}

bool CMuForjaCollectionWindow::Render()
{
    return true;
}

float CMuForjaCollectionWindow::GetLayerDepth()
{
    return 4.5f;
}
