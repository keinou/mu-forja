// <copyright file="PassiveTreeService.cs" company="MUnique">
// Licensed under the MIT License. See LICENSE file in the project root for full license information.
// </copyright>

namespace MUnique.OpenMU.GameLogic.PlugIns.CustomFeatures;

using System.Collections.Concurrent;
using System.Runtime.CompilerServices;
using System.Threading;
using Microsoft.Extensions.Logging;
using MUnique.OpenMU.AttributeSystem;
using MUnique.OpenMU.GameLogic.Attributes;
using Npgsql;

/// <summary>
/// Database-backed service for the Forge Passive Skill Tree (Árvore Passiva da Forja).
/// </summary>
public static class PassiveTreeService
{
    private const byte JewelOfCreationGroup = 14;
    private const short JewelOfCreationNumber = 22;

    private static readonly ConditionalWeakTable<Player, PassiveTreeCombatProfile> Profiles = new();
    private static readonly SemaphoreSlim CatalogLock = new(1, 1);
    private static readonly ConcurrentDictionary<Guid, SemaphoreSlim> CharacterLocks = new();

    private static async Task LockCharacterStateForUpdateAsync(NpgsqlConnection connection, NpgsqlTransaction transaction, Guid characterId)
    {
        await using (var ensure = new NpgsqlCommand(
            "INSERT INTO custom.character_passive_state (character_id) VALUES (@c) ON CONFLICT (character_id) DO NOTHING",
            connection,
            transaction))
        {
            ensure.Parameters.AddWithValue("c", characterId);
            await ensure.ExecuteNonQueryAsync().ConfigureAwait(false);
        }

        await using (var lockCmd = new NpgsqlCommand(
            "SELECT character_id FROM custom.character_passive_state WHERE character_id = @c FOR UPDATE",
            connection,
            transaction))
        {
            lockCmd.Parameters.AddWithValue("c", characterId);
            await lockCmd.ExecuteScalarAsync().ConfigureAwait(false);
        }
    }
    private static volatile PassiveTreeCatalog? _catalog;

    /// <summary>
    /// Gets the cached combat profile for a player, or <see cref="PassiveTreeCombatProfile.Empty"/>.
    /// </summary>
    /// <param name="player">The player.</param>
    /// <returns>The combat profile.</returns>
    public static PassiveTreeCombatProfile GetCombatProfile(Player? player)
    {
        if (player is null)
        {
            return PassiveTreeCombatProfile.Empty;
        }

        return Profiles.TryGetValue(player, out var profile) ? profile : PassiveTreeCombatProfile.Empty;
    }

    /// <summary>
    /// Checks whether a player has a specific keystone active.
    /// </summary>
    /// <param name="player">The player.</param>
    /// <param name="keystone">The keystone flag.</param>
    /// <returns>True if active.</returns>
    public static bool HasKeystone(Player? player, PassiveKeystones keystone)
    {
        return GetCombatProfile(player).Keystones.HasFlag(keystone);
    }

    /// <summary>
    /// Loads the passive tree catalog from PostgreSQL once and caches it.
    /// </summary>
    /// <param name="logger">Logger.</param>
    /// <returns>The catalog, or null if DB is unavailable.</returns>
    internal static async Task<PassiveTreeCatalog?> GetCatalogAsync(ILogger logger)
    {
        if (_catalog is { } existing)
        {
            return existing;
        }

        await CatalogLock.WaitAsync().ConfigureAwait(false);
        try
        {
            if (_catalog is { } cached)
            {
                return cached;
            }

            var connection = await CustomDbHelper.TryOpenAsync(logger).ConfigureAwait(false);
            if (connection is null)
            {
                return null;
            }

            await using (connection)
            {
                var effectsByNode = new Dictionary<short, List<PassiveTreeEffect>>();
                await using (var efCmd = new NpgsqlCommand(
                    "SELECT node_id, stat_key, value, aggregate, pvp_factor FROM custom.passive_tree_effect",
                    connection))
                await using (var efReader = await efCmd.ExecuteReaderAsync().ConfigureAwait(false))
                {
                    while (await efReader.ReadAsync().ConfigureAwait(false))
                    {
                        var nid = efReader.GetInt16(0);
                        if (!effectsByNode.TryGetValue(nid, out var list))
                        {
                            list = new List<PassiveTreeEffect>();
                            effectsByNode[nid] = list;
                        }

                        list.Add(new PassiveTreeEffect(
                            efReader.GetString(1),
                            efReader.GetFloat(2),
                            efReader.GetString(3),
                            efReader.GetFloat(4)));
                    }
                }

                var nodes = new List<PassiveTreeNode>();
                await using (var nodeCmd = new NpgsqlCommand(
                    "SELECT node_id, code, kind, name, region, class_start, x, y, description, enabled FROM custom.passive_tree_node ORDER BY node_id",
                    connection))
                await using (var reader = await nodeCmd.ExecuteReaderAsync().ConfigureAwait(false))
                {
                    while (await reader.ReadAsync().ConfigureAwait(false))
                    {
                        var nid = reader.GetInt16(0);
                        effectsByNode.TryGetValue(nid, out var efs);
                        nodes.Add(new PassiveTreeNode(
                            nid,
                            reader.GetString(1),
                            reader.GetString(2),
                            reader.GetString(3),
                            reader.GetString(4),
                            await reader.IsDBNullAsync(5).ConfigureAwait(false) ? null : reader.GetString(5),
                            reader.GetFloat(6),
                            reader.GetFloat(7),
                            reader.GetString(8),
                            reader.GetBoolean(9),
                            efs ?? (IReadOnlyList<PassiveTreeEffect>)Array.Empty<PassiveTreeEffect>()));
                    }
                }

                var edges = new List<(short, short)>();
                await using (var edgeCmd = new NpgsqlCommand(
                    "SELECT node_a, node_b FROM custom.passive_tree_edge",
                    connection))
                await using (var edgeReader = await edgeCmd.ExecuteReaderAsync().ConfigureAwait(false))
                {
                    while (await edgeReader.ReadAsync().ConfigureAwait(false))
                    {
                        edges.Add((edgeReader.GetInt16(0), edgeReader.GetInt16(1)));
                    }
                }

                var catalog = new PassiveTreeCatalog(nodes, edges);
                _catalog = catalog;
                logger.LogInformation("Loaded Passive Tree catalog: {NodeCount} nodes, {EdgeCount} edges.", nodes.Count, edges.Count);
                return catalog;
            }
        }
        catch (Exception ex)
        {
            CustomDbHelper.LogFailure(logger, ex, "passive-tree-catalog");
            return null;
        }
        finally
        {
            CatalogLock.Release();
        }
    }

