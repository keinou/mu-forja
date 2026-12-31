// <copyright file="BattlePassService.cs" company="MUnique">
// Licensed under the MIT License. See LICENSE file in the project root for full license information.
// </copyright>

namespace MUnique.OpenMU.GameLogic.PlugIns.CustomFeatures;

using Microsoft.Extensions.Logging;
using Npgsql;

/// <summary>
/// Battle pass progress, missions and reward claims for season 1.
/// </summary>
internal static class BattlePassService
{
    /// <summary>The current battle pass season.</summary>
    internal const int Season = 1;

    /// <summary>The maximum battle pass level.</summary>
    internal const int MaxLevel = 30;

    /// <summary>XP required per battle pass level.</summary>
    internal const int XpPerLevel = 800;

    /// <summary>Daily kill mission goal.</summary>
    internal const int DailyKillGoal = 500;

    /// <summary>Weekly kill mission goal.</summary>
    internal const int WeeklyKillGoal = 5000;

    /// <summary>Golden monster kill mission goal.</summary>
    internal const int GoldenKillGoal = 5;

    /// <summary>Weekly reset mission goal.</summary>
    internal const int WeeklyResetGoal = 3;

    /// <summary>Raw kill XP: one battle pass XP per this many kills.</summary>
    internal const int KillsPerXp = 5;

    /// <summary>Maximum battle pass XP per day earned from raw monster kills.</summary>
    internal const int DailyKillXpCap = 300;

    /// <summary>XP for the daily kill milestone.</summary>
    internal const int DailyKillBonusXp = 350;

    /// <summary>XP for the daily dungeon completion mission.</summary>
    internal const int DailyDungeonBonusXp = 300;

    /// <summary>XP for the daily event mission.</summary>
    internal const int DailyEventBonusXp = 250;

    /// <summary>XP for the weekly kill milestone.</summary>
    internal const int WeeklyKillBonusXp = 1200;

    /// <summary>XP for the weekly golden/boss mission.</summary>
    internal const int GoldenBonusXp = 800;

    /// <summary>XP for the weekly reset mission.</summary>
    internal const int WeeklyResetBonusXp = 800;

    /// <summary>
    /// Adds kill progress and experience.
    /// </summary>
    /// <param name="player">The player.</param>
    /// <param name="golden">Whether the killed monster is golden or a boss.</param>
    /// <returns>A task.</returns>
    internal static async Task RecordKillAsync(Player player, bool golden)
    {
        if (player.SelectedCharacter is not { } character)
        {
            return;
        }

        await MutateAsync(player, character.Id, ProgressKind.Kill, golden ? 1 : 0).ConfigureAwait(false);
    }

    /// <summary>
    /// Records a completed reset.
    /// </summary>
    /// <param name="player">The player.</param>
    /// <returns>A task.</returns>
    internal static async Task RecordResetAsync(Player player)
    {
        if (player.SelectedCharacter is not { } character)
        {
            return;
        }

        await MutateAsync(player, character.Id, ProgressKind.Reset).ConfigureAwait(false);
    }

    /// <summary>
    /// Records a finished mini-game event.
    /// </summary>
    /// <param name="player">The player.</param>
    /// <returns>A task.</returns>
    internal static async Task RecordEventAsync(Player player)
    {
        if (player.SelectedCharacter is not { } character)
        {
            return;
        }

        await MutateAsync(player, character.Id, ProgressKind.Event).ConfigureAwait(false);
    }

    /// <summary>
    /// Records a completed instanced dungeon for the daily dungeon mission.
    /// </summary>
    /// <param name="player">The player.</param>
    /// <returns>A task.</returns>
    internal static async Task RecordDungeonAsync(Player player)
    {
        if (player.SelectedCharacter is not { } character)
        {
            return;
        }

        await MutateAsync(player, character.Id, ProgressKind.Dungeon).ConfigureAwait(false);
    }

    private enum ProgressKind
    {
        Kill,
        Reset,
        Event,
        Dungeon,
    }

