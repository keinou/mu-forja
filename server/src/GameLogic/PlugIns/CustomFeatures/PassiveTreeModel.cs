// <copyright file="PassiveTreeModel.cs" company="MUnique">
// Licensed under the MIT License. See LICENSE file in the project root for full license information.
// </copyright>

namespace MUnique.OpenMU.GameLogic.PlugIns.CustomFeatures;

using System.Text;

/// <summary>
/// Active keystone flags for combat hooks.
/// </summary>
[Flags]
public enum PassiveKeystones
{
    /// <summary>No keystones active.</summary>
    None = 0,

    /// <summary>Pacto de Sangue: skills cost HP instead of Mana, +20% skill damage.</summary>
    BloodPact = 1 << 0,

    /// <summary>Técnica Resoluta: attacks always hit, never Critical or Excellent.</summary>
    ResoluteTechnique = 1 << 1,

    /// <summary>Corpo de Obsidiana: Max SD = 0, +30% Max HP.</summary>
    ObsidianBody = 1 << 2,

    /// <summary>Fúria do Berserker: +35% damage below 35% HP, -10% defense.</summary>
    BerserkerFury = 1 << 3,

    /// <summary>Caçador Solitário: +20% damage solo, -10% in party.</summary>
    LoneHunter = 1 << 4,

    /// <summary>Coração da Forja: +10% double damage, cannot combine with Critical or Excellent.</summary>
    ForgeHeart = 1 << 5,

    /// <summary>Pacto Elemental: +25% elemental skill damage, -10% physical base damage.</summary>
    ElementalPact = 1 << 6,

    /// <summary>Golpe Único: +30% basic attack damage, -20% skill damage.</summary>
    SingleStrike = 1 << 7,
}

/// <summary>
/// One stat effect on a passive tree node.
/// </summary>
public sealed record PassiveTreeEffect(string StatKey, float Value, string Aggregate, float PvpFactor);

/// <summary>
/// One node in the shared passive tree catalog.
/// </summary>
public sealed record PassiveTreeNode(
    short NodeId,
    string Code,
    string Kind,
    string Name,
    string Region,
    string? ClassStart,
    float X,
    float Y,
    string Description,
    bool Enabled,
    IReadOnlyList<PassiveTreeEffect> Effects);

/// <summary>
/// In-memory catalog of passive tree nodes and undirected adjacency.
/// </summary>
public sealed class PassiveTreeCatalog
{
    /// <summary>
    /// Initializes a new instance of the <see cref="PassiveTreeCatalog"/> class.
    /// </summary>
    /// <param name="nodes">All catalog nodes.</param>
    /// <param name="edges">All undirected edges.</param>
    public PassiveTreeCatalog(IReadOnlyList<PassiveTreeNode> nodes, IReadOnlyList<(short A, short B)> edges)
    {
        this.Nodes = nodes.ToDictionary(n => n.NodeId);
        this.ClassStarts = nodes
            .Where(n => n.Kind == "start" && !string.IsNullOrEmpty(n.ClassStart))
            .ToDictionary(n => n.ClassStart!, n => n.NodeId, StringComparer.OrdinalIgnoreCase);

        var adj = new Dictionary<short, HashSet<short>>();
        foreach (var n in nodes)
        {
            adj[n.NodeId] = new HashSet<short>();
        }

        foreach (var (a, b) in edges)
        {
            if (adj.TryGetValue(a, out var sa) && adj.TryGetValue(b, out var sb))
            {
                sa.Add(b);
                sb.Add(a);
            }
        }

        this.Adjacency = adj;
        this.MaxNodeId = nodes.Count > 0 ? nodes.Max(n => n.NodeId) : (short)0;
    }

    /// <summary>Gets all nodes keyed by node id.</summary>
    public IReadOnlyDictionary<short, PassiveTreeNode> Nodes { get; }

    /// <summary>Gets the starting node id for each class code (DW, DK, FE, MG, DL, SU, RF).</summary>
    public IReadOnlyDictionary<string, short> ClassStarts { get; }

    /// <summary>Gets undirected adjacency sets.</summary>
    public IReadOnlyDictionary<short, HashSet<short>> Adjacency { get; }

