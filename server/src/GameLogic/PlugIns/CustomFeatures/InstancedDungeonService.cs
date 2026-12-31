// <copyright file="InstancedDungeonService.cs" company="MUnique">
// Licensed under the MIT License. See LICENSE file in the project root for full license information.
// </copyright>

namespace MUnique.OpenMU.GameLogic.PlugIns.CustomFeatures;

using System.Collections.Concurrent;
using System.Diagnostics;
using System.Globalization;
using System.Runtime.InteropServices;
using System.Threading;
using Microsoft.Extensions.Logging;
using MUnique.OpenMU.DataModel;
using MUnique.OpenMU.DataModel.Configuration;
using MUnique.OpenMU.DataModel.Configuration.Items;
using MUnique.OpenMU.DataModel.Entities;
using MUnique.OpenMU.GameLogic.Views;
using MUnique.OpenMU.Interfaces;
using MUnique.OpenMU.GameLogic.Attributes;
using MUnique.OpenMU.GameLogic.NPC;
using MUnique.OpenMU.Persistence;
using MUnique.OpenMU.PlugIns;
using Npgsql;

/// <summary>
/// Manages private instanced dungeon runs (Cripta da Forja, Tiers 1-5) with wave progression,
/// boss encounters, speed ranking persistence, and Jewel Bank rewards.
/// </summary>
public static partial class InstancedDungeonService
{
    public const string DefaultDungeonKey = "cripta_da_forja";
    public const string DefaultDungeonName = "Cripta da Forja";
    private const ushort ArenaMapNumber = 9; // Devil Square 1 (clean enclosed square arena)
    private const ushort ReturnMapNumber = 0; // Lorencia
    private static readonly TimeSpan MaxRunDuration = TimeSpan.FromMinutes(10);

    private static readonly ConcurrentDictionary<Guid, DungeonSession> SessionsById = new();
    private static readonly ConcurrentDictionary<Guid, DungeonSession> PlayerSessions = new();

    /// <summary>The single boss of the Cripta da Forja on every tier.</summary>
    private const ushort UnifiedBossNumber = 18; // Gorgon
    private const string UnifiedBossName = "Lord Gorgon";

    /// <summary>
    /// The same three crypt waves on every tier: skeletons, hounds/bulls/knights, death gorgons and cursed casters.
    /// </summary>
    private static readonly ushort[][] CryptWaves =
    [
        [14, 15, 6], // Skeleton Warrior, Skeleton Archer, Lich
        [5, 8, 10], // Hell Hound, Poison Bull, Dark Knight
        [35, 40, 34], // Death Gorgon, Death Knight, Cursed Wizard
    ];

    // Reset-progression endgame scaling. Wave mobs use WaveHpMultiplier over their base HP;
    // the boss uses an absolute BossHealth. Damage/Defense/Rate multipliers apply to both.
    private static readonly DungeonTierSpec[] Tiers =
    [
        new(1, "Normal", "3–5+ Resets (Solo) · Lv 350+ (Grupo)", 3.5, 450_000, 6.0, 8.0, 2.0, 8, UnifiedBossNumber, UnifiedBossName),
        new(2, "Veterano", "8–10+ Resets (Solo) · 5+ Resets (Grupo)", 8.0, 1_200_000, 13.2, 17.6, 2.6, 10, UnifiedBossNumber, UnifiedBossName),
        new(3, "Pesadelo", "15+ Resets (Solo) · 10+ Resets (Grupo)", 16.0, 2_800_000, 21.0, 28.0, 3.4, 12, UnifiedBossNumber, UnifiedBossName),
        new(4, "Inferno", "22+ Resets (Solo) · 15+ Resets (Grupo)", 30.0, 6_000_000, 30.0, 40.0, 4.4, 14, UnifiedBossNumber, UnifiedBossName),
        new(5, "Mítico", "28–30 Resets (Quase Full) · 22+ Resets (Grupo)", 55.0, 12_000_000, 42.0, 56.0, 5.5, 15, UnifiedBossNumber, UnifiedBossName),
    ];

    /// <summary>
    /// Returns the private dungeon <see cref="GameMap"/> if the player is currently entering or inside one.
    /// </summary>
    public static GameMap? TryGetPlayerDungeonMap(Player player)
    {
        var charId = player.SelectedCharacter?.GetId();
        if (charId is null || charId == Guid.Empty)
        {
            return null;
        }

        if (PlayerSessions.TryGetValue(charId.Value, out var session)
            && !session.IsDisposed
            && !session.Map.IsTornDown
            && player.SelectedCharacter?.CurrentMap?.Number == session.Map.Definition.Number)
        {
            return session.Map;
        }

        return null;
    }

    /// <summary>
    /// Starts a new private instanced dungeon run for a solo player or their party.
    /// </summary>
    public static async ValueTask EnterAsync(Player leader, int tierNumber, bool includeParty)
    {
        if (leader.SelectedCharacter is null || leader.Account is null)
        {
            return;
        }

        if (tierNumber < 1 || tierNumber > Tiers.Length)
        {
            await leader.ShowBlueMessageAsync("[Dungeon] Escolha um Tier entre 1 e 5.").ConfigureAwait(false);
            return;
        }

        if (PlayerSessions.ContainsKey(leader.SelectedCharacter.GetId()))
        {
            await leader.ShowBlueMessageAsync("[Dungeon] Você já está em uma Dungeon. Use /dungeon leave para sair.").ConfigureAwait(false);
            return;
        }

        if (leader.CurrentMiniGame is not null)
        {
            await leader.ShowBlueMessageAsync("[Dungeon] Saia do evento atual antes de entrar na dungeon.").ConfigureAwait(false);
            return;
        }

        var arenaDef = leader.GameContext.Configuration.Maps.FirstOrDefault(m => m.Number == ArenaMapNumber);
        if (arenaDef is null)
        {
            await leader.ShowBlueMessageAsync("[Dungeon] Mapa da arena não encontrado no servidor.").ConfigureAwait(false);
            return;
        }

        var participants = new List<Player> { leader };
        if (includeParty && leader.Party is { } party)
        {
            foreach (var member in party.PartyList.OfType<Player>())
            {
                if (member == leader
                    || member.SelectedCharacter is null
                    || member.Account is null
                    || !member.IsAlive
                    || member.GameContext != leader.GameContext
                    || member.CurrentMiniGame is not null
                    || PlayerSessions.ContainsKey(member.SelectedCharacter.GetId()))
                {
                    continue;
                }

                participants.Add(member);
            }
        }

        // Daily entry limit per account (Brasília date): 1 for Free, 3 for VIP.
        var chargedAccounts = await TryChargeDailyEntriesAsync(participants).ConfigureAwait(false);
        if (chargedAccounts is null)
        {
            return;
        }

        var tier = Tiers[tierNumber - 1];
        if (leader.GameContext is not GameContext gc)
        {
            await RefundDailyEntriesAsync(chargedAccounts, leader.Logger).ConfigureAwait(false);
            await leader.ShowBlueMessageAsync("[Dungeon] Contexto do servidor indisponível.").ConfigureAwait(false);
            return;
        }
        var privateMap = gc.MapInitializer.CreateGameMap(arenaDef);
        var session = new DungeonSession(
            gc,
            privateMap,
            DefaultDungeonKey,
            DefaultDungeonName,
            tier,
            leader,
            participants);

        SessionsById[session.Id] = session;
        foreach (var p in participants)
        {
            if (p.SelectedCharacter is { } ch)
            {
                PlayerSessions[ch.GetId()] = session;
            }
        }

        var entryGate = new ExitGate
        {
            Map = arenaDef,
            X1 = 132,
            Y1 = 96,
            X2 = 136,
            Y2 = 100,
        };

        var modeLabel = participants.Count > 1 ? $"Grupo ({participants.Count})" : "Solo";
        foreach (var p in participants)
        {
            try
            {
                await p.ShowBlueMessageAsync($"[Dungeon] Entrando em {DefaultDungeonName} — Tier {tier.Tier} ({tier.Name}) [{modeLabel}]!").ConfigureAwait(false);
                await p.WarpToAsync(entryGate).ConfigureAwait(false);
            }
            catch (Exception ex)
            {
                p.Logger.LogWarning(ex, "Failed to warp player {Player} into dungeon session {SessionId}.", p, session.Id);
            }
        }

        _ = Task.Run(() => RunSessionLoopAsync(session));
        _ = Task.Run(() => WatchDungeonPresenceAsync(session));
    }

