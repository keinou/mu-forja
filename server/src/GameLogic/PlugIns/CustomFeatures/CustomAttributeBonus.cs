// <copyright file="CustomAttributeBonus.cs" company="MUnique">
// Licensed under the MIT License. See LICENSE file in the project root for full license information.
// </copyright>

namespace MUnique.OpenMU.GameLogic.PlugIns.CustomFeatures;

using System.Runtime.CompilerServices;
using MUnique.OpenMU.AttributeSystem;
using MUnique.OpenMU.GameLogic.Attributes;

/// <summary>
/// Applies and removes temporary attribute elements owned by the custom features.
/// </summary>
internal static class CustomAttributeBonus
{
    private static readonly ConditionalWeakTable<Player, BonusBag> Bags = new();

    /// <summary>
    /// Replaces the elements previously applied under <paramref name="owner"/> for this player.
    /// </summary>
    /// <param name="player">The player.</param>
    /// <param name="owner">The feature which owns the elements.</param>
    /// <param name="elements">The new elements.</param>
    internal static void Replace(Player player, string owner, IReadOnlyList<(IElement Element, AttributeDefinition Attribute)> elements)
    {
        if (player.Attributes is not { } attributes)
        {
            return;
        }

        var bag = Bags.GetValue(player, _ => new BonusBag());
        lock (bag)
        {
            if (bag.Applied.TryGetValue(owner, out var previous))
            {
                foreach (var (element, attribute) in previous)
                {
                    attributes.RemoveElement(element, attribute);
                }

                previous.Clear();
            }
            else
            {
                previous = new List<(IElement Element, AttributeDefinition Attribute)>();
                bag.Applied[owner] = previous;
            }

            foreach (var item in elements)
            {
                attributes.AddElement(item.Element, item.Attribute);
                previous.Add(item);
            }
        }
    }

    /// <summary>
    /// Creates an additive raw element.
    /// </summary>
    /// <param name="value">The value.</param>
    /// <returns>The element.</returns>
    internal static SimpleElement AddRaw(float value) => new(value, AggregateType.AddRaw);

    /// <summary>
    /// Creates a multiplicative element.
    /// </summary>
    /// <param name="value">The multiplier.</param>
    /// <returns>The element.</returns>
    internal static SimpleElement Multiply(float value) => new(value, AggregateType.Multiplicate);

    private sealed class BonusBag
    {
        public Dictionary<string, List<(IElement Element, AttributeDefinition Attribute)>> Applied { get; } = new();
    }
}
