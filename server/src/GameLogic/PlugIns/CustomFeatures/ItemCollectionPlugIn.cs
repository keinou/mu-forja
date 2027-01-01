// <copyright file="ItemCollectionPlugIn.cs" company="MUnique">
// Licensed under the MIT License. See LICENSE file in the project root for full license information.
// </copyright>

namespace MUnique.OpenMU.GameLogic.PlugIns.CustomFeatures;

using System.Runtime.InteropServices;
using MUnique.OpenMU.PlugIns;

[PlugIn]
[Display(Name = "Item Collection PlugIn", Description = "Applies Coleção da Forja account-wide item collection bonuses and syncs state to clients.")]
[Guid("7F3D2B10-5C88-4F3B-8D42-1B8E6E9C2025")]
public class ItemCollectionPlugIn : IPlayerStateChangedPlugIn
{
    public async ValueTask PlayerStateChangedAsync(Player player, State previousState, State currentState)
    {
        if (currentState != PlayerState.EnteredWorld || player.Account is null)
        {
            return;
        }

        try
        {
            await ItemCollectionService.ApplyBonusesAsync(player, sendState: true).ConfigureAwait(false);
        }
        catch (Exception ex)
        {
            player.Logger.LogWarning(ex, "Item collection bonus application failed.");
        }
    }
}
