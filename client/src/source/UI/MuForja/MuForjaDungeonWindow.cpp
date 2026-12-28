#include "stdafx.h"
#include "UI/MuForja/MuForjaDungeonWindow.h"
#include "Network/Server/WSclient.h"

#include "Core/Utilities/StringUtils.h"
#include "Data/GameConfig/GameConfig.h"
#include "Engine/Object/ZzzCharacter.h"
#include "UI/Core/WindowSystem.h"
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

size_t DgWriteToString(char* ptr, size_t size, size_t nmemb, void* userdata)
{
    static_cast<std::string*>(userdata)->append(ptr, size * nmemb);
    return size * nmemb;
}

std::string DgUrlEncode(const std::string& s)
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

bool DgHttpGet(const std::string& url, std::string& body, long& status, std::string& error)
{
    CURL* curl = curl_easy_init();
    if (!curl)
    {
        error = "curl init";
        return false;
    }
    curl_easy_setopt(curl, CURLOPT_URL, url.c_str());
    curl_easy_setopt(curl, CURLOPT_WRITEFUNCTION, DgWriteToString);
    curl_easy_setopt(curl, CURLOPT_WRITEDATA, &body);
    curl_easy_setopt(curl, CURLOPT_CONNECTTIMEOUT, 4L);
    curl_easy_setopt(curl, CURLOPT_TIMEOUT, 10L);
    curl_easy_setopt(curl, CURLOPT_NOSIGNAL, 1L);
    curl_easy_setopt(curl, CURLOPT_FOLLOWLOCATION, 1L);
    const CURLcode rc = curl_easy_perform(curl);
    curl_easy_getinfo(curl, CURLINFO_RESPONSE_CODE, &status);
    curl_easy_cleanup(curl);
    if (rc != CURLE_OK)
    {
        error = curl_easy_strerror(rc);
        return false;
    }
    return true;
}

std::string DgStr(const json& j, const char* key, const std::string& def = "")
{
    auto it = j.find(key);
    if (it == j.end() || it->is_null())
        return def;
    if (it->is_string())
        return it->get<std::string>();
    if (it->is_number_integer())
        return std::to_string(it->get<long long>());
    if (it->is_number_unsigned())
        return std::to_string(it->get<unsigned long long>());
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

double DgNum(const json& j, const char* key, double def = 0)
{
    auto it = j.find(key);
    if (it == j.end() || !it->is_number())
        return def;
    return it->get<double>();
}

// Turns one JSON entry (string or object) into a display line.
std::string DgLineText(const json& e)
{
    if (e.is_string())
        return e.get<std::string>();
    if (e.is_number())
    {
        char b[32];
        std::snprintf(b, sizeof(b), "%g", e.get<double>());
        return b;
    }
    if (!e.is_object())
        return {};
    std::string name = DgStr(e, "name");
    if (name.empty()) name = DgStr(e, "label");
    if (name.empty()) name = DgStr(e, "item");
    if (name.empty()) name = DgStr(e, "title");
    if (name.empty()) name = DgStr(e, "text");
    if (name.empty()) name = DgStr(e, "description");
    std::string chance = DgStr(e, "chance");
    if (chance.empty()) chance = DgStr(e, "percent");
    if (chance.empty()) chance = DgStr(e, "chancePercent");
    if (chance.empty()) chance = DgStr(e, "dropChance");
    std::string desc = DgStr(e, "description");
    std::string line = name;
    if (!desc.empty() && desc != name)
        line += (line.empty() ? "" : " — ") + desc;
    if (!chance.empty())
    {
        if (chance.find('%') == std::string::npos)
            chance += "%";
        line += (line.empty() ? "" : " — ") + chance;
    }
    return line;
}

void DgCollectLines(const json& arr, std::vector<Rml::String>& out)
{
    if (arr.is_array())
    {
        for (const auto& e : arr)
        {
            const std::string t = DgLineText(e);
            if (!t.empty())
                out.push_back(t);
        }
    }
    else if (arr.is_string())
    {
        out.push_back(arr.get<std::string>());
    }
}

const char* DgTierName(int t)
{
    switch (t)
    {
    case 1: return "Normal";
    case 2: return "Veterano";
    case 3: return "Pesadelo";
    case 4: return "Inferno";
    default: return "Mítico";
    }
}

// Fallback mechanics per tier, mirroring the Cripta da Forja design (same waves and boss, mechanics
// unlock as the tier rises) used until /api/dungeons exposes tierMeta.mechanics.
std::vector<Rml::String> DgFallbackMechanics(int tier)
{
    std::vector<Rml::String> m;
    m.push_back("Ataque em área telegrafado (círculo vermelho no chão)");
    if (tier >= 2) m.push_back("Poças sob os jogadores");
    if (tier >= 3) m.push_back("Adds que curam o Boss (DPS check)");
    if (tier >= 4) m.push_back("Escudo + Cristais (quebre os cristais)");
    if (tier >= 5) m.push_back("Safe Zone dourada + Enrage final");
    return m;
}
} // namespace

