#pragma once

#include <chrono>
#include <mutex>
#include <string>
#include <thread>
#include <vector>

#include "UI/Core/WindowObject.h"
#include "UI/Core/WindowManager.h"
#include "UI/RmlBridge/RmlThemedView.h"

// Docked Chaos Machine Recipe Book (Livro de Receitas).
// Automatically opens docked to the left of the Chaos Machine (INTERFACE_MIXINVENTORY)
// and closes whenever the Chaos Machine closes.
namespace mu::ui::window
{
    class CChaosRecipeBookWindow : public CObject
    {
    public:
        CChaosRecipeBookWindow();
        ~CChaosRecipeBookWindow() override;

        bool Create(CManager* pNewUIMng);
        void Release();

        void Show(bool bShow) override;
        bool UpdateMouseEvent() override;
        bool UpdateKeyEvent() override;
        bool Update() override;
        bool Render() override;
        float GetLayerDepth() override;
        Rml::ElementDocument* GetPlacedDocument() const override { return m_View.Document(); }

    private:
        struct RecipeRow
        {
            int id = 0;
            Rml::String name;
            Rml::String rate;
            bool craftable = false;
            bool selected = false;
        };

        struct IngredientRow
        {
            Rml::String label;
            Rml::String progress;
            Rml::String state; // "ok", "miss", "opt"
        };

        struct Model
        {
            bool collapsed = false;
            Rml::String category = "Todas";
            bool craftableOnly = false;
            Rml::String countText;

            Rml::Vector<RecipeRow> recipes;

            Rml::String selTitle;
            Rml::String selDesc;
            Rml::String selNpcNote;
            Rml::Vector<IngredientRow> ingredients;
            Rml::String selZen;
            bool selZenOk = true;
            Rml::String selRateBase;
            Rml::String selRateVip;
            bool vipActive = false;
        };

        struct VipResult
        {
            bool ok = false;
            bool isVip = false;
            int chaosBonus = 10;
        };

        void BindModel(Rml::DataModelConstructor& c, Model& model);
        void SyncVisibility();
        void RebuildView(bool force);
        void StartVipFetch();
        void ApplyVipResults();
        std::string CurrentCharacter() const;
        std::string ApiBase() const;

        CManager* m_pNewUIMng = nullptr;
        UI::RmlBridge::ThemedView<Model> m_View{"chaos_recipes",
            [this](Rml::DataModelConstructor& c, Model& model) { BindModel(c, model); },
            {{"Data/Interface/RmlUi/chaos_recipes.rml"}}};

        bool m_DocShown = false;
        int m_SelectedId = 3; // Default: Upgrade +10
        std::chrono::steady_clock::time_point m_LastRefresh{};
        std::string m_LastSignature;

        std::mutex m_Mutex;
        std::vector<VipResult> m_VipResults;
        std::vector<std::thread> m_Threads;
        bool m_VipFetchedForChar = false;
        std::string m_LastVipChar;
        bool m_VipActive = false;
        int m_VipChaosBonus = 10;
    };
}
