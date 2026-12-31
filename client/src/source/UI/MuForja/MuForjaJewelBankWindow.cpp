#include "stdafx.h"
#include "UI/MuForja/MuForjaJewelBankWindow.h"
#include "Network/Server/WSclient.h"

#include "Core/Utilities/StringUtils.h"
#include "Data/GameConfig/GameConfig.h"
#include "Engine/Object/ZzzCharacter.h"
#include "UI/Core/WindowCommon.h"
#include "UI/Core/WindowSystem.h"
#include "UI/RmlBridge/RmlPointer.h"
#include "UI/RmlBridge/RmlWindowClose.h"
#include "Scenes/SceneCore.h"
#include "Engine/Object/ZzzInventory.h"
#include "UI/RmlBridge/RmlElementBox.h"
#include "Core/Globals/_define.h"

#include <curl/curl.h>
#include <json.hpp>

#include <RmlUi/Core/DataModelHandle.h>
#include <RmlUi/Core/ElementDocument.h>
#include <RmlUi/Core/Event.h>

#include <chrono>
#include <cstdio>

using namespace mu::ui::window;
using nlohmann::json;

namespace
{
constexpr int kSitePort = 3001;

size_t JbWriteToString(char* ptr, size_t size, size_t nmemb, void* userdata)
{
    static_cast<std::string*>(userdata)->append(ptr, size * nmemb);
    return size * nmemb;
}

std::string JbUrlEncode(const std::string& s)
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

bool JbHttpGet(const std::string& url, std::string& body, long& status, std::string& error)
{
    CURL* curl = curl_easy_init();
    if (!curl)
    {
        error = "curl init";
        return false;
    }
    curl_easy_setopt(curl, CURLOPT_URL, url.c_str());
    curl_easy_setopt(curl, CURLOPT_WRITEFUNCTION, JbWriteToString);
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

std::string JbStr(const json& j, const char* key, const std::string& def = "0")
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
        std::snprintf(b, sizeof(b), "%.0f", it->get<double>());
        return b;
    }
    return def;
}

// Thousands separators, as the native Zen text shows them.
std::string JbGroup(const std::string& digits)
{
    if (digits.empty() || digits.find_first_not_of("0123456789") != std::string::npos || digits.size() <= 3)
        return digits;
    std::string out;
    const size_t n = digits.size();
    for (size_t i = 0; i < n; ++i)
    {
        if (i > 0 && (n - i) % 3 == 0)
            out.push_back('.');
        out.push_back(digits[i]);
    }
    return out;
}

bool JbKnownCurrency(const std::string& c)
{
    return c == "bless" || c == "soul" || c == "chaos" || c == "life" || c == "creation" || c == "zen";
}
} // namespace

CMuForjaJewelBankWindow::CMuForjaJewelBankWindow() = default;

CMuForjaJewelBankWindow::~CMuForjaJewelBankWindow()
{
    Release();
}

bool CMuForjaJewelBankWindow::Create(CManager* pNewUIMng)
{
    if (pNewUIMng == nullptr)
        return false;
    m_pNewUIMng = pNewUIMng;
    m_pNewUIMng->AddUIObj(INTERFACE_MUFORJA_JBANK, this);
    Show(false);
    return true;
}

void CMuForjaJewelBankWindow::Release()
{
    for (auto& t : m_Threads)
        if (t.joinable())
            t.join();
    m_Threads.clear();
    m_ItemTarget.Disable();
    m_View.Release();
    if (m_pNewUIMng)
    {
        m_pNewUIMng->RemoveUIObj(INTERFACE_MUFORJA_JBANK);
        m_pNewUIMng = nullptr;
    }
}

void CMuForjaJewelBankWindow::Show(bool bShow)
{
    const bool wasVisible = IsVisible();
    CObject::Show(bShow);
    SyncVisibility();
    if (bShow && !wasVisible)
        StartFetch(0);
}