CMuForjaDungeonWindow::CMuForjaDungeonWindow() = default;

CMuForjaDungeonWindow::~CMuForjaDungeonWindow()
{
    Release();
}

bool CMuForjaDungeonWindow::Create(CManager* pNewUIMng)
{
    if (pNewUIMng == nullptr)
        return false;
    m_pNewUIMng = pNewUIMng;
    m_pNewUIMng->AddUIObj(INTERFACE_MUFORJA_DUNGEON, this);
    Show(false);
    return true;
}

void CMuForjaDungeonWindow::Release()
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
        m_pNewUIMng->RemoveUIObj(INTERFACE_MUFORJA_DUNGEON);
        m_pNewUIMng = nullptr;
    }
}

void CMuForjaDungeonWindow::Show(bool bShow)
{
    CObject::Show(bShow);
    SyncVisibility();
    if (bShow)
        Refresh();
}

void CMuForjaDungeonWindow::Toggle()
{
    Show(!IsVisible());
}

void CMuForjaDungeonWindow::SyncVisibility()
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

std::string CMuForjaDungeonWindow::CurrentCharacter() const
{
    if (!Hero || Hero->ID[0] == 0)
        return {};
    return StringUtils::WideToNarrow(Hero->ID);
}

std::string CMuForjaDungeonWindow::ApiBase() const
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

void CMuForjaDungeonWindow::Refresh()
{
    const Model& m = m_View.GetModel();
    const int tier = std::max(1, std::min(5, m.tier));
    const std::string mode = m.mode == "party" ? "party" : "solo";
    const std::string ch = CurrentCharacter();
    std::string url = ApiBase() + "/api/dungeons?dungeon=cripta_da_forja&tier=" + std::to_string(tier) + "&mode=" + mode;
    if (!ch.empty())
        url += "&character=" + DgUrlEncode(ch);

    Model& mm = m_View.GetModel();
    mm.loading = true;
    m_View.MarkDirty("loading");

    m_Threads.emplace_back([this, url, tier, mode]()
    {
        Result r;
        r.tier = tier;
        r.mode = mode;
        r.ok = DgHttpGet(url, r.body, r.httpStatus, r.error);
        std::lock_guard<std::mutex> lock(m_Mutex);
        m_Results.push_back(std::move(r));
    });
}

void CMuForjaDungeonWindow::ApplyResults()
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
        m.loading = false;
        m_View.MarkDirty("loading");
        if (r.tier != m.tier || r.mode != (m.mode == "party" ? "party" : "solo"))
            continue; // stale response
        if (!r.ok || r.httpStatus < 200 || r.httpStatus >= 300)
        {
            m.status = "Sem conexão com o site da Forja.";
            m_View.MarkDirty("status");
            continue;
        }
        try
        {
            ApplyDungeon(r.body);
            m.status.clear();
        }
        catch (const std::exception&)
        {
            m.status = "Resposta inválida do servidor.";
        }
        m_View.MarkDirty("status");
    }
}

