using System;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;

/// <summary>
/// Docker "LetterLabs Send" untuk CorelDRAW X7+ (WPF UserControl, .NET Framework 4.8).
/// Alur: pilih objek/teks di CorelDRAW -> pilih style -> Send.
/// Seleksi diekspor ke DXF (filter cdrDXF = 1296, range cdrSelection = 2)
/// lalu LetterLabs Studio dibuka dengan parameter handoff.
/// Teks CorelDRAW otomatis menjadi SPLINE saat export, jadi tidak perlu Convert to Curves.
/// </summary>
public class LetterLabsSend : UserControl
{
    private const int CdrDxfFilter = 1296;      // Corel.Interop.VGCore.cdrFilter.cdrDXF
    private const int CdrSelectionRange = 2;    // Corel.Interop.VGCore.cdrExportRange.cdrSelection

    private static readonly string[] StyleIds =
    {
        "front-lit", "full-3d", "thin-hollow", "thin-plaswood",
        "double-layer", "fullcolor", "ledge-both", "infinity",
        "mini", "mini-solid", "back-cover", "neon3d",
        "classic", "five-d", "face-brow", "desk-sign"
    };

    private static readonly string[] StyleLabels =
    {
        "Front-Lit · Hollow Back + Ledge",
        "Full 3D Print · Face+Back Fit",
        "Thin Acrylic Edge · Open Back",
        "Thin Acrylic Edge · Plaswood Back",
        "Double Layer (Halo)",
        "Double Layer Fullcolor",
        "Front + Back Ledge",
        "Infinity Mirror",
        "3D Mini",
        "3D Mini · Full Solid",
        "Back Cover Add-on",
        "Neon3D",
        "3D Classic",
        "5D Letter",
        "Face Brow / Trim",
        "Desk Sign"
    };

    private readonly ComboBox _styleBox;
    private readonly TextBox _urlBox;
    private readonly TextBlock _status;
    private readonly Button _sendButton;
    private readonly object _application;

