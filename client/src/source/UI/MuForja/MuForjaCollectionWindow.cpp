#include "stdafx.h"
#include "Core/Input/KeyState.h"
#include "UI/MuForja/MuForjaCollectionWindow.h"
#include "Network/Server/WSclient.h"

#include "Core/Utilities/StringUtils.h"
#include "Engine/Object/ZzzCharacter.h"
#include "Engine/Object/ZzzInterface.h"
#include "UI/Core/WindowSystem.h"
#include "UI/Inventory/MyInventory.h"
#include "UI/Inventory/StorageInventory.h"
#include "UI/Inventory/InventoryCtrl.h"
#include "UI/RmlBridge/RmlPointer.h"
#include "UI/RmlBridge/RmlElementBox.h"
#include "Engine/Object/ZzzInventory.h"
#include "Render/Textures/ZzzOpenglUtil.h"
#include "Engine/Object/ZzzInfomation.h"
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


bool mu::ui::window::IsCollectionWindowOpen()
{
    return g_CollectionInstance && g_CollectionInstance->IsVisible();
}

bool mu::ui::window::IsPointerOverCollectionPanel()
{
    if (!g_CollectionInstance || !g_CollectionInstance->IsVisible())
        return false;
    Rml::ElementDocument* doc = g_CollectionInstance->GetPlacedDocument();
    return doc && UI::RmlBridge::IsPointerWithin(doc->GetElementById("panel"));
}

bool mu::ui::window::IsCollectionPickModeActive()
{
    return g_CollectionInstance && g_CollectionInstance->IsPickMode();
}

bool mu::ui::window::TryOfferInventoryItemToCollection(ITEM* item, int serverSlot, bool fromTradeOrShop)
{
    if (!g_CollectionInstance || !g_CollectionInstance->IsVisible())
        return false;
    g_CollectionInstance->OfferItem(item, serverSlot, fromTradeOrShop);
    return true;
}

CMuForjaCollectionWindow::CMuForjaCollectionWindow()
{
    g_CollectionInstance = this;
    m_EntryState.fill(0);
    m_VisibleItemTypes.fill(-1);
    m_SlotZoom.fill(1.0f);
    for (int i = 0; i < kPageSize; ++i)
    {
        m_SlotTargets[i] = std::make_unique<UI::Items::ItemCameraTarget>(
            [this, i](const Rml::Vector2f& offset, const Rml::Vector2f& size) { RenderSlot3D(i, offset, size); });
    }
    m_ConfirmTarget = std::make_unique<UI::Items::ItemCameraTarget>(
        [this](const Rml::Vector2f& offset, const Rml::Vector2f& size) { RenderConfirm3D(offset, size); });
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
    for (auto& t : m_SlotTargets) { if (t) t->Sync(nullptr, false); }
    if (m_ConfirmTarget) m_ConfirmTarget->Sync(nullptr, false);
    m_View.Release();
}