void CMuForjaDungeonWindow::ApplyDungeon(const std::string& body)
{
    const json j = json::parse(body);
    Model& m = m_View.GetModel();

    const bool vip = j.contains("isVip") && j["isVip"].is_boolean() && j["isVip"].get<bool>();
    if (j.contains("dailyLimit") && j["dailyLimit"].is_number())
    {
        const int used = static_cast<int>(DgNum(j, "dailyUsed", 0));
        const int limit = static_cast<int>(DgNum(j, "dailyLimit", vip ? 3 : 1));
        m.daily = std::to_string(std::max(0, limit - used)) + "/" + std::to_string(limit);
        m.plan = vip ? "(VIP)" : "(Free)";
    }
    else
    {
        m.daily = "-";
        m.plan.clear();
    }

    const int tier = m.tier;
    std::string tName = DgTierName(tier);
    std::string rec = tier >= 5 ? "5+ Resets" : "Lv 150+";
    std::string boss = "Lorde Gorgon";
    int waves = 3;
    int minutes = 10;
    std::vector<Rml::String> mechanics;
    std::vector<Rml::String> drops;

    auto dj = j.find("dungeon");
    if (dj != j.end() && dj->is_object())
        minutes = static_cast<int>(DgNum(*dj, "timeLimitMinutes", 10));

    auto tm = j.find("tierMeta");
    if (tm != j.end() && tm->is_object())
    {
        tName = DgStr(*tm, "name", tName);
        rec = DgStr(*tm, "recommended", rec);
        waves = static_cast<int>(DgNum(*tm, "waves", 3));
        auto mech = tm->find("mechanics");
        if (mech != tm->end())
            DgCollectLines(*mech, mechanics);
        auto dt = tm->find("dropTable");
        if (dt != tm->end())
            DgCollectLines(*dt, drops);
        auto rw = tm->find("rewards");
        if (drops.empty() && rw != tm->end() && rw->is_object())
        {
            auto lt = rw->find("lootTable");
            if (lt != rw->end())
                DgCollectLines(*lt, drops);
            auto rc = rw->find("rareChances");
            if (rc != rw->end() && rc->is_object())
            {
                const std::string exc = DgStr(*rc, "excellent");
                if (!exc.empty() && exc != "—")
                    drops.push_back("Item Excellent (" + DgStr(*rc, "excellentOptions", "opções aleatórias") + ") — " + exc);
                const std::string fc = DgStr(*rc, "featherOrCrest");
                if (!fc.empty() && fc != "—" && fc != "-")
                    drops.push_back("Loch's Feather / Crest of Monarch — " + fc);
                const std::string jp = DgStr(*rc, "jackpot");
                if (!jp.empty() && jp != "—")
                    drops.push_back("Jackpot de Joias — " + jp);
            }
            if (drops.empty())
            {
                const std::string s = DgStr(*rw, "summary");
                if (!s.empty())
                    drops.push_back(s);
            }
        }
    }
    if (mechanics.empty())
        mechanics = DgFallbackMechanics(tier);
    if (drops.empty())
        drops.push_back("Loot aleatório enviado ao Banco de Joias");

    m.tierTitle = "T" + std::to_string(tier) + " " + tName + " — Cripta da Forja";
    m.boss = boss;
    m.recommended = rec;
    m.waves = std::to_string(waves) + " ondas + Boss · " + std::to_string(minutes) + " min";
    m.mechanics.clear();
    for (auto& s : mechanics) m.mechanics.push_back(Line{s});
    m.drops.clear();
    for (auto& s : drops) m.drops.push_back(Line{s});

    m.rank.clear();
    const bool partyMode = m.mode == "party";
    auto rk = j.find("ranking");
    if (rk == j.end() || !rk->is_array())
        rk = j.find(partyMode ? "partyRanking" : "soloRanking");
    if (rk != j.end() && rk->is_array())
    {
        for (const auto& r : *rk)
        {
            const int pSize = static_cast<int>(DgNum(r, "partySize", 1));
            const std::string rMode = DgStr(r, "mode");
            const bool rowParty = rMode == "party" || (rMode != "solo" && pSize > 1);
            if (rowParty != partyMode)
                continue;
            RankRow row;
            row.rank = "#" + std::to_string(static_cast<int>(m.rank.size()) + 1);
            row.leader = DgStr(r, "leaderName");
            const std::string members = DgStr(r, "partyMembers");
            if (partyMode && !members.empty() && members != row.leader)
                row.leader += " (" + members + ")";
            row.time = DgStr(r, "formattedTime");
            std::string date = DgStr(r, "date");
            if (date.empty()) date = DgStr(r, "completedAt");
            if (date.empty()) date = DgStr(r, "finishedAt");
            if (date.empty()) date = DgStr(r, "createdAt");
            if (date.size() >= 10 && date[4] == '-' && date[7] == '-')
                date = date.substr(8, 2) + "/" + date.substr(5, 2) + "/" + date.substr(0, 4);
            row.date = date.empty() ? "-" : date;
            m.rank.push_back(std::move(row));
            if (m.rank.size() >= 10)
                break;
        }
    }

    for (const char* k : {"daily", "plan", "tier", "mode", "tier_title", "boss", "recommended", "waves", "mechanics", "drops", "rank"})
        m_View.MarkDirty(k);
}

void CMuForjaDungeonWindow::SendCommand(const std::string& ascii)
{
    if (!SocketClient || !Hero)
        return;
    std::wstring wcmd(ascii.begin(), ascii.end());
    SocketClient->ToGameServer()->SendPublicChatMessage(MU_C16(Hero->ID), MU_C16(wcmd.c_str()));
}

