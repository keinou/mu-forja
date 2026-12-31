// <copyright file="PassiveTreeTests.cs" company="MUnique">
// Licensed under the MIT License. See LICENSE file in the project root for full license information.
// </copyright>

namespace MUnique.OpenMU.Tests;

using MUnique.OpenMU.GameLogic.PlugIns.CustomFeatures;

/// <summary>
/// Unit tests for the Forge Passive Skill Tree logic (path validation, budget, respec, PvP halving, caps).
/// </summary>
[TestFixture]
public class PassiveTreeTests
{
    private PassiveTreeCatalog _catalog = null!;

    /// <summary>Builds a small representative graph for tests.</summary>
    [SetUp]
    public void SetUp()
    {
        // Graph: 1 (DK start) -- 2 -- 3 -- 4 (Keystone)
        //                         \-- 5
        //        6 (DW start) -- 7
        var nodes = new List<PassiveTreeNode>
        {
            new(1, "S_DK", "start", "DK", "Início", "DK", 0, 0, "", true, Array.Empty<PassiveTreeEffect>()),
            new(2, "N2", "small", "Força", "Força", null, 10, 0, "+4% dano", true, [new PassiveTreeEffect("phys_dmg_pct", 0.30f, "Multiplicate", 0.5f), new PassiveTreeEffect("crit_chance", 0.12f, "AddRaw", 0.5f)]),
            new(3, "N3", "notable", "Punho", "Força", null, 20, 0, "+25% dano", true, [new PassiveTreeEffect("phys_dmg_pct", 0.25f, "Multiplicate", 0.5f), new PassiveTreeEffect("crit_chance", 0.10f, "AddRaw", 0.5f)]),
            new(4, "K1", "keystone", "Pacto de Sangue", "Keystone", null, 30, 0, "", true, [new PassiveTreeEffect("keystone_blood_pact", 1f, "AddRaw", 1.0f)]),
            new(5, "N5", "small", "Vida", "Vitalidade", null, 10, 10, "+3% vida", true, [new PassiveTreeEffect("max_hp_pct", 0.03f, "Multiplicate", 1.0f)]),
            new(6, "S_DW", "start", "DW", "Início", "DW", 100, 0, "", true, Array.Empty<PassiveTreeEffect>()),
            new(7, "N7", "small", "Disabled", "Arcano", null, 110, 0, "", false, Array.Empty<PassiveTreeEffect>()),
        };
        var edges = new List<(short, short)> { (1, 2), (2, 3), (3, 4), (2, 5), (6, 7) };
        this._catalog = new PassiveTreeCatalog(nodes, edges);
    }

    /// <summary>Verifies retroactive point budget formula and 127 cap.</summary>
    [Test]
    public void ComputeTotalPoints_RespectsFormulaAndCap()
    {
        Assert.That(PassiveTreeLogic.ComputeTotalPoints(0, 0, 0), Is.EqualTo(0));
        Assert.That(PassiveTreeLogic.ComputeTotalPoints(10, 25, 50), Is.EqualTo(10 + 2 + 1));
        Assert.That(PassiveTreeLogic.ComputeTotalPoints(100, 200, 368), Is.EqualTo(127));
        Assert.That(PassiveTreeLogic.ComputeTotalPoints(150, 400, 500), Is.EqualTo(127));
    }

    /// <summary>Verifies allocation requires adjacency, budget, and enabled state.</summary>
    [Test]
    public void CanAllocate_ValidatesConnectivityBudgetAndEnabled()
    {
        var alloc = new HashSet<short>();

        // Adjacent to DK start (1 -> 2) allowed when budget >= 1
        Assert.That(PassiveTreeLogic.CanAllocate(this._catalog, "DK", alloc, 2, 0, out var err), Is.False);
        Assert.That(err, Is.EqualTo("SEM_PONTOS"));

        Assert.That(PassiveTreeLogic.CanAllocate(this._catalog, "DK", alloc, 2, 2, out err), Is.True);

        // Non-adjacent (3) rejected before 2 is allocated
        Assert.That(PassiveTreeLogic.CanAllocate(this._catalog, "DK", alloc, 3, 2, out err), Is.False);
        Assert.That(err, Is.EqualTo("NAO_LIGADO"));

        // Allocate 2, then 3 becomes valid
        alloc.Add(2);
        Assert.That(PassiveTreeLogic.CanAllocate(this._catalog, "DK", alloc, 3, 2, out err), Is.True);

        // Start node cannot be allocated
        Assert.That(PassiveTreeLogic.CanAllocate(this._catalog, "DK", alloc, 6, 5, out err), Is.False);
        Assert.That(err, Is.EqualTo("NO_INICIAL"));

        // Disabled node rejected
        Assert.That(PassiveTreeLogic.CanAllocate(this._catalog, "DW", new HashSet<short>(), 7, 5, out err), Is.False);
        Assert.That(err, Is.EqualTo("NO_DESABILITADO"));
    }