void CMuForjaCollectionWindow::Show(bool bShow)
{
    CObject::Show(bShow);
    {
        auto& model = m_View.GetModel();
        m_PickMode = false;
        model.pick_mode = false;
        model.pick_label = "Escolher item";
        model.confirm_open = false;
        model.warn_open = false;
        m_PendingRegSlot = -1;
    }
    if (bShow)
    {
        auto& model = m_View.GetModel();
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
    SyncSlotTargets();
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
        const int lv = static_cast<int>(pItem->Level) & 15;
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
        if (parts[1] == "ST" && parts.size() >= 10)
        {
            if (m.status_text == "Carregando a Coleção da Forja...")
                m.status_text.clear();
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
            m.warn_open = false;
            m_PendingRegSlot = -1;
            m_PickMode = false;
            m.pick_mode = false;
            m.pick_label = "Escolher item";
            m.status_text = std::string("Registrado: ") + (e ? e->name : "Item") + " (" + TierName(tier) + ").";
            needRebuild = true;
        }
        else if (parts[1] == "ERR" && parts.size() >= 3)
        {
            m.status_warn = true;
            m.confirm_open = false;
            m.warn_open = false;
            m_PendingRegSlot = -1;
            m_PickMode = false;
            m.pick_mode = false;
            m.pick_label = "Escolher item";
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

    for (int t = 0; t <= 4; ++t)
    {
        const bool locked = t > static_cast<int>(e->maxTier);
        const bool current = (t == curTier);
        const std::string val = locked ? std::string("-") : FormatEntryBonus(*e, t);
        switch (t)
        {
        case 0: m.tier_row0 = val; m.tier_row0_cur = current; m.tier_row0_lock = locked; break;
        case 1: m.tier_row1 = val; m.tier_row1_cur = current; m.tier_row1_lock = locked; break;
        case 2: m.tier_row2 = val; m.tier_row2_cur = current; m.tier_row2_lock = locked; break;
        case 3: m.tier_row3 = val; m.tier_row3_cur = current; m.tier_row3_lock = locked; break;
        default: m.tier_row4 = val; m.tier_row4_cur = current; m.tier_row4_lock = locked; break;
        }
    }
    if (!m_PickMode && !m.confirm_open)
    {
        m.inv_match_text = "Arraste o item exato do inventário para esta janela, ou clique em Escolher item e depois no item.";
    }
    m.can_register = false;
    m.pick_mode = m_PickMode;
    m.pick_label = m_PickMode ? "Cancelar escolha" : "Escolher item";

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
            gs.tier = tier;
            gs.selected = (eid == m_SelectedEntryId);
            gs.name = e->name;
            gs.tierBadge = tier >= 0 ? TierShort(tier) : "";
            gs.tierClass = TierCssClass(tier);

            int dummyS = 0, dummyL = 0, dummyT = 0;
            bool dE = false, dA = false;
            gs.hasMatch = FindBestInventoryMatch(eid, dummyS, dummyL, dummyT, dE, dA);

            m_VisibleItemTypes[s] = static_cast<int>(e->group) * MAX_ITEM_INDEX + static_cast<int>(e->number);
            m_VisibleItemLevels[s] = (tier == 1) ? 9 : (tier >= 2 ? 13 : 0);
            m_VisibleItemExc[s] = (tier == 3) ? 1 : 0;
            m_VisibleItemAnc[s] = (tier == 4) ? 1 : 0;
            m_VisibleItemRegistered[s] = (tier >= 0);
        }
        m.slots.push_back(std::move(gs));
    }

    SelectEntry(m_SelectedEntryId);
}

namespace
{
float ComputeFitZoom(int itemType, float slotPxW, float slotPxH, float slotDpW)
{
    if (itemType < 0 || itemType >= MAX_ITEM || slotPxW <= 1.f || slotPxH <= 1.f || slotDpW <= 1.f)
        return 1.0f;
    const ITEM_ATTRIBUTE& attr = ItemAttribute[itemType];
    const float cellsW = static_cast<float>(std::max(1, static_cast<int>(attr.Width)));
    const float cellsH = static_cast<float>(std::max(1, static_cast<int>(attr.Height)));
    (void)slotDpW;
    // Field of view that makes a one-cell side span most of the slot's shorter
    // side. Inventory-sized rendering (FOV 1) left the models tiny in the cards.
    const float shorter = std::min(slotPxW, slotPxH);
    const float longestCells = std::max(cellsW, cellsH);
    const float fov = 0.80f * longestCells / std::max(1.0f, shorter / 40.0f);
    return std::clamp(fov, 0.30f, 1.0f);
}

void DrawFittedItem3D(int itemType, int level, int exc, int anc, float zoom, float slotDpW,
                      const Rml::Vector2f& offset, const Rml::Vector2f& size)
{
    if (itemType < 0 || itemType >= MAX_ITEM || size.x <= 1.f || size.y <= 1.f)
        return;
    const ITEM_ATTRIBUTE& attr = ItemAttribute[itemType];
    const float cellsW = static_cast<float>(std::max(1, static_cast<int>(attr.Width)));
    const float cellsH = static_cast<float>(std::max(1, static_cast<int>(attr.Height)));
    const float dpRatio = size.x / slotDpW;
    const float z = std::max(0.05f, zoom);
    const float fitW = (cellsW * 20.0f * dpRatio) / z;
    const float fitH = (cellsH * 20.0f * dpRatio) / z;
    const float rx = offset.x + (size.x - fitW) * 0.5f;
    const float ry = offset.y + (size.y - fitH) * 0.5f;
    ::RenderItem3D(rx, ry, fitW, fitH, itemType, level, exc, anc, false);
}
} // namespace

