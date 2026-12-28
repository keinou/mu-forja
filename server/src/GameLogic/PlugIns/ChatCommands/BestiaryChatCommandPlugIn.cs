// <copyright file="BestiaryChatCommandPlugIn.cs" company="MUnique">
// Licensed under the MIT License. See LICENSE file in the project root for full license information.
// </copyright>

namespace MUnique.OpenMU.GameLogic.PlugIns.ChatCommands;

using System.Runtime.InteropServices;
using MUnique.OpenMU.GameLogic.PlugIns.CustomFeatures;
using MUnique.OpenMU.PlugIns;

/// <summary>
/// Shows bestiary progress and permanent pet bonuses.
/// </summary>
[Guid("6E2C1A90-4B77-4E2A-9C31-0A7F5D8B1004")]
[PlugIn]
[Display(Name = "BestiaryChatCommandPlugIn", Description = "Shows bestiary progress and permanent pet bonuses.")]
public class BestiaryChatCommandPlugIn : IChatCommandPlugIn
{
    private const string Command = "/bestiary";

    /// <inheritdoc />
    public string Key => Command;

    /// <inheritdoc />
    public CharacterStatus MinCharacterStatusRequirement => CharacterStatus.Normal;

    /// <inheritdoc />
    public async ValueTask HandleCommandAsync(Player player, string command)
    {
        try
        {
            var lines = await BestiaryService.DescribeAsync(player).ConfigureAwait(false);
            foreach (var line in lines)
            {
                await player.ShowBlueMessageAsync(line).ConfigureAwait(false);
            }
        }
        catch (Exception ex)
        {
            player.Logger.LogWarning(ex, "Custom chat command {Command} failed.", Command);
            await player.ShowBlueMessageAsync("Não foi possível executar este comando agora.").ConfigureAwait(false);
        }
    }
}
