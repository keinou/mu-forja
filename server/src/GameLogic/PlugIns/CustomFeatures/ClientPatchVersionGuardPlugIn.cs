// <copyright file="ClientPatchVersionGuardPlugIn.cs" company="MUnique">
// Licensed under the MIT License. See LICENSE file in the project root for full license information.
// </copyright>

namespace MUnique.OpenMU.GameLogic.PlugIns.CustomFeatures;

using System.Collections.Concurrent;
using System.IO;
using System.Reflection;
using System.Runtime.CompilerServices;
using System.Runtime.InteropServices;
using System.Text.Json;
using MUnique.OpenMU.GameLogic.Offline;
using MUnique.OpenMU.GameLogic.PlugIns.ChatCommands;
using MUnique.OpenMU.PlugIns;

/// <summary>
/// Reads the patch version published by the MU FORJA launcher (manifest.json) with a short cache.
/// Fail-open: returns null when the manifest does not exist or cannot be parsed.
/// </summary>
internal static class LivePatchManifest
{
    private const string ManifestPath = @"D:\dev\MuPatchFiles\manifest.json";
    private static readonly TimeSpan CacheTtl = TimeSpan.FromSeconds(10);
    private static readonly object Sync = new();
    private static DateTime _lastReadUtc = DateTime.MinValue;
    private static string? _cachedVersion;

    /// <summary>
    /// Gets the currently published patch version, or null when it cannot be determined.
    /// </summary>
    public static string? GetCurrentVersion()
    {
        lock (Sync)
        {
            var now = DateTime.UtcNow;
            if (now - _lastReadUtc < CacheTtl)
            {
                return _cachedVersion;
            }

            _lastReadUtc = now;
            _cachedVersion = ReadVersion();
            return _cachedVersion;
        }
    }

    private static string? ReadVersion()
    {
        try
        {
            if (!File.Exists(ManifestPath))
            {
                return null;
            }

            string json;
            using (var stream = new FileStream(ManifestPath, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete))
            using (var reader = new StreamReader(stream))
            {
                json = reader.ReadToEnd();
            }

            using var doc = JsonDocument.Parse(json);
            if (doc.RootElement.ValueKind == JsonValueKind.Object
                && doc.RootElement.TryGetProperty("version", out var versionElement))
            {
                var version = versionElement.ValueKind == JsonValueKind.String
                    ? versionElement.GetString()
                    : versionElement.ToString();
                version = version?.Trim();
                return string.IsNullOrEmpty(version) ? null : version;
            }

            return null;
        }
        catch
        {
            return null;
        }
    }
}

/// <summary>
/// Server-side live patch guard for desktop MuMain (2.05a, Open Source client, Season 106) players.
/// A current client sends "/__cver &lt;client-version.txt&gt;" shortly after entering the world.
/// Players which never verify, or verify with an outdated version, are disconnected.
/// Web client (1.04d, Season 6) players and offline/bot players are never affected.
/// </summary>
[PlugIn]
[Display(Name = "ClientPatchVersionGuard", Description = "Disconnects desktop MuMain clients whose patch version differs from the published launcher manifest.")]
[Guid("6E2C1A90-4B77-4E2A-9C31-0A7F5D8B1037")]
public class ClientPatchVersionGuardPlugIn : IPlayerStateChangedPlugIn, IPeriodicTaskPlugIn
{
    /// <summary>
    /// The Season value of the desktop MuMain client definition (version bytes "20501").
    /// The web client (GMO, "10404") uses Season 6.
    /// </summary>
    internal const byte MuMainSeason = 106;

    internal const string OutdatedMessage = "Versao do cliente desatualizada! Feche o jogo e atualize pelo MU-FORJA-Launcher.";

    private static readonly TimeSpan GracePeriod = TimeSpan.FromSeconds(12);
    private static readonly TimeSpan KickDelay = TimeSpan.FromSeconds(2);
    private static readonly ConcurrentDictionary<Player, SessionState> Sessions = new(ReferenceEqualityComparer.Instance);
    private static readonly ConcurrentDictionary<Type, PropertyInfo?> ClientVersionProperties = new();

