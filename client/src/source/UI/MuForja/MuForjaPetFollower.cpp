#include "stdafx.h"
#include "UI/MuForja/MuForjaPetFollower.h"

#include "Core/Globals/_define.h"
#include "Core/Utilities/StringUtils.h"
#include "Data/GameConfig/GameConfig.h"
#include "Data/GameData/MonsterData/MonsterDatabase.h"
#include "Data/GameData/MonsterData/MonsterDefinition.h"
#include "Data/GameData/MonsterData/MonsterModelSlots.h"
#include "Engine/AI/ZzzAI.h"
#include "Engine/Object/ZzzCharacter.h"
#include "Engine/Object/ZzzObject.h"
#include "Engine/Object/w_ObjectInfo.h"
#include "GameLogic/Monsters/MonsterSetupApply.h"
#include "Render/Models/ZzzBMD.h"
#include "Render/Terrain/ZzzLodTerrain.h"
#include "Render/Textures/ZzzOpenglUtil.h"
#include "Scenes/SceneCore.h"
#include "World/MapInfra/MapManager.h"

#include <curl/curl.h>
#include <json.hpp>

#include <algorithm>
#include <atomic>
#include <cctype>
#include <chrono>
#include <cmath>
#include <memory>
#include <mutex>
#include <string>
#include <thread>
#include <unordered_map>
#include <unordered_set>

