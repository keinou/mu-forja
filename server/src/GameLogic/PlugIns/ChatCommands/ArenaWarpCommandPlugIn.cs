// <copyright file="ArenaWarpCommandPlugIn.cs" company="MUnique">
// Licensed under the MIT License. See LICENSE file in the project root for full license information.
// </copyright>

namespace MUnique.OpenMU.GameLogic.PlugIns.ChatCommands;

using System.Globalization;
using System.Runtime.InteropServices;
using MUnique.OpenMU.GameLogic.Attributes;
using MUnique.OpenMU.GameLogic.PlayerActions;
using MUnique.OpenMU.Pathfinding;
using MUnique.OpenMU.PlugIns;

/// <summary>
/// Shared warp logic for the Arena cage commands.
/// </summary>
internal static class ArenaWarp
{
    internal const ushort ArenaMapNumber = 6;
    internal const int MinimumLevel = 50;

    internal static async ValueTask WarpAsync(Player player, string command, byte x, byte y, string destination)
    {
        if (player.SelectedCharacter is null || player.CurrentMap is null)
        {
            return;
        }

        if (!player.IsAlive || player.IsTeleporting || player.CurrentMiniGame is not null)
        {
            await player.ShowBlueMessageAsync("[Arena] Você precisa estar vivo, fora de um evento e sem estar teleportando para usar " + command + ".").ConfigureAwait(false);
            return;
        }

        var level = (int)(player.Attributes?[Stats.Level] ?? 0);
        if (level < MinimumLevel && player.SelectedCharacter.CharacterStatus != CharacterStatus.GameMaster)
        {
            await player.ShowBlueMessageAsync("[Arena] Você precisa ser level " + MinimumLevel + " para usar " + command + ".").ConfigureAwait(false);
            return;
        }

        var map = player.CurrentMap.MapId == ArenaMapNumber
            ? player.CurrentMap
            : await player.GameContext.GetMapAsync(ArenaMapNumber, true).ConfigureAwait(false);
        if (map is null || !map.Terrain.WalkMap[x, y])
        {
            await player.ShowBlueMessageAsync("[Arena] O destino não está disponível agora.").ConfigureAwait(false);
            return;
        }

        if (map.Definition.TryGetRequirementError(player, out var requirementError))
        {
            await player.ShowBlueMessageAsync("[Arena] " + requirementError).ConfigureAwait(false);
            return;
        }

        if (map == player.CurrentMap)
        {
            await player.MoveAsync(new Point(x, y)).ConfigureAwait(false);
        }
        else
        {
            await player.WarpToAsync(new ExitGate
            {
                Map = map.Definition,
                X1 = x,
                X2 = x,
                Y1 = y,
                Y2 = y,
            }).ConfigureAwait(false);
        }

        await player.ShowBlueMessageAsync("[Arena] Você foi para " + destination + " (" + x + ", " + y + ").").ConfigureAwait(false);
    }

    internal static bool TryParseArenaIndex(string command, out int index)
    {
        index = 0;
        var parts = command.Split(' ', StringSplitOptions.RemoveEmptyEntries);
        if (parts.Length == 1)
        {
            return true;
        }

        if (parts.Length == 2 && int.TryParse(parts[1], NumberStyles.Integer, CultureInfo.InvariantCulture, out var parsed) && parsed >= 1 && parsed <= 12)
        {
            index = parsed;
            return true;
        }

        return false;
    }
}

internal static class ArenaDestinations
{
    internal static (byte X, byte Y, string Name) Get(int index) => index switch
    {
        1 => (10, 38, "a gaiola 1 (Lost Tower: Death Knight e Devil)"),
        2 => (29, 38, "a gaiola 2 (Lost Tower: Death Gorgon e Death Cow)"),
        3 => (46, 38, "a gaiola 3 (Atlans: Lizard King e Silver Valkyrie)"),
        4 => (10, 56, "a gaiola 4 (Tarkan: Tantallos e Beam Knight)"),
        5 => (29, 56, "a gaiola 5 (Icarus: Phantom Knight e Great Drakan)"),
        6 => (46, 56, "a gaiola 6 (Aida: Bloody Death Rider e Bloody Golem)"),
        7 => (10, 74, "a gaiola 7 (Kanturu I: Gigantis Warrior e Genocider Warrior)"),
        8 => (29, 74, "a gaiola 8 (Kanturu III: Persona e Dreadfear)"),
        9 => (46, 78, "a gaiola 9 (Karutan 1: Crypta e Crypos)"),
        10 => (47, 88, "a gaiola 10 (Karutan 2: Condra e Narcondra)"),
        11 => (10, 92, "a gaiola 11 (Swamp of Calmness: Ice Napin e Shadow Master)"),
        12 => (29, 92, "a gaiola 12 (Raklion: Dark Coolutin e Dark Iron Knight)"),
        _ => (65, 50, "a entrada da Arena"),
    };
}

