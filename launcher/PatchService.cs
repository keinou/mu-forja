using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Net.Http;
using System.Security.Cryptography;
using System.Text.Json;
using System.Text.Json.Serialization;

namespace MuForjaLauncher;

public sealed class NewsItem
{
    [JsonPropertyName("title")] public string Title { get; set; } = "";
    [JsonPropertyName("date")] public string Date { get; set; } = "";
    [JsonPropertyName("body")] public string Body { get; set; } = "";
}

public sealed class PatchFile
{
    [JsonPropertyName("path")] public string Path { get; set; } = "";
    [JsonPropertyName("size")] public long Size { get; set; }
    [JsonPropertyName("sha256")] public string Sha256 { get; set; } = "";
}

public sealed class PatchManifest
{
    [JsonPropertyName("version")] public string Version { get; set; } = "";
    [JsonPropertyName("publishedAt")] public string PublishedAt { get; set; } = "";
    [JsonPropertyName("serverIp")] public string ServerIp { get; set; } = "10.147.18.162";
    [JsonPropertyName("serverPort")] public int ServerPort { get; set; } = 44406;
    [JsonPropertyName("news")] public List<NewsItem> News { get; set; } = new();
    [JsonPropertyName("files")] public List<PatchFile> Files { get; set; } = new();
    [JsonPropertyName("launcher")] public PatchFile? Launcher { get; set; }
    [JsonPropertyName("basePack")] public PatchFile? BasePack { get; set; }
}

public sealed class PatchProgress
{
    public string Status { get; init; } = "";
    public double Percent { get; init; }
}

public sealed class PatchResult
{
    public bool Ok { get; set; }
    public int Checked { get; set; }
    public int Downloaded { get; set; }
    public int Skipped { get; set; }
    public List<string> DownloadedPaths { get; } = new();
    public List<string> Errors { get; } = new();
    public PatchManifest? Manifest { get; set; }
    public string Message { get; set; } = "";
}

public static class PatchService
{
    private static readonly HttpClient Http = new() { Timeout = TimeSpan.FromHours(2) };
    private static readonly JsonSerializerOptions JsonOpts = new() { PropertyNameCaseInsensitive = true };

    public const string ManifestPublicKeyPem = @"
-----BEGIN PUBLIC KEY-----
MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEUCxrQEqUfdZ52F4I5BgMVrKWjYWv
hzT+r+fD7o+B9coBc5xRFk9YggdodS9ybCLhW1RD7x0zU/pnfchdCyzIUQ==
-----END PUBLIC KEY-----
";

    public static bool VerifyManifestSignature(byte[] manifestBytes, string signatureBase64)
    {
        if (manifestBytes is null || manifestBytes.Length == 0 || string.IsNullOrWhiteSpace(signatureBase64))
            return false;
        try
        {
            var sigBytes = Convert.FromBase64String(signatureBase64.Trim());
            using var ecdsa = ECDsa.Create();
            ecdsa.ImportFromPem(ManifestPublicKeyPem);
            return ecdsa.VerifyData(manifestBytes, sigBytes, HashAlgorithmName.SHA256);
        }
        catch
        {
            return false;
        }
    }

    public static async Task<PatchManifest> FetchManifestAsync(string apiBase, CancellationToken ct = default)
    {
        var baseUrl = apiBase.TrimEnd('/');
        var url = baseUrl + "/api/launcher/manifest";
        var sigUrl = baseUrl + "/api/launcher/manifest-sig";

        using var res = await Http.GetAsync(url, ct).ConfigureAwait(false);
        res.EnsureSuccessStatusCode();
        var rawBytes = await res.Content.ReadAsByteArrayAsync(ct).ConfigureAwait(false);

        using var sigRes = await Http.GetAsync(sigUrl, ct).ConfigureAwait(false);
        sigRes.EnsureSuccessStatusCode();
        var sigText = (await sigRes.Content.ReadAsStringAsync(ct).ConfigureAwait(false)).Trim();

        if (!VerifyManifestSignature(rawBytes, sigText))
            throw new CryptographicException("Assinatura digital do manifesto de atualização inválida.");

        var manifest = JsonSerializer.Deserialize<PatchManifest>(rawBytes, JsonOpts);
        if (manifest is null || manifest.Files.Count == 0)
            throw new InvalidOperationException("O manifesto de atualização veio vazio.");
        return manifest;
    }

