// <copyright file="ItemCollectionChatCommandPlugIn.cs" company="MUnique">
// Licensed under the MIT License. See LICENSE file in the project root for full license information.
// </copyright>

namespace MUnique.OpenMU.GameLogic.PlugIns.ChatCommands;

using System.Runtime.InteropServices;
using MUnique.OpenMU.GameLogic.PlugIns.CustomFeatures;
using MUnique.OpenMU.PlugIns;

[Guid("7F3D2B10-5C88-4F3B-8D42-1B8E6E9C2026")]
[PlugIn]
[Display(Name = "ItemCollectionChatCommandPlugIn", Description = "Handles /colecao commands for Coleção da Forja.")]
public class ItemCollectionChatCommandPlugIn : IChatCommandPlugIn
{
    private const string Command = "/colecao";

    public string Key => Command;

    public CharacterStatus MinCharacterStatusRequirement => CharacterStatus.Normal;

    public async ValueTask HandleCommandAsync(Player player, string command)
    {
        try
        {
            var parts = command.Split(' ', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
            if (parts.Length <= 1)
            {
                await ItemCollectionService.SendStateAsync(player, openWindow: true).ConfigureAwait(false);
                foreach (var line in await ItemCollectionService.DescribeAsync(player).ConfigureAwait(false))
                {
                    await player.ShowBlueMessageAsync(line).ConfigureAwait(false);
                }

                return;
            }

            var action = parts[1].ToLowerInvariant();
            switch (action)
            {
                case "sync":
                case "estado":
                    await ItemCollectionService.SendStateAsync(player, openWindow: false).ConfigureAwait(false);
                    return;

                case "info":
                case "status":
                    foreach (var line in await ItemCollectionService.DescribeAsync(player).ConfigureAwait(false))
                    {
                        await player.ShowBlueMessageAsync(line).ConfigureAwait(false);
                    }

                    return;

                case "reg":
                case "registrar":
                    if (parts.Length < 3 || !byte.TryParse(parts[2], out var slot))
                    {
                        await player.ShowBlueMessageAsync("Uso: /colecao reg <slot>").ConfigureAwait(false);
                        return;
                    }

                    int? fingerprint = null;
                    if (parts.Length >= 4 && int.TryParse(parts[3], out var fpParsed))
                    {
                        fingerprint = fpParsed;
                    }

                    var msg = await ItemCollectionService.RegisterFromSlotAsync(player, slot, fingerprint).ConfigureAwait(false);
                    if (!string.IsNullOrEmpty(msg))
                    {
                        await player.ShowBlueMessageAsync(msg).ConfigureAwait(false);
                    }

                    return;

                default:
                    await player.ShowBlueMessageAsync("Uso: /colecao [info | sync | reg <slot>]").ConfigureAwait(false);
                    return;
            }
        }
        catch (Exception ex)
        {
            player.Logger.LogWarning(ex, "Error handling /colecao command.");
            await player.ShowBlueMessageAsync("[Coleção] Erro ao processar comando.").ConfigureAwait(false);
        }
    }
}