/// <summary>Warps to the Arena entrance, or to a cage with /arena 1 .. /arena 12.</summary>
[Guid("A1500001-0000-4000-8000-000000000000")]
[PlugIn]
[Display(Name = "ArenaWarpCommandPlugIn", Description = "Leva o jogador para a entrada da Arena ou para uma gaiola.")]
public class ArenaWarpCommandPlugIn : IChatCommandPlugIn
{
    /// <inheritdoc />
    public string Key => "/arena";

    /// <inheritdoc />
    public CharacterStatus MinCharacterStatusRequirement => CharacterStatus.Normal;

    /// <inheritdoc />
    public async ValueTask HandleCommandAsync(Player player, string command)
    {
        try
        {
            if (!ArenaWarp.TryParseArenaIndex(command, out var index))
            {
                await player.ShowBlueMessageAsync("[Arena] Use /arena, /arena1 até /arena12, ou /arena 1 até /arena 12.").ConfigureAwait(false);
                return;
            }

            var target = ArenaDestinations.Get(index);
            await ArenaWarp.WarpAsync(player, "/arena", target.X, target.Y, target.Name).ConfigureAwait(false);
        }
        catch (Exception ex)
        {
            player.Logger.LogWarning(ex, "Custom chat command /arena failed.");
            await player.ShowBlueMessageAsync("[Arena] Não foi possível executar este comando agora.").ConfigureAwait(false);
        }
    }
}

[Guid("A1500001-0000-4000-8000-000000000001")]
[PlugIn]
[Display(Name = "Arena1WarpCommandPlugIn", Description = "Leva o jogador para a gaiola 1 da Arena.")]
public class Arena1WarpCommandPlugIn : IChatCommandPlugIn
{
    public string Key => "/arena1";
    public CharacterStatus MinCharacterStatusRequirement => CharacterStatus.Normal;
    public async ValueTask HandleCommandAsync(Player player, string command)
    {
        try
        {
            var t = ArenaDestinations.Get(1);
            await ArenaWarp.WarpAsync(player, this.Key, t.X, t.Y, t.Name).ConfigureAwait(false);
        }
        catch (Exception ex)
        {
            player.Logger.LogWarning(ex, "Custom chat command {Command} failed.", this.Key);
            await player.ShowBlueMessageAsync("[Arena] Não foi possível executar este comando agora.").ConfigureAwait(false);
        }
    }
}


[Guid("A1500001-0000-4000-8000-000000000002")]
[PlugIn]
[Display(Name = "Arena2WarpCommandPlugIn", Description = "Leva o jogador para a gaiola 2 da Arena.")]
public class Arena2WarpCommandPlugIn : IChatCommandPlugIn
{
    public string Key => "/arena2";
    public CharacterStatus MinCharacterStatusRequirement => CharacterStatus.Normal;
    public async ValueTask HandleCommandAsync(Player player, string command)
    {
        try
        {
            var t = ArenaDestinations.Get(2);
            await ArenaWarp.WarpAsync(player, this.Key, t.X, t.Y, t.Name).ConfigureAwait(false);
        }
        catch (Exception ex)
        {
            player.Logger.LogWarning(ex, "Custom chat command {Command} failed.", this.Key);
            await player.ShowBlueMessageAsync("[Arena] Não foi possível executar este comando agora.").ConfigureAwait(false);
        }
    }
}


[Guid("A1500001-0000-4000-8000-000000000003")]
[PlugIn]
[Display(Name = "Arena3WarpCommandPlugIn", Description = "Leva o jogador para a gaiola 3 da Arena.")]
public class Arena3WarpCommandPlugIn : IChatCommandPlugIn
{
    public string Key => "/arena3";
    public CharacterStatus MinCharacterStatusRequirement => CharacterStatus.Normal;
    public async ValueTask HandleCommandAsync(Player player, string command)
    {
        try
        {
            var t = ArenaDestinations.Get(3);
            await ArenaWarp.WarpAsync(player, this.Key, t.X, t.Y, t.Name).ConfigureAwait(false);
        }
        catch (Exception ex)
        {
            player.Logger.LogWarning(ex, "Custom chat command {Command} failed.", this.Key);
            await player.ShowBlueMessageAsync("[Arena] Não foi possível executar este comando agora.").ConfigureAwait(false);
        }
    }
}


