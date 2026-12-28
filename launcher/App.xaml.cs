using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Windows;

namespace MuForjaLauncher;

public partial class App : Application
{
    [DllImport("kernel32.dll")]
    private static extern bool AttachConsole(int dwProcessId);

    protected override void OnStartup(StartupEventArgs e)
    {
        if (e.Args.Length >= 1 && string.Equals(e.Args[0], "--check-update-only", StringComparison.OrdinalIgnoreCase))
        {
            AttachConsole(-1);
            var target = e.Args.Length >= 2 ? e.Args[1] : AppContext.BaseDirectory;
            var code = RunCheckAsync(target).GetAwaiter().GetResult();
            Shutdown(code);
            return;
        }

        if (e.Args.Length >= 1 && string.Equals(e.Args[0], "--check-self-update", StringComparison.OrdinalIgnoreCase))
        {
            AttachConsole(-1);
            var code = RunSelfCheckAsync().GetAwaiter().GetResult();
            Shutdown(code);
            return;
        }

        base.OnStartup(e);
        var window = new MainWindow();
        MainWindow = window;
        window.Show();
    }

    private static async Task<int> RunCheckAsync(string targetDir)
    {
        var log = new StringBuilder();
        void Line(string text)
        {
            log.AppendLine(text);
            try { Console.WriteLine(text); } catch { /* sem console */ }
        }

        try
        {
            Directory.CreateDirectory(targetDir);
            var settings = LauncherSettings.Load();
            var api = settings.ApiBase;
            Line($"TARGET {Path.GetFullPath(targetDir)}");
            Line($"API {api}");
            var result = await PatchService.UpdateAsync(targetDir, api, repair: false).ConfigureAwait(false);
            if (result.Manifest?.BasePack is not null)
            {
                Line($"BASEPACK {result.Manifest.BasePack.Path} {result.Manifest.BasePack.Size} {result.Manifest.BasePack.Sha256}");
                var marker = Path.Combine(targetDir, PatchService.BaseMarkerName);
                if (File.Exists(marker)) Line("MARKER " + File.ReadAllText(marker).Trim());
                Line("HAS_DATA " + Directory.Exists(Path.Combine(targetDir, "Data")));
                Line("HAS_FONTS " + Directory.Exists(Path.Combine(targetDir, "fonts")));
                Line("HAS_SHADERS " + Directory.Exists(Path.Combine(targetDir, "shaders")));
                Line("HAS_DLL " + File.Exists(Path.Combine(targetDir, "MUnique.Client.Library.dll")));
            }
            Line($"CHECKED {result.Checked}");
            Line($"DOWNLOADED {result.Downloaded}");
            Line($"SKIPPED {result.Skipped}");
            foreach (var p in result.DownloadedPaths) Line($"FILE {p}");
            foreach (var err in result.Errors) Line($"ERROR {err}");

            var mismatches = 0;
            if (result.Manifest is not null)
            {
                foreach (var file in result.Manifest.Files)
                {
                    if (!PatchService.TryResolve(targetDir, file.Path, out var local, out _))
                    {
                        mismatches++;
                        Line($"MISSING {file.Path}");
                        continue;
                    }
                    if (!File.Exists(local))
                    {
                        mismatches++;
                        Line($"MISSING {file.Path}");
                        continue;
                    }
                    var hash = await PatchService.Sha256FileAsync(local).ConfigureAwait(false);
                    var ok = string.Equals(hash, file.Sha256, StringComparison.OrdinalIgnoreCase);
                    // config.ini pode ter sido preservado de propósito; no teste a pasta começa vazia ou o arquivo vem do patch.
                    Line($"{(ok ? "MATCH" : "DIFF")} {file.Path} {hash}");
                    if (!ok) mismatches++;
                }
            }

            Line(result.Ok && mismatches == 0 ? "RESULT OK" : "RESULT FAIL");
            WriteLog(targetDir, log.ToString());
            return result.Ok && mismatches == 0 ? 0 : 2;
        }
        catch (Exception ex)
        {
            Line("ERROR " + ex.Message);
            Line("RESULT FAIL");
            WriteLog(targetDir, log.ToString());
            return 1;
        }
    }

    private static async Task<int> RunSelfCheckAsync()
    {
        var log = new StringBuilder();
        void Line(string text)
        {
            log.AppendLine(text);
            try { Console.WriteLine(text); } catch { /* sem console */ }
        }

        try
        {
            var settings = LauncherSettings.Load();
            var info = await PatchService.InspectSelfUpdateAsync(settings.ApiBase).ConfigureAwait(false);
            Line("EXE " + info.ExePath);
            Line("CURRENT " + info.CurrentHash);
            Line("PUBLISHED " + info.PublishedHash);
            Line(info.Needed ? "SELFUPDATE MISMATCH" : "SELFUPDATE MATCH");
            var dir = Path.GetDirectoryName(info.ExePath) ?? AppContext.BaseDirectory;
            WriteLog(dir, log.ToString());
            return 0;
        }
        catch (Exception ex)
        {
            Line("ERROR " + ex.Message);
            Line("SELFUPDATE FAIL");
            return 1;
        }
    }

    private static void WriteLog(string targetDir, string text)
    {
        try
        {
            Directory.CreateDirectory(targetDir);
            File.WriteAllText(Path.Combine(targetDir, "launcher-check-result.txt"), text, new UTF8Encoding(false));
        }
        catch
        {
            // o teste também lê a saída padrão quando disponível
        }
    }
}
