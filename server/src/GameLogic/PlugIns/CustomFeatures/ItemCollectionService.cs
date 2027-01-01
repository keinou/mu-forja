// <copyright file="ItemCollectionService.cs" company="MUnique">
// Licensed under the MIT License. See LICENSE file in the project root for full license information.
// </copyright>

namespace MUnique.OpenMU.GameLogic.PlugIns.CustomFeatures;

using System.Globalization;
using System.Threading;
using System.Runtime.CompilerServices;
using MUnique.OpenMU.AttributeSystem;
using MUnique.OpenMU.DataModel.Configuration.Items;
using MUnique.OpenMU.GameLogic.Attributes;
using MUnique.OpenMU.Persistence;
using Npgsql;

public static class ItemCollectionService
{
    private const byte EquippableSlotCount = 12;

    private static readonly SemaphoreSlim CatalogLock = new(1, 1);
    private static readonly ConditionalWeakTable<Player, BonusHolder> ActiveBonuses = new();
    private static CollectionCatalog? _catalog;

    public static CollectionBonusSummary GetBonus(Player? player)
    {
        if (player is not null && ActiveBonuses.TryGetValue(player, out var holder))
        {
            return holder.Summary;
        }

        return CollectionBonusSummary.Empty;
    }

    public static async Task<CollectionCatalog?> GetCatalogAsync(ILogger logger)
    {
        if (_catalog is not null)
        {
            return _catalog;
        }

        await CatalogLock.WaitAsync().ConfigureAwait(false);
        try
        {
            if (_catalog is not null)
            {
                return _catalog;
            }

            var connection = await CustomDbHelper.TryOpenAsync(logger).ConfigureAwait(false);
            if (connection is null)
            {
                return null;
            }

            await using (connection)
            {
                var entries = new List<CollectionEntry>();
                await using (var cmd = new NpgsqlCommand(
                    "SELECT id, item_group, item_number, name, category, kind, weight, max_tier, drops_from_monsters, enabled FROM custom.collection_entry ORDER BY id",
                    connection))
                await using (var reader = await cmd.ExecuteReaderAsync().ConfigureAwait(false))
                {
                    while (await reader.ReadAsync().ConfigureAwait(false))
                    {
                        entries.Add(new CollectionEntry(
                            Id: reader.GetInt16(0),
                            Group: (byte)reader.GetInt16(1),
                            Number: reader.GetInt16(2),
                            Name: reader.GetString(3),
                            Category: reader.GetString(4),
                            Kind: reader.GetString(5),
                            Weight: reader.GetFloat(6),
                            MaxTier: (byte)reader.GetInt16(7),
                            DropsFromMonsters: reader.GetBoolean(8),
                            Enabled: reader.GetBoolean(9)));
                    }
                }

                var piecesBySet = new Dictionary<short, List<CollectionSetPiece>>();
                await using (var pcmd = new NpgsqlCommand(
                    "SELECT set_id, entry_id, ancient_discriminator FROM custom.collection_set_piece ORDER BY set_id, entry_id",
                    connection))
                await using (var preader = await pcmd.ExecuteReaderAsync().ConfigureAwait(false))
                {
                    while (await preader.ReadAsync().ConfigureAwait(false))
                    {
                        var sid = preader.GetInt16(0);
                        if (!piecesBySet.TryGetValue(sid, out var list))
                        {
                            list = new List<CollectionSetPiece>();
                            piecesBySet[sid] = list;
                        }

                        list.Add(new CollectionSetPiece(preader.GetInt16(1), (byte)preader.GetInt16(2)));
                    }
                }

                var sets = new List<CollectionSet>();
                await using (var scmd = new NpgsqlCommand(
                    "SELECT id, name, kind FROM custom.collection_set ORDER BY id",
                    connection))
                await using (var sreader = await scmd.ExecuteReaderAsync().ConfigureAwait(false))
                {
                    while (await sreader.ReadAsync().ConfigureAwait(false))
                    {
                        var sid = sreader.GetInt16(0);
                        piecesBySet.TryGetValue(sid, out var pieces);
                        sets.Add(new CollectionSet(
                            Id: sid,
                            Name: sreader.GetString(1),
                            Kind: sreader.GetString(2),
                            Pieces: (IReadOnlyList<CollectionSetPiece>?)pieces ?? Array.Empty<CollectionSetPiece>()));
                    }
                }

                _catalog = new CollectionCatalog(entries, sets);
                return _catalog;
            }
        }
        catch (Exception ex)
        {
            CustomDbHelper.LogFailure(logger, ex, "collection-load-catalog");
            return null;
        }
        finally
        {
            CatalogLock.Release();
        }
    }