namespace
{
constexpr int kSitePort = 3001;
constexpr float kPetScaleFactor = 0.35f;
constexpr float kPetScaleMin = 0.22f;
constexpr float kPetScaleMax = 0.48f;
constexpr float kFollowDistance = 180.f;   // MU units behind the owner
constexpr float kSideOffset = 70.f;        // a little to the side
constexpr float kStopDistance = 25.f;
constexpr float kTeleportDistance = 1200.f;
constexpr double kPollSeconds = 6.0;

struct PetInstance
{
    std::unique_ptr<OBJECT> obj;
    int loadedMonster = -1;
    int slot = -1;
    float baseScale = 0.9f;
    bool placed = false;
    float lastOwner[3] = {0.f, 0.f, 0.f};
    float heading = 0.f;
};

std::mutex g_mutex;
std::unordered_map<std::string, int> g_equippedByPlayer; // lowercased character name -> monster_number
std::atomic<bool> g_inWorldFlag{false};
std::atomic<bool> g_refresh{false};
std::atomic<bool> g_threadStarted{false};

std::unordered_map<std::string, PetInstance> g_instances; // lowercased character name -> live pet
bool g_wasInWorld = false;

std::string ToLowerAscii(std::string s)
{
    std::transform(s.begin(), s.end(), s.begin(),
        [](unsigned char c) { return static_cast<char>(std::tolower(c)); });
    return s;
}

size_t WriteToString(char* ptr, size_t size, size_t nmemb, void* userdata)
{
    auto* out = static_cast<std::string*>(userdata);
    out->append(ptr, size * nmemb);
    return size * nmemb;
}

std::string ApiBase()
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

bool FetchAllEquipped(std::unordered_map<std::string, int>& out)
{
    CURL* curl = curl_easy_init();
    if (!curl)
        return false;
    const std::string url = ApiBase() + "/api/pets/equipped?all=1";
    std::string body;
    curl_easy_setopt(curl, CURLOPT_URL, url.c_str());
    curl_easy_setopt(curl, CURLOPT_WRITEFUNCTION, WriteToString);
    curl_easy_setopt(curl, CURLOPT_WRITEDATA, &body);
    curl_easy_setopt(curl, CURLOPT_CONNECTTIMEOUT, 3L);
    curl_easy_setopt(curl, CURLOPT_TIMEOUT, 6L);
    curl_easy_setopt(curl, CURLOPT_NOSIGNAL, 1L);
    const CURLcode rc = curl_easy_perform(curl);
    long status = 0;
    curl_easy_getinfo(curl, CURLINFO_RESPONSE_CODE, &status);
    curl_easy_cleanup(curl);
    if (rc != CURLE_OK || status < 200 || status >= 300)
        return false;

    try
    {
        auto j = nlohmann::json::parse(body);
        if (!j.is_object())
            return false;
        auto eq = j.find("equipped");
        if (eq == j.end() || !eq->is_array())
            return false;

        std::unordered_map<std::string, int> next;
        for (const auto& item : *eq)
        {
            if (!item.is_object())
                continue;
            auto chIt = item.find("character");
            auto mnIt = item.find("monster_number");
            if (chIt == item.end() || !chIt->is_string() || mnIt == item.end() || !mnIt->is_number())
                continue;
            const std::string key = ToLowerAscii(chIt->get<std::string>());
            const int mn = mnIt->get<int>();
            if (!key.empty() && mn >= 0)
                next[key] = mn;
        }
        out.swap(next);
        return true;
    }
    catch (...)
    {
        return false;
    }
}

void PollThread()
{
    auto lastPoll = std::chrono::steady_clock::now() - std::chrono::seconds(60);
    for (;;)
    {
        const bool active = g_inWorldFlag.load();
        const auto now = std::chrono::steady_clock::now();
        const bool due = std::chrono::duration<double>(now - lastPoll).count() >= kPollSeconds;
        const bool refresh = g_refresh.exchange(false);
        if (active && (due || refresh))
        {
            std::unordered_map<std::string, int> fetched;
            if (FetchAllEquipped(fetched))
            {
                std::lock_guard<std::mutex> lock(g_mutex);
                g_equippedByPlayer.swap(fetched);
            }
            lastPoll = std::chrono::steady_clock::now();
        }
        std::this_thread::sleep_for(std::chrono::milliseconds(250));
    }
}

void EnsureThread()
{
    if (!g_threadStarted.exchange(true))
        std::thread(PollThread).detach();
}

bool LoadMonsterModel(int monsterNumber, int& outSlot, float& outBaseScale)
{
    const Data::Monsters::MonsterDefinition* entry = g_MonsterDatabase.Find(monsterNumber);
    if (entry == nullptr)
        return false;
    const int map = gMapManager.GetServerMap();
    const int stage = gMapManager.GetServerStage();
    const Data::Monsters::MonsterSetup setup = Data::Monsters::GetSetupOnMap(*entry, map, stage);
    std::optional<int> slot = Data::Monsters::FindMonsterModelReference(Data::Monsters::GetModelOnMap(*entry, map, stage));

    auto pickFallbackSlot = [&]() -> int
    {
        const int st = setup.subType.value_or(-1);
        if (st == 246 || monsterNumber == 16)
            return static_cast<int>(MODEL_MONSTER01) + static_cast<int>(MONSTER_MODEL_RED_SKELETON_KNIGHT);
        if (st == 244 || st == 245 || monsterNumber == 14 || monsterNumber == 15)
            return static_cast<int>(MODEL_MONSTER01) + static_cast<int>(MONSTER_MODEL_DARK_SKULL_SOLDIER);
        if (monsterNumber == 34)
            return static_cast<int>(MODEL_MONSTER01) + static_cast<int>(MONSTER_MODEL_LICH);
        return static_cast<int>(MODEL_MONSTER01) + static_cast<int>(MONSTER_MODEL_DEATH_KNIGHT);
    };

    int resolvedSlot = (!slot || *slot == MODEL_PLAYER || *slot < 0) ? pickFallbackSlot() : *slot;
    GameLogic::Monsters::Setup::OpenModel(resolvedSlot);
    if (Models == nullptr || Models[resolvedSlot].NumBones <= 0 || Models[resolvedSlot].NumActions <= 0 || Models[resolvedSlot].NumMeshs <= 0)
    {
        resolvedSlot = pickFallbackSlot();
        GameLogic::Monsters::Setup::OpenModel(resolvedSlot);
        if (Models == nullptr || Models[resolvedSlot].NumBones <= 0 || Models[resolvedSlot].NumActions <= 0 || Models[resolvedSlot].NumMeshs <= 0)
            return false;
    }

    float baseScale = setup.scale.value_or(0.9f);
    if (setup.scaleByCharacter)
        baseScale = 0.9f;
    outSlot = resolvedSlot;
    outBaseScale = baseScale;
    return true;
}

float ClampScale(float s)
{
    return std::clamp(s, kPetScaleMin, kPetScaleMax);
}

void PlaceBehindOwner(const CHARACTER* owner, float heading, float* out)
{
    const float rad = heading * Q_PI / 180.f;
    const float fx = std::sin(rad);
    const float fy = -std::cos(rad);
    const float rx = -fy;
    const float ry = fx;
    out[0] = owner->Object.Position[0] - fx * kFollowDistance + rx * kSideOffset;
    out[1] = owner->Object.Position[1] - fy * kFollowDistance + ry * kSideOffset;
}

void UpdateOnePet(const CHARACTER* owner, int monsterNumber, PetInstance& inst)
{
    if (inst.loadedMonster != monsterNumber || !inst.obj || !inst.obj->Live)
    {
        int slot = -1;
        float baseScale = 0.9f;
        if (!LoadMonsterModel(monsterNumber, slot, baseScale))
        {
            if (inst.obj)
            {
                inst.obj->Live = false;
                inst.obj->Visible = false;
            }
            inst.loadedMonster = -1;
            inst.placed = false;
            return;
        }
        if (!inst.obj)
            inst.obj = std::make_unique<OBJECT>();
        OBJECT* obj = inst.obj.get();
        obj->Type = slot;
        obj->Kind = KIND_MONSTER;
        obj->Live = true;
        obj->Visible = true;
        obj->LightEnable = true;
        obj->AlphaEnable = false;
        obj->Alpha = 1.f;
        obj->AlphaTarget = 1.f;
        obj->HiddenMesh = -1;
        obj->BlendMesh = -1;
        obj->BlendMeshLight = 1.f;
        obj->Scale = ClampScale(baseScale * kPetScaleFactor);
        obj->CurrentAction = MONSTER01_STOP1;
        obj->PriorAction = MONSTER01_STOP1;
        obj->AnimationFrame = 0.f;
        obj->PriorAnimationFrame = 0.f;
        Vector(1.f, 1.f, 1.f, obj->Light);
        obj->Owner = nullptr;
        inst.slot = slot;
        inst.baseScale = baseScale;
        inst.loadedMonster = monsterNumber;
        inst.placed = false;
    }

    OBJECT* obj = inst.obj.get();
    if (!obj || !obj->Live || Models == nullptr || Models[obj->Type].NumBones <= 0)
        return;

    const float ox = owner->Object.Position[0];
    const float oy = owner->Object.Position[1];
    if (!inst.placed)
    {
        inst.heading = owner->Object.Angle[2];
        PlaceBehindOwner(owner, inst.heading, obj->Position);
        obj->Position[2] = RequestTerrainHeight(obj->Position[0], obj->Position[1]);
        obj->Angle[0] = 0.f;
        obj->Angle[1] = 0.f;
        obj->Angle[2] = inst.heading;
        inst.lastOwner[0] = ox;
        inst.lastOwner[1] = oy;
        inst.placed = true;
    }
    else
    {
        const float mdx = ox - inst.lastOwner[0];
        const float mdy = oy - inst.lastOwner[1];
        if (mdx * mdx + mdy * mdy > 16.f)
        {
            inst.heading = CreateAngle(inst.lastOwner[0], inst.lastOwner[1], ox, oy);
            inst.lastOwner[0] = ox;
            inst.lastOwner[1] = oy;
        }
    }

    float target[2];
    PlaceBehindOwner(owner, inst.heading, target);
    const float dx = target[0] - obj->Position[0];
    const float dy = target[1] - obj->Position[1];
    const float dist = std::sqrt(dx * dx + dy * dy);
    const float hdx = ox - obj->Position[0];
    const float hdy = oy - obj->Position[1];
    const float distOwner = std::sqrt(hdx * hdx + hdy * hdy);

    if (distOwner > kTeleportDistance)
    {
        obj->Position[0] = target[0];
        obj->Position[1] = target[1];
        obj->Position[2] = RequestTerrainHeight(obj->Position[0], obj->Position[1]);
        obj->Angle[2] = inst.heading;
    }

    float moved = 0.f;
    if (dist > kStopDistance && distOwner <= kTeleportDistance)
    {
        const float factor = FPS_ANIMATION_FACTOR;
        float step = (6.f + dist * 0.06f) * factor;
        if (distOwner > 420.f)
            step *= 1.8f;
        if (step > dist)
            step = dist;
        obj->Position[0] += dx / dist * step;
        obj->Position[1] += dy / dist * step;
        moved = step;
        const float want = CreateAngle(obj->Position[0] - dx / dist, obj->Position[1] - dy / dist, obj->Position[0], obj->Position[1]);
        obj->Angle[2] = TurnAngle2(obj->Angle[2], want, 12.f * factor);
    }
    else
    {
        obj->Angle[2] = TurnAngle2(obj->Angle[2], owner->Object.Angle[2], 6.f * FPS_ANIMATION_FACTOR);
    }
    obj->Position[2] = RequestTerrainHeight(obj->Position[0], obj->Position[1]);

    const bool walking = moved > 0.8f * FPS_ANIMATION_FACTOR && dist > kStopDistance;
    BMD* b = &Models[obj->Type];
    int action = walking ? MONSTER01_WALK : MONSTER01_STOP1;
    if (action >= b->NumActions)
        action = 0;
    if (obj->CurrentAction != action)
        SetAction(obj, action);

    b->BodyScale = obj->Scale;
    b->CurrentAction = obj->CurrentAction;
    float speed = 0.25f;
    if (obj->CurrentAction < b->NumActions)
        speed = b->Actions[obj->CurrentAction].PlaySpeed;
    b->PlayAnimation(&obj->AnimationFrame, &obj->PriorAnimationFrame, &obj->PriorAction, speed, obj->Position, obj->Angle);
    obj->Visible = TestFrustrum2D(obj->Position[0] * 0.01f, obj->Position[1] * 0.01f, -20.f);
}
} // namespace

