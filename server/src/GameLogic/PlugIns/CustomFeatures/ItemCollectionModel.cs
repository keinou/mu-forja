// <copyright file="ItemCollectionModel.cs" company="MUnique">
// Licensed under the MIT License. See LICENSE file in the project root for full license information.
// </copyright>

namespace MUnique.OpenMU.GameLogic.PlugIns.CustomFeatures;

/// <summary>
/// One collectible item entry in the Coleção da Forja catalog.
/// </summary>
public sealed record CollectionEntry(
    short Id,
    byte Group,
    short Number,
    string Name,
    string Category,
    string Kind,
    float Weight,
    byte MaxTier,
    bool DropsFromMonsters,
    bool Enabled);

/// <summary>
/// One piece belonging to a normal or Ancient collection set.
/// </summary>
public sealed record CollectionSetPiece(short EntryId, byte AncientDiscriminator);

/// <summary>
/// A normal armor set or Ancient set in the collection catalog.
/// </summary>
public sealed record CollectionSet(
    short Id,
    string Name,
    string Kind,
    IReadOnlyList<CollectionSetPiece> Pieces);

/// <summary>
/// Immutable in-memory catalog of all Coleção da Forja entries and sets.
/// </summary>
public sealed class CollectionCatalog
{
    public CollectionCatalog(IReadOnlyList<CollectionEntry> entries, IReadOnlyList<CollectionSet> sets)
    {
        this.Entries = entries;
        this.Sets = sets;
        this.ById = entries.ToDictionary(e => e.Id);
        this.ByGroupNumber = entries.ToDictionary(e => (e.Group, e.Number));
        this.ByCategory = entries
            .Where(e => e.Enabled)
            .GroupBy(e => e.Category, StringComparer.OrdinalIgnoreCase)
            .ToDictionary(g => g.Key, g => (IReadOnlyList<CollectionEntry>)g.ToList(), StringComparer.OrdinalIgnoreCase);
    }

    public IReadOnlyList<CollectionEntry> Entries { get; }
    public IReadOnlyList<CollectionSet> Sets { get; }
    public IReadOnlyDictionary<short, CollectionEntry> ById { get; }
    public IReadOnlyDictionary<(byte Group, short Number), CollectionEntry> ByGroupNumber { get; }
    public IReadOnlyDictionary<string, IReadOnlyList<CollectionEntry>> ByCategory { get; }
}

public readonly record struct AccountCollectionRecord(byte Tier, byte AncientDiscriminator);

public readonly record struct CollectionBonusSummary(
    int RegisteredCount,
    int TotalCount,
    int NormalSetsCompleted,
    int AncientSetsCompleted,
    int CategoriesCompleted,
    float RawDefense,
    float RawMaxHealth,
    float RawDamage,
    int Defense,
    int MaxHealth,
    int Damage)
{
    public static CollectionBonusSummary Empty => default;
}

public static class ItemCollectionLogic
{
    public const byte TierBase = 0;
    public const byte TierPlus9 = 1;
    public const byte TierPlus13 = 2;
    public const byte TierExcellent = 3;
    public const byte TierAncient = 4;

    public const float CapDefense = 150f;
    public const float CapMaxHealth = 300f;
    public const float CapDamage = 80f;
    public const float PvpMultiplier = 0.5f;

    public const float NormalSetDefense = 1f;
    public const float NormalSetHealth = 2f;
    public const float AncientSetDefense = 2f;
    public const float AncientSetHealth = 4f;
    public const float CategoryDefense = 2f;
    public const float CategoryHealth = 4f;
    public const float CategoryDamage = 0.25f;

    private static readonly float[] TierMultipliers = [1.0f, 1.5f, 2.0f, 2.5f, 3.0f];

    public static float GetTierMultiplier(byte tier) =>
        tier < TierMultipliers.Length ? TierMultipliers[tier] : TierMultipliers[^1];

    public static string GetTierLabel(byte tier) => tier switch
    {
        TierBase => "Base",
        TierPlus9 => "+9",
        TierPlus13 => "+13",
        TierExcellent => "Excellent",
        TierAncient => "Ancient",
        _ => "Base",
    };

    public static byte ComputeItemTier(byte itemLevel, bool isExcellent, bool isAncient, byte maxTier)
    {
        byte tier;
        if (isAncient)
        {
            tier = TierAncient;
        }
        else if (isExcellent)
        {
            tier = TierExcellent;
        }
        else if (itemLevel >= 13)
        {
            tier = TierPlus13;
        }
        else if (itemLevel >= 9)
        {
            tier = TierPlus9;
        }
        else
        {
            tier = TierBase;
        }

        return tier > maxTier ? maxTier : tier;
    }