    public static async Task ApplyBonusesAsync(Player player, bool sendState = false)
    {
        if (player.Account is not { } account || player.Attributes is null)
        {
            return;
        }

        var catalog = await GetCatalogAsync(player.Logger).ConfigureAwait(false);
        if (catalog is null || catalog.Entries.Count == 0)
        {
            return;
        }

        var connection = await CustomDbHelper.TryOpenAsync(player.Logger).ConfigureAwait(false);
        if (connection is null)
        {
            return;
        }

        try
        {
            await using (connection)
            {
                var registered = await LoadAccountCollectionAsync(connection, account.GetId()).ConfigureAwait(false);
                var summary = ItemCollectionLogic.ComputeBonuses(catalog, registered);
                ApplySummaryToAttributes(player, summary);

                if (sendState)
                {
                    await SendFullSyncAsync(player, catalog, registered, summary).ConfigureAwait(false);
                }
            }
        }
        catch (Exception ex)
        {
            CustomDbHelper.LogFailure(player.Logger, ex, "collection-apply");
        }
    }

    public static async Task SendStateAsync(Player player, bool openWindow = false)
    {
        if (player.Account is not { } account)
        {
            return;
        }

        var catalog = await GetCatalogAsync(player.Logger).ConfigureAwait(false);
        var connection = await CustomDbHelper.TryOpenAsync(player.Logger).ConfigureAwait(false);
        if (catalog is null || connection is null)
        {
            return;
        }

        try
        {
            await using (connection)
            {
                var registered = await LoadAccountCollectionAsync(connection, account.GetId()).ConfigureAwait(false);
                var summary = ItemCollectionLogic.ComputeBonuses(catalog, registered);
                if (openWindow)
                {
                    await SendProtocolAsync(player, "@@CL|OPEN").ConfigureAwait(false);
                }

                await SendFullSyncAsync(player, catalog, registered, summary).ConfigureAwait(false);
            }
        }
        catch (Exception ex)
        {
            CustomDbHelper.LogFailure(player.Logger, ex, "collection-send-state");
        }
    }

