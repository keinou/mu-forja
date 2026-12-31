#include "stdafx.h"
#include "UI/MuForja/ChaosRecipeBookWindow.h"

#include "Core/Globals/_define.h"
#include "Core/Globals/_struct.h"
#include "Core/Utilities/StringUtils.h"
#include "Data/GameConfig/GameConfig.h"
#include "Engine/Object/ZzzCharacter.h"
#include "Engine/Object/ZzzInventory.h"
#include "Scenes/SceneCore.h"
#include "UI/Core/WindowCommon.h"
#include "UI/Core/WindowSystem.h"
#include "UI/Inventory/InventoryCtrl.h"
#include "UI/Inventory/MixInventory.h"
#include "UI/Inventory/MyInventory.h"
#include "UI/RmlBridge/RmlPointer.h"

#include <curl/curl.h>
#include <json.hpp>

#include <RmlUi/Core/DataModelHandle.h>
#include <RmlUi/Core/ElementDocument.h>
#include <RmlUi/Core/Event.h>

#include <algorithm>
#include <cstdint>
#include <cstdio>
#include <sstream>
#include <vector>

using namespace mu::ui::window;
using nlohmann::json;

namespace
{
constexpr int kSitePort = 3001;

constexpr short MakeItemType(int group, int number)
{
    return static_cast<short>(group * MAX_ITEM_INDEX + number);
}

enum class MatchKind
{
    ExactItem,
    AnyOfTypes,
    AnyEquipment,
    AnyWeaponOrArmor,
};

struct ItemIdPair
{
    int group;
    int number;
};

struct IngredientSpec
{
    const char* label;
    MatchKind kind;
    int group;
    int number;
    std::vector<ItemIdPair> altTypes;
    int minLevel;
    int maxLevel;
    bool reqOption;
    bool reqExcellent;
    bool reqAncient;
    bool stackable;
    int required; // 0 = optional
};

struct RecipeSpec
{
    int id;
    const char* category;
    const char* name;
    const char* shortRate;
    const char* desc;
    const char* npcNote; // empty for Chaos Goblin
    uint64_t zenMin;
    const char* zenText; // if non-empty, overrides formatted zenMin
    const char* baseRateText;
    bool vipApplies;
    std::vector<IngredientSpec> ingredients;
};

IngredientSpec Exact(const char* label, int g, int n, int req, bool stackable = false, int minLvl = 0, int maxLvl = 15)
{
    return IngredientSpec{label, MatchKind::ExactItem, g, n, {}, minLvl, maxLvl, false, false, false, stackable, req};
}

IngredientSpec OptionalItem(const char* label, int g, int n)
{
    return IngredientSpec{label, MatchKind::ExactItem, g, n, {}, 0, 15, false, false, false, false, 0};
}

IngredientSpec AnyOf(const char* label, std::vector<ItemIdPair> list, int req, int minLvl = 0, int maxLvl = 15, bool reqOpt = false)
{
    return IngredientSpec{label, MatchKind::AnyOfTypes, 0, 0, std::move(list), minLvl, maxLvl, reqOpt, false, false, false, req};
}

IngredientSpec AnyEquip(const char* label, int req, int minLvl, int maxLvl, bool reqOpt = false, bool reqExc = false, bool reqAnc = false)
{
    return IngredientSpec{label, MatchKind::AnyEquipment, 0, 0, {}, minLvl, maxLvl, reqOpt, reqExc, reqAnc, false, req};
}

IngredientSpec AnyWeaponArmor(const char* label, int req, int minLvl, int maxLvl, bool reqOpt = false)
{
    return IngredientSpec{label, MatchKind::AnyWeaponOrArmor, 0, 0, {}, minLvl, maxLvl, reqOpt, false, false, false, req};
}

const std::vector<RecipeSpec>& GetRecipeCatalog()
{
    static const std::vector<ItemIdPair> kChaosWeapons = {{2, 6}, {4, 6}, {5, 7}};
    static const std::vector<ItemIdPair> kFirstWings = {{12, 0}, {12, 1}, {12, 2}, {12, 41}};
    static const std::vector<ItemIdPair> kSecondWings = {{12, 3}, {12, 4}, {12, 5}, {12, 6}, {12, 42}, {13, 30}, {12, 49}};
    static const std::vector<ItemIdPair> kSeeds = {{12, 60}, {12, 61}, {12, 62}, {12, 63}, {12, 64}, {12, 65}};
    static const std::vector<ItemIdPair> kSpheres = {{12, 70}, {12, 71}, {12, 72}, {12, 73}, {12, 74}};

    static const std::vector<RecipeSpec> kCatalog = {
        // ==================== UPGRADES (+10 ~ +15) ====================
        {
            3, "Upgrades", "Upgrade +10", "60%",
            "Eleva qualquer equipamento de +9 para +10.", "",
            2000000, "", "Base: 60% (+25% c/ Luck)", true,
            {
                AnyEquip("Item +9", 1, 9, 9),
                Exact("Jewel of Chaos", 12, 15, 1),
                Exact("Jewel of Bless", 14, 13, 1),
                Exact("Jewel of Soul", 14, 14, 1),
                OptionalItem("Talisman of Luck (+1% cada)", 14, 53),
                OptionalItem("Talisman of Chaos Assembly", 14, 96),
            }
        },
        {
            4, "Upgrades", "Upgrade +11", "60%",
            "Eleva qualquer equipamento de +10 para +11.", "",
            4000000, "", "Base: 60% (+25% c/ Luck)", true,
            {
                AnyEquip("Item +10", 1, 10, 10),
                Exact("Jewel of Chaos", 12, 15, 1),
                Exact("Jewel of Bless", 14, 13, 2),
                Exact("Jewel of Soul", 14, 14, 2),
                OptionalItem("Talisman of Luck (+1% cada)", 14, 53),
                OptionalItem("Talisman of Chaos Assembly", 14, 96),
            }
        },
        {
            22, "Upgrades", "Upgrade +12", "55%",
            "Eleva qualquer equipamento de +11 para +12.", "",
            6000000, "", "Base: 55% (+25% c/ Luck)", true,
            {
                AnyEquip("Item +11", 1, 11, 11),
                Exact("Jewel of Chaos", 12, 15, 1),
                Exact("Jewel of Bless", 14, 13, 3),
                Exact("Jewel of Soul", 14, 14, 3),
                OptionalItem("Talisman of Luck (+1% cada)", 14, 53),
                OptionalItem("Talisman of Chaos Assembly", 14, 96),
            }
        },
        {
            23, "Upgrades", "Upgrade +13", "55%",
            "Eleva qualquer equipamento de +12 para +13.", "",
            8000000, "", "Base: 55% (+25% c/ Luck)", true,
            {
                AnyEquip("Item +12", 1, 12, 12),
                Exact("Jewel of Chaos", 12, 15, 1),
                Exact("Jewel of Bless", 14, 13, 4),
                Exact("Jewel of Soul", 14, 14, 4),
                OptionalItem("Talisman of Luck (+1% cada)", 14, 53),
                OptionalItem("Talisman of Chaos Assembly", 14, 96),
            }
        },
        {
            49, "Upgrades", "Upgrade +14", "50%",
            "Eleva qualquer equipamento de +13 para +14.", "",
            10000000, "", "Base: 50% (+25% c/ Luck)", true,
            {
                AnyEquip("Item +13", 1, 13, 13),
                Exact("Jewel of Chaos", 12, 15, 1),
                Exact("Jewel of Bless", 14, 13, 5),
                Exact("Jewel of Soul", 14, 14, 5),
                OptionalItem("Talisman of Luck (+1% cada)", 14, 53),
                OptionalItem("Talisman of Chaos Assembly", 14, 96),
            }
        },
        {
            50, "Upgrades", "Upgrade +15", "50%",
            "Eleva qualquer equipamento de +14 para +15.", "",
            12000000, "", "Base: 50% (+25% c/ Luck)", true,
            {
                AnyEquip("Item +14", 1, 14, 14),
                Exact("Jewel of Chaos", 12, 15, 1),
                Exact("Jewel of Bless", 14, 13, 6),
                Exact("Jewel of Soul", 14, 14, 6),
                OptionalItem("Talisman of Luck (+1% cada)", 14, 53),
                OptionalItem("Talisman of Chaos Assembly", 14, 96),
            }
        },

        // ==================== ASAS ====================
        {
            11, "Asas", "Asas Nv. 1", "Var.",
            "Forja Asa Nv. 1 aleatória (Elf, Heaven, Satan ou Mystery).", "",
            10000, "10.000 Zen por %", "Variavel (ate 100%)", true,
            {
                AnyOf("Arma Chaos +4+ c/ Opt", kChaosWeapons, 1, 4, 15, true),
                Exact("Jewel of Chaos", 12, 15, 1),
                OptionalItem("Jewel of Bless (aumenta %)", 14, 13),
                OptionalItem("Jewel of Soul (aumenta %)", 14, 14),
                OptionalItem("Talisman of Luck (+1% cada)", 14, 53),
            }
        },
        {
            7, "Asas", "Asas Nv. 2", "<=90%",
            "Forja Asa Nv. 2 aleatória para classes clássicas e Summoner.", "",
            5000000, "", "Variavel (max. 90%)", true,
            {
                AnyOf("Asa Nv. 1 (qualquer Level)", kFirstWings, 1, 0, 15, false),
                Exact("Loch's Feather", 13, 14, 1, false, 0, 0),
                Exact("Jewel of Chaos", 12, 15, 1),
                AnyEquip("Item Excellent +4+ (opc.)", 0, 4, 15, false, true, false),
                OptionalItem("Talisman of Luck (+1% cada)", 14, 53),
            }
        },
        {
            24, "Asas", "Capa (Lord / Fighter)", "<=90%",
            "Forja Cape of Lord (DL) ou Cape of Fighter (RF).", "",
            5000000, "", "Variavel (max. 90%)", true,
            {
                AnyOf("Asa Nv. 1 (qualquer Level)", kFirstWings, 1, 0, 15, false),
                Exact("Crest of Monarch", 13, 14, 1, false, 1, 1),
                Exact("Jewel of Chaos", 12, 15, 1),
                AnyEquip("Item Excellent +4+ (opc.)", 0, 4, 15, false, true, false),
                OptionalItem("Talisman of Luck (+1% cada)", 14, 53),
            }
        },
        {
            38, "Asas", "Pena de Condor (Asa 3 - 1)", "1~60%",
            "Etapa 1 das Asas Nv. 3: gera Feather of Condor.", "",
            200000, "200.000 Zen por %", "Base: 1% a 60%", true,
            {
                AnyOf("Asa Nv. 2 +9+ c/ Opt", kSecondWings, 1, 9, 15, true),
                AnyEquip("Item Ancient +7+ c/ Opt", 1, 7, 15, true, false, true),
                Exact("Jewel of Chaos", 12, 15, 1),
                Exact("Packed Jewel of Soul (x10)", 12, 31, 1),
                Exact("Jewel of Creation", 14, 22, 1),
                OptionalItem("Talisman of Luck (+1% cada)", 14, 53),
            }
        },
        {
            39, "Asas", "Asas Nv. 3 (Etapa 2)", "1~40%",
            "Etapa 2: forja Asa Nv. 3 ou Capa Nv. 3 aleatória.", "",
            200000, "200.000 Zen por %", "Base: 1% a 40%", true,
            {
                Exact("Feather of Condor", 13, 53, 1),
                Exact("Flame of Condor", 13, 52, 1),
                AnyEquip("Item Excellent +9+ c/ Opt", 1, 9, 15, true, true, false),
                Exact("Jewel of Chaos", 12, 15, 1),
                Exact("Packed Jewel of Bless (x10)", 12, 30, 1),
                Exact("Packed Jewel of Soul (x10)", 12, 31, 1),
                Exact("Jewel of Creation", 14, 22, 1),
                OptionalItem("Talisman of Luck (+1% cada)", 14, 53),
            }
        },

        // ==================== MONTARIAS ====================
        {
            5, "Montarias", "Dinorant", "70%",
            "Combina 10 Unirias em um Horn of Dinorant.", "",
            500000, "", "Base: 70%", true,
            {
                Exact("Horn of Uniria", 13, 2, 10),
                Exact("Jewel of Chaos", 12, 15, 1),
            }
        },
        {
            25, "Montarias", "Fenrir Etapa 1 (Fragment)", "70%",
            "Cria Fragment of Horn para montar o Fenrir.", "",
            0, "0 Zen", "Base: 70%", true,
            {
                Exact("Splinter of Armor", 13, 32, 20, true),
                Exact("Bless of Guardian", 13, 33, 20, true),
                Exact("Jewel of Chaos", 12, 15, 1),
                OptionalItem("Talisman of Luck (+1% cada)", 14, 53),
            }
        },
        {
            26, "Montarias", "Fenrir Etapa 2 (Broken Horn)", "50%",
            "Cria Broken Horn a partir de 5 Fragments e 10 Claws.", "",
            0, "0 Zen", "Base: 50%", true,
            {
                Exact("Fragment of Horn", 13, 35, 5),
                Exact("Claw of Beast", 13, 34, 10, true),
                Exact("Jewel of Chaos", 12, 15, 1),
                OptionalItem("Talisman of Luck (+1% cada)", 14, 53),
            }
        },
        {
            27, "Montarias", "Fenrir Etapa 3 (Fenrir)", "30%",
            "Forja o Horn of Fenrir (Vermelho).", "",
            10000000, "", "Base: 30%", true,
            {
                Exact("Broken Horn", 13, 36, 1),
                Exact("Jewel of Life", 14, 16, 3),
                Exact("Jewel of Chaos", 12, 15, 1),
                OptionalItem("Talisman of Luck (+1% cada)", 14, 53),
            }
        },
        {
            28, "Montarias", "Upgrade Fenrir (Preto/Azul)", "<=79%",
            "Evolui Fenrir: Arma +4+ = Preto (Dano) | Armadura +4+ = Azul (Def).", "",
            10000000, "", "Variavel (max. 79%)", true,
            {
                Exact("Horn of Fenrir", 13, 37, 1),
                Exact("Jewel of Life", 14, 16, 5),
                Exact("Jewel of Chaos", 12, 15, 1),
                AnyWeaponArmor("Arma ou Armadura +4+ c/ Opt", 1, 4, 15, true),
            }
        },

        // ==================== EVENTOS ====================
        {
            8, "Eventos", "Convite Blood Castle", "80%",
            "Cria Invisibility Cloak (+1 a +8) usando Scroll e Bone do mesmo Level.", "",
            50000, "50k a 1.05M Zen", "Base: 80%", true,
            {
                Exact("Scroll of Archangel", 13, 16, 1),
                Exact("Blood Bone", 13, 17, 1),
                Exact("Jewel of Chaos", 12, 15, 1),
            }
        },
        {
            2, "Eventos", "Convite Devil Square", "60~80%",
            "Cria Devil's Invitation (+1 a +7) usando Eye e Key do mesmo Level.", "",
            100000, "100k a 2M Zen", "Base: 60% a 80%", true,
            {
                Exact("Devil's Eye", 14, 17, 1),
                Exact("Devil's Key", 14, 18, 1),
                Exact("Jewel of Chaos", 12, 15, 1),
            }
        },
        {
            37, "Eventos", "Convite Illusion Temple", "70~80%",
            "Cria Scroll of Blood (+1 a +6) usando Old Scroll e Covenant iguais.", "",
            3000000, "3M a 13M Zen", "Base: 70% a 80%", true,
            {
                Exact("Old Scroll", 13, 49, 1),
                Exact("Illusion Sorcerer Covenant", 13, 50, 1),
                Exact("Jewel of Chaos", 12, 15, 1),
            }
        },
        {
            46, "Eventos", "Secromicon Completo", "100%",
            "Une os 6 fragmentos para entrar na Fortaleza Imperial (Domingo).", "",
            1000000, "", "Base: 100%", false,
            {
                Exact("1st Secromicon Fragment", 14, 103, 1),
                Exact("2nd Secromicon Fragment", 14, 104, 1),
                Exact("3rd Secromicon Fragment", 14, 105, 1),
                Exact("4th Secromicon Fragment", 14, 106, 1),
                Exact("5th Secromicon Fragment", 14, 107, 1),
                Exact("6th Secromicon Fragment", 14, 108, 1),
            }
        },

        // ==================== SOCKET / 380 ====================
        {
            36, "Socket/380", "Opção 380 (Guardian)", "50~70%",
            "Adiciona opções PvP roxas em equipamentos Nv. 380 (+4 ou maior).", "",
            10000000, "", "+4~6: 50% | +7~9: 60% | +10+: 70%", true,
            {
                AnyEquip("Item Nv. 380 (+4+ c/ Opt)", 1, 4, 15, true),
                Exact("Jewel of Harmony", 14, 42, 1),
                Exact("Jewel of Guardian", 14, 31, 1),
            }
        },
        {
            42, "Socket/380", "Criar Seed (Socket)", "80~90%",
            "Extrai uma Seed elemental (Fire, Water, Ice, Wind, Light, Earth).",
            "NPC: Seed Master (Elbeland)",
            1000000, "", "Base: 80% a 90%", true,
            {
                AnyEquip("Item Excellent +4+", 1, 4, 15, false, true, false),
                AnyEquip("Item Ancient +4+", 1, 4, 15, false, false, true),
                Exact("Jewel of Chaos", 12, 15, 1),
                Exact("Jewel of Creation", 14, 22, 1),
                Exact("Jewel of Harmony", 14, 42, 1),
            }
        },
        {
            43, "Socket/380", "Criar Seed Sphere", "80~90%",
            "Combina uma Seed com uma Sphere vazia para encaixar em item Socket.",
            "NPC: Seed Master (Elbeland)",
            1000000, "", "Base: 80% a 90%", true,
            {
                AnyOf("Seed Elemental", kSeeds, 1),
                AnyOf("Sphere (Mono..Penta)", kSpheres, 1),
                Exact("Jewel of Chaos", 12, 15, 1),
                Exact("Jewel of Creation", 14, 22, 1),
            }
        },

        // ==================== OUTROS ====================
        {
            1, "Outros", "Arma Chaos", "Var.",
            "Forja Chaos Dragon Axe, Chaos Nature Bow ou Chaos Lightning Staff.", "",
            10000, "10.000 Zen por %", "Variavel (ate 100%)", true,
            {
                AnyEquip("Item +4+ c/ Option", 1, 4, 15, true),
                Exact("Jewel of Chaos", 12, 15, 1),
                OptionalItem("Jewel of Bless (aumenta %)", 14, 13),
                OptionalItem("Jewel of Soul (aumenta %)", 14, 14),
            }
        },
        {
            6, "Outros", "Fruta (Atributos)", "90%",
            "Cria Fruit aleatória para ganhar pontos permanentes de atributo.", "",
            3000000, "", "Base: 90%", true,
            {
                Exact("Jewel of Chaos", 12, 15, 1),
                Exact("Jewel of Creation", 14, 22, 1),
                OptionalItem("Talisman of Luck (+1% cada)", 14, 53),
            }
        },
        {
            15, "Outros", "Poção de Bless", "100%",
            "Converte Jewel of Bless em Potion of Bless (Castle Siege).", "",
            100000, "", "Base: 100%", false,
            {
                Exact("Jewel of Bless", 14, 13, 1),
            }
        },
        {
            16, "Outros", "Poção de Soul", "100%",
            "Converte Jewel of Soul em Potion of Soul (Castle Siege).", "",
            50000, "", "Base: 100%", false,
            {
                Exact("Jewel of Soul", 14, 14, 1),
            }
        },
        {
            17, "Outros", "Life Stone", "100%",
            "Cria Life Stone para ponto de respawn em Castle Siege.", "",
            5000000, "", "Base: 100%", false,
            {
                Exact("Jewel of Bless", 14, 13, 5),
                Exact("Jewel of Soul", 14, 14, 5),
                Exact("Jewel of Chaos", 12, 15, 1),
                Exact("Jewel of Guardian", 14, 31, 1),
            }
        },
        {
            30, "Outros", "Poção SD Pequena", "50%",
            "Cria Small Shield Potion (recupera SD).", "",
            100000, "", "Base: 50%", true,
            {
                Exact("Large Healing Potion", 14, 3, 3, true),
                OptionalItem("Talisman of Luck (+1% cada)", 14, 53),
            }
        },
        {
            31, "Outros", "Poção SD Média", "30%",
            "Cria Medium Shield Potion (recupera SD).", "",
            500000, "", "Base: 30%", true,
            {
                Exact("Small Complex Potion", 14, 38, 3, true),
                OptionalItem("Talisman of Luck (+1% cada)", 14, 53),
            }
        },
        {
            32, "Outros", "Poção SD Grande", "30%",
            "Cria Large Shield Potion (recupera SD).", "",
            1000000, "", "Base: 30%", true,
            {
                Exact("Medium Complex Potion", 14, 39, 3, true),
                OptionalItem("Talisman of Luck (+1% cada)", 14, 53),
            }
        },
        {
            47, "Outros", "Caixa Dourada", "100%",
            "Destranca Sealed Golden Box usando Gold Key.", "",
            0, "0 Zen", "Base: 100%", false,
            {
                Exact("Sealed Golden Box", 14, 121, 1),
                Exact("Gold Key", 14, 113, 1),
            }
        },
        {
            48, "Outros", "Caixa Prateada", "100%",
            "Destranca Sealed Silver Box usando Silver Key.", "",
            0, "0 Zen", "Base: 100%", false,
            {
                Exact("Sealed Silver Box", 14, 122, 1),
                Exact("Silver Key", 14, 112, 1),
            }
        },
    };
    return kCatalog;
}

std::string FormatZen(uint64_t val)
{
    std::string s = std::to_string(val);
    std::string out;
    int count = 0;
    for (int i = static_cast<int>(s.size()) - 1; i >= 0; --i)
    {
        if (count > 0 && (count % 3) == 0)
            out.push_back('.');
        out.push_back(s[i]);
        ++count;
    }
    std::reverse(out.begin(), out.end());
    return out + " Zen";
}

bool IsEquippableType(short type)
{
    if (type < 0)
        return false;
    const int group = type / MAX_ITEM_INDEX;
    if (group >= 0 && group <= 11)
        return true;
    // Wings / capes in group 12 (0..6, 36..43, 49..50) and group 13 (30)
    if (group == 12)
    {
        const int num = type % MAX_ITEM_INDEX;
        return (num >= 0 && num <= 6) || (num >= 36 && num <= 43) || num == 49 || num == 50;
    }
    if (group == 13 && (type % MAX_ITEM_INDEX) == 30)
        return true;
    return false;
}

bool ItemMatches(const ITEM* pItem, const IngredientSpec& spec)
{
    if (pItem == nullptr || pItem->Type < 0)
        return false;

    if (pItem->Level < spec.minLevel || pItem->Level > spec.maxLevel)
        return false;
    if (spec.reqOption && pItem->OptionLevel == 0)
        return false;
    if (spec.reqExcellent && pItem->ExcellentFlags == 0)
        return false;
    if (spec.reqAncient && pItem->AncientDiscriminator == 0)
        return false;

    switch (spec.kind)
    {
    case MatchKind::ExactItem:
        return pItem->Type == MakeItemType(spec.group, spec.number);
    case MatchKind::AnyOfTypes:
        for (const auto& pair : spec.altTypes)
        {
            if (pItem->Type == MakeItemType(pair.group, pair.number))
                return true;
        }
        return false;
    case MatchKind::AnyEquipment:
        return IsEquippableType(pItem->Type);
    case MatchKind::AnyWeaponOrArmor:
    {
        const int group = pItem->Type / MAX_ITEM_INDEX;
        return group >= 0 && group <= 11;
    }
    }
    return false;
}

int CountMatchingInCtrl(CInventoryCtrl* ctrl, const IngredientSpec& spec)
{
    if (ctrl == nullptr)
        return 0;
    int total = 0;
    const size_t n = ctrl->GetNumberOfItems();
    for (size_t i = 0; i < n; ++i)
    {
        ITEM* pItem = ctrl->GetItem(static_cast<int>(i));
        if (!ItemMatches(pItem, spec))
            continue;
        if (spec.stackable)
            total += std::max(1, static_cast<int>(pItem->Durability));
        else
            total += 1;
    }
    return total;
}

int CountOwned(const IngredientSpec& spec)
{
    int total = 0;
    if (g_pMyInventory != nullptr)
        total += CountMatchingInCtrl(g_pMyInventory->GetInventoryCtrl(), spec);
    if (g_pMixInventory != nullptr)
        total += CountMatchingInCtrl(g_pMixInventory->GetInventoryCtrl(), spec);
    return total;
}

uint64_t CurrentPlayerZen()
{
    if (CharacterMachine == nullptr)
        return 0;
    return static_cast<uint64_t>(CharacterMachine->Gold);
}

bool IsRecipeCraftable(const RecipeSpec& r, uint64_t playerZen)
{
    if (playerZen < r.zenMin)
        return false;
    for (const auto& ing : r.ingredients)
    {
        if (ing.required <= 0)
            continue;
        if (CountOwned(ing) < ing.required)
            return false;
    }
    return true;
}

size_t CrWriteToString(char* ptr, size_t size, size_t nmemb, void* userdata)
{
    static_cast<std::string*>(userdata)->append(ptr, size * nmemb);
    return size * nmemb;
}

std::string CrUrlEncode(const std::string& s)
{
    std::string out;
    char hex[4];
    for (unsigned char c : s)
    {
        if ((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9')
            || c == '-' || c == '_' || c == '.' || c == '~')
        {
            out.push_back(static_cast<char>(c));
        }
        else
        {
            std::snprintf(hex, sizeof(hex), "%%%02X", c);
            out.append(hex);
        }
    }
    return out;
}

bool CrHttpGet(const std::string& url, std::string& body, long& httpStatus)
{
    CURL* curl = curl_easy_init();
    if (!curl)
        return false;
    body.clear();
    httpStatus = 0;
    curl_easy_setopt(curl, CURLOPT_URL, url.c_str());
    curl_easy_setopt(curl, CURLOPT_WRITEFUNCTION, CrWriteToString);
    curl_easy_setopt(curl, CURLOPT_WRITEDATA, &body);
    curl_easy_setopt(curl, CURLOPT_CONNECTTIMEOUT_MS, 2500L);
    curl_easy_setopt(curl, CURLOPT_TIMEOUT_MS, 4000L);
    curl_easy_setopt(curl, CURLOPT_NOSIGNAL, 1L);
    CURLcode rc = curl_easy_perform(curl);
    curl_easy_getinfo(curl, CURLINFO_RESPONSE_CODE, &httpStatus);
    curl_easy_cleanup(curl);
    return rc == CURLE_OK && httpStatus >= 200 && httpStatus < 300;
}
} // namespace

CChaosRecipeBookWindow::CChaosRecipeBookWindow() = default;

CChaosRecipeBookWindow::~CChaosRecipeBookWindow()
{
    Release();
}

bool CChaosRecipeBookWindow::Create(CManager* pNewUIMng)
{
    if (pNewUIMng == nullptr)
        return false;
    m_pNewUIMng = pNewUIMng;
    m_pNewUIMng->AddUIObj(INTERFACE_CHAOS_RECIPES, this);
    Show(false);
    return true;
}

void CChaosRecipeBookWindow::Release()
{
    for (auto& t : m_Threads)
    {
        if (t.joinable())
            t.join();
    }
    m_Threads.clear();
    m_View.Release();
    m_DocShown = false;
    if (m_pNewUIMng)
    {
        m_pNewUIMng->RemoveUIObj(this);
        m_pNewUIMng = nullptr;
    }
}

void CChaosRecipeBookWindow::Show(bool bShow)
{
    const bool wasVisible = IsVisible();
    CObject::Show(bShow);
    SyncVisibility();
    if (bShow && !wasVisible)
    {
        StartVipFetch();
        RebuildView(true);
    }
}

void CChaosRecipeBookWindow::SyncVisibility()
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

std::string CChaosRecipeBookWindow::CurrentCharacter() const
{
    if (Hero == nullptr)
        return {};
    return StringUtils::WideToNarrow(Hero->ID);
}

std::string CChaosRecipeBookWindow::ApiBase() const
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

void CChaosRecipeBookWindow::StartVipFetch()
{
    const std::string ch = CurrentCharacter();
    if (ch.empty())
        return;
    if (m_VipFetchedForChar && ch == m_LastVipChar)
        return;
    m_LastVipChar = ch;
    m_VipFetchedForChar = true;

    const std::string url = ApiBase() + "/api/vip?character=" + CrUrlEncode(ch);
    m_Threads.emplace_back([this, url]()
    {
        VipResult res;
        std::string body;
        long status = 0;
        if (CrHttpGet(url, body, status))
        {
            try
            {
                const json j = json::parse(body);
                res.ok = true;
                res.isVip = (j.contains("active") && j["active"].is_boolean() && j["active"].get<bool>())
                         || (j.contains("isVip") && j["isVip"].is_boolean() && j["isVip"].get<bool>());
                if (j.contains("chaosBonusPercent") && j["chaosBonusPercent"].is_number())
                    res.chaosBonus = j["chaosBonusPercent"].get<int>();
                else
                    res.chaosBonus = 10;
            }
            catch (...)
            {
            }
        }
        std::lock_guard<std::mutex> lock(m_Mutex);
        m_VipResults.push_back(res);
    });
}

void CChaosRecipeBookWindow::ApplyVipResults()
{
    std::vector<VipResult> results;
    {
        std::lock_guard<std::mutex> lock(m_Mutex);
        results.swap(m_VipResults);
    }
    if (results.empty())
        return;
    for (const auto& r : results)
    {
        if (r.ok)
        {
            m_VipActive = r.isVip;
            m_VipChaosBonus = r.chaosBonus > 0 ? r.chaosBonus : 10;
        }
    }
    RebuildView(true);
}

void CChaosRecipeBookWindow::BindModel(Rml::DataModelConstructor& c, Model& model)
{
    c.Bind("collapsed", &model.collapsed);
    c.Bind("category", &model.category);
    c.Bind("craftable_only", &model.craftableOnly);
    c.Bind("count_text", &model.countText);

    auto rRow = c.RegisterStruct<RecipeRow>();
    rRow.RegisterMember("id", &RecipeRow::id);
    rRow.RegisterMember("name", &RecipeRow::name);
    rRow.RegisterMember("rate", &RecipeRow::rate);
    rRow.RegisterMember("craftable", &RecipeRow::craftable);
    rRow.RegisterMember("selected", &RecipeRow::selected);
    c.RegisterArray<Rml::Vector<RecipeRow>>();
    c.Bind("recipes", &model.recipes);

    auto iRow = c.RegisterStruct<IngredientRow>();
    iRow.RegisterMember("label", &IngredientRow::label);
    iRow.RegisterMember("progress", &IngredientRow::progress);
    iRow.RegisterMember("state", &IngredientRow::state);
    c.RegisterArray<Rml::Vector<IngredientRow>>();
    c.Bind("ingredients", &model.ingredients);

    c.Bind("sel_title", &model.selTitle);
    c.Bind("sel_desc", &model.selDesc);
    c.Bind("sel_npc_note", &model.selNpcNote);
    c.Bind("sel_zen", &model.selZen);
    c.Bind("sel_zen_ok", &model.selZenOk);
    c.Bind("sel_rate_base", &model.selRateBase);
    c.Bind("sel_rate_vip", &model.selRateVip);
    c.Bind("vip_active", &model.vipActive);

    c.BindEventCallback("toggle_collapse",
        [this](Rml::DataModelHandle, Rml::Event&, const Rml::VariantList&)
        {
            Model& m = m_View.GetModel();
            m.collapsed = !m.collapsed;
            m_View.MarkDirty("collapsed");
        });

    c.BindEventCallback("set_category",
        [this](Rml::DataModelHandle, Rml::Event&, const Rml::VariantList& args)
        {
            if (args.empty())
                return;
            Model& m = m_View.GetModel();
            m.category = args[0].Get<Rml::String>();
            m_View.MarkDirty("category");
            RebuildView(true);
        });

    c.BindEventCallback("toggle_craftable",
        [this](Rml::DataModelHandle, Rml::Event&, const Rml::VariantList&)
        {
            Model& m = m_View.GetModel();
            m.craftableOnly = !m.craftableOnly;
            m_View.MarkDirty("craftable_only");
            RebuildView(true);
        });

    c.BindEventCallback("select_recipe",
        [this](Rml::DataModelHandle, Rml::Event&, const Rml::VariantList& args)
        {
            if (args.empty())
                return;
            m_SelectedId = args[0].Get<int>();
            RebuildView(true);
        });
}

void CChaosRecipeBookWindow::RebuildView(bool force)
{
    const auto& catalog = GetRecipeCatalog();
    const uint64_t playerZen = CurrentPlayerZen();
    Model& m = m_View.GetModel();

    Rml::Vector<RecipeRow> rows;
    rows.reserve(catalog.size());
    int craftableCount = 0;
    bool selectedVisible = false;

    std::ostringstream sig;
    sig << m.category << '|' << (m.craftableOnly ? 1 : 0) << '|' << m_SelectedId << '|' << playerZen << '|' << (m_VipActive ? 1 : 0) << '|';

    for (const auto& r : catalog)
    {
        const bool catOk = (m.category == "Todas" || m.category == r.category);
        if (!catOk)
            continue;
        const bool canCraft = IsRecipeCraftable(r, playerZen);
        if (canCraft)
            ++craftableCount;
        if (m.craftableOnly && !canCraft)
            continue;

        RecipeRow row;
        row.id = r.id;
        row.name = r.name;
        row.rate = r.shortRate;
        row.craftable = canCraft;
        row.selected = (r.id == m_SelectedId);
        if (row.selected)
            selectedVisible = true;
        sig << r.id << ':' << (canCraft ? 1 : 0) << ',';
        rows.push_back(std::move(row));
    }

    if (!selectedVisible && !rows.empty())
    {
        m_SelectedId = rows[0].id;
        rows[0].selected = true;
    }

    const RecipeSpec* sel = nullptr;
    for (const auto& r : catalog)
    {
        if (r.id == m_SelectedId)
        {
            sel = &r;
            break;
        }
    }
    if (!sel && !catalog.empty())
        sel = &catalog[0];

    Rml::Vector<IngredientRow> ingRows;
    if (sel)
    {
        for (const auto& ing : sel->ingredients)
        {
            const int have = CountOwned(ing);
            IngredientRow ir;
            ir.label = ing.label;
            if (ing.required <= 0)
            {
                ir.progress = have > 0 ? ("+" + std::to_string(have) + " disp.") : "Opcional";
                ir.state = "opt";
            }
            else
            {
                ir.progress = std::to_string(have) + "/" + std::to_string(ing.required);
                ir.state = (have >= ing.required) ? "ok" : "miss";
            }
            sig << have << '/' << ing.required << ';';
            ingRows.push_back(std::move(ir));
        }
    }

    const std::string newSig = sig.str();
    if (!force && newSig == m_LastSignature)
        return;
    m_LastSignature = newSig;

    m.recipes = std::move(rows);
    m.countText = std::to_string(m.recipes.size()) + " (" + std::to_string(craftableCount)
        + (craftableCount == 1 ? " pronta)" : " prontas)");
    m.vipActive = m_VipActive;

    if (sel)
    {
        m.selTitle = sel->name;
        m.selDesc = sel->desc;
        m.selNpcNote = sel->npcNote;
        m.ingredients = std::move(ingRows);
        m.selZenOk = (playerZen >= sel->zenMin);
        m.selZen = (sel->zenText && sel->zenText[0] != '\0') ? sel->zenText : FormatZen(sel->zenMin);
        m.selRateBase = sel->baseRateText;
        if (sel->vipApplies)
        {
            m.selRateVip = m_VipActive
                ? ("VIP ATIVO: +" + std::to_string(m_VipChaosBonus) + "%")
                : ("VIP: +" + std::to_string(m_VipChaosBonus) + "%");
        }
        else
        {
            m.selRateVip = "Taxa fixa (100%)";
        }
    }
    else
    {
        m.selTitle = "Nenhuma receita";
        m.selDesc = "Desative 'Só prontas' para ver todas as combinações.";
        m.selNpcNote.clear();
        m.ingredients.clear();
        m.selZen = "-";
        m.selZenOk = true;
        m.selRateBase = "-";
        m.selRateVip.clear();
    }

    m_View.MarkDirty("recipes");
    m_View.MarkDirty("count_text");
    m_View.MarkDirty("sel_title");
    m_View.MarkDirty("sel_desc");
    m_View.MarkDirty("sel_npc_note");
    m_View.MarkDirty("ingredients");
    m_View.MarkDirty("sel_zen");
    m_View.MarkDirty("sel_zen_ok");
    m_View.MarkDirty("sel_rate_base");
    m_View.MarkDirty("sel_rate_vip");
    m_View.MarkDirty("vip_active");
}

bool CChaosRecipeBookWindow::UpdateMouseEvent()
{
    if (!IsVisible())
        return true;
    return !UI::RmlBridge::IsPointerOver(m_View.Document());
}

bool CChaosRecipeBookWindow::UpdateKeyEvent()
{
    return true;
}

bool CChaosRecipeBookWindow::Update()
{
    m_View.Ensure();
    if (m_View.Document() && !m_DocShown && IsVisible())
        SyncVisibility();

    // Stay strictly synchronized with Chaos Machine visibility.
    const bool mixOpen = (SceneFlag == MAIN_SCENE)
        && (g_pNewUISystem != nullptr)
        && g_pNewUISystem->IsVisible(INTERFACE_MIXINVENTORY);

    if (IsVisible() && !mixOpen)
    {
        Show(false);
        return true;
    }

    if (!IsVisible())
        return true;

    SyncSlotPlacement();
    ApplyVipResults();

    const auto now = std::chrono::steady_clock::now();
    if (now - m_LastRefresh >= std::chrono::milliseconds(250))
    {
        m_LastRefresh = now;
        RebuildView(false);
    }
    return true;
}

bool CChaosRecipeBookWindow::Render()
{
    return true;
}

float CChaosRecipeBookWindow::GetLayerDepth()
{
    return 4.2f;
}
