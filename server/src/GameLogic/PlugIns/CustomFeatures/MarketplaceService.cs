// <copyright file="MarketplaceService.cs" company="MUnique">
// Licensed under the MIT License. See LICENSE file in the project root for full license information.
// </copyright>

namespace MUnique.OpenMU.GameLogic.PlugIns.CustomFeatures;

using System.Globalization;
using Microsoft.Extensions.Logging;
using MUnique.OpenMU.DataModel;
using MUnique.OpenMU.DataModel.Entities;
using MUnique.OpenMU.GameLogic.Views;
using MUnique.OpenMU.GameLogic.Views.Inventory;
using MUnique.OpenMU.Persistence;
using Npgsql;

/// <summary>
/// Marketplace with item escrow and an account jewel bank (Bless, Soul, Chaos, Life, Creation and Zen escrow).
/// Purchases, cancellations and bank movements run in single PostgreSQL transactions with row locks,
/// so a listing can never be bought twice.
/// </summary>
internal static class MarketplaceService
{
    private static readonly string[] Currencies = ["zen", "bless", "soul", "chaos", "life", "creation"];

    private static readonly (string Currency, byte Group, short Number)[] Jewels =
    [
        ("bless", 14, 13),
        ("soul", 14, 14),
        ("chaos", 12, 15),
        ("life", 14, 16),
        ("creation", 14, 22),
    ];