    /// <summary>Gets the highest node id in the catalog.</summary>
    public short MaxNodeId { get; }
}

/// <summary>
/// Aggregated combat summary of a character's passive tree, including PvP halving metadata.
/// </summary>
public sealed class PassiveTreeCombatProfile
{
    /// <summary>Gets an empty profile with no bonuses.</summary>
    public static PassiveTreeCombatProfile Empty { get; } = new();

    /// <summary>Gets or sets active keystone flags.</summary>
    public PassiveKeystones Keystones { get; set; }

    /// <summary>Gets or sets capped PvM damage multiplier from the tree for physical damage.</summary>
    public float PhysDmgPctPvm { get; set; }

    /// <summary>Gets or sets capped PvM damage multiplier from the tree for wizardry damage.</summary>
    public float WizDmgPctPvm { get; set; }

    /// <summary>Gets or sets capped PvM damage multiplier from the tree for curse damage.</summary>
    public float CurseDmgPctPvm { get; set; }

    /// <summary>Gets or sets general damage multiplier adjustment from keystones (e.g. -0.15).</summary>
    public float AllDmgPct { get; set; }

    /// <summary>Gets or sets capped PvM max HP percentage bonus.</summary>
    public float MaxHpPct { get; set; }

    /// <summary>Gets or sets capped PvM max Mana percentage bonus.</summary>
    public float MaxManaPct { get; set; }

    /// <summary>Gets or sets capped PvM defense percentage adjustment (e.g. Berserker -0.10).</summary>
    public float DefensePct { get; set; }

    /// <summary>Gets or sets capped PvM Critical chance bonus (0..0.15).</summary>
    public float CritChancePvm { get; set; }

    /// <summary>Gets or sets capped PvP Critical chance bonus (0..0.08).</summary>
    public float CritChancePvp { get; set; }

    /// <summary>Gets or sets capped PvM Excellent chance bonus (0..0.15).</summary>
    public float ExcChancePvm { get; set; }

    /// <summary>Gets or sets capped PvP Excellent chance bonus (0..0.08).</summary>
    public float ExcChancePvp { get; set; }

    /// <summary>Gets or sets capped PvM Double Damage chance bonus (0..0.10).</summary>
    public float DoubleChancePvm { get; set; }

    /// <summary>Gets or sets capped PvP Double Damage chance bonus (0..0.05).</summary>
    public float DoubleChancePvp { get; set; }

    /// <summary>Gets or sets capped PvM Ignore Defense chance bonus (0..0.12).</summary>
    public float IgnoreDefPvm { get; set; }

    /// <summary>Gets or sets capped PvP Ignore Defense chance bonus (0..0.06).</summary>
    public float IgnoreDefPvp { get; set; }

    /// <summary>Gets or sets capped PvM Damage Reflection bonus (0..0.15).</summary>
    public float ReflectPvm { get; set; }

    /// <summary>Gets or sets capped PvP Damage Reflection bonus (0..0.10).</summary>
    public float ReflectPvp { get; set; }

    /// <summary>Gets or sets Full Reflect chance bonus.</summary>
    public float FullReflectPvm { get; set; }

    /// <summary>Gets or sets PvP Full Reflect chance bonus.</summary>
    public float FullReflectPvp { get; set; }

    /// <summary>Gets or sets capped PvM Armor Damage Decrease bonus (0..0.12).</summary>
    public float DmgReducePvm { get; set; }

    /// <summary>Gets or sets capped PvP Armor Damage Decrease bonus (0..0.08).</summary>
    public float DmgReducePvp { get; set; }

    /// <summary>Gets or sets DamageReceiveDecrement multiplier adjustment (e.g. -0.15 for Muralha Viva).</summary>
    public float DmgReceiveMult { get; set; }

    /// <summary>Gets or sets capped Attack Speed flat bonus (0..30).</summary>
    public float AttackSpeedFlat { get; set; }

    /// <summary>Gets or sets Attack Speed percentage adjustment (e.g. -0.20 for Muralha Viva).</summary>
    public float AttackSpeedPct { get; set; }

