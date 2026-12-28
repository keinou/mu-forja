// <copyright file="MultiVaultService.cs" company="MUnique">
// Licensed under the MIT License. See LICENSE file in the project root for full license information.
// </copyright>

namespace MUnique.OpenMU.GameLogic.PlugIns.CustomFeatures;

using System.Collections.Concurrent;
using System.Globalization;
using System.Text.Json;
using System.Text.Json.Serialization;
using System.Threading;
using MUnique.OpenMU.DataModel.Entities;
using MUnique.OpenMU.GameLogic.Views.Vault;
using MUnique.OpenMU.Persistence;
using Npgsql;

/// <summary>
/// Manages up to 5 account vaults (1 base + 2 VIP + up to 2 purchased) backed by
/// <c>custom.account_active_vault</c> and <c>custom.account_extra_vault</c>.
/// </summary>
internal static class MultiVaultService
{
    private const int MinVaultIndex = 1;
    private const int MaxVaultIndex = 5;

    private static readonly ConcurrentDictionary<Guid, SemaphoreSlim> AccountLocks = new();

    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        DefaultIgnoreCondition = JsonIgnoreCondition.Never,
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
    };

    /// <summary>
    /// Handles <c>/ware [1..5]</c>.
    /// </summary>
    /// <param name="player">The player.</param>
    /// <param name="arguments">The arguments after <c>/ware</c>.</param>
    /// <returns>The message to display to the player.</returns>
    internal static async Task<string> HandleSwitchVaultAsync(Player player, string arguments)
    {
        if (player.Account is not { } account || account.Vault is null)
        {
            return "Não foi possível acessar o baú agora.";
        }

        var accountId = account.GetId();
        var accountLock = AccountLocks.GetOrAdd(accountId, static _ => new SemaphoreSlim(1, 1));
        await accountLock.WaitAsync().ConfigureAwait(false);
        try
        {
            var connection = await CustomDbHelper.TryOpenAsync(player.Logger).ConfigureAwait(false);
            if (connection is null)
            {
                return "O sistema de múltiplos baús está indisponível agora.";
            }

            await using (connection)
            {
                var (oldIndex, purchasedVaults) = await ReadVaultMetaAsync(connection, accountId).ConfigureAwait(false);
                var isVip = await FairVipPlugIn.IsVipAsync(player).ConfigureAwait(false);
                var maxVaults = Math.Min(MaxVaultIndex, 1 + (isVip ? 2 : 0) + purchasedVaults);

                var trimmed = arguments.Trim();
                if (string.IsNullOrEmpty(trimmed))
                {
                    if (oldIndex > maxVaults)
                    {
                        return RemoveOnlyNotice(oldIndex);
                    }

                    return $"Baú ativo: Baú {oldIndex}/{maxVaults} (máx. {MaxVaultIndex}).";
                }

                if (!int.TryParse(trimmed, NumberStyles.Integer, CultureInfo.InvariantCulture, out var targetIndex)
                    || targetIndex < MinVaultIndex
                    || targetIndex > MaxVaultIndex)
                {
                    return "Baú inválido. Escolha entre Baú 1 e Baú 5.";
                }

                var targetIsRemoveOnly = targetIndex > maxVaults;
                if (targetIsRemoveOnly)
                {
                    var hasContent = targetIndex == oldIndex
                        ? LiveVaultHasContent(account)
                        : await StoredVaultHasContentAsync(connection, accountId, targetIndex).ConfigureAwait(false);
                    if (!hasContent)
                    {
                        return EmptyExpiredMessage(targetIndex);
                    }
                }

                if (player.IsVaultLocked)
                {
                    return "Desbloqueie o baú com seu PIN antes de trocar de baú.";
                }

                if (oldIndex == targetIndex)
                {
                    return targetIsRemoveOnly
                        ? RemoveOnlyNotice(targetIndex)
                        : $"Você já está no Baú {targetIndex}/{maxVaults}.";
                }

                var (targetMoney, targetEntries) = await ReadStoredVaultAsync(connection, accountId, targetIndex).ConfigureAwait(false);

                var restoredItems = new List<(byte Slot, Item Item)>(targetEntries.Count);
                foreach (var entry in targetEntries)
                {
                    var restored = MarketplaceItemCodec.Restore(player, entry.Snapshot);
                    if (restored is null)
                    {
                        player.Logger.LogWarning("MultiVault: failed to restore item definition {DefId} for account {AccountId} vault {VaultIndex}.", entry.Snapshot.DefinitionId, accountId, targetIndex);
                        return "Erro ao carregar um item do baú de destino. Troca cancelada com segurança.";
                    }

                    restored.ItemSlot = entry.Slot;
                    restoredItems.Add((entry.Slot, restored));
                }

                var currentEntries = new List<VaultItemEntry>(account.Vault.Items.Count);
                foreach (var item in account.Vault.Items)
                {
                    currentEntries.Add(new VaultItemEntry
                    {
                        Slot = item.ItemSlot,
                        Snapshot = MarketplaceItemCodec.Capture(item),
                    });
                }

                var currentJson = JsonSerializer.Serialize(currentEntries, JsonOptions);
                var currentMoney = (long)account.Vault.Money;

                await using var tx = await connection.BeginTransactionAsync().ConfigureAwait(false);
                await using (var saveOldCmd = new NpgsqlCommand(
                    """
                    INSERT INTO custom.account_extra_vault (account_id, vault_index, money, items_json, updated_at)
                    VALUES (@account, @idx, @money, @items::jsonb, now())
                    ON CONFLICT (account_id, vault_index)
                    DO UPDATE SET money = EXCLUDED.money, items_json = EXCLUDED.items_json, updated_at = now()
                    """,
                    connection,
                    tx))
                {
                    saveOldCmd.Parameters.AddWithValue("account", accountId);
                    saveOldCmd.Parameters.AddWithValue("idx", (short)oldIndex);
                    saveOldCmd.Parameters.AddWithValue("money", currentMoney);
                    saveOldCmd.Parameters.AddWithValue("items", currentJson);
                    await saveOldCmd.ExecuteNonQueryAsync().ConfigureAwait(false);
                }

                await using (var setActiveCmd = new NpgsqlCommand(
                    """
                    INSERT INTO custom.account_active_vault (account_id, active_vault, updated_at)
                    VALUES (@account, @idx, now())
                    ON CONFLICT (account_id)
                    DO UPDATE SET active_vault = EXCLUDED.active_vault, updated_at = now()
                    """,
                    connection,
                    tx))
                {
                    setActiveCmd.Parameters.AddWithValue("account", accountId);
                    setActiveCmd.Parameters.AddWithValue("idx", (short)targetIndex);
                    await setActiveCmd.ExecuteNonQueryAsync().ConfigureAwait(false);
                }

                await tx.CommitAsync().ConfigureAwait(false);

                var oldItems = account.Vault.Items.ToList();
                var vaultOpen = player.Vault is not null;
                if (vaultOpen)
                {
                    player.Vault!.Clear();
                }
                else
                {
                    account.Vault.Items.Clear();
                }

                foreach (var oldItem in oldItems)
                {
                    await player.PersistenceContext.DeleteAsync(oldItem).ConfigureAwait(false);
                }

                account.Vault.Money = (int)Math.Clamp(targetMoney, 0, int.MaxValue);
                foreach (var (slot, restored) in restoredItems)
                {
                    if (vaultOpen)
                    {
                        await player.Vault!.AddItemAsync(slot, restored).ConfigureAwait(false);
                    }
                    else
                    {
                        account.Vault.Items.Add(restored);
                    }
                }

                await player.PersistenceContext.SaveChangesAsync().ConfigureAwait(false);

                if (vaultOpen)
                {
                    await player.InvokeViewPlugInAsync<MUnique.OpenMU.GameLogic.Views.NPC.IShowMerchantStoreItemListPlugIn>(p => p.ShowMerchantStoreItemListAsync(player.Vault!.ItemStorage.Items, MUnique.OpenMU.GameLogic.Views.NPC.StoreKind.Normal)).ConfigureAwait(false);
                    await player.InvokeViewPlugInAsync<IUpdateVaultMoneyPlugIn>(p => p.UpdateVaultMoneyAsync(true)).ConfigureAwait(false);
                    await player.InvokeViewPlugInAsync<IUpdateVaultStatePlugIn>(p => p.UpdateStateAsync()).ConfigureAwait(false);
                }

                return targetIsRemoveOnly
                    ? RemoveOnlyNotice(targetIndex)
                    : $"Baú alterado para Baú {targetIndex}/{maxVaults} ({restoredItems.Count} itens).";
            }
        }
        catch (Exception ex)
        {
            player.Logger.LogError(ex, "MultiVault switch failed for account {AccountId}.", accountId);
            return "Não foi possível trocar de baú agora.";
        }
        finally
        {
            accountLock.Release();
        }
    }

    /// <summary>
    /// Message shown when a deposit into a remove-only vault is rejected.
    /// </summary>
    internal const string DepositBlockedMessage = "[Baú] Este baú está em modo somente retirada (VIP expirado). Retire seus itens ou renove o VIP.";

    /// <summary>
    /// Checks whether the player's currently active vault is beyond the writable vault limit
    /// (1 base + purchased vaults + 2 while VIP is active). Such a vault stays accessible to
    /// take items and Zen out, but nothing may be put back into it.
    /// </summary>
    /// <param name="player">The player.</param>
    /// <returns><c>true</c> when the active vault is remove-only; otherwise, <c>false</c>.</returns>
    internal static async Task<bool> IsActiveVaultRemoveOnlyAsync(Player player)
    {
        if (player.Account is not { } account)
        {
            return false;
        }

        try
        {
            var connection = await CustomDbHelper.TryOpenAsync(player.Logger).ConfigureAwait(false);
            if (connection is null)
            {
                return false;
            }

            int activeVault;
            int purchasedVaults;
            await using (connection)
            {
                (activeVault, purchasedVaults) = await ReadVaultMetaAsync(connection, account.GetId()).ConfigureAwait(false);
            }

            if (activeVault <= MinVaultIndex)
            {
                return false;
            }

            var isVip = await FairVipPlugIn.IsVipAsync(player).ConfigureAwait(false);
            var writableLimit = Math.Clamp(1 + (isVip ? 2 : 0) + purchasedVaults, MinVaultIndex, MaxVaultIndex);
            return activeVault > writableLimit;
        }
        catch (Exception ex)
        {
            player.Logger.LogWarning(ex, "MultiVault: remove-only check failed.");
            return false;
        }
    }

    /// <summary>
    /// Gets the remove-only notice for the active vault when the vault window is opened,
    /// or <c>null</c> when the active vault is writable.
    /// </summary>
    /// <param name="player">The player.</param>
    /// <returns>The notice, or <c>null</c>.</returns>
    internal static async Task<string?> GetActiveVaultRemoveOnlyNoticeAsync(Player player)
    {
        if (!await IsActiveVaultRemoveOnlyAsync(player).ConfigureAwait(false) || player.Account is not { } account)
        {
            return null;
        }

        try
        {
            var connection = await CustomDbHelper.TryOpenAsync(player.Logger).ConfigureAwait(false);
            if (connection is null)
            {
                return null;
            }

            await using (connection)
            {
                var (activeVault, _) = await ReadVaultMetaAsync(connection, account.GetId()).ConfigureAwait(false);
                return RemoveOnlyNotice(activeVault);
            }
        }
        catch (Exception ex)
        {
            player.Logger.LogWarning(ex, "MultiVault: remove-only notice failed.");
            return null;
        }
    }

    private static string RemoveOnlyNotice(int vaultIndex)
        => $"[Baú] Baú #{vaultIndex} em modo SOMENTE RETIRADA (VIP expirado). Você pode retirar itens, mas não guardar novos.";

    private static string EmptyExpiredMessage(int vaultIndex)
        => $"[Baú] Baú #{vaultIndex} requer VIP ativo (sem itens guardados para retirar).";

    private static bool LiveVaultHasContent(Account account)
        => account.Vault is { } vault && (vault.Money > 0 || vault.Items.Any());

    private static async Task<bool> StoredVaultHasContentAsync(NpgsqlConnection connection, Guid accountId, int vaultIndex)
    {
        var (money, items) = await ReadStoredVaultAsync(connection, accountId, vaultIndex).ConfigureAwait(false);
        return money > 0 || items.Count > 0;
    }

    private static async Task<(int ActiveVault, int PurchasedVaults)> ReadVaultMetaAsync(NpgsqlConnection connection, Guid accountId)
    {
        await using var cmd = new NpgsqlCommand(
            "SELECT active_vault, purchased_vaults FROM custom.account_active_vault WHERE account_id = @account",
            connection);
        cmd.Parameters.AddWithValue("account", accountId);
        await using var reader = await cmd.ExecuteReaderAsync().ConfigureAwait(false);
        if (!await reader.ReadAsync().ConfigureAwait(false))
        {
            return (1, 0);
        }

        var active = reader.GetInt16(0);
        var purchased = reader.GetInt16(1);
        return (Math.Clamp((int)active, MinVaultIndex, MaxVaultIndex), Math.Clamp((int)purchased, 0, 2));
    }

    private static async Task<(long Money, List<VaultItemEntry> Items)> ReadStoredVaultAsync(NpgsqlConnection connection, Guid accountId, int vaultIndex)
    {
        await using var cmd = new NpgsqlCommand(
            "SELECT money, items_json::text FROM custom.account_extra_vault WHERE account_id = @account AND vault_index = @idx",
            connection);
        cmd.Parameters.AddWithValue("account", accountId);
        cmd.Parameters.AddWithValue("idx", (short)vaultIndex);
        await using var reader = await cmd.ExecuteReaderAsync().ConfigureAwait(false);
        if (!await reader.ReadAsync().ConfigureAwait(false))
        {
            return (0, new List<VaultItemEntry>());
        }

        var money = reader.GetInt64(0);
        var json = reader.GetString(1);
        var items = JsonSerializer.Deserialize<List<VaultItemEntry>>(json, JsonOptions) ?? new List<VaultItemEntry>();
        return (money, items);
    }

    private sealed class VaultItemEntry
    {
        public byte Slot { get; set; }

        public MarketplaceItemCodec.ItemSnapshot Snapshot { get; set; } = new();
    }
}