    public static async Task<PatchResult> UpdateAsync(
        string targetDir,
        string apiBase,
        bool repair,
        IProgress<PatchProgress>? progress = null,
        CancellationToken ct = default)
    {
        var result = new PatchResult();
        Directory.CreateDirectory(targetDir);
        progress?.Report(new PatchProgress { Status = "Verificando arquivos...", Percent = 2 });

        PatchManifest manifest;
        try
        {
            manifest = await FetchManifestAsync(apiBase, ct).ConfigureAwait(false);
        }
        catch (Exception ex)
        {
            result.Ok = false;
            result.Message = "Não foi possível ler o manifesto de atualização.";
            result.Errors.Add(ex.Message);
            return result;
        }

        result.Manifest = manifest;
        try
        {
            await EnsureBasePackAsync(targetDir, apiBase, manifest, repair, result, progress, ct).ConfigureAwait(false);
        }
        catch (Exception ex)
        {
            result.Errors.Add("Pacote base: " + ex.Message);
        }

        var total = manifest.Files.Count;
        var index = 0;

        foreach (var file in manifest.Files)
        {
            index++;
            ct.ThrowIfCancellationRequested();
            result.Checked++;

            if (!TryResolve(targetDir, file.Path, out var localPath, out var reason))
            {
                result.Errors.Add($"{file.Path}: {reason}");
                continue;
            }

            var relative = file.Path.Replace('\\', '/');
            var exists = File.Exists(localPath);
            var matches = false;
            if (exists)
            {
                progress?.Report(new PatchProgress
                {
                    Status = $"Verificando {relative}...",
                    Percent = 5 + (index - 1) * 90.0 / Math.Max(1, total),
                });
                var localHash = await Sha256FileAsync(localPath, ct).ConfigureAwait(false);
                matches = string.Equals(localHash, file.Sha256, StringComparison.OrdinalIgnoreCase);
            }

            // config.ini guarda as opções do jogador. No update normal, só baixa se estiver faltando.
            // Reparar força a restauração quando o hash não bate.
            var preserveConfig = !repair
                && exists
                && string.Equals(relative, "config.ini", StringComparison.OrdinalIgnoreCase);

            if (matches || preserveConfig)
            {
                result.Skipped++;
                continue;
            }

            try
            {
                await DownloadOneAsync(apiBase, file, localPath, relative, index, total, progress, ct).ConfigureAwait(false);
                result.Downloaded++;
                result.DownloadedPaths.Add(relative);
            }
            catch (Exception ex)
            {
                result.Errors.Add(FriendlyError(relative, ex));
            }
        }

        result.Ok = result.Errors.Count == 0;
        if (result.Ok)
        {
            result.Message = result.Downloaded == 0
                ? "Atualizado — Pronto para jogar!"
                : $"Atualizado — {result.Downloaded} arquivo(s) baixado(s). Pronto para jogar!";
        }
        else
        {
            result.Message = "A atualização terminou com erros.";
        }

        progress?.Report(new PatchProgress
        {
            Status = result.Ok ? "Atualizado — Pronto para jogar!" : result.Message,
            Percent = 100,
        });
        return result;
    }

    private static async Task DownloadOneAsync(
        string apiBase,
        PatchFile file,
        string localPath,
        string relative,
        int index,
        int total,
        IProgress<PatchProgress>? progress,
        CancellationToken ct)
    {
        var dir = Path.GetDirectoryName(localPath);
        if (!string.IsNullOrEmpty(dir)) Directory.CreateDirectory(dir);

        var tmp = localPath + ".tmp";
        if (File.Exists(tmp)) File.Delete(tmp);

        var url = apiBase.TrimEnd('/') + "/api/launcher/file?path=" + Uri.EscapeDataString(relative);
        using var res = await Http.GetAsync(url, HttpCompletionOption.ResponseHeadersRead, ct).ConfigureAwait(false);
        res.EnsureSuccessStatusCode();

        var expectedSize = file.Size > 0 ? file.Size : res.Content.Headers.ContentLength ?? 0;
        await using (var input = await res.Content.ReadAsStreamAsync(ct).ConfigureAwait(false))
        await using (var output = new FileStream(tmp, FileMode.Create, FileAccess.Write, FileShare.None, 81920, true))
        {
            var buffer = new byte[81920];
            long received = 0;
            var started = DateTime.UtcNow;
            int read;
            while ((read = await input.ReadAsync(buffer.AsMemory(0, buffer.Length), ct).ConfigureAwait(false)) > 0)
            {
                await output.WriteAsync(buffer.AsMemory(0, read), ct).ConfigureAwait(false);
                received += read;
                var seconds = Math.Max(0.2, (DateTime.UtcNow - started).TotalSeconds);
                var speed = received / seconds;
                var filePart = expectedSize > 0 ? received / (double)expectedSize : 0;
                var overall = 5 + ((index - 1) + Math.Clamp(filePart, 0, 1)) * 90.0 / Math.Max(1, total);
                progress?.Report(new PatchProgress
                {
                    Status = $"Baixando {relative} ({FormatBytes(received)} / {FormatBytes(expectedSize)} · {FormatBytes((long)speed)}/s)...",
                    Percent = overall,
                });
            }
        }

        var downloadedHash = await Sha256FileAsync(tmp, ct).ConfigureAwait(false);
        if (!string.Equals(downloadedHash, file.Sha256, StringComparison.OrdinalIgnoreCase))
        {
            File.Delete(tmp);
            throw new InvalidOperationException($"SHA-256 não confere depois do download de {relative}.");
        }

        try
        {
            if (File.Exists(localPath))
            {
                File.Replace(tmp, localPath, null);
            }
            else
            {
                File.Move(tmp, localPath);
            }
        }
        catch (IOException ex)
        {
            try { if (File.Exists(tmp)) File.Delete(tmp); } catch { /* ignore */ }
            throw new IOException(FriendlyError(relative, ex), ex);
        }
        catch (UnauthorizedAccessException ex)
        {
            try { if (File.Exists(tmp)) File.Delete(tmp); } catch { /* ignore */ }
            throw new IOException(FriendlyError(relative, ex), ex);
        }
    }

