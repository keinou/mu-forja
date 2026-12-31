// <copyright file="PassiveTreeChatCommandPlugIn.cs" company="MUnique">
// Licensed under the MIT License. See LICENSE file in the project root for full license information.
// </copyright>

namespace MUnique.OpenMU.GameLogic.PlugIns.ChatCommands;

using System.Runtime.InteropServices;
using MUnique.OpenMU.GameLogic.PlugIns.CustomFeatures;
using MUnique.OpenMU.PlugIns;

/// <summary>
/// Handles <c>/arvore</c> commands (state sync, allocate, deallocate, full respec, info).
/// </summary>
[Guid("6E2C1A90-4B77-4E2A-9C31-0A7F5D8B1013")]
[PlugIn]
[Display(Name = "PassiveTreeChatCommandPlugIn", Description = "Handles /arvore commands for the Forge Passive Skill Tree.")]
public class PassiveTreeChatCommandPlugIn : IChatCommandPlugIn
{
    private const string Command = "/arvore";

    /// <inheritdoc />
    public string Key => Command;

    /// <inheritdoc />
    public CharacterStatus MinCharacterStatusRequirement => CharacterStatus.Normal;

    /// <inheritdoc />
    public async ValueTask HandleCommandAsync(Player player, string command)
    {
        try
        {
            var parts = command.Split(' ', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
            if (parts.Length <= 1)
            {
                await PassiveTreeService.SendStateAsync(player).ConfigureAwait(false);
                return;
            }

            var action = parts[1].ToLowerInvariant();
            switch (action)
            {
                case "sync":
                case "estado":
                    await PassiveTreeService.SendStateAsync(player).ConfigureAwait(false);
                    return;

                case "info":
                case "status":
                    foreach (var line in await PassiveTreeService.DescribeAsync(player).ConfigureAwait(false))
                    {
                        await player.ShowBlueMessageAsync(line).ConfigureAwait(false);
                    }

                    return;

                case "alocar":
                case "add":
                    if (parts.Length < 3 || !short.TryParse(parts[2], out var addId))
                    {
                        await player.ShowBlueMessageAsync("Uso: /arvore alocar <id>").ConfigureAwait(false);
                        return;
                    }

                    var addMsg = await PassiveTreeService.AllocateAsync(player, addId).ConfigureAwait(false);
                    if (!string.IsNullOrEmpty(addMsg))
                    {
                        await player.ShowBlueMessageAsync(addMsg).ConfigureAwait(false);
                    }

                    return;

                case "remover":
                case "del":
                    if (parts.Length < 3 || !short.TryParse(parts[2], out var delId))
                    {
                        await player.ShowBlueMessageAsync("Uso: /arvore remover <id>").ConfigureAwait(false);
                        return;
                    }

                    var delMsg = await PassiveTreeService.DeallocateAsync(player, delId).ConfigureAwait(false);
                    if (!string.IsNullOrEmpty(delMsg))
                    {
                        await player.ShowBlueMessageAsync(delMsg).ConfigureAwait(false);
                    }

                    return;

                case "respec":
                    var respecMsg = await PassiveTreeService.FullRespecAsync(player).ConfigureAwait(false);
                    if (!string.IsNullOrEmpty(respecMsg))
                    {
                        await player.ShowBlueMessageAsync(respecMsg).ConfigureAwait(false);
                    }

                    return;

                default:
                    await player.ShowBlueMessageAsync("Uso: /arvore [info | alocar <id> | remover <id> | respec]").ConfigureAwait(false);
                    return;
            }
        }
        catch (Exception ex)
        {
            player.Logger.LogWarning(ex, "Passive tree command {Command} failed.", command);
            await player.ShowBlueMessageAsync("Não foi possível executar o comando da Árvore Passiva agora.").ConfigureAwait(false);
        }
    }
}
