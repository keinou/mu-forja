// <copyright file="BestiaryService.cs" company="MUnique">
// Licensed under the MIT License. See LICENSE file in the project root for full license information.
// </copyright>

namespace MUnique.OpenMU.GameLogic.PlugIns.CustomFeatures;

using Microsoft.Extensions.Logging;
using MUnique.OpenMU.AttributeSystem;
using MUnique.OpenMU.GameLogic.Attributes;
using Npgsql;

/// <summary>
/// Per-character bestiary progress and permanent miniature-pet bonuses.
/// </summary>
internal static class BestiaryService
{
    private const float MaxHealthCap = 120f;
    private const float DamageCap = 30f;
    private const float DefenseCap = 30f;
    private const float MoneyCap = 0.10f;

    /// <summary>
    /// Records one kill and returns an unlock message when the pet is newly unlocked.
    /// </summary>
    /// <param name="player">The killer.</param>
    /// <param name="monsterNumber">The monster number.</param>
    /// <returns>The unlock announcement, if the pet was unlocked by this kill.</returns>
    internal static async Task<string?> RecordKillAsync(Player player, short monsterNumber)
    {
        if (player.SelectedCharacter is not { } character)
        {
            return null;
        }

        var connection = await CustomDbHelper.TryOpenAsync(player.Logger).ConfigureAwait(false);
        if (connection is null)
        {
            return null;
        }

        try
        {
            await using (connection)
            {
                await using var upsert = new NpgsqlCommand(
                    """
                    INSERT INTO custom.character_bestiary (character_id, monster_number, kills)
                    SELECT @character, c.monster_number, 1
                    FROM custom.bestiary_pet_catalog c
                    WHERE c.monster_number = @monster
                    ON CONFLICT (character_id, monster_number)
                    DO UPDATE SET kills = custom.character_bestiary.kills + 1
                    RETURNING kills, unlocked_at
                    """,
                    connection);
                upsert.Parameters.AddWithValue("character", character.Id);
                upsert.Parameters.AddWithValue("monster", (int)monsterNumber);
                await using var reader = await upsert.ExecuteReaderAsync().ConfigureAwait(false);
                if (!await reader.ReadAsync().ConfigureAwait(false))
                {
                    return null;
                }

                var kills = reader.GetInt32(0);
                var alreadyUnlocked = !await reader.IsDBNullAsync(1).ConfigureAwait(false);
                await reader.CloseAsync().ConfigureAwait(false);
                if (alreadyUnlocked)
                {
                    return null;
                }

                await using var unlock = new NpgsqlCommand(
                    """
                    UPDATE custom.character_bestiary b
                    SET unlocked_at = now()
                    FROM custom.bestiary_pet_catalog c
                    WHERE b.character_id = @character
                      AND b.monster_number = @monster
                      AND c.monster_number = b.monster_number
                      AND b.unlocked_at IS NULL
                      AND b.kills >= c.kills_required
                    RETURNING c.monster_name, c.bonus_label
                    """,
                    connection);
                unlock.Parameters.AddWithValue("character", character.Id);
                unlock.Parameters.AddWithValue("monster", (int)monsterNumber);
                await using var unlocked = await unlock.ExecuteReaderAsync().ConfigureAwait(false);
                if (!await unlocked.ReadAsync().ConfigureAwait(false))
                {
                    return null;
                }

                var name = unlocked.GetString(0);
                var bonus = unlocked.GetString(1);
                _ = kills;
                return $"Bestiário: pet {name} desbloqueado! Bônus permanente {bonus} (vale mesmo sem equipar). Use /pet {name}";
            }
        }
        catch (Exception ex)
        {
            CustomDbHelper.LogFailure(player.Logger, ex, "bestiary-kill");
            return null;
        }
    }

    /// <summary>
    /// Loads unlocked pet bonuses and applies the capped totals to the player.
    /// </summary>
    /// <param name="player">The player.</param>
    /// <returns>A task.</returns>
    internal static async Task ApplyUnlockedBonusesAsync(Player player)
    {
        if (player.SelectedCharacter is not { } character || player.Attributes is null)
        {
            return;
        }

        var totals = await LoadTotalsAsync(player, character.Id).ConfigureAwait(false);
        if (totals is null)
        {
            return;
        }

        var elements = new List<(IElement Element, AttributeDefinition Attribute)>();
        if (totals.Health > 0)
        {
            elements.Add((CustomAttributeBonus.AddRaw(totals.Health), Stats.MaximumHealth));
        }

        if (totals.Phys > 0)
        {
            elements.Add((CustomAttributeBonus.AddRaw(totals.Phys), Stats.MinimumPhysBaseDmg));
            elements.Add((CustomAttributeBonus.AddRaw(totals.Phys), Stats.MaximumPhysBaseDmg));
        }

        if (totals.Wiz > 0)
        {
            elements.Add((CustomAttributeBonus.AddRaw(totals.Wiz), Stats.MinimumWizBaseDmg));
            elements.Add((CustomAttributeBonus.AddRaw(totals.Wiz), Stats.MaximumWizBaseDmg));
        }

        if (totals.Defense > 0)
        {
            elements.Add((CustomAttributeBonus.AddRaw(totals.Defense), Stats.DefenseBase));
        }

        if (totals.Money > 0)
        {
            elements.Add((CustomAttributeBonus.AddRaw(totals.Money), Stats.MoneyAmountRate));
        }

        CustomAttributeBonus.Replace(player, "bestiary", elements);
    }

