// <copyright file="ResetProgressionMessages.cs" company="MUnique">
// Licensed under the MIT License. See LICENSE file in the project root for full license information.
// </copyright>

namespace MUnique.OpenMU.GameLogic.Resets;

using System.Globalization;
using MUnique.OpenMU.GameLogic.PlugIns.CustomFeatures;

/// <summary>
/// Builds the extra chat lines which describe the Medium-Hard reset progression.
/// </summary>
internal static class ResetProgressionMessages
{
    private static readonly CultureInfo PtBr = CultureInfo.GetCultureInfo("pt-BR");

    /// <summary>
    /// Describes the dynamic experience bracket of a character with the given reset count.
    /// </summary>
    /// <param name="resets">The reset count.</param>
    /// <returns>The bracket description.</returns>
    public static string DescribeBracket(int resets)
    {
        var exp = DynamicExperienceCurve.GetExperienceRate(resets).ToString("0.##", CultureInfo.InvariantCulture);
        var master = DynamicExperienceCurve.GetMasterExperienceRate(resets).ToString("0.##", CultureInfo.InvariantCulture);
        return $"EXP dinâmica {exp}x / Master {master}x (faixa {DynamicExperienceCurve.GetBracketLabel(resets)}; VIP +25%)";
    }

    /// <summary>
    /// Describes the next reset: number, zen cost (already with the VIP discount, if any), points and bracket.
    /// </summary>
    /// <param name="progression">The next reset progression, with the VIP discount already applied.</param>
    /// <param name="currentResets">The current reset count.</param>
    /// <param name="vipDiscount">The VIP discount which was applied (0 when not VIP).</param>
    /// <param name="resetLimit">The reset limit.</param>
    /// <returns>The chat line.</returns>
    public static string DescribeNextReset(ResetProgression progression, int currentResets, float vipDiscount, int? resetLimit)
    {
        var vip = vipDiscount > 0 ? $" (VIP -{(vipDiscount * 100).ToString("0", CultureInfo.InvariantCulture)}%)" : string.Empty;
        var limit = resetLimit is > 0 ? $"/{resetLimit}" : string.Empty;
        return $"Próximo reset #{progression.NextResetCount}{limit}: custo {progression.RequiredZen.ToString("N0", PtBr)} Zen{vip}, Level {progression.RequiredLevel}, concede {progression.PointsForReset.ToString("N0", PtBr)} pontos ({progression.TotalPointsAfterReset.ToString("N0", PtBr)} acumulados). Atual: {DescribeBracket(currentResets)}.";
    }

    /// <summary>
    /// Describes a completed reset.
    /// </summary>
    /// <param name="progression">The completed reset progression, with the VIP discount already applied.</param>
    /// <param name="vipDiscount">The VIP discount which was applied (0 when not VIP).</param>
    /// <param name="resetLimit">The reset limit.</param>
    /// <returns>The chat line.</returns>
    public static string DescribeCompletedReset(ResetProgression progression, float vipDiscount, int? resetLimit)
    {
        var vip = vipDiscount > 0 ? $" (VIP -{(vipDiscount * 100).ToString("0", CultureInfo.InvariantCulture)}%)" : string.Empty;
        var limit = resetLimit is > 0 ? $"/{resetLimit}" : string.Empty;
        return $"Reset #{progression.NextResetCount}{limit} concluído! +{progression.PointsForReset.ToString("N0", PtBr)} pontos ({progression.TotalPointsAfterReset.ToString("N0", PtBr)} acumulados dos resets), custo {progression.RequiredZen.ToString("N0", PtBr)} Zen{vip}. Agora: {DescribeBracket(progression.NextResetCount)}.";
    }

    /// <summary>
    /// Formats a zen amount.
    /// </summary>
    /// <param name="zen">The amount.</param>
    /// <returns>The formatted amount.</returns>
    public static string FormatZen(int zen) => zen.ToString("N0", PtBr);
}