    /// <summary>Gets or sets flat Magic Speed bonus.</summary>
    public float MagicSpeedFlat { get; set; }

    /// <summary>Gets or sets flat attribute bonuses.</summary>
    public float Strength { get; set; }

    /// <summary>Gets or sets flat Agility bonus.</summary>
    public float Agility { get; set; }

    /// <summary>Gets or sets flat Vitality bonus.</summary>
    public float Vitality { get; set; }

    /// <summary>Gets or sets flat Energy bonus.</summary>
    public float Energy { get; set; }

    /// <summary>Gets or sets flat Leadership bonus.</summary>
    public float Leadership { get; set; }

    /// <summary>Gets or sets flat Defense bonus.</summary>
    public float DefenseFlat { get; set; }

    /// <summary>Gets or sets flat Defense Rate bonus.</summary>
    public float DefRateFlat { get; set; }

    /// <summary>Gets or sets flat Attack Rate bonus.</summary>
    public float AtkRateFlat { get; set; }

    /// <summary>Gets or sets flat Skill Damage bonus.</summary>
    public float SkillDmgFlat { get; set; }

    /// <summary>Gets or sets flat Critical Damage bonus.</summary>
    public float CritDmgBonusFlat { get; set; }

    /// <summary>Gets or sets flat Excellent Damage bonus.</summary>
    public float ExcDmgBonusFlat { get; set; }

    /// <summary>Gets or sets HP regen multiplier bonus.</summary>
    public float HpRegenPct { get; set; }

    /// <summary>Gets or sets HP on kill multiplier bonus.</summary>
    public float HpOnKillPct { get; set; }

    /// <summary>Gets or sets Mana regen multiplier adjustment.</summary>
    public float ManaRegenPct { get; set; }

    /// <summary>Gets or sets Mana on kill multiplier bonus.</summary>
    public float ManaOnKillPct { get; set; }

    /// <summary>Gets or sets Mana usage reduction bonus.</summary>
    public float ManaCostRed { get; set; }

    /// <summary>Gets or sets Summon HP increase bonus.</summary>
    public float SummonHpPct { get; set; }

    /// <summary>Gets or sets Summon Defense increase bonus.</summary>
    public float SummonDefPct { get; set; }

    /// <summary>Gets or sets Raven Damage percentage bonus.</summary>
    public float RavenDmgPct { get; set; }

    /// <summary>Gets or sets Raven Critical chance bonus.</summary>
    public float RavenCrit { get; set; }

    /// <summary>Gets or sets Raven Excellent chance bonus.</summary>
    public float RavenExc { get; set; }

    /// <summary>Gets or sets Bonus Defense With Shield percentage bonus.</summary>
    public float ShieldDefPct { get; set; }

    /// <summary>
    /// Gets the PvP damage scale factor to apply on top of the PvM damage multiplier for a given damage type.
    /// </summary>
    /// <param name="isWizardry">True if wizardry damage.</param>
    /// <param name="isCurse">True if curse damage.</param>
    /// <returns>Multiplier in (0, 1] that halves positive tree damage bonus in PvP up to the +25% PvP cap.</returns>
    public float GetPvpDamageScale(bool isWizardry, bool isCurse)
    {
        var pvmPct = isCurse ? this.CurseDmgPctPvm : isWizardry ? this.WizDmgPctPvm : this.PhysDmgPctPvm;
        if (pvmPct <= 0f)
        {
            return 1f;
        }

        var pvpPct = Math.Min(PassiveTreeLogic.MaxDmgPctPvp, pvmPct * 0.5f);
        return (1f + pvpPct) / (1f + pvmPct);
    }
}

/// <summary>
/// Pure, unit-testable rules for the Forge Passive Skill Tree.
/// </summary>
public static class PassiveTreeLogic
{
    /// <summary>Maximum passive points at endgame (100 RR + 20 ML + 7 Bestiary).</summary>
    public const int MaxTotalPoints = 127;

    /// <summary>Maximum full respecs per UTC day.</summary>
    public const int MaxFullRespecsPerDay = 3;

