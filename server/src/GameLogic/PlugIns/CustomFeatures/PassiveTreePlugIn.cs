// <copyright file="PassiveTreePlugIn.cs" company="MUnique">
// Licensed under the MIT License. See LICENSE file in the project root for full license information.
// </copyright>

namespace MUnique.OpenMU.GameLogic.PlugIns.CustomFeatures;

using System.Runtime.InteropServices;
using MUnique.OpenMU.PlugIns;

/// <summary>
/// Applies Forge Passive Skill Tree bonuses when a player enters the world or gains a Master Level.
/// </summary>
[PlugIn]
[Display(Name = "Passive Tree PlugIn", Description = "Applies Forge Passive Skill Tree bonuses and syncs state to clients.")]
[Guid("6E2C1A90-4B77-4E2A-9C31-0A7F5D8B1012")]
public class PassiveTreePlugIn : IPlayerStateChangedPlugIn, ICharacterMasterLevelUpPlugIn
{
    /// <inheritdoc />
    public async ValueTask PlayerStateChangedAsync(Player player, State previousState, State currentState)
    {
        if (currentState != PlayerState.EnteredWorld || player.SelectedCharacter is null)
        {
            return;
        }

        try
        {
            await PassiveTreeService.ApplyBonusesAsync(player, sendState: true).ConfigureAwait(false);
        }
        catch (Exception ex)
        {
            player.Logger.LogWarning(ex, "Passive tree bonus application failed.");
        }
    }

    /// <inheritdoc />
    public async ValueTask CharacterMasterLeveledUpAsync(Player player)
    {
        try
        {
            await PassiveTreeService.SendStateAsync(player).ConfigureAwait(false);
        }
        catch (Exception ex)
        {
            player.Logger.LogWarning(ex, "Passive tree master level sync failed.");
        }
    }
}
