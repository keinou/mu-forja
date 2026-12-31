#include "stdafx.h"
#include "UI/MuForja/MuForjaWindow.h"
#include "Network/Server/WSclient.h"
#include "UI/Core/WindowSystem.h"
#include "UI/MuForja/MuForjaPetFollower.h"

#include "Core/Utilities/StringUtils.h"
#include "Data/GameConfig/GameConfig.h"
#include "Engine/Object/ZzzCharacter.h"
#include "UI/RmlBridge/RmlPointer.h"
#include "Scenes/SceneCore.h"

#include <curl/curl.h>
#include <json.hpp>

#include <RmlUi/Core/DataModelHandle.h>
#include <RmlUi/Core/ElementDocument.h>
#include <RmlUi/Core/Event.h>

#include <algorithm>
#include <cstdio>

using namespace mu::ui::window;
using nlohmann::json;

namespace
{
constexpr int kSitePort = 3001;

size_t WriteToString(char* ptr, size_t size, size_t nmemb, void* userdata)
{
    auto* out = static_cast<std::string*>(userdata);
    out->append(ptr, size * nmemb);
    return size * nmemb;
}

std::string UrlEncode(const std::string& s)
{
    std::string out;
    char buf[4];
    for (unsigned char c : s)
    {
        if (std::isalnum(c) || c == '-' || c == '_' || c == '.' || c == '~')
            out.push_back(static_cast<char>(c));
        else
        {
            std::snprintf(buf, sizeof(buf), "%%%02X", c);
            out += buf;
        }
    }
    return out;
}

bool HttpRequest(const std::string& url, const std::string* postJson, std::string& body, long& status, std::string& error)
{
    CURL* curl = curl_easy_init();
    if (!curl)
    {
        error = "curl init";
        return false;
    }
    curl_easy_setopt(curl, CURLOPT_URL, url.c_str());
    curl_easy_setopt(curl, CURLOPT_WRITEFUNCTION, WriteToString);
    curl_easy_setopt(curl, CURLOPT_WRITEDATA, &body);
    curl_easy_setopt(curl, CURLOPT_CONNECTTIMEOUT, 4L);
    curl_easy_setopt(curl, CURLOPT_TIMEOUT, 10L);
    curl_easy_setopt(curl, CURLOPT_NOSIGNAL, 1L);
    curl_easy_setopt(curl, CURLOPT_FOLLOWLOCATION, 1L);
    curl_slist* headers = nullptr;
    if (postJson)
    {
        headers = curl_slist_append(headers, "Content-Type: application/json");
        curl_easy_setopt(curl, CURLOPT_HTTPHEADER, headers);
        curl_easy_setopt(curl, CURLOPT_POST, 1L);
        curl_easy_setopt(curl, CURLOPT_POSTFIELDS, postJson->c_str());
        curl_easy_setopt(curl, CURLOPT_POSTFIELDSIZE, static_cast<long>(postJson->size()));
    }
    const CURLcode rc = curl_easy_perform(curl);
    curl_easy_getinfo(curl, CURLINFO_RESPONSE_CODE, &status);
    if (headers)
        curl_slist_free_all(headers);
    curl_easy_cleanup(curl);
    if (rc != CURLE_OK)
    {
        error = curl_easy_strerror(rc);
        return false;
    }
    return true;
}

std::string Str(const json& j, const char* key, const std::string& def = "")
{
    auto it = j.find(key);
    if (it == j.end() || it->is_null())
        return def;
    if (it->is_string())
        return it->get<std::string>();
    if (it->is_number_integer())
        return std::to_string(it->get<long long>());
    if (it->is_number())
    {
        char b[32];
        std::snprintf(b, sizeof(b), "%g", it->get<double>());
        return b;
    }
    if (it->is_boolean())
        return it->get<bool>() ? "true" : "false";
    return def;
}

double Num(const json& j, const char* key, double def = 0)
{
    auto it = j.find(key);
    if (it == j.end() || !it->is_number())
        return def;
    return it->get<double>();
}

bool Bool(const json& j, const char* key)
{
    auto it = j.find(key);
    return it != j.end() && it->is_boolean() && it->get<bool>();
}

std::string Fmt(const char* fmt, double v)
{
    char b[64];
    std::snprintf(b, sizeof(b), fmt, v);
    return b;
}

std::string FormatIntWithDots(long long value)
{
    const bool neg = value < 0;
    std::string s = std::to_string(neg ? -value : value);
    std::string out;
    int count = 0;
    for (int i = static_cast<int>(s.size()) - 1; i >= 0; --i)
    {
        if (count > 0 && count % 3 == 0)
            out.push_back('.');
        out.push_back(s[i]);
        ++count;
    }
    if (neg)
        out.push_back('-');
    std::reverse(out.begin(), out.end());
    return out;
}

std::string TierPt(const std::string& tier)
{
    if (tier == "normal") return "Normal";
    if (tier == "golden") return "Dourado";
    if (tier == "boss") return "Chefe";
    return tier;
}

const char* SellCurrencyApi(int idx)
{
    static const char* kApi[] = {"zen", "bless", "soul", "chaos", "life", "creation"};
    return (idx >= 0 && idx < 6) ? kApi[idx] : "bless";
}

const char* SellCurrencyLabel(int idx)
{
    static const char* kLbl[] = {"Zen", "Bless", "Soul", "Chaos", "Life", "Creation"};
    return (idx >= 0 && idx < 6) ? kLbl[idx] : "Bless";
}
} // namespace

CMuForjaWindow::CMuForjaWindow() = default;

CMuForjaWindow::~CMuForjaWindow()
{
    Release();
}

bool CMuForjaWindow::Create(CManager* pNewUIMng)
{
    if (pNewUIMng == nullptr)
        return false;
    m_pNewUIMng = pNewUIMng;
    m_pNewUIMng->AddUIObj(INTERFACE_MUFORJA, this);
    Show(false);
    return true;
}

void CMuForjaWindow::Release()
{
    for (auto& t : m_Threads)
    {
        if (t.joinable())
            t.join();
    }
    m_Threads.clear();
    m_View.Release();
    if (m_pNewUIMng)
    {
        m_pNewUIMng->RemoveUIObj(INTERFACE_MUFORJA);
        m_pNewUIMng = nullptr;
    }
}

void CMuForjaWindow::Show(bool bShow)
{
    CObject::Show(bShow);
    SyncVisibility();
}

void CMuForjaWindow::SyncVisibility()
{
    Rml::ElementDocument* doc = m_View.Document();
    if (!doc)
        return;
    const bool want = IsVisible() && SceneFlag == MAIN_SCENE;
    if (want && !m_DocShown)
        doc->Show();
    else if (!want && m_DocShown)
        doc->Hide();
    m_DocShown = want;
}

std::string CMuForjaWindow::CurrentCharacter() const
{
    if (!Hero || Hero->ID[0] == 0)
        return {};
    return StringUtils::WideToNarrow(Hero->ID);
}

std::string CMuForjaWindow::ApiBase() const
{
    std::string host;
    if (szServerIpAddress != nullptr && szServerIpAddress[0] != 0)
        host = StringUtils::WideToNarrow(szServerIpAddress);
    if (host.empty())
        host = StringUtils::WideToNarrow(GameConfig::GetInstance().GetServerIP().c_str());
    if (host.empty() || host == "127.0.0.1" || host == "localhost")
        host = "10.147.18.162";
    if (host.find(':') != std::string::npos && host.front() != '[')
        host = "[" + host + "]";
    return "http://" + host + ":" + std::to_string(kSitePort);
}

CMuForjaWindow::Job CMuForjaWindow::MakeFetchJob(int tab, const std::string& character, int delayMs) const
{
    const Model& m = m_View.GetModel();
    Job job;
    job.kind = Job::Fetch;
    job.tab = tab;
    job.character = character;
    job.delayMs = delayMs;
    job.category = m.marketCategory;
    job.currency = m.marketCurrency;
    job.excellent = m.marketExcellent;
    job.luck = m.marketLuck;
    job.skill = m.marketSkill;
    job.ancient = m.marketAncient;
    job.dungeonTier = m.dungeonTier;
    job.dungeonMode = m.dungeonMode == "party" ? "party" : "solo";
    return job;
}