    /// <summary>Minimum cooldown between respec/allocation changes in seconds.</summary>
    public const int RespecCooldownSeconds = 10;

    /// <summary>PvM cap for damage % bonus (+45%).</summary>
    public const float MaxDmgPctPvm = 0.45f;

    /// <summary>PvP cap for damage % bonus (+25%).</summary>
    public const float MaxDmgPctPvp = 0.25f;

    /// <summary>Cap for max HP % bonus (+25%, or +30% if Corpo de Obsidiana is active).</summary>
    public const float MaxHpPctBase = 0.25f;

    /// <summary>PvM cap for Critical chance (+15%).</summary>
    public const float MaxCritPvm = 0.15f;

    /// <summary>PvP cap for Critical chance (+8%).</summary>
    public const float MaxCritPvp = 0.08f;

    /// <summary>PvM cap for Excellent chance (+15%).</summary>
    public const float MaxExcPvm = 0.15f;

    /// <summary>PvP cap for Excellent chance (+8%).</summary>
    public const float MaxExcPvp = 0.08f;

    /// <summary>PvM cap for Double Damage chance (+10%).</summary>
    public const float MaxDoublePvm = 0.10f;

    /// <summary>PvP cap for Double Damage chance (+5%).</summary>
    public const float MaxDoublePvp = 0.05f;

    /// <summary>PvM cap for Ignore Defense chance (+12%).</summary>
    public const float MaxIgnoreDefPvm = 0.12f;

    /// <summary>PvP cap for Ignore Defense chance (+6%).</summary>
    public const float MaxIgnoreDefPvp = 0.06f;

    /// <summary>PvM cap for Damage Reflection (+15%).</summary>
    public const float MaxReflectPvm = 0.15f;

    /// <summary>PvP cap for Damage Reflection (+10%).</summary>
    public const float MaxReflectPvp = 0.10f;

    /// <summary>PvM cap for Armor Damage Decrease (+12%).</summary>
    public const float MaxDmgReducePvm = 0.12f;

    /// <summary>PvP cap for Armor Damage Decrease (+8%).</summary>
    public const float MaxDmgReducePvp = 0.08f;

    /// <summary>PvM cap for flat Attack Speed (+30).</summary>
    public const float MaxAttackSpeedPvm = 30f;

    /// <summary>
    /// Computes total retroactive passive points from resets, Master Level and unlocked Bestiary pets.
    /// </summary>
    /// <param name="resets">Character reset count.</param>
    /// <param name="masterLevel">Character master level.</param>
    /// <param name="unlockedBestiaryPets">Unlocked bestiary pets for this character.</param>
    /// <returns>Total points, capped at 127.</returns>
    public static int ComputeTotalPoints(int resets, int masterLevel, int unlockedBestiaryPets)
    {
        var fromResets = Math.Clamp(resets, 0, 100);
        var fromMaster = Math.Clamp(masterLevel / 10, 0, 20);
        var fromBestiary = Math.Clamp(unlockedBestiaryPets / 50, 0, 7);
        return Math.Min(MaxTotalPoints, fromResets + fromMaster + fromBestiary);
    }

    /// <summary>
    /// Maps an OpenMU CharacterClass.Number to the 2-letter tree class code.
    /// </summary>
    /// <param name="classNumber">The class number (0..25).</param>
    /// <returns>Class code: DW, DK, FE, MG, DL, SU, or RF.</returns>
    public static string MapClassNumberToCode(byte classNumber) => classNumber switch
    {
        0 or 1 or 2 or 3 => "DW",
        4 or 5 or 6 or 7 => "DK",
        8 or 9 or 10 or 11 => "FE",
        12 or 13 or 14 or 15 => "MG",
        16 or 17 or 18 or 19 => "DL",
        20 or 21 or 22 or 23 => "SU",
        24 or 25 or 26 or 27 => "RF",
        _ => "DK",
    };

    /// <summary>
    /// Computes the Zen cost to deallocate a single node.
    /// </summary>
    /// <param name="resets">Current reset count.</param>
    /// <returns>Zen required (500,000 * max(1, resets)).</returns>
    public static int ComputeSingleRespecZen(int resets) => 500_000 * Math.Max(1, resets);