void CMuForjaCollectionWindow::SyncSlotTargets()
{
    Rml::ElementDocument* doc = m_View.Document();
    const bool visible = IsVisible() && doc != nullptr;
    const bool confirmOpen = visible && m_View.GetModel().confirm_open;

    char idBuf[24];
    for (int s = 0; s < kPageSize; ++s)
    {
        std::snprintf(idBuf, sizeof(idBuf), "cl_slot_%d", s);
        Rml::Element* img = doc ? doc->GetElementById(idBuf) : nullptr;
        const bool active = visible && !confirmOpen && m_VisibleItemTypes[s] >= 0 && img != nullptr;
        if (active)
        {
            Rml::Vector2f off, sz;
            if (UI::RmlBridge::DrawnContentBox(*img, off, sz))
            {
                m_SlotZoom[s] = ComputeFitZoom(m_VisibleItemTypes[s], sz.x, sz.y, 60.0f);
                m_SlotTargets[s]->SetFieldOfView(m_SlotZoom[s]);
            }
        }
        if (m_SlotTargets[s])
            m_SlotTargets[s]->Sync(img, active);
    }

    Rml::Element* cimg = doc ? doc->GetElementById("cl_confirm_slot") : nullptr;
    const bool confirmActive = confirmOpen && m_ConfirmType >= 0 && cimg != nullptr;
    if (confirmActive)
    {
        Rml::Vector2f off, sz;
        if (UI::RmlBridge::DrawnContentBox(*cimg, off, sz))
        {
            m_ConfirmZoom = ComputeFitZoom(m_ConfirmType, sz.x, sz.y, 60.0f);
            m_ConfirmTarget->SetFieldOfView(m_ConfirmZoom);
        }
    }
    if (m_ConfirmTarget)
        m_ConfirmTarget->Sync(cimg, confirmActive);
}

void CMuForjaCollectionWindow::RenderSlot3D(int slotIndex, const Rml::Vector2f& offset, const Rml::Vector2f& size)
{
    if (slotIndex < 0 || slotIndex >= kPageSize || m_VisibleItemTypes[slotIndex] < 0)
        return;
    DrawFittedItem3D(
        m_VisibleItemTypes[slotIndex],
        m_VisibleItemLevels[slotIndex],
        m_VisibleItemExc[slotIndex],
        m_VisibleItemAnc[slotIndex],
        m_SlotZoom[slotIndex],
        60.0f,
        offset,
        size);
}

