// <copyright file="InstancedDungeonBossMechanics.cs" company="MUnique">
// Licensed under the MIT License. See LICENSE file in the project root for full license information.
// </copyright>

namespace MUnique.OpenMU.GameLogic.PlugIns.CustomFeatures;

using System.Diagnostics;
using System.Threading;
using System.Globalization;
using Microsoft.Extensions.Logging;
using MUnique.OpenMU.AttributeSystem;
using MUnique.OpenMU.DataModel.Configuration;
using MUnique.OpenMU.GameLogic.Attributes;
using MUnique.OpenMU.GameLogic.NPC;

/// <summary>
/// Unified <c>Lorde Gorgon</c> encounter of the Cripta da Forja: tier stat scaling,
/// progressive MMO boss mechanics and the <c>@@DG|</c> protocol for the desktop client.
/// </summary>
public static partial class InstancedDungeonService
{
    private const ushort CryptGuardNumberA = 16; // Elite Skeleton
    private const ushort CryptGuardNumberB = 8; // Poison Bull
    private const ushort CryptCrystalNumber = 423; // Totem Golem

    /// <summary>
    /// Scales min/max physical damage, defense and attack/defense rates of a dungeon monster for its tier.
    /// </summary>
    private static void ScaleDungeonMonster(AttackableNpcBase npc, DungeonTierSpec tier)
    {
        MultiplyAttribute(npc, Stats.MinimumPhysBaseDmg, tier.DamageMultiplier);
        MultiplyAttribute(npc, Stats.MaximumPhysBaseDmg, tier.DamageMultiplier);
        MultiplyAttribute(npc, Stats.DefenseBase, tier.DefenseMultiplier);
        MultiplyAttribute(npc, Stats.AttackRatePvm, tier.RateMultiplier);
        MultiplyAttribute(npc, Stats.DefenseRatePvm, tier.RateMultiplier);
    }

    private static void MultiplyAttribute(AttackableNpcBase npc, AttributeDefinition attribute, double factor)
    {
        if (Math.Abs(factor - 1.0) < 0.001)
        {
            return;
        }

        npc.Attributes.AddElement(new SimpleElement((float)factor, AggregateType.Multiplicate), attribute);
    }

    /// <summary>
    /// Sends a <c>@@DG|</c> protocol line only to desktop MuMain (Season 106) clients.
    /// </summary>
    private static async Task SendDungeonProtocolAsync(Player player, string message)
    {
        if (player.PlayerState.CurrentState.IsDisconnectedOrFinished())
        {
            return;
        }

        if (!ClientPatchVersionGuardPlugIn.IsGuardedDesktopClient(player))
        {
            return;
        }

        try
        {
            await player.ShowBlueMessageAsync(message).ConfigureAwait(false);
        }
        catch
        {
            // ignore
        }
    }

    private static async Task BroadcastDungeonProtocolAsync(DungeonSession session, string message)
    {
        foreach (var p in session.GetActivePlayers())
        {
            await SendDungeonProtocolAsync(p, message).ConfigureAwait(false);
        }
    }

    private static string TierProtocolLabel(DungeonTierSpec tier)
    {
        var name = tier.Name.Replace("í", "i", StringComparison.Ordinal).Replace("Í", "I", StringComparison.Ordinal);
        return $"T{tier.Tier} {name}";
    }

    private static async Task<AttackableNpcBase?> SpawnDungeonMonsterAsync(
        DungeonSession session,
        ushort monsterNumber,
        int health,
        byte x1,
        byte y1,
        byte x2,
        byte y2,
        int spawnIndex)
    {
        var monsterDef = session.GameContext.Configuration.Monsters.FirstOrDefault(m => m.Number == monsterNumber);
        if (monsterDef is null)
        {
            return null;
        }

        var spot = FindWalkableNear(session.Map, x1, y1);
        var spawnArea = new MonsterSpawnArea
        {
            GameMap = session.Map.Definition,
            MonsterDefinition = monsterDef,
            Quantity = 1,
            SpawnTrigger = SpawnTrigger.OnceAtWaveStart,
            RespawnDelayOverride = TimeSpan.FromHours(1),
            MaximumHealthOverride = Math.Clamp(health, 100, 100_000_000),
            X1 = x2 == x1 ? spot.X : x1,
            Y1 = y2 == y1 ? spot.Y : y1,
            X2 = x2 == x1 ? spot.X : x2,
            Y2 = y2 == y1 ? spot.Y : y2,
        };

        var npc = await session.GameContext.MapInitializer
            .InitializeSpawnAsync(spawnIndex, session.Map, spawnArea, null, null)
            .ConfigureAwait(false);
        if (npc is AttackableNpcBase attackable)
        {
            ScaleDungeonMonster(attackable, session.Tier);
            return attackable;
        }

        return null;
    }