    /// <summary>
    /// Watches an active dungeon run and releases players who died or left the dungeon map
    /// (death respawn to Noria, /move, scroll, warp). Runs until the session is disposed.
    /// </summary>
    private static async Task WatchDungeonPresenceAsync(DungeonSession session)
    {
        try
        {
            while (!session.IsDisposed)
            {
                await Task.Delay(300, session.Cts.Token).ConfigureAwait(false);
                await CheckDungeonPresenceAsync(session).ConfigureAwait(false);
            }
        }
        catch (OperationCanceledException)
        {
            // session ended
        }
        catch (ObjectDisposedException)
        {
            // session ended
        }
        catch (Exception ex)
        {
            session.Logger.LogWarning(ex, "Dungeon presence watcher failed for session {SessionId}.", session.Id);
        }
    }

    /// <summary>
    /// <c>true</c> when the player died. <see cref="Player.IsAlive"/> alone is not reliable here,
    /// because every warp sets it to <c>false</c> until the client confirms the map change.
    /// </summary>
    private static bool IsDungeonPlayerDead(Player player)
    {
        var state = player.PlayerState.CurrentState;
        if (state == PlayerState.Dead)
        {
            return true;
        }

        return !player.IsAlive
            && state != PlayerState.ChangingMap
            && player.CurrentMap == null
            && (player.Attributes?[Stats.CurrentHealth] ?? 1f) <= 0f;
    }

    /// <summary>
    /// <c>true</c> when a living participant is still on the dungeon map, or is in the middle of
    /// entering it (map change pending towards the arena).
    /// </summary>
    private static bool IsLivingInsideDungeon(DungeonSession session, Player player)
    {
        var state = player.PlayerState.CurrentState;
        if (state.IsDisconnectedOrFinished() || IsDungeonPlayerDead(player))
        {
            return false;
        }

        if (player.CurrentMap is { } currentMap)
        {
            return currentMap == session.Map;
        }

        // Map change pending: the character's map is the destination.
        return player.SelectedCharacter?.CurrentMap is not { } destination
            || destination.Number == session.Map.Definition.Number;
    }

    /// <summary>
    /// <c>true</c> when the player is placed on, or travelling to, a map other than this dungeon instance.
    /// </summary>
    private static bool HasLeftDungeonMap(DungeonSession session, Player player)
    {
        if (player.CurrentMap is { } currentMap)
        {
            return currentMap != session.Map;
        }

        return player.PlayerState.CurrentState == PlayerState.ChangingMap
            && player.SelectedCharacter?.CurrentMap is { } destination
            && destination.Number != session.Map.Definition.Number;
    }

