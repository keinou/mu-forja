using System.Diagnostics;
using System.IO;
using System.Net.Http;
using System.Text.Json;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Media;
using System.Windows.Media.Animation;
using System.Windows.Threading;

namespace MuForjaLauncher;

public partial class MainWindow : Window
{
    private readonly string _clientDir = AppContext.BaseDirectory;
    private LauncherSettings _settings = LauncherSettings.Load();
    private PatchManifest? _manifest;
    private readonly DispatcherTimer _statusTimer = new() { Interval = TimeSpan.FromSeconds(8) };
    private bool _busy;
    private static readonly HttpClient StatusHttp = new() { Timeout = TimeSpan.FromSeconds(4) };

    public MainWindow()
    {
        InitializeComponent();
        Loaded += async (_, _) => await StartAsync();
        _statusTimer.Tick += async (_, _) => await RefreshStatusAsync();
        SizeChanged += (_, _) => UpdateProgressWidth(_lastPercent);
    }

    private double _lastPercent;

    private async Task StartAsync()
    {
        FillOptionLists();
        _statusTimer.Start();
        await RefreshStatusAsync();

        var args = Environment.GetCommandLineArgs();
        var skipSelf = args.Any(arg => string.Equals(arg, "--skip-self-update", StringComparison.OrdinalIgnoreCase));
        if (!skipSelf)
        {
            try
            {
                var info = await PatchService.InspectSelfUpdateAsync(_settings.ApiBase);
                if (info.Needed)
                {
                    PlayButton.IsEnabled = false;
                    RepairButton.IsEnabled = false;
                    SetProgress("Atualizando o MU FORJA Launcher...", 4);
                    var progress = new Progress<PatchProgress>(p => SetProgress(p.Status, p.Percent));
                    var restarting = await PatchService.DownloadSelfUpdateAsync(_settings.ApiBase, info, progress);
                    if (restarting)
                    {
                        Application.Current.Shutdown();
                        return;
                    }
                }
            }
            catch (Exception ex)
            {
                DetailText.Text = "Não foi possível atualizar o launcher: " + ex.Message;
            }
        }

        await RunUpdateAsync(repair: false);
    }

    private void FillOptionLists()
    {
        ResolutionBox.Items.Clear();
        ResolutionBox.Items.Add("1280×720");
        ResolutionBox.Items.Add("1600×900");
        ResolutionBox.Items.Add("1920×1080");
        ModeBox.Items.Clear();
        ModeBox.Items.Add("Janela");
        ModeBox.Items.Add("Tela Cheia");
        LanguageBox.Items.Clear();
        LanguageBox.Items.Add("Português");
        LanguageBox.Items.Add("English");
    }

    private async Task RefreshStatusAsync()
    {
        try
        {
            var url = _settings.ApiBase.TrimEnd('/') + "/api/status";
            using var res = await StatusHttp.GetAsync(url);
            res.EnsureSuccessStatusCode();
            await using var stream = await res.Content.ReadAsStreamAsync();
            using var doc = await JsonDocument.ParseAsync(stream);
            var root = doc.RootElement;
            var online = root.TryGetProperty("online", out var on) && on.ValueKind == JsonValueKind.True;
            var players = root.TryGetProperty("players", out var pl) && pl.TryGetInt32(out var n) ? n : 0;
            if (online)
            {
                StatusDot.Fill = new SolidColorBrush(Color.FromRgb(0x22, 0xC5, 0x5E));
                StatusText.Text = players == 1 ? "Online · 1 jogador" : $"Online · {players} jogadores";
                PulseDot();
            }
            else
            {
                StatusDot.Fill = new SolidColorBrush(Color.FromRgb(0xEF, 0x44, 0x44));
                StatusDot.BeginAnimation(OpacityProperty, null);
                StatusDot.Opacity = 1;
                StatusText.Text = "Servidor offline";
            }
        }
        catch
        {
            StatusDot.Fill = new SolidColorBrush(Color.FromRgb(0xEF, 0x44, 0x44));
            StatusText.Text = "Servidor offline";
        }
    }

