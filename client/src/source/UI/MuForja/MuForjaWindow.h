#pragma once

#include "UI/Core/WindowObject.h"
#include "UI/Core/WindowManager.h"
#include "UI/RmlBridge/RmlThemedView.h"

#include <RmlUi/Core/Types.h>

#include <mutex>
#include <string>
#include <thread>
#include <vector>

namespace mu::ui::window
{
    // Checks local client-version.txt against the site manifest in the background on startup.
    void StartMuForjaVersionGuard();

    // Per-frame driver (main thread): periodic manifest check every 2 minutes, immediate check and
    // silent /__cver handshake to OpenMU on every (re)entry into the game world.
    void TickMuForjaVersionGuard();

    class CMuForjaWindow : public CObject
    {
    public:
        enum Tab { TAB_BESTIARY = 0, TAB_PASS = 1, TAB_VIP = 2, TAB_MARKET = 3, TAB_DUNGEON = 4 };

        CMuForjaWindow();
        ~CMuForjaWindow() override;

        bool Create(CManager* pNewUIMng);
        void Release();
        void Show(bool bShow);
        void OpenTab(int tab);
        void ToggleTab(int tab);

        bool UpdateMouseEvent() override;
        bool UpdateKeyEvent() override;
        bool Update() override;
        bool Render() override;
        float GetLayerDepth() override;

    private:
        struct BestiaryRow
        {
            int number = 0;
            Rml::String name;
            Rml::String level;
            Rml::String tier;
            Rml::String progress;
            Rml::String percent;
            Rml::String bonus;
            Rml::String action;
            bool unlocked = false;
            bool equipped = false;
        };
        struct PassMission
        {
            Rml::String label;
            Rml::String progress;
        };
        struct PassReward
        {
            Rml::String level;
            Rml::String freeReward;
            Rml::String freeState;
            Rml::String premiumReward;
            Rml::String premiumState;
        };
        struct MarketRow
        {
            long long id = 0;
            Rml::String idText;
            Rml::String name;
            Rml::String summary;
            Rml::String badges;
            Rml::String seller;
            Rml::String price;
            Rml::String action;
            bool own = false;
            bool excellent = false;
            int itemGroup = 0;
            int itemNumber = 0;
            int itemLevel = 0;
            int durability = 0;
            bool hasSkill = false;
            bool hasLuck = false;
            int optionLevel = 0;
            int excellentCount = 0;
            bool isAncient = false;
            int socketCount = 0;
            std::string rawName;
            std::string optionsSummary;
        };
        struct BagItem
        {
            int slot = -1;
            Rml::String slotLabel;
            Rml::String displayName;
            Rml::String options;
        };
        struct TooltipLine
        {
            Rml::String text;
            Rml::String tone;
        };
        struct DungeonRankRow
        {
            Rml::String rank;
            Rml::String leader;
            Rml::String members;
            Rml::String mode;
            Rml::String time;
        };

        struct Model
        {
            int activeTab = TAB_BESTIARY;
            Rml::String character;
            Rml::String status;
            bool loading = false;

            // Bestiary
            Rml::String bestiarySummary;
            Rml::String equippedPet;
            bool hasEquippedPet = false;
            Rml::String bestHp = "+0";
            Rml::String bestPhys = "+0";
            Rml::String bestWiz = "+0";
            Rml::String bestDef = "+0";
            Rml::String bestZen = "+0.0%";
            int bestiaryFilter = 0; // 0 all, 1 unlocked, 2 in progress
            std::vector<BestiaryRow> bestiary;

            // Battle pass
            Rml::String passTitle;
            Rml::String passLevel;
            Rml::String passXp;
            Rml::String passPercent;
            Rml::String passPremium;
            std::vector<PassMission> missions;
            std::vector<PassReward> rewards;