void CMuForjaCollectionWindow::RenderConfirm3D(const Rml::Vector2f& offset, const Rml::Vector2f& size)
{
    if (m_ConfirmType < 0)
        return;
    DrawFittedItem3D(
        m_ConfirmType,
        m_ConfirmLevel,
        m_ConfirmExc,
        m_ConfirmAnc,
        m_ConfirmZoom,
        60.0f,
        offset,
        size);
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
        slotStruct.RegisterMember("tier", &GridSlot::tier);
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
    c.Bind("warn_open", &model.warn_open);
    c.Bind("pick_mode", &model.pick_mode);
    c.Bind("pick_label", &model.pick_label);
    c.Bind("confirm_name", &model.confirm_name);
    c.Bind("confirm_level", &model.confirm_level);
    c.Bind("confirm_opts", &model.confirm_opts);
    c.Bind("confirm_tier", &model.confirm_tier);
    c.Bind("warn_text", &model.warn_text);
    c.Bind("tier_row0", &model.tier_row0);
    c.Bind("tier_row1", &model.tier_row1);
    c.Bind("tier_row2", &model.tier_row2);
    c.Bind("tier_row3", &model.tier_row3);
    c.Bind("tier_row4", &model.tier_row4);
    c.Bind("tier_row0_cur", &model.tier_row0_cur);
    c.Bind("tier_row1_cur", &model.tier_row1_cur);
    c.Bind("tier_row2_cur", &model.tier_row2_cur);
    c.Bind("tier_row3_cur", &model.tier_row3_cur);
    c.Bind("tier_row4_cur", &model.tier_row4_cur);
    c.Bind("tier_row0_lock", &model.tier_row0_lock);
    c.Bind("tier_row1_lock", &model.tier_row1_lock);
    c.Bind("tier_row2_lock", &model.tier_row2_lock);
    c.Bind("tier_row3_lock", &model.tier_row3_lock);
    c.Bind("tier_row4_lock", &model.tier_row4_lock);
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
    
    c.BindEventCallback("cl_pick", [this](Rml::DataModelHandle, Rml::Event&, const Rml::VariantList&) {
        BeginPick();
    });
    c.BindEventCallback("cl_cancel_reg", [this](Rml::DataModelHandle, Rml::Event&, const Rml::VariantList&) {
        auto& m = m_View.GetModel();
        m.confirm_open = false;
        m.warn_open = false;
        m_PendingRegSlot = -1;
        m_PickMode = false;
        m.pick_mode = false;
        m.pick_label = "Escolher item";
        MarkAllDirty();
    });
    c.BindEventCallback("cl_confirm_reg", [this](Rml::DataModelHandle, Rml::Event&, const Rml::VariantList&) {
        if (m_PendingRegSlot < 12) return;
        if (m_WarnNeeded)
        {
            m_View.GetModel().warn_open = true;
            MarkAllDirty();
            return;
        }
        SubmitRegistration();
    });
    c.BindEventCallback("cl_confirm_warn", [this](Rml::DataModelHandle, Rml::Event&, const Rml::VariantList&) {
        if (m_PendingRegSlot < 12) return;
        SubmitRegistration();
    });
}


void CMuForjaCollectionWindow::MarkAllDirty()
{
    static constexpr const char* kAll[] = {
        "summary_counts","summary_sets","summary_bonus","cat_title","page_text","can_prev","can_next",
        "sel_name","sel_cat","sel_tier","sel_bonus","sel_next","inv_match_text","can_register",
        "confirm_open","confirm_text","def_bar_style","hp_bar_style","dmg_bar_style",
        "def_val_text","hp_val_text","dmg_val_text","status_text","status_warn","categories","slots",
        "warn_open","pick_mode","pick_label","inv_open","under_inv","confirm_name","confirm_level","confirm_opts","confirm_tier","warn_text",
        "tier_row0","tier_row1","tier_row2","tier_row3","tier_row4",
        "tier_row0_cur","tier_row1_cur","tier_row2_cur","tier_row3_cur","tier_row4_cur",
        "tier_row0_lock","tier_row1_lock","tier_row2_lock","tier_row3_lock","tier_row4_lock"
    };
    for (const char* f : kAll) m_View.MarkDirty(f);
}

void CMuForjaCollectionWindow::BeginPick()
{
    m_PickMode = !m_PickMode;
    auto& m = m_View.GetModel();
    m.pick_mode = m_PickMode;
    m.pick_label = m_PickMode ? "Cancelar escolha" : "Escolher item";
    m.inv_match_text = m_PickMode
        ? "Clique no item do inventário que deseja registrar, ou arraste-o até aqui."
        : "Arraste o item exato do inventário para esta janela, ou clique em Escolher item e depois no item.";
    if (m_PickMode && g_pNewUISystem && !g_pNewUISystem->IsVisible(INTERFACE_INVENTORY))
    {
        g_pNewUISystem->Show(INTERFACE_INVENTORY);
    }
    MarkAllDirty();
}

void CMuForjaCollectionWindow::SubmitRegistration()
{
    if (m_PendingRegSlot < 12) return;
    char cmd[96];
    std::snprintf(cmd, sizeof(cmd), "/colecao reg %d %d", m_PendingRegSlot, m_PendingFingerprint);
    SendCommand(cmd);
    auto& m = m_View.GetModel();
    m.confirm_open = false;
    m.warn_open = false;
    m_PendingRegSlot = -1;
    m_PickMode = false;
    MarkAllDirty();
}

