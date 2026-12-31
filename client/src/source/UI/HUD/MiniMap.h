#pragma once

#include "UI/Core/WindowObject.h"
#include "UI/Core/WindowManager.h"
#include "UI/HUD/MainFrameWindow.h"
#include "UI/HUD/ChatLogWindow.h"
#include "UI/Inventory/MyInventory.h"
#include "UI/HUD/MiniMapLayout.h"
#include "UI/HUD/MiniMapRmlModel.h"
#include "UI/RmlBridge/RmlThemedView.h"

#include <cstdint>
#include <string>
#include <unordered_map>
#include <utility>
#include <vector>

namespace Rml
{
class ElementDocument;
}

namespace mu::ui::window
{
struct HotspotMarker
{
    int mapId = -1;
    int x = 0;
    int y = 0;
    int mobCount = 0;
    std::string label;
};

// The full-screen mini map. mini_map.rml draws it; C++ keeps the world's marker data, hotspot
// pins, A* full-map click-to-walk, the hero's position, the turned quads of the map and its
// markers (MiniMapLayout.h), the marker name hint, Tab/Escape and the close request.
class CMiniMap : public CObject
{
public:
    bool m_bSuccess;

    CMiniMap();
    virtual ~CMiniMap();

    bool Create(CManager* pNewUIMng);
    void Release();

    void SetBtnPos(int Num, float x, float y, float nx, float ny);

    bool UpdateMouseEvent();
    bool UpdateKeyEvent();
    bool Update();
    bool Render();

    float GetLayerDepth(); //. 8.1f

    void OpenningProcess();
    void ClosingProcess();
    void LoadImages(const wchar_t* Filename);
    void UnloadImages();

    void CancelAutoWalk();
    bool IsAutoWalking() const { return m_AutoWalkActive; }

private:
    void BuildRmlUi();
    void SyncRmlModel();
    void SyncScreen();
    void SyncMap();
    void SyncHint();
    void SyncClips();

    void LoadHotspotMarkers();
    void StartAutoWalkTo(int targetX, int targetY, const std::string& label);
    void UpdateAutoWalk();
    bool ComputeFullMapPath(int startX, int startY, int goalX, int goalY, std::vector<std::pair<int, int>>& outPath);

    CManager* m_pNewUIMng;
    MINI_MAP m_Mini_Map_Data[MAX_MINI_MAP_DATA];
    float m_Btn_Loc[MAX_MINI_MAP_DATA][4];

    // The world folder (e.g. L"World1") whose mini_map texture the document shows.
    std::wstring m_WorldName;
    bool m_UseProceduralMap = false;
    std::uint32_t m_ProceduralGenCounter = 0;

    // Hotspot markers loaded from Data/Local/HotspotMarkers.txt, keyed by MapId.
    bool m_HotspotsLoaded = false;
    std::unordered_map<int, std::vector<HotspotMarker>> m_HotspotsByMap;
    int m_HoveredHotspotIndex = -1;

    // Full-map A* auto-walk state.
    bool m_AutoWalkActive = false;
    int m_AutoWalkMapId = -1;
    int m_AutoWalkTargetX = 0;
    int m_AutoWalkTargetY = 0;
    std::string m_AutoWalkLabel;
    std::vector<std::pair<int, int>> m_AutoWalkPath;
    std::size_t m_AutoWalkIndex = 0;
    int m_LastSubTargetX = -1;
    int m_LastSubTargetY = -1;
    // True after the first movement chunk of the current auto-walk was sent.
    bool m_AutoWalkChunkSent = false;
    int m_LastHeroX = -1;
    int m_LastHeroY = -1;
    std::uint64_t m_LastProgressTick = 0;
    std::uint64_t m_LastMoveTick = 0;

    void BindRmlModel(Rml::DataModelConstructor& c, MiniMapRmlModel& model);
    UI::RmlBridge::ThemedView<MiniMapRmlModel> m_RmlView{"mini_map",
        [this](Rml::DataModelConstructor& c, MiniMapRmlModel& model) { BindRmlModel(c, model); },
        {{"Data/Interface/RmlUi/mini_map.rml"}}};
    bool m_PendingClose = false;
    // The screen the border tiles' matrices were built for (SyncScreen()).
    UI::MiniMap::Screen m_SideLinesScreen;
};
}