void CMuForjaWindow::UpdateSellPriceText()
{
    Model& m = m_View.GetModel();
    m.sellPriceText = FormatIntWithDots(m.sellPrice) + " " + SellCurrencyLabel(m.sellCurrency);
    m_View.MarkDirty("sell_price");
    m_View.MarkDirty("sell_price_text");
}

void CMuForjaWindow::OpenTab(int tab)
{
    if (tab < TAB_BESTIARY || tab > TAB_DUNGEON)
        tab = TAB_BESTIARY;
    Model& m = m_View.GetModel();
    m.activeTab = tab;
    Show(true);
    const std::string character = CurrentCharacter();
    m.character = character.empty() ? "(entre no jogo com um personagem)" : character;
    m_View.MarkDirty("active_tab");
    m_View.MarkDirty("character");
    if (!character.empty())
        StartJob(MakeFetchJob(tab, character));
}

void CMuForjaWindow::ToggleTab(int tab)
{
    if (IsVisible() && m_View.GetModel().activeTab == tab)
        Show(false);
    else
        OpenTab(tab);
}

void CMuForjaWindow::StartJob(const Job& job)
{
    Model& m = m_View.GetModel();
    m.loading = true;
    m.status = job.kind == Job::Equip ? "Atualizando pet..."
             : (job.kind == Job::MarketBuy || job.kind == Job::MarketCancel) ? "Processando..."
             : "Carregando...";
    m_View.MarkDirty("loading");
    m_View.MarkDirty("status");
    ++m_Pending;

    const std::string base = ApiBase();
    m_Threads.emplace_back([this, job, base]()
    {
        if (job.delayMs > 0)
            std::this_thread::sleep_for(std::chrono::milliseconds(job.delayMs));
        Result r;
        r.job = job;
        const std::string c = UrlEncode(job.character);
        if (job.kind == Job::Fetch)
        {
            if (job.tab == TAB_DUNGEON)
            {
                const int t = std::max(1, std::min(5, job.dungeonTier));
                std::string url = base + "/api/dungeons?dungeon=cripta_da_forja&tier=" + std::to_string(t)
                    + "&mode=" + (job.dungeonMode == "party" ? "party" : "solo");
                if (!c.empty())
                    url += "&character=" + c;
                r.ok = HttpRequest(url, nullptr, r.body, r.httpStatus, r.error);
            }
            else if (job.tab == TAB_MARKET)
            {
                static const char* kCat[] = {"all", "weapon", "armor", "wing", "jewel", "other"};
                static const char* kCur[] = {"", "zen", "bless", "soul", "chaos", "life", "creation"};
                std::string url = base + "/api/market?character=" + c;
                if (job.category > 0 && job.category < 6)
                    url += std::string("&category=") + kCat[job.category];
                if (job.currency > 0 && job.currency < 7)
                    url += std::string("&currency=") + kCur[job.currency];
                if (job.excellent)
                    url += "&excellent=1";
                if (job.luck)
                    url += "&luck=1";
                if (job.skill)
                    url += "&skill=1";
                if (job.ancient)
                    url += "&ancient=1";
                r.ok = HttpRequest(url, nullptr, r.body, r.httpStatus, r.error);
            }
            else
            {
                const char* path = job.tab == TAB_BESTIARY ? "/api/bestiary?character="
                                 : job.tab == TAB_PASS ? "/api/battlepass?character="
                                                       : "/api/vip?character=";
                r.ok = HttpRequest(base + path + c, nullptr, r.body, r.httpStatus, r.error);
            }
        }
        else if (job.kind == Job::MarketBuy || job.kind == Job::MarketCancel)
        {
            json payload;
            payload["character"] = job.character;
            payload["listingId"] = job.listingId;
            const std::string body = payload.dump();
            const char* path = job.kind == Job::MarketBuy ? "/api/market/buy" : "/api/market/cancel";
            r.ok = HttpRequest(base + path, &body, r.body, r.httpStatus, r.error);
        }
        else
        {
            json payload;
            payload["character"] = job.character;
            if (job.unequip)
                payload["monsterNumber"] = nullptr;
            else
                payload["monsterNumber"] = job.monsterNumber;
            const std::string body = payload.dump();
            r.ok = HttpRequest(base + "/api/pets/equip", &body, r.body, r.httpStatus, r.error);
        }
        std::lock_guard<std::mutex> lock(m_Mutex);
        m_Results.push_back(std::move(r));
    });
}

void CMuForjaWindow::ApplyResults()
{
    std::vector<Result> results;
    {
        std::lock_guard<std::mutex> lock(m_Mutex);
        results.swap(m_Results);
    }
    if (results.empty())
        return;

    Model& m = m_View.GetModel();
    for (auto& r : results)
    {
        if (m_Pending > 0)
            --m_Pending;
        if (!r.ok)
        {
            m.status = "Sem conexão com o site MU FORJA (" + r.error + ")";
            continue;
        }
        if (r.job.kind == Job::MarketBuy || r.job.kind == Job::MarketCancel)
        {
            std::string msg;
            try { msg = Str(json::parse(r.body), "message"); } catch (...) {}
            if (msg.empty())
                msg = (r.httpStatus >= 200 && r.httpStatus < 300) ? "Operação concluída." : "Não foi possível concluir a operação.";
            m.status = msg;
            StartJob(MakeFetchJob(TAB_MARKET, r.job.character));
            m_View.MarkDirty("status");
            continue;
        }
        if (r.job.kind == Job::Equip)
        {
            if (r.httpStatus >= 200 && r.httpStatus < 300)
                m.status = r.job.unequip ? "Pet desequipado." : "Pet equipado!";
            else
            {
                std::string msg;
                try { msg = Str(json::parse(r.body), "error"); } catch (...) {}
                m.status = msg.empty() ? "Não foi possível atualizar o pet." : msg;
            }
            MuForja::RequestPetFollowerRefresh();
            StartJob(MakeFetchJob(TAB_BESTIARY, r.job.character));
            m_View.MarkDirty("status");
            continue;
        }
        if (r.httpStatus < 200 || r.httpStatus >= 300)
        {
            std::string msg;
            try { msg = Str(json::parse(r.body), "error"); } catch (...) {}
            m.status = msg.empty() ? ("Erro HTTP " + std::to_string(r.httpStatus)) : msg;
            continue;
        }
        try
        {
            m_LoadedCharacter = r.job.character;
            if (r.job.tab == TAB_BESTIARY)
                ApplyBestiary(r.body);
            else if (r.job.tab == TAB_PASS)
                ApplyPass(r.body);
            else if (r.job.tab == TAB_VIP)
                ApplyVip(r.body);
            else if (r.job.tab == TAB_MARKET)
                ApplyMarket(r.body);
            else if (r.job.dungeonMode == (m.dungeonMode == "party" ? "party" : "solo")
                && r.job.dungeonTier == m.dungeonTier)
                ApplyDungeon(r.body);   // ignore stale responses from a previous Solo/Party selection
            m.status.clear();
        }
        catch (const std::exception& ex)
        {
            m.status = std::string("Resposta inválida: ") + ex.what();
        }
    }
    m.loading = m_Pending > 0;
    m_View.MarkDirty("loading");
    m_View.MarkDirty("status");
}