void CMuForjaJewelBankWindow::SyncVisibility()
{
    Rml::ElementDocument* doc = m_View.Document();
    if (!doc)
        return;
    const bool want = IsVisible();
    if (want == m_DocShown)
        return;
    m_DocShown = want;
    if (want)
        doc->Show();
    else
        doc->Hide();
}

std::string CMuForjaJewelBankWindow::CurrentCharacter() const
{
    if (Hero == nullptr)
        return {};
    return StringUtils::WideToNarrow(Hero->ID);
}

std::string CMuForjaJewelBankWindow::ApiBase() const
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

void CMuForjaJewelBankWindow::Refresh()
{
    StartFetch(0);
}

void CMuForjaJewelBankWindow::StartFetch(int delayMs)
{
    const std::string character = CurrentCharacter();
    Model& m = m_View.GetModel();
    if (character.empty())
    {
        m.status = "Entre no jogo com um personagem.";
        m_View.MarkDirty("status");
        return;
    }
    m.status = "Atualizando saldo...";
    m_View.MarkDirty("status");

    const std::string url = ApiBase() + "/api/market?character=" + JbUrlEncode(character);
    m_Threads.emplace_back([this, url, delayMs]()
    {
        if (delayMs > 0)
            std::this_thread::sleep_for(std::chrono::milliseconds(delayMs));
        Result r;
        r.ok = JbHttpGet(url, r.body, r.httpStatus, r.error);
        std::lock_guard<std::mutex> lock(m_Mutex);
        m_Results.push_back(std::move(r));
    });
}

void CMuForjaJewelBankWindow::ApplyResults()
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
        if (!r.ok || r.httpStatus < 200 || r.httpStatus >= 300)
        {
            m.status = "Sem conexão com o site MU FORJA" + (r.error.empty() ? std::string() : " (" + r.error + ")");
            continue;
        }
        try
        {
            const json j = json::parse(r.body);
            auto bank = j.find("jewelBank");
            if (bank != j.end() && bank->is_object())
            {
                m.bless = JbGroup(JbStr(*bank, "bless"));
                m.soul = JbGroup(JbStr(*bank, "soul"));
                m.chaos = JbGroup(JbStr(*bank, "chaos"));
                m.life = JbGroup(JbStr(*bank, "life"));
                m.creation = JbGroup(JbStr(*bank, "creation"));
                m.zen = JbGroup(JbStr(*bank, "zen"));
            }
            m.status.clear();
        }
        catch (const std::exception& e)
        {
            m.status = std::string("Resposta inválida do site: ") + e.what();
        }
    }
    m_View.MarkDirty("jb_bless");
    m_View.MarkDirty("jb_soul");
    m_View.MarkDirty("jb_chaos");
    m_View.MarkDirty("jb_life");
    m_View.MarkDirty("jb_creation");
    m_View.MarkDirty("jb_zen");
    m_View.MarkDirty("status");
}

void CMuForjaJewelBankWindow::SendCommand(const std::string& ascii)
{
    if (!SocketClient || !Hero)
        return;
    std::wstring wcmd(ascii.begin(), ascii.end());
    SocketClient->ToGameServer()->SendPublicChatMessage(MU_C16(Hero->ID), MU_C16(wcmd.c_str()));
}