    /// <summary>
    /// Describes battle pass progress.
    /// </summary>
    /// <param name="player">The player.</param>
    /// <returns>Chat lines.</returns>
    internal static async Task<IReadOnlyList<string>> DescribeAsync(Player player)
    {
        if (player.SelectedCharacter is not { } character)
        {
            return ["Entre no mundo com um personagem para ver o passe."];
        }

        await EnsureAsync(player, character.Id).ConfigureAwait(false);
        var connection = await CustomDbHelper.TryOpenAsync(player.Logger).ConfigureAwait(false);
        if (connection is null)
        {
            return ["Passe da Forja indisponível no momento."];
        }

        try
        {
            await using (connection)
            {
                await RefreshPeriodsAsync(connection, character.Id).ConfigureAwait(false);
                await using var command = new NpgsqlCommand(
                    """
                    SELECT level, xp, is_premium, claimed_free_level, claimed_premium_level,
                           daily_kills, weekly_kills, golden_kills, weekly_resets, daily_events, daily_dungeons, daily_kill_xp
                    FROM custom.character_battle_pass
                    WHERE character_id = @character
                    """,
                    connection);
                command.Parameters.AddWithValue("character", character.Id);
                await using var reader = await command.ExecuteReaderAsync().ConfigureAwait(false);
                if (!await reader.ReadAsync().ConfigureAwait(false))
                {
                    return ["Passe da Forja ainda sem progresso."];
                }

                var level = reader.GetInt32(0);
                var xp = reader.GetInt32(1);
                var premium = reader.GetBoolean(2);
                var claimedFree = reader.GetInt32(3);
                var claimedPremium = reader.GetInt32(4);
                return
                [
                    $"Passe da Forja — Temporada {Season}: Level {level}/{MaxLevel}, {xp} XP.",
                    $"Trilha: {(premium ? "Premium" : "Gratuita")}. Resgatado grátis até {claimedFree}, premium até {claimedPremium}.",
                    $"Diárias: {reader.GetInt32(5)}/{DailyKillGoal} kills (+{DailyKillBonusXp} XP), dungeon {Math.Min(1, reader.GetInt32(10))}/1 (+{DailyDungeonBonusXp} XP), evento BC/DS/CC {Math.Min(1, reader.GetInt32(9))}/1 (+{DailyEventBonusXp} XP).",
                    $"Semanais: {reader.GetInt32(6)}/{WeeklyKillGoal} kills (+{WeeklyKillBonusXp} XP), dourados/chefes {reader.GetInt32(7)}/{GoldenKillGoal} (+{GoldenBonusXp} XP), resets {reader.GetInt32(8)}/{WeeklyResetGoal} (+{WeeklyResetBonusXp} XP).",
                    $"XP de kills hoje: {reader.GetInt32(11)}/{DailyKillXpCap} (1 XP a cada {KillsPerXp} kills). {XpPerLevel} XP por Level. Use /pass claim.",
                ];
            }
        }
        catch (Exception ex)
        {
            CustomDbHelper.LogFailure(player.Logger, ex, "pass-describe");
            return ["Passe da Forja indisponível no momento."];
        }
    }

    /// <summary>
    /// Claims the next available rewards.
    /// </summary>
    /// <param name="player">The player.</param>
    /// <returns>Chat lines.</returns>
    internal static async Task<IReadOnlyList<string>> ClaimAsync(Player player)
    {
        if (player.SelectedCharacter is not { } character)
        {
            return ["Entre no mundo com um personagem para resgatar o passe."];
        }

        await EnsureAsync(player, character.Id).ConfigureAwait(false);
        var connection = await CustomDbHelper.TryOpenAsync(player.Logger).ConfigureAwait(false);
        if (connection is null)
        {
            return ["Passe da Forja indisponível no momento."];
        }

        var lines = new List<string>();
        try
        {
            await using (connection)
            {
                int level;
                bool premium;
                int claimedFree;
                int claimedPremium;
                await using (var state = new NpgsqlCommand(
                    "SELECT level, is_premium, claimed_free_level, claimed_premium_level FROM custom.character_battle_pass WHERE character_id = @character",
                    connection))
                {
                    state.Parameters.AddWithValue("character", character.Id);
                    await using var reader = await state.ExecuteReaderAsync().ConfigureAwait(false);
                    if (!await reader.ReadAsync().ConfigureAwait(false))
                    {
                        return ["Passe da Forja ainda sem progresso."];
                    }

                    level = reader.GetInt32(0);
                    premium = reader.GetBoolean(1);
                    claimedFree = reader.GetInt32(2);
                    claimedPremium = reader.GetInt32(3);
                }

                var granted = 0;
                for (var next = claimedFree + 1; next <= level; next++)
                {
                    var reward = await LoadRewardAsync(connection, next, "free").ConfigureAwait(false);
                    if (reward is null)
                    {
                        break;
                    }

                    if (reward.Value.Zen > 0 && !player.TryAddMoney(reward.Value.Zen))
                    {
                        lines.Add("Inventário sem espaço para o Zen da recompensa. Libere espaço e use /pass claim de novo.");
                        break;
                    }

                    await RecordClaimAsync(connection, character.Id, next, "free", reward.Value.Label, reward.Value.Zen).ConfigureAwait(false);
                    lines.Add($"Trilha Gratuita Level {next}: {reward.Value.Label}" + (reward.Value.Zen > 0 ? $" (+{reward.Value.Zen} Zen entregue)" : string.Empty));
                    granted++;
                }

                if (premium)
                {
                    for (var next = claimedPremium + 1; next <= level; next++)
                    {
                        var reward = await LoadRewardAsync(connection, next, "premium").ConfigureAwait(false);
                        if (reward is null)
                        {
                            break;
                        }

                        await RecordClaimAsync(connection, character.Id, next, "premium", reward.Value.Label, 0).ConfigureAwait(false);
                        lines.Add($"Trilha Premium Level {next}: {reward.Value.Label} (cosmético/QoL, registrado).");
                        granted++;
                    }
                }

                if (granted == 0 && lines.Count == 0)
                {
                    lines.Add("Nenhuma recompensa pendente no Passe da Forja.");
                }
            }
        }
        catch (Exception ex)
        {
            CustomDbHelper.LogFailure(player.Logger, ex, "pass-claim");
            lines.Add("Não foi possível resgatar o passe agora.");
        }

        return lines;
    }