void CMuForjaWindow::ApplyBestiary(const std::string& body)
{
    m_BestiaryJson = body;
    const json j = json::parse(body);
    Model& m = m_View.GetModel();
    const int unlocked = static_cast<int>(Num(j, "unlocked"));
    const int catalog = static_cast<int>(Num(j, "catalogSize"));
    m.bestiarySummary = std::to_string(unlocked) + " / " + std::to_string(catalog) + " Desbloqueados";

    m.equippedPet = "Pet equipado: Nenhum";
    m.hasEquippedPet = false;
    auto eq = j.find("equipped");
    if (eq != j.end() && eq->is_object())
    {
        m.equippedPet = "Pet equipado: " + Str(*eq, "monster_name", Str(*eq, "monsterName"));
        m.hasEquippedPet = true;
    }
    else if (eq != j.end() && eq->is_number())
    {
        m.hasEquippedPet = true;
        m.equippedPet = "Pet equipado: #" + std::to_string(eq->get<int>());
    }

    m.bestHp = "+0";
    m.bestPhys = "+0";
    m.bestWiz = "+0";
    m.bestDef = "+0";
    m.bestZen = "+0.0%";
    auto b = j.find("bonuses");
    if (b != j.end() && b->is_object())
    {
        m.bestHp = "+" + Str(*b, "max_hp", "0");
        m.bestPhys = "+" + Str(*b, "phys_dmg", "0");
        m.bestWiz = "+" + Str(*b, "wiz_dmg", "0");
        m.bestDef = "+" + Str(*b, "defense", "0");
        m.bestZen = "+" + Fmt("%.1f", Num(*b, "money") * 100.0) + "%";
    }
    if (eq != j.end() && eq->is_number() && j.contains("entries"))
    {
        for (const auto& e : j["entries"])
            if (static_cast<int>(Num(e, "monster_number", -1)) == eq->get<int>())
                m.equippedPet = "Pet equipado: " + Str(e, "monster_name");
    }
    RebuildBestiaryRows();
    m_View.MarkDirty("bestiary_summary");
    m_View.MarkDirty("equipped_pet");
    m_View.MarkDirty("has_equipped_pet");
    m_View.MarkDirty("best_hp");
    m_View.MarkDirty("best_phys");
    m_View.MarkDirty("best_wiz");
    m_View.MarkDirty("best_def");
    m_View.MarkDirty("best_zen");
}

void CMuForjaWindow::RebuildBestiaryRows()
{
    Model& m = m_View.GetModel();
    m.bestiary.clear();
    if (!m_BestiaryJson.empty())
    {
        const json j = json::parse(m_BestiaryJson);
        auto entries = j.find("entries");
        if (entries != j.end() && entries->is_array())
        {
            for (const auto& e : *entries)
            {
                BestiaryRow row;
                row.number = static_cast<int>(Num(e, "monster_number"));
                row.name = Str(e, "monster_name");
                row.level = "Lv " + Str(e, "monster_level");
                row.tier = TierPt(Str(e, "tier"));
                const long long kills = static_cast<long long>(Num(e, "kills"));
                const long long req = static_cast<long long>(Num(e, "kills_required", 1));
                row.unlocked = Bool(e, "unlocked");
                row.equipped = Bool(e, "equipped");
                if (m.bestiaryFilter == 1 && !row.unlocked)
                    continue;
                if (m.bestiaryFilter == 2 && (row.unlocked || kills <= 0))
                    continue;
                row.progress = std::to_string(kills) + " / " + std::to_string(req);
                const double pct = req > 0 ? std::min(100.0, 100.0 * static_cast<double>(kills) / static_cast<double>(req)) : 0.0;
                row.percent = Fmt("%.1f", pct) + "%";
                row.bonus = Str(e, "bonus_label");
                row.action = row.equipped ? "Equipado" : (row.unlocked ? "Equipar" : "Bloqueado");
                m.bestiary.push_back(std::move(row));
            }
        }
    }
    m_View.MarkDirty("bestiary");
}

void CMuForjaWindow::ApplyPass(const std::string& body)
{
    const json j = json::parse(body);
    Model& m = m_View.GetModel();
    m.passTitle = Str(j, "title", "Passe da Forja");
    const int xpPerLevel = static_cast<int>(Num(j, "xpPerLevel", 400));
    const int maxLevel = static_cast<int>(Num(j, "maxLevel", 30));

    int level = 1, xp = 0, claimedFree = 0, claimedPremium = 0;
    bool premium = false;
    json progress = json::object();
    auto p = j.find("progress");
    if (p != j.end() && p->is_object())
        progress = *p;
    level = static_cast<int>(Num(progress, "level", 1));
    xp = static_cast<int>(Num(progress, "xp"));
    premium = Bool(progress, "is_premium");
    claimedFree = static_cast<int>(Num(progress, "claimed_free_level"));
    claimedPremium = static_cast<int>(Num(progress, "claimed_premium_level"));

    const int inLevel = xpPerLevel > 0 ? xp % xpPerLevel : 0;
    m.passLevel = "Level " + std::to_string(level) + " / " + std::to_string(maxLevel);
    m.passXp = FormatIntWithDots(xp) + " XP  (" + std::to_string(inLevel) + " / " + std::to_string(xpPerLevel) + " p/ próx.)";
    m.passPercent = Fmt("%.1f", xpPerLevel > 0 ? std::min(100.0, 100.0 * inLevel / xpPerLevel) : 0.0) + "%";
    if (level >= maxLevel)
        m.passPercent = "100%";
    m.passPremium = premium ? "Premium: Ativa" : "Premium: Inativa";

    m.missions.clear();
    auto ms = j.find("missions");
    if (ms != j.end() && ms->is_array())
    {
        for (const auto& mi : *ms)
        {
            PassMission pm;
            pm.label = Str(mi, "label");
            const std::string field = Str(mi, "field");
            const long long value = static_cast<long long>(Num(progress, field.c_str()));
            auto goal = mi.find("goal");
            if (goal != mi.end() && goal->is_number())
                pm.progress = std::to_string(value) + " / " + std::to_string(goal->get<long long>());
            else
                pm.progress = std::to_string(value);
            m.missions.push_back(std::move(pm));
        }
    }

    m.rewards.clear();
    auto rw = j.find("rewards");
    if (rw != j.end() && rw->is_array())
    {
        for (int lv = 1; lv <= maxLevel; ++lv)
        {
            PassReward pr;
            pr.level = std::to_string(lv);
            for (const auto& r : *rw)
            {
                if (static_cast<int>(Num(r, "level")) != lv)
                    continue;
                if (Str(r, "track") == "premium")
                    pr.premiumReward = Str(r, "reward_label");
                else
                    pr.freeReward = Str(r, "reward_label");
            }
            auto state = [&](int claimed, bool allowed) -> Rml::String
            {
                if (!allowed) return "Premium";
                if (lv <= claimed) return "Resgatado";
                if (lv <= level) return "Disponível";
                return "Bloqueado";
            };
            pr.freeState = state(claimedFree, true);
            pr.premiumState = state(claimedPremium, premium);
            m.rewards.push_back(std::move(pr));
        }
    }
    m_View.MarkDirty("pass_title");
    m_View.MarkDirty("pass_level");
    m_View.MarkDirty("pass_xp");
    m_View.MarkDirty("pass_percent");
    m_View.MarkDirty("pass_premium");
    m_View.MarkDirty("missions");
    m_View.MarkDirty("rewards");
}

void CMuForjaWindow::ApplyVip(const std::string& body)
{
    const json j = json::parse(body);
    Model& m = m_View.GetModel();
    const bool active = Bool(j, "active");
    const bool expired = Bool(j, "expired");
    m.vipIsActive = active;
    m.vipTierHeading = active ? "CONTA VIP" : "CONTA FREE";

    const std::string exp = Str(j, "expiresAt");
    const std::string expDate = exp.empty() ? "" : exp.substr(0, std::min<size_t>(10, exp.size()));
    if (active)
        m.vipStatusLine = expDate.empty() ? "Status: Ativo" : ("Status: Ativo  ·  Válido até " + expDate);
    else if (expired)
        m.vipStatusLine = expDate.empty() ? "Status: VIP Expirado" : ("Status: Expirado em " + expDate);
    else
        m.vipStatusLine = "Status: Conta Free (sem assinatura ativa)";

    const int expBonus = static_cast<int>(Num(j, "expBonusPercent", active ? 25 : 0));
    const int resetDisc = static_cast<int>(Num(j, "resetDiscountPercent", active ? 25 : 0));
    const int totalVaults = static_cast<int>(Num(j, "totalVaults", active ? 3 : 1));
    const int chaosBonus = static_cast<int>(Num(j, "chaosBonusPercent", active ? 10 : 0));
    const int dailyDungeons = static_cast<int>(Num(j, "dailyDungeonLimit", active ? 3 : 1));

    m.vipBadges.clear();
    if (active)
    {
        m.vipBadges.push_back("+" + std::to_string(expBonus) + "% EXP");
        m.vipBadges.push_back("-" + std::to_string(resetDisc) + "% Reset");
        m.vipBadges.push_back(std::to_string(totalVaults) + " Baús");
        m.vipBadges.push_back("+" + std::to_string(chaosBonus) + "% Chaos/Joias");
        m.vipBadges.push_back(std::to_string(dailyDungeons) + " Dungeons/dia");
    }
    else
    {
        m.vipBadges.push_back("+0% EXP");
        m.vipBadges.push_back("1 Baú");
        m.vipBadges.push_back("1 Dungeon/dia");
    }

    m.vipPlanExp = "+25% EXP e Master EXP";
    m.vipPlanReset = "-25% Zen no /reset";
    m.vipPlanVaults = "3 Baús (Baú 1/2/3)";
    m.vipPlanChaos = "+10% Chaos & Joias";
    m.vipPlanDungeons = "3 entradas / dia";

    m_View.MarkDirty("vip_is_active");
    m_View.MarkDirty("vip_tier_heading");
    m_View.MarkDirty("vip_status_line");
    m_View.MarkDirty("vip_badges");
    m_View.MarkDirty("vip_plan_exp");
    m_View.MarkDirty("vip_plan_reset");
    m_View.MarkDirty("vip_plan_vaults");
    m_View.MarkDirty("vip_plan_chaos");
    m_View.MarkDirty("vip_plan_dungeons");
}