    private static (byte X, byte Y) FindWalkableNear(GameMap map, byte x, byte y)
    {
        if (map.Terrain.WalkMap[x, y] && !map.Terrain.SafezoneMap[x, y])
        {
            return (x, y);
        }

        for (var radius = 1; radius <= 8; radius++)
        {
            for (var dx = -radius; dx <= radius; dx++)
            {
                for (var dy = -radius; dy <= radius; dy++)
                {
                    var nx = x + dx;
                    var ny = y + dy;
                    if (nx < 1 || ny < 1 || nx > 254 || ny > 254)
                    {
                        continue;
                    }

                    if (map.Terrain.WalkMap[nx, ny] && !map.Terrain.SafezoneMap[nx, ny])
                    {
                        return ((byte)nx, (byte)ny);
                    }
                }
            }
        }

        return (x, y);
    }

    /// <summary>
    /// Spawns the unified boss and runs its mechanics until it dies or the run ends.
    /// </summary>
    private static async Task<bool> SpawnAndFightBossAsync(DungeonSession session, CancellationToken ct)
    {
        var boss = await SpawnDungeonMonsterAsync(session, UnifiedBossNumber, session.Tier.BossHealth, 133, 94, 137, 98, 900).ConfigureAwait(false);
        if (boss is null)
        {
            return true;
        }

        var fight = new BossFight(session, boss);
        session.Fight = fight;
        var died = new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
        boss.Died += (_, _) => died.TrySetResult(true);

        if (!boss.IsAlive)
        {
            died.TrySetResult(true);
        }

        var mechanics = RunBossMechanicsAsync(fight, ct);
        using var reg = ct.Register(() => died.TrySetCanceled(ct));
        try
        {
            var cleared = await died.Task.ConfigureAwait(false);
            return cleared;
        }
        finally
        {
            fight.Finished = true;
            fight.ClearShieldTerrain();
            await BroadcastDungeonProtocolAsync(session, "@@DG|CLEAR").ConfigureAwait(false);
            try
            {
                await mechanics.ConfigureAwait(false);
            }
            catch (OperationCanceledException)
            {
                // run ended
            }
        }
    }

