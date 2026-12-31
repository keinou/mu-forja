#include "stdafx.h"
#include "Core/Content/ContentStore.h"
#include "Data/DataHandler/DataFileIO.h"
#include "UI/Placement/WindowPlacement.h"
#include "I18N/All.h"

#include "UI/HUD/MiniMap.h"
#include "UI/Core/WindowSystem.h"
#include "UI/Dialogs/CommonMessageBox.h"
#include "UI/Dialogs/CustomMessageBox.h"
#include "Audio/DSPlaySound.h"

#include "Guild/GuildInfoWindow.h"
#include "UI/Inventory/MyInventory.h"
#include "GameLogic/Items/CSItemOption.h"
#include "GameLogic/Automation/Attack.h"
#include "World/MapInfra/MapManager.h"
#include "Render/Terrain/ZzzLodTerrain.h"
#include "Engine/AI/ZzzAI.h"
#include "Engine/Object/ZzzInterface.h"

#include "Core/Utilities/StringUtils.h"
#include "Render/RmlUi/RmlUiRuntime.h"
#include "UI/HUD/MiniMapLayout.h"
#include "UI/RmlBridge/RmlDocumentVisibility.h"
#include "UI/RmlBridge/RmlNativeTextSize.h"
#include "UI/RmlBridge/RmlTheme.h"
#include "Render/Text/CUIRenderText.h"

#include <RmlUi/Core/ElementDocument.h>
#include <SDL3/SDL.h>

#include <algorithm>
#include <array>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <fstream>
#include <queue>
#include <sstream>

extern BYTE m_OccupationState;
extern int TargetX;
extern int TargetY;

using namespace SEASON3B;
using namespace mu::ui::window;

namespace
{
// The part of the screen the original's mouse handler kept to itself.
constexpr int kMapAreaHeight = 430;
// Marker sizes, physical px (the original never scaled them).
constexpr float kNpcSize = 15.f;
constexpr float kPortalSize = 30.f;
// Hotspot hover/click snap radius in physical px.
constexpr float kHotspotHitRadius = 11.f;
// The side border tiles: 35 x 6 reference units, 20 down each side, turned a quarter.
constexpr float kTileWidth = 35.f;
constexpr float kTileHeight = 6.f;
constexpr int kSideTiles = 20;
// .edge-side's element size in mini_map.rcss (the tile's texel rectangle).
constexpr float kSideElementWidth = 41.7f;
constexpr float kSideElementHeight = 8.f;
// Auto-walk tuning.
constexpr std::size_t kLookaheadSteps = 9;
constexpr std::uint64_t kMoveCooldownMs = 180;
// Next chunk is sent only when the hero is this close (tiles) to the end of the current chunk.
constexpr int kChunkEndDistance = 2;
// A single update moving the hero more than this many tiles means a server correction/teleport.
constexpr int kCorrectionJumpTiles = 4;
// Hero farther than this from every nearby waypoint of the planned route: treat as correction.
constexpr int kRouteDeviationTiles = 5;
constexpr std::uint64_t kStallTimeoutMs = 2500;

template <typename Model, typename T>
void Sync(RmlModelBinder<Model>& binder, T Model::* field, const char* name, T value)
{
    Model& model = binder.GetModel();
    if (model.*field == value)
        return;
    model.*field = std::move(value);
    binder.MarkDirty(name);
}

Rml::String MatrixText(const UI::MiniMap::CssMatrix& m)
{
    char buffer[192];
    std::snprintf(buffer, sizeof(buffer), "matrix(%.5f, %.5f, %.5f, %.5f, %.3f, %.3f)", m.a, m.b, m.c, m.d, m.e, m.f);
    return buffer;
}

// The original drew the map under the screen overlay's W/640 x H/480 stretch.
UI::Scaling::Transform OverlayTransform()
{
    return UI::Scaling::ScreenOverlayTransform(static_cast<int>(WindowWidth), static_cast<int>(WindowHeight));
}


// Measure a UTF-8 label in physical window pixels. The native renderer reports the overlay's
// logical units, so the result is scaled back out the way the original hint box was.
SIZE MeasureLabelPx(const Rml::String& text)
{
    const std::wstring wide = StringUtils::NarrowToWide(text);
    g_pRenderText->SetFont(g_hFont);
    SIZE logical{};
    {
        const UI::Scaling::ScopedScreenStretch screen(static_cast<int>(WindowWidth), static_cast<int>(WindowHeight));
        logical = g_pRenderText->MeasureText(wide.c_str(), static_cast<int>(wide.size()));
    }
    const UI::Scaling::Transform transform = OverlayTransform();
    SIZE px;
    px.cx = static_cast<LONG>(std::ceil(UI::Scaling::SizeX(transform, static_cast<float>(logical.cx))));
    px.cy = static_cast<LONG>(std::ceil(UI::Scaling::SizeY(transform, static_cast<float>(logical.cy))));
    return px;
}

UI::MiniMap::Screen CurrentScreen()
{
    const UI::Scaling::Transform transform = OverlayTransform();
    return {static_cast<float>(WindowWidth),
            static_cast<float>(WindowHeight),
            transform.scaleX,
            transform.scaleY,
            transform.offsetX,
            transform.offsetY};
}

// The marker the original drew: Kind 1 an NPC (hidden in Crywolf while it is occupied, but the
// one at 228/48), Kind 2 a gate.
bool MarkerDrawn(const MINI_MAP& data)
{
    if (data.Kind == 2)
        return true;
    return !(gMapManager.WorldActive == WD_34CRYWOLF_1ST && m_OccupationState > 0) ||
           (data.Location[0] == 228 && data.Location[1] == 48 && gMapManager.WorldActive == WD_34CRYWOLF_1ST);
}

bool IsTileWalkable(int x, int y)
{
    if (x < 0 || x >= 256 || y < 0 || y >= 256)
        return false;
    const WORD att = TerrainWall[y * 256 + x];
    return (att & (TW_NOMOVE | TW_NOGROUND)) == 0;
}

bool FindNearestWalkable(int& tx, int& ty, int maxRadius)
{
    if (IsTileWalkable(tx, ty))
        return true;
    int bestDistSq = 999999;
    int bestX = -1;
    int bestY = -1;
    for (int r = 1; r <= maxRadius; ++r)
    {
        for (int dy = -r; dy <= r; ++dy)
        {
            for (int dx = -r; dx <= r; ++dx)
            {
                if (std::abs(dx) != r && std::abs(dy) != r)
                    continue;
                const int nx = tx + dx;
                const int ny = ty + dy;
                if (!IsTileWalkable(nx, ny))
                    continue;
                const int d2 = dx * dx + dy * dy;
                if (d2 < bestDistSq)
                {
                    bestDistSq = d2;
                    bestX = nx;
                    bestY = ny;
                }
            }
        }
        if (bestX >= 0)
        {
            tx = bestX;
            ty = bestY;
            return true;
        }
    }
    return false;
}

bool IsOverCloseButton(float logicalX, float logicalY)
{
    // .close is at (613, 3), 30 x 25 in 640x480 reference units.
    return logicalX >= 610.f && logicalX <= 640.f && logicalY >= 0.f && logicalY <= 30.f;
}
} // namespace