    private static async Task MutateAsync(Player player, Guid characterId, ProgressKind kind, int goldenKills = 0)
    {
        var connection = await CustomDbHelper.TryOpenAsync(player.Logger).ConfigureAwait(false);
        if (connection is null)
        {
            return;
        }

        try
        {
            await using (connection)
            {
                await EnsureRowAsync(connection, characterId).ConfigureAwait(false);
                await RefreshPeriodsAsync(connection, characterId).ConfigureAwait(false);

                var progressSql = kind switch
                {
                    ProgressKind.Kill =>
                        """
                        UPDATE custom.character_battle_pass
                        SET daily_kills = daily_kills + 1,
                            weekly_kills = weekly_kills + 1,
                            golden_kills = golden_kills + @golden
                        WHERE character_id = @character
                        """,
                    ProgressKind.Reset =>
                        """
                        UPDATE custom.character_battle_pass
                        SET resets_done = resets_done + 1,
                            weekly_resets = weekly_resets + 1
                        WHERE character_id = @character
                        """,
                    ProgressKind.Event =>
                        """
                        UPDATE custom.character_battle_pass
                        SET event_completions = event_completions + 1,
                            daily_events = daily_events + 1
                        WHERE character_id = @character
                        """,
                    _ =>
                        """
                        UPDATE custom.character_battle_pass
                        SET daily_dungeons = daily_dungeons + 1
                        WHERE character_id = @character
                        """,
                };
                await using (var update = new NpgsqlCommand(progressSql, connection))
                {
                    update.Parameters.AddWithValue("character", characterId);
                    if (kind == ProgressKind.Kill)
                    {
                        update.Parameters.AddWithValue("golden", goldenKills);
                    }

                    await update.ExecuteNonQueryAsync().ConfigureAwait(false);
                }

                if (kind == ProgressKind.Kill)
                {
                    // 1 XP per KillsPerXp kills, capped at DailyKillXpCap per day.
                    await using var killXp = new NpgsqlCommand(
                        """
                        UPDATE custom.character_battle_pass
                        SET xp = xp + GREATEST(0, LEAST(@cap, daily_kills / @killsPerXp) - daily_kill_xp),
                            daily_kill_xp = LEAST(@cap, daily_kills / @killsPerXp)
                        WHERE character_id = @character
                        """,
                        connection);
                    killXp.Parameters.AddWithValue("character", characterId);
                    killXp.Parameters.AddWithValue("cap", DailyKillXpCap);
                    killXp.Parameters.AddWithValue("killsPerXp", KillsPerXp);
                    await killXp.ExecuteNonQueryAsync().ConfigureAwait(false);
                }

                await using (var bonus = new NpgsqlCommand(
                    """
                    UPDATE custom.character_battle_pass
                    SET xp = xp
                        + CASE WHEN NOT daily_bonus_claimed AND daily_kills >= @dailyGoal THEN @dailyBonus ELSE 0 END
                        + CASE WHEN NOT daily_dungeon_bonus_claimed AND daily_dungeons >= 1 THEN @dungeonBonus ELSE 0 END
                        + CASE WHEN NOT daily_event_bonus_claimed AND daily_events >= 1 THEN @eventBonus ELSE 0 END
                        + CASE WHEN NOT weekly_bonus_claimed AND weekly_kills >= @weeklyGoal THEN @weeklyBonus ELSE 0 END
                        + CASE WHEN NOT golden_bonus_claimed AND golden_kills >= @goldenGoal THEN @goldenBonus ELSE 0 END
                        + CASE WHEN NOT weekly_reset_bonus_claimed AND weekly_resets >= @resetGoal THEN @resetBonus ELSE 0 END,
                        daily_bonus_claimed = daily_bonus_claimed OR daily_kills >= @dailyGoal,
                        daily_dungeon_bonus_claimed = daily_dungeon_bonus_claimed OR daily_dungeons >= 1,
                        daily_event_bonus_claimed = daily_event_bonus_claimed OR daily_events >= 1,
                        weekly_bonus_claimed = weekly_bonus_claimed OR weekly_kills >= @weeklyGoal,
                        golden_bonus_claimed = golden_bonus_claimed OR golden_kills >= @goldenGoal,
                        weekly_reset_bonus_claimed = weekly_reset_bonus_claimed OR weekly_resets >= @resetGoal
                    WHERE character_id = @character
                    """,
                    connection))
                {
                    bonus.Parameters.AddWithValue("character", characterId);
                    bonus.Parameters.AddWithValue("dailyGoal", DailyKillGoal);
                    bonus.Parameters.AddWithValue("weeklyGoal", WeeklyKillGoal);
                    bonus.Parameters.AddWithValue("goldenGoal", GoldenKillGoal);
                    bonus.Parameters.AddWithValue("resetGoal", WeeklyResetGoal);
                    bonus.Parameters.AddWithValue("dailyBonus", DailyKillBonusXp);
                    bonus.Parameters.AddWithValue("dungeonBonus", DailyDungeonBonusXp);
                    bonus.Parameters.AddWithValue("eventBonus", DailyEventBonusXp);
                    bonus.Parameters.AddWithValue("weeklyBonus", WeeklyKillBonusXp);
                    bonus.Parameters.AddWithValue("goldenBonus", GoldenBonusXp);
                    bonus.Parameters.AddWithValue("resetBonus", WeeklyResetBonusXp);
                    await bonus.ExecuteNonQueryAsync().ConfigureAwait(false);
                }

                await using var level = new NpgsqlCommand(
                    """
                    UPDATE custom.character_battle_pass
                    SET level = LEAST(@maxLevel, 1 + (xp / @xpPerLevel))
                    WHERE character_id = @character
                    """,
                    connection);
                level.Parameters.AddWithValue("character", characterId);
                level.Parameters.AddWithValue("maxLevel", MaxLevel);
                level.Parameters.AddWithValue("xpPerLevel", XpPerLevel);
                await level.ExecuteNonQueryAsync().ConfigureAwait(false);
            }
        }
        catch (Exception ex)
        {
            CustomDbHelper.LogFailure(player.Logger, ex, "pass-progress");
        }
    }