    private static async Task RunBossMechanicsAsync(BossFight fight, CancellationToken ct)
    {
        var session = fight.Session;
        var tier = session.Tier.Tier;
        var clock = Stopwatch.StartNew();
        var nextFenda = 10_000L;
        var nextPocas = 14_000L;
        var nextCollapse = long.MaxValue;
        var nextShieldNotice = 0L;
        var lastBar = -10_000L;
        fight.NextAoeId = 1;

        await BroadcastAsync(session, "[Boss] Lorde Gorgon desperta! Observe o chao: saia dos circulos vermelhos e corra para o circulo dourado.").ConfigureAwait(false);

        while (!ct.IsCancellationRequested && !fight.Finished && !session.IsDisposed && fight.Boss.IsAlive)
        {
            var now = clock.ElapsedMilliseconds;
            var boss = fight.Boss;
            var maxHp = Math.Max(1, (int)boss.Attributes[Stats.MaximumHealth]);
            var hpPct = boss.Health / (double)maxHp;

            if (fight.ShieldActive)
            {
                fight.RefreshShieldTerrain();
                if (boss.IsAlive && boss.Health < fight.ShieldLockHp)
                {
                    boss.Health = fight.ShieldLockHp;
                }

                var crystalsAlive = fight.Crystals.Count(c => c.IsAlive);
                if (crystalsAlive == 0)
                {
                    fight.ShieldActive = false;
                    fight.ClearShieldTerrain();
                    await BroadcastAsync(session, "[Boss] Escudo quebrado! Ataquem o Lorde Gorgon!").ConfigureAwait(false);
                }
                else if (now >= nextShieldNotice)
                {
                    nextShieldNotice = now + 10_000;
                    await BroadcastAsync(session, $"[Boss] ESCUDO ATIVO! Destrua os 2 Cristais da Cripta para quebrar a invulnerabilidade! ({2 - crystalsAlive}/2)").ConfigureAwait(false);
                }
            }

            // Resolve telegraphs whose countdown ended.
            foreach (var zone in fight.Zones.Where(z => !z.Resolved && now >= z.ResolveAtMs).ToList())
            {
                zone.Resolved = true;
                await ResolveZoneAsync(fight, zone).ConfigureAwait(false);
            }

            fight.Zones.RemoveAll(z => z.Resolved);

            if (!fight.ShieldActive && boss.IsAlive)
            {
                hpPct = boss.Health / (double)maxHp;

                if (tier >= 3 && !fight.GuardsTriggered && hpPct <= 0.60)
                {
                    fight.GuardsTriggered = true;
                    await SpawnGuardsAsync(fight).ConfigureAwait(false);
                }

                if (fight.GuardsTriggered && !fight.GuardsResolved && fight.GuardsDeadlineMs > 0 && now >= fight.GuardsDeadlineMs)
                {
                    fight.GuardsResolved = true;
                    var aliveGuards = fight.Guards.Count(g => g.IsAlive);
                    if (aliveGuards > 0 && boss.IsAlive)
                    {
                        var heal = (int)(maxHp * 0.12 * aliveGuards);
                        boss.Health = Math.Min(maxHp, boss.Health + heal);
                        await BroadcastAsync(session, "[Boss] Os Guardas curaram o Lorde Gorgon!").ConfigureAwait(false);
                    }
                }

                if (tier >= 4 && !fight.Shield1Triggered && hpPct <= 0.50)
                {
                    fight.Shield1Triggered = true;
                    await StartShieldAsync(fight, 0.50).ConfigureAwait(false);
                    nextShieldNotice = now + 10_000;
                }
                else if (tier >= 5 && fight.Shield1Triggered && !fight.Shield2Triggered && !fight.ShieldActive && hpPct <= 0.20)
                {
                    fight.Shield2Triggered = true;
                    await StartShieldAsync(fight, 0.20).ConfigureAwait(false);
                    nextShieldNotice = now + 10_000;
                }

                if (tier >= 5 && hpPct <= 0.35 && nextCollapse == long.MaxValue)
                {
                    nextCollapse = now;
                }

                if (!fight.Enraged && hpPct <= 0.25)
                {
                    fight.Enraged = true;
                    MultiplyAttribute(boss, Stats.MinimumPhysBaseDmg, 1.35);
                    MultiplyAttribute(boss, Stats.MaximumPhysBaseDmg, 1.35);
                    await BroadcastAsync(session, "[Boss] Lorde Gorgon entrou em FURIA DA FORJA! (+35% dano e ataques mais rapidos!)").ConfigureAwait(false);
                }
            }

            var cooldownFactor = fight.Enraged ? 0.7 : 1.0;

            if (!fight.ShieldActive && boss.IsAlive && now >= nextFenda)
            {
                nextFenda = now + (long)(14_000 * cooldownFactor);
                await StartFendaAsync(fight, now).ConfigureAwait(false);
            }

            if (tier >= 2 && !fight.ShieldActive && boss.IsAlive && now >= nextPocas)
            {
                nextPocas = now + (long)(18_000 * cooldownFactor);
                await StartPocasAsync(fight, now).ConfigureAwait(false);
            }

            if (tier >= 5 && !fight.ShieldActive && boss.IsAlive && now >= nextCollapse)
            {
                nextCollapse = now + (long)(28_000 * cooldownFactor);
                await StartCollapseAsync(fight, now).ConfigureAwait(false);
            }

            if (now - lastBar >= 500)
            {
                lastBar = now;
                await BroadcastDungeonProtocolAsync(session, BuildBossBar(fight, now)).ConfigureAwait(false);
            }

            try
            {
                await Task.Delay(200, ct).ConfigureAwait(false);
            }
            catch (OperationCanceledException)
            {
                break;
            }
        }
    }