static int FingerprintOf(const ITEM* it)
{
    const int lv = static_cast<int>(it->Level) & 15;
    const int exc = it->ExcellentFlags != 0 ? 1 : 0;
    const int anc = it->AncientDiscriminator != 0 ? 1 : 0;
    const int luck = it->HasLuck ? 1 : 0;
    const int skill = it->HasSkill ? 1 : 0;
    return (it->Type & 0xFFFF) | (lv << 16) | (exc << 20) | (anc << 21) | (luck << 22) | (skill << 23);
}


// True when the item shares an Ancient set with a piece the character is wearing.
static bool WornSetPieceOf(const ITEM* item)
{
    if (!item || item->AncientDiscriminator == 0 || CharacterMachine == nullptr)
        return false;
    for (int i = 0; i < MAX_EQUIPMENT; ++i)
    {
        const ITEM* worn = &CharacterMachine->Equipment[i];
        if (worn->Type < 0)
            continue;
        if (worn->AncientDiscriminator != 0 && worn->AncientDiscriminator == item->AncientDiscriminator)
            return true;
    }
    return false;
}

void CMuForjaCollectionWindow::OfferItem(ITEM* item, int serverSlot, bool fromTradeOrShop)
{
    auto& m = m_View.GetModel();
    if (!item) return;
    if (fromTradeOrShop)
    {
        m.status_warn = true;
        m.status_text = "Só é possível registrar itens do inventário principal.";
        MarkAllDirty();
        return;
    }
    if (serverSlot < MAX_EQUIPMENT_INDEX)
    {
        m.status_warn = true;
        m.status_text = "Itens equipados não podem ser registrados. Tire o item do corpo antes.";
        MarkAllDirty();
        return;
    }

    const EntryDef* e = nullptr;
    for (int i = 0; i < kEntryCount; ++i)
    {
        const int type = static_cast<int>(kEntries[i].group) * MAX_ITEM_INDEX + static_cast<int>(kEntries[i].number);
        if (type == item->Type) { e = &kEntries[i]; break; }
    }
    if (!e)
    {
        m.status_warn = true;
        m.status_text = "Este item não faz parte da Coleção da Forja.";
        MarkAllDirty();
        return;
    }

    const int lv = static_cast<int>(item->Level) & 15;
    const bool exc = item->ExcellentFlags != 0;
    const bool anc = item->AncientDiscriminator != 0;
    const int tier = ComputeItemTierLocal(lv, exc, anc, e->maxTier);
    const int curState = m_EntryState[e->id];
    const int curTier = curState > 0 ? (curState - 1) : -1;
    if (tier <= curTier)
    {
        m.status_warn = true;
        m.status_text = "Este item não melhora o tier já registrado.";
        MarkAllDirty();
        return;
    }

    m_PendingRegSlot = serverSlot;
    m_PendingRegTier = tier;
    m_PendingFingerprint = FingerprintOf(item);
    m_ConfirmType = item->Type;
    m_ConfirmLevel = item->Level;
    m_ConfirmExc = exc ? 1 : 0;
    m_ConfirmAnc = anc ? 1 : 0;
    m_PickMode = false;
    m.pick_mode = false;
    m.pick_label = "Escolher item";

    m.confirm_name = e->name;
    char buf[160];
    std::snprintf(buf, sizeof(buf), "Nível +%d · slot %d", lv, serverSlot);
    m.confirm_level = buf;
    std::string opts;
    if (item->HasLuck) opts += "Luck ";
    if (item->HasSkill) opts += "Skill ";
    if (exc) opts += "Excellent ";
    if (anc) opts += "Ancient ";
    if (item->OptionLevel > 0)
    {
        std::snprintf(buf, sizeof(buf), "Opção +%d ", item->OptionLevel * 4);
        opts += buf;
    }
    m.confirm_opts = opts.empty() ? "Sem Luck, Skill, Excellent ou Ancient" : opts;
    std::snprintf(buf, sizeof(buf), "Será registrado como %s: %s", TierName(tier), FormatEntryBonus(*e, tier).c_str());
    m.confirm_tier = buf;

    std::string warn;
    const int rawTier = anc ? 4 : (exc ? 3 : (lv >= 13 ? 2 : (lv >= 9 ? 1 : 0)));
    if (rawTier > tier)
        warn += "O item vale mais que o tier que será registrado. ";
    if (item->HasLuck || item->HasSkill)
        warn += "O item tem Luck ou Skill. ";
    const int needed = tier <= 0 ? 0 : (tier == 1 ? 9 : 13);
    if (!exc && !anc && lv > needed)
        warn += "O nível é maior do que o necessário para este tier. ";
    if (WornSetPieceOf(item))
        warn += "Este item faz parte de um set que você está usando. ";
    else if (anc)
        warn += "O item pertence a um set Ancient. ";
    m_WarnNeeded = !warn.empty();
    if (m_WarnNeeded)
        warn += "Confirme de novo somente se quiser consumir este item.";
    m.warn_text = warn;
    m.confirm_open = true;
    m.warn_open = false;
    m.status_warn = false;
    MarkAllDirty();
}

