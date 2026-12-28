// <copyright file="ResetInfoChatCommandPlugIn.cs" company="MUnique">
// Licensed under the MIT License. See LICENSE file in the project root for full license information.
// </copyright>

namespace MUnique.OpenMU.GameLogic.Resets;

using System.Runtime.InteropServices;
using MUnique.OpenMU.GameLogic.Attributes;
using MUnique.OpenMU.GameLogic.PlugIns.ChatCommands;
using MUnique.OpenMU.PlugIns;

/// <summary>
/// A chat command plugin which shows reset costs and rewards.
/// </summary>
[Guid("79F2C2C2-2E4C-4F4B-8A74-4227D1209D27")]
[PlugIn]
[Display(Name = nameof(PlugInResources.ResetInfoChatCommandPlugIn_Name), Description = nameof(PlugInResources.ResetInfoChatCommandPlugIn_Description), ResourceType = typeof(PlugInResources))]
[ChatCommandHelp(Command)]
public class ResetInfoChatCommandPlugIn : IChatCommandPlugIn
{
    private const string Command = "/resetinfo";

    /// <inheritdoc />
    public string Key => Command;

    /// <inheritdoc />
    public CharacterStatus MinCharacterStatusRequirement => CharacterStatus.Normal;

    /// <inheritdoc />
    public async ValueTask HandleCommandAsync(Player player, string command)
    {
        var configuration = player.GameContext.FeaturePlugIns.GetPlugIn<ResetFeaturePlugIn>()?.Configuration;
        if (configuration is null)
        {
            await player.ShowLocalizedBlueMessageAsync(nameof(PlayerMessage.ResetSystemInactive)).ConfigureAwait(false);
            return;
        }

        if (player.Attributes is null || player.SelectedCharacter is null)
        {
            await player.ShowLocalizedBlueMessageAsync(nameof(PlayerMessage.NotEnteredTheGame)).ConfigureAwait(false);
            return;
        }

        var currentResets = (int)player.Attributes[Stats.Resets];
        var progression = ResetProgressionCalculator.Calculate(
            currentResets,
            (int)player.Attributes[Stats.PointsPerReset],
            configuration);
        var vipDiscount = await PlugIns.CustomFeatures.FairVipPlugIn.GetResetDiscountAsync(player).ConfigureAwait(false);
        if (vipDiscount > 0 && progression.RequiredZen > 0)
        {
            progression = progression with { RequiredZen = (int)Math.Round(progression.RequiredZen * (1 - vipDiscount)) };
        }

        if (configuration.ResetLimit is > 0 && progression.NextResetCount > configuration.ResetLimit)
        {
            await player.ShowBlueMessageAsync($"Limite de {configuration.ResetLimit} resets atingido. {ResetProgressionMessages.DescribeBracket(currentResets)}.").ConfigureAwait(false);
            return;
        }

        await player.ShowBlueMessageAsync(ResetProgressionMessages.DescribeNextReset(progression, currentResets, vipDiscount, configuration.ResetLimit)).ConfigureAwait(false);
        return;
        if (progression.RequiredItemAmount > 0 && configuration.RequiredResetItem is { Name: { } itemName })
        {
            await player.ShowLocalizedBlueMessageAsync(
                    nameof(PlayerMessage.NextResetInfoCompactWithItem),
                    progression.NextResetCount,
                    progression.RequiredLevel,
                    progression.RequiredZen,
                    itemName,
                    progression.RequiredItemAmount,
                    progression.PointsForReset,
                    progression.TotalPointsAfterReset)
                .ConfigureAwait(false);
            return;
        }

        await player.ShowLocalizedBlueMessageAsync(
                nameof(PlayerMessage.NextResetInfoCompactNoItem),
                progression.NextResetCount,
                progression.RequiredLevel,
                progression.RequiredZen,
                progression.PointsForReset,
                progression.TotalPointsAfterReset)
            .ConfigureAwait(false);
    }
}