mu::ui::window::CMiniMap::CMiniMap()
{
    m_pNewUIMng = NULL;
    m_bSuccess = false;
    for (auto& data : m_Mini_Map_Data)
        data.Kind = 0;
    for (auto& box : m_Btn_Loc)
        box[0] = box[1] = box[2] = box[3] = 0.f;
}

mu::ui::window::CMiniMap::~CMiniMap()
{
    Release();
}

bool mu::ui::window::CMiniMap::Create(CManager* pNewUIMng)
{
    if (NULL == pNewUIMng)
        return false;

    m_pNewUIMng = pNewUIMng;
    m_pNewUIMng->AddUIObj(mu::ui::window::INTERFACE_MINI_MAP, this);
    m_bSuccess = false;

    LoadHotspotMarkers();
    BuildRmlUi();
    return true;
}

void mu::ui::window::CMiniMap::ClosingProcess()
{
    SocketClient->ToGameServer()->SendCloseNpcRequest();
}

float mu::ui::window::CMiniMap::GetLayerDepth()
{
    return 8.1f;
}

void mu::ui::window::CMiniMap::OpenningProcess()
{
    m_PendingClose = false;
    if (!m_HotspotsLoaded)
        LoadHotspotMarkers();
}

void mu::ui::window::CMiniMap::Release()
{
    CancelAutoWalk();
    if (m_pNewUIMng)
    {
        m_pNewUIMng->RemoveUIObj(this);
        m_pNewUIMng = NULL;
    }

    m_RmlView.Release();
}

void mu::ui::window::CMiniMap::SetBtnPos(int Num, float x, float y, float nx, float ny)
{
    m_Btn_Loc[Num][0] = x;
    m_Btn_Loc[Num][1] = y;
    m_Btn_Loc[Num][2] = nx;
    m_Btn_Loc[Num][3] = ny;
}

void mu::ui::window::CMiniMap::LoadHotspotMarkers()
{
    m_HotspotsLoaded = true;
    m_HotspotsByMap.clear();

    std::string content;
    if (const Content::Stream fp = Content::OpenIO(L"Data\\Local\\HotspotMarkers.txt"); fp != nullptr)
    {
        char buf[4096];
        size_t n = 0;
        while ((n = SDL_ReadIO(fp.get(), buf, sizeof(buf))) > 0)
        {
            content.append(buf, n);
        }
    }
    else
    {
        std::ifstream ifs("Data/Local/HotspotMarkers.txt", std::ios::binary);
        if (!ifs)
            return;
        std::ostringstream oss;
        oss << ifs.rdbuf();
        content = oss.str();
    }

    std::istringstream iss(content);
    std::string line;
    while (std::getline(iss, line))
    {
        if (!line.empty() && line.back() == '\r')
            line.pop_back();
        if (line.empty() || line[0] == '#')
            continue;

        // Format: MapId|X|Y|MobCount|Label
        std::vector<std::string> parts;
        std::size_t start = 0;
        while (parts.size() < 4)
        {
            const std::size_t pos = line.find('|', start);
            if (pos == std::string::npos)
                break;
            parts.push_back(line.substr(start, pos - start));
            start = pos + 1;
        }
        parts.push_back(line.substr(start));
        if (parts.size() < 5)
            continue;

        HotspotMarker hs;
        hs.mapId = std::atoi(parts[0].c_str());
        hs.x = std::atoi(parts[1].c_str());
        hs.y = std::atoi(parts[2].c_str());
        hs.mobCount = std::atoi(parts[3].c_str());
        hs.label = parts[4];
        if (hs.x < 0 || hs.x >= 256 || hs.y < 0 || hs.y >= 256)
            continue;
        m_HotspotsByMap[hs.mapId].push_back(std::move(hs));
    }
}

void mu::ui::window::CMiniMap::CancelAutoWalk()
{
    m_AutoWalkActive = false;
    m_AutoWalkPath.clear();
    m_AutoWalkIndex = 0;
    m_AutoWalkLabel.clear();
    m_LastSubTargetX = -1;
    m_LastSubTargetY = -1;
    m_AutoWalkChunkSent = false;
}