    private static string BuildBossBar(BossFight fight, long now)
    {
        var boss = fight.Boss;
        var maxHp = Math.Max(1, (int)boss.Attributes[Stats.MaximumHealth]);
        var hp = Math.Max(0, boss.Health);
        var castName = string.Empty;
        var remain = 0L;
        var total = 0L;

        var pending = fight.Zones.Where(z => !z.Resolved).OrderBy(z => z.ResolveAtMs).FirstOrDefault();
        if (fight.ShieldActive)
        {
            var alive = fight.Crystals.Count(c => c.IsAlive);
            castName = $"Escudo da Cripta ({2 - alive}/2 Cristais)";
        }
        else if (pending is not null)
        {
            castName = pending.CastName;
            remain = Math.Max(0, pending.ResolveAtMs - now);
            total = pending.TotalMs;
        }

        return string.Create(
            CultureInfo.InvariantCulture,
            $"@@DG|BOSS|{UnifiedBossName}|{TierProtocolLabel(fight.Session.Tier)}|{hp}|{maxHp}|{(fight.ShieldActive ? 1 : 0)}|{castName}|{remain}|{total}");
    }

    private static async Task StartFendaAsync(BossFight fight, long now)
    {
        var boss = fight.Boss;
        var bx = boss.Position.X;
        var by = boss.Position.Y;
        var id = fight.NextAoeId++;
        // True HP damage (bypasses SD and defense), as a fraction of Max HP.
        var pct = fight.Session.Tier.Tier switch
        {
            1 => 0.65,
            2 => 0.75,
            3 => 0.82,
            4 => 0.90,
            _ => 0.95,
        };
        if (fight.Enraged)
        {
            pct = Math.Min(1.0, pct + 0.25);
        }

        fight.Zones.Add(new TelegraphZone
        {
            Id = id,
            Safe = false,
            X = bx,
            Y = by,
            Radius = 4,
            ResolveAtMs = now + 3000,
            TotalMs = 3000,
            DamagePct = pct,
            CastName = "Fenda Sismica",
        });

        await BroadcastDungeonProtocolAsync(fight.Session, $"@@DG|AOE|{id}|danger|{bx}|{by}|4|3000").ConfigureAwait(false);
        await BroadcastAsync(fight.Session, "[Boss] Lorde Gorgon prepara Fenda Sismica! Afaste-se do Boss em 3s!").ConfigureAwait(false);
    }

    private static async Task StartPocasAsync(BossFight fight, long now)
    {
        var players = fight.Session.GetActivePlayers().Where(p => p.IsAlive && !p.PlayerState.CurrentState.IsDisconnectedOrFinished()).ToList();
        if (players.Count == 0)
        {
            return;
        }

        // True HP damage (bypasses SD and defense), as a fraction of Max HP.
        var pct = fight.Session.Tier.Tier switch
        {
            2 => 0.70,
            3 => 0.80,
            4 => 0.88,
            _ => 0.95,
        };
        if (fight.Enraged)
        {
            pct = Math.Min(1.0, pct + 0.25);
        }

        var targets = players.OrderBy(_ => Random.Shared.Next()).Take(2).ToList();
        foreach (var target in targets)
        {
            var px = target.Position.X;
            var py = target.Position.Y;
            var id = fight.NextAoeId++;
            fight.Zones.Add(new TelegraphZone
            {
                Id = id,
                Safe = false,
                X = px,
                Y = py,
                Radius = 3,
                ResolveAtMs = now + 2500,
                TotalMs = 2500,
                DamagePct = pct,
                CastName = "Pocas da Cripta",
            });
            await BroadcastDungeonProtocolAsync(fight.Session, $"@@DG|AOE|{id}|danger|{px}|{py}|3|2500").ConfigureAwait(false);
        }

        await BroadcastAsync(fight.Session, "[Boss] Pocas da Cripta sob seus pes! Mova-se em 2.5s!").ConfigureAwait(false);
    }