    /// <summary>
    /// Builds the /bestiary chat summary.
    /// </summary>
    /// <param name="player">The player.</param>
    /// <returns>Lines to show.</returns>
    internal static async Task<IReadOnlyList<string>> DescribeAsync(Player player)
    {
        if (player.SelectedCharacter is not { } character)
        {
            return ["Entre no mundo com um personagem para ver o bestiário."];
        }

        var connection = await CustomDbHelper.TryOpenAsync(player.Logger).ConfigureAwait(false);
        if (connection is null)
        {
            return ["Bestiário indisponível no momento."];
        }

        try
        {
            await using (connection)
            {
                var lines = new List<string>();
                await using (var summary = new NpgsqlCommand(
                    """
                    SELECT
                      (SELECT count(*) FROM custom.bestiary_pet_catalog) AS catalog,
                      count(*) FILTER (WHERE b.unlocked_at IS NOT NULL) AS unlocked,
                      COALESCE(max(c.monster_name) FILTER (WHERE b.equipped), '') AS equipped
                    FROM custom.character_bestiary b
                    JOIN custom.bestiary_pet_catalog c ON c.monster_number = b.monster_number
                    WHERE b.character_id = @character
                    """,
                    connection))
                {
                    summary.Parameters.AddWithValue("character", character.Id);
                    await using var reader = await summary.ExecuteReaderAsync().ConfigureAwait(false);
                    if (await reader.ReadAsync().ConfigureAwait(false))
                    {
                        var catalog = reader.GetInt64(0);
                        var unlocked = reader.GetInt64(1);
                        var equipped = reader.GetString(2);
                        lines.Add($"Bestiário de {character.Name}: {unlocked}/{catalog} pets desbloqueados.");
                        lines.Add(string.IsNullOrEmpty(equipped) ? "Pet equipado: nenhum. Use /pet <nome|numero>." : $"Pet equipado: {equipped}. Use /pet off para remover.");
                    }
                }

                var totals = await LoadTotalsAsync(player, character.Id, connection).ConfigureAwait(false);
                if (totals is not null)
                {
                    lines.Add($"Bônus permanentes: +{totals.Health:0} HP, +{totals.Phys:0} dano físico, +{totals.Wiz:0} dano mágico, +{totals.Defense:0} defesa, +{totals.Money * 100:0.#}% zen.");
                }

                await using (var progress = new NpgsqlCommand(
                    """
                    SELECT c.monster_name, b.kills, c.kills_required
                    FROM custom.character_bestiary b
                    JOIN custom.bestiary_pet_catalog c ON c.monster_number = b.monster_number
                    WHERE b.character_id = @character AND b.unlocked_at IS NULL
                    ORDER BY (b.kills::float / GREATEST(c.kills_required, 1)) DESC, b.kills DESC
                    LIMIT 3
                    """,
                    connection))
                {
                    progress.Parameters.AddWithValue("character", character.Id);
                    await using var reader = await progress.ExecuteReaderAsync().ConfigureAwait(false);
                    while (await reader.ReadAsync().ConfigureAwait(false))
                    {
                        lines.Add($"Progresso: {reader.GetString(0)} {reader.GetInt32(1)}/{reader.GetInt32(2)}");
                    }
                }

                return lines;
            }
        }
        catch (Exception ex)
        {
            CustomDbHelper.LogFailure(player.Logger, ex, "bestiary-describe");
            return ["Bestiário indisponível no momento."];
        }
    }