    private static async Task CheckDungeonPresenceAsync(DungeonSession session)
    {
        if (session.IsDisposed)
        {
            return;
        }

        var removed = new List<(Player Player, bool Died)>();
        foreach (var player in session.GetActivePlayers())
        {
            if (player.SelectedCharacter is not { } character)
            {
                continue;
            }

            var charId = character.GetId();
            var disconnected = player.PlayerState.CurrentState.IsDisconnectedOrFinished();
            var died = !disconnected && IsDungeonPlayerDead(player);
            var leftMap = !disconnected && !died && HasLeftDungeonMap(session, player);
            if (!disconnected && !died && !leftMap)
            {
                continue;
            }

            if (!PlayerSessions.TryGetValue(charId, out var mapped) || mapped != session)
            {
                session.RemovePlayer(charId);
                continue;
            }

            if (!PlayerSessions.TryRemove(new KeyValuePair<Guid, DungeonSession>(charId, session)))
            {
                continue;
            }

            session.RemovePlayer(charId);
            if (!disconnected)
            {
                removed.Add((player, died));
            }
        }

        if (session.IsDisposed)
        {
            return;
        }

        // Solo, or party with no living participant left on the dungeon map: the run is lost.
        var active = session.GetActivePlayers();
        var runEnds = active.Count == 0 || !active.Any(p => IsLivingInsideDungeon(session, p));

        foreach (var (player, died) in removed)
        {
            await SendDungeonProtocolAsync(player, "@@DG|CLEAR").ConfigureAwait(false);
            if (died)
            {
                var text = runEnds
                    ? "[Dungeon] Você morreu — a run foi encerrada."
                    : "[Dungeon] Você morreu e foi removido da Dungeon. O restante do grupo continua a run.";
                await player.ShowBlueMessageAsync(text).ConfigureAwait(false);
            }
            else
            {
                await player.ShowBlueMessageAsync("[Dungeon] Você saiu do mapa da Dungeon — sua participação na run foi encerrada.").ConfigureAwait(false);
            }
        }

        if (!runEnds)
        {
            return;
        }

        foreach (var p in active)
        {
            if (p.SelectedCharacter is { } ch)
            {
                var id = ch.GetId();
                PlayerSessions.TryRemove(new KeyValuePair<Guid, DungeonSession>(id, session));
                session.RemovePlayer(id);
            }

            await SendDungeonProtocolAsync(p, "@@DG|CLEAR").ConfigureAwait(false);
            if (!p.PlayerState.CurrentState.IsDisconnectedOrFinished())
            {
                await p.ShowBlueMessageAsync("[Dungeon] Não restam jogadores vivos na Dungeon — a run foi encerrada.").ConfigureAwait(false);
            }
        }

        if (removed.Count > 0 || active.Count > 0)
        {
            session.Logger.LogInformation("Instanced dungeon session {SessionId} ended as defeat (death or map leave).", session.Id);
        }

        await CleanupSessionAsync(session).ConfigureAwait(false);
    }
    /// <summary>
    /// Removes a player from their active dungeon and warps them back to Lorencia.
    /// </summary>
    public static async ValueTask LeaveAsync(Player player, bool warpToLorencia = true)
    {
        var charId = player.SelectedCharacter?.GetId();
        if (charId is null || charId == Guid.Empty)
        {
            return;
        }

        if (!PlayerSessions.TryRemove(charId.Value, out var session))
        {
            if (warpToLorencia)
            {
                await player.ShowBlueMessageAsync("[Dungeon] Você não está em nenhuma Dungeon no momento.").ConfigureAwait(false);
            }

            return;
        }

        session.RemovePlayer(charId.Value);
        await SendDungeonProtocolAsync(player, "@@DG|CLEAR").ConfigureAwait(false);

        if (warpToLorencia && !player.PlayerState.CurrentState.IsDisconnectedOrFinished())
        {
            await player.ShowBlueMessageAsync("[Dungeon] Você saiu da Cripta da Forja.").ConfigureAwait(false);
            await WarpPlayerToLorenciaAsync(player).ConfigureAwait(false);
            await DeliverPendingDropsAsync(player).ConfigureAwait(false);
        }

        if (!session.HasActivePlayers)
        {
            await CleanupSessionAsync(session).ConfigureAwait(false);
        }
    }

    /// <summary>
    /// Handles player disconnect/exit so empty dungeon instances are torn down promptly.
    /// </summary>
    internal static async ValueTask HandlePlayerDisconnectedAsync(Player player)
    {
        var charId = player.SelectedCharacter?.GetId();
        if (charId is null || charId == Guid.Empty)
        {
            return;
        }

        if (PlayerSessions.TryRemove(charId.Value, out var session))
        {
            session.RemovePlayer(charId.Value);
            await SendDungeonProtocolAsync(player, "@@DG|CLEAR").ConfigureAwait(false);
            if (!session.HasActivePlayers)
            {
                await CleanupSessionAsync(session).ConfigureAwait(false);
            }
        }
    }

    private const int FreeDailyDungeonLimit = 1;
    private const int VipDailyDungeonLimit = 3;

    /// <summary>
    /// Checks and consumes one daily dungeon entry for every distinct account among the participants.
    /// Returns the charged account ids, or <c>null</c> when entry was refused (a message is sent to the blocked players).
    /// </summary>
    private static async Task<List<Guid>?> TryChargeDailyEntriesAsync(List<Player> participants)
    {
        var byAccount = new Dictionary<Guid, List<Player>>();
        foreach (var p in participants)
        {
            if (p.Account?.GetId() is not { } accId || accId == Guid.Empty)
            {
                continue;
            }

            if (!byAccount.TryGetValue(accId, out var list))
            {
                list = new List<Player>();
                byAccount[accId] = list;
            }

            list.Add(p);
        }

        var logger = participants[0].Logger;
        var connection = await CustomDbHelper.TryOpenAsync(logger).ConfigureAwait(false);
        if (connection is null)
        {
            foreach (var p in participants)
            {
                await p.ShowBlueMessageAsync("[Dungeon] Não foi possível verificar o limite diário agora. Tente novamente em instantes.").ConfigureAwait(false);
            }

            return null;
        }

        var charged = new List<Guid>();
        var refused = false;
        await using (connection)
        {
            await using var tx = await connection.BeginTransactionAsync().ConfigureAwait(false);
            try
            {
                foreach (var (accId, players) in byAccount)
                {
                    var isVip = await FairVipPlugIn.IsVipAsync(players[0]).ConfigureAwait(false);
                    var limit = isVip ? VipDailyDungeonLimit : FreeDailyDungeonLimit;

                    await using (var ensure = new NpgsqlCommand(
                        """
                        INSERT INTO custom.dungeon_daily_usage (account_id, usage_date, entries)
                        VALUES (@acc, (now() AT TIME ZONE 'America/Sao_Paulo')::date, 0)
                        ON CONFLICT (account_id, usage_date) DO NOTHING
                        """,
                        connection,
                        tx))
                    {
                        ensure.Parameters.AddWithValue("acc", accId);
                        await ensure.ExecuteNonQueryAsync().ConfigureAwait(false);
                    }

                    int? used = null;
                    await using (var charge = new NpgsqlCommand(
                        """
                        UPDATE custom.dungeon_daily_usage
                        SET entries = entries + 1
                        WHERE account_id = @acc
                          AND usage_date = (now() AT TIME ZONE 'America/Sao_Paulo')::date
                          AND entries < @limit
                        RETURNING entries
                        """,
                        connection,
                        tx))
                    {
                        charge.Parameters.AddWithValue("acc", accId);
                        charge.Parameters.AddWithValue("limit", limit);
                        var result = await charge.ExecuteScalarAsync().ConfigureAwait(false);
                        if (result is not null && result is not DBNull)
                        {
                            used = Convert.ToInt32(result, CultureInfo.InvariantCulture);
                        }
                    }

                    if (used is null)
                    {
                        refused = true;
                        int current;
                        await using (var read = new NpgsqlCommand(
                            """
                            SELECT entries FROM custom.dungeon_daily_usage
                            WHERE account_id = @acc AND usage_date = (now() AT TIME ZONE 'America/Sao_Paulo')::date
                            """,
                            connection,
                            tx))
                        {
                            read.Parameters.AddWithValue("acc", accId);
                            current = Convert.ToInt32(await read.ExecuteScalarAsync().ConfigureAwait(false) ?? 0, CultureInfo.InvariantCulture);
                        }

                        var who = string.Join(", ", players.Select(p => p.SelectedCharacter?.Name ?? "?"));
                        foreach (var p in participants)
                        {
                            var prefix = players.Contains(p) ? string.Empty : $" ({who})";
                            await p.ShowBlueMessageAsync($"[Dungeon] Limite diário de dungeons atingido{prefix} ({current}/{limit}). Contas VIP têm 3 entradas por dia!").ConfigureAwait(false);
                        }

                        break;
                    }

                    charged.Add(accId);
                    foreach (var p in players)
                    {
                        await p.ShowBlueMessageAsync($"[Dungeon] Entradas de hoje: {used}/{limit}{(isVip ? " (VIP)" : " (Free)")}.").ConfigureAwait(false);
                    }
                }

                if (refused)
                {
                    await tx.RollbackAsync().ConfigureAwait(false);
                    return null;
                }

                await tx.CommitAsync().ConfigureAwait(false);
                return charged;
            }
            catch (Exception ex)
            {
                await tx.RollbackAsync().ConfigureAwait(false);
                CustomDbHelper.LogFailure(logger, ex, "dungeon-daily-limit");
                foreach (var p in participants)
                {
                    await p.ShowBlueMessageAsync("[Dungeon] Não foi possível verificar o limite diário agora. Tente novamente em instantes.").ConfigureAwait(false);
                }

                return null;
            }
        }
    }

