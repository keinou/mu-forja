#pragma once

#include <array>
#include <memory>
#include <mutex>
#include <string>
#include <vector>

#include "UI/Core/WindowObject.h"
#include "UI/Core/WindowManager.h"
#include "UI/RmlBridge/RmlThemedView.h"
#include "UI/Inventory/ItemCameraTarget.h"
#include "UI/MuForja/CollectionCatalogData.h"

namespace mu::ui::window
{
    // Consumes @@CL|... silent server notices; returns true if handled.
    bool HandleCollectionTelemetryMessage(const wchar_t* wideText);
    bool IsCollectionPickModeActive();
    bool IsCollectionWindowOpen();
    bool IsPointerOverCollectionPanel();
    bool TryOfferInventoryItemToCollection(ITEM* item, int serverSlot, bool fromTradeOrShop);

    // MU FORJA Item Collection window ("Coleção da Forja", hotkey 'N' or /colecao).
    class CMuForjaCollectionWindow : public CObject
    {
    public:
        CMuForjaCollectionWindow();
        ~CMuForjaCollectionWindow() override;

        bool Create(CManager* pNewUIMng);
        void Release();

        void Show(bool bShow) override;
        void Toggle();
        bool UpdateMouseEvent() override;
        bool UpdateKeyEvent() override;
        bool Update() override;
        bool Render() override;
        float GetLayerDepth() override;
        Rml::ElementDocument* GetPlacedDocument() const override { return m_View.Document(); }

        void OnServerMessage(const std::string& utf8);

    private:
        struct CatItem
        {
            int index = 0;
            Rml::String label;
            Rml::String progress;
            bool active = false;
        };

        struct GridSlot
        {
            int slotIndex = 0;
            int entryId = 0;
            bool visible = false;
            bool registered = false;
            bool selected = false;
            bool hasMatch = false;
            int tier = -1;
            Rml::String slotDomId;
            Rml::String name;
            Rml::String tierBadge;
            Rml::String tierClass;
        };

        struct Model
        {
            Rml::String summary_counts = "0 / 459";
            Rml::String summary_sets = "0/57 normais · 0/38 Ancient";
            Rml::String summary_bonus = "+0/150 Def · +0/300 HP · +0/80 Dano";
            Rml::String cat_title = "Espadas";
            Rml::String page_text = "1 / 1";
            bool can_prev = false;
            bool can_next = false;

            Rml::String sel_name = "Selecione um item";
            Rml::String sel_cat;
            Rml::String sel_tier = "Não registrado";
            Rml::String sel_bonus;
            Rml::String sel_next;
            Rml::String inv_match_text = "Arraste um item do inventário para esta janela, ou use Escolher item.";
            bool can_register = false;
            bool confirm_open = false;
            bool warn_open = false;
            bool pick_mode = false;
        bool inv_open = false;
        bool under_inv = false;
            Rml::String pick_label = "Escolher item";
            Rml::String confirm_text;
            Rml::String confirm_name;
            Rml::String confirm_level;
            Rml::String confirm_opts;
            Rml::String confirm_tier;
            Rml::String warn_text;
            Rml::String tier_row0;
            Rml::String tier_row1;
            Rml::String tier_row2;
            Rml::String tier_row3;
            Rml::String tier_row4;
            bool tier_row0_cur = false;
            bool tier_row1_cur = false;
            bool tier_row2_cur = false;
            bool tier_row3_cur = false;
            bool tier_row4_cur = false;
            bool tier_row0_lock = false;
            bool tier_row1_lock = false;
            bool tier_row2_lock = false;
            bool tier_row3_lock = false;
            bool tier_row4_lock = false;

            Rml::String def_bar_style = "width: 0%;";
            Rml::String hp_bar_style = "width: 0%;";
            Rml::String dmg_bar_style = "width: 0%;";
            Rml::String def_val_text = "+0 / 150";
            Rml::String hp_val_text = "+0 / 300";
            Rml::String dmg_val_text = "+0 / 80";

            Rml::String status_text = "Coleção da Forja · Tecla N ou /colecao · PvP: 50%";
            bool status_warn = false;

            Rml::Vector<CatItem> categories;
            Rml::Vector<GridSlot> slots;
        };

        void BindModel(Rml::DataModelConstructor& c, Model& model);
        void SyncVisibility();
        void ApplyPendingMessages();
        void RebuildView();
        void SelectEntry(int entryId);
        void SendCommand(const std::string& ascii);
        void MarkAllDirty();
        void BeginPick();
        void OfferItem(ITEM* item, int serverSlot, bool fromTradeOrShop);
        void SubmitRegistration();
        void SyncSlotTargets();
        void RenderSlot3D(int slotIndex, const Rml::Vector2f& offset, const Rml::Vector2f& size);
        void RenderConfirm3D(const Rml::Vector2f& offset, const Rml::Vector2f& size);
        bool IsPickMode() const { return IsVisible() && m_PickMode && !m_View.GetModel().confirm_open; }
        bool FindBestInventoryMatch(int entryId, int& outServerSlot, int& outItemLevel, int& outTier, bool& outExc, bool& outAnc) const;

        CManager* m_pNewUIMng = nullptr;
        UI::RmlBridge::ThemedView<Model> m_View{ "mu_forja_collection",
            [this](Rml::DataModelConstructor& c, Model& model) { BindModel(c, model); },
            { { "Data/Interface/RmlUi/mu_forja_collection.rml" } } };
        std::array<std::unique_ptr<UI::Items::ItemCameraTarget>, 12> m_SlotTargets;
        std::unique_ptr<UI::Items::ItemCameraTarget> m_ConfirmTarget;
        std::array<float, 12> m_SlotZoom{};
        float m_ConfirmZoom = 1.0f;

        friend bool IsCollectionPickModeActive();
        friend bool TryOfferInventoryItemToCollection(ITEM* item, int serverSlot, bool fromTradeOrShop);

        bool m_DocShown = false;
        std::mutex m_Mutex;
        std::vector<std::string> m_PendingMessages;

        int m_RegisteredCount = 0;
        int m_TotalCount = collection_data::kEntryCount;
        int m_NormalSets = 0;
        int m_AncientSets = 0;
        int m_CatsCompleted = 0;
        int m_DefBonus = 0;
        int m_HpBonus = 0;
        int m_DmgBonus = 0;

        // 0 = unregistered, 1..5 = tier 0..4
        std::array<uint8_t, collection_data::kEntryCount + 1> m_EntryState{};

        int m_ActiveCategory = 0;
        int m_Page = 0;
        int m_SelectedEntryId = 1;
        bool m_Synced = false;
        bool m_AwaitingSync = false;
        double m_SyncRequestedAt = 0.0;
        bool m_PickMode = false;
        bool m_WarnNeeded = false;
        bool m_LButtonWasDown = false;
        int m_PendingFingerprint = 0;
        int m_ConfirmType = -1;
        int m_ConfirmLevel = 0;
        int m_ConfirmExc = 0;
        int m_ConfirmAnc = 0;
        int m_PendingRegSlot = -1;
        int m_PendingRegTier = -1;
        std::array<int, 12> m_VisibleItemTypes{};
        std::array<int, 12> m_VisibleItemLevels{};
        std::array<int, 12> m_VisibleItemExc{};
        std::array<int, 12> m_VisibleItemAnc{};
        std::array<bool, 12> m_VisibleItemRegistered{};
    };
}