    public static bool TryResolve(string targetDir, string relative, out string fullPath, out string reason)
    {
        fullPath = "";
        reason = "";
        if (string.IsNullOrWhiteSpace(relative))
        {
            reason = "caminho vazio";
            return false;
        }
        var rel = relative.Replace('\\', '/');
        if (rel.Contains("..", StringComparison.Ordinal) || rel.Contains(':') || rel.StartsWith('/') || Path.IsPathRooted(relative))
        {
            reason = "caminho inválido";
            return false;
        }
        var root = Path.GetFullPath(targetDir);
        var combined = Path.GetFullPath(Path.Combine(root, rel.Replace('/', Path.DirectorySeparatorChar)));
        var prefix = root.EndsWith(Path.DirectorySeparatorChar) ? root : root + Path.DirectorySeparatorChar;
        if (!combined.StartsWith(prefix, StringComparison.OrdinalIgnoreCase))
        {
            reason = "caminho fora da pasta do client";
            return false;
        }
        fullPath = combined;
        return true;
    }

    public static async Task<string> Sha256FileAsync(string path, CancellationToken ct = default)
    {
        await using var stream = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.Read, 81920, true);
        var hash = await SHA256.HashDataAsync(stream, ct).ConfigureAwait(false);
        return Convert.ToHexString(hash).ToLowerInvariant();
    }

    public static string FormatBytes(long bytes)
    {
        if (bytes < 1024) return $"{bytes} B";
        double kb = bytes / 1024.0;
        if (kb < 1024) return $"{kb:0.0} KB";
        double mb = kb / 1024.0;
        if (mb < 1024) return $"{mb:0.0} MB";
        return $"{mb / 1024.0:0.00} GB";
    }

    private static string FriendlyError(string relative, Exception ex)
    {
        var name = Path.GetFileName(relative);
        if (ex is IOException or UnauthorizedAccessException)
        {
            if (name.Equals("Main.exe", StringComparison.OrdinalIgnoreCase))
                return "Não foi possível atualizar Main.exe porque o jogo está aberto. Feche o Main.exe e tente de novo.";
            return $"Não foi possível substituir {relative}. Feche o jogo e tente de novo.";
        }
        return $"{relative}: {ex.Message}";
    }

    public const string BaseMarkerName = ".muforja-basepack";

    private static async Task EnsureBasePackAsync(
        string targetDir,
        string apiBase,
        PatchManifest manifest,
        bool repair,
        PatchResult result,
        IProgress<PatchProgress>? progress,
        CancellationToken ct)
    {
        var pack = manifest.BasePack;
        if (pack is null || string.IsNullOrWhiteSpace(pack.Sha256) || string.IsNullOrWhiteSpace(pack.Path))
            return;

        var dataDir = Path.Combine(targetDir, "Data");
        var dll = Path.Combine(targetDir, "MUnique.Client.Library.dll");
        var markerPath = Path.Combine(targetDir, BaseMarkerName);
        var marker = File.Exists(markerPath) ? (await File.ReadAllTextAsync(markerPath, ct).ConfigureAwait(false)).Trim() : "";
        var missingBase = !Directory.Exists(dataDir) || !File.Exists(dll);
        var markerMismatch = marker.Length > 0 && !string.Equals(marker, pack.Sha256, StringComparison.OrdinalIgnoreCase);

        if (!missingBase && !markerMismatch)
        {
            if (marker.Length == 0)
                await File.WriteAllTextAsync(markerPath, pack.Sha256.ToLowerInvariant(), ct).ConfigureAwait(false);
            result.Skipped++;
            return;
        }

        progress?.Report(new PatchProgress { Status = "Baixando o client completo...", Percent = 3 });
        var tmp = Path.Combine(targetDir, ".muforja-basepack.zip.tmp");
        if (File.Exists(tmp)) File.Delete(tmp);

        var url = apiBase.TrimEnd('/') + "/api/launcher/file?path=" + Uri.EscapeDataString(pack.Path.Replace('\\', '/'));
        using var res = await Http.GetAsync(url, HttpCompletionOption.ResponseHeadersRead, ct).ConfigureAwait(false);
        res.EnsureSuccessStatusCode();
        var expectedSize = pack.Size > 0 ? pack.Size : res.Content.Headers.ContentLength ?? 0;

        await using (var input = await res.Content.ReadAsStreamAsync(ct).ConfigureAwait(false))
        await using (var output = new FileStream(tmp, FileMode.Create, FileAccess.Write, FileShare.None, 1024 * 128, true))
        {
            var buffer = new byte[1024 * 128];
            long received = 0;
            var started = DateTime.UtcNow;
            int read;
            while ((read = await input.ReadAsync(buffer.AsMemory(0, buffer.Length), ct).ConfigureAwait(false)) > 0)
            {
                await output.WriteAsync(buffer.AsMemory(0, read), ct).ConfigureAwait(false);
                received += read;
                var seconds = Math.Max(0.2, (DateTime.UtcNow - started).TotalSeconds);
                var speed = received / seconds;
                var part = expectedSize > 0 ? received / (double)expectedSize : 0;
                progress?.Report(new PatchProgress
                {
                    Status = $"Baixando {pack.Path} ({FormatBytes(received)} / {FormatBytes(expectedSize)} · {FormatBytes((long)speed)}/s)...",
                    Percent = 3 + Math.Clamp(part, 0, 1) * 55,
                });
            }
        }

        var hash = await Sha256FileAsync(tmp, ct).ConfigureAwait(false);
        if (!string.Equals(hash, pack.Sha256, StringComparison.OrdinalIgnoreCase))
        {
            File.Delete(tmp);
            throw new InvalidOperationException("SHA-256 do pacote base não confere.");
        }

        progress?.Report(new PatchProgress { Status = "Extraindo o client completo...", Percent = 60 });
        ExtractZipSafe(tmp, targetDir);
        File.Delete(tmp);
        await File.WriteAllTextAsync(markerPath, pack.Sha256.ToLowerInvariant(), ct).ConfigureAwait(false);
        result.Downloaded++;
        result.DownloadedPaths.Add(pack.Path.Replace('\\', '/'));
    }

    private static void ExtractZipSafe(string zipPath, string targetDir)
    {
        var root = Path.GetFullPath(targetDir);
        var prefix = root.EndsWith(Path.DirectorySeparatorChar) ? root : root + Path.DirectorySeparatorChar;
        using var archive = ZipFile.OpenRead(zipPath);
        foreach (var entry in archive.Entries)
        {
            var name = entry.FullName.Replace('\\', '/');
            if (string.IsNullOrWhiteSpace(name) || name.Contains("..", StringComparison.Ordinal) || name.Contains(':') || name.StartsWith('/'))
                throw new InvalidOperationException("O pacote base contém um caminho inválido: " + entry.FullName);
            var dest = Path.GetFullPath(Path.Combine(root, name.Replace('/', Path.DirectorySeparatorChar)));
            if (!dest.StartsWith(prefix, StringComparison.OrdinalIgnoreCase) && !string.Equals(dest, root, StringComparison.OrdinalIgnoreCase))
                throw new InvalidOperationException("O pacote base tentou sair da pasta do client.");
            if (string.IsNullOrEmpty(entry.Name))
            {
                Directory.CreateDirectory(dest);
                continue;
            }
            var dir = Path.GetDirectoryName(dest);
            if (!string.IsNullOrEmpty(dir)) Directory.CreateDirectory(dir);
            entry.ExtractToFile(dest, overwrite: true);
        }
    }

    public sealed class SelfUpdateInfo
    {
        public bool Needed { get; set; }
        public string CurrentHash { get; set; } = "";
        public string PublishedHash { get; set; } = "";
        public string ExePath { get; set; } = "";
        public PatchFile? Launcher { get; set; }
    }

    public static async Task<SelfUpdateInfo> InspectSelfUpdateAsync(string apiBase, CancellationToken ct = default)
    {
        var exe = Environment.ProcessPath ?? Path.Combine(AppContext.BaseDirectory, "MU-FORJA-Launcher.exe");
        var info = new SelfUpdateInfo { ExePath = exe };
        var manifest = await FetchManifestAsync(apiBase, ct).ConfigureAwait(false);
        info.Launcher = manifest.Launcher;
        info.PublishedHash = manifest.Launcher?.Sha256 ?? "";
        if (File.Exists(exe))
            info.CurrentHash = await Sha256FileAsync(exe, ct).ConfigureAwait(false);
        info.Needed = !string.IsNullOrWhiteSpace(info.PublishedHash)
            && !string.Equals(info.CurrentHash, info.PublishedHash, StringComparison.OrdinalIgnoreCase);
        return info;
    }

    public static async Task<bool> DownloadSelfUpdateAsync(string apiBase, SelfUpdateInfo info, IProgress<PatchProgress>? progress, CancellationToken ct = default)
    {
        if (!info.Needed || info.Launcher is null) return false;
        var exe = info.ExePath;
        var next = exe + ".new";
        if (File.Exists(next)) File.Delete(next);

        var relative = string.IsNullOrWhiteSpace(info.Launcher.Path) ? "MU-FORJA-Launcher.exe" : info.Launcher.Path.Replace('\\', '/');
        var url = apiBase.TrimEnd('/') + "/api/launcher/file?path=" + Uri.EscapeDataString(relative);
        progress?.Report(new PatchProgress { Status = "Atualizando o MU FORJA Launcher...", Percent = 5 });
        using var res = await Http.GetAsync(url, HttpCompletionOption.ResponseHeadersRead, ct).ConfigureAwait(false);
        res.EnsureSuccessStatusCode();
        var expectedSize = info.Launcher.Size > 0 ? info.Launcher.Size : res.Content.Headers.ContentLength ?? 0;
        await using (var input = await res.Content.ReadAsStreamAsync(ct).ConfigureAwait(false))
        await using (var output = new FileStream(next, FileMode.Create, FileAccess.Write, FileShare.None, 81920, true))
        {
            var buffer = new byte[81920];
            long received = 0;
            var started = DateTime.UtcNow;
            int read;
            while ((read = await input.ReadAsync(buffer.AsMemory(0, buffer.Length), ct).ConfigureAwait(false)) > 0)
            {
                await output.WriteAsync(buffer.AsMemory(0, read), ct).ConfigureAwait(false);
                received += read;
                var seconds = Math.Max(0.2, (DateTime.UtcNow - started).TotalSeconds);
                var speed = received / seconds;
                var part = expectedSize > 0 ? received / (double)expectedSize : 0;
                progress?.Report(new PatchProgress
                {
                    Status = $"Atualizando o MU FORJA Launcher... ({FormatBytes(received)} / {FormatBytes(expectedSize)} · {FormatBytes((long)speed)}/s)",
                    Percent = 5 + Math.Clamp(part, 0, 1) * 90,
                });
            }
        }

        var hash = await Sha256FileAsync(next, ct).ConfigureAwait(false);
        if (!string.Equals(hash, info.PublishedHash, StringComparison.OrdinalIgnoreCase))
        {
            File.Delete(next);
            throw new InvalidOperationException("SHA-256 do launcher baixado não confere.");
        }

        var script = Path.Combine(Path.GetTempPath(), "muforja-launcher-update-" + Environment.ProcessId + ".cmd");
        var pid = Environment.ProcessId;
        var dir = Path.GetDirectoryName(exe) ?? AppContext.BaseDirectory;
        var lines = new[]
        {
            "@echo off",
            "setlocal",
            ":wait",
            "tasklist /FI \"PID eq " + pid + "\" /NH | find \"" + pid + "\" >nul",
            "if not errorlevel 1 (",
            "  timeout /t 1 /nobreak >nul",
            "  goto wait",
            ")",
            "move /y \"" + next + "\" \"" + exe + "\" >nul",
            "start \"\" /D \"" + dir + "\" \"" + exe + "\"",
            "del \"%~f0\"",
        };
        await File.WriteAllLinesAsync(script, lines, ct).ConfigureAwait(false);
        Process.Start(new ProcessStartInfo
        {
            FileName = "cmd.exe",
            Arguments = "/c \"" + script + "\"",
            UseShellExecute = false,
            CreateNoWindow = true,
            WorkingDirectory = Path.GetTempPath(),
        });
        return true;
    }
}