    /// <summary>
    /// CorelDRAW mengirim objek Application lewat constructor ini saat docker dimuat.
    /// </summary>
    public LetterLabsSend(object application)
    {
        _application = application;
        var root = new StackPanel { Margin = new Thickness(16) };

        var title = new TextBlock
        {
            Text = "LetterLabs Send",
            FontSize = 19,
            FontWeight = FontWeights.Bold,
            Foreground = new SolidColorBrush(Color.FromRgb(180, 40, 90))
        };
        root.Children.Add(title);

        root.Children.Add(new TextBlock
        {
            Text = "Kirim huruf terpilih dari CorelDRAW ke LetterLabs Studio.",
            FontSize = 12,
            Foreground = new SolidColorBrush(Color.FromRgb(100, 100, 110)),
            TextWrapping = TextWrapping.Wrap,
            Margin = new Thickness(0, 4, 0, 14)
        });

        root.Children.Add(new TextBlock
        {
            Text = "1. Pilih huruf / teks / bentuk di artboard",
            FontSize = 12,
            Margin = new Thickness(0, 0, 0, 4)
        });
        root.Children.Add(new TextBlock
        {
            Text = "2. Pilih style, lalu klik Kirim seleksi",
            FontSize = 12,
            Margin = new Thickness(0, 0, 0, 12)
        });

        root.Children.Add(new TextBlock
        {
            Text = "Style",
            FontSize = 11,
            FontWeight = FontWeights.SemiBold,
            Foreground = new SolidColorBrush(Color.FromRgb(120, 80, 100)),
            Margin = new Thickness(0, 0, 0, 4)
        });

        _styleBox = new ComboBox { Height = 30, Margin = new Thickness(0, 0, 0, 10) };
        for (var i = 0; i < StyleIds.Length; i++)
        {
            _styleBox.Items.Add(new ComboBoxItem { Content = StyleLabels[i], Tag = StyleIds[i] });
        }
        _styleBox.SelectedIndex = 0;
        root.Children.Add(_styleBox);

        root.Children.Add(new TextBlock
        {
            Text = "Studio URL",
            FontSize = 11,
            FontWeight = FontWeights.SemiBold,
            Foreground = new SolidColorBrush(Color.FromRgb(120, 80, 100)),
            Margin = new Thickness(0, 0, 0, 4)
        });

        _urlBox = new TextBox
        {
            Text = "http://localhost:5173/",
            Height = 28,
            Margin = new Thickness(0, 0, 0, 12),
            VerticalContentAlignment = VerticalAlignment.Center
        };
        root.Children.Add(_urlBox);

        _sendButton = new Button
        {
            Content = "Kirim seleksi ke Studio",
            Height = 38,
            Background = new SolidColorBrush(Color.FromRgb(214, 51, 108)),
            Foreground = Brushes.White,
            FontWeight = FontWeights.Bold,
            FontSize = 13,
            BorderThickness = new Thickness(0),
            Cursor = System.Windows.Input.Cursors.Hand
        };
        _sendButton.Click += (s, e) => SendSelection();
        root.Children.Add(_sendButton);

        var openButton = new Button
        {
            Content = "Buka Studio saja",
            Height = 30,
            Margin = new Thickness(0, 8, 0, 0),
            Background = Brushes.Transparent,
            BorderBrush = new SolidColorBrush(Color.FromRgb(214, 51, 108)),
            BorderThickness = new Thickness(1),
            Foreground = new SolidColorBrush(Color.FromRgb(180, 40, 90)),
            Cursor = System.Windows.Input.Cursors.Hand
        };
        openButton.Click += (s, e) => OpenStudio();
        root.Children.Add(openButton);

        _status = new TextBlock
        {
            FontSize = 12,
            TextWrapping = TextWrapping.Wrap,
            Margin = new Thickness(0, 12, 0, 0),
            Foreground = new SolidColorBrush(Color.FromRgb(90, 90, 100))
        };
        root.Children.Add(_status);

        root.Children.Add(new TextBlock
        {
            Text = "Handoff: DXF disimpan di %TEMP%\\LetterLabsSend\\job.dxf lalu studio memuatnya otomatis.",
            FontSize = 10.5,
            Foreground = new SolidColorBrush(Color.FromRgb(150, 150, 160)),
            TextWrapping = TextWrapping.Wrap,
            Margin = new Thickness(0, 14, 0, 0)
        });

        Content = root;
        Background = new SolidColorBrush(Color.FromRgb(255, 247, 250));
        LoadSettings();
    }

    /// <summary>
    /// Ekspor seleksi aktif CorelDRAW ke DXF lalu buka LetterLabs Studio.
    /// Mengembalikan pesan status (dipakai juga oleh harness verifikasi).
    /// </summary>
    public string SendSelection()
    {
        try
        {
            dynamic app = _application;
            if (app == null)
            {
                try
                {
                    app = Marshal.GetActiveObject("CorelDRAW.Application");
                }
                catch (Exception)
                {
                    return SetStatus("CorelDRAW tidak aktif. Buka CorelDRAW dan coba lagi.", true);
                }
            }

            dynamic doc = app.ActiveDocument;
            if (doc == null)
            {
                return SetStatus("Tidak ada dokumen aktif di CorelDRAW.", true);
            }

            dynamic selection = doc.SelectionRange;
            if (selection == null || Convert.ToInt32(selection.Count) < 1)
            {
                return SetStatus("Pilih huruf/objek di CorelDRAW dulu, lalu klik Kirim seleksi.", true);
            }

            var count = Convert.ToInt32(selection.Count);
            var folder = Path.Combine(Path.GetTempPath(), "LetterLabsSend");
            Directory.CreateDirectory(folder);
            var file = Path.Combine(folder, "job.dxf");
            if (File.Exists(file))
            {
                File.Delete(file);
            }

            var optionsType = Type.GetTypeFromProgID("CorelDRAW.StructExportOptions");
            var paletteType = Type.GetTypeFromProgID("CorelDRAW.StructPaletteOptions");
            if (optionsType == null || paletteType == null)
            {
                return SetStatus("Export options CorelDRAW tidak ditemukan. Pastikan CorelDRAW X7+ terpasang.", true);
            }

            dynamic options = Activator.CreateInstance(optionsType);
            dynamic palette = Activator.CreateInstance(paletteType);
            options.Overwrite = true;

            doc.Export(file, CdrDxfFilter, CdrSelectionRange, options, palette);

            if (!File.Exists(file) || new FileInfo(file).Length < 200)
            {
                return SetStatus("CorelDRAW tidak menghasilkan DXF. Coba pilih objek lain.", true);
            }

            var styleId = SelectedStyleId();
            SaveSettings(styleId);
            var url = BuildStudioUrl(styleId);
            Process.Start(new ProcessStartInfo(url) { UseShellExecute = true });

            var kb = Math.Max(1, new FileInfo(file).Length / 1024);
            return SetStatus(
                string.Format("Terkirim {0} objek ({1} KB). Studio terbuka dan DXF dimuat otomatis.", count, kb),
                false);
        }
        catch (Exception ex)
        {
            return SetStatus("Gagal mengirim: " + ex.Message, true);
        }
    }

