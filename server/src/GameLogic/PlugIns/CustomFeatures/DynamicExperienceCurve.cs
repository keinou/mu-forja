// <copyright file="DynamicExperienceCurve.cs" company="MUnique">
// Licensed under the MIT License. See LICENSE file in the project root for full license information.
// </copyright>

namespace MUnique.OpenMU.GameLogic.PlugIns.CustomFeatures;

/// <summary>
/// Medium-Hard dynamic experience curve: the experience rate depends on the character's reset count.
/// The brackets are absolute server rates. <see cref="DynamicExperiencePlugIn"/> divides out the
/// configured base <c>ExperienceRate</c> / <c>MasterExperienceRate</c>, so the effective rate is exactly
/// the bracket value even if the base configuration is changed later (no double multiplication).
/// The VIP +25% is a multiplicative element on the character's experience rate attribute and is applied
/// before this curve, so it keeps stacking on top.
/// </summary>
public static class DynamicExperienceCurve
{
    /// <summary>
    /// Gets the normal experience multiplier for a character with the given reset count.
    /// </summary>
    /// <param name="resets">The current reset count.</param>
    /// <returns>The absolute experience rate (200, 160, 120, 100 or 80).</returns>
    public static float GetExperienceRate(int resets) => resets switch
    {
        <= 10 => 200f,
        <= 25 => 160f,
        <= 50 => 120f,
        <= 75 => 100f,
        _ => 80f,
    };

    /// <summary>
    /// Gets the master experience multiplier for a character with the given reset count (half of the normal rate).
    /// </summary>
    /// <param name="resets">The current reset count.</param>
    /// <returns>The absolute master experience rate (100, 80, 60, 50 or 40).</returns>
    public static float GetMasterExperienceRate(int resets) => GetExperienceRate(resets) / 2f;

    /// <summary>
    /// Describes the bracket of the given reset count, e.g. "11-25 RR".
    /// </summary>
    /// <param name="resets">The current reset count.</param>
    /// <returns>The bracket label.</returns>
    public static string GetBracketLabel(int resets) => resets switch
    {
        <= 10 => "0-10 RR",
        <= 25 => "11-25 RR",
        <= 50 => "26-50 RR",
        <= 75 => "51-75 RR",
        _ => "76-100 RR",
    };
}