    private static async Task StartCollapseAsync(BossFight fight, long now)
    {
        var boss = fight.Boss;
        var angle = Random.Shared.NextDouble() * Math.PI * 2;
        var distance = 5 + Random.Shared.Next(3);
        var sx = (byte)Math.Clamp(boss.Position.X + (int)Math.Round(Math.Cos(angle) * distance), 1, 254);
        var sy = (byte)Math.Clamp(boss.Position.Y + (int)Math.Round(Math.Sin(angle) * distance), 1, 254);
        var spot = FindWalkableNear(fight.Session.Map, sx, sy);
        var id = fight.NextAoeId++;
        fight.Zones.Add(new TelegraphZone
        {
            Id = id,
            Safe = true,
            X = spot.X,
            Y = spot.Y,
            Radius = 3,
            ResolveAtMs = now + 3500,
            TotalMs = 3500,
            DamagePct = fight.Enraged ? 1.0 : 0.95,
            CastName = "Colapso da Forja - SAFE ZONE!",
        });

        await BroadcastDungeonProtocolAsync(fight.Session, $"@@DG|AOE|{id}|safe|{spot.X}|{spot.Y}|3|3500").ConfigureAwait(false);
        await BroadcastAsync(fight.Session, "[Boss] COLAPSO DA FORJA! Corra para o circulo DOURADO em 3.5s!").ConfigureAwait(false);
    }

    private static double TileDistance(int x1, int y1, int x2, int y2)
    {
        var dx = x1 - x2;
        var dy = y1 - y2;
        return Math.Sqrt((dx * dx) + (dy * dy));
    }

    private static async Task ResolveZoneAsync(BossFight fight, TelegraphZone zone)
    {
        var boss = fight.Boss;
        if (!boss.IsAlive)
        {
            return;
        }

        foreach (var player in fight.Session.GetActivePlayers())
        {
            if (!player.IsAlive || player.Attributes is null || player.PlayerState.CurrentState.IsDisconnectedOrFinished())
            {
                continue;
            }

            if (player.CurrentMap != fight.Session.Map)
            {
                continue;
            }

            var dist = TileDistance(player.Position.X, player.Position.Y, zone.X, zone.Y);
            var inside = dist <= zone.Radius;
            var hit = zone.Safe ? !inside : inside;
            if (!hit)
            {
                continue;
            }

            var maxHp = player.Attributes[Stats.MaximumHealth];
            var damage = (float)Math.Max(1, Math.Round(maxHp * zone.DamagePct));
            var before = Math.Max(0f, player.Attributes[Stats.CurrentHealth]);
            try
            {
                // True HP damage: bypasses Shield (SD) and defense, updates the client's HP orb
                // and completes a proper death (respawn + dungeon cleanup) when HP reaches 0.
                await player.ApplyHealthTollAsync(damage).ConfigureAwait(false);
                var after = Math.Max(0f, player.Attributes?[Stats.CurrentHealth] ?? 0f);
                var dealt = (int)Math.Max(0, Math.Round(before - after));
                var skillName = zone.Safe ? "Colapso da Forja" : zone.CastName.Replace("Sismica", "Sísmica", StringComparison.Ordinal).Replace("Pocas", "Poças", StringComparison.Ordinal);
                if (!player.PlayerState.CurrentState.IsDisconnectedOrFinished())
                {
                    await player.ShowBlueMessageAsync($"[Boss] {skillName} atingiu você (-{dealt} HP real)!").ConfigureAwait(false);
                }
            }
            catch (Exception ex)
            {
                fight.Session.Logger.LogWarning(ex, "Dungeon boss mechanic damage failed for {Player}.", player);
            }
        }
    }

    private static async Task SpawnGuardsAsync(BossFight fight)
    {
        var boss = fight.Boss;
        var hp = Math.Max(20_000, (int)(fight.Session.Tier.BossHealth * 0.035));
        var offsets = new (int Dx, int Dy, ushort Number)[]
        {
            (-3, 2, CryptGuardNumberA),
            (3, -2, CryptGuardNumberB),
        };

        foreach (var (dx, dy, number) in offsets)
        {
            var x = (byte)Math.Clamp(boss.Position.X + dx, 1, 254);
            var y = (byte)Math.Clamp(boss.Position.Y + dy, 1, 254);
            var guard = await SpawnDungeonMonsterAsync(fight.Session, number, hp, x, y, x, y, 910 + fight.Guards.Count).ConfigureAwait(false);
            if (guard is not null)
            {
                fight.Guards.Add(guard);
            }
        }

        fight.GuardsDeadlineMs = fight.ClockMs() + 12_000;
        await BroadcastAsync(fight.Session, "[Boss] Guardas da Cripta surgiram! Elimine-os em 12s ou eles curam o Boss!").ConfigureAwait(false);
    }

