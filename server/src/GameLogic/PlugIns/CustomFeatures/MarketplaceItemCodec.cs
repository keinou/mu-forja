// <copyright file="MarketplaceItemCodec.cs" company="MUnique">
// Licensed under the MIT License. See LICENSE file in the project root for full license information.
// </copyright>

namespace MUnique.OpenMU.GameLogic.PlugIns.CustomFeatures;

using System.Text.Json;
using System.Text.Json.Serialization;
using MUnique.OpenMU.DataModel.Configuration.Items;
using MUnique.OpenMU.DataModel.Entities;
using MUnique.OpenMU.Persistence;

/// <summary>
/// Lossless conversion between an OpenMU <see cref="Item"/> and a JSON snapshot used by the marketplace escrow.
/// Every <see cref="ItemOptionLink"/> (excellent, luck, option, harmony, socket, ancient bonus, wings, fenrir...)
/// and every ancient set link is stored by its configuration identifier and restored exactly.
/// </summary>
internal static class MarketplaceItemCodec
{
    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        DefaultIgnoreCondition = JsonIgnoreCondition.Never,
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
    };

    /// <summary>
    /// Creates the JSON snapshot of an item.
    /// </summary>
    /// <param name="item">The item.</param>
    /// <returns>The snapshot.</returns>
    internal static ItemSnapshot Capture(Item item)
    {
        var snapshot = new ItemSnapshot
        {
            DefinitionId = item.Definition?.GetId() ?? Guid.Empty,
            Group = item.Definition?.Group ?? 0,
            Number = item.Definition?.Number ?? 0,
            Level = item.Level,
            Durability = item.Durability,
            HasSkill = item.HasSkill,
            SocketCount = item.SocketCount,
            PetExperience = item.PetExperience,
            ExpiresAt = item.ExpiresAt,
        };

        foreach (var link in item.ItemOptions ?? [])
        {
            snapshot.Options.Add(new OptionSnapshot
            {
                ItemOptionId = link.ItemOption?.GetId() ?? Guid.Empty,
                OptionTypeId = link.ItemOption?.OptionType?.GetId() ?? Guid.Empty,
                OptionNumber = link.ItemOption?.Number ?? 0,
                Level = link.Level,
                Index = link.Index,
            });
        }

        foreach (var set in item.ItemSetGroups ?? [])
        {
            snapshot.SetGroups.Add(new SetSnapshot
            {
                ItemOfItemSetId = set.GetId(),
                AncientSetDiscriminator = set.AncientSetDiscriminator,
            });
        }

        return snapshot;
    }

    /// <summary>
    /// Serializes a snapshot to JSON.
    /// </summary>
    /// <param name="snapshot">The snapshot.</param>
    /// <returns>The JSON text.</returns>
    internal static string ToJson(ItemSnapshot snapshot) => JsonSerializer.Serialize(snapshot, JsonOptions);

    /// <summary>
    /// Deserializes a snapshot from JSON.
    /// </summary>
    /// <param name="json">The JSON text.</param>
    /// <returns>The snapshot, or <c>null</c> when the JSON is invalid.</returns>
    internal static ItemSnapshot? FromJson(string json)
    {
        try
        {
            return JsonSerializer.Deserialize<ItemSnapshot>(json, JsonOptions);
        }
        catch (JsonException)
        {
            return null;
        }
    }

    /// <summary>
    /// Rebuilds an item from its snapshot, using the configuration of the player context.
    /// </summary>
    /// <param name="player">The player whose persistence context creates the item.</param>
    /// <param name="snapshot">The snapshot.</param>
    /// <returns>The restored item, or <c>null</c> when the definition or an option cannot be resolved.</returns>
    internal static Item? Restore(Player player, ItemSnapshot snapshot)
    {
        var configuration = player.GameContext.Configuration;
        var definition = configuration.Items.FirstOrDefault(d => d.GetId() == snapshot.DefinitionId)
                         ?? configuration.Items.FirstOrDefault(d => d.Group == snapshot.Group && d.Number == snapshot.Number);
        if (definition is null)
        {
            return null;
        }

        var item = player.PersistenceContext.CreateNew<Item>();
        item.Definition = definition;
        item.Level = snapshot.Level;
        item.Durability = snapshot.Durability;
        item.HasSkill = snapshot.HasSkill;
        item.SocketCount = snapshot.SocketCount;
        item.PetExperience = snapshot.PetExperience;
        item.ExpiresAt = snapshot.ExpiresAt;

        foreach (var option in snapshot.Options)
        {
            var resolved = FindOption(player, option);
            if (resolved is null)
            {
                return null;
            }

            var link = player.PersistenceContext.CreateNew<ItemOptionLink>();
            link.ItemOption = resolved;
            link.Level = option.Level;
            link.Index = option.Index;
            item.ItemOptions.Add(link);
        }

        foreach (var set in snapshot.SetGroups)
        {
            var resolved = configuration.ItemSetGroups
                .SelectMany(g => g.Items)
                .FirstOrDefault(i => i.GetId() == set.ItemOfItemSetId);
            if (resolved is null)
            {
                return null;
            }

            item.ItemSetGroups.Add(resolved);
        }

        return item;
    }

    /// <summary>
    /// Builds the human readable option summary and the listing flags of a snapshot.
    /// </summary>
    /// <param name="item">The item.</param>
    /// <returns>The summary data.</returns>
    internal static ItemSummary Summarize(Item item)
    {
        var options = item.ItemOptions ?? [];
        var hasLuck = options.Any(o => o.ItemOption?.OptionType == ItemOptionTypes.Luck);
        var excellent = options.Count(o => o.ItemOption?.OptionType == ItemOptionTypes.Excellent);
        var optionLevel = options.Where(o => o.ItemOption?.OptionType == ItemOptionTypes.Option).Select(o => o.Level).DefaultIfEmpty(0).Max();
        var ancient = (item.ItemSetGroups ?? []).Any(s => s.AncientSetDiscriminator != 0);
        var parts = new List<string>();
        if (excellent > 0)
        {
            parts.Add($"Excellent x{excellent}");
        }

        if (ancient)
        {
            var setName = item.ItemSetGroups!.First(s => s.AncientSetDiscriminator != 0).ItemSetGroup?.Name.ToString();
            parts.Add(string.IsNullOrWhiteSpace(setName) ? "Ancient" : $"Ancient {setName}");
        }

        if (item.HasSkill)
        {
            parts.Add("Skill");
        }

        if (hasLuck)
        {
            parts.Add("Luck");
        }

        if (optionLevel > 0)
        {
            parts.Add($"Option +{optionLevel * 4}");
        }

        foreach (var link in options.Where(o => o.ItemOption?.OptionType == ItemOptionTypes.HarmonyOption))
        {
            parts.Add($"Harmony {link.ItemOption} +{link.Level}");
        }

        var sockets = options.Count(o => o.ItemOption?.OptionType == ItemOptionTypes.SocketOption);
        if (item.SocketCount > 0 || sockets > 0)
        {
            parts.Add($"Sockets {sockets}/{item.SocketCount}");
        }

        return new ItemSummary(hasLuck, (short)excellent, (short)Math.Clamp(optionLevel, 0, short.MaxValue), ancient, parts.Count == 0 ? "Sem opções" : string.Join(", ", parts));
    }

    /// <summary>
    /// Gets the neutral-language name of an item definition.
    /// </summary>
    /// <param name="item">The item.</param>
    /// <returns>The name.</returns>
    internal static string NameOf(Item item)
    {
        var name = item.Definition?.GetNameForLevel(item.Level);
        return string.IsNullOrWhiteSpace(name) ? "Item" : name;
    }

    private static IncreasableItemOption? FindOption(Player player, OptionSnapshot option)
    {
        var configuration = player.GameContext.Configuration;
        var all = configuration.Items
            .SelectMany(d => d.PossibleItemOptions)
            .SelectMany(d => d.PossibleOptions)
            .Concat(configuration.ItemSetGroups.Where(g => g.Options is not null).SelectMany(g => g.Options!.PossibleOptions))
            .Distinct()
            .ToList();

        var byId = all.FirstOrDefault(o => o.GetId() == option.ItemOptionId);
        if (byId is not null)
        {
            return byId;
        }

        return all.FirstOrDefault(o => o.OptionType?.GetId() == option.OptionTypeId && o.Number == option.OptionNumber);
    }

    /// <summary>
    /// Summary flags stored alongside a listing.
    /// </summary>
    /// <param name="HasLuck">Whether the item has luck.</param>
    /// <param name="ExcellentCount">The number of excellent options.</param>
    /// <param name="OptionLevel">The additional option level.</param>
    /// <param name="IsAncient">Whether the item is ancient.</param>
    /// <param name="Text">The readable summary.</param>
    internal sealed record ItemSummary(bool HasLuck, short ExcellentCount, short OptionLevel, bool IsAncient, string Text);

    /// <summary>
    /// JSON snapshot of an item.
    /// </summary>
    internal sealed class ItemSnapshot
    {
        /// <summary>Gets or sets the definition identifier.</summary>
        public Guid DefinitionId { get; set; }

        /// <summary>Gets or sets the item group.</summary>
        public byte Group { get; set; }

        /// <summary>Gets or sets the item number.</summary>
        public short Number { get; set; }

        /// <summary>Gets or sets the item level.</summary>
        public byte Level { get; set; }

        /// <summary>Gets or sets the durability.</summary>
        public double Durability { get; set; }

        /// <summary>Gets or sets a value indicating whether the item has skill.</summary>
        public bool HasSkill { get; set; }

        /// <summary>Gets or sets the socket count.</summary>
        public int SocketCount { get; set; }

        /// <summary>Gets or sets the pet experience.</summary>
        public int PetExperience { get; set; }

        /// <summary>Gets or sets the expiration timestamp.</summary>
        public DateTime? ExpiresAt { get; set; }

        /// <summary>Gets or sets the option links.</summary>
        public List<OptionSnapshot> Options { get; set; } = [];

        /// <summary>Gets or sets the ancient set links.</summary>
        public List<SetSnapshot> SetGroups { get; set; } = [];
    }

    /// <summary>
    /// JSON snapshot of one item option link.
    /// </summary>
    internal sealed class OptionSnapshot
    {
        /// <summary>Gets or sets the item option identifier.</summary>
        public Guid ItemOptionId { get; set; }

        /// <summary>Gets or sets the option type identifier.</summary>
        public Guid OptionTypeId { get; set; }

        /// <summary>Gets or sets the option number.</summary>
        public int OptionNumber { get; set; }

        /// <summary>Gets or sets the option level.</summary>
        public int Level { get; set; }

        /// <summary>Gets or sets the option index.</summary>
        public int Index { get; set; }
    }

    /// <summary>
    /// JSON snapshot of one ancient set link.
    /// </summary>
    internal sealed class SetSnapshot
    {
        /// <summary>Gets or sets the item-of-set identifier.</summary>
        public Guid ItemOfItemSetId { get; set; }

        /// <summary>Gets or sets the ancient discriminator.</summary>
        public int AncientSetDiscriminator { get; set; }
    }
}