            // VIP
            bool vipIsActive = false;
            Rml::String vipTierHeading = "CONTA FREE";
            Rml::String vipStatusLine = "Status: Sem VIP (Conta Free)";
            std::vector<Rml::String> vipBadges;
            Rml::String vipPlanExp = "+25% EXP e Master EXP";
            Rml::String vipPlanReset = "-25% Zen no /reset";
            Rml::String vipPlanVaults = "3 Baús (Baú 1/2/3)";
            Rml::String vipPlanChaos = "+10% Chaos & Joias";
            Rml::String vipPlanDungeons = "3 entradas / dia";

            // Market
            int marketMode = 0;     // 0 = Explorar, 1 = Vender Item
            int marketCategory = 0; // 0=all, 1=weapon, 2=armor, 3=wing, 4=jewel, 5=other
            int marketCurrency = 0; // 0=all, 1=zen, 2=bless, 3=soul, 4=chaos, 5=life, 6=creation
            bool marketExcellent = false;
            bool marketLuck = false;
            bool marketSkill = false;
            bool marketAncient = false;
            Rml::String marketPending;
            std::vector<MarketRow> market;

            // Market Sell UI
            std::vector<BagItem> bagItems;
            Rml::String bagCountLabel = "0 itens";
            int sellSlot = -1;
            Rml::String sellItemTitle = "Selecione um item à esquerda";
            Rml::String sellItemMeta = "Clique em um item do inventário para escolher moeda e preço.";
            int sellCurrency = 1; // 0=zen, 1=bless, 2=soul, 3=chaos, 4=life, 5=creation
            long long sellPrice = 0;
            Rml::String sellPriceText = "0 Bless";

            // Market hover tooltip
            bool marketTipVisible = false;
            Rml::String marketTipTitle;
            Rml::String marketTipRarity;
            Rml::String marketTipMeta;
            std::vector<TooltipLine> marketTipLines;
            Rml::String marketTipFooter;

            // Dungeon
            int dungeonTier = 1;
            Rml::String dungeonMode = "solo";   // "solo" | "party" ranking
            Rml::String dungeonDaily = "—";
            Rml::String dungeonTitle;
            Rml::String dungeonBoss;
            Rml::String dungeonWaves;
            Rml::String dungeonRec;
            Rml::String dungeonReward;
            std::vector<DungeonRankRow> dungeonRank;
        };

        struct Job
        {
            enum Kind { Fetch, Equip, MarketBuy, MarketCancel } kind = Fetch;
            int tab = TAB_BESTIARY;
            std::string character;
            int monsterNumber = -1;
            int delayMs = 0;
            bool unequip = false;
            long long listingId = 0;
            int category = 0;
            int currency = 0;
            bool excellent = false;
            bool luck = false;
            bool skill = false;
            bool ancient = false;
            int dungeonTier = 1;
            std::string dungeonMode = "solo";
        };
        struct Result
        {
            Job job;
            bool ok = false;
            long httpStatus = 0;
            std::string body;
            std::string error;
        };

        void BindModel(Rml::DataModelConstructor& c, Model& model);
        void SyncVisibility();
        Job MakeFetchJob(int tab, const std::string& character, int delayMs = 0) const;
        void UpdateSellPriceText();
        void StartJob(const Job& job);
        void ApplyResults();
        void ApplyBestiary(const std::string& body);
        void RebuildBestiaryRows();
        void ApplyPass(const std::string& body);
        void ApplyVip(const std::string& body);
        void ApplyMarket(const std::string& body);
        void ApplyDungeon(const std::string& body);
        std::string CurrentCharacter() const;
        std::string ApiBase() const;

        CManager* m_pNewUIMng = nullptr;
        UI::RmlBridge::ThemedView<Model> m_View{"mu_forja",
            [this](Rml::DataModelConstructor& c, Model& model) { BindModel(c, model); },
            {{"Data/Interface/RmlUi/mu_forja.rml"}}};

        std::mutex m_Mutex;
        std::vector<Result> m_Results;
        std::vector<std::thread> m_Threads;
        int m_Pending = 0;
        std::string m_LoadedCharacter;
        std::string m_BestiaryJson;
        bool m_DocShown = false;
    };
}