[Guid("A1500001-0000-4000-8000-000000000004")]
[PlugIn]
[Display(Name = "Arena4WarpCommandPlugIn", Description = "Leva o jogador para a gaiola 4 da Arena.")]
public class Arena4WarpCommandPlugIn : IChatCommandPlugIn
{
    public string Key => "/arena4";
    public CharacterStatus MinCharacterStatusRequirement => CharacterStatus.Normal;
    public async ValueTask HandleCommandAsync(Player player, string command)
    {
        try
        {
            var t = ArenaDestinations.Get(4);
            await ArenaWarp.WarpAsync(player, this.Key, t.X, t.Y, t.Name).ConfigureAwait(false);
        }
        catch (Exception ex)
        {
            player.Logger.LogWarning(ex, "Custom chat command {Command} failed.", this.Key);
            await player.ShowBlueMessageAsync("[Arena] Não foi possível executar este comando agora.").ConfigureAwait(false);
        }
    }
}


[Guid("A1500001-0000-4000-8000-000000000005")]
[PlugIn]
[Display(Name = "Arena5WarpCommandPlugIn", Description = "Leva o jogador para a gaiola 5 da Arena.")]
public class Arena5WarpCommandPlugIn : IChatCommandPlugIn
{
    public string Key => "/arena5";
    public CharacterStatus MinCharacterStatusRequirement => CharacterStatus.Normal;
    public async ValueTask HandleCommandAsync(Player player, string command)
    {
        try
        {
            var t = ArenaDestinations.Get(5);
            await ArenaWarp.WarpAsync(player, this.Key, t.X, t.Y, t.Name).ConfigureAwait(false);
        }
        catch (Exception ex)
        {
            player.Logger.LogWarning(ex, "Custom chat command {Command} failed.", this.Key);
            await player.ShowBlueMessageAsync("[Arena] Não foi possível executar este comando agora.").ConfigureAwait(false);
        }
    }
}


[Guid("A1500001-0000-4000-8000-000000000006")]
[PlugIn]
[Display(Name = "Arena6WarpCommandPlugIn", Description = "Leva o jogador para a gaiola 6 da Arena.")]
public class Arena6WarpCommandPlugIn : IChatCommandPlugIn
{
    public string Key => "/arena6";
    public CharacterStatus MinCharacterStatusRequirement => CharacterStatus.Normal;
    public async ValueTask HandleCommandAsync(Player player, string command)
    {
        try
        {
            var t = ArenaDestinations.Get(6);
            await ArenaWarp.WarpAsync(player, this.Key, t.X, t.Y, t.Name).ConfigureAwait(false);
        }
        catch (Exception ex)
        {
            player.Logger.LogWarning(ex, "Custom chat command {Command} failed.", this.Key);
            await player.ShowBlueMessageAsync("[Arena] Não foi possível executar este comando agora.").ConfigureAwait(false);
        }
    }
}


[Guid("A1500001-0000-4000-8000-000000000007")]
[PlugIn]
[Display(Name = "Arena7WarpCommandPlugIn", Description = "Leva o jogador para a gaiola 7 da Arena.")]
public class Arena7WarpCommandPlugIn : IChatCommandPlugIn
{
    public string Key => "/arena7";
    public CharacterStatus MinCharacterStatusRequirement => CharacterStatus.Normal;
    public async ValueTask HandleCommandAsync(Player player, string command)
    {
        try
        {
            var t = ArenaDestinations.Get(7);
            await ArenaWarp.WarpAsync(player, this.Key, t.X, t.Y, t.Name).ConfigureAwait(false);
        }
        catch (Exception ex)
        {
            player.Logger.LogWarning(ex, "Custom chat command {Command} failed.", this.Key);
            await player.ShowBlueMessageAsync("[Arena] Não foi possível executar este comando agora.").ConfigureAwait(false);
        }
    }
}


