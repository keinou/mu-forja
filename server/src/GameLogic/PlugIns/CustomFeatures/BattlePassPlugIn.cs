// <copyright file="BattlePassPlugIn.cs" company="MUnique">
// Licensed under the MIT License. See LICENSE file in the project root for full license information.
// </copyright>

namespace MUnique.OpenMU.GameLogic.PlugIns.CustomFeatures;

using System.Runtime.InteropServices;
using MUnique.OpenMU.DataModel.Configuration;
using MUnique.OpenMU.GameLogic.NPC;
using MUnique.OpenMU.PlugIns;

/// <summary>
/// Awards battle pass experience when a player kills monsters, including golden monsters and bosses.
/// </summary>
[PlugIn]
[Display(Name = "Battle Pass PlugIn", Description = "Tracks Passe da Forja missions from monster kills.")]
[Guid("6E2C1A90-4B77-4E2A-9C31-0A7F5D8B1002")]
public class BattlePassPlugIn : IAttackableGotKilledPlugIn
{
    /// <inheritdoc />
    public async ValueTask AttackableGotKilledAsync(IAttackable killed, IAttacker? killer)
    {
        try
        {
            if (killed is not Monster monster || killer.GetResponsiblePlayer() is not { } player)
            {
                return;
            }

            if (monster.Definition.ObjectKind != NpcObjectKind.Monster)
            {
                return;
            }

            var name = monster.Definition.Designation.ToString() ?? string.Empty;
            var golden = name.StartsWith("Golden ", StringComparison.OrdinalIgnoreCase)
                         || name.Contains("Kundun", StringComparison.OrdinalIgnoreCase)
                         || name.Contains("Selupan", StringComparison.OrdinalIgnoreCase)
                         || name.Contains("Erohim", StringComparison.OrdinalIgnoreCase)
                         || name.Contains("Red Dragon", StringComparison.OrdinalIgnoreCase)
                         || name.Contains("White Wizard", StringComparison.OrdinalIgnoreCase)
                         || name.Contains("Nightmare", StringComparison.OrdinalIgnoreCase);
            await BattlePassService.RecordKillAsync(player, golden).ConfigureAwait(false);
        }
        catch (Exception ex)
        {
            killer.GetResponsiblePlayer()?.Logger.LogWarning(ex, "Battle pass kill hook failed.");
        }
    }
}