    private void PulseDot()
    {
        var anim = new DoubleAnimation(1, 0.35, TimeSpan.FromSeconds(1.1))
        {
            AutoReverse = true,
            RepeatBehavior = RepeatBehavior.Forever,
        };
        StatusDot.BeginAnimation(OpacityProperty, anim);
    }

    private async Task RunUpdateAsync(bool repair)
    {
        if (_busy) return;
        _busy = true;
        PlayButton.IsEnabled = false;
        RepairButton.IsEnabled = false;
        SetProgress("Verificando arquivos...", 2);

        var progress = new Progress<PatchProgress>(p => SetProgress(p.Status, p.Percent));
        PatchResult result;
        try
        {
            result = await PatchService.UpdateAsync(_clientDir, _settings.ApiBase, repair, progress);
        }
        catch (Exception ex)
        {
            result = new PatchResult { Ok = false, Message = ex.Message };
            result.Errors.Add(ex.Message);
        }

        if (result.Manifest is not null)
        {
            _manifest = result.Manifest;

            RenderNews(_manifest);
        }

        if (result.Ok)
        {
            SetProgress("Atualizado — Pronto para jogar!", 100);
            DetailText.Text = result.Downloaded == 0
                ? "Todos os arquivos conferem com o SHA-256 publicado."
                : $"{result.Downloaded} arquivo(s) atualizado(s) e conferido(s).";
            PlayButton.IsEnabled = File.Exists(Path.Combine(_clientDir, "Main.exe"));
        }
        else
        {
            var err = result.Errors.Count > 0 ? result.Errors[0] : result.Message;
            SetProgress(err, _lastPercent);
            DetailText.Text = "Use Verificar / Reparar depois de fechar o jogo, se o arquivo estiver em uso.";
            PlayButton.IsEnabled = File.Exists(Path.Combine(_clientDir, "Main.exe"));
        }

        RepairButton.IsEnabled = true;
        _busy = false;
    }

    private void RenderNews(PatchManifest manifest)
    {
        VersionText.Text = string.IsNullOrWhiteSpace(manifest.Version)
            ? "Versão publicada"
            : $"Versão {manifest.Version}";
        NewsPanel.Children.Clear();
        if (manifest.News.Count == 0)
        {
            NewsPanel.Children.Add(new TextBlock
            {
                Text = "Nenhuma novidade publicada ainda.",
                Foreground = new SolidColorBrush(Color.FromRgb(0xA7, 0xA2, 0x9A)),
                FontSize = 14,
                TextWrapping = TextWrapping.Wrap,
            });
            return;
        }

        foreach (var item in manifest.News)
        {
            var block = new StackPanel { Margin = new Thickness(0, 0, 0, 16) };
            var head = new DockPanel();
            if (!string.IsNullOrWhiteSpace(item.Date))
            {
                head.Children.Add(new TextBlock
                {
                    Text = item.Date,
                    Foreground = new SolidColorBrush(Color.FromRgb(0xF9, 0x73, 0x16)),
                    FontSize = 12,
                    VerticalAlignment = VerticalAlignment.Center,
                });
                DockPanel.SetDock(head.Children[0], Dock.Right);
            }
            head.Children.Add(new TextBlock
            {
                Text = item.Title,
                Foreground = new SolidColorBrush(Color.FromRgb(0xF7, 0xF3, 0xEC)),
                FontSize = 16,
                FontWeight = FontWeights.SemiBold,
                TextWrapping = TextWrapping.Wrap,
            });
            block.Children.Add(head);
            block.Children.Add(new TextBlock
            {
                Text = item.Body,
                Foreground = new SolidColorBrush(Color.FromRgb(0xC9, 0xC3, 0xB8)),
                FontSize = 13,
                TextWrapping = TextWrapping.Wrap,
                Margin = new Thickness(0, 4, 0, 0),
                LineHeight = 19,
            });
            NewsPanel.Children.Add(block);
        }
    }

    private void SetProgress(string status, double percent)
    {
        _lastPercent = Math.Clamp(percent, 0, 100);
        ProgressText.Text = status;
        PercentText.Text = $"{_lastPercent:0}%";
        UpdateProgressWidth(_lastPercent);
    }

