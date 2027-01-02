// <copyright file="DynamicExperiencePlugIn.cs" company="MUnique">
// Licensed under the MIT License. See LICENSE file in the project root for full license information.
// </copyright>

namespace MUnique.OpenMU.GameLogic.PlugIns.CustomFeatures;

using System.Runtime.InteropServices;
using MUnique.OpenMU.GameLogic.Attributes;
using MUnique.OpenMU.PlugIns;

/// <summary>
/// Applies the <see cref="DynamicExperienceCurve"/> to every experience gain (solo and party).
/// </summary>
[PlugIn]
[Display(Name = "Dynamic EXP by Resets (Medium-Hard)", Description = "Scales EXP by reset count: 0-10 RR 200x, 11-25 RR 160x, 26-50 RR 120x, 51-75 RR 100x, 76-100 RR 80x. Master EXP is half. VIP +25% stacks on top.")]
[Guid("3B7E9C42-5D18-4A6F-9E21-7C4D0A8F6B11")]
public class DynamicExperiencePlugIn : IExperienceCalculationPlugIn
{
    /// <inheritdoc />
    public ValueTask CalculateExperienceAsync(Player player, ExperienceCalculationArgs args)
    {
        if (player.Attributes is not { } attributes)
        {
            return ValueTask.CompletedTask;
        }

        var resets = (int)attributes[Stats.Resets];
        var targetRate = args.IsMasterExperience
            ? DynamicExperienceCurve.GetMasterExperienceRate(resets)
            : DynamicExperienceCurve.GetExperienceRate(resets);
        var baseRate = args.IsMasterExperience
            ? player.GameContext.MasterExperienceRate
            : player.GameContext.ExperienceRate;

        // The base rate has already been multiplied into args.Experience; replace it by the bracket rate.
        args.Experience *= baseRate > 0 ? targetRate / baseRate : targetRate;
        return ValueTask.CompletedTask;
    }
}
