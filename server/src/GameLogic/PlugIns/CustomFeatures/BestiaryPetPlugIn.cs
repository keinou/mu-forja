// <copyright file="BestiaryPetPlugIn.cs" company="MUnique">
// Licensed under the MIT License. See LICENSE file in the project root for full license information.
// </copyright>

namespace MUnique.OpenMU.GameLogic.PlugIns.CustomFeatures;

using System.Runtime.InteropServices;
using MUnique.OpenMU.GameLogic.NPC;
using MUnique.OpenMU.PlugIns;

/// <summary>
/// Counts monster kills per character, unlocks miniature pets and applies their permanent bonuses.
/// </summary>
[PlugIn]
[Display(Name = "Bestiary Pet PlugIn", Description = "Tracks per-character bestiary kills and applies permanent miniature pet bonuses.")]
[Guid("6E2C1A90-4B77-4E2A-9C31-0A7F5D8B1001")]
public class BestiaryPetPlugIn : IAttackableGotKilledPlugIn, IPlayerStateChangedPlugIn
{
    /// <inheritdoc />
    public async ValueTask AttackableGotKilledAsync(IAttackable killed, IAttacker? killer)
    {
        try
        {
            if (killed is not Monster monster || killer.GetResponsiblePlayer() is not { } player)
            {
                return;
            }

            if (monster.Definition.ObjectKind != NpcObjectKind.Monster)
            {
                return;
            }

            var message = await BestiaryService.RecordKillAsync(player, monster.Definition.Number).ConfigureAwait(false);
            if (message is not null)
            {
                await player.ShowBlueMessageAsync(message).ConfigureAwait(false);
                await BestiaryService.ApplyUnlockedBonusesAsync(player).ConfigureAwait(false);
            }
        }
        catch (Exception ex)
        {
            killer.GetResponsiblePlayer()?.Logger.LogWarning(ex, "Bestiary kill hook failed.");
        }
    }

    /// <inheritdoc />
    public async ValueTask PlayerStateChangedAsync(Player player, State previousState, State currentState)
    {
        if (currentState != PlayerState.EnteredWorld || player.SelectedCharacter is null)
        {
            return;
        }

        try
        {
            await BestiaryService.ApplyUnlockedBonusesAsync(player).ConfigureAwait(false);
        }
        catch (Exception ex)
        {
            player.Logger.LogWarning(ex, "Bestiary bonus application failed.");
        }
    }
}