void CMuForjaWindow::ApplyMarket(const std::string& body)
{
    const json j = json::parse(body);
    Model& m = m_View.GetModel();

    const int pending = static_cast<int>(Num(j, "pendingDeliveries"));
    int own = 0;
    auto ownList = j.find("ownListings");
    if (ownList != j.end() && ownList->is_array())
        own = static_cast<int>(ownList->size());
    m.marketPending = "Entregas: " + std::to_string(pending) + "  ·  Meus anúncios: " + std::to_string(own);

    auto curLabel = [](const std::string& c) -> std::string {
        if (c == "bless") return "Bless";
        if (c == "soul") return "Soul";
        if (c == "chaos") return "Chaos";
        if (c == "life") return "Life";
        if (c == "creation") return "Creation";
        return "Zen";
    };

    m.market.clear();
    auto list = j.find("listings");
    if (list != j.end() && list->is_array())
    {
        for (const auto& l : *list)
        {
            MarketRow row;
            row.id = static_cast<long long>(Num(l, "id"));
            row.idText = "#" + std::to_string(row.id);
            const int level = static_cast<int>(Num(l, "itemLevel"));
            const int exc = static_cast<int>(Num(l, "excellentCount"));
            row.excellent = exc > 0;
            row.name = std::string(exc > 0 ? "Excellent " : "") + std::string(Bool(l, "isAncient") ? "Ancient " : "") + Str(l, "itemName")
                + (level > 0 ? " +" + std::to_string(level) : "");
            std::string badges;
            auto add = [&](const std::string& s) { if (!badges.empty()) badges += ", "; badges += s; };
            if (exc > 0) add("Exc x" + std::to_string(exc));
            if (Bool(l, "isAncient")) add("Ancient");
            if (Bool(l, "hasSkill")) add("Skill");
            if (Bool(l, "hasLuck")) add("Luck");
            const int opt = static_cast<int>(Num(l, "optionLevel"));
            if (opt > 0) add("Op+" + std::to_string(opt * 4));
            const int sockets = static_cast<int>(Num(l, "socketCount"));
            if (sockets > 0) add("Sock " + std::to_string(sockets));
            row.badges = badges.empty() ? "-" : badges;
            row.summary = Str(l, "optionsSummary");
            row.seller = Str(l, "seller");
            row.own = Bool(l, "own");
            if (row.own)
                row.seller += " (seu)";
            row.price = Str(l, "price", "0") + " " + curLabel(Str(l, "currency"));
            row.action = row.own ? "Cancelar" : "Comprar";
            row.itemGroup = static_cast<int>(Num(l, "itemGroup"));
            row.itemNumber = static_cast<int>(Num(l, "itemNumber"));
            row.itemLevel = level;
            row.durability = static_cast<int>(Num(l, "durability"));
            row.hasSkill = Bool(l, "hasSkill");
            row.hasLuck = Bool(l, "hasLuck");
            row.optionLevel = static_cast<int>(Num(l, "optionLevel"));
            row.excellentCount = exc;
            row.isAncient = Bool(l, "isAncient");
            row.socketCount = static_cast<int>(Num(l, "socketCount"));
            row.rawName = Str(l, "itemName");
            row.optionsSummary = Str(l, "optionsSummary");
            m.market.push_back(std::move(row));
        }
    }

    // Parse bagItems for the in-game Sell Item UI
    m.bagItems.clear();
    bool stillHasSelected = false;
    auto bag = j.find("bagItems");
    if (bag != j.end() && bag->is_array())
    {
        for (const auto& bi : *bag)
        {
            BagItem item;
            item.slot = static_cast<int>(Num(bi, "slot", -1));
            if (item.slot < 0)
                continue;
            const std::string name = Str(bi, "name", Str(bi, "itemName", "Item"));
            const int lv = static_cast<int>(Num(bi, "level", Num(bi, "itemLevel", 0)));
            item.slotLabel = "Slot #" + std::to_string(item.slot);
            item.displayName = name + (lv > 0 ? (" +" + std::to_string(lv)) : "");
            item.options = Str(bi, "optionsSummary", Str(bi, "options"));
            if (item.slot == m.sellSlot)
            {
                stillHasSelected = true;
                m.sellItemTitle = item.displayName + " (" + item.slotLabel + ")";
                m.sellItemMeta = item.options.empty() ? "Item sem opções extras" : item.options;
            }
            m.bagItems.push_back(std::move(item));
        }
    }
    m.bagCountLabel = std::to_string(m.bagItems.size()) + (m.bagItems.size() == 1 ? " item" : " itens");
    if (!stillHasSelected)
    {
        m.sellSlot = -1;
        m.sellItemTitle = "Selecione um item à esquerda";
        m.sellItemMeta = "Clique em um item do inventário para escolher moeda e preço.";
    }

    m.marketTipVisible = false;
    m_View.MarkDirty("market_pending");
    m_View.MarkDirty("market");
    m_View.MarkDirty("market_tip_visible");
    m_View.MarkDirty("bag_items");
    m_View.MarkDirty("bag_count_label");
    m_View.MarkDirty("sell_slot");
    m_View.MarkDirty("sell_item_title");
    m_View.MarkDirty("sell_item_meta");
}

