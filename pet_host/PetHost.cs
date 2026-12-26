using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace Live2DPetHost
{
    static class Native
    {
        public const int GWL_EXSTYLE = -20;
        public const int WS_EX_LAYERED = 0x00080000;
        public const int WS_EX_TRANSPARENT = 0x00000020;
        public const int WS_EX_TOOLWINDOW = 0x00000080;
        public const int WS_EX_NOACTIVATE = 0x08000000;

        public const int WM_NCLBUTTONDOWN = 0x00A1;
        public const int HTCAPTION = 0x0002;
        public const uint MONITOR_DEFAULTTONEAREST = 2;

        [StructLayout(LayoutKind.Sequential)]
        public struct MARGINS
        {
            public int Left, Right, Top, Bottom;
        }

        [StructLayout(LayoutKind.Sequential)]
        public struct RECT
        {
            public int Left, Top, Right, Bottom;
        }

        [StructLayout(LayoutKind.Sequential)]
        public struct MONITORINFO
        {
            public int cbSize;
            public RECT rcMonitor;
            public RECT rcWork;
            public uint dwFlags;
        }

        [StructLayout(LayoutKind.Sequential)]
        public struct MEMORYSTATUSEX
        {
            public uint dwLength;
            public uint dwMemoryLoad;
            public ulong ullTotalPhys;
            public ulong ullAvailPhys;
            public ulong ullTotalPageFile;
            public ulong ullAvailPageFile;
            public ulong ullTotalVirtual;
            public ulong ullAvailVirtual;
            public ulong ullAvailExtendedVirtual;
        }

        [StructLayout(LayoutKind.Sequential)]
        public struct FILETIME
        {
            public uint dwLowDateTime;
            public uint dwHighDateTime;
            public ulong ToUInt64() { return ((ulong)dwHighDateTime << 32) | dwLowDateTime; }
        }

        [DllImport("kernel32.dll", SetLastError = true)]
        public static extern bool GlobalMemoryStatusEx(ref MEMORYSTATUSEX lpBuffer);

        [DllImport("kernel32.dll", SetLastError = true)]
        public static extern bool GetSystemTimes(out FILETIME lpIdleTime, out FILETIME lpKernelTime, out FILETIME lpUserTime);

        [DllImport("user32.dll", SetLastError = true)]
        public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);

        [DllImport("dwmapi.dll")]
        public static extern int DwmExtendFrameIntoClientArea(IntPtr hWnd, ref MARGINS pMarInset);

        [DllImport("user32.dll", SetLastError = true)]
        public static extern int GetWindowLong(IntPtr hWnd, int nIndex);

        [DllImport("user32.dll", SetLastError = true)]
        public static extern int SetWindowLong(IntPtr hWnd, int nIndex, int dwNewLong);

        [DllImport("user32.dll")]
        public static extern bool ReleaseCapture();

        [DllImport("user32.dll")]
        public static extern IntPtr SendMessage(IntPtr hWnd, int msg, IntPtr wParam, IntPtr lParam);

        [DllImport("user32.dll")]
        public static extern IntPtr GetForegroundWindow();

        [DllImport("user32.dll")]
        public static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);

        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        public static extern int GetClassName(IntPtr hWnd, StringBuilder lpClassName, int nMaxCount);

        [DllImport("user32.dll")]
        public static extern IntPtr MonitorFromWindow(IntPtr hWnd, uint dwFlags);

        [DllImport("user32.dll")]
        public static extern bool GetMonitorInfo(IntPtr hMonitor, ref MONITORINFO lpmi);

        [DllImport("shell32.dll")]
        public static extern int SHQueryUserNotificationState(out int pquns);

        [DllImport("user32.dll")]
        public static extern bool SetProcessDPIAware();

        [DllImport("user32.dll", SetLastError = true)]
        public static extern bool DestroyIcon(IntPtr hIcon);
    }

    // 轻量 Windows Core Audio COM 峰值表（仅读取系统扬声器实时音量包络，不录音、零外部依赖）
    [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")]
    internal class MMDeviceEnumeratorComObject { }

    [Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    internal interface IMMDeviceEnumerator
    {
        int EnumAudioEndpoints(int dataFlow, int dwStateMask, out IntPtr ppDevices);
        int GetDefaultAudioEndpoint(int dataFlow, int role, out IMMDevice ppEndpoint);
    }

    [Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    internal interface IMMDevice
    {
        int Activate(ref Guid iid, int dwClsCtx, IntPtr pActivationParams, [MarshalAs(UnmanagedType.IUnknown)] out object ppInterface);
    }

    [Guid("C02216F6-8C67-4B5B-9D00-D008E73E0064"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    internal interface IAudioMeterInformation
    {
        int GetPeakValue(out float pfPeak);
    }

    internal sealed class SystemAudioMeter : IDisposable
    {
        private IMMDeviceEnumerator _enum;
        private IMMDevice _dev;
        private IAudioMeterInformation _meter;
        private int _lastInitTick;
        private static readonly Guid IID_IAudioMeterInformation = new Guid("C02216F6-8C67-4B5B-9D00-D008E73E0064");

        private bool EnsureInit()
        {
            if (_meter != null) return true;
            int now = Environment.TickCount;
            if (unchecked(now - _lastInitTick) < 3000 && _lastInitTick != 0) return false;
            _lastInitTick = now;
            try
            {
                _enum = (IMMDeviceEnumerator)new MMDeviceEnumeratorComObject();
                // eRender = 0, eConsole = 0
                if (_enum.GetDefaultAudioEndpoint(0, 0, out _dev) != 0 || _dev == null)
                {
                    Dispose();
                    return false;
                }
                Guid iid = IID_IAudioMeterInformation;
                object obj;
                // CLSCTX_ALL = 23
                if (_dev.Activate(ref iid, 23, IntPtr.Zero, out obj) != 0 || obj == null)
                {
                    Dispose();
                    return false;
                }
                _meter = obj as IAudioMeterInformation;
                return _meter != null;
            }
            catch
            {
                Dispose();
                return false;
            }
        }

        public float ReadPeak()
        {
            if (!EnsureInit()) return 0f;
            try
            {
                float peak;
                if (_meter.GetPeakValue(out peak) == 0)
                {
                    if (float.IsNaN(peak) || float.IsInfinity(peak)) return 0f;
                    return Math.Max(0f, Math.Min(1f, peak));
                }
            }
            catch { }
            // 默认输出设备切换时释放，3 秒后自动重连新设备
            Dispose();
            return 0f;
        }

        public void Dispose()
        {
            try { if (_meter != null) Marshal.ReleaseComObject(_meter); } catch { }
            try { if (_dev != null) Marshal.ReleaseComObject(_dev); } catch { }
            try { if (_enum != null) Marshal.ReleaseComObject(_enum); } catch { }
            _meter = null;
            _dev = null;
            _enum = null;
        }
    }

    public class HostArgs
    {
        public string Url = "http://127.0.0.1:18765/pet/index.html";
        public int Width = 360;
        public int Height = 500;
        public int X = -1;
        public int Y = -1;
        public bool TopMost = true;
        public bool ClickThrough = false;
        public bool FullscreenPause = true;
        public bool MusicRhythm = true;
        public string UserDataDir = "";

        public static HostArgs Parse(string[] args)
        {
            var cfg = new HostArgs();
            for (int i = 0; i < args.Length; i++)
            {
                string k = args[i];
                string v = (i + 1 < args.Length) ? args[i + 1] : "";
                switch (k)
                {
                    case "--url": cfg.Url = v; i++; break;
                    case "--width": int.TryParse(v, out cfg.Width); i++; break;
                    case "--height": int.TryParse(v, out cfg.Height); i++; break;
                    case "--x": int.TryParse(v, out cfg.X); i++; break;
                    case "--y": int.TryParse(v, out cfg.Y); i++; break;
                    case "--topmost": cfg.TopMost = (v == "1" || v.Equals("true", StringComparison.OrdinalIgnoreCase)); i++; break;
                    case "--click-through": cfg.ClickThrough = (v == "1" || v.Equals("true", StringComparison.OrdinalIgnoreCase)); i++; break;
                    case "--fullscreen-pause": cfg.FullscreenPause = (v == "1" || v.Equals("true", StringComparison.OrdinalIgnoreCase)); i++; break;
                    case "--music-rhythm": cfg.MusicRhythm = (v == "1" || v.Equals("true", StringComparison.OrdinalIgnoreCase)); i++; break;
                    case "--user-data-dir": cfg.UserDataDir = v; i++; break;
                }
            }
            if (cfg.Width < 200) cfg.Width = 360;
            if (cfg.Height < 240) cfg.Height = 500;
            return cfg;
        }
    }

    public class PetForm : Form
    {
        private readonly HostArgs _args;
        private readonly JavaScriptSerializer _json = new JavaScriptSerializer();
        private WebView2 _webView;
        private NotifyIcon _tray;
        private ToolStripMenuItem _miClickThrough;
        private ToolStripMenuItem _miMute;
        private Timer _cursorTimer;
        private Timer _fullscreenTimer;
        private Timer _audioTimer;
        private Timer _systemTimer;
        private Timer _fgTimer;
        private SystemAudioMeter _audioMeter;

        private readonly List<Rectangle> _hitRects = new List<Rectangle>();
        private bool _clickThroughLock;
        private bool _fullscreenPauseEnabled;
        private bool _musicRhythmEnabled;
        private bool _petSpeaking;
        private bool _musicActiveSent;
        private float _audioBaseline;
        private int _audioSilentTicks;
        private ulong _prevIdleTime;
        private ulong _prevKernelTime;
        private ulong _prevUserTime;
        private bool _cpuSampleInit;
        private string _lastFgProc = "";
        private bool _isClickThroughApplied;
        private bool _isFullscreenPaused;
        private bool _isDragging;
        private Point _lastDragPos;
        private int _lastDragTick;
        private bool _isMuted;
        private bool _webReady;
        private float _dpiScale = 1.0f;
        private double _configuredOpacity = 1.0;
        private Icon _customTrayIcon;
        private IntPtr _customTrayHIcon = IntPtr.Zero;
        private Point _lastCursorSent = new Point(int.MinValue, int.MinValue);

        public PetForm(HostArgs args)
        {
            _args = args;
            _clickThroughLock = args.ClickThrough;
            _fullscreenPauseEnabled = args.FullscreenPause;
            _musicRhythmEnabled = args.MusicRhythm;

            Text = "大肥鱼桌宠";
            FormBorderStyle = FormBorderStyle.None;
            ShowInTaskbar = false;
            TopMost = args.TopMost;
            StartPosition = FormStartPosition.Manual;
            BackColor = Color.Black;
            DoubleBuffered = true;

            using (var g = Graphics.FromHwnd(IntPtr.Zero))
            {
                _dpiScale = Math.Max(1.0f, g.DpiX / 96.0f);
            }
            Size = new Size(
                (int)Math.Round(args.Width * _dpiScale),
                (int)Math.Round(args.Height * _dpiScale)
            );
            PlaceWindow(args.X, args.Y);

            InitTray();
            InitWebView();
            InitTimers();
        }

        protected override CreateParams CreateParams
        {
            get
            {
                var cp = base.CreateParams;
                cp.ExStyle |= Native.WS_EX_TOOLWINDOW;
                return cp;
            }
        }

        protected override void OnHandleCreated(EventArgs e)
        {
            base.OnHandleCreated(e);
            ApplyGlassTransparency();
        }

        protected override void OnPaintBackground(PaintEventArgs e)
        {
            e.Graphics.Clear(Color.FromArgb(0, 0, 0, 0));
        }

        private void ApplyGlassTransparency()
        {
            try
            {
                var m = new Native.MARGINS { Left = -1, Right = -1, Top = -1, Bottom = -1 };
                Native.DwmExtendFrameIntoClientArea(Handle, ref m);
            }
            catch { }
        }

        private void PlaceWindow(int x, int y)
        {
            var virt = SystemInformation.VirtualScreen;
            var area = Screen.PrimaryScreen.WorkingArea;
            if (x == -1 && y == -1)
            {
                Location = new Point(
                    Math.Max(area.Left, area.Right - Width - (int)(28 * _dpiScale)),
                    Math.Max(area.Top, area.Bottom - Height - (int)(12 * _dpiScale))
                );
                return;
            }
            if (x < virt.Left - Width + 60 || y < virt.Top - Height + 60 || x > virt.Right - 60 || y > virt.Bottom - 60)
            {
                Location = new Point(
                    Math.Max(area.Left, area.Right - Width - (int)(28 * _dpiScale)),
                    Math.Max(area.Top, area.Bottom - Height - (int)(12 * _dpiScale))
                );
            }
            else
            {
                Location = new Point(x, y);
            }
        }

        private void InitTray()
        {
            var menu = new ContextMenuStrip();

            var miShow = new ToolStripMenuItem("显示 / 隐藏大肥鱼");
            miShow.Click += (s, e) => ToggleVisibility();
            menu.Items.Add(miShow);

            _miClickThrough = new ToolStripMenuItem("穿透锁定（防误触）") { Checked = _clickThroughLock };
            _miClickThrough.Click += (s, e) =>
            {
                _clickThroughLock = !_clickThroughLock;
                _miClickThrough.Checked = _clickThroughLock;
                PostToJs(new Dictionary<string, object>
                {
                    { "type", "host_click_through" },
                    { "locked", _clickThroughLock }
                });
            };
            menu.Items.Add(_miClickThrough);

            _miMute = new ToolStripMenuItem("静音（关闭桌面播音）") { Checked = _isMuted };
            _miMute.Click += (s, e) =>
            {
                _isMuted = !_isMuted;
                _miMute.Checked = _isMuted;
                PostToJs(new Dictionary<string, object>
                {
                    { "type", "host_mute" },
                    { "muted", _isMuted }
                });
            };
            menu.Items.Add(_miMute);

            var miReset = new ToolStripMenuItem("重置位置到右下角");
            miReset.Click += (s, e) =>
            {
                PlaceWindow(-1, -1);
                if (!Visible) Show();
                SendWindowRect();
            };
            menu.Items.Add(miReset);

            menu.Items.Add(new ToolStripSeparator());

            var miExit = new ToolStripMenuItem("退出桌宠（同步关闭总开关）");
            miExit.Click += (s, e) =>
            {
                PostToJs(new Dictionary<string, object> { { "type", "host_quit" } });
                var t = new Timer { Interval = 180 };
                t.Tick += (ts, te) => { t.Stop(); t.Dispose(); Close(); };
                t.Start();
            };
            menu.Items.Add(miExit);

            _tray = new NotifyIcon
            {
                Icon = LoadTrayIcon(),
                Text = "大肥鱼桌宠 (Live2D)",
                ContextMenuStrip = menu,
                Visible = true
            };
            _tray.DoubleClick += (s, e) => ToggleVisibility();
        }

        private Icon LoadTrayIcon()
        {
            try
            {
                string exeDir = AppDomain.CurrentDomain.BaseDirectory;
                string[] candidates = new[]
                {
                    Path.GetFullPath(Path.Combine(exeDir, "..", "..", "logo.png")),
                    Path.Combine(exeDir, "logo.png")
                };
                foreach (string p in candidates)
                {
                    if (!File.Exists(p)) continue;
                    using (var raw = Image.FromFile(p))
                    using (var bmp = new Bitmap(32, 32))
                    using (var g = Graphics.FromImage(bmp))
                    {
                        g.InterpolationMode = System.Drawing.Drawing2D.InterpolationMode.HighQualityBicubic;
                        g.SmoothingMode = System.Drawing.Drawing2D.SmoothingMode.HighQuality;
                        g.Clear(Color.Transparent);
                        g.DrawImage(raw, 0, 0, 32, 32);
                        _customTrayHIcon = bmp.GetHicon();
                        _customTrayIcon = Icon.FromHandle(_customTrayHIcon);
                        return _customTrayIcon;
                    }
                }
            }
            catch { }
            return SystemIcons.Application;
        }

        private void ToggleVisibility()
        {
            if (Visible)
            {
                Hide();
                PostToJs(new Dictionary<string, object>
                {
                    { "type", "host_visibility" },
                    { "visible", false }
                });
            }
            else
            {
                Show();
                TopMost = _args.TopMost;
                PostToJs(new Dictionary<string, object>
                {
                    { "type", "host_visibility" },
                    { "visible", true }
                });
            }
        }

        private async void InitWebView()
        {
            _webView = new WebView2
            {
                Dock = DockStyle.Fill,
                DefaultBackgroundColor = Color.Transparent
            };
            Controls.Add(_webView);

            try
            {
                string userData = string.IsNullOrWhiteSpace(_args.UserDataDir)
                    ? Path.Combine(Path.GetTempPath(), "astrbot_live2d_pet_wv2")
                    : _args.UserDataDir;
                Directory.CreateDirectory(userData);

                var opts = new CoreWebView2EnvironmentOptions(
                    "--autoplay-policy=no-user-gesture-required " +
                    "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection " +
                    "--enable-gpu-rasterization"
                );
                var env = await CoreWebView2Environment.CreateAsync(null, userData, opts);
                await _webView.EnsureCoreWebView2Async(env);

                _webView.DefaultBackgroundColor = Color.Transparent;
                var settings = _webView.CoreWebView2.Settings;
                settings.AreDefaultContextMenusEnabled = false;
                settings.AreDevToolsEnabled = false;
                settings.IsStatusBarEnabled = false;
                settings.IsZoomControlEnabled = false;
                settings.IsPinchZoomEnabled = false;

                _webView.CoreWebView2.WebMessageReceived += OnWebMessageReceived;
                _webView.CoreWebView2.NavigationCompleted += (s, e) =>
                {
                    _webReady = true;
                    ApplyGlassTransparency();
                };

                _webView.Source = new Uri(_args.Url);
            }
            catch (Exception ex)
            {
                MessageBox.Show("WebView2 初始化失败：" + ex.Message, "大肥鱼桌宠", MessageBoxButtons.OK, MessageBoxIcon.Error);
                Close();
            }
        }

        private void InitTimers()
        {
            _cursorTimer = new Timer { Interval = 33 };
            _cursorTimer.Tick += OnCursorTick;
            _cursorTimer.Start();

            _fullscreenTimer = new Timer { Interval = 1500 };
            _fullscreenTimer.Tick += OnFullscreenTick;
            _fullscreenTimer.Start();

            _audioMeter = new SystemAudioMeter();
            _audioTimer = new Timer { Interval = 50 };
            _audioTimer.Tick += OnAudioMeterTick;
            _audioTimer.Start();

            _fgTimer = new Timer { Interval = 3000 };
            _fgTimer.Tick += OnForegroundTick;
            _fgTimer.Start();

            ReadCpuPercent(); // 预采样基线，确保首次 15 秒汇报即准确
            _systemTimer = new Timer { Interval = 15000 };
            _systemTimer.Tick += OnSystemStatusTick;
            _systemTimer.Start();
        }

        private void OnForegroundTick(object sender, EventArgs e)
        {
            if (!Visible || IsDisposed || !_webReady || _isFullscreenPaused) return;
            try
            {
                IntPtr fg = Native.GetForegroundWindow();
                if (fg == IntPtr.Zero || fg == Handle) return;
                uint pid;
                Native.GetWindowThreadProcessId(fg, out pid);
                if (pid == 0) return;
                string procName = "";
                using (var p = Process.GetProcessById((int)pid))
                {
                    procName = (p.ProcessName ?? "").Trim().ToLowerInvariant();
                }
                if (!string.IsNullOrEmpty(procName) && procName != _lastFgProc)
                {
                    _lastFgProc = procName;
                    PostToJs(new Dictionary<string, object>
                    {
                        { "type", "fg_app" },
                        { "proc", procName }
                    });
                }
            }
            catch { }
        }

        private int ReadCpuPercent()
        {
            try
            {
                Native.FILETIME idleFt, kernelFt, userFt;
                if (!Native.GetSystemTimes(out idleFt, out kernelFt, out userFt)) return 0;
                ulong idle = idleFt.ToUInt64();
                ulong kernel = kernelFt.ToUInt64();
                ulong user = userFt.ToUInt64();
                if (!_cpuSampleInit)
                {
                    _prevIdleTime = idle;
                    _prevKernelTime = kernel;
                    _prevUserTime = user;
                    _cpuSampleInit = true;
                    return 0;
                }
                ulong dIdle = idle - _prevIdleTime;
                ulong dKernel = kernel - _prevKernelTime;
                ulong dUser = user - _prevUserTime;
                _prevIdleTime = idle;
                _prevKernelTime = kernel;
                _prevUserTime = user;
                ulong total = dKernel + dUser;
                if (total == 0) return 0;
                double busy = (double)(total - dIdle) / (double)total * 100.0;
                return Math.Max(0, Math.Min(100, (int)Math.Round(busy)));
            }
            catch { return 0; }
        }

        private void OnSystemStatusTick(object sender, EventArgs e)
        {
            if (!Visible || IsDisposed || !_webReady || _isFullscreenPaused) return;
            try
            {
                int cpuPct = ReadCpuPercent();
                int ramPct = 0;
                var mem = new Native.MEMORYSTATUSEX { dwLength = (uint)Marshal.SizeOf(typeof(Native.MEMORYSTATUSEX)) };
                if (Native.GlobalMemoryStatusEx(ref mem))
                    ramPct = (int)mem.dwMemoryLoad;

                var ps = SystemInformation.PowerStatus;
                bool hasBattery = (ps.BatteryChargeStatus & BatteryChargeStatus.NoSystemBattery) == 0 && ps.BatteryLifePercent <= 1.0f;
                int battPct = hasBattery ? Math.Max(0, Math.Min(100, (int)Math.Round(ps.BatteryLifePercent * 100f))) : 100;
                bool charging = ps.PowerLineStatus == PowerLineStatus.Online;

                PostToJs(new Dictionary<string, object>
                {
                    { "type", "system_status" },
                    { "cpu_pct", cpuPct },
                    { "ram_pct", ramPct },
                    { "has_battery", hasBattery },
                    { "battery_pct", battPct },
                    { "charging", charging }
                });
            }
            catch { }
        }

        protected override void OnLocationChanged(EventArgs e)
        {
            base.OnLocationChanged(e);
            if (!_isDragging || !_webReady || IsDisposed) return;

            int now = Environment.TickCount;
            int dt = unchecked(now - _lastDragTick);
            if (dt < 16) return;
            float dx = (Left - _lastDragPos.X) / Math.Max(1.0f, _dpiScale);
            float dy = (Top - _lastDragPos.Y) / Math.Max(1.0f, _dpiScale);
            _lastDragPos = Location;
            _lastDragTick = now;
            if (Math.Abs(dx) < 0.5f && Math.Abs(dy) < 0.5f) return;

            float sec = Math.Max(0.016f, Math.Min(0.25f, dt / 1000.0f));
            float vx = Math.Max(-3000f, Math.Min(3000f, dx / sec));
            float vy = Math.Max(-3000f, Math.Min(3000f, dy / sec));
            PostToJs(new Dictionary<string, object>
            {
                { "type", "drag_motion" },
                { "vx", Math.Round(vx, 1) },
                { "vy", Math.Round(vy, 1) }
            });
        }

        private void OnAudioMeterTick(object sender, EventArgs e)
        {
            if (!_musicRhythmEnabled || !Visible || IsDisposed || !_webReady || _isFullscreenPaused || _petSpeaking || _audioMeter == null)
            {
                if (_musicActiveSent)
                {
                    _musicActiveSent = false;
                    _audioBaseline = 0f;
                    PostToJs(new Dictionary<string, object> { { "type", "music_beat" }, { "level", 0.0 }, { "beat", 0.0 } });
                }
                return;
            }

            float peak = _audioMeter.ReadPeak();
            if (peak > 0.022f)
            {
                _audioSilentTicks = 0;
                _audioBaseline = _audioBaseline * 0.88f + peak * 0.12f;
                float beat = Math.Max(0f, peak - _audioBaseline * 1.15f);
                _musicActiveSent = true;
                PostToJs(new Dictionary<string, object>
                {
                    { "type", "music_beat" },
                    { "level", Math.Round(peak, 3) },
                    { "beat", Math.Round(beat, 3) }
                });
            }
            else if (_musicActiveSent)
            {
                _audioSilentTicks++;
                if (_audioSilentTicks >= 12)
                {
                    _musicActiveSent = false;
                    _audioBaseline = 0f;
                    PostToJs(new Dictionary<string, object> { { "type", "music_beat" }, { "level", 0.0 }, { "beat", 0.0 } });
                }
            }
        }

        private void OnCursorTick(object sender, EventArgs e)
        {
            if (!Visible || IsDisposed) return;

            // 全屏休眠期间强制锁定穿透并直接跳过命中检测，绝不拦截全屏游戏/视频点击
            if (_isFullscreenPaused)
            {
                SetClickThrough(true);
                return;
            }

            var pt = Cursor.Position;
            int cx = pt.X - Left;
            int cy = pt.Y - Top;

            // 1) 推送全局鼠标坐标给 Live2D 视线追踪（仅移动超过 2px 时发送）
            if (_webReady &&
                (Math.Abs(pt.X - _lastCursorSent.X) >= 2 || Math.Abs(pt.Y - _lastCursorSent.Y) >= 2))
            {
                _lastCursorSent = pt;
                PostToJs(new Dictionary<string, object>
                {
                    { "type", "global_cursor" },
                    { "x", cx },
                    { "y", cy },
                    { "inside", cx >= 0 && cy >= 0 && cx <= Width && cy <= Height }
                });
            }

            // 2) 动态穿透判断：仅在命中模型/气泡/输入框/菜单区域时捕获鼠标，其余透明区穿透
            if (_isDragging)
            {
                SetClickThrough(false);
                return;
            }
            if (_clickThroughLock)
            {
                SetClickThrough(true);
                return;
            }

            bool hit = false;
            if (cx >= 0 && cy >= 0 && cx <= Width && cy <= Height)
            {
                if (_hitRects.Count == 0)
                {
                    hit = true;
                }
                else
                {
                    for (int i = 0; i < _hitRects.Count; i++)
                    {
                        if (_hitRects[i].Contains(cx, cy))
                        {
                            hit = true;
                            break;
                        }
                    }
                }
            }
            SetClickThrough(!hit);
        }

        private void SetClickThrough(bool enable)
        {
            if (_isClickThroughApplied == enable || !IsHandleCreated) return;
            _isClickThroughApplied = enable;
            int style = Native.GetWindowLong(Handle, Native.GWL_EXSTYLE);
            if (enable)
                style |= Native.WS_EX_TRANSPARENT | Native.WS_EX_LAYERED;
            else
                style &= ~Native.WS_EX_TRANSPARENT;
            Native.SetWindowLong(Handle, Native.GWL_EXSTYLE, style);
        }

        private void OnFullscreenTick(object sender, EventArgs e)
        {
            if (!_fullscreenPauseEnabled || !Visible || !_webReady) return;
            bool fs = DetectFullscreenApp();
            if (fs != _isFullscreenPaused)
            {
                _isFullscreenPaused = fs;
                if (fs) SetClickThrough(true);
                Opacity = fs ? 0.0 : _configuredOpacity;
                PostToJs(new Dictionary<string, object>
                {
                    { "type", "fullscreen_state" },
                    { "fullscreen", fs }
                });
            }
        }

        private bool DetectFullscreenApp()
        {
            try
            {
                int quns;
                if (Native.SHQueryUserNotificationState(out quns) == 0)
                {
                    // 2=BUSY, 3=RUNNING_D3D_FULL_SCREEN, 4=PRESENTATION_MODE
                    if (quns == 2 || quns == 3 || quns == 4)
                        return true;
                }

                IntPtr fg = Native.GetForegroundWindow();
                if (fg == IntPtr.Zero || fg == Handle)
                    return false;

                var cls = new StringBuilder(128);
                Native.GetClassName(fg, cls, cls.Capacity);
                string cname = cls.ToString();
                if (cname == "Progman" || cname == "WorkerW" || cname == "Shell_TrayWnd" || cname == "Shell_SecondaryTrayWnd")
                    return false;

                Native.RECT wr;
                if (!Native.GetWindowRect(fg, out wr))
                    return false;

                IntPtr mon = Native.MonitorFromWindow(fg, Native.MONITOR_DEFAULTTONEAREST);
                var mi = new Native.MONITORINFO { cbSize = Marshal.SizeOf(typeof(Native.MONITORINFO)) };
                if (!Native.GetMonitorInfo(mon, ref mi))
                    return false;

                int mw = mi.rcMonitor.Right - mi.rcMonitor.Left;
                int mh = mi.rcMonitor.Bottom - mi.rcMonitor.Top;
                int ww = wr.Right - wr.Left;
                int wh = wr.Bottom - wr.Top;
                return ww >= mw && wh >= mh && wr.Left <= mi.rcMonitor.Left + 2 && wr.Top <= mi.rcMonitor.Top + 2;
            }
            catch
            {
                return false;
            }
        }

        private void OnWebMessageReceived(object sender, CoreWebView2WebMessageReceivedEventArgs e)
        {
            try
            {
                string raw = e.TryGetWebMessageAsString();
                if (string.IsNullOrEmpty(raw)) return;
                var msg = _json.Deserialize<Dictionary<string, object>>(raw);
                if (msg == null || !msg.ContainsKey("type")) return;

                string t = Convert.ToString(msg["type"]);
                switch (t)
                {
                    case "hit_regions":
                        _hitRects.Clear();
                        var arr = msg.ContainsKey("rects") ? msg["rects"] as System.Collections.ArrayList : null;
                        if (arr != null)
                        {
                            foreach (var item in arr)
                            {
                                var d = item as Dictionary<string, object>;
                                if (d == null) continue;
                                int rx = Convert.ToInt32(d["x"]);
                                int ry = Convert.ToInt32(d["y"]);
                                int rw = Convert.ToInt32(d["w"]);
                                int rh = Convert.ToInt32(d["h"]);
                                if (rw > 0 && rh > 0)
                                    _hitRects.Add(new Rectangle(rx, ry, rw, rh));
                            }
                        }
                        break;

                    case "start_drag":
                        _isDragging = true;
                        _lastDragPos = Location;
                        _lastDragTick = Environment.TickCount;
                        SetClickThrough(false);
                        Native.ReleaseCapture();
                        Native.SendMessage(Handle, Native.WM_NCLBUTTONDOWN, (IntPtr)Native.HTCAPTION, IntPtr.Zero);
                        _isDragging = false;
                        PostToJs(new Dictionary<string, object> { { "type", "drag_end" } });
                        SendWindowRect();
                        break;

                    case "pet_speaking_state":
                        if (msg.ContainsKey("speaking"))
                            _petSpeaking = Convert.ToBoolean(msg["speaking"]);
                        break;

                    case "sync_host_options":
                        if (msg.ContainsKey("topmost"))
                            TopMost = Convert.ToBoolean(msg["topmost"]);
                        if (msg.ContainsKey("click_through_lock"))
                        {
                            _clickThroughLock = Convert.ToBoolean(msg["click_through_lock"]);
                            if (_miClickThrough != null) _miClickThrough.Checked = _clickThroughLock;
                        }
                        if (msg.ContainsKey("fullscreen_pause"))
                        {
                            _fullscreenPauseEnabled = Convert.ToBoolean(msg["fullscreen_pause"]);
                            if (!_fullscreenPauseEnabled && _isFullscreenPaused)
                            {
                                _isFullscreenPaused = false;
                                Opacity = _configuredOpacity;
                                PostToJs(new Dictionary<string, object> { { "type", "fullscreen_state" }, { "fullscreen", false } });
                            }
                        }
                        if (msg.ContainsKey("muted"))
                        {
                            _isMuted = Convert.ToBoolean(msg["muted"]);
                            if (_miMute != null) _miMute.Checked = _isMuted;
                        }
                        if (msg.ContainsKey("music_rhythm"))
                        {
                            _musicRhythmEnabled = Convert.ToBoolean(msg["music_rhythm"]);
                        }
                        if (msg.ContainsKey("opacity"))
                        {
                            double op = Convert.ToDouble(msg["opacity"]);
                            _configuredOpacity = Math.Max(0.25, Math.Min(1.0, op));
                            if (!_isFullscreenPaused)
                                Opacity = _configuredOpacity;
                        }
                        if (msg.ContainsKey("width") && msg.ContainsKey("height"))
                        {
                            int lw = Math.Max(200, Math.Min(900, Convert.ToInt32(msg["width"])));
                            int lh = Math.Max(240, Math.Min(1200, Convert.ToInt32(msg["height"])));
                            int nw = (int)Math.Round(lw * _dpiScale);
                            int nh = (int)Math.Round(lh * _dpiScale);
                            if (Math.Abs(nw - Width) > 2 || Math.Abs(nh - Height) > 2)
                                Size = new Size(nw, nh);
                        }
                        break;

                    case "reset_pos":
                        PlaceWindow(-1, -1);
                        if (!Visible) Show();
                        SendWindowRect();
                        break;

                    case "hide_window":
                        ToggleVisibility();
                        break;

                    case "quit_host":
                        Close();
                        break;
                }
            }
            catch { }
        }

        private void SendWindowRect()
        {
            PostToJs(new Dictionary<string, object>
            {
                { "type", "host_rect" },
                { "x", Left },
                { "y", Top },
                { "width", (int)Math.Round(Width / _dpiScale) },
                { "height", (int)Math.Round(Height / _dpiScale) }
            });
        }

        private void PostToJs(Dictionary<string, object> payload)
        {
            if (!_webReady || _webView == null || _webView.CoreWebView2 == null) return;
            try
            {
                _webView.CoreWebView2.PostWebMessageAsJson(_json.Serialize(payload));
            }
            catch { }
        }

        protected override void OnFormClosing(FormClosingEventArgs e)
        {
            try { if (_cursorTimer != null) { _cursorTimer.Stop(); _cursorTimer.Dispose(); } } catch { }
            try { if (_fullscreenTimer != null) { _fullscreenTimer.Stop(); _fullscreenTimer.Dispose(); } } catch { }
            try { if (_audioTimer != null) { _audioTimer.Stop(); _audioTimer.Dispose(); } } catch { }
            try { if (_fgTimer != null) { _fgTimer.Stop(); _fgTimer.Dispose(); } } catch { }
            try { if (_systemTimer != null) { _systemTimer.Stop(); _systemTimer.Dispose(); } } catch { }
            try { if (_audioMeter != null) { _audioMeter.Dispose(); _audioMeter = null; } } catch { }
            try { if (_tray != null) { _tray.Visible = false; _tray.Dispose(); } } catch { }
            try { if (_customTrayIcon != null) { _customTrayIcon.Dispose(); _customTrayIcon = null; } } catch { }
            try { if (_customTrayHIcon != IntPtr.Zero) { Native.DestroyIcon(_customTrayHIcon); _customTrayHIcon = IntPtr.Zero; } } catch { }
            try { if (_webView != null) { _webView.Dispose(); _webView = null; } } catch { }
            base.OnFormClosing(e);
        }
    }

    static class Program
    {
        [STAThread]
        static void Main(string[] args)
        {
            try { Native.SetProcessDPIAware(); } catch { }
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            var parsed = HostArgs.Parse(args);
            Application.Run(new PetForm(parsed));
        }
    }
}