    private sealed class SessionState
    {
        public DateTime? InWorldSinceUtc;
        public string? VerifiedVersion;
        public int KickStarted;
    }

    /// <inheritdoc />
    public ValueTask PlayerStateChangedAsync(Player player, State previousState, State currentState)
    {
        try
        {
            if (currentState.IsDisconnectedOrFinished())
            {
                Sessions.TryRemove(player, out _);
                return ValueTask.CompletedTask;
            }

            if (currentState != PlayerState.EnteredWorld || player.SelectedCharacter is null)
            {
                return ValueTask.CompletedTask;
            }

            if (!IsGuardedDesktopClient(player))
            {
                return ValueTask.CompletedTask;
            }

            var state = Sessions.GetOrAdd(player, _ => new SessionState());
            lock (state)
            {
                // Keep the first entry time across map changes, so hopping maps can't extend the grace period.
                state.InWorldSinceUtc ??= DateTime.UtcNow;
            }
        }
        catch (Exception ex)
        {
            player.Logger.LogWarning(ex, "ClientPatchVersionGuard enter-world hook failed.");
        }

        return ValueTask.CompletedTask;
    }

    /// <inheritdoc />
    public async ValueTask ExecuteTaskAsync(GameContext gameContext)
    {
        try
        {
            var current = LivePatchManifest.GetCurrentVersion();
            var now = DateTime.UtcNow;
            var players = await gameContext.GetPlayersAsync().ConfigureAwait(false);
            var online = new HashSet<Player>(players, ReferenceEqualityComparer.Instance);

            foreach (var player in players)
            {
                if (!player.IsConnected || player.SelectedCharacter is null || !IsGuardedDesktopClient(player))
                {
                    continue;
                }

                var state = Sessions.GetOrAdd(player, _ => new SessionState());
                bool kick = false;
                lock (state)
                {
                    state.InWorldSinceUtc ??= now;
                    if (current is not null && state.KickStarted == 0)
                    {
                        if (state.VerifiedVersion is not null)
                        {
                            // Verified before, but a newer patch was published since then.
                            kick = !string.Equals(state.VerifiedVersion, current, StringComparison.Ordinal);
                        }
                        else
                        {
                            // Old Main.exe (before the guard) or a client bypassing the launcher: never sent /__cver.
                            kick = now - state.InWorldSinceUtc.Value >= GracePeriod;
                        }
                    }
                }

                if (kick)
                {
                    await KickAsync(player, state, current!, "not verified for current patch").ConfigureAwait(false);
                }
            }

            // Drop sessions of players which are gone (covers disconnects without a state change).
            foreach (var known in Sessions.Keys)
            {
                if (!online.Contains(known) && !known.IsConnected)
                {
                    Sessions.TryRemove(known, out _);
                }
            }
        }
        catch (Exception ex)
        {
            System.Diagnostics.Debug.WriteLine(ex);
        }
    }

    /// <inheritdoc />
    public void ForceStart()
    {
        // Nothing to schedule; the check runs every second.
    }

    /// <summary>
    /// Records the version reported by the client through /__cver.
    /// </summary>
    /// <returns><c>true</c> when the reported version matches the published patch.</returns>
    internal static bool Verify(Player player, string reportedVersion, string currentVersion)
    {
        var matches = string.Equals(reportedVersion.Trim(), currentVersion.Trim(), StringComparison.Ordinal);
        if (!matches)
        {
            return false;
        }

        var state = Sessions.GetOrAdd(player, _ => new SessionState());
        lock (state)
        {
            state.VerifiedVersion = currentVersion.Trim();
            state.InWorldSinceUtc ??= DateTime.UtcNow;
        }

        return true;
    }