void CMuForjaJewelBankWindow::BindModel(Rml::DataModelConstructor& c, Model& model)
{
    c.Bind("jb_bless", &model.bless);
    c.Bind("jb_soul", &model.soul);
    c.Bind("jb_chaos", &model.chaos);
    c.Bind("jb_life", &model.life);
    c.Bind("jb_creation", &model.creation);
    c.Bind("jb_zen", &model.zen);
    c.Bind("status", &model.status);

    UI::RmlBridge::BindWindowClose(c, [this]
    {
        if (g_pNewUISystem)
            g_pNewUISystem->Hide(INTERFACE_MUFORJA_JBANK);
        else
            Show(false);
    });

    // jbank_do(currency, action, amount): sends /jbank <action> <currency> <amount> and
    // refreshes the balances ~450ms later, once the server has applied the command.
    c.BindEventCallback("jbank_do",
        [this](Rml::DataModelHandle, Rml::Event&, const Rml::VariantList& args)
        {
            if (args.size() != 3)
                return;
            const std::string cur = args[0].Get<Rml::String>("");
            const std::string act = args[1].Get<Rml::String>("");
            const std::string qty = args[2].Get<Rml::String>("");
            if (!JbKnownCurrency(cur) || (act != "deposit" && act != "withdraw") || qty.empty())
                return;
            SendCommand("/jbank " + act + " " + cur + " " + qty);
            Model& m = m_View.GetModel();
            const std::string label = qty == "all" ? std::string("tudo de ") : (qty + " ");
            m.status = (act == "deposit" ? "Depositando " : "Sacando ") + label + cur + "...";
            m_View.MarkDirty("status");
            StartFetch(450);
        });

    // Depositar Tudo: every jewel type in the inventory, one command per currency.
    c.BindEventCallback("jbank_deposit_all",
        [this](Rml::DataModelHandle, Rml::Event&, const Rml::VariantList&)
        {
            for (const char* cur : {"bless", "soul", "chaos", "life", "creation"})
                SendCommand(std::string("/jbank deposit ") + cur + " all");
            Model& m = m_View.GetModel();
            m.status = "Depositando todas as joias do inventário...";
            m_View.MarkDirty("status");
            StartFetch(900);
        });

    c.BindEventCallback("jbank_refresh",
        [this](Rml::DataModelHandle, Rml::Event&, const Rml::VariantList&)
        {
            StartFetch(0);
        });
}

bool CMuForjaJewelBankWindow::UpdateMouseEvent()
{
    if (!IsVisible())
        return true;
    return !UI::RmlBridge::IsPointerOver(m_View.Document());
}

bool CMuForjaJewelBankWindow::UpdateKeyEvent()
{
    if (IsVisible() && SceneFlag == MAIN_SCENE && IsPress(VK_ESCAPE))
    {
        if (g_pNewUISystem)
            g_pNewUISystem->Hide(INTERFACE_MUFORJA_JBANK);
        else
            Show(false);
        return false;
    }
    return true;
}

bool CMuForjaJewelBankWindow::Update()
{
    m_View.Ensure();
    if (m_View.Document() && !m_DocShown && IsVisible())
        SyncVisibility();
    if (SceneFlag != MAIN_SCENE && IsVisible())
    {
        Show(false);
    }
    SyncSlotPlacement();
    ApplyResults();
    Rml::ElementDocument* doc = m_View.Document();
    m_ItemTarget.Sync(doc ? doc->GetElementById("jb_item_view") : nullptr, IsVisible());
    return true;
}

// Into #jb_item_view (m_ItemTarget), in window pixels: the real 3D model of each currency,
// fitted inside its row's recessed slot.
void CMuForjaJewelBankWindow::RenderJewels()
{
    Rml::ElementDocument* doc = m_View.Document();
    if (!doc || !IsVisible())
        return;
    struct Entry { const char* slot; int type; };
    static const Entry entries[] = {
        {"jb_slot_bless", ITEM_POTION + 13},
        {"jb_slot_soul", ITEM_POTION + 14},
        {"jb_slot_chaos", ITEM_WING + 15},
        {"jb_slot_life", ITEM_POTION + 16},
        {"jb_slot_creation", ITEM_POTION + 22},
        {"jb_slot_zen", ITEM_POTION + 15},
    };
    for (const Entry& e : entries)
    {
        Rml::Element* slot = doc->GetElementById(e.slot);
        Rml::Vector2f offset, size;
        if (!slot || !UI::RmlBridge::DrawnContentBox(*slot, offset, size) || size.x <= 0.f || size.y <= 0.f)
            continue;
        ::RenderItem3D(offset.x, offset.y, size.x, size.y, e.type, 0, 0, 0, false);
    }
}

bool CMuForjaJewelBankWindow::Render()
{
    return true;
}

float CMuForjaJewelBankWindow::GetLayerDepth()
{
    return 4.2f;
}
