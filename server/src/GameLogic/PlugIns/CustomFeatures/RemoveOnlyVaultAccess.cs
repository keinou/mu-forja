// <copyright file="RemoveOnlyVaultAccess.cs" company="MUnique">
// Licensed under the MIT License. See LICENSE file in the project root for full license information.
// </copyright>

namespace MUnique.OpenMU.GameLogic.PlugIns.CustomFeatures;

/// <summary>
/// Public access to the remove-only check of expired VIP vaults, for the packet handlers.
/// </summary>
public static class RemoveOnlyVaultAccess
{
    /// <summary>
    /// Message shown when a deposit into a remove-only vault is rejected.
    /// </summary>
    public static string DepositBlockedMessage => MultiVaultService.DepositBlockedMessage;

    /// <summary>
    /// Checks whether the player's currently active vault is in remove-only mode.
    /// </summary>
    /// <param name="player">The player.</param>
    /// <returns><c>true</c> when the active vault is remove-only; otherwise, <c>false</c>.</returns>
    public static Task<bool> IsActiveVaultRemoveOnlyAsync(Player player)
        => MultiVaultService.IsActiveVaultRemoveOnlyAsync(player);
}