    /// <summary>
    /// Equips or unequips a pet for the character.
    /// </summary>
    /// <param name="player">The player.</param>
    /// <param name="argument">Monster name, number, or off.</param>
    /// <returns>The result message.</returns>
    internal static async Task<string> EquipAsync(Player player, string argument)
    {
        if (player.SelectedCharacter is not { } character)
        {
            return "Entre no mundo com um personagem para usar /pet.";
        }

        var connection = await CustomDbHelper.TryOpenAsync(player.Logger).ConfigureAwait(false);
        if (connection is null)
        {
            return "Pets indisponíveis no momento.";
        }

        try
        {
            await using (connection)
            {
                if (argument.Equals("off", StringComparison.OrdinalIgnoreCase))
                {
                    await using var off = new NpgsqlCommand(
                        "UPDATE custom.character_bestiary SET equipped = false WHERE character_id = @character AND equipped",
                        connection);
                    off.Parameters.AddWithValue("character", character.Id);
                    await off.ExecuteNonQueryAsync().ConfigureAwait(false);
                    return "Pet removido.";
                }

                int? number = int.TryParse(argument, out var parsed) ? parsed : null;
                await using var find = new NpgsqlCommand(
                    """
                    SELECT c.monster_number, c.monster_name, b.unlocked_at IS NOT NULL AS unlocked
                    FROM custom.bestiary_pet_catalog c
                    LEFT JOIN custom.character_bestiary b
                      ON b.monster_number = c.monster_number AND b.character_id = @character
                    WHERE (@number IS NOT NULL AND c.monster_number = @number)
                       OR (@number IS NULL AND lower(c.monster_name) = lower(@name))
                    ORDER BY c.monster_number
                    LIMIT 5
                    """,
                    connection);
                find.Parameters.AddWithValue("character", character.Id);
                find.Parameters.Add("number", NpgsqlTypes.NpgsqlDbType.Integer).Value = number.HasValue ? number.Value : DBNull.Value;
                find.Parameters.AddWithValue("name", argument);
                var matches = new List<(int Number, string Name, bool Unlocked)>();
                await using (var reader = await find.ExecuteReaderAsync().ConfigureAwait(false))
                {
                    while (await reader.ReadAsync().ConfigureAwait(false))
                    {
                        matches.Add((reader.GetInt32(0), reader.GetString(1), reader.GetBoolean(2)));
                    }
                }

                if (matches.Count == 0)
                {
                    return "Pet não encontrado. Use o nome ou o número do monstro, ou /pet off.";
                }

                var chosen = matches.FirstOrDefault(m => m.Unlocked);
                if (chosen.Name is null)
                {
                    return $"{matches[0].Name} ainda não foi desbloqueado neste personagem.";
                }

                await using (var clear = new NpgsqlCommand(
                    "UPDATE custom.character_bestiary SET equipped = false WHERE character_id = @character AND equipped",
                    connection))
                {
                    clear.Parameters.AddWithValue("character", character.Id);
                    await clear.ExecuteNonQueryAsync().ConfigureAwait(false);
                }

                await using (var equip = new NpgsqlCommand(
                    "UPDATE custom.character_bestiary SET equipped = true WHERE character_id = @character AND monster_number = @monster AND unlocked_at IS NOT NULL",
                    connection))
                {
                    equip.Parameters.AddWithValue("character", character.Id);
                    equip.Parameters.AddWithValue("monster", chosen.Number);
                    await equip.ExecuteNonQueryAsync().ConfigureAwait(false);
                }

                return $"Pet equipado: {chosen.Name}. Ele aparece em miniatura no client web.";
            }
        }
        catch (Exception ex)
        {
            CustomDbHelper.LogFailure(player.Logger, ex, "pet-equip");
            return "Não foi possível alterar o pet agora.";
        }
    }

    private static async Task<BonusTotals?> LoadTotalsAsync(Player player, Guid characterId, NpgsqlConnection? existing = null)
    {
        var owns = existing is null;
        var connection = existing ?? await CustomDbHelper.TryOpenAsync(player.Logger).ConfigureAwait(false);
        if (connection is null)
        {
            return null;
        }

        try
        {
            await using var command = new NpgsqlCommand(
                """
                SELECT c.bonus_stat, COALESCE(sum(c.bonus_value), 0)
                FROM custom.character_bestiary b
                JOIN custom.bestiary_pet_catalog c ON c.monster_number = b.monster_number
                WHERE b.character_id = @character AND b.unlocked_at IS NOT NULL
                GROUP BY c.bonus_stat
                """,
                connection);
            command.Parameters.AddWithValue("character", characterId);
            var totals = new BonusTotals();
            await using var reader = await command.ExecuteReaderAsync().ConfigureAwait(false);
            while (await reader.ReadAsync().ConfigureAwait(false))
            {
                var stat = reader.GetString(0);
                var value = reader.GetFloat(1);
                switch (stat)
                {
                    case "max_hp":
                        totals.Health = Math.Min(MaxHealthCap, value);
                        break;
                    case "phys_dmg":
                        totals.Phys = Math.Min(DamageCap, value);
                        break;
                    case "wiz_dmg":
                        totals.Wiz = Math.Min(DamageCap, value);
                        break;
                    case "defense":
                        totals.Defense = Math.Min(DefenseCap, value);
                        break;
                    case "money":
                        totals.Money = Math.Min(MoneyCap, value);
                        break;
                }
            }

            return totals;
        }
        catch (Exception ex)
        {
            CustomDbHelper.LogFailure(player.Logger, ex, "bestiary-totals");
            return null;
        }
        finally
        {
            if (owns)
            {
                await connection.DisposeAsync().ConfigureAwait(false);
            }
        }
    }

    private sealed class BonusTotals
    {
        public float Health { get; set; }

        public float Phys { get; set; }

        public float Wiz { get; set; }

        public float Defense { get; set; }

        public float Money { get; set; }
    }
}
