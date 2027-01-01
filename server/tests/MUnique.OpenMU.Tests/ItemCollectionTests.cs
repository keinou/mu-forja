// <copyright file="ItemCollectionTests.cs" company="MUnique">
// Licensed under the MIT License. See LICENSE file in the project root for full license information.
// </copyright>

namespace MUnique.OpenMU.Tests;

using MUnique.OpenMU.GameLogic.PlugIns.CustomFeatures;

[TestFixture]
public class ItemCollectionTests
{
    private static CollectionCatalog BuildSampleCatalog()
    {
        var entries = new List<CollectionEntry>
        {
            new(1, 0, 0, "Kris", "espadas", "arma", 0.25f, 4, true, true),
            new(2, 0, 1, "Short Sword", "espadas", "arma", 0.25f, 4, true, true),
            new(3, 7, 0, "Bronze Helm", "elmos", "armadura", 0.1f, 4, true, true),
            new(4, 8, 0, "Bronze Armor", "peitos", "armadura", 0.1f, 4, true, true),
            new(5, 12, 5, "Wings of Dragon", "asa2", "asa", 1.0f, 3, false, true),
            new(6, 13, 4, "Dark Horse", "pets", "pet", 1.0f, 2, false, true),
            new(7, 13, 8, "Ring of Ice", "joias", "joia", 0.2f, 0, true, true),
        };

        var sets = new List<CollectionSet>
        {
            new(1, "Bronze", "normal", [new(3, 0), new(4, 0)]),
            new(2, "Hyperion", "ancient", [new(3, 1), new(4, 1)]),
        };

        return new CollectionCatalog(entries, sets);
    }

    [Test]
    public void TierRankingAndClampingWorks()
    {
        Assert.That(ItemCollectionLogic.ComputeItemTier(0, false, false, 4), Is.EqualTo(ItemCollectionLogic.TierBase));
        Assert.That(ItemCollectionLogic.ComputeItemTier(8, false, false, 4), Is.EqualTo(ItemCollectionLogic.TierBase));
        Assert.That(ItemCollectionLogic.ComputeItemTier(9, false, false, 4), Is.EqualTo(ItemCollectionLogic.TierPlus9));
        Assert.That(ItemCollectionLogic.ComputeItemTier(12, false, false, 4), Is.EqualTo(ItemCollectionLogic.TierPlus9));
        Assert.That(ItemCollectionLogic.ComputeItemTier(13, false, false, 4), Is.EqualTo(ItemCollectionLogic.TierPlus13));
        Assert.That(ItemCollectionLogic.ComputeItemTier(0, true, false, 4), Is.EqualTo(ItemCollectionLogic.TierExcellent));
        Assert.That(ItemCollectionLogic.ComputeItemTier(15, true, true, 4), Is.EqualTo(ItemCollectionLogic.TierAncient));

        Assert.That(ItemCollectionLogic.ComputeItemTier(13, false, true, 3), Is.EqualTo(ItemCollectionLogic.TierExcellent));
        Assert.That(ItemCollectionLogic.ComputeItemTier(15, true, false, 2), Is.EqualTo(ItemCollectionLogic.TierPlus13));
        Assert.That(ItemCollectionLogic.ComputeItemTier(4, true, true, 0), Is.EqualTo(ItemCollectionLogic.TierBase));
    }

    [Test]
    public void ValidationRejectsEquippedExcludedAndDowngrade()
    {
        var entry = BuildSampleCatalog().ById[1];

        Assert.That(ItemCollectionLogic.ValidateRegistration(entry, true, false, false, false, null, 0, out var c1, out _), Is.False);
        Assert.That(c1, Is.EqualTo("EQUIPADO"));

        Assert.That(ItemCollectionLogic.ValidateRegistration(null, false, false, false, false, null, 0, out var c2, out _), Is.False);
        Assert.That(c2, Is.EqualTo("NAO_COLECIONAVEL"));

        Assert.That(ItemCollectionLogic.ValidateRegistration(entry, false, false, false, true, null, 0, out var c3, out _), Is.False);
        Assert.That(c3, Is.EqualTo("NAO_COLECIONAVEL"));

        Assert.That(ItemCollectionLogic.ValidateRegistration(entry, false, false, false, false, 2, 2, out var c4, out _), Is.False);
        Assert.That(c4, Is.EqualTo("TIER_IGUAL_OU_MENOR"));

        Assert.That(ItemCollectionLogic.ValidateRegistration(entry, false, false, false, false, 2, 3, out _, out _), Is.True);
        Assert.That(ItemCollectionLogic.ValidateRegistration(entry, false, false, false, false, null, 0, out _, out _), Is.True);
    }

    [Test]
    public void SetCategoryAndCapCalculationsAreAccurate()
    {
        var catalog = BuildSampleCatalog();
        var reg = new Dictionary<short, AccountCollectionRecord>
        {
            [1] = new(4, 0),
            [2] = new(4, 0),
            [3] = new(4, 1),
            [4] = new(4, 1),
            [5] = new(3, 0),
            [6] = new(2, 0),
            [7] = new(0, 0),
        };

        var s = ItemCollectionLogic.ComputeBonuses(catalog, reg);
        Assert.That(s.RegisteredCount, Is.EqualTo(7));
        Assert.That(s.NormalSetsCompleted, Is.EqualTo(1));
        Assert.That(s.AncientSetsCompleted, Is.EqualTo(1));
        Assert.That(s.CategoriesCompleted, Is.EqualTo(6));
        Assert.That(s.Defense, Is.EqualTo(18));
        Assert.That(s.MaxHealth, Is.EqualTo(40));
        Assert.That(s.Damage, Is.EqualTo(3));
    }

    [Test]
    public void CapsAndPvpHalfAreEnforced()
    {
        var entries = new List<CollectionEntry>();
        var reg = new Dictionary<short, AccountCollectionRecord>();
        for (short i = 1; i <= 200; i++)
        {
            entries.Add(new(i, 0, i, $"Weapon {i}", "espadas", "arma", 1.0f, 4, true, true));
            entries.Add(new((short)(i + 200), 12, i, $"Wing {i}", "asa1", "asa", 2.0f, 3, false, true));
            entries.Add(new((short)(i + 400), 13, i, $"Pet {i}", "pets", "pet", 2.0f, 2, false, true));
            reg[i] = new(4, 0);
            reg[(short)(i + 200)] = new(3, 0);
            reg[(short)(i + 400)] = new(2, 0);
        }

        var catalog = new CollectionCatalog(entries, Array.Empty<CollectionSet>());
        var s = ItemCollectionLogic.ComputeBonuses(catalog, reg);

        Assert.That(s.Defense, Is.EqualTo(150));
        Assert.That(s.MaxHealth, Is.EqualTo(300));
        Assert.That(s.Damage, Is.EqualTo(80));

        Assert.That(ItemCollectionLogic.ComputePvpReduction(150), Is.EqualTo(75));
        Assert.That(ItemCollectionLogic.ComputePvpReduction(80), Is.EqualTo(40));
        Assert.That(ItemCollectionLogic.ComputePvpReduction(0), Is.EqualTo(0));
    }
}