bool mu::ui::window::CMiniMap::ComputeFullMapPath(int startX, int startY, int goalX, int goalY,
                                                  std::vector<std::pair<int, int>>& outPath)
{
    outPath.clear();
    if (startX < 0 || startX >= 256 || startY < 0 || startY >= 256)
        return false;
    if (goalX < 0 || goalX >= 256 || goalY < 0 || goalY >= 256)
        return false;
    if (startX == goalX && startY == goalY)
    {
        outPath.emplace_back(goalX, goalY);
        return true;
    }

    constexpr int kGrid = 256;
    constexpr int kNodes = kGrid * kGrid;
    constexpr int kInf = 0x3fffffff;

    static std::vector<int> gScore;
    static std::vector<int> cameFrom;
    static std::vector<std::uint8_t> closed;
    gScore.assign(kNodes, kInf);
    cameFrom.assign(kNodes, -1);
    closed.assign(kNodes, 0);

    auto idxOf = [](int x, int y) { return y * kGrid + x; };
    auto heuristic = [&](int x, int y)
    {
        const int dx = std::abs(goalX - x);
        const int dy = std::abs(goalY - y);
        const int mn = std::min(dx, dy);
        return 10 * (dx + dy) - 6 * mn;
    };

    struct OpenNode
    {
        int f;
        int idx;
        bool operator>(const OpenNode& o) const { return f > o.f; }
    };

    std::priority_queue<OpenNode, std::vector<OpenNode>, std::greater<OpenNode>> open;
    const int startIdx = idxOf(startX, startY);
    const int goalIdx = idxOf(goalX, goalY);
    gScore[startIdx] = 0;
    open.push({heuristic(startX, startY), startIdx});

    static constexpr int kDx[8] = {1, -1, 0, 0, 1, 1, -1, -1};
    static constexpr int kDy[8] = {0, 0, 1, -1, 1, -1, 1, -1};
    static constexpr int kCost[8] = {10, 10, 10, 10, 14, 14, 14, 14};

    bool found = false;
    while (!open.empty())
    {
        const OpenNode cur = open.top();
        open.pop();

        if (closed[cur.idx])
            continue;
        closed[cur.idx] = 1;

        if (cur.idx == goalIdx)
        {
            found = true;
            break;
        }

        const int cx = cur.idx % kGrid;
        const int cy = cur.idx / kGrid;
        const int cg = gScore[cur.idx];

        for (int dir = 0; dir < 8; ++dir)
        {
            const int nx = cx + kDx[dir];
            const int ny = cy + kDy[dir];
            if (nx < 0 || nx >= kGrid || ny < 0 || ny >= kGrid)
                continue;
            const int nIdx = idxOf(nx, ny);
            if (closed[nIdx])
                continue;
            if (!IsTileWalkable(nx, ny))
                continue;
            // Avoid corner-clipping through walls/cage doors on diagonals.
            if (dir >= 4 && (!IsTileWalkable(cx + kDx[dir], cy) || !IsTileWalkable(cx, cy + kDy[dir])))
                continue;

            const int ng = cg + kCost[dir];
            if (ng < gScore[nIdx])
            {
                gScore[nIdx] = ng;
                cameFrom[nIdx] = cur.idx;
                open.push({ng + heuristic(nx, ny), nIdx});
            }
        }
    }

    if (!found)
        return false;

    for (int cur = goalIdx; cur != -1; cur = cameFrom[cur])
    {
        outPath.emplace_back(cur % kGrid, cur / kGrid);
    }
    std::reverse(outPath.begin(), outPath.end());
    return !outPath.empty();
}

void mu::ui::window::CMiniMap::StartAutoWalkTo(int targetX, int targetY, const std::string& label)
{
    if (Hero == nullptr || Hero->Dead > 0 || !Hero->Object.Live)
        return;

    int goalX = std::clamp(targetX, 0, 255);
    int goalY = std::clamp(targetY, 0, 255);
    if (!FindNearestWalkable(goalX, goalY, 4))
        return;

    std::vector<std::pair<int, int>> path;
    if (!ComputeFullMapPath(Hero->PositionX, Hero->PositionY, goalX, goalY, path))
        return;

    m_AutoWalkActive = true;
    m_AutoWalkMapId = gMapManager.WorldActive;
    m_AutoWalkTargetX = goalX;
    m_AutoWalkTargetY = goalY;
    m_AutoWalkLabel = label;
    m_AutoWalkPath = std::move(path);
    m_AutoWalkIndex = 0;
    m_LastSubTargetX = -1;
    m_LastSubTargetY = -1;
    m_AutoWalkChunkSent = false;
    m_LastHeroX = Hero->PositionX;
    m_LastHeroY = Hero->PositionY;
    m_LastProgressTick = SDL_GetTicks();
    m_LastMoveTick = 0;
}

