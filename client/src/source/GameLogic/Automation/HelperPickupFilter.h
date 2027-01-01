#pragma once

#include <string>

namespace MUHelper
{
struct _PetAttackConfig;
using ConfigData = _PetAttackConfig;
} // namespace MUHelper

typedef struct tagITEM ITEM;

namespace GameLogic::Automation
{
bool ShouldPickUpHelperItem(const MUHelper::ConfigData& config, ITEM* item);
std::wstring GetEnglishHelperItemName(ITEM* item);
bool NeedsActiveQuestItem(const ITEM* item);
} // namespace GameLogic::Automation
