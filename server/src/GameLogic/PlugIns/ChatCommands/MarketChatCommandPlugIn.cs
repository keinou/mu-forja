// <copyright file="MarketChatCommandPlugIn.cs" company="MUnique">
// Licensed under the MIT License. See LICENSE file in the project root for full license information.
// </copyright>

namespace MUnique.OpenMU.GameLogic.PlugIns.ChatCommands;

using System.Runtime.InteropServices;
using MUnique.OpenMU.GameLogic.PlugIns.CustomFeatures;
using MUnique.OpenMU.PlugIns;

/// <summary>
/// Marketplace overview, buying, cancelling and claiming deliveries.
/// </summary>
[Guid("6E2C1A90-4B77-4E2A-9C31-0A7F5D8B1010")]
[PlugIn]
[Display(Name = "MarketChatCommandPlugIn", Description = "Marketplace overview, buying, cancelling and claiming deliveries.")]
public class MarketChatCommandPlugIn : IChatCommandPlugIn
{
    private const string Command = "/market";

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
            var lines = await MarketplaceService.HandleMarketAsync(player, argument).ConfigureAwait(false);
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