void mu::ui::window::CMiniMap::UpdateAutoWalk()
{
    if (!m_AutoWalkActive)
        return;

    if (Hero == nullptr || Hero->Dead > 0 || !Hero->Object.Live)
    {
        CancelAutoWalk();
        return;
    }

    if (gMapManager.WorldActive != m_AutoWalkMapId)
    {
        CancelAutoWalk();
        return;
    }

    if (IsPress(VK_ESCAPE))
    {
        CancelAutoWalk();
        return;
    }

    if (GameLogic::Automation::IsSwingInProgress() || Hero->MovementType == MOVEMENT_ATTACK ||
        Hero->MovementType == MOVEMENT_SKILL)
    {
        CancelAutoWalk();
        return;
    }

    const int hx = Hero->PositionX;
    const int hy = Hero->PositionY;

    // Arrived within 2 tiles of final destination.
    if (std::max(std::abs(hx - m_AutoWalkTargetX), std::abs(hy - m_AutoWalkTargetY)) <= 2)
    {
        CancelAutoWalk();
        return;
    }

    const std::uint64_t now = SDL_GetTicks();
    if (hx != m_LastHeroX || hy != m_LastHeroY)
    {
        // Server correction or teleport: the hero jumped several tiles at once. Walking normally
        // advances one tile at a time, so stop the auto-walk instead of fighting the correction.
        const int jump = std::max(std::abs(hx - m_LastHeroX), std::abs(hy - m_LastHeroY));
        if (m_LastHeroX >= 0 && jump > kCorrectionJumpTiles)
        {
            CancelAutoWalk();
            return;
        }
        m_LastHeroX = hx;
        m_LastHeroY = hy;
        m_LastProgressTick = now;
    }
    else if (now - m_LastProgressTick > kStallTimeoutMs)
    {
        CancelAutoWalk();
        return;
    }

    if (m_AutoWalkPath.empty())
    {
        CancelAutoWalk();
        return;
    }

    // Advance waypoint index to the closest point near Hero so we always look ahead.
    const std::size_t searchEnd = std::min(m_AutoWalkPath.size(), m_AutoWalkIndex + 24);
    std::size_t bestIdx = m_AutoWalkIndex;
    int bestDist = 999999;
    for (std::size_t i = m_AutoWalkIndex; i < searchEnd; ++i)
    {
        const int d = std::max(std::abs(m_AutoWalkPath[i].first - hx), std::abs(m_AutoWalkPath[i].second - hy));
        if (d <= bestDist)
        {
            bestDist = d;
            bestIdx = i;
        }
    }
    m_AutoWalkIndex = bestIdx;

    // Pushed away from the planned route (e.g. a small server correction): cancel cleanly.
    if (bestDist > kRouteDeviationTiles)
    {
        CancelAutoWalk();
        return;
    }

    // Send the next chunk only when the current one is (almost) finished: the hero is within
    // 1-2 tiles of the end of the current chunk, or the current path already finished.
    // Previously a new chunk went out every ~180 ms while still walking, which made the server
    // see walk starts away from its own position ("Walk start position mismatch").
    bool chunkFinished = true;
    if (m_AutoWalkChunkSent)
    {
        const int distToChunkEnd =
            std::max(std::abs(hx - m_LastSubTargetX), std::abs(hy - m_LastSubTargetY));
        // (Hero->Movement is not used here: it can still be false right after SendMove.)
        const bool pathFinished = Hero->Movement &&
                                  (Hero->Path.PathNum <= 1 || Hero->Path.CurrentPath + 1 >= Hero->Path.PathNum);
        chunkFinished = distToChunkEnd <= kChunkEndDistance || pathFinished;
    }

    if (!chunkFinished || (now - m_LastMoveTick < kMoveCooldownMs))
        return;

    const std::size_t subIdx = std::min(m_AutoWalkPath.size() - 1, m_AutoWalkIndex + kLookaheadSteps);
    const int subX = m_AutoWalkPath[subIdx].first;
    const int subY = m_AutoWalkPath[subIdx].second;

    if (subX == hx && subY == hy)
    {
        CancelAutoWalk();
        return;
    }

    TargetX = subX;
    TargetY = subY;

    bool havePath = PathFinding2(hx, hy, subX, subY, &Hero->Path);
    if (!havePath)
    {
        // Fallback: feed our validated A* waypoints directly if TW_CHARACTER temporarily blocked PathFinding2.
        const std::size_t avail = m_AutoWalkPath.size() - m_AutoWalkIndex;
        const std::size_t steps = std::min<std::size_t>({avail, kLookaheadSteps + 1, static_cast<std::size_t>(MAX_PATH_FIND)});
        if (steps >= 2)
        {
            Hero->Path.Lock.lock();
            Hero->Path.PathX[0] = static_cast<unsigned char>(hx);
            Hero->Path.PathY[0] = static_cast<unsigned char>(hy);
            for (std::size_t s = 1; s < steps; ++s)
            {
                Hero->Path.PathX[s] = static_cast<unsigned char>(m_AutoWalkPath[m_AutoWalkIndex + s].first);
                Hero->Path.PathY[s] = static_cast<unsigned char>(m_AutoWalkPath[m_AutoWalkIndex + s].second);
            }
            Hero->Path.PathNum = static_cast<unsigned char>(steps);
            Hero->Path.CurrentPath = 0;
            Hero->Path.CurrentPathFloat = 0;
            Hero->Path.Lock.unlock();
            havePath = true;
        }
    }

    if (havePath)
    {
        Hero->MovementType = MOVEMENT_MOVE;
        SendMove(Hero, &Hero->Object);
        m_LastSubTargetX = subX;
        m_LastSubTargetY = subY;
        m_AutoWalkChunkSent = true;
        m_LastMoveTick = now;
    }
    else
    {
        // Recompute A* from current position once before giving up.
        std::vector<std::pair<int, int>> fresh;
        if (ComputeFullMapPath(hx, hy, m_AutoWalkTargetX, m_AutoWalkTargetY, fresh))
        {
            m_AutoWalkPath = std::move(fresh);
            m_AutoWalkIndex = 0;
            m_LastMoveTick = now;
        }
        else
        {
            CancelAutoWalk();
        }
    }
}

bool mu::ui::window::CMiniMap::UpdateKeyEvent()
{
    if (g_pNewUISystem->IsVisible(mu::ui::window::INTERFACE_MINI_MAP))
    {
        if (IsPress(VK_ESCAPE) == true || IsPress(VK_TAB) == true)
        {
            if (IsPress(VK_ESCAPE) == true)
                CancelAutoWalk();
            g_pNewUISystem->Hide(mu::ui::window::INTERFACE_MINI_MAP);
            PlayBuffer(SOUND_CLICK01);
            return false;
        }
    }
    return true;
}

bool mu::ui::window::CMiniMap::Render()
{
    // Nothing native left: the map, its markers, the frame and the hint are RmlUi. Kept because
    // CObject requires the override.
    return m_bSuccess;
}

bool mu::ui::window::CMiniMap::Update()
{
    UpdateAutoWalk();
    SyncRmlModel();

    if (m_PendingClose)
    {
        m_PendingClose = false;
        if (IsVisible())
            g_pNewUISystem->Hide(mu::ui::window::INTERFACE_MINI_MAP);
    }
    return true;
}

void mu::ui::window::CMiniMap::LoadImages(const wchar_t* Filename)
{
    CancelAutoWalk();
    if (!m_HotspotsLoaded)
        LoadHotspotMarkers();

    wchar_t Fname[300];
    int i = 0;
    mu_swprintf(Fname, L"Data\\%ls\\mini_map.ozt", Filename);
    if (Content::Probe(Fname) != Content::Found::File)
    {
        // Fallback: generate a clean procedural terrain radar directly from TerrainWall so EVERY
        // map (including Arena / World7) opens cleanly on Tab.
        m_bSuccess = true;
        m_UseProceduralMap = true;
        m_WorldName = Filename;
        ++m_ProceduralGenCounter;
    }
    else
    {
        m_bSuccess = true;
        m_UseProceduralMap = false;
        // The texture itself is loaded by the document (mini_map.rml's .map).
        m_WorldName = Filename;
    }

    mu_swprintf(Fname, L"Data\\Local\\%ls\\Minimap\\Minimap_%ls_%ls.bmd", g_strSelectedML.c_str(), Filename, g_strSelectedML.c_str());

    for (i = 0; i < MAX_MINI_MAP_DATA; i++)
    {
        m_Mini_Map_Data[i].Kind = 0;
    }

    const Content::Stream fp = Content::OpenIO(Fname);

    if (fp != nullptr)
    {
        int Size = sizeof(MINI_MAP_FILE);
        BYTE* Buffer = new BYTE[Size * MAX_MINI_MAP_DATA + 45];
        DWORD dwCheckSum;
        const bool complete = DataFileIO::ReadExact(fp.get(), Buffer, (Size * MAX_MINI_MAP_DATA) + 45) &&
                              DataFileIO::ReadExact(fp.get(), &dwCheckSum, sizeof(DWORD));

        if (!complete || dwCheckSum != GenerateCheckSum2(Buffer, (Size * MAX_MINI_MAP_DATA) + 45, 0x2BC1))
        {
            DataFileIO::ReportUnusableFile(Fname, L"File corrupted.");
        }
        else
        {
            BYTE* pSeek = Buffer;

            for (i = 0; i < MAX_MINI_MAP_DATA; i++)
            {
                BuxConvert(pSeek, Size);

                MINI_MAP_FILE current{ };
                auto target = &(m_Mini_Map_Data[i]);
                memcpy(&current, pSeek, Size);
                memcpy(target, pSeek, Size);

                CMultiLanguage::ConvertFromUtf8(target->Name, current.Name);
                pSeek += Size;
            }
        }

        delete[] Buffer;
    }
}