    public static async Task<string> RegisterFromSlotAsync(Player player, byte slot, int? fingerprint = null)
    {
        if (player.Account is not { } account || player.SelectedCharacter is not { } character || player.Inventory is null)
        {
            return "[Coleção] Entre no mundo com um personagem primeiro.";
        }

        var catalog = await GetCatalogAsync(player.Logger).ConfigureAwait(false);
        if (catalog is null)
        {
            await SendErrorAsync(player, "INDISPONIVEL", "Coleção indisponível no momento.").ConfigureAwait(false);
            return "[Coleção] Coleção indisponível no momento.";
        }

        if (slot < EquippableSlotCount)
        {
            await SendErrorAsync(player, "EQUIPADO", "Desequipe o item antes de registrar.").ConfigureAwait(false);
            return "[Coleção] Desequipe o item e coloque-o no inventário antes de registrar.";
        }

        if (player.PlayerState.CurrentState == PlayerState.TradeOpened || player.PlayerState.CurrentState == PlayerState.TradeButtonPressed || player.PlayerState.CurrentState == PlayerState.TradeRequested)
        {
            await SendErrorAsync(player, "EM_TROCA", "Nao e possivel registrar itens durante uma troca.").ConfigureAwait(false);
            return "[Colecao] Nao e possivel registrar itens durante uma troca.";
        }

        if (player.ShopStorage is { StoreOpen: true })
        {
            await SendErrorAsync(player, "LOJA_ABERTA", "Feche a loja pessoal antes de registrar.").ConfigureAwait(false);
            return "[Colecao] Feche a loja pessoal antes de registrar.";
        }

        var item = player.Inventory.GetItem(slot);
        if (item is null || item.Definition is null)
        {
            await SendErrorAsync(player, "SLOT_VAZIO", "Nenhum item encontrado neste slot do inventário.").ConfigureAwait(false);
            return "[Coleção] Nenhum item encontrado neste slot do inventário.";
        }

        var def = item.Definition;
        catalog.ByGroupNumber.TryGetValue((def.Group, def.Number), out var entry);

        var isExcellent = item.ItemOptions.Any(o => o.ItemOption?.OptionType == ItemOptionTypes.Excellent);
        byte ancientDisc = 0;
        var ancientGroup = item.ItemSetGroups.FirstOrDefault(g => g.ItemSetGroup is { AlwaysApplies: false });
        if (ancientGroup is not null)
        {
            ancientDisc = (byte)Math.Max(1, (int)ancientGroup.AncientSetDiscriminator);
        }
        else if (item.ItemOptions.Any(o => o.ItemOption?.OptionType == ItemOptionTypes.AncientBonus))
        {
            ancientDisc = 1;
        }

        var isAncient = ancientDisc > 0;
        var newTier = entry is not null
            ? ItemCollectionLogic.ComputeItemTier(item.Level, isExcellent, isAncient, entry.MaxTier)
            : (byte)0;

        var itemType = (def.Group * 512) + def.Number;
        var luck = item.ItemOptions.Any(o => o.ItemOption?.OptionType == ItemOptionTypes.Luck);
        var skill = item.HasSkill;
        var fp = (itemType & 0xFFFF) | ((item.Level & 15) << 16) | ((isExcellent ? 1 : 0) << 20) | ((isAncient ? 1 : 0) << 21) | ((luck ? 1 : 0) << 22) | ((skill ? 1 : 0) << 23);
        if (fingerprint is null)
        {
            var entryName = entry?.Name ?? def.Name;
            await SendProtocolAsync(player, $"@@CL|PV|{slot}|{fp}|{entryName}|{item.Level}|{(isExcellent ? 1 : 0)}|{(isAncient ? 1 : 0)}|{(luck ? 1 : 0)}|{(skill ? 1 : 0)}|{newTier}").ConfigureAwait(false);
            return $"[Colecao] Previa: {entryName} +{item.Level} no slot {slot}. Nada foi consumido. Confirme na janela (N).";
        }

        if (fingerprint.Value != fp)
        {
            await SendErrorAsync(player, "ITEM_MUDOU", "O item deste slot mudou desde a confirmacao. Nada foi consumido.").ConfigureAwait(false);
            return "[Colecao] O item deste slot mudou desde a confirmacao. Nada foi consumido.";
        }

        var connection = await CustomDbHelper.TryOpenAsync(player.Logger).ConfigureAwait(false);
        if (connection is null)
        {
            await SendErrorAsync(player, "INDISPONIVEL", "Banco indisponível.").ConfigureAwait(false);
            return "[Coleção] Coleção indisponível no momento.";
        }

        try
        {
            await using (connection)
            await using (var tx = await connection.BeginTransactionAsync().ConfigureAwait(false))
            {
                byte? currentTier = null;
                if (entry is not null)
                {
                    await using var sel = new NpgsqlCommand(
                        "SELECT tier FROM custom.account_collection WHERE account_id = @a AND entry_id = @e FOR UPDATE",
                        connection,
                        tx);
                    sel.Parameters.AddWithValue("a", account.GetId());
                    sel.Parameters.AddWithValue("e", entry.Id);
                    var existing = await sel.ExecuteScalarAsync().ConfigureAwait(false);
                    if (existing is short s)
                    {
                        currentTier = (byte)s;
                    }
                }

                if (!ItemCollectionLogic.ValidateRegistration(
                    entry,
                    isEquipped: slot < EquippableSlotCount,
                    isQuestItem: def.IsQuestItem,
                    isBoundToCharacter: def.IsBoundToCharacter,
                    hasExpiration: item.ExpiresAt.HasValue,
                    currentTier: currentTier,
                    newTier: newTier,
                    out var errCode,
                    out var errMsg))
                {
                    await tx.RollbackAsync().ConfigureAwait(false);
                    await SendErrorAsync(player, errCode, errMsg).ConfigureAwait(false);
                    return errMsg;
                }

                var validEntry = entry!;

                await using (var upsert = new NpgsqlCommand(
                    """
                    INSERT INTO custom.account_collection
                        (account_id, entry_id, tier, item_level, is_excellent, ancient_discriminator, registered_by, registered_at)
                    VALUES (@a, @e, @t, @lv, @exc, @anc, @by, now())
                    ON CONFLICT (account_id, entry_id) DO UPDATE SET
                        tier = EXCLUDED.tier,
                        item_level = EXCLUDED.item_level,
                        is_excellent = EXCLUDED.is_excellent,
                        ancient_discriminator = EXCLUDED.ancient_discriminator,
                        registered_by = EXCLUDED.registered_by,
                        registered_at = now()
                    """,
                    connection,
                    tx))
                {
                    upsert.Parameters.AddWithValue("a", account.GetId());
                    upsert.Parameters.AddWithValue("e", validEntry.Id);
                    upsert.Parameters.AddWithValue("t", (short)newTier);
                    upsert.Parameters.AddWithValue("lv", (short)item.Level);
                    upsert.Parameters.AddWithValue("exc", isExcellent);
                    upsert.Parameters.AddWithValue("anc", (short)ancientDisc);
                    upsert.Parameters.AddWithValue("by", character.Name);
                    await upsert.ExecuteNonQueryAsync().ConfigureAwait(false);
                }

                await using (var logCmd = new NpgsqlCommand(
                    """
                    INSERT INTO custom.account_collection_log
                        (account_id, character_id, character_name, entry_id, item_group, item_number, item_level, is_excellent, ancient_discriminator, tier_before, tier_after)
                    VALUES (@a, @cid, @cname, @e, @g, @n, @lv, @exc, @anc, @tb, @ta)
                    """,
                    connection,
                    tx))
                {
                    logCmd.Parameters.AddWithValue("a", account.GetId());
                    logCmd.Parameters.AddWithValue("cid", character.Id);
                    logCmd.Parameters.AddWithValue("cname", character.Name);
                    logCmd.Parameters.AddWithValue("e", validEntry.Id);
                    logCmd.Parameters.AddWithValue("g", (short)validEntry.Group);
                    logCmd.Parameters.AddWithValue("n", validEntry.Number);
                    logCmd.Parameters.AddWithValue("lv", (short)item.Level);
                    logCmd.Parameters.AddWithValue("exc", isExcellent);
                    logCmd.Parameters.AddWithValue("anc", (short)ancientDisc);
                    logCmd.Parameters.AddWithValue("tb", currentTier.HasValue ? (object)(short)currentTier.Value : DBNull.Value);
                    logCmd.Parameters.AddWithValue("ta", (short)newTier);
                    await logCmd.ExecuteNonQueryAsync().ConfigureAwait(false);
                }

                await player.DestroyInventoryItemAsync(item).ConfigureAwait(false);
                await tx.CommitAsync().ConfigureAwait(false);

                var registered = await LoadAccountCollectionAsync(connection, account.GetId()).ConfigureAwait(false);
                var summary = ItemCollectionLogic.ComputeBonuses(catalog, registered);
                ApplySummaryToAttributes(player, summary);

                await SendProtocolAsync(
                    player,
                    $"@@CL|OK|reg|{validEntry.Id}|{newTier}|{summary.Defense}|{summary.MaxHealth}|{summary.Damage}").ConfigureAwait(false);
                await SendFullSyncAsync(player, catalog, registered, summary).ConfigureAwait(false);

                var tierLabel = ItemCollectionLogic.GetTierLabel(newTier);
                return currentTier.HasValue
                    ? $"[Coleção] {validEntry.Name} atualizado para {tierLabel}! Bônus: +{summary.Defense} Def, +{summary.MaxHealth} HP, +{summary.Damage} Dano."
                    : $"[Coleção] {validEntry.Name} registrado ({tierLabel})! Bônus: +{summary.Defense} Def, +{summary.MaxHealth} HP, +{summary.Damage} Dano.";
            }
        }
        catch (Exception ex)
        {
            CustomDbHelper.LogFailure(player.Logger, ex, "collection-register");
            await SendErrorAsync(player, "ERRO", "Não foi possível registrar o item agora.").ConfigureAwait(false);
            return "[Coleção] Não foi possível registrar o item agora.";
        }
    }