    /// <summary>
    /// Computes the Zen cost for a full respec (in addition to 1 Jewel of Creation).
    /// </summary>
    /// <param name="resets">Current reset count.</param>
    /// <returns>Zen required (2,000,000 * max(1, resets)).</returns>
    public static int ComputeFullRespecZen(int resets) => 2_000_000 * Math.Max(1, resets);

    /// <summary>
    /// Validates whether <paramref name="nodeId"/> can be allocated.
    /// </summary>
    /// <param name="catalog">The tree catalog.</param>
    /// <param name="classCode">The character's class code.</param>
    /// <param name="allocated">Currently allocated non-start node ids.</param>
    /// <param name="nodeId">Target node id to allocate.</param>
    /// <param name="totalPoints">Character's total available point budget.</param>
    /// <param name="errorCode">Error code when returning false.</param>
    /// <returns>True when allocation is valid.</returns>
    public static bool CanAllocate(
        PassiveTreeCatalog catalog,
        string classCode,
        IReadOnlySet<short> allocated,
        short nodeId,
        int totalPoints,
        out string errorCode)
    {
        if (!catalog.ClassStarts.TryGetValue(classCode, out var startId))
        {
            errorCode = "CLASSE_INVALIDA";
            return false;
        }

        if (!catalog.Nodes.TryGetValue(nodeId, out var node))
        {
            errorCode = "NO_INVALIDO";
            return false;
        }

        if (!node.Enabled)
        {
            errorCode = "NO_DESABILITADO";
            return false;
        }

        if (node.Kind == "start")
        {
            errorCode = "NO_INICIAL";
            return false;
        }

        if (allocated.Contains(nodeId))
        {
            errorCode = "JA_ALOCADO";
            return false;
        }

        if (allocated.Count >= totalPoints)
        {
            errorCode = "SEM_PONTOS";
            return false;
        }

        if (!catalog.Adjacency.TryGetValue(nodeId, out var neighbors))
        {
            errorCode = "NAO_LIGADO";
            return false;
        }

        var connected = neighbors.Any(nb => nb == startId || allocated.Contains(nb));
        if (!connected)
        {
            errorCode = "NAO_LIGADO";
            return false;
        }

        errorCode = string.Empty;
        return true;
    }

    /// <summary>
    /// Validates whether <paramref name="nodeId"/> can be deallocated without disconnecting remaining nodes from the class start.
    /// </summary>
    /// <param name="catalog">The tree catalog.</param>
    /// <param name="classCode">The character's class code.</param>
    /// <param name="allocated">Currently allocated non-start node ids.</param>
    /// <param name="nodeId">Target node id to remove.</param>
    /// <param name="errorCode">Error code when returning false.</param>
    /// <returns>True when deallocation preserves connectivity.</returns>
    public static bool CanDeallocate(
        PassiveTreeCatalog catalog,
        string classCode,
        IReadOnlySet<short> allocated,
        short nodeId,
        out string errorCode)
    {
        if (!catalog.ClassStarts.TryGetValue(classCode, out var startId))
        {
            errorCode = "CLASSE_INVALIDA";
            return false;
        }

        if (!catalog.Nodes.TryGetValue(nodeId, out var node) || node.Kind == "start")
        {
            errorCode = "NO_INICIAL";
            return false;
        }

        if (!allocated.Contains(nodeId))
        {
            errorCode = "NAO_ALOCADO";
            return false;
        }

        // BFS from startId through allocated \ {nodeId}
        var visited = new HashSet<short> { startId };
        var queue = new Queue<short>();
        queue.Enqueue(startId);

        while (queue.Count > 0)
        {
            var cur = queue.Dequeue();
            if (!catalog.Adjacency.TryGetValue(cur, out var neighbors))
            {
                continue;
            }

            foreach (var nb in neighbors)
            {
                if (nb != nodeId && allocated.Contains(nb) && visited.Add(nb))
                {
                    queue.Enqueue(nb);
                }
            }
        }

        // Every remaining allocated node must be visited
        var remaining = allocated.Count - 1;
        if (visited.Count - 1 != remaining)
        {
            errorCode = "DESCONECTA";
            return false;
        }

        errorCode = string.Empty;
        return true;
    }