void mu::ui::window::CMiniMap::UnloadImages()
{
    CancelAutoWalk();
    m_WorldName.clear();
    m_UseProceduralMap = false;
}

bool mu::ui::window::CMiniMap::UpdateMouseEvent()
{
    // The close button's click is RmlUi's (minimap_close); like the original, the pointer over the
    // top 430 rows goes to nothing behind the map.
    const UI::Scaling::Transform overlay = OverlayTransform();
    const float pointerX = UI::Scaling::LogicalX(overlay, g_fWindowMouseX);
    const float pointerY = UI::Scaling::LogicalY(overlay, g_fWindowMouseY);
    const bool inMapArea = (pointerY >= 0.f && pointerY < static_cast<float>(kMapAreaHeight));

    if (inMapArea && !IsOverCloseButton(pointerX, pointerY) && Hero != nullptr)
    {
        if (IsPress(VK_RBUTTON))
        {
            if (m_AutoWalkActive)
            {
                CancelAutoWalk();
                PlayBuffer(SOUND_CLICK01);
            }
            return false;
        }

        if (IsPress(VK_LBUTTON))
        {
            const UI::MiniMap::Screen screen = CurrentScreen();
            const float length = UI::MiniMap::MapLength;
            const float heroY = (static_cast<float>(Hero->PositionX) / 256.f) * length;
            const float heroX = (static_cast<float>(Hero->PositionY) / 256.f) * length;

            // Check if clicking near a hotspot pin first.
            const auto it = m_HotspotsByMap.find(gMapManager.WorldActive);
            if (it != m_HotspotsByMap.end())
            {
                int bestIdx = -1;
                float bestDistSq = kHotspotHitRadius * kHotspotHitRadius;
                for (int idx = 0; idx < static_cast<int>(it->second.size()); ++idx)
                {
                    const HotspotMarker& hs = it->second[idx];
                    const UI::MiniMap::Point pt = UI::MiniMap::TileToScreen(
                        screen, heroX, heroY, static_cast<float>(hs.x), static_cast<float>(hs.y),
                        length, UI::MiniMap::MapRotation);
                    const float dx = g_fWindowMouseX - pt.x;
                    const float dy = g_fWindowMouseY - pt.y;
                    const float d2 = dx * dx + dy * dy;
                    if (d2 <= bestDistSq)
                    {
                        bestDistSq = d2;
                        bestIdx = idx;
                    }
                }
                if (bestIdx >= 0)
                {
                    const HotspotMarker& hs = it->second[bestIdx];
                    StartAutoWalkTo(hs.x, hs.y, hs.label);
                    PlayBuffer(SOUND_CLICK01);
                    return false;
                }
            }

            // Otherwise walk to the clicked map coordinate.
            int tileX = 0;
            int tileY = 0;
            if (UI::MiniMap::ScreenToTile(screen, heroX, heroY, g_fWindowMouseX, g_fWindowMouseY, length,
                                          UI::MiniMap::MapRotation, tileX, tileY))
            {
                StartAutoWalkTo(tileX, tileY, "");
                PlayBuffer(SOUND_CLICK01);
            }
            return false;
        }
    }

    return !inMapArea;
}

void mu::ui::window::CMiniMap::BindRmlModel(Rml::DataModelConstructor& c, MiniMapRmlModel& model)
{
    c.Bind("text_px", &model.textPx);
    c.Bind("close_hint", &model.closeHint);

    auto clip = c.RegisterStruct<MiniMapClipEntry>();
    clip.RegisterMember("left", &MiniMapClipEntry::left);
    clip.RegisterMember("top", &MiniMapClipEntry::top);
    clip.RegisterMember("width", &MiniMapClipEntry::width);
    clip.RegisterMember("height", &MiniMapClipEntry::height);
    clip.RegisterMember("world_left", &MiniMapClipEntry::worldLeft);
    clip.RegisterMember("world_top", &MiniMapClipEntry::worldTop);
    c.RegisterArray<std::vector<MiniMapClipEntry>>();
    c.Bind("clips", &model.clips);

    c.Bind("map_source", &model.mapSource);
    c.Bind("map_transform", &model.mapTransform);

    auto marker = c.RegisterStruct<MiniMapMarkerEntry>();
    marker.RegisterMember("portal", &MiniMapMarkerEntry::portal);
    marker.RegisterMember("size", &MiniMapMarkerEntry::size);
    marker.RegisterMember("transform", &MiniMapMarkerEntry::transform);
    c.RegisterArray<std::vector<MiniMapMarkerEntry>>();
    c.Bind("markers", &model.markers);

    auto hotspot = c.RegisterStruct<MiniMapHotspotEntry>();
    hotspot.RegisterMember("left", &MiniMapHotspotEntry::left);
    hotspot.RegisterMember("top", &MiniMapHotspotEntry::top);
    hotspot.RegisterMember("hovered", &MiniMapHotspotEntry::hovered);
    hotspot.RegisterMember("active_target", &MiniMapHotspotEntry::activeTarget);
    c.RegisterArray<std::vector<MiniMapHotspotEntry>>();
    c.Bind("hotspots", &model.hotspots);

    auto routeDot = c.RegisterStruct<MiniMapRouteDotEntry>();
    routeDot.RegisterMember("left", &MiniMapRouteDotEntry::left);
    routeDot.RegisterMember("top", &MiniMapRouteDotEntry::top);
    c.RegisterArray<std::vector<MiniMapRouteDotEntry>>();
    c.Bind("route_dots", &model.routeDots);

    c.RegisterArray<std::vector<Rml::String>>();
    c.Bind("side_lines", &model.sideLines);
    c.RegisterArray<std::vector<float>>();

    c.Bind("dest_visible", &model.destVisible);
    c.Bind("dest_left", &model.destLeft);
    c.Bind("dest_top", &model.destTop);

    c.Bind("status_visible", &model.statusVisible);
    c.Bind("status_text", &model.statusText);
    c.Bind("status_width", &model.statusWidth);
    c.Bind("status_height", &model.statusHeight);

    c.Bind("hint_visible", &model.hintVisible);
    c.Bind("hint_text", &model.hintText);
    c.Bind("hint_sub_text", &model.hintSubText);
    c.Bind("hint_left", &model.hintLeft);
    c.Bind("hint_top", &model.hintTop);
    c.Bind("hint_width", &model.hintWidth);
    c.Bind("hint_height", &model.hintHeight);

    c.BindEventCallback("minimap_close", [this](Rml::DataModelHandle, Rml::Event&, const Rml::VariantList&)
                        { m_PendingClose = true; });
}