    public static bool ValidateRegistration(
        CollectionEntry? entry,
        bool isEquipped,
        bool isQuestItem,
        bool isBoundToCharacter,
        bool hasExpiration,
        byte? currentTier,
        byte newTier,
        out string errorCode,
        out string errorMessage)
    {
        if (isEquipped)
        {
            errorCode = "EQUIPADO";
            errorMessage = "[Coleção] Desequipe o item e coloque-o no inventário antes de registrar.";
            return false;
        }

        if (isQuestItem || isBoundToCharacter || hasExpiration || entry is null || !entry.Enabled)
        {
            errorCode = "NAO_COLECIONAVEL";
            errorMessage = "[Coleção] Este item não faz parte da Coleção da Forja.";
            return false;
        }

        if (currentTier.HasValue && newTier <= currentTier.Value)
        {
            errorCode = "TIER_IGUAL_OU_MENOR";
            errorMessage = $"[Coleção] {entry.Name} já está registrado em {GetTierLabel(currentTier.Value)} ou melhor.";
            return false;
        }

        errorCode = string.Empty;
        errorMessage = string.Empty;
        return true;
    }

    public static CollectionBonusSummary ComputeBonuses(
        CollectionCatalog catalog,
        IReadOnlyDictionary<short, AccountCollectionRecord> registered)
    {
        float rawDef = 0f;
        float rawHp = 0f;
        float rawDmg = 0f;
        int regCount = 0;

        foreach (var entry in catalog.Entries)
        {
            if (!entry.Enabled || !registered.TryGetValue(entry.Id, out var rec))
            {
                continue;
            }

            regCount++;
            var clampedTier = rec.Tier > entry.MaxTier ? entry.MaxTier : rec.Tier;
            var val = entry.Weight * GetTierMultiplier(clampedTier);

            if (string.Equals(entry.Kind, "arma", StringComparison.OrdinalIgnoreCase))
            {
                rawDmg += val;
            }
            else if (string.Equals(entry.Kind, "pet", StringComparison.OrdinalIgnoreCase))
            {
                rawHp += val * 5f;
            }
            else
            {
                rawDef += val;
            }
        }

        int normalSets = 0;
        int ancientSets = 0;
        foreach (var set in catalog.Sets)
        {
            if (set.Pieces.Count == 0)
            {
                continue;
            }

            if (string.Equals(set.Kind, "ancient", StringComparison.OrdinalIgnoreCase))
            {
                bool allAncient = true;
                foreach (var p in set.Pieces)
                {
                    if (!registered.TryGetValue(p.EntryId, out var rec) || rec.Tier < TierAncient)
                    {
                        allAncient = false;
                        break;
                    }
                }

                if (allAncient)
                {
                    ancientSets++;
                    rawDef += AncientSetDefense;
                    rawHp += AncientSetHealth;
                }
            }
            else
            {
                bool allRegistered = true;
                foreach (var p in set.Pieces)
                {
                    if (!registered.ContainsKey(p.EntryId))
                    {
                        allRegistered = false;
                        break;
                    }
                }

                if (allRegistered)
                {
                    normalSets++;
                    rawDef += NormalSetDefense;
                    rawHp += NormalSetHealth;
                }
            }
        }

        int catsCompleted = 0;
        foreach (var (_, catEntries) in catalog.ByCategory)
        {
            if (catEntries.Count == 0)
            {
                continue;
            }

            bool allInCat = true;
            foreach (var e in catEntries)
            {
                if (!registered.ContainsKey(e.Id))
                {
                    allInCat = false;
                    break;
                }
            }

            if (allInCat)
            {
                catsCompleted++;
                rawDef += CategoryDefense;
                rawHp += CategoryHealth;
                rawDmg += CategoryDamage;
            }
        }

        var cappedDef = Math.Min(CapDefense, rawDef);
        var cappedHp = Math.Min(CapMaxHealth, rawHp);
        var cappedDmg = Math.Min(CapDamage, rawDmg);

        return new CollectionBonusSummary(
            RegisteredCount: regCount,
            TotalCount: catalog.Entries.Count(e => e.Enabled),
            NormalSetsCompleted: normalSets,
            AncientSetsCompleted: ancientSets,
            CategoriesCompleted: catsCompleted,
            RawDefense: rawDef,
            RawMaxHealth: rawHp,
            RawDamage: rawDmg,
            Defense: (int)MathF.Floor(cappedDef + 0.0001f),
            MaxHealth: (int)MathF.Floor(cappedHp + 0.0001f),
            Damage: (int)MathF.Floor(cappedDmg + 0.0001f));
    }

    public static int ComputePvpReduction(int pvmBonus) =>
        pvmBonus <= 0 ? 0 : pvmBonus - (int)MathF.Floor(pvmBonus * PvpMultiplier);

    public static IReadOnlyList<string> EncodeChunks(
        CollectionCatalog catalog,
        IReadOnlyDictionary<short, AccountCollectionRecord> registered,
        int chunkSize = 153)
    {
        var total = catalog.Entries.Count;
        var chunks = new List<string>();
        for (int offset = 0; offset < total; offset += chunkSize)
        {
            var len = Math.Min(chunkSize, total - offset);
            var chars = new char[len];
            for (int i = 0; i < len; i++)
            {
                var entry = catalog.Entries[offset + i];
                if (registered.TryGetValue(entry.Id, out var rec))
                {
                    chars[i] = (char)('1' + Math.Min(rec.Tier, (byte)4));
                }
                else
                {
                    chars[i] = '0';
                }
            }

            chunks.Add(new string(chars));
        }

        return chunks;
    }
}