    internal static async ValueTask KickAsync(Player player, string reason)
    {
        var state = Sessions.GetOrAdd(player, _ => new SessionState());
        await KickAsync(player, state, LivePatchManifest.GetCurrentVersion() ?? "?", reason).ConfigureAwait(false);
    }

    private static async ValueTask KickAsync(Player player, SessionState state, string currentVersion, string reason)
    {
        lock (state)
        {
            if (state.KickStarted != 0)
            {
                return;
            }

            state.KickStarted = 1;
        }

        player.Logger.LogInformation(
            "ClientPatchVersionGuard: disconnecting {Player} ({Reason}); published patch {Version}.",
            player,
            reason,
            currentVersion);
        try
        {
            await player.ShowBlueMessageAsync(OutdatedMessage).ConfigureAwait(false);
        }
        catch (Exception ex)
        {
            player.Logger.LogDebug(ex, "ClientPatchVersionGuard: could not send outdated notice.");
        }

        await Task.Delay(KickDelay).ConfigureAwait(false);
        if (player.IsConnected)
        {
            await player.DisconnectAsync().ConfigureAwait(false);
        }
    }

    /// <summary>
    /// Determines whether the player is a desktop MuMain (2.05a) client. The client version lives on
    /// the GameServer's RemotePlayer, so it is read through reflection. Unknown versions are not guarded.
    /// </summary>
    internal static bool IsGuardedDesktopClient(Player player)
    {
        if (player is OfflinePlayer || player.Account?.IsBot == true || player.IsTemplatePlayer)
        {
            return false;
        }

        var property = ClientVersionProperties.GetOrAdd(player.GetType(), t => t.GetProperty("ClientVersion", BindingFlags.Public | BindingFlags.Instance));
        var value = property?.GetValue(player);
        if (value is null)
        {
            return false;
        }

        var season = value.GetType().GetProperty("Season")?.GetValue(value);
        return season is byte s && s == MuMainSeason;
    }
}

/// <summary>
/// Silent handshake command sent by current MuMain clients: "/__cver &lt;version&gt;".
/// Registered as a chat command, so it is never broadcast to other players.
/// </summary>
[PlugIn]
[Display(Name = "ClientPatchVersionHandshake", Description = "Receives the silent /__cver <version> handshake from desktop MuMain clients.")]
[Guid("6E2C1A90-4B77-4E2A-9C31-0A7F5D8B1038")]
public class ClientPatchVersionHandshakeCommandPlugIn : IChatCommandPlugIn
{
    private const string Command = "/__cver";

    /// <inheritdoc />
    public string Key => Command;

    /// <inheritdoc />
    public CharacterStatus MinCharacterStatusRequirement => CharacterStatus.Normal;

    /// <inheritdoc />
    public async ValueTask HandleCommandAsync(Player player, string command)
    {
        try
        {
            if (!ClientPatchVersionGuardPlugIn.IsGuardedDesktopClient(player))
            {
                return;
            }

            var current = LivePatchManifest.GetCurrentVersion();
            if (current is null)
            {
                // Fail-open: manifest missing or unreadable.
                return;
            }

            var parts = command.Split(' ', StringSplitOptions.RemoveEmptyEntries);
            var reported = parts.Length >= 2 ? parts[1].Trim() : string.Empty;
            if (ClientPatchVersionGuardPlugIn.Verify(player, reported, current))
            {
                player.Logger.LogDebug("ClientPatchVersionGuard: {Player} verified patch {Version}.", player, current);
                return;
            }

            player.Logger.LogInformation(
                "ClientPatchVersionGuard: {Player} reported outdated patch '{Reported}', published is {Version}.",
                player,
                reported,
                current);
            await ClientPatchVersionGuardPlugIn.KickAsync(player, "reported outdated version").ConfigureAwait(false);
        }
        catch (Exception ex)
        {
            player.Logger.LogWarning(ex, "ClientPatchVersionGuard handshake failed.");
        }
    }
}