void mu::ui::window::CMiniMap::BuildRmlUi()
{
    m_RmlView.Ensure();
}

void mu::ui::window::CMiniMap::SyncRmlModel()
{
    BuildRmlUi();
    if (!m_RmlView.Document())
        return;

    const bool visible = IsVisible() && m_bSuccess && Hero != nullptr;
    // Over the location bar, the logs and the buff strip, under the bottom HUD: the stacking table
    // (UI/RmlBridge/RmlStackingOrder.cpp) orders it as the original's layer depths did.
    UI::RmlBridge::SyncDocumentVisibilityInFront(m_RmlView.Document(), visible);

    if (!visible)
        return;

    SyncScreen();
    SyncClips();
    SyncMap();
    SyncHint();
}

void mu::ui::window::CMiniMap::SyncScreen()
{
    UI::RmlBridge::SyncNativeTextSize(m_RmlView.Binder());
    Sync(m_RmlView.Binder(), &MiniMapRmlModel::closeHint, "close_hint", StringUtils::WideToNarrow(I18N::Game::Close388));

    // The border tiles depend on the screen alone: rebuilt when it changes, or when a theme reload
    // left the model empty.
    const UI::MiniMap::Screen screen = CurrentScreen();
    if (screen == m_SideLinesScreen && !m_RmlView.GetModel().sideLines.empty())
        return;
    m_SideLinesScreen = screen;
    std::vector<Rml::String> sideLines;
    sideLines.reserve(kSideTiles * 2);
    for (int i = 0; i < kSideTiles; ++i)
    {
        const float y = static_cast<float>(i) * (kTileWidth - 3.f);
        sideLines.push_back(MatrixText(UI::MiniMap::ElementToQuad(
            UI::MiniMap::RotatedQuad(screen, kTileHeight / 2.f, y, kTileWidth, kTileHeight, -90.f), kSideElementWidth,
            kSideElementHeight)));
        sideLines.push_back(MatrixText(UI::MiniMap::ElementToQuad(
            UI::MiniMap::RotatedQuad(screen, REFERENCE_WIDTH - kTileHeight / 2.f, y, kTileWidth, kTileHeight, 90.f),
            kSideElementWidth, kSideElementHeight)));
    }
    Sync(m_RmlView.Binder(), &MiniMapRmlModel::sideLines, "side_lines", std::move(sideLines));
}

void mu::ui::window::CMiniMap::SyncClips()
{
    // The original drew the bottom HUD strip over the map, so the map paints only outside it:
    // above the strip, and beside it down to the screen's bottom edge.
    const float width = static_cast<float>(WindowWidth);
    const float height = static_cast<float>(WindowHeight);
    UI::Placement::PlacementParticipant::Box strip;
    const bool hasStrip = UI::Placement::SlotBox("main_hud", strip);
    const float bandTop = hasStrip ? std::clamp(strip.top, 0.f, height) : height;
    const float bandBottom = hasStrip ? std::clamp(strip.top + strip.height, bandTop, height) : height;
    const float bandLeft = std::clamp(strip.left, 0.f, width);
    const float bandRight = std::clamp(strip.left + strip.width, bandLeft, width);

    std::vector<MiniMapClipEntry> clips;
    clips.push_back({0.f, 0.f, width, bandTop, 0.f, 0.f});
    if (bandLeft > 0.f && bandBottom > bandTop)
        clips.push_back({0.f, bandTop, bandLeft, bandBottom - bandTop, 0.f, -bandTop});
    if (bandRight < width && bandBottom > bandTop)
        clips.push_back({bandRight, bandTop, width - bandRight, bandBottom - bandTop, -bandRight, -bandTop});
    if (bandBottom < height)
        clips.push_back({0.f, bandBottom, width, height - bandBottom, 0.f, -bandBottom});

    MiniMapRmlModel& model = m_RmlView.GetModel();
    const bool same =
        model.clips.size() == clips.size() &&
        std::equal(clips.begin(), clips.end(), model.clips.begin(),
                   [](const MiniMapClipEntry& a, const MiniMapClipEntry& b)
                   { return a.left == b.left && a.top == b.top && a.width == b.width && a.height == b.height; });
    if (same)
        return;
    model.clips = std::move(clips);
    m_RmlView.MarkDirty("clips");
}

