#pragma once

#include "UI/Core/WindowObject.h"
#include "UI/Core/WindowManager.h"
#include "UI/RmlBridge/RmlThemedView.h"

#include <RmlUi/Core/Types.h>

#include <array>
#include <mutex>
#include <string>
#include <vector>

namespace mu::ui::window
{
    // Consumes @@PT|... silent server notices; returns true if handled.
    bool HandlePassiveTreeTelemetryMessage(const wchar_t* text);

    // MU FORJA PoE-style Passive Skill Tree window (hotkey '[' or Master window button).
    class CMuForjaPassiveTreeWindow : public CObject
    {
    public:
        CMuForjaPassiveTreeWindow();
        ~CMuForjaPassiveTreeWindow() override;

        bool Create(CManager* pNewUIMng);
        void Release();
        void Show(bool bShow) override;
        void Toggle();

        bool UpdateMouseEvent() override;
        bool UpdateKeyEvent() override;
        bool Update() override;
        bool Render() override;
        float GetLayerDepth() override;

        // Called from WSclient ReceiveNotice on @@PT|...
        void OnServerMessage(const std::string& utf8);

    private:
        struct NodeVm
        {
            int id = 0;
            Rml::String cls;
            Rml::String label;
            Rml::String style;
        };

        struct EdgeVm
        {
            Rml::String cls;
            Rml::String style;
        };

        struct Model
        {
            Rml::String classCode = "DK";
            Rml::String pointsText = "0 / 0";
            Rml::String remainingText = "0";
            Rml::String sourcesText = "0 RR · 0 ML · 0 Pets";
            Rml::String statusText = "Arraste o mapa para mover. Clique em um nó para selecionar/alocar.";
            bool statusWarn = false;

            // Selected / hovered node details
            int selectedId = 0;
            Rml::String selName = "Selecione um nó";
            Rml::String selKind = "Árvore Passiva da Forja";
            Rml::String selDesc = "Clique em um nó ligado ao seu início de classe para alocar.";
            Rml::String selAction = "";
            bool selCanAlloc = false;
            bool selCanRemove = false;
            Rml::String removeCostText = "";
            Rml::String fullRespecText = "Respec Completo";

            std::vector<NodeVm> nodes;
            std::vector<EdgeVm> edges;
        };

        void BindModel(Rml::DataModelConstructor& c, Model& model);
        void SyncVisibility();
        void SendCommand(const std::string& ascii);
        void RebuildViewport();
        void SelectNode(int nodeId);
        void CenterOnClassStart();
        void PanBy(float dx, float dy);
        void ZoomBy(float factor);
        bool IsAllocated(int nodeId) const;
        bool IsAdjacentToAllocated(int nodeId) const;
        bool CanRemoveKeepingConnected(int nodeId) const;
        int FindClassStartNode() const;
        void ApplyPendingMessages();
        bool ViewportLocalDp(float mouseX, float mouseY, float& outX, float& outY) const;
        int HitTestNode(float localX, float localY) const;
        void HandleViewportClick(float mouseX, float mouseY);

        CManager* m_pNewUIMng = nullptr;
        UI::RmlBridge::ThemedView<Model> m_View{"mu_forja_passive_tree",
            [this](Rml::DataModelConstructor& c, Model& model) { BindModel(c, model); },
            {{"Data/Interface/RmlUi/mu_forja_passive_tree.rml"}}};

        bool m_DocShown = false;
        std::mutex m_Mutex;
        std::vector<std::string> m_PendingMessages;

        // Server state
        std::string m_ClassCode = "DK";
        int m_TotalPoints = 0;
        int m_SpentPoints = 0;
        int m_Resets = 0;
        int m_MasterLevel = 0;
        int m_Pets = 0;
        bool m_FreeRespec = true;
        std::array<bool, 320> m_Allocated{};

        // Camera (in 0..2000 tree space mapped to 500x320 viewport)
        float m_CamX = 1000.0f;
        float m_CamY = 1000.0f;
        float m_Zoom = 0.28f;
        int m_SelectedId = 0;
        bool m_Dragging = false;
        float m_DragStartX = 0.0f;
        float m_DragStartY = 0.0f;
        float m_DragCamX = 1000.0f;
        float m_DragCamY = 1000.0f;
        bool m_DragMoved = false;
    };
}