bool CMuForjaCollectionWindow::UpdateMouseEvent()
{
    if (!IsVisible()) return true;
    // Inventory/Storage dock on top of the right edge; let them receive clicks/drags when pointer is within them.
    if (!m_View.GetModel().confirm_open && g_pNewUISystem)
    {
        if (g_pNewUISystem->IsVisible(INTERFACE_INVENTORY) && g_pMyInventory &&
            UI::RmlBridge::IsPointerWithin(g_pMyInventory->GetPlacedDocument() ? g_pMyInventory->GetPlacedDocument()->GetElementById("panel") : nullptr))
        {
            return true;
        }
        if (g_pNewUISystem->IsVisible(INTERFACE_STORAGE) && g_pStorageInventory &&
            UI::RmlBridge::IsPointerWithin(g_pStorageInventory->GetPlacedDocument() ? g_pStorageInventory->GetPlacedDocument()->GetElementById("panel") : nullptr))
        {
            return true;
        }
    }

    Rml::ElementDocument* doc = m_View.Document();
    const bool over = doc && UI::RmlBridge::IsPointerOver(doc);
    if (!over) return true;

    if (!m_View.GetModel().confirm_open && (IsPress(VK_LBUTTON) || IsRelease(VK_LBUTTON)))
    {
        if (CPickedItem* picked = CInventoryCtrl::GetPickedItem(); picked && picked->GetItem())
        {
            ITEM copy = *picked->GetItem();
            const STORAGE_TYPE src = picked->GetSourceStorageType();
            const bool bad = (src == STORAGE_TYPE::TRADE || src == STORAGE_TYPE::MYSHOP);
            int serverSlot = -1;
            if (src == STORAGE_TYPE::INVENTORY)
            {
                serverSlot = MAX_EQUIPMENT_INDEX + static_cast<int>(copy.y) * 8 + static_cast<int>(copy.x);
            }
            // Return the item to the inventory immediately; nothing is removed locally until the server confirms.
            CInventoryCtrl::BackupPickedItem();
            MouseLButton = false;
            MouseLButtonPop = false;
            MouseLButtonPush = false;
            OfferItem(&copy, serverSlot, bad || src != STORAGE_TYPE::INVENTORY);
            return false;
        }
    }

    return false;
}

bool CMuForjaCollectionWindow::UpdateKeyEvent()
{
    if (!IsVisible()) return true;
    if (IsPress(VK_ESCAPE))
    {
        if (m_View.GetModel().confirm_open)
        {
            auto& m = m_View.GetModel();
            m.confirm_open = false;
            m.warn_open = false;
            m_PendingRegSlot = -1;
            MarkAllDirty();
            return false;
        }
        Show(false);
        return false;
    }
    return true;
}

