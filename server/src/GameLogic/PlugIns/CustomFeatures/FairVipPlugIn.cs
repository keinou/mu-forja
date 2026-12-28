// <copyright file="FairVipPlugIn.cs" company="MUnique">
// Licensed under the MIT License. See LICENSE file in the project root for full license information.
// </copyright>

namespace MUnique.OpenMU.GameLogic.PlugIns.CustomFeatures;

using System.Runtime.InteropServices;
using MUnique.OpenMU.AttributeSystem;
using MUnique.OpenMU.GameLogic.Attributes;
using MUnique.OpenMU.Persistence;
using MUnique.OpenMU.PlugIns;
using Npgsql;

/// <summary>
/// Applies the single-tier VIP bonuses (+25% EXP/Master EXP, +10% Chaos Machine and jewel success rate, -25% reset Zen, +2 extra vaults, 3 daily dungeons)
/// from <c>custom.account_vip</c> when a player enters the world.
/// </summary>
[PlugIn]
[Display(Name = "Fair VIP PlugIn", Description = "Applies single-tier VIP experience and crafting bonuses without PvP combat stats.")]
[Guid("6E2C1A90-4B77-4E2A-9C31-0A7F5D8B1003")]
public class FairVipPlugIn : IPlayerStateChangedPlugIn
{
    /// <summary>
    /// The VIP experience multiplier (+25%).
    /// </summary>
    internal const float VipExperienceMultiplier = 1.25f;

    /// <summary>
    /// The VIP reset zen discount (-25%).
    /// </summary>
    internal const float VipResetZenDiscount = 0.25f;

    /// <summary>
    /// The VIP Chaos Machine bonus in percentage points (+10%).
    /// </summary>
    internal const float VipChaosMachineBonusPercentage = 10f;

    /// <inheritdoc />
    public async ValueTask PlayerStateChangedAsync(Player player, State previousState, State currentState)
    {
        if (currentState != PlayerState.EnteredWorld || player.SelectedCharacter is null)
        {
            return;
        }

        try
        {
            var status = await LoadAsync(player).ConfigureAwait(false);
            var elements = new List<(IElement Element, AttributeDefinition Attribute)>();
            if (status.Tier >= 1)
            {
                elements.Add((CustomAttributeBonus.Multiply(VipExperienceMultiplier), Stats.ExperienceRate));
                elements.Add((CustomAttributeBonus.Multiply(VipExperienceMultiplier), Stats.MasterExperienceRate));
                elements.Add((CustomAttributeBonus.AddRaw(VipChaosMachineBonusPercentage), Stats.CraftingBonusPercentage));
            }

            CustomAttributeBonus.Replace(player, "vip", elements);
        }
        catch (Exception ex)
        {
            player.Logger.LogWarning(ex, "VIP bonus application failed.");
        }
    }

    /// <summary>
    /// Checks whether the player's account has an active VIP subscription.
    /// </summary>
    /// <param name="player">The player.</param>
    /// <returns><c>true</c> if VIP is active; otherwise, <c>false</c>.</returns>
    internal static async Task<bool> IsVipAsync(Player player)
    {
        var status = await LoadAsync(player).ConfigureAwait(false);
        return status.Tier >= 1;
    }

    /// <summary>
    /// Gets the active VIP status of the player's account.
    /// </summary>
    /// <param name="player">The player.</param>
    /// <returns>The tier (>= 1 when VIP is active) and expiration.</returns>
    internal static async Task<(int Tier, DateTime? ExpiresAt)> LoadAsync(Player player)
    {
        if (player.Account is not { } account)
        {
            return (0, null);
        }

        var connection = await CustomDbHelper.TryOpenAsync(player.Logger).ConfigureAwait(false);
        if (connection is null)
        {
            return (0, null);
        }

        try
        {
            await using (connection)
            {
                await using var command = new NpgsqlCommand(
                    """
                    SELECT tier, expires_at
                    FROM custom.account_vip
                    WHERE account_id = @account
                      AND tier >= 1
                      AND (expires_at IS NULL OR expires_at > now())
                    """,
                    connection);
                command.Parameters.AddWithValue("account", account.GetId());
                await using var reader = await command.ExecuteReaderAsync().ConfigureAwait(false);
                if (!await reader.ReadAsync().ConfigureAwait(false))
                {
                    return (0, null);
                }

                var tier = reader.GetInt16(0);
                DateTime? expires = await reader.IsDBNullAsync(1).ConfigureAwait(false) ? null : reader.GetDateTime(1);
                return (tier >= 1 ? 1 : 0, expires);
            }
        }
        catch (Exception ex)
        {
            CustomDbHelper.LogFailure(player.Logger, ex, "vip-load");
            return (0, null);
        }
    }

    /// <summary>
    /// Gets the reset zen discount for the player's active VIP status.
    /// </summary>
    /// <param name="player">The player.</param>
    /// <returns>0.25 when VIP is active; otherwise 0.</returns>
    internal static async Task<float> GetResetDiscountAsync(Player player)
    {
        return await IsVipAsync(player).ConfigureAwait(false) ? VipResetZenDiscount : 0f;
    }

    /// <summary>
    /// Describes the VIP status for chat.
    /// </summary>
    /// <param name="player">The player.</param>
    /// <returns>The chat line.</returns>
    internal static async Task<string> DescribeAsync(Player player)
    {
        var status = await LoadAsync(player).ConfigureAwait(false);
        if (status.Tier < 1)
        {
            return "Conta Free (1 baú, 1 dungeon por dia). Ative o VIP para +25% EXP e Master EXP, -25% Zen no /reset, +2 baús extras (3 baús), +10% na Chaos Machine e em Joias e 3 dungeons diárias.";
        }

        var expiry = status.ExpiresAt is { } until ? until.ToLocalTime().ToString("dd/MM/yyyy HH:mm") : "sem expiração";
        return $"VIP Ativo: +25% EXP e Master EXP, -25% Zen no /reset, +2 baús extras (3 baús), +10% na Chaos Machine e em Joias e 3 dungeons diárias (vs 1 Free). Expira: {expiry}.";
    }
}