void mu::ui::window::CMiniMap::SyncMap()
{
    const UI::MiniMap::Screen screen = CurrentScreen();
    const float length = UI::MiniMap::MapLength;
    const float heroY = (static_cast<float>(Hero->PositionX) / 256.f) * length;
    const float heroX = (static_cast<float>(Hero->PositionY) / 256.f) * length;

    Rml::String source;
    if (m_UseProceduralMap)
    {
        char buf[96];
        std::snprintf(buf, sizeof(buf), "__procedural_minimap__%d_%u", gMapManager.WorldActive, m_ProceduralGenCounter);
        source = buf;
    }
    else if (!m_WorldName.empty())
    {
        // Relative to the document: themes/<theme>/mini_map.rml -> Data/<World>/mini_map.tga.
        source = "../../../../" + StringUtils::WideToNarrow(m_WorldName.c_str()) + "/mini_map.tga";
    }
    Sync(m_RmlView.Binder(), &MiniMapRmlModel::mapSource, "map_source", std::move(source));

    Sync(m_RmlView.Binder(), &MiniMapRmlModel::mapTransform, "map_transform",
         MatrixText(UI::MiniMap::ElementToQuad(
             UI::MiniMap::MapQuad(screen, heroX, heroY, length, UI::MiniMap::MapRotation), length, length)));

    // 1. Native NPC / portal markers.
    std::vector<MiniMapMarkerEntry> markers;
    for (int i = 0; i < MAX_MINI_MAP_DATA; i++)
    {
        const MINI_MAP& data = m_Mini_Map_Data[i];
        if (data.Kind <= 0)
            break;
        if (data.Kind != 1 && data.Kind != 2)
            continue;

        const bool portal = data.Kind == 2;
        const float size = portal ? kPortalSize : kNpcSize;
        const float pointY = (static_cast<float>(data.Location[0]) / 256.f) * length;
        const float pointX = (static_cast<float>(data.Location[1]) / 256.f) * length;
        const UI::MiniMap::Marker marker =
            UI::MiniMap::MarkerQuad(screen, heroX, heroY, pointX, pointY, size, static_cast<float>(data.Rotation),
                                    length, UI::MiniMap::MapRotation, portal);
        if (!MarkerDrawn(data))
            continue;
        SetBtnPos(i, marker.hitBox[0], marker.hitBox[1], marker.hitBox[2], marker.hitBox[3]);
        markers.push_back({portal, size, MatrixText(UI::MiniMap::ElementToQuad(marker.quad, size, size))});
    }

    MiniMapRmlModel& model = m_RmlView.GetModel();
    const bool sameMarkers =
        model.markers.size() == markers.size() &&
        std::equal(markers.begin(), markers.end(), model.markers.begin(),
                   [](const MiniMapMarkerEntry& a, const MiniMapMarkerEntry& b)
                   { return a.portal == b.portal && a.size == b.size && a.transform == b.transform; });
    if (!sameMarkers)
    {
        model.markers = std::move(markers);
        m_RmlView.MarkDirty("markers");
    }

    // 2. Hotspot markers for the active map.
    m_HoveredHotspotIndex = -1;
    std::vector<MiniMapHotspotEntry> hotspots;
    const auto hsIt = m_HotspotsByMap.find(gMapManager.WorldActive);
    if (hsIt != m_HotspotsByMap.end())
    {
        float bestHoverDistSq = kHotspotHitRadius * kHotspotHitRadius;
        hotspots.reserve(hsIt->second.size());
        for (int idx = 0; idx < static_cast<int>(hsIt->second.size()); ++idx)
        {
            const HotspotMarker& hs = hsIt->second[idx];
            const UI::MiniMap::Point pt = UI::MiniMap::TileToScreen(
                screen, heroX, heroY, static_cast<float>(hs.x), static_cast<float>(hs.y),
                length, UI::MiniMap::MapRotation);

            const float dx = g_fWindowMouseX - pt.x;
            const float dy = g_fWindowMouseY - pt.y;
            const float d2 = dx * dx + dy * dy;
            if (d2 <= bestHoverDistSq)
            {
                bestHoverDistSq = d2;
                m_HoveredHotspotIndex = idx;
            }

            const bool isTarget = m_AutoWalkActive &&
                                  std::abs(hs.x - m_AutoWalkTargetX) <= 2 &&
                                  std::abs(hs.y - m_AutoWalkTargetY) <= 2;
            hotspots.push_back({pt.x, pt.y, false, isTarget});
        }
        if (m_HoveredHotspotIndex >= 0 && m_HoveredHotspotIndex < static_cast<int>(hotspots.size()))
            hotspots[m_HoveredHotspotIndex].hovered = true;
    }

    const bool sameHotspots =
        model.hotspots.size() == hotspots.size() &&
        std::equal(hotspots.begin(), hotspots.end(), model.hotspots.begin(),
                   [](const MiniMapHotspotEntry& a, const MiniMapHotspotEntry& b)
                   {
                       return std::abs(a.left - b.left) < 0.25f && std::abs(a.top - b.top) < 0.25f &&
                              a.hovered == b.hovered && a.activeTarget == b.activeTarget;
                   });
    if (!sameHotspots)
    {
        model.hotspots = std::move(hotspots);
        m_RmlView.MarkDirty("hotspots");
    }

    // 3. Auto-walk route dots, destination pin, and status banner.
    std::vector<MiniMapRouteDotEntry> routeDots;
    bool destVisible = false;
    float destLeft = 0.f;
    float destTop = 0.f;
    bool statusVisible = false;
    Rml::String statusText;
    float statusWidth = 0.f;
    float statusHeight = 0.f;

    if (m_AutoWalkActive && gMapManager.WorldActive == m_AutoWalkMapId)
    {
        const UI::MiniMap::Point destPt = UI::MiniMap::TileToScreen(
            screen, heroX, heroY, static_cast<float>(m_AutoWalkTargetX), static_cast<float>(m_AutoWalkTargetY),
            length, UI::MiniMap::MapRotation);
        destVisible = true;
        destLeft = destPt.x;
        destTop = destPt.y;

        // Sample every 4 tiles along the remaining path for a clean dotted gold trail.
        for (std::size_t i = m_AutoWalkIndex + 3; i + 2 < m_AutoWalkPath.size(); i += 4)
        {
            const UI::MiniMap::Point pt = UI::MiniMap::TileToScreen(
                screen, heroX, heroY, static_cast<float>(m_AutoWalkPath[i].first),
                static_cast<float>(m_AutoWalkPath[i].second), length, UI::MiniMap::MapRotation);
            routeDots.push_back({pt.x, pt.y});
        }

        statusVisible = true;
        char statusBuf[256];
        if (!m_AutoWalkLabel.empty())
        {
            std::snprintf(statusBuf, sizeof(statusBuf), "Indo para %s (%d, %d)...  [Botao direito cancela]",
                          m_AutoWalkLabel.c_str(), m_AutoWalkTargetX, m_AutoWalkTargetY);
        }
        else
        {
            std::snprintf(statusBuf, sizeof(statusBuf), "Indo para (%d, %d)...  [Botao direito cancela]",
                          m_AutoWalkTargetX, m_AutoWalkTargetY);
        }
        statusText = statusBuf;
        const SIZE measured = MeasureLabelPx(statusText);
        const float textPx = m_RmlView.GetModel().textPx > 1.f ? m_RmlView.GetModel().textPx : 14.f;
        // Content box: padding 4/10 and 1px border sit outside it (content-box).
        statusWidth = static_cast<float>(measured.cx) + 8.f;
        statusHeight = std::max(static_cast<float>(measured.cy), textPx) + 4.f;
    }

    const bool sameDots =
        model.routeDots.size() == routeDots.size() &&
        std::equal(routeDots.begin(), routeDots.end(), model.routeDots.begin(),
                   [](const MiniMapRouteDotEntry& a, const MiniMapRouteDotEntry& b)
                   { return std::abs(a.left - b.left) < 0.25f && std::abs(a.top - b.top) < 0.25f; });
    if (!sameDots)
    {
        model.routeDots = std::move(routeDots);
        m_RmlView.MarkDirty("route_dots");
    }

    Sync(m_RmlView.Binder(), &MiniMapRmlModel::destVisible, "dest_visible", destVisible);
    Sync(m_RmlView.Binder(), &MiniMapRmlModel::destLeft, "dest_left", destLeft);
    Sync(m_RmlView.Binder(), &MiniMapRmlModel::destTop, "dest_top", destTop);
    Sync(m_RmlView.Binder(), &MiniMapRmlModel::statusVisible, "status_visible", statusVisible);
    Sync(m_RmlView.Binder(), &MiniMapRmlModel::statusText, "status_text", statusText);
    Sync(m_RmlView.Binder(), &MiniMapRmlModel::statusWidth, "status_width", statusWidth);
    Sync(m_RmlView.Binder(), &MiniMapRmlModel::statusHeight, "status_height", statusHeight);
}