    private void UpdateProgressWidth(double percent)
    {
        if (ProgressFill.Parent is FrameworkElement parent && parent.ActualWidth > 0)
            ProgressFill.Width = parent.ActualWidth * Math.Clamp(percent, 0, 100) / 100.0;
    }

    private void TopBar_MouseLeftButtonDown(object sender, MouseButtonEventArgs e)
    {
        if (e.ButtonState == MouseButtonState.Pressed) DragMove();
    }

    private void Minimize_Click(object sender, RoutedEventArgs e) => WindowState = WindowState.Minimized;
    private void Close_Click(object sender, RoutedEventArgs e) => Close();

    private void Site_Click(object sender, RoutedEventArgs e) => OpenUrl(_settings.ApiBase.TrimEnd('/') + "/");
    private void Register_Click(object sender, RoutedEventArgs e) => OpenUrl(_settings.ApiBase.TrimEnd('/') + "/register");
    private void Market_Click(object sender, RoutedEventArgs e) => OpenUrl(_settings.ApiBase.TrimEnd('/') + "/market");

    private static void OpenUrl(string url)
    {
        try
        {
            Process.Start(new ProcessStartInfo(url) { UseShellExecute = true });
        }
        catch (Exception ex)
        {
            MessageBox.Show("Não foi possível abrir o navegador.\n" + ex.Message, "MU FORJA");
        }
    }

    private async void Repair_Click(object sender, RoutedEventArgs e) => await RunUpdateAsync(repair: true);

    private void Play_Click(object sender, RoutedEventArgs e)
    {
        var exe = Path.Combine(_clientDir, "Main.exe");
        if (!File.Exists(exe))
        {
            MessageBox.Show("Main.exe não foi encontrado na pasta do launcher.", "MU FORJA");
            return;
        }

        var ip = LauncherSettings.FixedServerIp;
        var port = LauncherSettings.FixedServerPort;
        try
        {
            Process.Start(new ProcessStartInfo
            {
                FileName = exe,
                Arguments = $"connect /u{ip} /p{port}",
                WorkingDirectory = _clientDir,
                UseShellExecute = true,
            });
            Close();
        }
        catch (Exception ex)
        {
            MessageBox.Show("Não foi possível iniciar o jogo.\n" + ex.Message, "MU FORJA");
        }
    }

    private void Options_Click(object sender, RoutedEventArgs e)
    {
        var res = $"{_settings.Width}×{_settings.Height}";
        ResolutionBox.SelectedItem = ResolutionBox.Items.Cast<string>().Contains(res) ? res : "1920×1080";
        ModeBox.SelectedItem = _settings.Mode == "Fullscreen" ? "Tela Cheia" : "Janela";
        LanguageBox.SelectedItem = _settings.Language == "Eng" ? "English" : "Português";
        OptionsOverlay.Visibility = Visibility.Visible;
    }

    private void OptionsCancel_Click(object sender, RoutedEventArgs e)
    {
        OptionsOverlay.Visibility = Visibility.Collapsed;
    }

    private async void OptionsSave_Click(object sender, RoutedEventArgs e)
    {
        var res = ResolutionBox.SelectedItem as string ?? "1920×1080";
        var parts = res.Split('×');
        if (parts.Length == 2 && int.TryParse(parts[0], out var w) && int.TryParse(parts[1], out var h))
        {
            _settings.Width = w;
            _settings.Height = h;
        }
        _settings.Mode = (ModeBox.SelectedItem as string) == "Tela Cheia" ? "Fullscreen" : "Windowed";
        _settings.Language = (LanguageBox.SelectedItem as string) == "English" ? "Eng" : "Por";


        try
        {
            _settings.Save();
            _settings.ApplyToConfigIni(_clientDir);
        }
        catch (Exception ex)
        {
            MessageBox.Show("Não foi possível salvar as opções.\n" + ex.Message, "MU FORJA");
            return;
        }

        OptionsOverlay.Visibility = Visibility.Collapsed;
        await RefreshStatusAsync();
    }
}
