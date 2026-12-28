using System.IO;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;

namespace MuForjaLauncher;

public sealed class LauncherSettings
{
    public const string FixedServerIp = "10.147.18.162";
    public const int FixedServerPort = 44406;
    public const string FixedApiBaseUrl = "http://10.147.18.162:3001";

    [JsonIgnore] public string ApiBase => FixedApiBaseUrl;
    [JsonIgnore] public string ServerIp => FixedServerIp;
    [JsonIgnore] public int ServerPort => FixedServerPort;
    [JsonPropertyName("width")] public int Width { get; set; } = 1920;
    [JsonPropertyName("height")] public int Height { get; set; } = 1080;
    [JsonPropertyName("mode")] public string Mode { get; set; } = "Windowed";
    [JsonPropertyName("language")] public string Language { get; set; } = "Por";

    public static string SettingsPath => Path.Combine(AppContext.BaseDirectory, "launcher.json");

    public static LauncherSettings Load()
    {
        try
        {
            if (File.Exists(SettingsPath))
            {
                var json = File.ReadAllText(SettingsPath);
                var loaded = JsonSerializer.Deserialize<LauncherSettings>(json);
                if (loaded is not null) return loaded;
            }
        }
        catch
        {
            // mantém o padrão se o arquivo estiver inválido
        }
        return new LauncherSettings();
    }

    public void Save()
    {
        var json = JsonSerializer.Serialize(this, new JsonSerializerOptions { WriteIndented = true });
        File.WriteAllText(SettingsPath, json, new UTF8Encoding(false));
    }

    public void ApplyToConfigIni(string clientDir)
    {
        var path = Path.Combine(clientDir, "config.ini");
        var lines = File.Exists(path)
            ? File.ReadAllLines(path, Encoding.UTF8).ToList()
            : new List<string>();

        SetIni(lines, "Window", "Width", Width.ToString());
        SetIni(lines, "Window", "Height", Height.ToString());
        SetIni(lines, "Window", "Mode", Mode == "Fullscreen" ? "Fullscreen" : "Windowed");
        SetIni(lines, "LOGIN", "Language", Language == "Eng" ? "Eng" : "Por");
        SetIni(lines, "UI", "Locale", Language == "Eng" ? "en" : "pt");
        SetIni(lines, "CONNECTION SETTINGS", "ServerIP", ServerIp);
        SetIni(lines, "CONNECTION SETTINGS", "ServerPort", ServerPort.ToString());

        File.WriteAllLines(path, lines, new UTF8Encoding(false));
    }

    private static void SetIni(List<string> lines, string section, string key, string value)
    {
        var sectionIndex = -1;
        for (var i = 0; i < lines.Count; i++)
        {
            var trimmed = lines[i].Trim();
            if (trimmed.StartsWith('[') && trimmed.EndsWith(']'))
            {
                var name = trimmed[1..^1].Trim();
                if (name.Equals(section, StringComparison.OrdinalIgnoreCase))
                {
                    sectionIndex = i;
                    break;
                }
            }
        }

        if (sectionIndex < 0)
        {
            if (lines.Count > 0 && lines[^1].Trim().Length > 0) lines.Add("");
            lines.Add("[" + section + "]");
            lines.Add(key + "=" + value);
            return;
        }

        var end = lines.Count;
        for (var i = sectionIndex + 1; i < lines.Count; i++)
        {
            var trimmed = lines[i].Trim();
            if (trimmed.StartsWith('[') && trimmed.EndsWith(']'))
            {
                end = i;
                break;
            }
        }

        for (var i = sectionIndex + 1; i < end; i++)
        {
            var trimmed = lines[i].Trim();
            if (trimmed.StartsWith(';') || trimmed.StartsWith('#')) continue;
            var eq = trimmed.IndexOf('=');
            if (eq <= 0) continue;
            var existingKey = trimmed[..eq].Trim();
            if (existingKey.Equals(key, StringComparison.OrdinalIgnoreCase))
            {
                lines[i] = key + "=" + value;
                return;
            }
        }

        lines.Insert(end, key + "=" + value);
    }
}
