// <copyright file="DungeonChatCommandPlugIn.cs" company="MUnique">
// Licensed under the MIT License. See LICENSE file in the project root for full license information.
// </copyright>

namespace MUnique.OpenMU.GameLogic.PlugIns.ChatCommands;

using System.Globalization;
using System.Runtime.InteropServices;
using MUnique.OpenMU.GameLogic.PlugIns.CustomFeatures;
using MUnique.OpenMU.PlugIns;

/// <summary>
/// Enters or leaves an instanced dungeon (used by the Dungeon UI buttons).
/// </summary>
[Guid("6E2C1A90-4B77-4E2A-9C31-0A7F5D8B1020")]
[PlugIn]
[Display(Name = "DungeonChatCommandPlugIn", Description = "Enters or leaves an instanced dungeon (Cripta da Forja).")]
public class DungeonChatCommandPlugIn : IChatCommandPlugIn
{
    private const string Command = "/dungeon";

    /// <inheritdoc />
    public string Key => Command;

    /// <inheritdoc />
    public CharacterStatus MinCharacterStatusRequirement => CharacterStatus.Normal;

    /// <inheritdoc />
    public async ValueTask HandleCommandAsync(Player player, string command)
    {
        try
        {
            var parts = command.Split(' ', StringSplitOptions.RemoveEmptyEntries);
            if (parts.Length < 2)
            {
                await player.ShowBlueMessageAsync("[Dungeon] Use a aba Dungeon (F7) ou /dungeon enter <1..5> [party] | /dungeon leave").ConfigureAwait(false);
                return;
            }

            var sub = parts[1].ToLowerInvariant();
            if (sub is "leave" or "sair")
            {
                await InstancedDungeonService.LeaveAsync(player, true).ConfigureAwait(false);
                return;
            }

            if (sub is "enter" or "entrar")
            {
                if (parts.Length < 3 || !int.TryParse(parts[2], NumberStyles.Integer, CultureInfo.InvariantCulture, out var tier))
                {
                    await player.ShowBlueMessageAsync("[Dungeon] Informe o Tier (1 a 5).").ConfigureAwait(false);
                    return;
                }

                var includeParty = parts.Length >= 4 && parts[3].Equals("party", StringComparison.OrdinalIgnoreCase);
                await InstancedDungeonService.EnterAsync(player, tier, includeParty).ConfigureAwait(false);
                return;
            }

            await player.ShowBlueMessageAsync("[Dungeon] Subcomando inválido. Use a janela Dungeon (F7).").ConfigureAwait(false);
        }
        catch (Exception ex)
        {
            player.Logger.LogWarning(ex, "Custom chat command {Command} failed.", Command);
            await player.ShowBlueMessageAsync("[Dungeon] Não foi possível executar esta ação agora.").ConfigureAwait(false);
        }
    }
}