void CMuForjaWindow::ApplyDungeon(const std::string& body)
{
    const json j = json::parse(body);
    Model& m = m_View.GetModel();
    const int selTier = static_cast<int>(Num(j, "selectedTier", m.dungeonTier));
    m.dungeonTier = std::max(1, std::min(5, selTier));

    if (j.contains("dailyLimit") && j["dailyLimit"].is_number())
    {
        const int used = static_cast<int>(Num(j, "dailyUsed", 0));
        const int limit = static_cast<int>(Num(j, "dailyLimit", 1));
        const int remaining = std::max(0, limit - used);
        m.dungeonDaily = std::to_string(remaining) + "/" + std::to_string(limit);
    }
    else
    {
        m.dungeonDaily = "—";
    }

    auto tm = j.find("tierMeta");
    if (tm != j.end() && tm->is_object())
    {
        const std::string tName = Str(*tm, "name", "Normal");
        const std::string rec = Str(*tm, "recommended", "Lv 150+");
        const std::string boss = Str(*tm, "bossName", "Gorgon");
        const int waves = static_cast<int>(Num(*tm, "waves", 3));
        const int mobs = static_cast<int>(Num(*tm, "mobsPerWave", 8));
        const double hpMult = Num(*tm, "hpMultiplier", 1.0);
        m.dungeonTitle = "Tier " + std::to_string(m.dungeonTier) + " — " + tName;
        m.dungeonBoss = boss + " (HP " + Fmt("%.1f", hpMult) + "x)";
        m.dungeonWaves = std::to_string(waves) + " waves · " + std::to_string(mobs) + " mobs/wave";
        m.dungeonRec = rec;
        auto rw = tm->find("rewards");
        if (rw != tm->end() && rw->is_object())
            m.dungeonReward = Str(*rw, "summary");
        else
            m.dungeonReward = "Recompensa enviada ao Banco de Joias";
    }

    m.dungeonRank.clear();
    const bool partyMode = m.dungeonMode == "party";
    auto rk = j.find("ranking");
    if (rk == j.end() || !rk->is_array())
        rk = j.find(partyMode ? "partyRanking" : "soloRanking");
    if (rk != j.end() && rk->is_array())
    {
        for (const auto& r : *rk)
        {
            DungeonRankRow row;
            row.rank = "#" + std::to_string(static_cast<int>(Num(r, "rank", 0)));
            row.leader = Str(r, "leaderName");
            row.members = Str(r, "partyMembers");
            const int pSize = static_cast<int>(Num(r, "partySize", 1));
            const std::string rMode = Str(r, "mode");
            if (rMode == "party" || (rMode.empty() && pSize > 1))
                row.mode = "Grupo (" + std::to_string(std::max(1, pSize)) + ")";
            else if (rMode == "solo" || rMode.empty())
                row.mode = "Solo";
            else
                row.mode = rMode;
            row.time = Str(r, "formattedTime");
            // Older API builds ignore ?mode= and return a mixed list: keep only rows of the selected mode.
            const bool rowParty = rMode == "party" || (rMode != "solo" && pSize > 1);
            if (rowParty != partyMode)
                continue;
            row.rank = "#" + std::to_string(static_cast<int>(m.dungeonRank.size()) + 1);
            m.dungeonRank.push_back(std::move(row));
        }
    }

    m_View.MarkDirty("dungeon_tier");
    m_View.MarkDirty("dungeon_mode");
    m_View.MarkDirty("dungeon_daily");
    m_View.MarkDirty("dungeon_title");
    m_View.MarkDirty("dungeon_boss");
    m_View.MarkDirty("dungeon_waves");
    m_View.MarkDirty("dungeon_rec");
    m_View.MarkDirty("dungeon_reward");
    m_View.MarkDirty("dungeon_rank");
}