bool CMuForjaCollectionWindow::Update()
{
    ApplyPendingMessages();
    if (IsVisible())
    {
        {
            auto& m = m_View.GetModel();
            const bool invVis = g_pNewUISystem && (g_pNewUISystem->IsVisible(INTERFACE_INVENTORY) || g_pNewUISystem->IsVisible(INTERFACE_STORAGE));
            const bool ptrInInv = !m.confirm_open && g_pNewUISystem && (
                (g_pNewUISystem->IsVisible(INTERFACE_INVENTORY) && g_pMyInventory &&
                 UI::RmlBridge::IsPointerWithin(g_pMyInventory->GetPlacedDocument() ? g_pMyInventory->GetPlacedDocument()->GetElementById("panel") : nullptr)) ||
                (g_pNewUISystem->IsVisible(INTERFACE_STORAGE) && g_pStorageInventory &&
                 UI::RmlBridge::IsPointerWithin(g_pStorageInventory->GetPlacedDocument() ? g_pStorageInventory->GetPlacedDocument()->GetElementById("panel") : nullptr)));
            if (m.inv_open != invVis) { m.inv_open = invVis; m_View.MarkDirty("inv_open"); }
            if (m.under_inv != ptrInInv) { m.under_inv = ptrInInv; m_View.MarkDirty("under_inv"); }
            if (Rml::ElementDocument* doc = m_View.Document())
            {
                if (Rml::Element* panel = doc->GetElementById("panel"))
                {
                    panel->SetClass("inv-open", invVis);
                    panel->SetClass("under-inv", ptrInInv);
                }
            }
        }
        // Clicks on the Collection panel are consumed by RmlUi (pointer-events: auto),
        // so the legacy IsPress/IsRelease flags never reach UpdateMouseEvent.
        // Watch the physical/synthetic button edge and accept a held inventory item.
        {
            const bool down = Core::Input::IsKeyDown(VK_LBUTTON);
            const bool pressedEdge = down && !m_LButtonWasDown;
            const bool releasedEdge = !down && m_LButtonWasDown;
            m_LButtonWasDown = down;
            auto& m = m_View.GetModel();
            if (!m.confirm_open && (pressedEdge || releasedEdge))
            {
                const bool overInv = g_pNewUISystem && (
                    (g_pNewUISystem->IsVisible(INTERFACE_INVENTORY) && g_pMyInventory &&
                     UI::RmlBridge::IsPointerWithin(g_pMyInventory->GetPlacedDocument() ? g_pMyInventory->GetPlacedDocument()->GetElementById("panel") : nullptr)) ||
                    (g_pNewUISystem->IsVisible(INTERFACE_STORAGE) && g_pStorageInventory &&
                     UI::RmlBridge::IsPointerWithin(g_pStorageInventory->GetPlacedDocument() ? g_pStorageInventory->GetPlacedDocument()->GetElementById("panel") : nullptr)));
                if (!overInv && IsPointerOverCollectionPanel())
                {
                    if (CPickedItem* picked = CInventoryCtrl::GetPickedItem(); picked && picked->GetItem())
                    {
                        ITEM copy = *picked->GetItem();
                        const STORAGE_TYPE src = picked->GetSourceStorageType();
                        const bool bad = (src == STORAGE_TYPE::TRADE || src == STORAGE_TYPE::MYSHOP);
                        int serverSlot = -1;
                        if (src == STORAGE_TYPE::INVENTORY)
                            serverSlot = MAX_EQUIPMENT_INDEX + static_cast<int>(copy.y) * 8 + static_cast<int>(copy.x);
                        CInventoryCtrl::BackupPickedItem();
                        OfferItem(&copy, serverSlot, bad || src != STORAGE_TYPE::INVENTORY);
                    }
                }
            }
        }
        SyncSlotTargets();
        if (m_AwaitingSync && !m_Synced && (WorldTime - m_SyncRequestedAt) > 4000.0)
        {
            m_AwaitingSync = false;
            auto& model = m_View.GetModel();
            model.status_warn = true;
            model.status_text = "Servidor sem Coleção. A janela abre mesmo assim; os dados aparecem quando o servidor responder.";
            m_View.MarkDirty("status_text");
            m_View.MarkDirty("status_warn");
        }
    }
    return true;
}

bool CMuForjaCollectionWindow::Render()
{
    return true;
}

float CMuForjaCollectionWindow::GetLayerDepth()
{
    return 4.6f;
}