    /// <summary>
    /// Handles <c>/jbank</c>.
    /// </summary>
    /// <param name="player">The player.</param>
    /// <param name="arguments">The arguments after the command.</param>
    /// <returns>The lines to show.</returns>
    internal static async Task<List<string>> HandleJewelBankAsync(Player player, string arguments)
    {
        if (player.Account is not { } account || player.Inventory is null)
        {
            return ["Entre no jogo com um personagem para usar o banco de joias."];
        }

        var parts = arguments.Split(' ', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
        if (parts.Length == 0)
        {
            return await DescribeBankAsync(player, account.GetId()).ConfigureAwait(false);
        }

        var action = parts[0].ToLowerInvariant();
        if (action is not ("deposit" or "withdraw" or "depositar" or "sacar") || parts.Length < 2)
        {
            return Help();
        }

        var currency = parts[1].ToLowerInvariant();
        if (!Currencies.Contains(currency))
        {
            return ["Moeda inválida. Use bless, soul, chaos, life, creation ou zen."];
        }

        var deposit = action is "deposit" or "depositar";
        long quantity = 1;
        if (parts.Length >= 3)
        {
            if (deposit && (parts[2].Equals("all", StringComparison.OrdinalIgnoreCase) || parts[2].Equals("tudo", StringComparison.OrdinalIgnoreCase)))
            {
                if (currency == "zen")
                {
                    if (player.Money <= 0)
                    {
                        return ["Você não tem Zen no inventário."];
                    }

                    quantity = player.Money;
                }
                else
                {
                    var jewelDef = Jewels.First(j => j.Currency == currency);
                    var count = player.Inventory.Items.Count(i =>
                        i.Definition is { } d
                        && d.Group == jewelDef.Group
                        && d.Number == jewelDef.Number
                        && i.ItemSlot > InventoryConstants.LastEquippableItemSlotIndex
                        && i.ItemSlot < InventoryConstants.FirstStoreItemSlotIndex);
                    if (count <= 0)
                    {
                        return [$"Você não tem {currency} no inventário."];
                    }

                    quantity = count;
                }
            }
            else if (!long.TryParse(parts[2], NumberStyles.Integer, CultureInfo.InvariantCulture, out quantity) || quantity <= 0)
            {
                return ["Quantidade inválida."];
            }
        }
        else if (!deposit)
        {
            return ["Informe a quantidade: /jbank withdraw <moeda> <quantidade>."];
        }

        return deposit
            ? await DepositAsync(player, account.GetId(), currency, quantity).ConfigureAwait(false)
            : await WithdrawAsync(player, account.GetId(), currency, quantity).ConfigureAwait(false);
    }

    /// <summary>
    /// Handles <c>/sell</c>.
    /// </summary>
    /// <param name="player">The player.</param>
    /// <param name="arguments">The arguments after the command.</param>
    /// <returns>The lines to show.</returns>
    internal static async Task<List<string>> SellAsync(Player player, string arguments)
    {
        if (player.Account is not { } account || player.SelectedCharacter is not { } character || player.Inventory is null)
        {
            return ["Entre no jogo com um personagem para vender."];
        }

        var parts = arguments.Split(' ', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
        if (parts.Length != 3
            || !int.TryParse(parts[0], NumberStyles.Integer, CultureInfo.InvariantCulture, out var bagSlot)
            || !long.TryParse(parts[1], NumberStyles.Integer, CultureInfo.InvariantCulture, out var price))
        {
            return ["Use: /sell <slot 1..64> <preço> <zen|bless|soul|chaos|life|creation>."];
        }

        var currency = parts[2].ToLowerInvariant();
        if (!Currencies.Contains(currency))
        {
            return ["Moeda inválida. Use zen, bless, soul, chaos, life ou creation."];
        }

        if (price <= 0 || price > 2_000_000_000_000L)
        {
            return ["O preço precisa ser maior que zero."];
        }

        if (bagSlot is < 1 or > 64)
        {
            return ["Slot inválido. Use o slot do inventário de 1 a 64 (itens equipados não podem ser vendidos)."];
        }

        var inventorySlot = (byte)(InventoryConstants.LastEquippableItemSlotIndex + bagSlot);
        var item = player.Inventory.GetItem(inventorySlot);
        if (item?.Definition is null)
        {
            return [$"Não há item no slot {bagSlot} do inventário."];
        }

        if (item.Definition.IsQuestItem)
        {
            return ["Itens de missão não podem ser vendidos no mercado."];
        }

        if (!item.Definition.IsTradable)
        {
            return ["Este item não pode ser vendido."];
        }

        var snapshot = MarketplaceItemCodec.Capture(item);
        var summary = MarketplaceItemCodec.Summarize(item);
        var name = MarketplaceItemCodec.NameOf(item);
        var json = MarketplaceItemCodec.ToJson(snapshot);

        var connection = await CustomDbHelper.TryOpenAsync(player.Logger).ConfigureAwait(false);
        if (connection is null)
        {
            return ["O mercado está indisponível agora."];
        }

        long listingId;
        await using (connection)
        {
            await using var transaction = await connection.BeginTransactionAsync().ConfigureAwait(false);
            await using (var insert = new NpgsqlCommand(
                """
                INSERT INTO custom.market_listing
                  (seller_account_id, seller_character_name, item_group, item_number, item_name, item_level, durability,
                   has_skill, has_luck, option_level, excellent_count, is_ancient, socket_count, options_summary, item_json,
                   currency, price, status)
                VALUES (@account, @character, @group, @number, @name, @level, @durability,
                   @skill, @luck, @option, @excellent, @ancient, @sockets, @summary, @json::jsonb,
                   @currency, @price, 'active')
                RETURNING id
                """,
                connection,
                transaction))
            {
                insert.Parameters.AddWithValue("account", account.GetId());
                insert.Parameters.AddWithValue("character", character.Name);
                insert.Parameters.AddWithValue("group", (short)item.Definition.Group);
                insert.Parameters.AddWithValue("number", item.Definition.Number);
                insert.Parameters.AddWithValue("name", name);
                insert.Parameters.AddWithValue("level", (short)item.Level);
                insert.Parameters.AddWithValue("durability", (float)item.Durability);
                insert.Parameters.AddWithValue("skill", item.HasSkill);
                insert.Parameters.AddWithValue("luck", summary.HasLuck);
                insert.Parameters.AddWithValue("option", summary.OptionLevel);
                insert.Parameters.AddWithValue("excellent", summary.ExcellentCount);
                insert.Parameters.AddWithValue("ancient", summary.IsAncient);
                insert.Parameters.AddWithValue("sockets", (short)Math.Clamp(item.SocketCount, 0, short.MaxValue));
                insert.Parameters.AddWithValue("summary", summary.Text);
                insert.Parameters.AddWithValue("json", json);
                insert.Parameters.AddWithValue("currency", currency);
                insert.Parameters.AddWithValue("price", price);
                listingId = (long)(await insert.ExecuteScalarAsync().ConfigureAwait(false))!;
            }

            // Escrow: the item leaves the inventory and is persisted before the listing becomes visible.
            await player.Inventory.RemoveItemAsync(item).ConfigureAwait(false);
            await player.InvokeViewPlugInAsync<IItemRemovedPlugIn>(p => p.RemoveItemAsync(inventorySlot)).ConfigureAwait(false);
            try
            {
                await player.PersistenceContext.DeleteAsync(item).ConfigureAwait(false);
                await player.PersistenceContext.SaveChangesAsync().ConfigureAwait(false);
                await transaction.CommitAsync().ConfigureAwait(false);
            }
            catch (Exception ex)
            {
                CustomDbHelper.LogFailure(player.Logger, ex, "market sell");
                await transaction.RollbackAsync().ConfigureAwait(false);
                await player.Inventory.AddItemAsync(inventorySlot, item).ConfigureAwait(false);
                await player.InvokeViewPlugInAsync<IItemAppearPlugIn>(p => p.ItemAppearAsync(item)).ConfigureAwait(false);
                return ["Não foi possível anunciar o item. Ele continua no seu inventário."];
            }
        }

        var label = item.Level > 0 ? $"{name} +{item.Level}" : name;
        return
        [
            $"Anúncio #{listingId}: {label} por {FormatPrice(price, currency)}.",
            "Para cancelar: /market cancel " + listingId.ToString(CultureInfo.InvariantCulture),
        ];
    }

    /// <summary>
    /// Handles <c>/market</c>.
    /// </summary>
    /// <param name="player">The player.</param>
    /// <param name="arguments">The arguments after the command.</param>
    /// <returns>The lines to show.</returns>
    internal static async Task<List<string>> HandleMarketAsync(Player player, string arguments)
    {
        if (player.Account is not { } account || player.SelectedCharacter is not { } character)
        {
            return ["Entre no jogo com um personagem para usar o mercado."];
        }

        var parts = arguments.Split(' ', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
        if (parts.Length == 0)
        {
            return await DescribeMarketAsync(player, account.GetId()).ConfigureAwait(false);
        }

        var action = parts[0].ToLowerInvariant();
        if (action is "claim" or "resgatar")
        {
            return await ClaimAsync(player, account.GetId()).ConfigureAwait(false);
        }

        if (action is "buy" or "comprar" or "cancel" or "cancelar")
        {
            if (parts.Length < 2 || !long.TryParse(parts[1], NumberStyles.Integer, CultureInfo.InvariantCulture, out var id) || id <= 0)
            {
                return [$"Use: /market {action} <id>."];
            }

            return action is "buy" or "comprar"
                ? await BuyAsync(player, account.GetId(), character.Name, id).ConfigureAwait(false)
                : await CancelAsync(player, account.GetId(), id).ConfigureAwait(false);
        }

        if (action is "list" or "listar")
        {
            return await ListAsync(player, parts.Length > 1 ? string.Join(' ', parts[1..]) : null).ConfigureAwait(false);
        }

        return MarketHelp();
    }

    private static List<string> Help() =>
    [
        "Banco de Joias: /jbank mostra o saldo.",
        "/jbank deposit <bless|soul|chaos|life|creation|zen> [quantidade]",
        "/jbank withdraw <bless|soul|chaos|life|creation|zen> <quantidade>",
    ];

    private static List<string> MarketHelp() =>
    [
        "Mercado: /market buy <id> | /market cancel <id> | /market claim | /market list [busca]",
        "Vender: /sell <slot 1..64> <preço> <zen|bless|soul|chaos|life|creation>",
    ];

    private static string FormatPrice(long price, string currency)
    {
        var label = currency switch
        {
            "zen" => "Zen",
            "bless" => "Jewel of Bless",
            "soul" => "Jewel of Soul",
            "chaos" => "Jewel of Chaos",
            "life" => "Jewel of Life",
            "creation" => "Jewel of Creation",
            _ => currency,
        };
        return $"{price.ToString("N0", CultureInfo.GetCultureInfo("pt-BR"))} {label}";
    }

    private static string Column(string currency) => currency switch
    {
        "bless" => "bless",
        "soul" => "soul",
        "chaos" => "chaos",
        "life" => "life",
        "creation" => "creation",
        "zen" => "zen_escrow",
        _ => throw new ArgumentOutOfRangeException(nameof(currency)),
    };

    private static object Amount(string currency, long value) => currency == "zen" ? value : (int)Math.Min(value, int.MaxValue);

    private static async Task EnsureBankAsync(NpgsqlConnection connection, NpgsqlTransaction? transaction, Guid accountId)
    {
        await using var cmd = new NpgsqlCommand(
            "INSERT INTO custom.account_jewel_bank (account_id) VALUES (@account) ON CONFLICT (account_id) DO NOTHING",
            connection,
            transaction);
        cmd.Parameters.AddWithValue("account", accountId);
        await cmd.ExecuteNonQueryAsync().ConfigureAwait(false);
    }

    private static async Task<List<string>> DescribeBankAsync(Player player, Guid accountId)
    {
        var connection = await CustomDbHelper.TryOpenAsync(player.Logger).ConfigureAwait(false);
        if (connection is null)
        {
            return ["O banco de joias está indisponível agora."];
        }

        await using (connection)
        {
            await EnsureBankAsync(connection, null, accountId).ConfigureAwait(false);
            await using var cmd = new NpgsqlCommand(
                "SELECT bless, soul, chaos, life, creation, zen_escrow FROM custom.account_jewel_bank WHERE account_id = @account",
                connection);
            cmd.Parameters.AddWithValue("account", accountId);
            await using var reader = await cmd.ExecuteReaderAsync().ConfigureAwait(false);
            await reader.ReadAsync().ConfigureAwait(false);
            var lines = new List<string>
            {
                "Banco de Joias da conta:",
                $"Bless {reader.GetInt32(0)} | Soul {reader.GetInt32(1)} | Chaos {reader.GetInt32(2)} | Life {reader.GetInt32(3)} | Creation {reader.GetInt32(4)}",
                $"Zen guardado: {reader.GetInt64(5).ToString("N0", CultureInfo.GetCultureInfo("pt-BR"))}",
            };
            lines.AddRange(Help().Skip(1));
            return lines;
        }
    }

    private static async Task<List<string>> DepositAsync(Player player, Guid accountId, string currency, long quantity)
    {
        var inventory = player.Inventory!;
        if (currency == "zen" && (quantity > int.MaxValue || player.Money < quantity))
        {
            return [$"Você não tem {quantity.ToString("N0", CultureInfo.GetCultureInfo("pt-BR"))} Zen no inventário."];
        }

        var jewels = new List<Item>();
        if (currency != "zen")
        {
            var jewel = Jewels.First(j => j.Currency == currency);
            jewels = inventory.Items
                .Where(i => i.Definition is { } d
                            && d.Group == jewel.Group
                            && d.Number == jewel.Number
                            && i.ItemSlot > InventoryConstants.LastEquippableItemSlotIndex
                            && i.ItemSlot < InventoryConstants.FirstStoreItemSlotIndex)
                .Take((int)Math.Min(quantity, int.MaxValue))
                .ToList();
            if (quantity > int.MaxValue || jewels.Count < quantity)
            {
                return [$"Você tem {jewels.Count} {currency} no inventário, mas pediu {quantity}."];
            }
        }

        var connection = await CustomDbHelper.TryOpenAsync(player.Logger).ConfigureAwait(false);
        if (connection is null)
        {
            return ["O banco de joias está indisponível agora."];
        }

        await using (connection)
        {
            await using var transaction = await connection.BeginTransactionAsync().ConfigureAwait(false);
            await EnsureBankAsync(connection, transaction, accountId).ConfigureAwait(false);
            await using (var update = new NpgsqlCommand(
                $"UPDATE custom.account_jewel_bank SET {Column(currency)} = {Column(currency)} + @qty, updated_at = now() WHERE account_id = @account",
                connection,
                transaction))
            {
                update.Parameters.AddWithValue("qty", Amount(currency, quantity));
                update.Parameters.AddWithValue("account", accountId);
                await update.ExecuteNonQueryAsync().ConfigureAwait(false);
            }

            if (currency == "zen")
            {
                player.TryRemoveMoney((int)quantity);
            }
            else
            {
                foreach (var item in jewels)
                {
                    var slot = item.ItemSlot;
                    await inventory.RemoveItemAsync(item).ConfigureAwait(false);
                    await player.PersistenceContext.DeleteAsync(item).ConfigureAwait(false);
                    await player.InvokeViewPlugInAsync<IItemRemovedPlugIn>(p => p.RemoveItemAsync(slot)).ConfigureAwait(false);
                }
            }

            await player.PersistenceContext.SaveChangesAsync().ConfigureAwait(false);
            await transaction.CommitAsync().ConfigureAwait(false);
        }

        if (currency == "zen")
        {
            await player.InvokeViewPlugInAsync<IUpdateMoneyPlugIn>(p => p.UpdateMoneyAsync()).ConfigureAwait(false);
        }

        var result = await DescribeBankAsync(player, accountId).ConfigureAwait(false);
        result.Insert(0, $"Depositado: {FormatPrice(quantity, currency)}.");
        return result;
    }

    private static async Task<List<string>> WithdrawAsync(Player player, Guid accountId, string currency, long quantity)
    {
        var inventory = player.Inventory!;
        var connection = await CustomDbHelper.TryOpenAsync(player.Logger).ConfigureAwait(false);
        if (connection is null)
        {
            return ["O banco de joias está indisponível agora."];
        }

        await using (connection)
        {
            await using var transaction = await connection.BeginTransactionAsync().ConfigureAwait(false);
            await EnsureBankAsync(connection, transaction, accountId).ConfigureAwait(false);
            long balance;
            await using (var read = new NpgsqlCommand(
                $"SELECT {Column(currency)} FROM custom.account_jewel_bank WHERE account_id = @account FOR UPDATE",
                connection,
                transaction))
            {
                read.Parameters.AddWithValue("account", accountId);
                var value = await read.ExecuteScalarAsync().ConfigureAwait(false);
                balance = Convert.ToInt64(value, CultureInfo.InvariantCulture);
            }

            if (balance < quantity)
            {
                await transaction.RollbackAsync().ConfigureAwait(false);
                return [$"Saldo insuficiente: {FormatPrice(balance, currency)} no banco."];
            }

            if (currency == "zen")
            {
                var max = player.GameContext.Configuration.MaximumInventoryMoney;
                if (quantity > int.MaxValue || (long)player.Money + quantity > max)
                {
                    await transaction.RollbackAsync().ConfigureAwait(false);
                    return [$"O Zen ultrapassaria o limite do inventário ({max.ToString("N0", CultureInfo.GetCultureInfo("pt-BR"))})."];
                }

                player.TryAddMoney((int)quantity);
            }
            else
            {
                var jewel = Jewels.First(j => j.Currency == currency);
                var definition = player.GameContext.Configuration.Items.FirstOrDefault(d => d.Group == jewel.Group && d.Number == jewel.Number);
                if (definition is null)
                {
                    await transaction.RollbackAsync().ConfigureAwait(false);
                    return ["Definição da joia não encontrada."];
                }

                var free = inventory.FreeSlots.Count(s => s < InventoryConstants.FirstStoreItemSlotIndex);
                if (quantity > free)
                {
                    await transaction.RollbackAsync().ConfigureAwait(false);
                    return [$"Espaço insuficiente: {free} slots livres, {quantity} necessários."];
                }

                for (var i = 0; i < quantity; i++)
                {
                    var item = player.PersistenceContext.CreateNew<Item>();
                    item.Definition = definition;
                    item.Durability = 1;
                    if (!await inventory.AddItemAsync(item).ConfigureAwait(false))
                    {
                        await transaction.RollbackAsync().ConfigureAwait(false);
                        return ["Espaço insuficiente no inventário."];
                    }

                    await player.InvokeViewPlugInAsync<IItemAppearPlugIn>(p => p.ItemAppearAsync(item)).ConfigureAwait(false);
                }
            }

            await using (var update = new NpgsqlCommand(
                $"UPDATE custom.account_jewel_bank SET {Column(currency)} = {Column(currency)} - @qty, updated_at = now() WHERE account_id = @account",
                connection,
                transaction))
            {
                update.Parameters.AddWithValue("qty", Amount(currency, quantity));
                update.Parameters.AddWithValue("account", accountId);
                await update.ExecuteNonQueryAsync().ConfigureAwait(false);
            }

            await player.PersistenceContext.SaveChangesAsync().ConfigureAwait(false);
            await transaction.CommitAsync().ConfigureAwait(false);
        }

        if (currency == "zen")
        {
            await player.InvokeViewPlugInAsync<IUpdateMoneyPlugIn>(p => p.UpdateMoneyAsync()).ConfigureAwait(false);
        }

        var result = await DescribeBankAsync(player, accountId).ConfigureAwait(false);
        result.Insert(0, $"Sacado: {FormatPrice(quantity, currency)}.");
        return result;
    }

    private static async Task<List<string>> DescribeMarketAsync(Player player, Guid accountId)
    {
        var connection = await CustomDbHelper.TryOpenAsync(player.Logger).ConfigureAwait(false);
        if (connection is null)
        {
            return ["O mercado está indisponível agora."];
        }

        await using (connection)
        {
            await using var cmd = new NpgsqlCommand(
                """
                SELECT
                  (SELECT count(*) FROM custom.market_listing WHERE status = 'active'),
                  (SELECT count(*) FROM custom.market_listing WHERE status = 'active' AND seller_account_id = @account),
                  (SELECT count(*) FROM custom.market_delivery WHERE recipient_account_id = @account AND claimed_at IS NULL)
                """,
                connection);
            cmd.Parameters.AddWithValue("account", accountId);
            await using var reader = await cmd.ExecuteReaderAsync().ConfigureAwait(false);
            await reader.ReadAsync().ConfigureAwait(false);
            var lines = new List<string>
            {
                $"Mercado MU FORJA: {reader.GetInt64(0)} anúncios ativos ({reader.GetInt64(1)} seus).",
                $"Entregas pendentes para sua conta: {reader.GetInt64(2)} (use /market claim).",
            };
            lines.AddRange(MarketHelp());
            return lines;
        }
    }

    private static async Task<List<string>> ListAsync(Player player, string? query)
    {
        var connection = await CustomDbHelper.TryOpenAsync(player.Logger).ConfigureAwait(false);
        if (connection is null)
        {
            return ["O mercado está indisponível agora."];
        }

        await using (connection)
        {
            await using var cmd = new NpgsqlCommand(
                """
                SELECT id, item_name, item_level, price, currency, seller_character_name, options_summary
                FROM custom.market_listing
                WHERE status = 'active' AND (@q = '' OR item_name ILIKE '%' || @q || '%')
                ORDER BY created_at DESC
                LIMIT 8
                """,
                connection);
            cmd.Parameters.AddWithValue("q", query ?? string.Empty);
            await using var reader = await cmd.ExecuteReaderAsync().ConfigureAwait(false);
            var lines = new List<string>();
            while (await reader.ReadAsync().ConfigureAwait(false))
            {
                var level = reader.GetInt16(2);
                var name = level > 0 ? $"{reader.GetString(1)} +{level}" : reader.GetString(1);
                lines.Add($"#{reader.GetInt64(0)} {name} - {FormatPrice(reader.GetInt64(3), reader.GetString(4))} - {reader.GetString(5)} ({reader.GetString(6)})");
            }

            if (lines.Count == 0)
            {
                lines.Add("Nenhum anúncio ativo encontrado.");
            }

            return lines;
        }
    }

    private static async Task<List<string>> BuyAsync(Player player, Guid buyerAccountId, string buyerName, long listingId)
    {
        var connection = await CustomDbHelper.TryOpenAsync(player.Logger).ConfigureAwait(false);
        if (connection is null)
        {
            return ["O mercado está indisponível agora."];
        }

        await using (connection)
        {
            await using var transaction = await connection.BeginTransactionAsync().ConfigureAwait(false);
            Guid sellerId;
            string currency;
            long price;
            string itemName;
            short itemLevel;
            string itemJson;
            await using (var select = new NpgsqlCommand(
                "SELECT seller_account_id, currency, price, item_name, item_level, item_json::text FROM custom.market_listing WHERE id = @id AND status = 'active' FOR UPDATE",
                connection,
                transaction))
            {
                select.Parameters.AddWithValue("id", listingId);
                await using var reader = await select.ExecuteReaderAsync().ConfigureAwait(false);
                if (!await reader.ReadAsync().ConfigureAwait(false))
                {
                    await reader.CloseAsync().ConfigureAwait(false);
                    await transaction.RollbackAsync().ConfigureAwait(false);
                    return [$"O anúncio #{listingId} não está mais disponível."];
                }

                sellerId = reader.GetGuid(0);
                currency = reader.GetString(1);
                price = reader.GetInt64(2);
                itemName = reader.GetString(3);
                itemLevel = reader.GetInt16(4);
                itemJson = reader.GetString(5);
            }

            if (sellerId == buyerAccountId)
            {
                await transaction.RollbackAsync().ConfigureAwait(false);
                return ["Você não pode comprar o seu próprio anúncio. Use /market cancel " + listingId.ToString(CultureInfo.InvariantCulture) + "."];
            }

            await EnsureBankAsync(connection, transaction, buyerAccountId).ConfigureAwait(false);
            await EnsureBankAsync(connection, transaction, sellerId).ConfigureAwait(false);

            // Lock both bank rows in a stable order to avoid deadlocks between concurrent trades.
            var first = buyerAccountId.CompareTo(sellerId) < 0 ? buyerAccountId : sellerId;
            var second = first == buyerAccountId ? sellerId : buyerAccountId;
            await using (var lockRows = new NpgsqlCommand(
                "SELECT account_id FROM custom.account_jewel_bank WHERE account_id IN (@a, @b) ORDER BY account_id FOR UPDATE",
                connection,
                transaction))
            {
                lockRows.Parameters.AddWithValue("a", first);
                lockRows.Parameters.AddWithValue("b", second);
                await lockRows.ExecuteNonQueryAsync().ConfigureAwait(false);
            }

            var column = Column(currency);
            await using (var debit = new NpgsqlCommand(
                $"UPDATE custom.account_jewel_bank SET {column} = {column} - @price, updated_at = now() WHERE account_id = @buyer AND {column} >= @price",
                connection,
                transaction))
            {
                debit.Parameters.AddWithValue("price", Amount(currency, price));
                debit.Parameters.AddWithValue("buyer", buyerAccountId);
                if (await debit.ExecuteNonQueryAsync().ConfigureAwait(false) != 1)
                {
                    await transaction.RollbackAsync().ConfigureAwait(false);
                    return [$"Saldo insuficiente no Banco de Joias: precisa de {FormatPrice(price, currency)}. Deposite com /jbank deposit."];
                }
            }

            await using (var credit = new NpgsqlCommand(
                $"UPDATE custom.account_jewel_bank SET {column} = {column} + @price, updated_at = now() WHERE account_id = @seller",
                connection,
                transaction))
            {
                credit.Parameters.AddWithValue("price", Amount(currency, price));
                credit.Parameters.AddWithValue("seller", sellerId);
                await credit.ExecuteNonQueryAsync().ConfigureAwait(false);
            }

            await using (var sold = new NpgsqlCommand(
                "UPDATE custom.market_listing SET status = 'sold', buyer_account_id = @buyer, buyer_character_name = @name, sold_at = now() WHERE id = @id AND status = 'active'",
                connection,
                transaction))
            {
                sold.Parameters.AddWithValue("buyer", buyerAccountId);
                sold.Parameters.AddWithValue("name", buyerName);
                sold.Parameters.AddWithValue("id", listingId);
                if (await sold.ExecuteNonQueryAsync().ConfigureAwait(false) != 1)
                {
                    await transaction.RollbackAsync().ConfigureAwait(false);
                    return [$"O anúncio #{listingId} não está mais disponível."];
                }
            }

            await InsertDeliveryAsync(connection, transaction, buyerAccountId, listingId, "purchase", itemName, itemJson).ConfigureAwait(false);
            await transaction.CommitAsync().ConfigureAwait(false);
            var label = itemLevel > 0 ? $"{itemName} +{itemLevel}" : itemName;
            return [$"Compra concluída: {label} por {FormatPrice(price, currency)}.", "Use /market claim para receber o item no inventário."];
        }
    }

    private static async Task<List<string>> CancelAsync(Player player, Guid accountId, long listingId)
    {
        var connection = await CustomDbHelper.TryOpenAsync(player.Logger).ConfigureAwait(false);
        if (connection is null)
        {
            return ["O mercado está indisponível agora."];
        }

        await using (connection)
        {
            await using var transaction = await connection.BeginTransactionAsync().ConfigureAwait(false);
            string itemName;
            string itemJson;
            await using (var select = new NpgsqlCommand(
                "SELECT item_name, item_json::text FROM custom.market_listing WHERE id = @id AND seller_account_id = @account AND status = 'active' FOR UPDATE",
                connection,
                transaction))
            {
                select.Parameters.AddWithValue("id", listingId);
                select.Parameters.AddWithValue("account", accountId);
                await using var reader = await select.ExecuteReaderAsync().ConfigureAwait(false);
                if (!await reader.ReadAsync().ConfigureAwait(false))
                {
                    await reader.CloseAsync().ConfigureAwait(false);
                    await transaction.RollbackAsync().ConfigureAwait(false);
                    return [$"O anúncio #{listingId} não é seu ou não está ativo."];
                }

                itemName = reader.GetString(0);
                itemJson = reader.GetString(1);
            }

            await using (var cancel = new NpgsqlCommand(
                "UPDATE custom.market_listing SET status = 'cancelled' WHERE id = @id AND status = 'active'",
                connection,
                transaction))
            {
                cancel.Parameters.AddWithValue("id", listingId);
                await cancel.ExecuteNonQueryAsync().ConfigureAwait(false);
            }

            await InsertDeliveryAsync(connection, transaction, accountId, listingId, "cancel", itemName, itemJson).ConfigureAwait(false);
            await transaction.CommitAsync().ConfigureAwait(false);
            return [$"Anúncio #{listingId} cancelado. Use /market claim para receber {itemName} de volta."];
        }
    }

    private static async Task InsertDeliveryAsync(NpgsqlConnection connection, NpgsqlTransaction transaction, Guid recipient, long listingId, string reason, string itemName, string itemJson)
    {
        await using var cmd = new NpgsqlCommand(
            """
            INSERT INTO custom.market_delivery (recipient_account_id, source_listing_id, reason, item_name, item_json)
            VALUES (@recipient, @listing, @reason, @name, @json::jsonb)
            """,
            connection,
            transaction);
        cmd.Parameters.AddWithValue("recipient", recipient);
        cmd.Parameters.AddWithValue("listing", listingId);
        cmd.Parameters.AddWithValue("reason", reason);
        cmd.Parameters.AddWithValue("name", itemName);
        cmd.Parameters.AddWithValue("json", itemJson);
        await cmd.ExecuteNonQueryAsync().ConfigureAwait(false);
    }

    private static async Task<List<string>> ClaimAsync(Player player, Guid accountId)
    {
        if (player.Inventory is null)
        {
            return ["Inventário indisponível."];
        }

        var connection = await CustomDbHelper.TryOpenAsync(player.Logger).ConfigureAwait(false);
        if (connection is null)
        {
            return ["O mercado está indisponível agora."];
        }

        var lines = new List<string>();
        var delivered = 0;
        await using (connection)
        {
            await using var transaction = await connection.BeginTransactionAsync().ConfigureAwait(false);
            var pending = new List<(long Id, string Name, string Json)>();
            await using (var select = new NpgsqlCommand(
                "SELECT id, item_name, item_json::text FROM custom.market_delivery WHERE recipient_account_id = @account AND claimed_at IS NULL ORDER BY id FOR UPDATE",
                connection,
                transaction))
            {
                select.Parameters.AddWithValue("account", accountId);
                await using var reader = await select.ExecuteReaderAsync().ConfigureAwait(false);
                while (await reader.ReadAsync().ConfigureAwait(false))
                {
                    pending.Add((reader.GetInt64(0), reader.GetString(1), reader.GetString(2)));
                }
            }

            if (pending.Count == 0)
            {
                await transaction.RollbackAsync().ConfigureAwait(false);
                return ["Você não tem entregas pendentes no mercado."];
            }

            foreach (var delivery in pending)
            {
                var snapshot = MarketplaceItemCodec.FromJson(delivery.Json);
                var item = snapshot is null ? null : MarketplaceItemCodec.Restore(player, snapshot);
                if (item is null)
                {
                    lines.Add($"Não foi possível reconstruir {delivery.Name} (entrega #{delivery.Id}).");
                    continue;
                }

                if (player.Inventory.CheckInvSpace(item) is not { } slot)
                {
                    await player.PersistenceContext.DeleteAsync(item).ConfigureAwait(false);
                    lines.Add($"Sem espaço no inventário para {delivery.Name}. Libere espaço e use /market claim de novo.");
                    break;
                }

                item.ItemSlot = slot;
                if (!await player.Inventory.AddItemAsync(slot, item).ConfigureAwait(false))
                {
                    await player.PersistenceContext.DeleteAsync(item).ConfigureAwait(false);
                    lines.Add($"Sem espaço no inventário para {delivery.Name}.");
                    break;
                }

                await using (var mark = new NpgsqlCommand(
                    "UPDATE custom.market_delivery SET claimed_at = now() WHERE id = @id AND claimed_at IS NULL",
                    connection,
                    transaction))
                {
                    mark.Parameters.AddWithValue("id", delivery.Id);
                    await mark.ExecuteNonQueryAsync().ConfigureAwait(false);
                }

                await player.InvokeViewPlugInAsync<IItemAppearPlugIn>(p => p.ItemAppearAsync(item)).ConfigureAwait(false);
                delivered++;
                var label = item.Level > 0 ? $"{delivery.Name} +{item.Level}" : delivery.Name;
                lines.Add($"Recebido: {label}.");
            }

            await player.PersistenceContext.SaveChangesAsync().ConfigureAwait(false);
            await transaction.CommitAsync().ConfigureAwait(false);
        }

        lines.Insert(0, $"{delivered} entrega(s) recebida(s).");
        return lines;
    }
}