    /// <summary>Verifies deallocation blocks removing bridge nodes while allowing leaves.</summary>
    [Test]
    public void CanDeallocate_PreservesGraphConnectivity()
    {
        var alloc = new HashSet<short> { 2, 3, 4, 5 };

        // Removing bridge node 2 would disconnect 3, 4, 5
        Assert.That(PassiveTreeLogic.CanDeallocate(this._catalog, "DK", alloc, 2, out var err), Is.False);
        Assert.That(err, Is.EqualTo("DESCONECTA"));

        // Removing bridge node 3 would disconnect 4
        Assert.That(PassiveTreeLogic.CanDeallocate(this._catalog, "DK", alloc, 3, out err), Is.False);
        Assert.That(err, Is.EqualTo("DESCONECTA"));

        // Removing leaf 4 and leaf 5 succeeds
        Assert.That(PassiveTreeLogic.CanDeallocate(this._catalog, "DK", alloc, 4, out err), Is.True);
        Assert.That(PassiveTreeLogic.CanDeallocate(this._catalog, "DK", alloc, 5, out err), Is.True);

        // Removing start node rejected
        Assert.That(PassiveTreeLogic.CanDeallocate(this._catalog, "DK", alloc, 1, out err), Is.False);
        Assert.That(err, Is.EqualTo("NO_INICIAL"));
    }

    /// <summary>Verifies PvM caps, PvP halving, and keystone flags.</summary>
    [Test]
    public void BuildCombatProfile_AppliesCapsAndPvpHalving()
    {
        // Nodes 2 + 3 give 55% phys dmg (capped at 45% PvM, 22.5% PvP) and 22% crit (capped at 15% PvM, 8% PvP)
        var profile = PassiveTreeLogic.BuildCombatProfile(this._catalog, [2, 3, 4]);

        Assert.That(profile.PhysDmgPctPvm, Is.EqualTo(0.45f).Within(0.0001f));
        Assert.That(profile.CritChancePvm, Is.EqualTo(0.15f).Within(0.0001f));
        Assert.That(profile.CritChancePvp, Is.EqualTo(0.08f).Within(0.0001f));
        Assert.That(profile.Keystones.HasFlag(PassiveKeystones.BloodPact), Is.True);

        // PvP damage scale: (1 + 0.225) / (1 + 0.45)
        var expectedScale = 1.225f / 1.45f;
        Assert.That(profile.GetPvpDamageScale(isWizardry: false, isCurse: false), Is.EqualTo(expectedScale).Within(0.0001f));
    }

    /// <summary>Verifies respec Zen cost formulas and bitmask encoding.</summary>
    [Test]
    public void RespecCostsAndBitmask_AreAccurate()
    {
        Assert.That(PassiveTreeLogic.ComputeSingleRespecZen(0), Is.EqualTo(500_000));
        Assert.That(PassiveTreeLogic.ComputeSingleRespecZen(10), Is.EqualTo(5_000_000));
        Assert.That(PassiveTreeLogic.ComputeFullRespecZen(0), Is.EqualTo(2_000_000));
        Assert.That(PassiveTreeLogic.ComputeFullRespecZen(10), Is.EqualTo(20_000_000));

        // Nodes 1 and 3 -> bits 0 and 2 -> 0x05
        Assert.That(PassiveTreeLogic.EncodeBitmask([1, 3], 8), Is.EqualTo("05"));
    }
}
