// <copyright file="PetChatCommandPlugIn.cs" company="MUnique">
// Licensed under the MIT License. See LICENSE file in the project root for full license information.
// </copyright>

namespace MUnique.OpenMU.GameLogic.PlugIns.ChatCommands;

using System.Runtime.InteropServices;
using MUnique.OpenMU.GameLogic.PlugIns.CustomFeatures;
using MUnique.OpenMU.PlugIns;

/// <summary>
/// Equips or unequips an unlocked miniature monster pet.
/// </summary>
[Guid("6E2C1A90-4B77-4E2A-9C31-0A7F5D8B1005")]
[PlugIn]
[Display(Name = "PetChatCommandPlugIn", Description = "Equips or unequips an unlocked miniature monster pet.")]
public class PetChatCommandPlugIn : IChatCommandPlugIn
{
    private const string Command = "/pet";

    /// <inheritdoc />
    public string Key => Command;

    /// <inheritdoc />
    public CharacterStatus MinCharacterStatusRequirement => CharacterStatus.Normal;

    /// <inheritdoc />
    public async ValueTask HandleCommandAsync(Player player, string command)
    {
        try
        {
            var argument = command.Length > Command.Length ? command[Command.Length..].Trim() : string.Empty;
            if (argument.Length == 0)
            {
                await player.ShowBlueMessageAsync("Use /pet <nome|numero> ou /pet off.").ConfigureAwait(false);
                return;
            }

            var message = await BestiaryService.EquipAsync(player, argument).ConfigureAwait(false);
            await player.ShowBlueMessageAsync(message).ConfigureAwait(false);
        }
        catch (Exception ex)
        {
            player.Logger.LogWarning(ex, "Custom chat command {Command} failed.", Command);
            await player.ShowBlueMessageAsync("Não foi possível executar este comando agora.").ConfigureAwait(false);
        }
    }
}