void CMuForjaDungeonWindow::BindModel(Rml::DataModelConstructor& c, Model& model)
{
    c.Bind("daily", &model.daily);
    c.Bind("plan", &model.plan);
    c.Bind("status", &model.status);
    c.Bind("loading", &model.loading);
    c.Bind("sub_tab", &model.subTab);
    c.Bind("tier", &model.tier);
    c.Bind("mode", &model.mode);
    c.Bind("tier_title", &model.tierTitle);
    c.Bind("boss", &model.boss);
    c.Bind("recommended", &model.recommended);
    c.Bind("waves", &model.waves);
    auto line = c.RegisterStruct<Line>();
    line.RegisterMember("text", &Line::text);
    c.RegisterArray<std::vector<Line>>();
    c.Bind("mechanics", &model.mechanics);
    c.Bind("drops", &model.drops);
    auto rr = c.RegisterStruct<RankRow>();
    rr.RegisterMember("rank", &RankRow::rank);
    rr.RegisterMember("leader", &RankRow::leader);
    rr.RegisterMember("time", &RankRow::time);
    rr.RegisterMember("date", &RankRow::date);
    c.RegisterArray<std::vector<RankRow>>();
    c.Bind("rank", &model.rank);

    c.BindEventCallback("dg_close", [this](Rml::DataModelHandle, Rml::Event&, const Rml::VariantList&) { Show(false); });
    c.BindEventCallback("dg_refresh", [this](Rml::DataModelHandle, Rml::Event&, const Rml::VariantList&) { Refresh(); });
    c.BindEventCallback("dg_subtab", [this](Rml::DataModelHandle, Rml::Event&, const Rml::VariantList& args)
    {
        Model& m = m_View.GetModel();
        m.subTab = args.size() >= 1 && args[0].Get<int>(0) == 1 ? 1 : 0;
        m_View.MarkDirty("sub_tab");
    });
    c.BindEventCallback("dg_tier", [this](Rml::DataModelHandle, Rml::Event&, const Rml::VariantList& args)
    {
        if (args.empty()) return;
        Model& m = m_View.GetModel();
        m.tier = std::max(1, std::min(5, args[0].Get<int>(1)));
        m_View.MarkDirty("tier");
        Refresh();
    });
    c.BindEventCallback("dg_mode", [this](Rml::DataModelHandle, Rml::Event&, const Rml::VariantList& args)
    {
        if (args.empty()) return;
        Model& m = m_View.GetModel();
        const std::string mode = args[0].Get<Rml::String>("solo") == "party" ? "party" : "solo";
        if (mode == m.mode) return;
        m.mode = mode;
        m.rank.clear();
        m_View.MarkDirty("mode");
        m_View.MarkDirty("rank");
        Refresh();
    });
    c.BindEventCallback("dg_enter", [this](Rml::DataModelHandle, Rml::Event&, const Rml::VariantList& args)
    {
        Model& m = m_View.GetModel();
        const bool party = args.size() >= 1 && args[0].Get<int>(0) != 0;
        const int t = std::max(1, std::min(5, m.tier));
        // Server syntax: /dungeon enter <1..5> [party]
        SendCommand(party ? ("/dungeon enter " + std::to_string(t) + " party") : ("/dungeon enter " + std::to_string(t)));
        m.status = party ? "Entrando em Party..." : "Entrando Solo...";
        m_View.MarkDirty("status");
        Show(false);
    });
    c.BindEventCallback("dg_leave", [this](Rml::DataModelHandle, Rml::Event&, const Rml::VariantList&)
    {
        SendCommand("/dungeon sair");
        Show(false);
    });
}

bool CMuForjaDungeonWindow::UpdateMouseEvent()
{
    if (!IsVisible())
        return true;
    return !UI::RmlBridge::IsPointerOver(m_View.Document());
}

bool CMuForjaDungeonWindow::UpdateKeyEvent()
{
    if (IsVisible() && SceneFlag == MAIN_SCENE && IsPress(VK_ESCAPE))
    {
        Show(false);
        return false;
    }
    return true;
}

bool CMuForjaDungeonWindow::Update()
{
    m_View.Ensure();
    if (m_View.Document() && !m_DocShown && IsVisible())
        SyncVisibility();
    if (SceneFlag != MAIN_SCENE && IsVisible())
        Show(false);
    ApplyResults();
    return true;
}

bool CMuForjaDungeonWindow::Render()
{
    return true;
}

float CMuForjaDungeonWindow::GetLayerDepth()
{
    return 9.0f;
}