    public static async Task<IReadOnlyList<string>> DescribeAsync(Player player)
    {
        if (player.Account is not { } account)
        {
            return ["[Coleção] Entre no mundo com um personagem para consultar a Coleção da Forja."];
        }

        var catalog = await GetCatalogAsync(player.Logger).ConfigureAwait(false);
        var connection = await CustomDbHelper.TryOpenAsync(player.Logger).ConfigureAwait(false);
        if (catalog is null || connection is null)
        {
            return ["[Coleção] Coleção indisponível no momento."];
        }

        try
        {
            await using (connection)
            {
                var registered = await LoadAccountCollectionAsync(connection, account.GetId()).ConfigureAwait(false);
                var s = ItemCollectionLogic.ComputeBonuses(catalog, registered);
                return
                [
                    $"[Coleção da Forja] Conta: {s.RegisteredCount}/{s.TotalCount} itens | Sets: {s.NormalSetsCompleted}/57 normais, {s.AncientSetsCompleted}/38 Ancient | Categorias: {s.CategoriesCompleted}/18.",
                    $"Bônus ativos: +{s.Defense}/{(int)ItemCollectionLogic.CapDefense} Def | +{s.MaxHealth}/{(int)ItemCollectionLogic.CapMaxHealth} HP | +{s.Damage}/{(int)ItemCollectionLogic.CapDamage} Dano (PvP: 50%). Atalho: tecla N.",
                ];
            }
        }
        catch (Exception ex)
        {
            CustomDbHelper.LogFailure(player.Logger, ex, "collection-describe");
            return ["[Coleção] Coleção indisponível no momento."];
        }
    }