    private void OpenStudio()
    {
        try
        {
            SaveSettings(SelectedStyleId());
            Process.Start(new ProcessStartInfo(BuildStudioUrl(SelectedStyleId())) { UseShellExecute = true });
            SetStatus("Studio dibuka di browser.", false);
        }
        catch (Exception ex)
        {
            SetStatus("Gagal membuka Studio: " + ex.Message, true);
        }
    }

    private string SelectedStyleId()
    {
        var item = _styleBox.SelectedItem as ComboBoxItem;
        return item != null && item.Tag != null ? item.Tag.ToString() : "front-lit";
    }

    private string BuildStudioUrl(string styleId)
    {
        var url = (_urlBox.Text ?? string.Empty).Trim();
        if (url.Length == 0)
        {
            url = "http://localhost:5173/";
        }
        if (url.IndexOf('?') < 0)
        {
            url += "?";
        }
        else if (!url.EndsWith("?") && !url.EndsWith("&"))
        {
            url += "&";
        }
        return url + "handoff=1&style=" + Uri.EscapeDataString(styleId) + "&lang=id";
    }

    private string SetStatus(string message, bool error)
    {
        if (!Dispatcher.CheckAccess())
        {
            return (string)Dispatcher.Invoke(new Func<string>(() => SetStatus(message, error)));
        }
        _status.Text = message;
        _status.Foreground = error
            ? new SolidColorBrush(Color.FromRgb(180, 30, 50))
            : new SolidColorBrush(Color.FromRgb(30, 110, 60));
        return message;
    }

    private static string SettingsPath
    {
        get
        {
            return Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData),
                "LetterLabs",
                "send.ini");
        }
    }

    private void LoadSettings()
    {
        try
        {
            if (!File.Exists(SettingsPath))
            {
                return;
            }
            foreach (var line in File.ReadAllLines(SettingsPath))
            {
                var i = line.IndexOf('=');
                if (i <= 0)
                {
                    continue;
                }
                var key = line.Substring(0, i).Trim();
                var value = line.Substring(i + 1).Trim();
                if (key == "url" && value.Length > 0)
                {
                    _urlBox.Text = value;
                }
                else if (key == "style")
                {
                    for (var s = 0; s < StyleIds.Length; s++)
                    {
                        if (StyleIds[s] == value)
                        {
                            _styleBox.SelectedIndex = s;
                            break;
                        }
                    }
                }
            }
        }
        catch
        {
            // Konfigurasi rusak tidak boleh menghalangi docker.
        }
    }

    private void SaveSettings(string styleId)
    {
        try
        {
            var folder = Path.GetDirectoryName(SettingsPath);
            if (!Directory.Exists(folder))
            {
                Directory.CreateDirectory(folder);
            }
            File.WriteAllLines(SettingsPath, new[]
            {
                "url=" + (_urlBox.Text ?? string.Empty).Trim(),
                "style=" + styleId
            });
        }
        catch
        {
            // Abaikan kegagalan menyimpan preferensi.
        }
    }
}