    /// <summary>
    /// Applies all allocated passive tree bonuses to <paramref name="player"/> and sends state telemetry.
    /// </summary>
    /// <param name="player">The player.</param>
    /// <param name="sendState">Whether to push @@PT|ST|... to the client.</param>
    /// <returns>A task.</returns>
    public static async Task ApplyBonusesAsync(Player player, bool sendState = true)
    {
        if (player.SelectedCharacter is not { } character || player.Attributes is null)
        {
            return;
        }

        var catalog = await GetCatalogAsync(player.Logger).ConfigureAwait(false);
        if (catalog is null || catalog.Nodes.Count == 0)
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
                var allocated = await LoadAllocatedAsync(connection, character.Id).ConfigureAwait(false);
                var profile = PassiveTreeLogic.BuildCombatProfile(catalog, allocated);
                Profiles.AddOrUpdate(player, profile);
                ApplyProfileToAttributes(player, profile);

                if (sendState)
                {
                    var state = await LoadStateRowAsync(connection, character.Id).ConfigureAwait(false);
                    var pets = await LoadUnlockedPetsAsync(connection, character.Id).ConfigureAwait(false);
                    await SendStateMessageAsync(player, catalog, allocated, pets, state.LaunchRefundUsed).ConfigureAwait(false);
                }
            }
        }
        catch (Exception ex)
        {
            CustomDbHelper.LogFailure(player.Logger, ex, "passive-tree-apply");
        }
    }

    /// <summary>
    /// Pushes the current @@PT|ST|... state message to the client.
    /// </summary>
    /// <param name="player">The player.</param>
    /// <returns>A task.</returns>
    public static async Task SendStateAsync(Player player)
    {
        if (player.SelectedCharacter is not { } character || player.Attributes is null)
        {
            return;
        }

        var catalog = await GetCatalogAsync(player.Logger).ConfigureAwait(false);
        if (catalog is null || catalog.Nodes.Count == 0)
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
                var allocated = await LoadAllocatedAsync(connection, character.Id).ConfigureAwait(false);
                var state = await LoadStateRowAsync(connection, character.Id).ConfigureAwait(false);
                var pets = await LoadUnlockedPetsAsync(connection, character.Id).ConfigureAwait(false);
                await SendStateMessageAsync(player, catalog, allocated, pets, state.LaunchRefundUsed).ConfigureAwait(false);
            }
        }
        catch (Exception ex)
        {
            CustomDbHelper.LogFailure(player.Logger, ex, "passive-tree-send-state");
        }
    }

    /// <summary>
    /// Allocates one node for <paramref name="player"/>.
    /// </summary>
    /// <param name="player">The player.</param>
    /// <param name="nodeId">Node id to allocate.</param>
    /// <returns>Human-readable feedback line (null when silent protocol handled it).</returns>
    internal static async Task<string?> AllocateAsync(Player player, short nodeId)
    {
        if (player.SelectedCharacter is not { } character || player.Attributes is null)
        {
            return "Entre no mundo com um personagem primeiro.";
        }

        var catalog = await GetCatalogAsync(player.Logger).ConfigureAwait(false);
        if (catalog is null)
        {
            await SendErrorAsync(player, "INDISPONIVEL").ConfigureAwait(false);
            return "Árvore Passiva indisponível no momento.";
        }

        if (player.CurrentMiniGame is not null)
        {
            await SendErrorAsync(player, "FORA_DA_ZONA_SEGURA").ConfigureAwait(false);
            return "Não é possível alterar a Árvore Passiva dentro de Dungeon ou evento.";
        }

        var connection = await CustomDbHelper.TryOpenAsync(player.Logger).ConfigureAwait(false);
        if (connection is null)
        {
            await SendErrorAsync(player, "INDISPONIVEL").ConfigureAwait(false);
            return "Árvore Passiva indisponível no momento.";
        }

        var charLock = CharacterLocks.GetOrAdd(character.Id, _ => new SemaphoreSlim(1, 1));
        await charLock.WaitAsync().ConfigureAwait(false);
        try
        {
            await using (connection)
            {
                await using var transaction = await connection.BeginTransactionAsync().ConfigureAwait(false);
                await LockCharacterStateForUpdateAsync(connection, transaction, character.Id).ConfigureAwait(false);

                var allocated = await LoadAllocatedAsync(connection, character.Id).ConfigureAwait(false);
                var pets = await LoadUnlockedPetsAsync(connection, character.Id).ConfigureAwait(false);
                var resets = (int)player.Attributes[Stats.Resets];
                var masterLevel = (int)player.Attributes[Stats.MasterLevel];
                var totalPoints = PassiveTreeLogic.ComputeTotalPoints(resets, masterLevel, pets);
                var classCode = GetClassCode(player);

                if (!PassiveTreeLogic.CanAllocate(catalog, classCode, allocated, nodeId, totalPoints, out var err))
                {
                    await transaction.RollbackAsync().ConfigureAwait(false);
                    await SendErrorAsync(player, err).ConfigureAwait(false);
                    return FormatError(err);
                }

                await using (var insert = new NpgsqlCommand(
                    "INSERT INTO custom.character_passive_node (character_id, node_id) VALUES (@c, @n) ON CONFLICT DO NOTHING",
                    connection,
                    transaction))
                {
                    insert.Parameters.AddWithValue("c", character.Id);
                    insert.Parameters.AddWithValue("n", nodeId);
                    await insert.ExecuteNonQueryAsync().ConfigureAwait(false);
                }

                await transaction.CommitAsync().ConfigureAwait(false);

                allocated.Add(nodeId);
                var profile = PassiveTreeLogic.BuildCombatProfile(catalog, allocated);
                Profiles.AddOrUpdate(player, profile);
                ApplyProfileToAttributes(player, profile);

                var state = await LoadStateRowAsync(connection, character.Id).ConfigureAwait(false);
                await SendProtocolAsync(player, $"@@PT|OK|alocar|{nodeId}|{allocated.Count}").ConfigureAwait(false);
                await SendStateMessageAsync(player, catalog, allocated, pets, state.LaunchRefundUsed).ConfigureAwait(false);
                var node = catalog.Nodes[nodeId];
                return $"[Árvore] Nó alocado: {node.Name} ({node.Description}). Pontos: {allocated.Count}/{totalPoints}.";
            }
        }
        catch (Exception ex)
        {
            CustomDbHelper.LogFailure(player.Logger, ex, "passive-tree-allocate");
            await SendErrorAsync(player, "ERRO").ConfigureAwait(false);
            return "Não foi possível alocar o nó agora.";
        }
    }

    /// <summary>
    /// Removes one allocated node for Zen (partial respec).
    /// </summary>
    /// <param name="player">The player.</param>
    /// <param name="nodeId">Node id to remove.</param>
    /// <returns>Feedback line.</returns>
    internal static async Task<string?> DeallocateAsync(Player player, short nodeId)
    {
        if (player.SelectedCharacter is not { } character || player.Attributes is null)
        {
            return "Entre no mundo com um personagem primeiro.";
        }

        if (!IsSafeForRespec(player, out var safetyErr))
        {
            await SendErrorAsync(player, safetyErr).ConfigureAwait(false);
            return FormatError(safetyErr);
        }

        var catalog = await GetCatalogAsync(player.Logger).ConfigureAwait(false);
        if (catalog is null)
        {
            await SendErrorAsync(player, "INDISPONIVEL").ConfigureAwait(false);
            return "Árvore Passiva indisponível no momento.";
        }

        var connection = await CustomDbHelper.TryOpenAsync(player.Logger).ConfigureAwait(false);
        if (connection is null)
        {
            await SendErrorAsync(player, "INDISPONIVEL").ConfigureAwait(false);
            return "Árvore Passiva indisponível no momento.";
        }

        var charLock = CharacterLocks.GetOrAdd(character.Id, _ => new SemaphoreSlim(1, 1));
        await charLock.WaitAsync().ConfigureAwait(false);
        try
        {
            await using (connection)
            {
                await using var transaction = await connection.BeginTransactionAsync().ConfigureAwait(false);
                await LockCharacterStateForUpdateAsync(connection, transaction, character.Id).ConfigureAwait(false);
                var allocated = await LoadAllocatedAsync(connection, character.Id).ConfigureAwait(false);
                var classCode = GetClassCode(player);
                if (!PassiveTreeLogic.CanDeallocate(catalog, classCode, allocated, nodeId, out var err))
                {
                    await SendErrorAsync(player, err).ConfigureAwait(false);
                    return FormatError(err);
                }

                var resets = (int)player.Attributes[Stats.Resets];
                var costZen = PassiveTreeLogic.ComputeSingleRespecZen(resets);
                if (player.Money < costZen || !player.TryRemoveMoney(costZen))
                {
                    await SendErrorAsync(player, "SEM_CUSTO").ConfigureAwait(false);
                    return $"[Árvore] Zen insuficiente para remover este nó (custa {costZen:N0} Zen).";
                }

                await using (var del = new NpgsqlCommand(
                    "DELETE FROM custom.character_passive_node WHERE character_id = @c AND node_id = @n",
                    connection))
                {
                    del.Parameters.AddWithValue("c", character.Id);
                    del.Parameters.AddWithValue("n", nodeId);
                    await del.ExecuteNonQueryAsync().ConfigureAwait(false);
                }
                await transaction.CommitAsync().ConfigureAwait(false);

                allocated.Remove(nodeId);
                var profile = PassiveTreeLogic.BuildCombatProfile(catalog, allocated);
                Profiles.AddOrUpdate(player, profile);
                ApplyProfileToAttributes(player, profile);

                var state = await LoadStateRowAsync(connection, character.Id).ConfigureAwait(false);
                var pets = await LoadUnlockedPetsAsync(connection, character.Id).ConfigureAwait(false);
                await SendProtocolAsync(player, $"@@PT|OK|remover|{nodeId}|{allocated.Count}").ConfigureAwait(false);
                await SendStateMessageAsync(player, catalog, allocated, pets, state.LaunchRefundUsed).ConfigureAwait(false);
                var node = catalog.Nodes[nodeId];
                return $"[Árvore] Nó removido: {node.Name} (-{costZen:N0} Zen).";
            }
        }
        catch (Exception ex)
        {
            CustomDbHelper.LogFailure(player.Logger, ex, "passive-tree-deallocate");
            await SendErrorAsync(player, "ERRO").ConfigureAwait(false);
            return "Não foi possível remover o nó agora.";
        }
    }

    /// <summary>
    /// Resets all allocated nodes for 1 Jewel of Creation + Zen (or free launch refund once).
    /// </summary>
    /// <param name="player">The player.</param>
    /// <returns>Feedback line.</returns>
    internal static async Task<string?> FullRespecAsync(Player player)
    {
        if (player.SelectedCharacter is not { } character || player.Attributes is null)
        {
            return "Entre no mundo com um personagem primeiro.";
        }

        if (!IsSafeForRespec(player, out var safetyErr))
        {
            await SendErrorAsync(player, safetyErr).ConfigureAwait(false);
            return FormatError(safetyErr);
        }

        var catalog = await GetCatalogAsync(player.Logger).ConfigureAwait(false);
        if (catalog is null)
        {
            await SendErrorAsync(player, "INDISPONIVEL").ConfigureAwait(false);
            return "Árvore Passiva indisponível no momento.";
        }

        var connection = await CustomDbHelper.TryOpenAsync(player.Logger).ConfigureAwait(false);
        if (connection is null)
        {
            await SendErrorAsync(player, "INDISPONIVEL").ConfigureAwait(false);
            return "Árvore Passiva indisponível no momento.";
        }

        var charLock = CharacterLocks.GetOrAdd(character.Id, _ => new SemaphoreSlim(1, 1));
        await charLock.WaitAsync().ConfigureAwait(false);
        try
        {
            await using (connection)
            {
                await using var transaction = await connection.BeginTransactionAsync().ConfigureAwait(false);
                await LockCharacterStateForUpdateAsync(connection, transaction, character.Id).ConfigureAwait(false);
                var allocated = await LoadAllocatedAsync(connection, character.Id).ConfigureAwait(false);
                if (allocated.Count == 0)
                {
                    await SendErrorAsync(player, "ARVORE_VAZIA").ConfigureAwait(false);
                    return "[Árvore] Nenhum nó alocado para resetar.";
                }

                var state = await LoadStateRowAsync(connection, character.Id).ConfigureAwait(false);
                var today = DateOnly.FromDateTime(DateTime.UtcNow);
                var respecsToday = state.RespecDay == today ? state.RespecsToday : 0;
                if (respecsToday >= PassiveTreeLogic.MaxFullRespecsPerDay)
                {
                    await SendErrorAsync(player, "LIMITE_DIARIO").ConfigureAwait(false);
                    return $"[Árvore] Limite de {PassiveTreeLogic.MaxFullRespecsPerDay} respecs completos por dia atingido.";
                }

                if (state.LastChangeAt is { } last && (DateTime.UtcNow - last).TotalSeconds < PassiveTreeLogic.RespecCooldownSeconds)
                {
                    await SendErrorAsync(player, "COOLDOWN").ConfigureAwait(false);
                    return "[Árvore] Aguarde alguns segundos antes de outro respec.";
                }

                var usedFree = !state.LaunchRefundUsed;
                if (!usedFree)
                {
                    var resets = (int)player.Attributes[Stats.Resets];
                    var costZen = PassiveTreeLogic.ComputeFullRespecZen(resets);
                    var creation = player.Inventory?.Items.FirstOrDefault(
                        item => item.Definition is { Group: JewelOfCreationGroup, Number: JewelOfCreationNumber });

                    if (creation is null)
                    {
                        await SendErrorAsync(player, "SEM_CUSTO").ConfigureAwait(false);
                        return $"[Árvore] Respec completo requer 1 Jewel of Creation + {costZen:N0} Zen.";
                    }

                    if (player.Money < costZen || !player.TryRemoveMoney(costZen))
                    {
                        await SendErrorAsync(player, "SEM_CUSTO").ConfigureAwait(false);
                        return $"[Árvore] Zen insuficiente para respec completo (requer 1 Jewel of Creation + {costZen:N0} Zen).";
                    }

                    await player.DestroyInventoryItemAsync(creation).ConfigureAwait(false);
                }

                await using (var del = new NpgsqlCommand(
                    "DELETE FROM custom.character_passive_node WHERE character_id = @c",
                    connection))
                {
                    del.Parameters.AddWithValue("c", character.Id);
                    await del.ExecuteNonQueryAsync().ConfigureAwait(false);
                }

                await using (var upsert = new NpgsqlCommand(
                    """
                    INSERT INTO custom.character_passive_state (character_id, full_respecs, respecs_today, respec_day, launch_refund_used, last_change_at)
                    VALUES (@c, 1, 1, @day, true, now())
                    ON CONFLICT (character_id) DO UPDATE
                    SET full_respecs = custom.character_passive_state.full_respecs + 1,
                        respecs_today = CASE WHEN custom.character_passive_state.respec_day = @day THEN custom.character_passive_state.respecs_today + 1 ELSE 1 END,
                        respec_day = @day,
                        launch_refund_used = true,
                        last_change_at = now()
                    """,
                    connection))
                {
                    upsert.Parameters.AddWithValue("c", character.Id);
                    upsert.Parameters.AddWithValue("day", today);
                    await upsert.ExecuteNonQueryAsync().ConfigureAwait(false);
                }
                await transaction.CommitAsync().ConfigureAwait(false);

                allocated.Clear();
                Profiles.AddOrUpdate(player, PassiveTreeCombatProfile.Empty);
                CustomAttributeBonus.Replace(player, "passive-tree", Array.Empty<(IElement, AttributeDefinition)>());

                var pets = await LoadUnlockedPetsAsync(connection, character.Id).ConfigureAwait(false);
                await SendProtocolAsync(player, "@@PT|OK|respec|0|0").ConfigureAwait(false);
                await SendStateMessageAsync(player, catalog, allocated, pets, true).ConfigureAwait(false);
                return usedFree
                    ? "[Árvore] Respec completo gratuito de lançamento realizado! Todos os pontos foram devolvidos."
                    : "[Árvore] Respec completo realizado! Todos os pontos foram devolvidos.";
            }
        }
        catch (Exception ex)
        {
            CustomDbHelper.LogFailure(player.Logger, ex, "passive-tree-respec");
            await SendErrorAsync(player, "ERRO").ConfigureAwait(false);
            return "Não foi possível realizar o respec completo agora.";
        }
    }

    /// <summary>
    /// Builds a text summary for <c>/arvore info</c>.
    /// </summary>
    /// <param name="player">The player.</param>
    /// <returns>Summary lines.</returns>
    internal static async Task<IReadOnlyList<string>> DescribeAsync(Player player)
    {
        if (player.SelectedCharacter is not { } character || player.Attributes is null)
        {
            return ["Entre no mundo com um personagem para consultar a Árvore Passiva."];
        }

        var catalog = await GetCatalogAsync(player.Logger).ConfigureAwait(false);
        var connection = await CustomDbHelper.TryOpenAsync(player.Logger).ConfigureAwait(false);
        if (catalog is null || connection is null)
        {
            return ["Árvore Passiva indisponível no momento."];
        }

        var charLock = CharacterLocks.GetOrAdd(character.Id, _ => new SemaphoreSlim(1, 1));
        await charLock.WaitAsync().ConfigureAwait(false);
        try
        {
            await using (connection)
            {
                await using var transaction = await connection.BeginTransactionAsync().ConfigureAwait(false);
                await LockCharacterStateForUpdateAsync(connection, transaction, character.Id).ConfigureAwait(false);
                var allocated = await LoadAllocatedAsync(connection, character.Id).ConfigureAwait(false);
                var pets = await LoadUnlockedPetsAsync(connection, character.Id).ConfigureAwait(false);
                var resets = (int)player.Attributes[Stats.Resets];
                var ml = (int)player.Attributes[Stats.MasterLevel];
                var total = PassiveTreeLogic.ComputeTotalPoints(resets, ml, pets);
                var remaining = Math.Max(0, total - allocated.Count);
                var keystones = allocated
                    .Where(id => catalog.Nodes.TryGetValue(id, out var n) && n.Kind == "keystone")
                    .Select(id => catalog.Nodes[id].Name)
                    .ToList();

                var lines = new List<string>
                {
                    $"[Árvore Passiva] {character.Name} ({GetClassCode(player)}): {allocated.Count}/{total} pontos gastos ({remaining} disponíveis).",
                    $"Fontes: {Math.Min(resets, 100)} Resets + {Math.Min(ml / 10, 20)} Master + {Math.Min(pets / 50, 7)} Bestiário. Atalho: tecla [ ou botão na janela Master (A).",
                };

                if (keystones.Count > 0)
                {
                    lines.Add("Keystones ativas: " + string.Join(", ", keystones) + ".");
                }

                return lines;
            }
        }
        catch (Exception ex)
        {
            CustomDbHelper.LogFailure(player.Logger, ex, "passive-tree-describe");
            return ["Árvore Passiva indisponível no momento."];
        }
    }

    private static bool IsSafeForRespec(Player player, out string errorCode)
    {
        if (player.CurrentMiniGame is not null)
        {
            errorCode = "FORA_DA_ZONA_SEGURA";
            return false;
        }

        if (player.Attributes is null || player.Attributes[Stats.IsInSafezone] <= 0)
        {
            errorCode = "FORA_DA_ZONA_SEGURA";
            return false;
        }

        errorCode = string.Empty;
        return true;
    }

    private static string GetClassCode(Player player)
    {
        var num = player.SelectedCharacter?.CharacterClass?.Number ?? 4;
        return PassiveTreeLogic.MapClassNumberToCode(num);
    }

    private static void ApplyProfileToAttributes(Player player, PassiveTreeCombatProfile p)
    {
        var elements = new List<(IElement Element, AttributeDefinition Attribute)>();

        if (p.Strength != 0) elements.Add((CustomAttributeBonus.AddRaw(p.Strength), Stats.TotalStrength));
        if (p.Agility != 0) elements.Add((CustomAttributeBonus.AddRaw(p.Agility), Stats.TotalAgility));
        if (p.Vitality != 0) elements.Add((CustomAttributeBonus.AddRaw(p.Vitality), Stats.TotalVitality));
        if (p.Energy != 0) elements.Add((CustomAttributeBonus.AddRaw(p.Energy), Stats.TotalEnergy));
        if (p.Leadership != 0) elements.Add((CustomAttributeBonus.AddRaw(p.Leadership), Stats.TotalLeadership));

        if (p.PhysDmgPctPvm != 0)
        {
            var m = Math.Max(0.1f, 1f + p.PhysDmgPctPvm);
            elements.Add((CustomAttributeBonus.Multiply(m), Stats.MinimumPhysBaseDmg));
            elements.Add((CustomAttributeBonus.Multiply(m), Stats.MaximumPhysBaseDmg));
        }

        if (p.WizDmgPctPvm != 0)
        {
            var m = Math.Max(0.1f, 1f + p.WizDmgPctPvm);
            elements.Add((CustomAttributeBonus.Multiply(m), Stats.MinimumWizBaseDmg));
            elements.Add((CustomAttributeBonus.Multiply(m), Stats.MaximumWizBaseDmg));
        }

        if (p.CurseDmgPctPvm != 0)
        {
            var m = Math.Max(0.1f, 1f + p.CurseDmgPctPvm);
            elements.Add((CustomAttributeBonus.Multiply(m), Stats.MinimumCurseBaseDmg));
            elements.Add((CustomAttributeBonus.Multiply(m), Stats.MaximumCurseBaseDmg));
        }

        if (p.AllDmgPct != 0)
        {
            elements.Add((CustomAttributeBonus.Multiply(Math.Max(0.1f, 1f + p.AllDmgPct)), Stats.AttackDamageIncrease));
        }

        if (p.MaxHpPct != 0)
        {
            elements.Add((CustomAttributeBonus.Multiply(Math.Max(0.1f, 1f + p.MaxHpPct)), Stats.MaximumHealth));
        }

        if (p.MaxManaPct != 0)
        {
            elements.Add((CustomAttributeBonus.Multiply(Math.Max(0.1f, 1f + p.MaxManaPct)), Stats.MaximumMana));
        }

        if (p.Keystones.HasFlag(PassiveKeystones.ObsidianBody))
        {
            elements.Add((CustomAttributeBonus.Multiply(0f), Stats.MaximumShield));
        }

        if (p.DefenseFlat != 0) elements.Add((CustomAttributeBonus.AddRaw(p.DefenseFlat), Stats.DefenseBase));
        if (p.DefensePct != 0) elements.Add((CustomAttributeBonus.Multiply(Math.Max(0.1f, 1f + p.DefensePct)), Stats.DefenseBase));
        if (p.DefRateFlat != 0)
        {
            elements.Add((CustomAttributeBonus.AddRaw(p.DefRateFlat), Stats.DefenseRatePvm));
            elements.Add((CustomAttributeBonus.AddRaw(p.DefRateFlat), Stats.DefenseRatePvp));
        }

        if (p.AtkRateFlat != 0)
        {
            elements.Add((CustomAttributeBonus.AddRaw(p.AtkRateFlat), Stats.AttackRatePvm));
            elements.Add((CustomAttributeBonus.AddRaw(p.AtkRateFlat), Stats.AttackRatePvp));
        }

        if (p.AttackSpeedFlat != 0) elements.Add((CustomAttributeBonus.AddRaw(p.AttackSpeedFlat), Stats.AttackSpeed));
        if (p.AttackSpeedPct != 0) elements.Add((CustomAttributeBonus.Multiply(Math.Max(0.1f, 1f + p.AttackSpeedPct)), Stats.AttackSpeed));
        if (p.MagicSpeedFlat != 0) elements.Add((CustomAttributeBonus.AddRaw(p.MagicSpeedFlat), Stats.MagicSpeed));

        if (p.SkillDmgFlat != 0) elements.Add((CustomAttributeBonus.AddRaw(p.SkillDmgFlat), Stats.SkillDamageBonus));
        if (p.CritDmgBonusFlat != 0) elements.Add((CustomAttributeBonus.AddRaw(p.CritDmgBonusFlat), Stats.CriticalDamageBonus));
        if (p.ExcDmgBonusFlat != 0) elements.Add((CustomAttributeBonus.AddRaw(p.ExcDmgBonusFlat), Stats.ExcellentDamageBonus));

        if (p.CritChancePvm > 0) elements.Add((CustomAttributeBonus.AddRaw(p.CritChancePvm), Stats.CriticalDamageChance));
        if (p.ExcChancePvm > 0) elements.Add((CustomAttributeBonus.AddRaw(p.ExcChancePvm), Stats.ExcellentDamageChance));
        if (p.DoubleChancePvm > 0) elements.Add((CustomAttributeBonus.AddRaw(p.DoubleChancePvm), Stats.DoubleDamageChance));
        if (p.IgnoreDefPvm > 0) elements.Add((CustomAttributeBonus.AddRaw(p.IgnoreDefPvm), Stats.DefenseIgnoreChance));

        if (p.ReflectPvm > 0) elements.Add((CustomAttributeBonus.AddRaw(p.ReflectPvm), Stats.DamageReflection));
        if (p.FullReflectPvm > 0) elements.Add((CustomAttributeBonus.AddRaw(p.FullReflectPvm), Stats.FullyReflectDamageAfterHitChance));
        if (p.DmgReducePvm > 0) elements.Add((CustomAttributeBonus.AddRaw(p.DmgReducePvm), Stats.ArmorDamageDecrease));
        if (p.DmgReceiveMult != 0) elements.Add((CustomAttributeBonus.Multiply(Math.Max(0.1f, 1f + p.DmgReceiveMult)), Stats.DamageReceiveDecrement));

        if (p.HpRegenPct != 0) elements.Add((CustomAttributeBonus.AddRaw(p.HpRegenPct), Stats.HealthRecoveryMultiplier));
        if (p.HpOnKillPct != 0) elements.Add((CustomAttributeBonus.AddRaw(p.HpOnKillPct), Stats.HealthAfterMonsterKillMultiplier));
        if (p.ManaRegenPct != 0) elements.Add((CustomAttributeBonus.Multiply(Math.Max(0.1f, 1f + p.ManaRegenPct)), Stats.ManaRecoveryMultiplier));
        if (p.ManaOnKillPct != 0) elements.Add((CustomAttributeBonus.AddRaw(p.ManaOnKillPct), Stats.ManaAfterMonsterKillMultiplier));
        if (p.ManaCostRed != 0) elements.Add((CustomAttributeBonus.AddRaw(p.ManaCostRed), Stats.ManaUsageReduction));

        if (p.SummonHpPct != 0) elements.Add((CustomAttributeBonus.AddRaw(p.SummonHpPct), Stats.SummonedMonsterHealthIncrease));
        if (p.SummonDefPct != 0) elements.Add((CustomAttributeBonus.AddRaw(p.SummonDefPct), Stats.SummonedMonsterDefenseIncrease));
        if (p.RavenDmgPct != 0) elements.Add((CustomAttributeBonus.Multiply(Math.Max(0.1f, 1f + p.RavenDmgPct)), Stats.RavenAttackDamageIncrease));
        if (p.RavenCrit != 0) elements.Add((CustomAttributeBonus.AddRaw(p.RavenCrit), Stats.RavenCriticalDamageChance));
        if (p.RavenExc != 0) elements.Add((CustomAttributeBonus.AddRaw(p.RavenExc), Stats.RavenExcDamageChance));
        if (p.ShieldDefPct != 0) elements.Add((CustomAttributeBonus.AddRaw(p.ShieldDefPct), Stats.BonusDefenseWithShield));

        CustomAttributeBonus.Replace(player, "passive-tree", elements);

        if (p.Keystones.HasFlag(PassiveKeystones.ObsidianBody) && player.Attributes is not null)
        {
            player.Attributes[Stats.CurrentShield] = 0;
        }
    }

    private static async Task SendStateMessageAsync(
        Player player,
        PassiveTreeCatalog catalog,
        HashSet<short> allocated,
        int unlockedPets,
        bool launchRefundUsed)
    {
        if (player.Attributes is null)
        {
            return;
        }

        var classCode = GetClassCode(player);
        var resets = (int)player.Attributes[Stats.Resets];
        var ml = (int)player.Attributes[Stats.MasterLevel];
        var total = PassiveTreeLogic.ComputeTotalPoints(resets, ml, unlockedPets);
        var withStart = new List<short>(allocated.Count + 1);
        withStart.AddRange(allocated);
        if (catalog.ClassStarts.TryGetValue(classCode, out var startId))
        {
            withStart.Add(startId);
        }

        var mask = PassiveTreeLogic.EncodeBitmask(withStart, catalog.MaxNodeId);
        var freeFlag = launchRefundUsed ? 0 : 1;
        var payload = $"@@PT|ST|{classCode}|{total}|{allocated.Count}|{resets}|{ml}|{unlockedPets}|{freeFlag}|{mask}";
        await SendProtocolAsync(player, payload).ConfigureAwait(false);
    }

    private static Task SendErrorAsync(Player player, string code) =>
        SendProtocolAsync(player, $"@@PT|ERR|{code}");

    private static async Task SendProtocolAsync(Player player, string payload)
    {
        await player.ShowBlueMessageAsync(payload).ConfigureAwait(false);
    }

    private static string FormatError(string code) => code switch
    {
        "NAO_LIGADO" => "[Árvore] Só é possível alocar um nó ligado a outro já alocado.",
        "SEM_PONTOS" => "[Árvore] Você não tem pontos disponíveis.",
        "DESCONECTA" => "[Árvore] Não dá para remover este nó: outros nós ficariam desconectados.",
        "FORA_DA_ZONA_SEGURA" => "[Árvore] Respec só é permitido na zona segura (fora de Dungeon/eventos).",
        "SEM_CUSTO" => "[Árvore] Zen ou Jewel of Creation insuficientes.",
        "LIMITE_DIARIO" => "[Árvore] Limite diário de respecs completos atingido.",
        "JA_ALOCADO" => "[Árvore] Este nó já está alocado.",
        "NO_INICIAL" => "[Árvore] O nó inicial da classe não pode ser alterado.",
        "NO_DESABILITADO" => "[Árvore] Este nó está temporariamente indisponível.",
        _ => $"[Árvore] Ação recusada ({code}).",
    };

    private static async Task<HashSet<short>> LoadAllocatedAsync(NpgsqlConnection connection, Guid characterId)
    {
        var set = new HashSet<short>();
        await using var cmd = new NpgsqlCommand(
            "SELECT node_id FROM custom.character_passive_node WHERE character_id = @c",
            connection);
        cmd.Parameters.AddWithValue("c", characterId);
        await using var reader = await cmd.ExecuteReaderAsync().ConfigureAwait(false);
        while (await reader.ReadAsync().ConfigureAwait(false))
        {
            set.Add(reader.GetInt16(0));
        }

        return set;
    }

    private static async Task<int> LoadUnlockedPetsAsync(NpgsqlConnection connection, Guid characterId)
    {
        await using var cmd = new NpgsqlCommand(
            "SELECT count(*) FROM custom.character_bestiary WHERE character_id = @c AND unlocked_at IS NOT NULL",
            connection);
        cmd.Parameters.AddWithValue("c", characterId);
        var result = await cmd.ExecuteScalarAsync().ConfigureAwait(false);
        return result is long l ? (int)l : 0;
    }

    private static async Task<(int RespecsToday, DateOnly? RespecDay, bool LaunchRefundUsed, DateTime? LastChangeAt)> LoadStateRowAsync(
        NpgsqlConnection connection,
        Guid characterId)
    {
        await using var cmd = new NpgsqlCommand(
            "SELECT respecs_today, respec_day, launch_refund_used, last_change_at FROM custom.character_passive_state WHERE character_id = @c",
            connection);
        cmd.Parameters.AddWithValue("c", characterId);
        await using var reader = await cmd.ExecuteReaderAsync().ConfigureAwait(false);
        if (!await reader.ReadAsync().ConfigureAwait(false))
        {
            return (0, null, false, null);
        }

        var todayCount = reader.GetInt32(0);
        DateOnly? day = await reader.IsDBNullAsync(1).ConfigureAwait(false) ? null : await reader.GetFieldValueAsync<DateOnly>(1).ConfigureAwait(false);
        var refundUsed = reader.GetBoolean(2);
        DateTime? last = await reader.IsDBNullAsync(3).ConfigureAwait(false) ? null : reader.GetDateTime(3);
        return (todayCount, day, refundUsed, last);
    }
}