    private static void ApplySummaryToAttributes(Player player, CollectionBonusSummary summary)
    {
        ActiveBonuses.AddOrUpdate(player, new BonusHolder(summary));

        var elements = new List<(IElement Element, AttributeDefinition Attribute)>();
        if (summary.Defense > 0)
        {
            elements.Add((CustomAttributeBonus.AddRaw(summary.Defense), Stats.DefenseBase));
        }

        if (summary.MaxHealth > 0)
        {
            elements.Add((CustomAttributeBonus.AddRaw(summary.MaxHealth), Stats.MaximumHealth));
        }

        if (summary.Damage > 0)
        {
            elements.Add((CustomAttributeBonus.AddRaw(summary.Damage), Stats.MinimumPhysBaseDmg));
            elements.Add((CustomAttributeBonus.AddRaw(summary.Damage), Stats.MaximumPhysBaseDmg));
            elements.Add((CustomAttributeBonus.AddRaw(summary.Damage), Stats.MinimumWizBaseDmg));
            elements.Add((CustomAttributeBonus.AddRaw(summary.Damage), Stats.MaximumWizBaseDmg));
            elements.Add((CustomAttributeBonus.AddRaw(summary.Damage), Stats.MinimumCurseBaseDmg));
            elements.Add((CustomAttributeBonus.AddRaw(summary.Damage), Stats.MaximumCurseBaseDmg));
        }

        CustomAttributeBonus.Replace(player, "item-collection", elements);
    }

    private static async Task SendFullSyncAsync(
        Player player,
        CollectionCatalog catalog,
        IReadOnlyDictionary<short, AccountCollectionRecord> registered,
        CollectionBonusSummary s)
    {
        var rawDef10 = (int)MathF.Round(s.RawDefense * 10f);
        var rawHp10 = (int)MathF.Round(s.RawMaxHealth * 10f);
        var rawDmg10 = (int)MathF.Round(s.RawDamage * 10f);

        var st = string.Format(
            CultureInfo.InvariantCulture,
            "@@CL|ST|{0}|{1}|{2}|{3}|{4}|{5}|{6}|{7}|{8}|{9}|{10}",
            s.RegisteredCount,
            s.TotalCount,
            s.NormalSetsCompleted,
            s.AncientSetsCompleted,
            s.CategoriesCompleted,
            s.Defense,
            s.MaxHealth,
            s.Damage,
            rawDef10,
            rawHp10,
            rawDmg10);
        await SendProtocolAsync(player, st).ConfigureAwait(false);

        var chunks = ItemCollectionLogic.EncodeChunks(catalog, registered);
        for (int i = 0; i < chunks.Count; i++)
        {
            await SendProtocolAsync(player, $"@@CL|CH|{i}|{chunks[i]}").ConfigureAwait(false);
        }
    }

    private static Task SendErrorAsync(Player player, string code, string message) =>
        SendProtocolAsync(player, $"@@CL|ERR|{code}|{message.Replace("|", " ")}");

    private static async Task SendProtocolAsync(Player player, string payload)
    {
        await player.ShowBlueMessageAsync(payload).ConfigureAwait(false);
    }

    private static async Task<Dictionary<short, AccountCollectionRecord>> LoadAccountCollectionAsync(
        NpgsqlConnection connection,
        Guid accountId)
    {
        var map = new Dictionary<short, AccountCollectionRecord>();
        await using var cmd = new NpgsqlCommand(
            "SELECT entry_id, tier, ancient_discriminator FROM custom.account_collection WHERE account_id = @a",
            connection);
        cmd.Parameters.AddWithValue("a", accountId);
        await using var reader = await cmd.ExecuteReaderAsync().ConfigureAwait(false);
        while (await reader.ReadAsync().ConfigureAwait(false))
        {
            map[reader.GetInt16(0)] = new AccountCollectionRecord((byte)reader.GetInt16(1), (byte)reader.GetInt16(2));
        }

        return map;
    }

    private sealed class BonusHolder(CollectionBonusSummary summary)
    {
        public CollectionBonusSummary Summary { get; } = summary;
    }
}
