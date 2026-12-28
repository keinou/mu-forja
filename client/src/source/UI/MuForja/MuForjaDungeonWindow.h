#pragma once

#include "UI/Core/WindowObject.h"
#include "UI/Core/WindowManager.h"
#include "UI/RmlBridge/RmlThemedView.h"

#include <RmlUi/Core/Types.h>

#include <mutex>
#include <string>
#include <thread>
#include <vector>

// MU FORJA standalone Dungeon Finder (teclas D / F7): 2-column window with the dungeon list on the
// left and the selected dungeon (Tier selection / Ranking sub-tabs) on the right.
namespace mu::ui::window
{
    class CMuForjaDungeonWindow : public CObject
    {
    public:
        CMuForjaDungeonWindow();
        ~CMuForjaDungeonWindow() override;

        bool Create(CManager* pNewUIMng);
        void Release();
        void Show(bool bShow) override;
        void Toggle();

        bool UpdateMouseEvent() override;
        bool UpdateKeyEvent() override;
        bool Update() override;
        bool Render() override;
        float GetLayerDepth() override;

    private:
        struct Line
        {
            Rml::String text;
        };
        struct RankRow
        {
            Rml::String rank;
            Rml::String leader;
            Rml::String time;
            Rml::String date;
        };
        struct Model
        {
            Rml::String daily = "-";
            Rml::String plan;
            Rml::String status;
            bool loading = false;
            int subTab = 0;      // 0 = Seleção de Tier, 1 = Ranking
            int tier = 1;
            Rml::String mode = "solo"; // ranking mode
            Rml::String tierTitle;
            Rml::String boss;
            Rml::String recommended;
            Rml::String waves;
            std::vector<Line> mechanics;
            std::vector<Line> drops;
            std::vector<RankRow> rank;
        };

        struct Result
        {
            int tier = 1;
            std::string mode;
            bool ok = false;
            long httpStatus = 0;
            std::string body;
            std::string error;
        };

        void BindModel(Rml::DataModelConstructor& c, Model& model);
        void SyncVisibility();
        void Refresh();
        void ApplyResults();
        void ApplyDungeon(const std::string& body);
        void SendCommand(const std::string& ascii);
        std::string CurrentCharacter() const;
        std::string ApiBase() const;

        CManager* m_pNewUIMng = nullptr;
        UI::RmlBridge::ThemedView<Model> m_View{"mu_forja_dungeon",
            [this](Rml::DataModelConstructor& c, Model& model) { BindModel(c, model); },
            {{"Data/Interface/RmlUi/mu_forja_dungeon.rml"}}};

        std::mutex m_Mutex;
        std::vector<Result> m_Results;
        std::vector<std::thread> m_Threads;
        bool m_DocShown = false;
    };
}