[Guid("A1500001-0000-4000-8000-000000000008")]
[PlugIn]
[Display(Name = "Arena8WarpCommandPlugIn", Description = "Leva o jogador para a gaiola 8 da Arena.")]
public class Arena8WarpCommandPlugIn : IChatCommandPlugIn
{
    public string Key => "/arena8";
    public CharacterStatus MinCharacterStatusRequirement => CharacterStatus.Normal;
    public async ValueTask HandleCommandAsync(Player player, string command)
    {
        try
        {
            var t = ArenaDestinations.Get(8);
            await ArenaWarp.WarpAsync(player, this.Key, t.X, t.Y, t.Name).ConfigureAwait(false);
        }
        catch (Exception ex)
        {
            player.Logger.LogWarning(ex, "Custom chat command {Command} failed.", this.Key);
            await player.ShowBlueMessageAsync("[Arena] Não foi possível executar este comando agora.").ConfigureAwait(false);
        }
    }
}


[Guid("A1500001-0000-4000-8000-000000000009")]
[PlugIn]
[Display(Name = "Arena9WarpCommandPlugIn", Description = "Leva o jogador para a gaiola 9 da Arena.")]
public class Arena9WarpCommandPlugIn : IChatCommandPlugIn
{
    public string Key => "/arena9";
    public CharacterStatus MinCharacterStatusRequirement => CharacterStatus.Normal;
    public async ValueTask HandleCommandAsync(Player player, string command)
    {
        try
        {
            var t = ArenaDestinations.Get(9);
            await ArenaWarp.WarpAsync(player, this.Key, t.X, t.Y, t.Name).ConfigureAwait(false);
        }
        catch (Exception ex)
        {
            player.Logger.LogWarning(ex, "Custom chat command {Command} failed.", this.Key);
            await player.ShowBlueMessageAsync("[Arena] Não foi possível executar este comando agora.").ConfigureAwait(false);
        }
    }
}


[Guid("A1500001-0000-4000-8000-000000000010")]
[PlugIn]
[Display(Name = "Arena10WarpCommandPlugIn", Description = "Leva o jogador para a gaiola 10 da Arena.")]
public class Arena10WarpCommandPlugIn : IChatCommandPlugIn
{
    public string Key => "/arena10";
    public CharacterStatus MinCharacterStatusRequirement => CharacterStatus.Normal;
    public async ValueTask HandleCommandAsync(Player player, string command)
    {
        try
        {
            var t = ArenaDestinations.Get(10);
            await ArenaWarp.WarpAsync(player, this.Key, t.X, t.Y, t.Name).ConfigureAwait(false);
        }
        catch (Exception ex)
        {
            player.Logger.LogWarning(ex, "Custom chat command {Command} failed.", this.Key);
            await player.ShowBlueMessageAsync("[Arena] Não foi possível executar este comando agora.").ConfigureAwait(false);
        }
    }
}


[Guid("A1500001-0000-4000-8000-000000000011")]
[PlugIn]
[Display(Name = "Arena11WarpCommandPlugIn", Description = "Leva o jogador para a gaiola 11 da Arena.")]
public class Arena11WarpCommandPlugIn : IChatCommandPlugIn
{
    public string Key => "/arena11";
    public CharacterStatus MinCharacterStatusRequirement => CharacterStatus.Normal;
    public async ValueTask HandleCommandAsync(Player player, string command)
    {
        try
        {
            var t = ArenaDestinations.Get(11);
            await ArenaWarp.WarpAsync(player, this.Key, t.X, t.Y, t.Name).ConfigureAwait(false);
        }
        catch (Exception ex)
        {
            player.Logger.LogWarning(ex, "Custom chat command {Command} failed.", this.Key);
            await player.ShowBlueMessageAsync("[Arena] Não foi possível executar este comando agora.").ConfigureAwait(false);
        }
    }
}


[Guid("A1500001-0000-4000-8000-000000000012")]
[PlugIn]
[Display(Name = "Arena12WarpCommandPlugIn", Description = "Leva o jogador para a gaiola 12 da Arena.")]
public class Arena12WarpCommandPlugIn : IChatCommandPlugIn
{
    public string Key => "/arena12";
    public CharacterStatus MinCharacterStatusRequirement => CharacterStatus.Normal;
    public async ValueTask HandleCommandAsync(Player player, string command)
    {
        try
        {
            var t = ArenaDestinations.Get(12);
            await ArenaWarp.WarpAsync(player, this.Key, t.X, t.Y, t.Name).ConfigureAwait(false);
        }
        catch (Exception ex)
        {
            player.Logger.LogWarning(ex, "Custom chat command {Command} failed.", this.Key);
            await player.ShowBlueMessageAsync("[Arena] Não foi possível executar este comando agora.").ConfigureAwait(false);
        }
    }
}