    private static async Task EnsureAsync(Player player, Guid characterId)
    {
        var connection = await CustomDbHelper.TryOpenAsync(player.Logger).ConfigureAwait(false);
        if (connection is null)
        {
            return;
        }

        try
        {
            await using (connection)
            {
                await EnsureRowAsync(connection, characterId).ConfigureAwait(false);
            }
        }
        catch (Exception ex)
        {
            CustomDbHelper.LogFailure(player.Logger, ex, "pass-ensure");
        }
    }

    private static async Task EnsureRowAsync(NpgsqlConnection connection, Guid characterId)
    {
        await using var command = new NpgsqlCommand(
            """
            INSERT INTO custom.character_battle_pass (character_id, season)
            VALUES (@character, @season)
            ON CONFLICT (character_id) DO NOTHING
            """,
            connection);
        command.Parameters.AddWithValue("character", characterId);
        command.Parameters.AddWithValue("season", Season);
        await command.ExecuteNonQueryAsync().ConfigureAwait(false);
    }

    private static async Task RefreshPeriodsAsync(NpgsqlConnection connection, Guid characterId)
    {
        await using var command = new NpgsqlCommand(
            """
            UPDATE custom.character_battle_pass
            SET daily_kills = CASE WHEN last_daily_reset < (now() AT TIME ZONE 'America/Sao_Paulo')::date THEN 0 ELSE daily_kills END,
                daily_bonus_claimed = CASE WHEN last_daily_reset < (now() AT TIME ZONE 'America/Sao_Paulo')::date THEN false ELSE daily_bonus_claimed END,
                daily_kill_xp = CASE WHEN last_daily_reset < (now() AT TIME ZONE 'America/Sao_Paulo')::date THEN 0 ELSE daily_kill_xp END,
                daily_events = CASE WHEN last_daily_reset < (now() AT TIME ZONE 'America/Sao_Paulo')::date THEN 0 ELSE daily_events END,
                daily_dungeons = CASE WHEN last_daily_reset < (now() AT TIME ZONE 'America/Sao_Paulo')::date THEN 0 ELSE daily_dungeons END,
                daily_event_bonus_claimed = CASE WHEN last_daily_reset < (now() AT TIME ZONE 'America/Sao_Paulo')::date THEN false ELSE daily_event_bonus_claimed END,
                daily_dungeon_bonus_claimed = CASE WHEN last_daily_reset < (now() AT TIME ZONE 'America/Sao_Paulo')::date THEN false ELSE daily_dungeon_bonus_claimed END,
                last_daily_reset = (now() AT TIME ZONE 'America/Sao_Paulo')::date,
                weekly_kills = CASE WHEN last_weekly_reset < date_trunc('week', now() AT TIME ZONE 'America/Sao_Paulo')::date THEN 0 ELSE weekly_kills END,
                golden_kills = CASE WHEN last_weekly_reset < date_trunc('week', now() AT TIME ZONE 'America/Sao_Paulo')::date THEN 0 ELSE golden_kills END,
                weekly_bonus_claimed = CASE WHEN last_weekly_reset < date_trunc('week', now() AT TIME ZONE 'America/Sao_Paulo')::date THEN false ELSE weekly_bonus_claimed END,
                golden_bonus_claimed = CASE WHEN last_weekly_reset < date_trunc('week', now() AT TIME ZONE 'America/Sao_Paulo')::date THEN false ELSE golden_bonus_claimed END,
                weekly_resets = CASE WHEN last_weekly_reset < date_trunc('week', now() AT TIME ZONE 'America/Sao_Paulo')::date THEN 0 ELSE weekly_resets END,
                weekly_reset_bonus_claimed = CASE WHEN last_weekly_reset < date_trunc('week', now() AT TIME ZONE 'America/Sao_Paulo')::date THEN false ELSE weekly_reset_bonus_claimed END,
                last_weekly_reset = date_trunc('week', now() AT TIME ZONE 'America/Sao_Paulo')::date
            WHERE character_id = @character
            """,
            connection);
        command.Parameters.AddWithValue("character", characterId);
        await command.ExecuteNonQueryAsync().ConfigureAwait(false);
    }