void CMuForjaWindow::BindModel(Rml::DataModelConstructor& c, Model& model)
{
    c.Bind("active_tab", &model.activeTab);
    c.Bind("character", &model.character);
    c.Bind("status", &model.status);
    c.Bind("loading", &model.loading);

    // Bestiary
    c.Bind("bestiary_summary", &model.bestiarySummary);
    c.Bind("equipped_pet", &model.equippedPet);
    c.Bind("has_equipped_pet", &model.hasEquippedPet);
    c.Bind("best_hp", &model.bestHp);
    c.Bind("best_phys", &model.bestPhys);
    c.Bind("best_wiz", &model.bestWiz);
    c.Bind("best_def", &model.bestDef);
    c.Bind("best_zen", &model.bestZen);
    c.Bind("bestiary_filter", &model.bestiaryFilter);

    auto bRow = c.RegisterStruct<BestiaryRow>();
    bRow.RegisterMember("number", &BestiaryRow::number);
    bRow.RegisterMember("name", &BestiaryRow::name);
    bRow.RegisterMember("level", &BestiaryRow::level);
    bRow.RegisterMember("tier", &BestiaryRow::tier);
    bRow.RegisterMember("progress", &BestiaryRow::progress);
    bRow.RegisterMember("percent", &BestiaryRow::percent);
    bRow.RegisterMember("bonus", &BestiaryRow::bonus);
    bRow.RegisterMember("action", &BestiaryRow::action);
    bRow.RegisterMember("unlocked", &BestiaryRow::unlocked);
    bRow.RegisterMember("equipped", &BestiaryRow::equipped);
    c.RegisterArray<std::vector<BestiaryRow>>();
    c.Bind("bestiary", &model.bestiary);

    // Battle Pass
    c.Bind("pass_title", &model.passTitle);
    c.Bind("pass_level", &model.passLevel);
    c.Bind("pass_xp", &model.passXp);
    c.Bind("pass_percent", &model.passPercent);
    c.Bind("pass_premium", &model.passPremium);

    auto mRow = c.RegisterStruct<PassMission>();
    mRow.RegisterMember("label", &PassMission::label);
    mRow.RegisterMember("progress", &PassMission::progress);
    c.RegisterArray<std::vector<PassMission>>();
    c.Bind("missions", &model.missions);

    auto rRow = c.RegisterStruct<PassReward>();
    rRow.RegisterMember("level", &PassReward::level);
    rRow.RegisterMember("free", &PassReward::freeReward);
    rRow.RegisterMember("free_state", &PassReward::freeState);
    rRow.RegisterMember("premium", &PassReward::premiumReward);
    rRow.RegisterMember("premium_state", &PassReward::premiumState);
    c.RegisterArray<std::vector<PassReward>>();
    c.Bind("rewards", &model.rewards);

    // VIP
    c.Bind("vip_is_active", &model.vipIsActive);
    c.Bind("vip_tier_heading", &model.vipTierHeading);
    c.Bind("vip_status_line", &model.vipStatusLine);
    c.RegisterArray<std::vector<Rml::String>>();
    c.Bind("vip_badges", &model.vipBadges);
    c.Bind("vip_plan_exp", &model.vipPlanExp);
    c.Bind("vip_plan_reset", &model.vipPlanReset);
    c.Bind("vip_plan_vaults", &model.vipPlanVaults);
    c.Bind("vip_plan_chaos", &model.vipPlanChaos);
    c.Bind("vip_plan_dungeons", &model.vipPlanDungeons);

    // Market
    c.Bind("market_mode", &model.marketMode);
    c.Bind("market_category", &model.marketCategory);
    c.Bind("market_currency", &model.marketCurrency);
    c.Bind("market_excellent", &model.marketExcellent);
    c.Bind("market_luck", &model.marketLuck);
    c.Bind("market_skill", &model.marketSkill);
    c.Bind("market_ancient", &model.marketAncient);
    c.Bind("market_pending", &model.marketPending);

    auto kRow = c.RegisterStruct<MarketRow>();
    kRow.RegisterMember("id", &MarketRow::id);
    kRow.RegisterMember("id_text", &MarketRow::idText);
    kRow.RegisterMember("name", &MarketRow::name);
    kRow.RegisterMember("summary", &MarketRow::summary);
    kRow.RegisterMember("badges", &MarketRow::badges);
    kRow.RegisterMember("seller", &MarketRow::seller);
    kRow.RegisterMember("price", &MarketRow::price);
    kRow.RegisterMember("action", &MarketRow::action);
    kRow.RegisterMember("own", &MarketRow::own);
    kRow.RegisterMember("excellent", &MarketRow::excellent);
    c.RegisterArray<std::vector<MarketRow>>();
    c.Bind("market", &model.market);

    // Market Sell UI
    auto bItem = c.RegisterStruct<BagItem>();
    bItem.RegisterMember("slot", &BagItem::slot);
    bItem.RegisterMember("slot_label", &BagItem::slotLabel);
    bItem.RegisterMember("display_name", &BagItem::displayName);
    bItem.RegisterMember("options", &BagItem::options);
    c.RegisterArray<std::vector<BagItem>>();
    c.Bind("bag_items", &model.bagItems);
    c.Bind("bag_count_label", &model.bagCountLabel);
    c.Bind("sell_slot", &model.sellSlot);
    c.Bind("sell_item_title", &model.sellItemTitle);
    c.Bind("sell_item_meta", &model.sellItemMeta);
    c.Bind("sell_currency", &model.sellCurrency);
    c.Bind("sell_price", &model.sellPrice);
    c.Bind("sell_price_text", &model.sellPriceText);

    // Market hover tooltip
    c.Bind("market_tip_visible", &model.marketTipVisible);
    c.Bind("market_tip_title", &model.marketTipTitle);
    c.Bind("market_tip_rarity", &model.marketTipRarity);
    c.Bind("market_tip_meta", &model.marketTipMeta);
    auto tLine = c.RegisterStruct<TooltipLine>();
    tLine.RegisterMember("text", &TooltipLine::text);
    tLine.RegisterMember("tone", &TooltipLine::tone);
    c.RegisterArray<std::vector<TooltipLine>>();
    c.Bind("market_tip_lines", &model.marketTipLines);
    c.Bind("market_tip_footer", &model.marketTipFooter);

    c.BindEventCallback("forja_market_hover",
        [this](Rml::DataModelHandle, Rml::Event&, const Rml::VariantList& args)
        {
            if (args.size() != 1)
                return;
            const long long id = static_cast<long long>(args[0].Get<double>(0));
            Model& m = m_View.GetModel();
            const MarketRow* found = nullptr;
            for (const auto& row : m.market)
            {
                if (row.id == id)
                {
                    found = &row;
                    break;
                }
            }
            if (!found)
                return;

            m.marketTipTitle = found->name;
            if (found->isAncient)
                m.marketTipRarity = "ancient";
            else if (found->excellentCount > 0)
                m.marketTipRarity = "excellent";
            else if (found->itemGroup == 14 || found->itemGroup == 12)
                m.marketTipRarity = "jewel";
            else if (found->itemLevel >= 7 || found->hasLuck || found->hasSkill || found->optionLevel > 0)
                m.marketTipRarity = "magic";
            else
                m.marketTipRarity = "normal";

            m.marketTipMeta = "Grupo " + std::to_string(found->itemGroup) + ":" + std::to_string(found->itemNumber)
                + (found->durability > 0 ? ("  ·  Durabilidade: " + std::to_string(found->durability)) : "");

            m.marketTipLines.clear();
            if (found->hasSkill)
                m.marketTipLines.push_back({"Possui Skill da arma/escudo", "blue"});
            if (found->hasLuck)
            {
                m.marketTipLines.push_back({"Luck (taxa de sucesso +25%)", "blue"});
                m.marketTipLines.push_back({"Luck (dano crítico +5%)", "blue"});
            }
            if (found->optionLevel > 0)
                m.marketTipLines.push_back({"Opção Adicional +" + std::to_string(found->optionLevel * 4), "blue"});
            if (found->isAncient)
                m.marketTipLines.push_back({"Item Ancient (bônus de conjunto)", "cyan"});

            if (!found->optionsSummary.empty())
            {
                const std::string& src = found->optionsSummary;
                size_t pos = 0;
                while (pos < src.size())
                {
                    size_t next = src.find(" · ", pos);
                    size_t step = 3;
                    size_t nextComma = src.find(",", pos);
                    if (nextComma != std::string::npos && (next == std::string::npos || nextComma < next))
                    {
                        next = nextComma;
                        step = 1;
                    }
                    std::string part = (next == std::string::npos) ? src.substr(pos) : src.substr(pos, next - pos);
                    while (!part.empty() && (part.front() == ' ' || part.front() == '\t')) part.erase(part.begin());
                    while (!part.empty() && (part.back() == ' ' || part.back() == '\t')) part.pop_back();
                    if (!part.empty() && part != "Skill" && part != "Luck")
                    {
                        m.marketTipLines.push_back({part, found->excellentCount > 0 ? "green" : "blue"});
                    }
                    if (next == std::string::npos)
                        break;
                    pos = next + step;
                }
            }

            if (found->socketCount > 0)
                m.marketTipLines.push_back({"Sockets: " + std::to_string(found->socketCount), "purple"});
            if (m.marketTipLines.empty())
                m.marketTipLines.push_back({"Sem opções adicionais", "dim"});

            m.marketTipFooter = "Vendedor: " + found->seller + "  ·  Preço: " + found->price;
            m.marketTipVisible = true;
            m_View.MarkDirty("market_tip_visible");
            m_View.MarkDirty("market_tip_title");
            m_View.MarkDirty("market_tip_rarity");
            m_View.MarkDirty("market_tip_meta");
            m_View.MarkDirty("market_tip_lines");
            m_View.MarkDirty("market_tip_footer");
        });
    c.BindEventCallback("forja_market_unhover",
        [this](Rml::DataModelHandle, Rml::Event&, const Rml::VariantList&)
        {
            Model& m = m_View.GetModel();
            if (m.marketTipVisible)
            {
                m.marketTipVisible = false;
                m_View.MarkDirty("market_tip_visible");
            }
        });

    // Market controls & Sell UI callbacks
    c.BindEventCallback("forja_market_mode",
        [this](Rml::DataModelHandle, Rml::Event&, const Rml::VariantList& args)
        {
            if (args.size() != 1)
                return;
            Model& m = m_View.GetModel();
            m.marketMode = args[0].Get<int>(0) == 1 ? 1 : 0;
            m.marketTipVisible = false;
            m_View.MarkDirty("market_mode");
            m_View.MarkDirty("market_tip_visible");
            const std::string ch = CurrentCharacter();
            if (!ch.empty())
                StartJob(MakeFetchJob(TAB_MARKET, ch));
        });
    c.BindEventCallback("forja_market_category",
        [this](Rml::DataModelHandle, Rml::Event&, const Rml::VariantList& args)
        {
            if (args.size() != 1)
                return;
            Model& m = m_View.GetModel();
            m.marketCategory = std::max(0, std::min(5, args[0].Get<int>(0)));
            m_View.MarkDirty("market_category");
            const std::string ch = CurrentCharacter();
            if (!ch.empty())
                StartJob(MakeFetchJob(TAB_MARKET, ch));
        });
    c.BindEventCallback("forja_market_currency",
        [this](Rml::DataModelHandle, Rml::Event&, const Rml::VariantList& args)
        {
            if (args.size() != 1)
                return;
            Model& m = m_View.GetModel();
            m.marketCurrency = std::max(0, std::min(6, args[0].Get<int>(0)));
            m_View.MarkDirty("market_currency");
            const std::string ch = CurrentCharacter();
            if (!ch.empty())
                StartJob(MakeFetchJob(TAB_MARKET, ch));
        });
    c.BindEventCallback("forja_market_toggle",
        [this](Rml::DataModelHandle, Rml::Event&, const Rml::VariantList& args)
        {
            if (args.size() != 1)
                return;
            const int which = args[0].Get<int>(0);
            Model& m = m_View.GetModel();
            if (which == 0) { m.marketExcellent = !m.marketExcellent; m_View.MarkDirty("market_excellent"); }
            else if (which == 1) { m.marketLuck = !m.marketLuck; m_View.MarkDirty("market_luck"); }
            else if (which == 2) { m.marketSkill = !m.marketSkill; m_View.MarkDirty("market_skill"); }
            else if (which == 3) { m.marketAncient = !m.marketAncient; m_View.MarkDirty("market_ancient"); }
            const std::string ch = CurrentCharacter();
            if (!ch.empty())
                StartJob(MakeFetchJob(TAB_MARKET, ch));
        });
    c.BindEventCallback("forja_market_claim",
        [this](Rml::DataModelHandle, Rml::Event&, const Rml::VariantList&)
        {
            if (!SocketClient || !Hero)
                return;
            const std::wstring wcmd = L"/market claim";
            SocketClient->ToGameServer()->SendPublicChatMessage(MU_C16(Hero->ID), MU_C16(wcmd.c_str()));
            Model& m = m_View.GetModel();
            m.status = "Resgatando entregas do Mercado...";
            m_View.MarkDirty("status");
            const std::string ch = CurrentCharacter();
            if (!ch.empty())
                StartJob(MakeFetchJob(TAB_MARKET, ch, 900));
        });
    c.BindEventCallback("forja_open_jbank",
        [this](Rml::DataModelHandle, Rml::Event&, const Rml::VariantList&)
        {
            Show(false);
            if (g_pNewUISystem)
            {
                g_pNewUISystem->Show(INTERFACE_INVENTORY);
                g_pNewUISystem->Show(INTERFACE_MUFORJA_JBANK);
            }
        });
    c.BindEventCallback("forja_market_action",
        [this](Rml::DataModelHandle, Rml::Event&, const Rml::VariantList& args)
        {
            if (args.size() != 1)
                return;
            const long long id = static_cast<long long>(args[0].Get<double>(0));
            const std::string ch = CurrentCharacter();
            if (ch.empty() || id <= 0)
                return;
            bool own = false;
            for (const auto& row : m_View.GetModel().market)
                if (row.id == id)
                    own = row.own;
            Job job;
            job.kind = own ? Job::MarketCancel : Job::MarketBuy;
            job.tab = TAB_MARKET;
            job.character = ch;
            job.listingId = id;
            StartJob(job);
        });
    c.BindEventCallback("forja_sell_select",
        [this](Rml::DataModelHandle, Rml::Event&, const Rml::VariantList& args)
        {
            if (args.size() != 1)
                return;
            const int slot = args[0].Get<int>(-1);
            Model& m = m_View.GetModel();
            for (const auto& item : m.bagItems)
            {
                if (item.slot == slot)
                {
                    m.sellSlot = slot;
                    m.sellItemTitle = item.displayName + " (" + item.slotLabel + ")";
                    m.sellItemMeta = item.options.empty() ? "Item sem opções extras" : item.options;
                    m_View.MarkDirty("sell_slot");
                    m_View.MarkDirty("sell_item_title");
                    m_View.MarkDirty("sell_item_meta");
                    return;
                }
            }
        });
    c.BindEventCallback("forja_sell_currency",
        [this](Rml::DataModelHandle, Rml::Event&, const Rml::VariantList& args)
        {
            if (args.size() != 1)
                return;
            Model& m = m_View.GetModel();
            m.sellCurrency = std::max(0, std::min(5, args[0].Get<int>(1)));
            m_View.MarkDirty("sell_currency");
            UpdateSellPriceText();
        });
    c.BindEventCallback("forja_sell_price_add",
        [this](Rml::DataModelHandle, Rml::Event&, const Rml::VariantList& args)
        {
            if (args.size() != 1)
                return;
            const long long delta = static_cast<long long>(args[0].Get<double>(0));
            Model& m = m_View.GetModel();
            m.sellPrice = std::max(0LL, std::min(2000000000LL, m.sellPrice + delta));
            UpdateSellPriceText();
        });
    c.BindEventCallback("forja_sell_price_clear",
        [this](Rml::DataModelHandle, Rml::Event&, const Rml::VariantList&)
        {
            m_View.GetModel().sellPrice = 0;
            UpdateSellPriceText();
        });
    c.BindEventCallback("forja_sell_submit",
        [this](Rml::DataModelHandle, Rml::Event&, const Rml::VariantList&)
        {
            Model& m = m_View.GetModel();
            if (!SocketClient || !Hero || m.sellSlot < 0 || m.sellPrice <= 0)
                return;
            const std::string ascii = "/sell " + std::to_string(m.sellSlot) + " "
                + std::to_string(m.sellPrice) + " " + SellCurrencyApi(m.sellCurrency);
            std::wstring wcmd(ascii.begin(), ascii.end());
            SocketClient->ToGameServer()->SendPublicChatMessage(MU_C16(Hero->ID), MU_C16(wcmd.c_str()));
            m.status = "Anunciando item do Slot #" + std::to_string(m.sellSlot) + " por " + m.sellPriceText + "...";
            m.sellSlot = -1;
            m.sellPrice = 0;
            m.sellItemTitle = "Selecione um item à esquerda";
            m.sellItemMeta = "Clique em um item do inventário para escolher moeda e preço.";
            m_View.MarkDirty("status");
            m_View.MarkDirty("sell_slot");
            m_View.MarkDirty("sell_item_title");
            m_View.MarkDirty("sell_item_meta");
            UpdateSellPriceText();
            const std::string ch = CurrentCharacter();
            if (!ch.empty())
                StartJob(MakeFetchJob(TAB_MARKET, ch, 600));
        });


    // Global & Bestiary callbacks
    c.BindEventCallback("forja_tab",
        [this](Rml::DataModelHandle, Rml::Event&, const Rml::VariantList& args)
        {
            if (args.size() == 1)
                OpenTab(args[0].Get<int>(0));
        });
    c.BindEventCallback("forja_close",
        [this](Rml::DataModelHandle, Rml::Event&, const Rml::VariantList&) { Show(false); });
    c.BindEventCallback("forja_refresh",
        [this](Rml::DataModelHandle, Rml::Event&, const Rml::VariantList&)
        {
            const std::string ch = CurrentCharacter();
            if (!ch.empty())
                StartJob(MakeFetchJob(m_View.GetModel().activeTab, ch));
        });
    c.BindEventCallback("forja_filter",
        [this](Rml::DataModelHandle, Rml::Event&, const Rml::VariantList& args)
        {
            if (args.size() != 1)
                return;
            m_View.GetModel().bestiaryFilter = args[0].Get<int>(0);
            m_View.MarkDirty("bestiary_filter");
            try { RebuildBestiaryRows(); } catch (...) {}
        });
    c.BindEventCallback("forja_pet",
        [this](Rml::DataModelHandle, Rml::Event&, const Rml::VariantList& args)
        {
            if (args.size() != 1)
                return;
            const int number = args[0].Get<int>(-1);
            const std::string ch = CurrentCharacter();
            if (ch.empty())
                return;
            for (const auto& r : m_View.GetModel().bestiary)
            {
                if (r.number != number)
                    continue;
                if (!r.unlocked)
                    return;
                Job job;
                job.kind = Job::Equip;
                job.tab = TAB_BESTIARY;
                job.character = ch;
                job.monsterNumber = number;
                job.unequip = r.equipped;
                StartJob(job);
                return;
            }
        });
    c.BindEventCallback("forja_unequip",
        [this](Rml::DataModelHandle, Rml::Event&, const Rml::VariantList&)
        {
            const std::string ch = CurrentCharacter();
            if (!ch.empty() && m_View.GetModel().hasEquippedPet)
            {
                Job job;
                job.kind = Job::Equip;
                job.tab = TAB_BESTIARY;
                job.character = ch;
                job.monsterNumber = -1;
                job.unequip = true;
                StartJob(job);
            }
        });
}