namespace MuForja
{
void RequestPetFollowerRefresh()
{
    g_refresh.store(true);
}

void UpdatePetFollower()
{
    const bool inWorld = SceneFlag == MAIN_SCENE && Hero != nullptr && Hero->Object.Live;
    g_inWorldFlag.store(inWorld);
    if (!inWorld)
    {
        if (g_wasInWorld)
        {
            g_instances.clear();
        }
        g_wasInWorld = false;
        return;
    }
    if (!g_wasInWorld)
    {
        g_wasInWorld = true;
        g_instances.clear();
        g_refresh.store(true);
    }
    EnsureThread();

    std::unordered_map<std::string, int> equippedSnapshot;
    {
        std::lock_guard<std::mutex> lock(g_mutex);
        equippedSnapshot = g_equippedByPlayer;
    }

    if (equippedSnapshot.empty())
    {
        g_instances.clear();
        return;
    }

    std::unordered_set<std::string> activeKeys;

    auto processPlayer = [&](const CHARACTER* ch)
    {
        if (ch == nullptr || !ch->Object.Live || ch->Object.Kind != KIND_PLAYER || ch->ID[0] == 0)
            return;
        const std::string key = ToLowerAscii(StringUtils::WideToNarrow(ch->ID));
        if (key.empty() || activeKeys.count(key) > 0)
            return;
        auto it = equippedSnapshot.find(key);
        if (it == equippedSnapshot.end() || it->second < 0)
            return;
        activeKeys.insert(key);
        UpdateOnePet(ch, it->second, g_instances[key]);
    };

    processPlayer(Hero);
    for (int i = 0; i < MAX_CHARACTERS_CLIENT; ++i)
    {
        processPlayer(&CharactersClient[i]);
    }

    // Remove pets whose owners left view or unequipped their pet.
    for (auto it = g_instances.begin(); it != g_instances.end(); )
    {
        if (activeKeys.count(it->first) == 0)
            it = g_instances.erase(it);
        else
            ++it;
    }
}

void RenderPetFollower()
{
    if (SceneFlag != MAIN_SCENE || Models == nullptr)
        return;
    for (auto& kv : g_instances)
    {
        OBJECT* obj = kv.second.obj.get();
        if (obj == nullptr || !obj->Live || !obj->Visible)
            continue;
        if (Models[obj->Type].NumBones <= 0)
            continue;
        RenderObject(obj, false, 0, false);
    }
}
} // namespace MuForja
