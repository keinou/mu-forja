#pragma once

#include <mutex>
#include <string>
#include <thread>
#include <vector>

#include "UI/Core/WindowObject.h"
#include "UI/Core/WindowManager.h"
#include "UI/RmlBridge/RmlThemedView.h"
#include "UI/Inventory/ItemCameraTarget.h"

// MU FORJA docked Jewel Bank (tecla J): native 190x429 docked panel placed by the workspace
// directly to the left of the Inventory, like the Vault.
namespace mu::ui::window
{
    class CMuForjaJewelBankWindow : public CObject
    {
    public:
        CMuForjaJewelBankWindow();
        ~CMuForjaJewelBankWindow() override;

        bool Create(CManager* pNewUIMng);
        void Release();

        void Show(bool bShow) override;
        bool UpdateMouseEvent() override;
        bool UpdateKeyEvent() override;
        bool Update() override;
        bool Render() override;
        float GetLayerDepth() override;
        Rml::ElementDocument* GetPlacedDocument() const override { return m_View.Document(); }

        void Refresh();

    private:
        void RenderJewels();

    private:
        struct Model
        {
            Rml::String bless = "0";
            Rml::String soul = "0";
            Rml::String chaos = "0";
            Rml::String life = "0";
            Rml::String creation = "0";
            Rml::String zen = "0";
            Rml::String status;
        };
        struct Result
        {
            bool ok = false;
            long httpStatus = 0;
            std::string body;
            std::string error;
        };

        void BindModel(Rml::DataModelConstructor& c, Model& model);
        void SyncVisibility();
        void StartFetch(int delayMs);
        void ApplyResults();
        void SendCommand(const std::string& ascii);
        std::string CurrentCharacter() const;
        std::string ApiBase() const;

        CManager* m_pNewUIMng = nullptr;
        UI::RmlBridge::ThemedView<Model> m_View{"mu_forja_jbank",
            [this](Rml::DataModelConstructor& c, Model& model) { BindModel(c, model); },
            {{"Data/Interface/RmlUi/mu_forja_jbank.rml"}}};

        std::mutex m_Mutex;
        std::vector<Result> m_Results;
        std::vector<std::thread> m_Threads;
        bool m_DocShown = false;
        // The real 3D jewel models, drawn into #jb_item_view over each row's slot.
        UI::Items::ItemCameraTarget m_ItemTarget{[this](const Rml::Vector2f&, const Rml::Vector2f&) { RenderJewels(); }};
    };
}