    private static async Task StartShieldAsync(BossFight fight, double threshold)
    {
        var maxHp = Math.Max(1, (int)fight.Boss.Attributes[Stats.MaximumHealth]);
        fight.ShieldLockHp = Math.Max(1, (int)Math.Round(maxHp * threshold));
        if (fight.Boss.IsAlive && fight.Boss.Health < fight.ShieldLockHp)
        {
            fight.Boss.Health = fight.ShieldLockHp;
        }

        fight.Crystals.Clear();
        var crystalHp = Math.Max(15_000, (int)(fight.Session.Tier.BossHealth * 0.05));
        var corners = new (byte X, byte Y)[] { (122, 84), (147, 111) };
        foreach (var (x, y) in corners)
        {
            var crystal = await SpawnDungeonMonsterAsync(fight.Session, CryptCrystalNumber, crystalHp, x, y, x, y, 930 + fight.Crystals.Count).ConfigureAwait(false);
            if (crystal is not null)
            {
                fight.Crystals.Add(crystal);
            }
        }

        fight.ShieldActive = fight.Crystals.Count > 0;
        if (fight.ShieldActive)
        {
            fight.RefreshShieldTerrain();
            await BroadcastAsync(fight.Session, "[Boss] ESCUDO ATIVO! Destrua os 2 Cristais da Cripta para quebrar a invulnerabilidade!").ConfigureAwait(false);
        }
    }

    private sealed class TelegraphZone
    {
        public int Id { get; set; }
        public bool Safe { get; set; }
        public byte X { get; set; }
        public byte Y { get; set; }
        public int Radius { get; set; }
        public long ResolveAtMs { get; set; }
        public int TotalMs { get; set; }
        public double DamagePct { get; set; }
        public string CastName { get; set; } = string.Empty;
        public bool Resolved { get; set; }
    }

    private sealed class BossFight
    {
        private readonly Stopwatch _clock = Stopwatch.StartNew();
        private readonly List<(byte X, byte Y)> _shieldTiles = new();

        public BossFight(DungeonSession session, AttackableNpcBase boss)
        {
            this.Session = session;
            this.Boss = boss;
        }

        public DungeonSession Session { get; }
        public AttackableNpcBase Boss { get; }
        public List<TelegraphZone> Zones { get; } = new();
        public List<AttackableNpcBase> Guards { get; } = new();
        public List<AttackableNpcBase> Crystals { get; } = new();
        public int NextAoeId { get; set; }
        public bool ShieldActive { get; set; }
        public int ShieldLockHp { get; set; }
        public bool Shield1Triggered { get; set; }
        public bool Shield2Triggered { get; set; }
        public bool GuardsTriggered { get; set; }
        public bool GuardsResolved { get; set; }
        public long GuardsDeadlineMs { get; set; }
        public bool Enraged { get; set; }
        public bool Finished { get; set; }

        public long ClockMs() => this._clock.ElapsedMilliseconds;

        public void RefreshShieldTerrain()
        {
            this.ClearShieldTerrain();
            if (!this.ShieldActive || !this.Boss.IsAlive)
            {
                return;
            }

            var terrain = this.Session.Map.Terrain;
            var bx = this.Boss.Position.X;
            var by = this.Boss.Position.Y;
            for (var dx = -2; dx <= 2; dx++)
            {
                for (var dy = -2; dy <= 2; dy++)
                {
                    var x = bx + dx;
                    var y = by + dy;
                    if (x < 0 || y < 0 || x > 255 || y > 255)
                    {
                        continue;
                    }

                    if (terrain.SafezoneMap[x, y])
                    {
                        continue;
                    }

                    terrain.ApplyTerrainAttribute((byte)x, (byte)y, TerrainAttributeType.Safezone, true);
                    this._shieldTiles.Add(((byte)x, (byte)y));
                }
            }
        }

        public void ClearShieldTerrain()
        {
            var terrain = this.Session.Map.Terrain;
            foreach (var (x, y) in this._shieldTiles)
            {
                terrain.ApplyTerrainAttribute(x, y, TerrainAttributeType.Safezone, false);
            }

            this._shieldTiles.Clear();
        }
    }
}