void mu::ui::window::CMiniMap::SyncHint()
{
    bool found = false;
    Rml::String hintText;
    Rml::String hintSubText;
    float left = 0.f;
    float top = 0.f;

    // Prioritize hovered hotspot tooltip.
    if (m_HoveredHotspotIndex >= 0)
    {
        const auto hsIt = m_HotspotsByMap.find(gMapManager.WorldActive);
        if (hsIt != m_HotspotsByMap.end() && m_HoveredHotspotIndex < static_cast<int>(hsIt->second.size()))
        {
            const HotspotMarker& hs = hsIt->second[m_HoveredHotspotIndex];
            char buf[256];
            std::snprintf(buf, sizeof(buf), "%s (%d mobs) - (%d, %d)", hs.label.c_str(), hs.mobCount, hs.x, hs.y);
            found = true;
            hintText = buf;
            hintSubText = "Clique para andar";
            left = std::clamp(g_fWindowMouseX + 14.f, 8.f, std::max(8.f, static_cast<float>(WindowWidth) - 290.f));
            top = std::clamp(g_fWindowMouseY - 38.f, 8.f, std::max(8.f, static_cast<float>(WindowHeight) - 64.f));
        }
    }

    // Fallback: native NPC / portal markers.
    if (!found)
    {
        const UI::Scaling::Transform transform = OverlayTransform();
        const float pointerX = UI::Scaling::LogicalX(transform, g_fWindowMouseX);
        const float pointerY = UI::Scaling::LogicalY(transform, g_fWindowMouseY);
        for (int i = 0; i < MAX_MINI_MAP_DATA && !found; i++)
        {
            if (m_Mini_Map_Data[i].Kind <= 0)
                break;
            const float* box = m_Btn_Loc[i];
            if (pointerX > box[0] && pointerX < (box[0] + box[2]) && pointerY > box[1] && pointerY < (box[1] + box[3]))
            {
                found = true;
                hintText = StringUtils::WideToNarrow(m_Mini_Map_Data[i].Name);
                left = std::clamp(g_fWindowMouseX + 12.f, 8.f, std::max(8.f, static_cast<float>(WindowWidth) - 220.f));
                top = std::clamp(g_fWindowMouseY - 26.f, 8.f, std::max(8.f, static_cast<float>(WindowHeight) - 44.f));
            }
        }
    }

    float hintWidth = 0.f;
    float hintHeight = 0.f;
    if (found)
    {
        const SIZE mainSize = MeasureLabelPx(hintText);
        const float textPx = m_RmlView.GetModel().textPx > 1.f ? m_RmlView.GetModel().textPx : 14.f;
        float contentW = static_cast<float>(mainSize.cx);
        float contentH = std::max(static_cast<float>(mainSize.cy), textPx);
        if (!hintSubText.empty())
        {
            const SIZE subSize = MeasureLabelPx(hintSubText);
            contentW = std::max(contentW, static_cast<float>(subSize.cx));
            contentH += std::max(static_cast<float>(subSize.cy), textPx * 0.85f) + 2.f;
        }
        // Slack covers a theme font wider than the native measurement. Padding/border are outside.
        hintWidth = contentW + 12.f;
        hintHeight = contentH + 4.f;
        left = std::clamp(left, 8.f, std::max(8.f, static_cast<float>(WindowWidth) - hintWidth - 24.f));
        top = std::clamp(top, 8.f, std::max(8.f, static_cast<float>(WindowHeight) - hintHeight - 16.f));
    }

    Sync(m_RmlView.Binder(), &MiniMapRmlModel::hintVisible, "hint_visible", found);
    if (!found)
        return;
    Sync(m_RmlView.Binder(), &MiniMapRmlModel::hintText, "hint_text", std::move(hintText));
    Sync(m_RmlView.Binder(), &MiniMapRmlModel::hintSubText, "hint_sub_text", std::move(hintSubText));
    Sync(m_RmlView.Binder(), &MiniMapRmlModel::hintLeft, "hint_left", left);
    Sync(m_RmlView.Binder(), &MiniMapRmlModel::hintTop, "hint_top", top);
    Sync(m_RmlView.Binder(), &MiniMapRmlModel::hintWidth, "hint_width", hintWidth);
    Sync(m_RmlView.Binder(), &MiniMapRmlModel::hintHeight, "hint_height", hintHeight);
}