bool CMuForjaWindow::UpdateMouseEvent()
{
    if (!IsVisible())
        return true;
    return !UI::RmlBridge::IsPointerOver(m_View.Document());
}

bool CMuForjaWindow::UpdateKeyEvent()
{
    if (SceneFlag != MAIN_SCENE)
        return true;

    int tab = -1;
    if (IsPress(VK_F7))
    {
        // MU FORJA: F7 toggles the standalone Dungeon Finder window (no longer a MU FORJA tab).
        if (g_pNewUISystem)
            g_pNewUISystem->Toggle(INTERFACE_MUFORJA_DUNGEON);
        return false;
    }
    else if (IsPress(VK_F8))
        tab = TAB_BESTIARY;
    else if (IsPress(VK_F9))
        tab = TAB_PASS;
    else if (IsPress(VK_F10))
        tab = TAB_VIP;
    else if (IsPress(VK_F11))
        tab = TAB_MARKET;

    if (tab >= 0)
    {
        ToggleTab(tab);
        return false;
    }

    if (IsVisible() && IsPress(VK_ESCAPE))
    {
        Show(false);
        return false;
    }
    return true;
}

bool CMuForjaWindow::Update()
{
    m_View.Ensure();
    if (m_View.Document() && !m_DocShown && IsVisible())
        SyncVisibility();
    if (SceneFlag != MAIN_SCENE && IsVisible())
        Show(false);

    ApplyResults();

    // Character changed (relog) while open: reload.
    if (IsVisible())
    {
        const std::string ch = CurrentCharacter();
        if (!ch.empty() && !m_LoadedCharacter.empty() && ch != m_LoadedCharacter && m_Pending == 0)
        {
            m_View.GetModel().character = ch;
            m_View.MarkDirty("character");
            StartJob(MakeFetchJob(m_View.GetModel().activeTab, ch));
        }
    }
    return true;
}

bool CMuForjaWindow::Render()
{
    return true;
}

float CMuForjaWindow::GetLayerDepth()
{
    return 9.0f;
}

#ifdef _WIN32
#include <shellapi.h>
#include <atomic>
#include <chrono>
#include "Network/Reconnect/ReconnectManager.h"
#endif

namespace mu::ui::window
{
#ifdef _WIN32
namespace
{
    using GuardClock = std::chrono::steady_clock;
    constexpr long long kPeriodicCheckMs = 120000;   // background manifest check every 2 minutes
    constexpr long long kHandshakeDelayMs = 1500;    // wait after entering the world before sending /__cver

    std::atomic<bool> s_checkRunning{false};
    std::atomic<bool> s_updatePromptShown{false};

