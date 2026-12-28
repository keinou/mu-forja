// <copyright file="VipChatCommandPlugIn.cs" company="MUnique">
// Licensed under the MIT License. See LICENSE file in the project root for full license information.
// </copyright>

namespace MUnique.OpenMU.GameLogic.PlugIns.ChatCommands;

using System.Runtime.InteropServices;
using MUnique.OpenMU.GameLogic.PlugIns.CustomFeatures;
using MUnique.OpenMU.PlugIns;

/// <summary>
/// Shows the active fair VIP tier, expiration and perks.
/// </summary>
[Guid("6E2C1A90-4B77-4E2A-9C31-0A7F5D8B1007")]
[PlugIn]
[Display(Name = "VipChatCommandPlugIn", Description = "Shows the active fair VIP tier, expiration and perks.")]
public class VipChatCommandPlugIn : IChatCommandPlugIn
{
    private const string Command = "/vip";

    /// <inheritdoc />
    public string Key => Command;

    /// <inheritdoc />
    public CharacterStatus MinCharacterStatusRequirement => CharacterStatus.Normal;

    /// <inheritdoc />
    public async ValueTask HandleCommandAsync(Player player, string command)
    {
        try
        {
            var message = await FairVipPlugIn.DescribeAsync(player).ConfigureAwait(false);
            await player.ShowBlueMessageAsync(message).ConfigureAwait(false);
        }
        catch (Exception ex)
        {
            player.Logger.LogWarning(ex, "Custom chat command {Command} failed.", Command);
            await player.ShowBlueMessageAsync("Não foi possível executar este comando agora.").ConfigureAwait(false);
        }
    }
}