    /// <summary>
    /// Encodes allocated node ids (1-based) into a compact uppercase hex bitmask (bit i = node id i+1).
    /// </summary>
    /// <param name="nodeIds">Allocated node ids (including class start if desired).</param>
    /// <param name="maxNodeId">Maximum node id in catalog.</param>
    /// <returns>Hex string.</returns>
    public static string EncodeBitmask(IEnumerable<short> nodeIds, short maxNodeId)
    {
        var byteCount = (maxNodeId + 7) / 8;
        var bytes = new byte[byteCount];
        foreach (var id in nodeIds)
        {
            if (id >= 1 && id <= maxNodeId)
            {
                var bitIndex = id - 1;
                bytes[bitIndex / 8] |= (byte)(1 << (bitIndex % 8));
            }
        }

        var sb = new StringBuilder(byteCount * 2);
        foreach (var b in bytes)
        {
            sb.Append(b.ToString("X2"));
        }

        return sb.ToString();
    }

    /// <summary>
    /// Aggregates all effects of allocated nodes into a capped <see cref="PassiveTreeCombatProfile"/>.
    /// </summary>
    /// <param name="catalog">The tree catalog.</param>
    /// <param name="allocated">Allocated non-start node ids.</param>
    /// <returns>The computed combat profile.</returns>
    public static PassiveTreeCombatProfile BuildCombatProfile(PassiveTreeCatalog catalog, IEnumerable<short> allocated)
    {
        var p = new PassiveTreeCombatProfile();
        float physPct = 0, wizPct = 0, cursePct = 0, maxHpPct = 0, maxManaPct = 0;
        float crit = 0, exc = 0, dbl = 0, ign = 0, refl = 0, fullRefl = 0, dmgRed = 0, atkSpd = 0;

        foreach (var id in allocated)
        {
            if (!catalog.Nodes.TryGetValue(id, out var node) || !node.Enabled)
            {
                continue;
            }

            foreach (var ef in node.Effects)
            {
                switch (ef.StatKey)
                {
                    case "keystone_blood_pact": p.Keystones |= PassiveKeystones.BloodPact; break;
                    case "keystone_resolute_technique": p.Keystones |= PassiveKeystones.ResoluteTechnique; break;
                    case "keystone_obsidian_body": p.Keystones |= PassiveKeystones.ObsidianBody; break;
                    case "keystone_berserker_fury": p.Keystones |= PassiveKeystones.BerserkerFury; break;
                    case "keystone_lone_hunter": p.Keystones |= PassiveKeystones.LoneHunter; break;
                    case "keystone_forge_heart": p.Keystones |= PassiveKeystones.ForgeHeart; break;
                    case "keystone_elemental_pact": p.Keystones |= PassiveKeystones.ElementalPact; break;
                    case "keystone_single_strike": p.Keystones |= PassiveKeystones.SingleStrike; break;

                    case "phys_dmg_pct": physPct += ef.Value; break;
                    case "wiz_dmg_pct": wizPct += ef.Value; break;
                    case "curse_dmg_pct": cursePct += ef.Value; break;
                    case "all_dmg_pct": p.AllDmgPct += ef.Value; break;
                    case "max_hp_pct": maxHpPct += ef.Value; break;
                    case "max_mana_pct": maxManaPct += ef.Value; break;
                    case "defense_pct": p.DefensePct += ef.Value; break;
                    case "dmg_receive_mult": p.DmgReceiveMult += ef.Value; break;
                    case "atk_speed_pct": p.AttackSpeedPct += ef.Value; break;

                    case "crit_chance": crit += ef.Value; break;
                    case "exc_chance": exc += ef.Value; break;
                    case "double_chance": dbl += ef.Value; break;
                    case "ignore_def": ign += ef.Value; break;
                    case "reflect": refl += ef.Value; break;
                    case "full_reflect": fullRefl += ef.Value; break;
                    case "dmg_reduce": dmgRed += ef.Value; break;
                    case "atk_speed": atkSpd += ef.Value; break;
                    case "magic_speed": p.MagicSpeedFlat += ef.Value; break;

                    case "strength": p.Strength += ef.Value; break;
                    case "agility": p.Agility += ef.Value; break;
                    case "vitality": p.Vitality += ef.Value; break;
                    case "energy": p.Energy += ef.Value; break;
                    case "leadership": p.Leadership += ef.Value; break;
                    case "defense": p.DefenseFlat += ef.Value; break;
                    case "def_rate": p.DefRateFlat += ef.Value; break;
                    case "atk_rate": p.AtkRateFlat += ef.Value; break;
                    case "skill_dmg": p.SkillDmgFlat += ef.Value; break;
                    case "crit_dmg_bonus": p.CritDmgBonusFlat += ef.Value; break;
                    case "exc_dmg_bonus": p.ExcDmgBonusFlat += ef.Value; break;
                    case "hp_regen_pct": p.HpRegenPct += ef.Value; break;
                    case "hp_on_kill_pct": p.HpOnKillPct += ef.Value; break;
                    case "mana_regen_pct": p.ManaRegenPct += ef.Value; break;
                    case "mana_on_kill_pct": p.ManaOnKillPct += ef.Value; break;
                    case "mana_cost_red": p.ManaCostRed += ef.Value; break;
                    case "summon_hp_pct": p.SummonHpPct += ef.Value; break;
                    case "summon_def_pct": p.SummonDefPct += ef.Value; break;
                    case "raven_dmg_pct": p.RavenDmgPct += ef.Value; break;
                    case "raven_crit": p.RavenCrit += ef.Value; break;
                    case "raven_exc": p.RavenExc += ef.Value; break;
                    case "shield_def_pct": p.ShieldDefPct += ef.Value; break;
                }
            }
        }

        // Apply caps (allow negative tradeoffs from keystones to stay negative)
        p.PhysDmgPctPvm = Math.Min(MaxDmgPctPvm, physPct);
        p.WizDmgPctPvm = Math.Min(MaxDmgPctPvm, wizPct);
        p.CurseDmgPctPvm = Math.Min(MaxDmgPctPvm, cursePct);

        var hpCap = p.Keystones.HasFlag(PassiveKeystones.ObsidianBody) ? 0.55f : MaxHpPctBase;
        p.MaxHpPct = Math.Min(hpCap, maxHpPct);
        p.MaxManaPct = Math.Min(0.60f, maxManaPct);

        p.CritChancePvm = Math.Clamp(crit, 0f, MaxCritPvm);
        p.CritChancePvp = Math.Clamp(crit * 0.5f, 0f, MaxCritPvp);

        p.ExcChancePvm = Math.Clamp(exc, 0f, MaxExcPvm);
        p.ExcChancePvp = Math.Clamp(exc * 0.5f, 0f, MaxExcPvp);

        p.DoubleChancePvm = Math.Clamp(dbl, 0f, MaxDoublePvm);
        p.DoubleChancePvp = Math.Clamp(dbl * 0.5f, 0f, MaxDoublePvp);

        p.IgnoreDefPvm = Math.Clamp(ign, 0f, MaxIgnoreDefPvm);
        p.IgnoreDefPvp = Math.Clamp(ign * 0.5f, 0f, MaxIgnoreDefPvp);

        p.ReflectPvm = Math.Clamp(refl, 0f, MaxReflectPvm);
        p.ReflectPvp = Math.Clamp(refl * 0.5f, 0f, MaxReflectPvp);

        p.FullReflectPvm = Math.Clamp(fullRefl, 0f, 0.05f);
        p.FullReflectPvp = Math.Clamp(fullRefl * 0.5f, 0f, 0.03f);

        p.DmgReducePvm = Math.Clamp(dmgRed, 0f, MaxDmgReducePvm);
        p.DmgReducePvp = Math.Clamp(dmgRed * 0.5f, 0f, MaxDmgReducePvp);

        p.AttackSpeedFlat = Math.Clamp(atkSpd, 0f, MaxAttackSpeedPvm);
        return p;
    }
}