    private static async Task RefundDailyEntriesAsync(List<Guid> accounts, Microsoft.Extensions.Logging.ILogger logger)
    {
        if (accounts.Count == 0)
        {
            return;
        }

        var connection = await CustomDbHelper.TryOpenAsync(logger).ConfigureAwait(false);
        if (connection is null)
        {
            return;
        }

        try
        {
            await using (connection)
            {
                foreach (var accId in accounts)
                {
                    await using var cmd = new NpgsqlCommand(
                        """
                        UPDATE custom.dungeon_daily_usage
                        SET entries = GREATEST(0, entries - 1)
                        WHERE account_id = @acc AND usage_date = (now() AT TIME ZONE 'America/Sao_Paulo')::date
                        """,
                        connection);
                    cmd.Parameters.AddWithValue("acc", accId);
                    await cmd.ExecuteNonQueryAsync().ConfigureAwait(false);
                }
            }
        }
        catch (Exception ex)
        {
            CustomDbHelper.LogFailure(logger, ex, "dungeon-daily-refund");
        }
    }

    private static async Task RunSessionLoopAsync(DungeonSession session)
    {
        try
        {
            using var timeoutCts = CancellationTokenSource.CreateLinkedTokenSource(session.Cts.Token);
            timeoutCts.CancelAfter(MaxRunDuration);
            var ct = timeoutCts.Token;

            await Task.Delay(2500, ct).ConfigureAwait(false);

            session.Stopwatch.Start();
            await BroadcastAsync(session, $"[Dungeon] {session.DungeonName} Tier {session.Tier.Tier} ({session.Tier.Name}) iniciada! Tempo limite: 10:00.").ConfigureAwait(false);

            for (var wave = 1; wave <= 3; wave++)
            {
                ct.ThrowIfCancellationRequested();
                await BroadcastAsync(session, $"[Dungeon] Wave {wave}/3 — Elimine {session.Tier.MobsPerWave} monstros!").ConfigureAwait(false);
                var waveCleared = await SpawnAndWaitWaveAsync(session, CryptWaves[wave - 1], session.Tier.MobsPerWave, session.Tier.WaveHpMultiplier, false, ct).ConfigureAwait(false);
                if (!waveCleared)
                {
                    return;
                }

                await BroadcastAsync(session, $"[Dungeon] Wave {wave}/3 concluída!").ConfigureAwait(false);
                await Task.Delay(1500, ct).ConfigureAwait(false);
            }

            ct.ThrowIfCancellationRequested();
            await BroadcastAsync(session, $"[Dungeon] BOSS FINAL: {UnifiedBossName} apareceu na arena! (Tier {session.Tier.Tier} {session.Tier.Name})").ConfigureAwait(false);
            var bossCleared = await SpawnAndFightBossAsync(session, ct).ConfigureAwait(false);
            if (!bossCleared)
            {
                return;
            }

            session.Stopwatch.Stop();
            var durationMs = (int)Math.Max(1, session.Stopwatch.ElapsedMilliseconds);
            var formatted = FormatDuration(durationMs);

            var rank = await RecordRunAndCreditRewardsAsync(session, durationMs).ConfigureAwait(false);
            foreach (var p in session.GetActivePlayers())
            {
                try
                {
                    await BattlePassService.RecordDungeonAsync(p).ConfigureAwait(false);
                }
                catch (Exception ex)
                {
                    session.Logger.LogWarning(ex, "Battle pass dungeon mission failed for {Player}.", p);
                }
            }
            var rankText = rank > 0 ? $" (Rank #{rank} no Tier {session.Tier.Tier}!)" : string.Empty;

            await BroadcastAsync(session, $"[Dungeon] VITÓRIA! Tempo: {formatted}{rankText}").ConfigureAwait(false);
            await BroadcastAsync(session, $"[Dungeon] Cada participante recebeu um loot sorteado. Confira o resumo abaixo.").ConfigureAwait(false);
            await BroadcastAsync(session, "[Dungeon] Retornando a Lorencia em 10 segundos...").ConfigureAwait(false);

            await Task.Delay(TimeSpan.FromSeconds(10), session.Cts.Token).ConfigureAwait(false);
            await ReturnAllPlayersAndCleanupAsync(session).ConfigureAwait(false);
        }
        catch (OperationCanceledException)
        {
            if (!session.IsDisposed && session.HasActivePlayers)
            {
                await BroadcastAsync(session, "[Dungeon] Tempo esgotado (10:00)! Retornando a Lorencia...").ConfigureAwait(false);
                await ReturnAllPlayersAndCleanupAsync(session).ConfigureAwait(false);
            }
            else
            {
                await CleanupSessionAsync(session).ConfigureAwait(false);
            }
        }
        catch (Exception ex)
        {
            session.Logger.LogWarning(ex, "Instanced dungeon session {SessionId} failed.", session.Id);
            await ReturnAllPlayersAndCleanupAsync(session).ConfigureAwait(false);
        }
    }

    private static async Task<bool> SpawnAndWaitWaveAsync(
        DungeonSession session,
        ushort[] mobNumbers,
        int count,
        double hpMultiplier,
        bool isBoss,
        CancellationToken ct)
    {
        var remaining = 0;
        var waveTcs = new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);