    private static async Task<(string Label, int Zen)?> LoadRewardAsync(NpgsqlConnection connection, int level, string track)
    {
        await using var command = new NpgsqlCommand(
            "SELECT reward_label, zen_amount FROM custom.battle_pass_reward WHERE season = @season AND level = @level AND track = @track",
            connection);
        command.Parameters.AddWithValue("season", Season);
        command.Parameters.AddWithValue("level", level);
        command.Parameters.AddWithValue("track", track);
        await using var reader = await command.ExecuteReaderAsync().ConfigureAwait(false);
        if (!await reader.ReadAsync().ConfigureAwait(false))
        {
            return null;
        }

        return (reader.GetString(0), reader.GetInt32(1));
    }

    private static async Task RecordClaimAsync(NpgsqlConnection connection, Guid characterId, int level, string track, string label, int zen)
    {
        await using (var insert = new NpgsqlCommand(
            """
            INSERT INTO custom.battle_pass_claim (character_id, season, track, level, reward_label, zen_amount)
            VALUES (@character, @season, @track, @level, @label, @zen)
            ON CONFLICT (character_id, season, track, level) DO NOTHING
            """,
            connection))
        {
            insert.Parameters.AddWithValue("character", characterId);
            insert.Parameters.AddWithValue("season", Season);
            insert.Parameters.AddWithValue("track", track);
            insert.Parameters.AddWithValue("level", level);
            insert.Parameters.AddWithValue("label", label);
            insert.Parameters.AddWithValue("zen", zen);
            await insert.ExecuteNonQueryAsync().ConfigureAwait(false);
        }

        var column = track == "premium" ? "claimed_premium_level" : "claimed_free_level";
        await using var update = new NpgsqlCommand(
            $"UPDATE custom.character_battle_pass SET {column} = GREATEST({column}, @level) WHERE character_id = @character",
            connection);
        update.Parameters.AddWithValue("level", level);
        update.Parameters.AddWithValue("character", characterId);
        await update.ExecuteNonQueryAsync().ConfigureAwait(false);
    }
}
