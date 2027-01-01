#include "stdafx.h"
#include "GameLogic/Automation/HelperPickupFilter.h"

#include "Engine/Object/ZzzInventory.h"
#include "GameLogic/Items/ItemCategories.h"
#include "MUHelper/MuHelperData.h"

#include <cwctype>
#include <string>

namespace
{
wchar_t FoldPickupCharacter(wchar_t c)
{
    // Fold Latin letters independently of the process locale, including accented Portuguese text.
    if (c >= L'A' && c <= L'Z')
        c = static_cast<wchar_t>(c - L'A' + L'a');
    else if ((c >= 0xC0 && c <= 0xD6) || (c >= 0xD8 && c <= 0xDE))
        c = static_cast<wchar_t>(c + 0x20);
    else if (c >= 128)
        c = static_cast<wchar_t>(std::towlower(c));

    switch (c)
    {
    case 0xE0: case 0xE1: case 0xE2: case 0xE3: case 0xE4: case 0xE5: return L'a';
    case 0xE7: return L'c';
    case 0xE8: case 0xE9: case 0xEA: case 0xEB: return L'e';
    case 0xEC: case 0xED: case 0xEE: case 0xEF: return L'i';
    case 0xF1: return L'n';
    case 0xF2: case 0xF3: case 0xF4: case 0xF5: case 0xF6: return L'o';
    case 0xF9: case 0xFA: case 0xFB: case 0xFC: return L'u';
    case 0xFD: case 0xFF: return L'y';
    default: return c;
    }
}

std::wstring NormalizePickupText(const std::wstring& text)
{
    std::wstring result;
    result.reserve(text.size());
    for (wchar_t c : text)
    {
        if (c >= 0x300 && c <= 0x36F)
            continue; // Combining accents in decomposed Unicode.
        result.push_back(FoldPickupCharacter(c));
    }
    const auto first = result.find_first_not_of(L" \t\r\n");
    if (first == std::wstring::npos)
        return {};
    const auto last = result.find_last_not_of(L" \t\r\n");
    return result.substr(first, last - first + 1);
}
} // namespace

namespace GameLogic::Automation
{
bool ShouldPickUpHelperItem(const MUHelper::ConfigData& config, ITEM* item)
{
    if (item == nullptr)
        return false;

    // Preserve legacy and offline behavior for saves containing both mode bits.
    if (config.bPickAllItems)
    {
        return true;
    }
    if (!config.bPickSelectItems)
    {
        return false;
    }

    if ((config.bPickZen && IsMoneyItem(item)) || (config.bPickJewel && GameLogic::Items::IsJewelItem(item)) ||
        (config.bPickAncient && IsAncientItem(item)) || (config.bPickExcellent && IsExcellentItem(item)))
    {
        return true;
    }

    if (config.bPickExtraItems && !config.aExtraItems.empty())
    {
        // Quest items follow the same rules as any other item.
        const std::wstring displayName = NormalizePickupText(GetItemDisplayName(item));
        const std::wstring englishName = NormalizePickupText(GetEnglishHelperItemName(item));
        for (const auto& keyword : config.aExtraItems)
        {
            const std::wstring normalized = NormalizePickupText(keyword);
            if (!normalized.empty() &&
                (displayName.find(normalized) != std::wstring::npos ||
                 englishName.find(normalized) != std::wstring::npos))
            {
                return true;
            }
        }
    }

    return false;
}
} // namespace GameLogic::Automation