        for (var i = 0; i < count; i++)
        {
            ct.ThrowIfCancellationRequested();
            var mobNum = mobNumbers[i % mobNumbers.Length];
            var monsterDef = session.GameContext.Configuration.Monsters.FirstOrDefault(m => m.Number == mobNum);
            if (monsterDef is null)
            {
                continue;
            }

            var baseHpAttr = monsterDef.Attributes.FirstOrDefault(a => a.AttributeDefinition == Stats.MaximumHealth)?.Value ?? 1000f;
            var scaledHp = (int)Math.Clamp(baseHpAttr * hpMultiplier, 100, 100_000_000);

            var spawnArea = new MonsterSpawnArea
            {
                GameMap = session.Map.Definition,
                MonsterDefinition = monsterDef,
                Quantity = 1,
                SpawnTrigger = SpawnTrigger.OnceAtWaveStart,
                RespawnDelayOverride = TimeSpan.FromHours(1),
                MaximumHealthOverride = scaledHp,
                X1 = isBoss ? (byte)133 : (byte)121,
                Y1 = isBoss ? (byte)94 : (byte)82,
                X2 = isBoss ? (byte)137 : (byte)148,
                Y2 = isBoss ? (byte)98 : (byte)113,
            };

            var npc = await session.GameContext.MapInitializer
                .InitializeSpawnAsync(i, session.Map, spawnArea, null, null)
                .ConfigureAwait(false);

            if (npc is AttackableNpcBase attackable)
            {
                ScaleDungeonMonster(attackable, session.Tier);
                Interlocked.Increment(ref remaining);
                attackable.Died += (_, _) =>
                {
                    var left = Interlocked.Decrement(ref remaining);
                    if (left <= 0)
                    {
                        waveTcs.TrySetResult(true);
                    }
                    else if (!isBoss && (left == 3 || left == 1))
                    {
                        _ = BroadcastAsync(session, $"[Dungeon] Restam {left} monstro(s) nesta wave.");
                    }
                };
            }
        }

        if (Volatile.Read(ref remaining) <= 0)
        {
            return true;
        }