    // Main-thread state for world-entry detection and the silent handshake.
    bool s_wasInWorld = false;
    bool s_handshakeSent = false;
    bool s_reconnectWasActive = false;
    GuardClock::time_point s_worldReadySince{};
    GuardClock::time_point s_lastCheckStarted = GuardClock::now();

    std::wstring ClientDirectory()
    {
        wchar_t exePath[MAX_PATH] = {};
        if (GetModuleFileNameW(nullptr, exePath, MAX_PATH) == 0)
            return std::wstring();
        std::wstring dir(exePath);
        const size_t slash = dir.find_last_of(L"\\/");
        if (slash == std::wstring::npos)
            return std::wstring();
        return dir.substr(0, slash);
    }

    std::string ReadLocalClientVersion(const std::wstring& dir)
    {
        std::string localVer;
        if (dir.empty())
            return localVer;
        const std::wstring verPath = dir + L"\\client-version.txt";
        FILE* fp = _wfopen(verPath.c_str(), L"rb");
        if (fp)
        {
            char buf[128] = {};
            const size_t n = fread(buf, 1, sizeof(buf) - 1, fp);
            fclose(fp);
            localVer.assign(buf, n);
            if (localVer.size() >= 3 && static_cast<unsigned char>(localVer[0]) == 0xEF
                && static_cast<unsigned char>(localVer[1]) == 0xBB && static_cast<unsigned char>(localVer[2]) == 0xBF)
                localVer.erase(0, 3);
            while (!localVer.empty() && (localVer.back() == '\r' || localVer.back() == '\n' || localVer.back() == ' ' || localVer.back() == '\t'))
                localVer.pop_back();
            while (!localVer.empty() && (localVer.front() == ' ' || localVer.front() == '\t'))
                localVer.erase(localVer.begin());
        }
        return localVer;
    }

    std::string ManifestUrl()
    {
        std::string host;
        if (szServerIpAddress != nullptr && szServerIpAddress[0] != 0)
            host = StringUtils::WideToNarrow(szServerIpAddress);
        if (host.empty())
            host = StringUtils::WideToNarrow(GameConfig::GetInstance().GetServerIP().c_str());
        if (host.empty() || host == "127.0.0.1" || host == "localhost")
            host = "10.147.18.162";
        if (host.find(':') != std::string::npos && host.front() != '[')
            host = "[" + host + "]";
        return "http://" + host + ":3001/api/launcher/manifest";
    }

    std::wstring Utf8ToWide(const std::string& s)
    {
        const int wlen = MultiByteToWideChar(CP_UTF8, 0, s.c_str(), -1, nullptr, 0);
        std::wstring w(wlen > 0 ? wlen - 1 : 0, L'\0');
        if (wlen > 1)
            MultiByteToWideChar(CP_UTF8, 0, s.c_str(), -1, w.data(), wlen);
        return w;
    }

    void ShowOutdatedPromptAndExit(const std::wstring& dir, const std::string& localVer, const std::string& remoteVer)
    {
        if (s_updatePromptShown.exchange(true))
            return;

        const std::string localDisp = localVer.empty() ? "(desconhecida)" : localVer;
        const std::string msgUtf8 =
            "Uma nova versão do MU FORJA está disponível: " + remoteVer + " (sua versão: " + localDisp + ").\n\n"
            "O jogo será fechado para que você atualize pelo MU-FORJA-Launcher.exe.\n\n"
            "Deseja abrir o MU-FORJA-Launcher.exe agora?";
        const std::wstring msgW = Utf8ToWide(msgUtf8);

        const int choice = MessageBoxW(
            nullptr,
            msgW.c_str(),
            L"MU FORJA — Atualização Obrigatória",
            MB_YESNO | MB_ICONWARNING | MB_TOPMOST | MB_SETFOREGROUND);

        if (choice == IDYES)
        {
            const std::wstring launcherPath = dir + L"\\MU-FORJA-Launcher.exe";
            ShellExecuteW(nullptr, L"open", launcherPath.c_str(), nullptr, dir.c_str(), SW_SHOWNORMAL);
        }

        // Outdated clients can never keep playing, even if the player answers "Não".
        ExitProcess(0);
    }

    // Runs on a detached background thread. Never blocks rendering.
    void RunVersionCheck()
    {
        try
        {
            const std::wstring dir = ClientDirectory();
            if (dir.empty())
                return;
            const std::string localVer = ReadLocalClientVersion(dir);

            std::string body;
            long status = 0;
            std::string error;
            if (!HttpRequest(ManifestUrl(), nullptr, body, status, error) || status != 200)
                return; // site unreachable: fail open, try again on the next check

            const json j = json::parse(body);
            std::string remoteVer = Str(j, "version");
            while (!remoteVer.empty() && (remoteVer.back() == '\r' || remoteVer.back() == '\n' || remoteVer.back() == ' ' || remoteVer.back() == '\t'))
                remoteVer.pop_back();
            while (!remoteVer.empty() && (remoteVer.front() == ' ' || remoteVer.front() == '\t'))
                remoteVer.erase(remoteVer.begin());
            if (remoteVer.empty())
                return;

            if (localVer == remoteVer)
                return;

            ShowOutdatedPromptAndExit(dir, localVer, remoteVer);
        }
        catch (...)
        {
        }
    }

    void StartBackgroundVersionCheck()
    {
        if (s_updatePromptShown.load())
            return;
        bool expected = false;
        if (!s_checkRunning.compare_exchange_strong(expected, true))
            return; // a check is already running
        s_lastCheckStarted = GuardClock::now();
        std::thread([]()
        {
            RunVersionCheck();
            s_checkRunning.store(false);
        }).detach();
    }

    bool IsInWorld()
    {
        return SceneFlag == MAIN_SCENE && Hero != nullptr && Hero->ID[0] != L'\0';
    }

    void SendVersionHandshake()
    {
        if (!SocketClient || !Hero || Hero->ID[0] == L'\0')
            return;
        std::string localVer = ReadLocalClientVersion(ClientDirectory());
        if (localVer.empty())
            localVer = "unknown";
        // Keep the command a single token argument.
        for (char& c : localVer)
        {
            if (c == ' ' || c == '\t')
                c = '_';
        }
        const std::wstring wcmd = L"/__cver " + Utf8ToWide(localVer);
        SocketClient->ToGameServer()->SendPublicChatMessage(MU_C16(Hero->ID), MU_C16(wcmd.c_str()));
    }
}
#endif

    void StartMuForjaVersionGuard()
    {
#ifdef _WIN32
        StartBackgroundVersionCheck();
#endif
    }

    void TickMuForjaVersionGuard()
    {
#ifdef _WIN32
        if (s_updatePromptShown.load())
            return;

        const auto now = GuardClock::now();

        // Periodic background check every 2 minutes while the game is running.
        if (std::chrono::duration_cast<std::chrono::milliseconds>(now - s_lastCheckStarted).count() >= kPeriodicCheckMs)
            StartBackgroundVersionCheck();

        const bool reconnectActive = ReconnectManager::Instance().IsActive();
        const bool inWorld = IsInWorld();

        if (!inWorld)
        {
            // Left the world (logout, character change, disconnect, reconnect teardown):
            // the next world entry must check the manifest and re-send /__cver.
            s_wasInWorld = false;
            s_handshakeSent = false;
            s_reconnectWasActive = reconnectActive;
            return;
        }

        bool freshEntry = false;
        if (!s_wasInWorld)
        {
            freshEntry = true;
        }
        // Safety net: a reconnect that finished without leaving MAIN_SCENE.
        if (s_reconnectWasActive && !reconnectActive)
        {
            freshEntry = true;
        }
        s_reconnectWasActive = reconnectActive;

        if (freshEntry)
        {
            s_wasInWorld = true;
            s_handshakeSent = false;
            s_worldReadySince = now;
            StartBackgroundVersionCheck();
        }

        if (!s_handshakeSent
            && std::chrono::duration_cast<std::chrono::milliseconds>(now - s_worldReadySince).count() >= kHandshakeDelayMs)
        {
            if (SocketClient)
            {
                SendVersionHandshake();
                s_handshakeSent = true;
            }
        }
#endif
    }
}