        using var reg = ct.Register(() => waveTcs.TrySetCanceled(ct));
        return await waveTcs.Task.ConfigureAwait(false);
    }

    private static async Task<int> RecordRunAndCreditRewardsAsync(DungeonSession session, int durationMs)
    {
        await using var conn = await CustomDbHelper.TryOpenAsync(session.Logger).ConfigureAwait(false);
        if (conn is null)
        {
            return 0;
        }

        try
        {
            var membersCsv = string.Join(", ", session.InitialMemberNames);
            await using (var insertCmd = new NpgsqlCommand(
                @"INSERT INTO custom.dungeon_run
                    (dungeon_key, tier, leader_character_id, leader_name, party_members, party_size, duration_ms)
                  VALUES (@key, @tier, @leaderId, @leaderName, @members, @partySize, @durationMs);",
                conn))
            {
                insertCmd.Parameters.AddWithValue("key", session.DungeonKey);
                insertCmd.Parameters.AddWithValue("tier", (short)session.Tier.Tier);
                insertCmd.Parameters.AddWithValue("leaderId", session.LeaderCharacterId);
                insertCmd.Parameters.AddWithValue("leaderName", session.LeaderName);
                insertCmd.Parameters.AddWithValue("members", membersCsv);
                insertCmd.Parameters.AddWithValue("partySize", (short)session.InitialMemberNames.Count);
                insertCmd.Parameters.AddWithValue("durationMs", durationMs);
                await insertCmd.ExecuteNonQueryAsync().ConfigureAwait(false);
            }

            foreach (var p in session.GetActivePlayers())
            {
                if (p.Account is null || p.SelectedCharacter is null)
                {
                    continue;
                }

                try
                {
                    var roll = RollLoot(p, session.Tier.Tier);
                    await GrantRolledLootAsync(p, roll, conn).ConfigureAwait(false);
                }
                catch (Exception ex)
                {
                    session.Logger.LogWarning(ex, "Failed to grant randomized dungeon loot to {Player}.", p);
                }
            }

            await using var rankCmd = new NpgsqlCommand(
                @"SELECT COUNT(*) + 1
                  FROM custom.dungeon_run
                  WHERE dungeon_key = @key AND tier = @tier AND duration_ms < @dur
                    AND ((@partySize <= 1 AND party_size <= 1) OR (@partySize > 1 AND party_size > 1));",
                conn);
            rankCmd.Parameters.AddWithValue("key", session.DungeonKey);
            rankCmd.Parameters.AddWithValue("tier", (short)session.Tier.Tier);
            rankCmd.Parameters.AddWithValue("dur", durationMs);
            rankCmd.Parameters.AddWithValue("partySize", (short)session.InitialMemberNames.Count);
            var rankObj = await rankCmd.ExecuteScalarAsync().ConfigureAwait(false);
            return Convert.ToInt32(rankObj, CultureInfo.InvariantCulture);
        }
        catch (Exception ex)
        {
            CustomDbHelper.LogFailure(session.Logger, ex, "RecordDungeonRun");
            return 0;
        }
    }

    private static async Task ReturnAllPlayersAndCleanupAsync(DungeonSession session)
    {
        var players = session.GetActivePlayers();
        foreach (var p in players)
        {
            if (p.SelectedCharacter is { } ch)
            {
                PlayerSessions.TryRemove(ch.GetId(), out _);
                session.RemovePlayer(ch.GetId());
            }

            if (!p.PlayerState.CurrentState.IsDisconnectedOrFinished())
            {
                try
                {
                    await WarpPlayerToLorenciaAsync(p).ConfigureAwait(false);
                    await DeliverPendingDropsAsync(p).ConfigureAwait(false);
                }
                catch (Exception ex)
                {
                    p.Logger.LogWarning(ex, "Failed to return player {Player} to Lorencia from dungeon.", p);
                }
            }
        }

        await CleanupSessionAsync(session).ConfigureAwait(false);
    }

    private static async Task CleanupSessionAsync(DungeonSession session)
    {
        await BroadcastDungeonProtocolAsync(session, "@@DG|CLEAR").ConfigureAwait(false);
        if (!session.MarkDisposed())
        {
            return;
        }

        SessionsById.TryRemove(session.Id, out _);
        foreach (var charId in session.AllCharacterIds)
        {
            PlayerSessions.TryRemove(charId, out _);
        }

        try
        {
            await session.Cts.CancelAsync().ConfigureAwait(false);
        }
        catch
        {
            // ignore
        }

        try
        {
            if (!session.Map.IsTornDown)
            {
                await session.Map.TearDownAsync().ConfigureAwait(false);
            }
        }
        catch (Exception ex)
        {
            session.Logger.LogWarning(ex, "Failed to tear down dungeon map for session {SessionId}.", session.Id);
        }
        finally
        {
            session.Cts.Dispose();
        }
    }

    private static async ValueTask WarpPlayerToLorenciaAsync(Player player)
    {
        var lorenciaDef = player.GameContext.Configuration.Maps.FirstOrDefault(m => m.Number == ReturnMapNumber);
        if (lorenciaDef is null)
        {
            return;
        }

        var safeGate = lorenciaDef.ExitGates.FirstOrDefault(g => g.IsSpawnGate)
            ?? new ExitGate
            {
                Map = lorenciaDef,
                X1 = 123,
                Y1 = 123,
                X2 = 127,
                Y2 = 127,
            };

        await player.WarpToAsync(safeGate).ConfigureAwait(false);
    }

    private static async Task BroadcastAsync(DungeonSession session, string message)
    {
        foreach (var p in session.GetActivePlayers())
        {
            if (!p.PlayerState.CurrentState.IsDisconnectedOrFinished())
            {
                try
                {
                    await p.ShowBlueMessageAsync(message).ConfigureAwait(false);
                }
                catch
                {
                    // ignore
                }
            }
        }
    }

    private static string FormatDuration(int durationMs)
    {
        var ts = TimeSpan.FromMilliseconds(durationMs);
        return $"{(int)ts.TotalMinutes:00}:{ts.Seconds:00}.{ts.Milliseconds / 10:00}";
    }


    private static readonly ConcurrentDictionary<Guid, List<Item>> PendingGroundDrops = new();

    private sealed record TierLootSpec(
        int Tier,
        long ZenMin,
        long ZenMax,
        int BlessMin,
        int BlessMax,
        double SoulChance,
        int SoulMin,
        int SoulMax,
        double ChaosChance,
        int ChaosMin,
        int ChaosMax,
        double LifeChance,
        int LifeMin,
        int LifeMax,
        double CreationChance,
        int CreationMin,
        int CreationMax,
        double FeatherChance,
        double ExcellentChance,
        int ExcellentMinOptions,
        int ExcellentMaxOptions,
        int ExcellentMinLevel,
        int ExcellentMaxLevel,
        double LuckChance,
        double SkillChance,
        int DropLevelMin,
        int DropLevelMax,
        double JackpotChance);

    // Explicit per-item drop chances. Zen and Jewel of Bless are always granted (100%).
    private static readonly TierLootSpec[] LootTable =
    [
        new(1, 1_500_000, 3_000_000, 1, 2, 0.45, 1, 1, 0.25, 1, 1, 0.10, 1, 1, 0.05, 1, 1, 0.02, 0.15, 1, 2, 0, 0, 0.20, 0.30, 40, 75, 0.03),
        new(2, 4_000_000, 7_000_000, 1, 3, 1.00, 1, 2, 0.45, 1, 1, 0.25, 1, 1, 0.12, 1, 1, 0.06, 0.28, 1, 2, 0, 0, 0.25, 0.35, 65, 95, 0.06),
        new(3, 8_000_000, 14_000_000, 2, 4, 1.00, 1, 3, 0.80, 1, 2, 0.45, 1, 1, 0.25, 1, 1, 0.12, 0.45, 1, 3, 0, 0, 0.30, 0.40, 85, 115, 0.10),
        new(4, 15_000_000, 26_000_000, 3, 6, 1.00, 2, 4, 1.00, 1, 2, 0.85, 1, 3, 0.55, 1, 2, 0.20, 0.70, 2, 3, 0, 0, 0.35, 0.45, 100, 135, 0.15),
        new(5, 30_000_000, 50_000_000, 5, 8, 1.00, 4, 6, 1.00, 2, 3, 1.00, 2, 4, 0.90, 1, 3, 0.30, 1.00, 2, 4, 3, 7, 0.70, 0.85, 115, 160, 0.25),
    ];

    private sealed class LootRoll
    {
        public long Zen { get; set; }
        public int Bless { get; set; }
        public int Soul { get; set; }
        public int Chaos { get; set; }
        public int Life { get; set; }
        public int Creation { get; set; }
        public bool Jackpot { get; set; }
        public bool Feather { get; set; }
        public bool Crest { get; set; }
        public Item? Excellent { get; set; }
        public string? ExcellentLabel { get; set; }
        public Item? WingMaterial { get; set; }
        public string? WingMaterialLabel { get; set; }
    }

    private static int RollInclusive(int min, int max)
    {
        if (max <= min)
        {
            return min;
        }

        return Random.Shared.Next(min, max + 1);
    }

    private static bool RollChance(double chance) => chance > 0 && Random.Shared.NextDouble() < chance;

    private static long RollZen(long min, long max)
    {
        var raw = min + (long)(Random.Shared.NextDouble() * (max - min));
        var rounded = (long)Math.Round(raw / 100_000.0, MidpointRounding.AwayFromZero) * 100_000;
        return Math.Clamp(rounded, min, max);
    }

    private static string FormatZen(long zen)
    {
        var millions = zen / 1_000_000.0;
        return millions.ToString("0.#", CultureInfo.GetCultureInfo("pt-BR")) + "M";
    }

    private static string LocalizedName(ItemDefinition definition)
    {
        var name = definition.Name.ValueInNeutralLanguage;
        var sep = name.IndexOf("||", StringComparison.Ordinal);
        return sep >= 0 ? name[..sep] : name;
    }

    private static LootRoll RollLoot(Player player, int tierNumber)
    {
        var spec = LootTable[Math.Clamp(tierNumber, 1, LootTable.Length) - 1];
        var roll = new LootRoll
        {
            Zen = RollZen(spec.ZenMin, spec.ZenMax),
            Bless = RollInclusive(spec.BlessMin, spec.BlessMax),
            Soul = RollChance(spec.SoulChance) ? RollInclusive(spec.SoulMin, spec.SoulMax) : 0,
            Chaos = RollChance(spec.ChaosChance) ? RollInclusive(spec.ChaosMin, spec.ChaosMax) : 0,
            Life = RollChance(spec.LifeChance) ? RollInclusive(spec.LifeMin, spec.LifeMax) : 0,
            Creation = RollChance(spec.CreationChance) ? RollInclusive(spec.CreationMin, spec.CreationMax) : 0,
        };


        if (RollChance(spec.JackpotChance))
        {
            roll.Jackpot = true;
            roll.Bless += 3;
            roll.Soul += 3;
            roll.Chaos += 2;
            roll.Life += 1;
            roll.Creation += 1;
        }

        if (spec.FeatherChance > 0 && RollChance(spec.FeatherChance))
        {
            var feather = player.GameContext.Configuration.Items.FirstOrDefault(i => i.Group == 13 && i.Number == 14);
            if (feather is not null)
            {
                var crest = Random.Shared.Next(2) == 1;
                var item = new TemporaryItem
                {
                    Definition = feather,
                    Level = crest ? (byte)1 : (byte)0,
                };
                item.Durability = item.GetMaximumDurabilityOfOnePiece();
                roll.WingMaterial = item;
                roll.Crest = crest;
                roll.Feather = !crest;
                roll.WingMaterialLabel = crest ? "Crest of Monarch" : "Loch's Feather";
            }
        }

        if (RollChance(spec.ExcellentChance))
        {
            var candidates = player.GameContext.Configuration.Items
                .Where(def => def.Group <= 11
                    && def.MaximumSockets == 0
                    && def.DropLevel >= spec.DropLevelMin
                    && def.DropLevel <= spec.DropLevelMax
                    && def.PossibleItemOptions.Any(o => o.PossibleOptions.Any(p => object.Equals(p.OptionType, ItemOptionTypes.Excellent))))
                .ToList();
            if (candidates.Count > 0)
            {
                var definition = candidates[Random.Shared.Next(candidates.Count)];
                var item = BuildExcellentItem(definition, spec);
                roll.Excellent = item;
                var excCount = item.ItemOptions.Count(o => object.Equals(o.ItemOption?.OptionType, ItemOptionTypes.Excellent));
                var extras = new List<string> { $"{excCount} opc. Excellent" };
                if (item.HasSkill)
                {
                    extras.Add("Skill");
                }

                if (item.ItemOptions.Any(o => object.Equals(o.ItemOption?.OptionType, ItemOptionTypes.Luck)))
                {
                    extras.Add("Luck");
                }

                roll.ExcellentLabel = $"{LocalizedName(definition)} +{item.Level} ({string.Join(", ", extras)})";
            }
        }

        return roll;
    }
    private static TemporaryItem BuildExcellentItem(ItemDefinition definition, TierLootSpec spec)
    {
        var item = new TemporaryItem { Definition = definition };
        var level = (byte)RollInclusive(spec.ExcellentMinLevel, spec.ExcellentMaxLevel);
        item.Level = Math.Min(level, definition.MaximumItemLevel);
        item.Durability = item.GetMaximumDurabilityOfOnePiece();

        var excellentOptions = definition.PossibleItemOptions.FirstOrDefault(
            o => o.PossibleOptions.Any(p => object.Equals(p.OptionType, ItemOptionTypes.Excellent)));
        var wanted = RollInclusive(spec.ExcellentMinOptions, spec.ExcellentMaxOptions);
        if (excellentOptions is not null)
        {
            var pool = excellentOptions.PossibleOptions.ToList();
            for (var i = 0; i < wanted && pool.Count > 0; i++)
            {
                var index = Random.Shared.Next(pool.Count);
                var chosen = pool[index];
                pool.RemoveAt(index);
                item.ItemOptions.Add(new ItemOptionLink { ItemOption = chosen });
            }
        }

        if (RollChance(spec.LuckChance))
        {
            var luck = definition.PossibleItemOptions
                .SelectMany(o => o.PossibleOptions)
                .FirstOrDefault(p => object.Equals(p.OptionType, ItemOptionTypes.Luck));
            if (luck is not null)
            {
                item.ItemOptions.Add(new ItemOptionLink { ItemOption = luck });
            }
        }

        if (definition.Skill is not null && RollChance(spec.SkillChance))
        {
            item.HasSkill = true;
        }

        return item;
    }

    private static string FormatJewelParts(LootRoll roll)
    {
        var parts = new List<string>();
        if (roll.Bless > 0) parts.Add($"{roll.Bless} Bless");
        if (roll.Soul > 0) parts.Add($"{roll.Soul} Soul");
        if (roll.Chaos > 0) parts.Add($"{roll.Chaos} Chaos");
        if (roll.Life > 0) parts.Add($"{roll.Life} Life");
        if (roll.Creation > 0) parts.Add($"{roll.Creation} Creation");
        return parts.Count == 0 ? "sem joias" : string.Join(", ", parts);
    }

    private static async Task ShowGoldenAsync(Player player, string message)
    {
        await player.InvokeViewPlugInAsync<IShowMessagePlugIn>(p => p.ShowMessageAsync(message, MessageType.GoldenCenter)).ConfigureAwait(false);
    }

    private static async Task<bool> GiveOrQueueDropAsync(Player player, Item temporary)
    {
        if (temporary is not TemporaryItem temp)
        {
            return false;
        }

        if (player.Inventory is not null)
        {
            var persistent = temp.MakePersistent(player.PersistenceContext);
            if (await player.Inventory.AddItemAsync(persistent).ConfigureAwait(false))
            {
                return true;
            }

            await player.PersistenceContext.DeleteAsync(persistent).ConfigureAwait(false);
        }

        if (player.SelectedCharacter is { } character)
        {
            var list = PendingGroundDrops.GetOrAdd(character.GetId(), _ => new List<Item>());
            lock (list)
            {
                list.Add(temp);
            }
        }

        return false;
    }

    private static async Task DeliverPendingDropsAsync(Player player)
    {
        var charId = player.SelectedCharacter?.GetId();
        if (charId is null || !PendingGroundDrops.TryRemove(charId.Value, out var items))
        {
            return;
        }

        if (player.PlayerState.CurrentState.IsDisconnectedOrFinished() || player.CurrentMap is null || player.CurrentMap.IsTornDown)
        {
            return;
        }

        foreach (var item in items)
        {
            try
            {
                var dropped = new DroppedItem(item, player.Position, player.CurrentMap, player, new object[] { player })
                {
                    OwnerOnly = true,
                };
                await player.CurrentMap.AddAsync(dropped).ConfigureAwait(false);
                await player.ShowBlueMessageAsync($"[Dungeon] Inventário cheio: {DescribeDropped(item)} foi deixado no chão aos seus pés.").ConfigureAwait(false);
            }
            catch (Exception ex)
            {
                player.Logger.LogWarning(ex, "Failed to drop pending dungeon loot for {Player}.", player);
            }
        }
    }

    private static string DescribeDropped(Item item)
    {
        if (item.Definition is null)
        {
            return "item";
        }

        if (item.Definition.Group == 13 && item.Definition.Number == 14)
        {
            return item.Level == 1 ? "Crest of Monarch" : "Loch's Feather";
        }

        return $"{LocalizedName(item.Definition)} +{item.Level}";
    }

    private static async Task GrantRolledLootAsync(Player player, LootRoll roll, NpgsqlConnection conn)
    {
        var accId = player.Account?.GetId();
        if (accId is null || accId == Guid.Empty)
        {
            return;
        }

        await using (var rewardCmd = new NpgsqlCommand(
            @"INSERT INTO custom.account_jewel_bank
                (account_id, bless, soul, chaos, life, creation, zen_escrow, updated_at)
              VALUES (@accId, @bless, @soul, @chaos, @life, @creation, @zen, NOW())
              ON CONFLICT (account_id) DO UPDATE SET
                bless = custom.account_jewel_bank.bless + EXCLUDED.bless,
                soul = custom.account_jewel_bank.soul + EXCLUDED.soul,
                chaos = custom.account_jewel_bank.chaos + EXCLUDED.chaos,
                life = custom.account_jewel_bank.life + EXCLUDED.life,
                creation = custom.account_jewel_bank.creation + EXCLUDED.creation,
                zen_escrow = custom.account_jewel_bank.zen_escrow + EXCLUDED.zen_escrow,
                updated_at = NOW();",
            conn))
        {
            rewardCmd.Parameters.AddWithValue("accId", accId.Value);
            rewardCmd.Parameters.AddWithValue("bless", roll.Bless);
            rewardCmd.Parameters.AddWithValue("soul", roll.Soul);
            rewardCmd.Parameters.AddWithValue("chaos", roll.Chaos);
            rewardCmd.Parameters.AddWithValue("life", roll.Life);
            rewardCmd.Parameters.AddWithValue("creation", roll.Creation);
            rewardCmd.Parameters.AddWithValue("zen", roll.Zen);
            await rewardCmd.ExecuteNonQueryAsync().ConfigureAwait(false);
        }

        await player.ShowBlueMessageAsync($"[Dungeon] Loot sorteado: {FormatZen(roll.Zen)} Zen + {FormatJewelParts(roll)} (Banco de Joias)").ConfigureAwait(false);

        if (roll.Jackpot)
        {
            await ShowGoldenAsync(player, "[Dungeon] JACKPOT! Pacote extra: +3 Bless, +3 Soul, +2 Chaos, +1 Life, +1 Creation (Banco de Joias)").ConfigureAwait(false);
        }

        if (roll.WingMaterial is not null)
        {
            var stored = await GiveOrQueueDropAsync(player, roll.WingMaterial).ConfigureAwait(false);
            var where = stored ? "foi para o seu inventário" : "irá para o chão em Lorencia (inventário cheio)";
            await ShowGoldenAsync(player, $"[Dungeon] DROP RARO: {roll.WingMaterialLabel} {where}!").ConfigureAwait(false);
        }

        if (roll.Excellent is not null)
        {
            var stored = await GiveOrQueueDropAsync(player, roll.Excellent).ConfigureAwait(false);
            var where = stored ? "foi para o seu inventário" : "irá para o chão em Lorencia (inventário cheio)";
            await ShowGoldenAsync(player, $"[Dungeon] DROP RARO: {roll.ExcellentLabel} {where}!").ConfigureAwait(false);
        }
    }

    private sealed record DungeonTierSpec(
        int Tier,
        string Name,
        string Recommended,
        double WaveHpMultiplier,
        int BossHealth,
        double DamageMultiplier,
        double DefenseMultiplier,
        double RateMultiplier,
        int MobsPerWave,
        ushort BossNumber,
        string BossName);

    private sealed class DungeonSession
    {
        private readonly ConcurrentDictionary<Guid, Player> _activePlayers = new();
        private int _disposed;

        public DungeonSession(
            GameContext gameContext,
            GameMap map,
            string dungeonKey,
            string dungeonName,
            DungeonTierSpec tier,
            Player leader,
            List<Player> participants)
        {
            this.Id = Guid.NewGuid();
            this.GameContext = gameContext;
            this.Map = map;
            this.DungeonKey = dungeonKey;
            this.DungeonName = dungeonName;
            this.Tier = tier;
            this.LeaderCharacterId = leader.SelectedCharacter!.GetId();
            this.LeaderName = leader.SelectedCharacter!.Name;
            this.Logger = gameContext.LoggerFactory.CreateLogger("InstancedDungeon");
            this.InitialMemberNames = participants
                .Where(p => p.SelectedCharacter is not null)
                .Select(p => p.SelectedCharacter!.Name)
                .ToList();
            this.AllCharacterIds = participants
                .Where(p => p.SelectedCharacter is not null)
                .Select(p => p.SelectedCharacter!.GetId())
                .ToList();

            foreach (var p in participants)
            {
                if (p.SelectedCharacter is { } ch)
                {
                    this._activePlayers[ch.GetId()] = p;
                }
            }
        }

        public Guid Id { get; }
        public GameContext GameContext { get; }
        public GameMap Map { get; }
        public string DungeonKey { get; }
        public string DungeonName { get; }
        public DungeonTierSpec Tier { get; }
        public Guid LeaderCharacterId { get; }
        public string LeaderName { get; }
        public ILogger Logger { get; }
        public List<string> InitialMemberNames { get; }
        public List<Guid> AllCharacterIds { get; }
        public Stopwatch Stopwatch { get; } = new();
        public CancellationTokenSource Cts { get; } = new();

        public BossFight? Fight { get; set; }

        public bool IsDisposed => Volatile.Read(ref this._disposed) != 0;
        public bool HasActivePlayers => !this._activePlayers.IsEmpty;

        public bool MarkDisposed() => Interlocked.Exchange(ref this._disposed, 1) == 0;
        public void RemovePlayer(Guid charId) => this._activePlayers.TryRemove(charId, out _);
        public List<Player> GetActivePlayers() => this._activePlayers.Values.ToList();
    }
}

/// <summary>
/// Cleans up instanced dungeon membership if a player disconnects.
/// </summary>
[PlugIn]
[Display(Name = "Instanced Dungeon Cleanup PlugIn", Description = "Removes disconnected players from active instanced dungeons.")]
[Guid("6E2C1A90-4B77-4E2A-9C31-0A7F5D8B1021")]
public class InstancedDungeonCleanupPlugIn : IPlayerStateChangedPlugIn
{
    /// <inheritdoc />
    public async ValueTask PlayerStateChangedAsync(Player player, State previousState, State currentState)
    {
        if (currentState.IsDisconnectedOrFinished())
        {
            await InstancedDungeonService.HandlePlayerDisconnectedAsync(player).ConfigureAwait(false);
        }
    }
}
