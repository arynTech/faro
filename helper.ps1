# Faro - ayudante nativo de Windows.
# Lee órdenes JSON (una por línea) por stdin y responde JSON por stdout.
$ErrorActionPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class FaroNative {
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int left, top, right, bottom; }
  [StructLayout(LayoutKind.Sequential)] public struct APPBARDATA {
    public int cbSize; public IntPtr hWnd; public uint uCallbackMessage; public uint uEdge; public RECT rc; public IntPtr lParam;
  }
  [DllImport("shell32.dll")] public static extern UIntPtr SHAppBarMessage(uint msg, ref APPBARDATA data);
  [DllImport("user32.dll")] public static extern IntPtr FindWindow(string cls, string name);
  [DllImport("user32.dll")] public static extern IntPtr FindWindowEx(IntPtr parent, IntPtr after, string cls, string name);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int cmd);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] public static extern bool IsZoomed(IntPtr h);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);

  public static void Key(byte vk) { keybd_event(vk, 0, 0, UIntPtr.Zero); keybd_event(vk, 0, 2, UIntPtr.Zero); }

  static APPBARDATA Bar() {
    var d = new APPBARDATA(); d.cbSize = Marshal.SizeOf(d); d.hWnd = FindWindow("Shell_TrayWnd", null); return d;
  }
  public static int GetTaskbarState() { var d = Bar(); return (int)SHAppBarMessage(4, ref d); }
  public static void SetTaskbarState(int s) { var d = Bar(); d.lParam = (IntPtr)s; SHAppBarMessage(10, ref d); }

  [DllImport("user32.dll")] public static extern int SetWindowRgn(IntPtr h, IntPtr rgn, bool redraw);
  [DllImport("user32.dll")] public static extern int GetWindowRgn(IntPtr h, IntPtr rgn);
  [DllImport("gdi32.dll")] public static extern IntPtr CreateRectRgn(int a, int b, int c, int d);
  [DllImport("gdi32.dll")] public static extern bool DeleteObject(IntPtr o);

  static System.Collections.Generic.List<IntPtr> Bars() {
    var l = new System.Collections.Generic.List<IntPtr>();
    var m = FindWindow("Shell_TrayWnd", null); if (m != IntPtr.Zero) l.Add(m);
    IntPtr s = IntPtr.Zero;
    while ((s = FindWindowEx(IntPtr.Zero, s, "Shell_SecondaryTrayWnd", null)) != IntPtr.Zero) l.Add(s);
    return l;
  }
  // En Windows 11 ShowWindow(SW_HIDE) no sirve: Explorer la vuelve a mostrar.
  // Le ponemos una region vacia: no se dibuja y el raton la atraviesa, asi
  // que tampoco se despliega al bajar el raton (la autoocultacion deja la pantalla entera libre).
  static void Hide(IntPtr h) {
    var tmp = CreateRectRgn(0, 0, 0, 0);
    int kind = GetWindowRgn(h, tmp); DeleteObject(tmp);
    if (kind != 1) SetWindowRgn(h, CreateRectRgn(0, 0, 0, 0), true); // 1 = NULLREGION (ya oculta)
  }
  public static void ShowTaskbar(bool show) {
    hidden = !show; peeking = false;
    foreach (var h in Bars()) { if (show) SetWindowRgn(h, IntPtr.Zero, true); else Hide(h); }
    if (!show && guard == null) {
      guard = new System.Threading.Thread(() => {
        while (true) {
          System.Threading.Thread.Sleep(800);
          if (!hidden) continue;
          try {
            if (GetTaskbarState() != 1) SetTaskbarState(1); // por si Explorer se reinicia
            foreach (var h in Bars()) Hide(h);
          } catch { }
        }
      });
      guard.IsBackground = true; guard.Start();
    }
  }
  static volatile bool hidden = false;
  static volatile bool peeking = false;
  static System.Threading.Thread guard;

  // Asomar un momento la barra de Windows (para llegar a la bandeja) y volver a esconderla.
  // Solo actúa si la escondió Faro. Mientras se asoma, el hilo guardián no la toca (hidden = false).
  public static bool Peek(bool on) {
    if (on) {
      if (!hidden) return peeking;
      peeking = true; hidden = false;
      foreach (var h in Bars()) SetWindowRgn(h, IntPtr.Zero, true);
      // por si el guardián estaba a mitad de vuelta y la acaba de volver a esconder
      System.Threading.Thread.Sleep(60);
      foreach (var h in Bars()) SetWindowRgn(h, IntPtr.Zero, true);
      // Está en autoocultación: Win+B la hace subir y pone el foco en la bandeja (iconos ocultos)
      keybd_event(0x5B, 0, 1, UIntPtr.Zero); keybd_event(0x42, 0, 0, UIntPtr.Zero);
      keybd_event(0x42, 0, 2, UIntPtr.Zero); keybd_event(0x5B, 0, 3, UIntPtr.Zero);
      return true;
    }
    if (!peeking) return false;
    peeking = false; hidden = true;
    foreach (var h in Bars()) Hide(h);
    return false;
  }
  public static bool Peeking() { return peeking; }

  [StructLayout(LayoutKind.Sequential)] public struct MONITORINFO { public int cbSize; public RECT rcMonitor; public RECT rcWork; public uint dwFlags; }
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern IntPtr MonitorFromWindow(IntPtr h, uint flags);
  [DllImport("user32.dll")] public static extern bool GetMonitorInfo(IntPtr m, ref MONITORINFO mi);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetClassName(IntPtr h, System.Text.StringBuilder sb, int max);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] public static extern int GetWindowLong(IntPtr h, int idx);
  [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, uint msg, IntPtr w, IntPtr l);

  // ¿La ventana activa es un juego/vídeo a pantalla completa?
  public static bool ForegroundFullscreen(int ignorePid) {
    IntPtr h = GetForegroundWindow();
    if (h == IntPtr.Zero) return false;
    uint pid; GetWindowThreadProcessId(h, out pid);
    if (pid == (uint)ignorePid) return false;
    var sb = new System.Text.StringBuilder(256); GetClassName(h, sb, 256);
    string c = sb.ToString();
    if (c == "Progman" || c == "WorkerW" || c == "Shell_TrayWnd" || c == "Shell_SecondaryTrayWnd" || c.StartsWith("Windows.UI.Core")) return false;
    const int WS_CAPTION = 0x00C00000;
    if ((GetWindowLong(h, -16) & WS_CAPTION) == WS_CAPTION) return false; // ventanas normales tienen barra de título
    if (IsZoomed(h)) return false; // maximizada no es pantalla completa
    RECT r; if (!GetWindowRect(h, out r)) return false;
    var mi = new MONITORINFO(); mi.cbSize = Marshal.SizeOf(mi);
    if (!GetMonitorInfo(MonitorFromWindow(h, 2), ref mi)) return false;
    return r.left <= mi.rcMonitor.left && r.top <= mi.rcMonitor.top && r.right >= mi.rcMonitor.right && r.bottom >= mi.rcMonitor.bottom;
  }

  public static bool Focus(IntPtr h) {
    if (IsIconic(h)) ShowWindow(h, 9);
    if (SetForegroundWindow(h)) return true;
    // Truco de la tecla Alt para que Windows deje cambiar el primer plano
    keybd_event(0x12, 0, 0, UIntPtr.Zero);
    bool ok = SetForegroundWindow(h);
    keybd_event(0x12, 0, 2, UIntPtr.Zero);
    return ok;
  }
}
"@

# --- Iconos grandes (256 px) desde la lista "jumbo" de Windows ---
Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @"
using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;
// Miniatura de UNA ventana (para el selector de ventanas del dock). Mucho más rápido que capturar
// todas las ventanas: solo se pinta la que se pide. Las minimizadas no tienen imagen (null).
public static class FaroThumbs {
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int l, t, r, b; }
  [DllImport("user32.dll")] static extern bool PrintWindow(IntPtr h, IntPtr hdc, uint flags);
  [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] static extern bool IsWindow(IntPtr h);
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] static extern IntPtr SetThreadDpiAwarenessContext(IntPtr ctx);
  [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr h, int attr, out RECT r, int size);
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  public static long Fg() { return GetForegroundWindow().ToInt64(); }
  // ¿La zona de contenido (bajo la barra de pestañas/título) es de un solo color? → no se pintó
  static bool Blank(Bitmap b) {
    int y0 = (int)(b.Height * 0.18), mn = 255, mx = 0;
    for (int gy = 0; gy < 12; gy++)
      for (int gx = 0; gx < 16; gx++) {
        int x = (int)((gx + 0.5) * b.Width / 16), y = y0 + (int)((gy + 0.5) * (b.Height - y0) / 12);
        var c = b.GetPixel(Math.Min(x, b.Width - 1), Math.Min(y, b.Height - 1));
        int l = (c.R * 3 + c.G * 6 + c.B) / 10;
        if (l < mn) mn = l; if (l > mx) mx = l;
      }
    return mx - mn < 8;
  }
  static ImageCodecInfo jpeg;
  // fromScreen: copiar lo que se ve en pantalla (la ventana está delante): fiable con Chrome y apps con GPU.
  // Si no, PrintWindow (sirve para ventanas tapadas, aunque Chrome las deja sin pintar).
  public static string Get(long hwnd, int maxW, int maxH) { return Get(hwnd, maxW, maxH, false); }
  public static string Get(long hwnd, int maxW, int maxH, bool fromScreen) {
    var h = new IntPtr(hwnd);
    if (!IsWindow(h) || IsIconic(h)) return null;
    // medidas reales en píxeles (solo en este hilo y mientras dura la captura)
    IntPtr prev = IntPtr.Zero;
    try { prev = SetThreadDpiAwarenessContext(new IntPtr(-4)); } catch { }
    try {
      RECT wr; if (!GetWindowRect(h, out wr)) return null;
      int w = wr.r - wr.l, hh = wr.b - wr.t;
      if (w < 16 || hh < 16) return null;
      // sin el borde invisible (sombra) que Windows añade alrededor de la ventana
      var crop = new Rectangle(0, 0, w, hh);
      RECT fr;
      if (DwmGetWindowAttribute(h, 9, out fr, Marshal.SizeOf(typeof(RECT))) == 0)
        crop = Rectangle.Intersect(crop, new Rectangle(fr.l - wr.l, fr.t - wr.t, fr.r - fr.l, fr.b - fr.t));
      if (crop.Width < 16 || crop.Height < 16) return null;
      using (var full = new Bitmap(w, hh, PixelFormat.Format32bppArgb)) {
        using (var g = Graphics.FromImage(full)) {
          if (fromScreen) {
            g.CopyFromScreen(wr.l + crop.X, wr.t + crop.Y, crop.X, crop.Y, crop.Size, CopyPixelOperation.SourceCopy);
          } else {
            IntPtr dc = g.GetHdc();
            bool ok;
            try { ok = PrintWindow(h, dc, 2); } finally { g.ReleaseHdc(dc); }   // 2 = PW_RENDERFULLCONTENT
            if (!ok) return null;
          }
        }
        double k = Math.Min(1.0, Math.Min((double)maxW / crop.Width, (double)maxH / crop.Height));
        int tw = Math.Max(1, (int)(crop.Width * k)), th = Math.Max(1, (int)(crop.Height * k));
        using (var small = new Bitmap(tw, th, PixelFormat.Format24bppRgb))
        using (var g2 = Graphics.FromImage(small))
        using (var ms = new MemoryStream()) {
          g2.InterpolationMode = InterpolationMode.HighQualityBicubic;
          g2.PixelOffsetMode = PixelOffsetMode.HighQuality;
          g2.DrawImage(full, new Rectangle(0, 0, tw, th), crop, GraphicsUnit.Pixel);
          if (Blank(small)) return null;   // contenido sin pintar (Chrome tapado): mejor el icono que un rectángulo negro
          if (jpeg == null) foreach (var c in ImageCodecInfo.GetImageEncoders()) if (c.MimeType == "image/jpeg") jpeg = c;
          var ep = new EncoderParameters(1);
          ep.Param[0] = new EncoderParameter(System.Drawing.Imaging.Encoder.Quality, 82L);
          small.Save(ms, jpeg, ep);
          return "data:image/jpeg;base64," + Convert.ToBase64String(ms.ToArray());
        }
      }
    } catch { return null; }
    finally { if (prev != IntPtr.Zero) { try { SetThreadDpiAwarenessContext(prev); } catch { } } }
  }
}
public static class FaroIcons {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  public struct SHFILEINFO {
    public IntPtr hIcon; public int iIcon; public uint dwAttributes;
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 260)] public string szDisplayName;
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 80)] public string szTypeName;
  }
  [DllImport("shell32.dll", CharSet = CharSet.Unicode)]
  static extern IntPtr SHGetFileInfo(string path, uint attr, ref SHFILEINFO psfi, uint cb, uint flags);
  [ComImport, Guid("46EB5926-582E-4017-9FDF-E8998DAA0950"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IImageList {
    [PreserveSig] int Add(IntPtr a, IntPtr b, ref int c);
    [PreserveSig] int ReplaceIcon(int i, IntPtr h, ref int c);
    [PreserveSig] int SetOverlayImage(int a, int b);
    [PreserveSig] int Replace(int i, IntPtr a, IntPtr b);
    [PreserveSig] int AddMasked(IntPtr a, int b, ref int c);
    [PreserveSig] int Draw(IntPtr p);
    [PreserveSig] int Remove(int i);
    [PreserveSig] int GetIcon(int i, int flags, ref IntPtr icon);
  }
  [DllImport("shell32.dll", EntryPoint = "#727")]
  static extern int SHGetImageList(int list, ref Guid riid, out IImageList ppv);
  [DllImport("user32.dll")] static extern bool DestroyIcon(IntPtr h);

  // Archivos y .lnk: lista «jumbo» de Windows. Si falla, o si es un nombre del shell
  // («shell:AppsFolder\<AUMID>» de las apps de la Tienda), se usa IShellItemImageFactory.
  public static string Get(string path) {
    if (path != null && path.StartsWith("shell:", StringComparison.OrdinalIgnoreCase)) return GetShell(path);
    string r = null;
    try { r = GetJumbo(path); } catch { }
    return r ?? GetShell(path);
  }
  static string GetJumbo(string path) {
    var fi = new SHFILEINFO();
    if (SHGetFileInfo(path, 0, ref fi, (uint)Marshal.SizeOf(fi), 0x4000) == IntPtr.Zero) return null;
    Guid g = new Guid("46EB5926-582E-4017-9FDF-E8998DAA0950");
    IImageList list;
    if (SHGetImageList(4, ref g, out list) != 0) return null; // 4 = SHIL_JUMBO
    IntPtr hIcon = IntPtr.Zero;
    list.GetIcon(fi.iIcon, 1, ref hIcon);
    if (hIcon == IntPtr.Zero) return null;
    try {
      using (var bmp = Icon.FromHandle(hIcon).ToBitmap()) return Encode(bmp);
    } finally { DestroyIcon(hIcon); }
  }
  // recortar al contenido (los iconos antiguos solo traen 32/48 px dentro del lienzo de 256) y pasar a PNG
  static string Encode(Bitmap bmp) {
    int minX = bmp.Width, minY = bmp.Height, maxX = -1, maxY = -1;
    for (int y = 0; y < bmp.Height; y++) for (int x = 0; x < bmp.Width; x++) {
      if (bmp.GetPixel(x, y).A > 8) { if (x < minX) minX = x; if (y < minY) minY = y; if (x > maxX) maxX = x; if (y > maxY) maxY = y; }
    }
    if (maxX < 0) return null;
    Bitmap outBmp = bmp;
    bool small = (maxX - minX) < 100 && (maxY - minY) < 100;
    if (small) {
      int side = Math.Max(maxX - minX + 1, maxY - minY + 1);
      outBmp = bmp.Clone(new Rectangle(minX, minY, Math.Min(side, bmp.Width - minX), Math.Min(side, bmp.Height - minY)), PixelFormat.Format32bppArgb);
    }
    using (var ms = new MemoryStream()) {
      outBmp.Save(ms, ImageFormat.Png);
      if (!object.ReferenceEquals(outBmp, bmp)) outBmp.Dispose();
      return "data:image/png;base64," + Convert.ToBase64String(ms.ToArray());
    }
  }

  [ComImport, Guid("bcc18b79-ba16-442f-80c4-8a59c30c463b"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IShellItemImageFactory { [PreserveSig] int GetImage(SIZE size, int flags, out IntPtr phbm); }
  [StructLayout(LayoutKind.Sequential)] struct SIZE { public int cx, cy; }
  [DllImport("shell32.dll", CharSet = CharSet.Unicode)]
  static extern int SHCreateItemFromParsingName(string path, IntPtr pbc, ref Guid riid, [MarshalAs(UnmanagedType.Interface)] out IShellItemImageFactory f);
  [DllImport("gdi32.dll")] static extern bool DeleteObject(IntPtr h);

  public static string GetShell(string path) {
    Guid iid = typeof(IShellItemImageFactory).GUID;
    IShellItemImageFactory f;
    if (SHCreateItemFromParsingName(path, IntPtr.Zero, ref iid, out f) != 0 || f == null) return null;
    var sz = new SIZE(); sz.cx = 256; sz.cy = 256;
    IntPtr hbm;
    if (f.GetImage(sz, 0x5, out hbm) != 0 || hbm == IntPtr.Zero) return null; // SIIGBF_ICONONLY | SIIGBF_BIGGERSIZEOK
    try {
      using (var src = Image.FromHbitmap(hbm)) {
        // FromHbitmap pierde el canal alfa: se recupera de los bytes (vienen premultiplicados)
        var r = new Rectangle(0, 0, src.Width, src.Height);
        var d = src.LockBits(r, ImageLockMode.ReadOnly, PixelFormat.Format32bppRgb);
        try {
          bool alpha = false;
          for (int y = 0; y < d.Height && !alpha; y++)
            for (int x = 0; x < d.Width; x++) if (Marshal.ReadByte(d.Scan0, y * d.Stride + x * 4 + 3) != 0) { alpha = true; break; }
          using (var tmp = new Bitmap(d.Width, d.Height, d.Stride, alpha ? PixelFormat.Format32bppPArgb : PixelFormat.Format32bppRgb, d.Scan0))
          using (var bmp = tmp.Clone(r, PixelFormat.Format32bppArgb)) return Encode(bmp);
        } finally { src.UnlockBits(d); }
      }
    } finally { DeleteObject(hbm); }
  }
}
"@

# --- Sistema: audio (Core Audio), teclas, idioma, tema, No molestar, modo avión, app activa, red ---
Add-Type -TypeDefinition @"
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.Runtime.InteropServices;
using System.Text;
using Microsoft.Win32;

public class FaroAudioState { public bool ok; public int volume; public bool muted; public string device; public string kind; public string name; }

public static class FaroSys {
  // ───── Core Audio (dispositivo por defecto: 0 = salida, 1 = entrada) ─────
  [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class MMDeviceEnumerator { }
  [ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IMMDeviceEnumerator {
    [PreserveSig] int EnumAudioEndpoints(int flow, int mask, out IntPtr devices);
    [PreserveSig] int GetDefaultAudioEndpoint(int flow, int role, out IMMDevice dev);
  }
  [ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IMMDevice {
    [PreserveSig] int Activate(ref Guid iid, int ctx, IntPtr prm, [MarshalAs(UnmanagedType.IUnknown)] out object o);
    [PreserveSig] int OpenPropertyStore(int access, out IPropertyStore store);
  }
  [ComImport, Guid("886d8eeb-8cf2-4446-8d02-cdba1dbdcf99"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IPropertyStore {
    [PreserveSig] int GetCount(out int n);
    [PreserveSig] int GetAt(int i, out PROPERTYKEY k);
    [PreserveSig] int GetValue(ref PROPERTYKEY k, out PROPVARIANT v);
  }
  [ComImport, Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IAudioEndpointVolume {
    [PreserveSig] int RegisterControlChangeNotify(IntPtr p);
    [PreserveSig] int UnregisterControlChangeNotify(IntPtr p);
    [PreserveSig] int GetChannelCount(out int n);
    [PreserveSig] int SetMasterVolumeLevel(float db, ref Guid ctx);
    [PreserveSig] int SetMasterVolumeLevelScalar(float v, ref Guid ctx);
    [PreserveSig] int GetMasterVolumeLevel(out float db);
    [PreserveSig] int GetMasterVolumeLevelScalar(out float v);
    [PreserveSig] int SetChannelVolumeLevel(int ch, float db, ref Guid ctx);
    [PreserveSig] int SetChannelVolumeLevelScalar(int ch, float v, ref Guid ctx);
    [PreserveSig] int GetChannelVolumeLevel(int ch, out float db);
    [PreserveSig] int GetChannelVolumeLevelScalar(int ch, out float v);
    [PreserveSig] int SetMute([MarshalAs(UnmanagedType.Bool)] bool mute, ref Guid ctx);
    [PreserveSig] int GetMute([MarshalAs(UnmanagedType.Bool)] out bool mute);
  }
  [StructLayout(LayoutKind.Sequential)] struct PROPERTYKEY { public Guid fmtid; public int pid; }
  [StructLayout(LayoutKind.Sequential)] struct PROPVARIANT { public ushort vt, r1, r2, r3; public IntPtr p, p2; }
  [DllImport("ole32.dll")] static extern int PropVariantClear(ref PROPVARIANT v);

  static IMMDevice Device(int flow) {
    var en = (IMMDeviceEnumerator)(new MMDeviceEnumerator());
    IMMDevice d;
    if (en.GetDefaultAudioEndpoint(flow, 0, out d) != 0) return null; // 0 = eConsole (dispositivo predeterminado)
    return d;
  }
  static IAudioEndpointVolume Volume(IMMDevice d) {
    Guid iid = typeof(IAudioEndpointVolume).GUID; object o;
    int hr = d.Activate(ref iid, 23, IntPtr.Zero, out o);
    if (hr != 0) Marshal.ThrowExceptionForHR(hr);
    return (IAudioEndpointVolume)o;
  }
  static string Prop(IMMDevice d, string fmt, int pid) {
    try {
      IPropertyStore ps;
      if (d.OpenPropertyStore(0, out ps) != 0 || ps == null) return null;
      var k = new PROPERTYKEY(); k.fmtid = new Guid(fmt); k.pid = pid;
      PROPVARIANT v;
      if (ps.GetValue(ref k, out v) != 0) return null;
      string s = v.vt == 31 ? Marshal.PtrToStringUni(v.p) : null; // VT_LPWSTR
      PropVariantClear(ref v);
      return s;
    } catch { return null; }
  }
  public static FaroAudioState Audio(int flow) {
    var r = new FaroAudioState();
    var d = Device(flow);
    if (d == null) return r;
    var v = Volume(d);
    float f; bool m;
    v.GetMasterVolumeLevelScalar(out f); v.GetMute(out m);
    r.ok = true; r.volume = (int)Math.Round(f * 100); r.muted = m;
    r.device = Prop(d, "a45c254e-df1c-4efd-8020-67d146a850e0", 14); // «Altavoces (Realtek Audio)»
    r.kind = Prop(d, "a45c254e-df1c-4efd-8020-67d146a850e0", 2);    // «Altavoces»
    r.name = Prop(d, "026e516e-b814-414b-83cd-856d6fef4822", 2);    // «Realtek Audio», «AirPods Pro»
    return r;
  }
  public static FaroAudioState SetVolume(int flow, double pct) {
    var d = Device(flow); if (d == null) return new FaroAudioState();
    var v = Volume(d); Guid g = Guid.Empty;
    float f = (float)Math.Max(0, Math.Min(1, pct / 100.0));
    v.SetMasterVolumeLevelScalar(f, ref g);
    bool m; v.GetMute(out m);
    if (m && f > 0) v.SetMute(false, ref g); // como en Windows/Mac: mover el volumen quita el silencio
    return Audio(flow);
  }
  public static FaroAudioState SetMute(int flow, int state) { // state: -1 alternar, 0 no, 1 sí
    var d = Device(flow); if (d == null) return new FaroAudioState();
    var v = Volume(d); Guid g = Guid.Empty;
    bool m; v.GetMute(out m);
    v.SetMute(state < 0 ? !m : state > 0, ref g);
    return Audio(flow);
  }

  // ───── Teclas ─────
  [DllImport("user32.dll")] static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);
  public static void Combo(byte[] vks) {
    foreach (var k in vks) keybd_event(k, 0, Ext(k), UIntPtr.Zero);
    for (int i = vks.Length - 1; i >= 0; i--) keybd_event(vks[i], 0, Ext(vks[i]) | 2u, UIntPtr.Zero);
  }
  static uint Ext(byte k) { return (k == 0x5B || k == 0x5C) ? 1u : 0u; }

  // ───── Idioma del teclado de la ventana activa ─────
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] static extern IntPtr GetKeyboardLayout(uint thread);
  [DllImport("shlwapi.dll", CharSet = CharSet.Unicode)] static extern int SHLoadIndirectString(string src, StringBuilder buf, int cch, IntPtr reserved);
  static Dictionary<long, string[]> langCache = new Dictionary<long, string[]>();

  // → [código 'ES', nombre 'Español (España)', código3 'SPA', etiqueta 'es-ES', distribución 'Español']
  public static string[] Lang() {
    IntPtr h = GetForegroundWindow(); uint pid = 0;
    uint tid = h == IntPtr.Zero ? 0 : GetWindowThreadProcessId(h, out pid);
    IntPtr hkl = GetKeyboardLayout(tid);
    if (hkl == IntPtr.Zero) hkl = GetKeyboardLayout(0);
    long v = hkl.ToInt64() & 0xFFFFFFFFL;
    string[] r;
    if (langCache.TryGetValue(v, out r)) return r;
    int lang = (int)(v & 0xFFFF), hi = (int)((v >> 16) & 0xFFFF);
    string code = lang.ToString("X4"), name = "", code3 = "", tag = "";
    try {
      var ci = new CultureInfo(lang);
      tag = ci.Name;
      code = ci.TwoLetterISOLanguageName.ToUpperInvariant();
      code3 = ci.ThreeLetterISOLanguageName.ToUpperInvariant();
      var neutral = ci.IsNeutralCulture ? ci : ci.Parent;
      name = Cap(neutral.NativeName);
      if (!ci.IsNeutralCulture) { try { name += " (" + new RegionInfo(ci.Name).NativeName + ")"; } catch { } }
    } catch { }
    r = new string[] { code, name, code3, tag, LayoutName(v, hi) };
    langCache[v] = r;
    return r;
  }
  static string Cap(string s) { return string.IsNullOrEmpty(s) ? s : char.ToUpper(s[0]) + s.Substring(1); }
  static string LayoutName(long hkl, int hi) {
    try {
      const string root = @"SYSTEM\CurrentControlSet\Control\Keyboard Layouts\";
      string klid = null;
      if ((hi & 0xF000) == 0xF000) {
        string want = (hi & 0x0FFF).ToString("X4");
        using (var k = Registry.LocalMachine.OpenSubKey(root)) {
          foreach (var n in k.GetSubKeyNames()) {
            using (var s = k.OpenSubKey(n)) {
              var id = s == null ? null : s.GetValue("Layout Id") as string;
              if (id != null && string.Equals(id, want, StringComparison.OrdinalIgnoreCase)) { klid = n; break; }
            }
          }
        }
      } else if ((hi & 0xF000) == 0xE000) klid = hkl.ToString("X8");
      else klid = hi.ToString("X8");
      if (klid == null) return null;
      using (var k = Registry.LocalMachine.OpenSubKey(root + klid)) {
        if (k == null) return null;
        var disp = k.GetValue("Layout Display Name") as string;
        if (disp != null) { var sb = new StringBuilder(260); if (SHLoadIndirectString(disp, sb, 260, IntPtr.Zero) == 0) return sb.ToString(); }
        return k.GetValue("Layout Text") as string;
      }
    } catch { return null; }
  }

  // ───── Avisar a Windows de un cambio de ajustes (tema claro/oscuro) ─────
  [DllImport("user32.dll", CharSet = CharSet.Unicode)]
  static extern IntPtr SendMessageTimeout(IntPtr h, uint msg, UIntPtr w, string l, uint flags, uint timeout, out UIntPtr result);
  public static void Broadcast(string area) {
    System.Threading.ThreadPool.QueueUserWorkItem(delegate {
      UIntPtr r; SendMessageTimeout((IntPtr)0xFFFF, 0x1A, UIntPtr.Zero, area, 2, 500, out r); // WM_SETTINGCHANGE, SMTO_ABORTIFHUNG
    });
  }

  // ───── No molestar (Windows 11): QuietHoursSettings (sin admin) ─────
  [ComImport, Guid("6bff4732-81ec-4ffb-ae67-b6c1bc29631f"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IQuietHoursSettings {
    [PreserveSig] int get_UserSelectedProfile([MarshalAs(UnmanagedType.LPWStr)] out string id);
    [PreserveSig] int put_UserSelectedProfile([MarshalAs(UnmanagedType.LPWStr)] string id);
  }
  static IQuietHoursSettings quiet;
  static IQuietHoursSettings Quiet(bool fresh) {
    if (quiet == null || fresh) quiet = (IQuietHoursSettings)Activator.CreateInstance(Type.GetTypeFromCLSID(new Guid("f53321fa-34f8-4b7f-b9a3-361877cb94cf")));
    return quiet;
  }
  public static string DndProfile() {
    for (int i = 0; i < 2; i++) {
      try { string id; if (Quiet(i > 0).get_UserSelectedProfile(out id) == 0) return id; } catch { }
    }
    return null;
  }
  public static bool DndSet(bool on) {
    string id = on ? "Microsoft.QuietHoursProfile.PriorityOnly" : "Microsoft.QuietHoursProfile.Unrestricted";
    for (int i = 0; i < 2; i++) {
      try { if (Quiet(i > 0).put_UserSelectedProfile(id) == 0) return true; } catch { }
    }
    return false;
  }
  // Perfil activo de verdad (incluye reglas automáticas: juego, pantalla completa…): 0 nada, 1 prioridad, 2 alarmas, -1 desconocido
  [DllImport("ntdll.dll")] static extern int NtQueryWnfStateData(ref ulong name, IntPtr type, IntPtr scope, out uint stamp, byte[] buf, ref uint size);
  public static int DndActive() {
    try {
      ulong n = 0x0D83063EA3BF1C75; // WNF_SHEL_QUIETHOURS_ACTIVE_PROFILE_CHANGED
      var b = new byte[16]; uint sz = 16, st;
      if (NtQueryWnfStateData(ref n, IntPtr.Zero, IntPtr.Zero, out st, b, ref sz) != 0 || sz < 4) return -1;
      return BitConverter.ToInt32(b, 0);
    } catch { return -1; }
  }

  // ───── Modo avión (API de gestión de radios de Windows, la misma del panel rápido) ─────
  [ComImport, Guid("DB3AFBFB-08E6-46C6-AA70-BF9A34C30AB7"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IRadioManager {
    [PreserveSig] int IsRMSupported(out int supported);
    [PreserveSig] int GetUIRadioInstances([MarshalAs(UnmanagedType.IUnknown)] out object o);
    [PreserveSig] int GetSystemRadioState(out int enabled, out int p2, out int reason);
    [PreserveSig] int SetSystemRadioState(int enabled);
  }
  static IRadioManager radio;
  static IRadioManager Radio(bool fresh) {
    if (radio == null || fresh) radio = (IRadioManager)Activator.CreateInstance(Type.GetTypeFromCLSID(new Guid("581333F6-28DB-41BE-BC7A-FF201F12F3F6")));
    return radio;
  }
  public static int Airplane() { // 1 activado, 0 desactivado, -1 no se sabe
    for (int i = 0; i < 2; i++) {
      try { int en, p2, why; if (Radio(i > 0).GetSystemRadioState(out en, out p2, out why) == 0) return en == 0 ? 1 : 0; } catch { }
    }
    try {
      using (var k = Registry.LocalMachine.OpenSubKey(@"SYSTEM\CurrentControlSet\Control\RadioManagement\SystemRadioState")) {
        var o = k == null ? null : k.GetValue("");
        if (o is int) return (int)o != 0 ? 1 : 0;
      }
    } catch { }
    return -1;
  }
  public static bool AirplaneSet(bool on) {
    for (int i = 0; i < 2; i++) {
      try { if (Radio(i > 0).SetSystemRadioState(on ? 0 : 1) == 0) return true; } catch { }
    }
    return false;
  }

  // ───── App en primer plano (para el tiempo de pantalla) ─────
  [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(uint access, bool inherit, uint pid);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool QueryFullProcessImageName(IntPtr h, int flags, StringBuilder sb, ref int size);
  [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
  delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr parent, EnumProc cb, IntPtr l);
  static string ProcPath(uint pid) {
    IntPtr h = OpenProcess(0x1000, false, pid); // PROCESS_QUERY_LIMITED_INFORMATION
    if (h == IntPtr.Zero) return null;
    try { var sb = new StringBuilder(1024); int n = sb.Capacity; return QueryFullProcessImageName(h, 0, sb, ref n) ? sb.ToString() : null; }
    finally { CloseHandle(h); }
  }
  static Dictionary<string, string> descCache = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
  static string Describe(string path) {
    string d;
    if (descCache.TryGetValue(path, out d)) return d;
    d = "";
    try {
      var fi = FileVersionInfo.GetVersionInfo(path);
      d = (fi.FileDescription ?? "").Trim();
      if (d.Length == 0 || d.Length > 48) d = (fi.ProductName ?? "").Trim();
    } catch { }
    if (d.Length == 0 || d.Length > 48) d = System.IO.Path.GetFileNameWithoutExtension(path);
    descCache[path] = d;
    return d;
  }
  // → [nombre, ruta del exe, pid] o null
  public static string[] Foreground() {
    IntPtr h = GetForegroundWindow();
    if (h == IntPtr.Zero) return null;
    uint pid; GetWindowThreadProcessId(h, out pid);
    string path = ProcPath(pid);
    // Apps de la Tienda: la ventana es de ApplicationFrameHost y la app real es una ventana hija
    if (path != null && path.EndsWith("\\ApplicationFrameHost.exe", StringComparison.OrdinalIgnoreCase)) {
      uint outer = pid, inner = 0;
      EnumChildWindows(h, delegate (IntPtr c, IntPtr l) { uint p; GetWindowThreadProcessId(c, out p); if (p != outer) { inner = p; return false; } return true; }, IntPtr.Zero);
      if (inner != 0) { var ip = ProcPath(inner); if (ip != null) { pid = inner; path = ip; } }
    }
    if (path == null) return new string[] { "", "", pid.ToString() };
    return new string[] { Describe(path), path, pid.ToString() };
  }

  // ───── Apps de la Tienda / empaquetadas (carpeta virtual AppsFolder del menú Inicio) ─────
  [ComImport, Guid("43826d1e-e718-42ee-bc55-a1e261c37bfe"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IShellItem {
    [PreserveSig] int BindToHandler(IntPtr pbc, ref Guid bhid, ref Guid riid, [MarshalAs(UnmanagedType.IUnknown)] out object ppv);
    [PreserveSig] int GetParent(out IShellItem ppsi);
    [PreserveSig] int GetDisplayName(uint sigdn, out IntPtr name);
  }
  [ComImport, Guid("70629033-e363-4a28-a567-0db78006e6d7"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IEnumShellItems {
    [PreserveSig] int Next(uint celt, [MarshalAs(UnmanagedType.Interface)] out IShellItem item, out uint fetched);
  }
  [DllImport("shell32.dll")]
  static extern int SHGetKnownFolderItem(ref Guid kfid, int flags, IntPtr token, ref Guid riid, [MarshalAs(UnmanagedType.Interface)] out IShellItem item);
  static string ItemName(IShellItem i, uint sigdn) {
    IntPtr p;
    if (i.GetDisplayName(sigdn, out p) != 0 || p == IntPtr.Zero) return null;
    try { return Marshal.PtrToStringUni(p); } finally { Marshal.FreeCoTaskMem(p); }
  }
  static readonly System.Text.RegularExpressions.Regex Aumid =
    new System.Text.RegularExpressions.Regex(@"^[^\\!]+_[a-z0-9]{13}![^\\]+$", System.Text.RegularExpressions.RegexOptions.IgnoreCase);
  static List<string[]> startApps; static DateTime startAppsAt;
  // → [nombre visible, AUMID] de las apps empaquetadas (las de escritorio ya salen de los .lnk)
  public static List<string[]> StartApps() {
    if (startApps != null && (DateTime.Now - startAppsAt).TotalSeconds < 20) return startApps;
    var r = new List<string[]>();
    Guid kf = new Guid("1e87508d-89c2-42f0-8a7e-645a0f50ca58"), iidItem = typeof(IShellItem).GUID; // FOLDERID_AppsFolder
    IShellItem folder;
    Marshal.ThrowExceptionForHR(SHGetKnownFolderItem(ref kf, 0, IntPtr.Zero, ref iidItem, out folder));
    Guid bhid = new Guid("94f60519-2850-4924-aa5a-d15e84868039"), iidEnum = typeof(IEnumShellItems).GUID; // BHID_EnumItems
    object o;
    Marshal.ThrowExceptionForHR(folder.BindToHandler(IntPtr.Zero, ref bhid, ref iidEnum, out o));
    var en = (IEnumShellItems)o;
    IShellItem it; uint n;
    var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
    while (en.Next(1, out it, out n) == 0 && n == 1 && it != null) {
      try {
        string id = ItemName(it, 0x18001); // SIGDN_PARENTRELATIVEPARSING = AUMID
        if (id == null || !Aumid.IsMatch(id) || !seen.Add(id)) continue;
        string name = ItemName(it, 0); // SIGDN_NORMALDISPLAY
        r.Add(new string[] { string.IsNullOrEmpty(name) ? id : name, id });
      } catch { }
    }
    startApps = r; startAppsAt = DateTime.Now;
    return r;
  }

  // AUMID de un proceso empaquetado (null si es una app de escritorio normal)
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern int GetApplicationUserModelId(IntPtr hProcess, ref uint length, StringBuilder id);
  public static string AppId(uint pid) {
    IntPtr h = OpenProcess(0x1000, false, pid);
    if (h == IntPtr.Zero) return null;
    try { uint len = 512; var sb = new StringBuilder(512); return GetApplicationUserModelId(h, ref len, sb) == 0 ? sb.ToString() : null; }
    catch { return null; }
    finally { CloseHandle(h); }
  }

  // Ventanas de apps UWP: el marco es de ApplicationFrameHost y la app real es una ventana hija
  // (o, si está minimizada, una CoreWindow suelta con el mismo título).
  [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc cb, IntPtr l);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder sb, int max);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder sb, int max);
  [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr h, int attr, out int val, int size);
  static string Cls(IntPtr h) { var sb = new StringBuilder(128); GetClassName(h, sb, 128); return sb.ToString(); }
  static string Txt(IntPtr h) { var sb = new StringBuilder(512); GetWindowText(h, sb, 512); return sb.ToString(); }
  static bool Cloaked(IntPtr h) { int v; try { return DwmGetWindowAttribute(h, 14, out v, 4) == 0 && v != 0; } catch { return false; } } // DWMWA_CLOAKED
  // → [pid de la app, título, ruta del exe, AUMID, hwnd del marco]
  public static List<string[]> Frames() {
    var frames = new List<IntPtr>();
    var cores = new Dictionary<string, uint>();
    EnumWindows(delegate (IntPtr h, IntPtr l) {
      string c = Cls(h);
      if (c == "ApplicationFrameWindow") { if (IsWindowVisible(h) && !Cloaked(h)) frames.Add(h); }
      else if (c == "Windows.UI.Core.CoreWindow") { string t = Txt(h); uint p; GetWindowThreadProcessId(h, out p); if (t.Length > 0 && !cores.ContainsKey(t)) cores[t] = p; }
      return true;
    }, IntPtr.Zero);
    var r = new List<string[]>();
    foreach (var f in frames) {
      string title = Txt(f);
      if (title.Length == 0) continue;
      uint outer; GetWindowThreadProcessId(f, out outer);
      uint inner = 0;
      EnumChildWindows(f, delegate (IntPtr c, IntPtr l) { uint p; GetWindowThreadProcessId(c, out p); if (p != outer) { inner = p; return false; } return true; }, IntPtr.Zero);
      if (inner == 0) cores.TryGetValue(title, out inner);
      if (inner == 0) continue;
      r.Add(new string[] { inner.ToString(), title, ProcPath(inner) ?? "", AppId(inner) ?? "", f.ToInt64().ToString() });
    }
    return r;
  }
  // ───── Ventanas como las de Alt+Tab, cada una con su AUMID propio (apps de Chrome/Edge, marcos UWP…) ─────
  [DllImport("user32.dll", EntryPoint = "GetWindow")] static extern IntPtr GetWin(IntPtr h, uint cmd);
  [DllImport("user32.dll", EntryPoint = "GetWindowLongW")] static extern int GetWinLong(IntPtr h, int idx);
  [DllImport("user32.dll")] static extern bool IsWindow(IntPtr h);
  [DllImport("shell32.dll")] static extern int SHGetPropertyStoreForWindow(IntPtr h, ref Guid iid, [MarshalAs(UnmanagedType.Interface)] out IPropertyStore ps);
  public static string WinAppId(IntPtr h) {
    Guid iid = new Guid("886d8eeb-8cf2-4446-8d02-cdba1dbdcf99");
    IPropertyStore ps = null;
    try { if (SHGetPropertyStoreForWindow(h, ref iid, out ps) != 0 || ps == null) return null; } catch { return null; }
    try {
      var k = new PROPERTYKEY { fmtid = new Guid("9F4C2855-9F79-4B39-A8D0-E1D42DE1D5F3"), pid = 5 }; // PKEY_AppUserModel_ID
      PROPVARIANT v;
      if (ps.GetValue(ref k, out v) != 0) return null;
      try { return v.vt == 31 && v.p != IntPtr.Zero ? Marshal.PtrToStringUni(v.p) : null; } finally { PropVariantClear(ref v); }
    } catch { return null; } finally { Marshal.ReleaseComObject(ps); }
  }
  // → [pid, hwnd, titulo, AUMID de la ventana, clase]  (en orden de primer plano: la mas reciente primero)
  public static List<string[]> AppWindows() {
    var r = new List<string[]>();
    EnumWindows(delegate (IntPtr h, IntPtr l) {
      if (!IsWindowVisible(h) || GetWin(h, 4) != IntPtr.Zero) return true;     // invisible o con duena (dialogos)
      int ex = GetWinLong(h, -20);
      bool appWin = (ex & 0x40000) != 0;                                        // WS_EX_APPWINDOW
      if (!appWin && ((ex & 0x80) != 0 || (ex & 0x08000000) != 0)) return true; // WS_EX_TOOLWINDOW / WS_EX_NOACTIVATE
      if (Cloaked(h)) return true;
      string c = Cls(h);
      if (c == "Progman" || c == "WorkerW" || c == "Shell_TrayWnd" || c == "Shell_SecondaryTrayWnd" || c == "Windows.UI.Core.CoreWindow") return true;
      string t = Txt(h);
      if (t.Length == 0) return true;
      uint p; GetWindowThreadProcessId(h, out p);
      r.Add(new string[] { p.ToString(), h.ToInt64().ToString(), t, WinAppId(h) ?? "", c });
      return true;
    }, IntPtr.Zero);
    return r;
  }
  public static bool IsWin(long h) { return h != 0 && IsWindow(new IntPtr(h)); }
  public static IntPtr FrameOf(uint pid) {
    foreach (var f in Frames()) if (f[0] == pid.ToString()) return new IntPtr(long.Parse(f[4]));
    return IntPtr.Zero;
  }

  // ───── Contadores de red (bytes recibidos/enviados, interfaces activas reales) ─────
  public static long[] Net() {
    long rx = 0, tx = 0;
    foreach (var n in System.Net.NetworkInformation.NetworkInterface.GetAllNetworkInterfaces()) {
      try {
        if (n.OperationalStatus != System.Net.NetworkInformation.OperationalStatus.Up) continue;
        var t = n.NetworkInterfaceType;
        if (t == System.Net.NetworkInformation.NetworkInterfaceType.Loopback || t == System.Net.NetworkInformation.NetworkInterfaceType.Tunnel) continue;
        string d = (n.Description + " " + n.Name).ToLowerInvariant();
        if (d.Contains("hyper-v") || d.Contains("vethernet") || d.Contains("virtualbox") || d.Contains("vmware") || d.Contains("loopback") || d.Contains("pseudo") || d.Contains("wsl")) continue;
        var s = n.GetIPStatistics();
        rx += s.BytesReceived; tx += s.BytesSent;
      } catch { }
    }
    return new long[] { rx, tx };
  }
}
"@

# --- WinRT: lo que suena ahora (Spotify, navegador, etc.) ---
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$script:asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
  $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
})[0]
function Await($op, [Type]$t, [int]$ms = 3000) {
  $task = $script:asTask.MakeGenericMethod($t).Invoke($null, @($op))
  if (-not $task.Wait($ms)) { return $null }
  return $task.Result
}
$null = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType = WindowsRuntime]
$null = [Windows.Storage.Streams.IRandomAccessStreamWithContentType, Windows.Storage.Streams, ContentType = WindowsRuntime]
$script:mgr = $null
$script:lastKey = ''
$script:origTaskbar = $null

function Get-Media([bool]$withThumb) {
  if (-not $script:mgr) {
    $script:mgr = Await ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager])
  }
  if (-not $script:mgr) { return @{ ok = $false } }
  $s = $script:mgr.GetCurrentSession()
  if (-not $s) { return @{ ok = $true; active = $false } }
  $p = Await ($s.TryGetMediaPropertiesAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties])
  $info = $s.GetPlaybackInfo()
  $tl = $s.GetTimelineProperties()
  $r = @{
    ok = $true; active = $true
    title = "$($p.Title)"; artist = "$($p.Artist)"; album = "$($p.AlbumTitle)"
    app = "$($s.SourceAppUserModelId)"
    playing = ($info.PlaybackStatus.ToString() -eq 'Playing')
    position = [math]::Round($tl.Position.TotalSeconds, 1)
    duration = [math]::Round($tl.EndTime.TotalSeconds, 1)
  }
  $key = "$($p.Title)|$($p.Artist)"
  if ($p.Thumbnail -and ($withThumb -or $key -ne $script:lastKey)) {
    try {
      $st = Await ($p.Thumbnail.OpenReadAsync()) ([Windows.Storage.Streams.IRandomAccessStreamWithContentType])
      $ns = [System.IO.WindowsRuntimeStreamExtensions]::AsStreamForRead($st)
      $ms = New-Object System.IO.MemoryStream
      $ns.CopyTo($ms)
      $type = if ($st.ContentType) { $st.ContentType } else { 'image/png' }
      $r.thumb = "data:$type;base64," + [Convert]::ToBase64String($ms.ToArray())
    } catch {}
  }
  $script:lastKey = $key
  return $r
}

# --- Radios (Wi-Fi, Bluetooth) con WinRT; se cargan la primera vez que hacen falta ---
$script:radioInit = $false
function Get-RadioList {
  if (-not $script:radioInit) {
    $null = [Windows.Devices.Radios.Radio, Windows.System.Devices, ContentType = WindowsRuntime]
    $null = [Windows.Devices.Radios.RadioState, Windows.System.Devices, ContentType = WindowsRuntime]
    $null = [Windows.Devices.Radios.RadioAccessStatus, Windows.System.Devices, ContentType = WindowsRuntime]
    $null = Await ([Windows.Devices.Radios.Radio]::RequestAccessAsync()) ([Windows.Devices.Radios.RadioAccessStatus])
    $script:radioInit = $true
  }
  $l = Await ([Windows.Devices.Radios.Radio]::GetRadiosAsync()) ([System.Collections.Generic.IReadOnlyList[Windows.Devices.Radios.Radio]])
  if ($null -eq $l) { return @() }
  return @($l)
}
function Get-RadioKind($list, [string]$kind) {
  $rs = @($list | Where-Object { "$($_.Kind)" -eq $kind })
  if ($rs.Count -eq 0) { return $null }
  return [bool](@($rs | Where-Object { "$($_.State)" -eq 'On' }).Count)
}

# --- Zona Wi-Fi móvil (hotspot) ---
$script:tetherInit = $false
function Get-Tether {
  if (-not $script:tetherInit) {
    $null = [Windows.Networking.Connectivity.NetworkInformation, Windows.Networking.Connectivity, ContentType = WindowsRuntime]
    $null = [Windows.Networking.NetworkOperators.NetworkOperatorTetheringManager, Windows.Networking.NetworkOperators, ContentType = WindowsRuntime]
    $null = [Windows.Networking.NetworkOperators.NetworkOperatorTetheringOperationResult, Windows.Networking.NetworkOperators, ContentType = WindowsRuntime]
    $script:tetherInit = $true
  }
  $p = [Windows.Networking.Connectivity.NetworkInformation]::GetInternetConnectionProfile()
  if (-not $p) { return $null }
  if ("$([Windows.Networking.NetworkOperators.NetworkOperatorTetheringManager]::GetTetheringCapabilityFromConnectionProfile($p))" -ne 'Enabled') { return $null }
  return [Windows.Networking.NetworkOperators.NetworkOperatorTetheringManager]::CreateFromConnectionProfile($p)
}

function Get-Radios {
  $r = @{ wifi = $null; bluetooth = $null; airplane = $null; hotspot = $null }
  try { $l = Get-RadioList; $r.wifi = Get-RadioKind $l 'WiFi'; $r.bluetooth = Get-RadioKind $l 'Bluetooth' } catch {}
  $a = [FaroSys]::Airplane(); if ($a -ge 0) { $r.airplane = ($a -eq 1) }
  try { $tm = Get-Tether; if ($tm) { $r.hotspot = ("$($tm.TetheringOperationalState)" -eq 'On') } } catch {}
  return $r
}

function Set-Radio([string]$kind, [bool]$on) {
  if ($kind -eq 'wifi' -or $kind -eq 'bluetooth') {
    $k = if ($kind -eq 'wifi') { 'WiFi' } else { 'Bluetooth' }
    $rs = @(Get-RadioList | Where-Object { "$($_.Kind)" -eq $k })
    $want = if ($on) { [Windows.Devices.Radios.RadioState]::On } else { [Windows.Devices.Radios.RadioState]::Off }
    if ($rs.Count -eq 0) { return @{ ok = $false; error = 'no hay radio' } }
    foreach ($x in $rs) {
      $st = Await ($x.SetStateAsync($want)) ([Windows.Devices.Radios.RadioAccessStatus]) 5000
      if ("$st" -ne 'Allowed') { return @{ ok = $false; error = "acceso: $st" } }
    }
    return @{ ok = $true }
  }
  if ($kind -eq 'airplane') {
    if ([FaroSys]::AirplaneSet($on)) { return @{ ok = $true } }
    # Plan B: apagar/encender todas las radios (aproximación al modo avión)
    if ($on) { $script:preAirplane = @{} }
    foreach ($x in @(Get-RadioList)) {
      $id = "$($x.Kind)|$($x.Name)"
      if ($on) { $script:preAirplane[$id] = "$($x.State)"; $null = Await ($x.SetStateAsync([Windows.Devices.Radios.RadioState]::Off)) ([Windows.Devices.Radios.RadioAccessStatus]) 5000 }
      elseif (-not $script:preAirplane -or $script:preAirplane[$id] -ne 'Off') { $null = Await ($x.SetStateAsync([Windows.Devices.Radios.RadioState]::On)) ([Windows.Devices.Radios.RadioAccessStatus]) 5000 }
    }
    return @{ ok = $true; approx = $true }
  }
  if ($kind -eq 'hotspot') {
    $tm = Get-Tether
    if (-not $tm) { return @{ ok = $false; error = 'sin zona Wi-Fi' } }
    $op = if ($on) { $tm.StartTetheringAsync() } else { $tm.StopTetheringAsync() }
    $r = Await $op ([Windows.Networking.NetworkOperators.NetworkOperatorTetheringOperationResult]) 12000
    if (-not $r) { return @{ ok = $false; error = 'tiempo agotado' } }
    if ("$($r.Status)" -ne 'Success') { return @{ ok = $false; error = "$($r.Status) $($r.AdditionalErrorMessage)".Trim() } }
    return @{ ok = $true }
  }
  return @{ ok = $false; error = 'tipo desconocido' }
}

# --- Temperatura (zonas térmicas ACPI; sin admin) ---
function Get-Temp {
  $cpu = $null; $best = $null
  try {
    $s = New-Object System.Management.ManagementObjectSearcher('root\cimv2', 'SELECT Name, HighPrecisionTemperature, Temperature FROM Win32_PerfFormattedData_Counters_ThermalZoneInformation')
    foreach ($o in $s.Get()) {
      $k = [double]$o['HighPrecisionTemperature'] / 10
      if (-not $k) { $k = [double]$o['Temperature'] }
      $c = $k - 273.15
      if ($c -lt 5 -or $c -gt 130) { continue }
      if ("$($o['Name'])" -match 'CPU') { $cpu = $c }
      if ($null -eq $best -or $c -gt $best) { $best = $c }
    }
  } catch {}
  if ($null -eq $cpu -and $null -eq $best) {
    try {
      $s = New-Object System.Management.ManagementObjectSearcher('root\wmi', 'SELECT CurrentTemperature FROM MSAcpi_ThermalZoneTemperature')
      foreach ($o in $s.Get()) { $c = [double]$o['CurrentTemperature'] / 10 - 273.15; if ($c -gt 5 -and $c -lt 130 -and ($null -eq $best -or $c -gt $best)) { $best = $c } }
    } catch {}
  }
  $t = if ($null -ne $cpu) { $cpu } else { $best }
  if ($null -eq $t) { return $null }
  return [math]::Round($t, 1)
}

$script:personalize = 'HKEY_CURRENT_USER\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize'
$script:combos = @{
  'win+n' = @(0x5B, 0x4E); 'win+a' = @(0x5B, 0x41); 'win+d' = @(0x5B, 0x44)
  'win+space' = @(0x5B, 0x20); 'win+b' = @(0x5B, 0x42); 'win+tab' = @(0x5B, 0x09)
}
function Add-Audio($res, $a) {
  $res.ok = $a.ok; $res.volume = $a.volume; $res.muted = $a.muted
  $res.device = $a.device; $res.kind = $a.kind; $res.name = $a.name
}
function Mute-Arg([string]$s) { if ($s -eq '1' -or $s -eq 'true') { 1 } elseif ($s -eq '0' -or $s -eq 'false') { 0 } else { -1 } }

# Ventanas abiertas: { pid, name, title, path, aumid? }. Las apps UWP salen con el pid y la ruta
# de la app real (no de ApplicationFrameHost); las empaquetadas llevan su AUMID.
# Ventanas abiertas de verdad (las de Alt+Tab), no "la ventana principal" de cada proceso:
# asi una app con ventanas ocultas (WhatsApp) no se confunde, y cada app de Chrome/Edge sale aparte
function Get-WindowList {
  $frames = @{}; foreach ($f in [FaroSys]::Frames()) { $frames[$f[4]] = $f }
  $procs = @{}
  $list = New-Object System.Collections.ArrayList
  foreach ($w in [FaroSys]::AppWindows()) {
    $procId = [int]$w[0]; $wid = $w[3]
    if ($w[4] -eq 'ApplicationFrameWindow') {
      $f = $frames[$w[1]]; if (-not $f) { continue }
      $procId = [int]$f[0]; if (-not $wid) { $wid = $f[3] }
    }
    $pi = $procs[$procId]
    if (-not $pi) {
      $p = Get-Process -Id $procId -ErrorAction SilentlyContinue
      if (-not $p) { continue }
      $pi = @{ name = $p.ProcessName; path = "$($p.Path)"; app = [FaroSys]::AppId([uint32]$procId) }
      $procs[$procId] = $pi
    }
    $e = @{ pid = $procId; hwnd = [long]$w[1]; name = $pi.name; title = $w[2]; path = $pi.path }
    if ($pi.app) { $e.aumid = $pi.app }
    if ($wid -and $wid -ne $pi.app) { $e.aumid = $wid; $e.wid = $true }
    [void]$list.Add($e)
  }
  return $list
}
# Ventana principal de un proceso; para apps UWP, el marco de ApplicationFrameHost que la contiene
function Get-MainWindow([int]$procId) {
  $p = Get-Process -Id $procId
  if ($p -and $p.MainWindowHandle -ne [IntPtr]::Zero) { return $p.MainWindowHandle }
  return [FaroSys]::FrameOf([uint32]$procId)
}

function Focus-App([string]$name) {
  $procs = Get-Process -Name $name | Where-Object { $_.MainWindowHandle -ne 0 }
  foreach ($p in $procs) { if ([FaroNative]::Focus($p.MainWindowHandle)) { return $true } }
  return $false
}

[Console]::Out.WriteLine('{"ready":true}')
[Console]::Out.Flush()

# --- Wi-Fi (wlanapi) y Bluetooth (CfgMgr32 + Core Audio): se compila la primera vez que se usa ---
$script:netReady = $false
$script:netSrc = @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Security;
using System.Text;

public class FaroWifiNet { public string ssid; public int signal; public bool secure; public int auth; public int cipher; public bool known; public bool connected; public string profile; public bool connectable; }
public class FaroWifiList { public bool ok; public int code; public bool noAdapter; public bool denied; public string iface; public int state; public List<FaroWifiNet> networks = new List<FaroWifiNet>(); }

// Wi-Fi con la API nativa de Windows (wlanapi): no depende del idioma como netsh
public static class FaroWifi {
  [DllImport("wlanapi.dll")] static extern int WlanOpenHandle(uint ver, IntPtr res, out uint neg, out IntPtr h);
  [DllImport("wlanapi.dll")] static extern int WlanCloseHandle(IntPtr h, IntPtr res);
  [DllImport("wlanapi.dll")] static extern int WlanEnumInterfaces(IntPtr h, IntPtr res, out IntPtr list);
  [DllImport("wlanapi.dll")] static extern int WlanScan(IntPtr h, ref Guid g, IntPtr ssid, IntPtr ie, IntPtr res);
  [DllImport("wlanapi.dll")] static extern int WlanGetAvailableNetworkList(IntPtr h, ref Guid g, uint flags, IntPtr res, out IntPtr list);
  [DllImport("wlanapi.dll")] static extern int WlanConnect(IntPtr h, ref Guid g, ref CONN p, IntPtr res);
  [DllImport("wlanapi.dll")] static extern int WlanDisconnect(IntPtr h, ref Guid g, IntPtr res);
  [DllImport("wlanapi.dll", CharSet = CharSet.Unicode)] static extern int WlanSetProfile(IntPtr h, ref Guid g, uint flags, string xml, string sd, bool overwrite, IntPtr res, out uint reason);
  [DllImport("wlanapi.dll", CharSet = CharSet.Unicode)] static extern int WlanDeleteProfile(IntPtr h, ref Guid g, string name, IntPtr res);
  [DllImport("wlanapi.dll")] static extern void WlanFreeMemory(IntPtr p);

  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  struct CONN { public int mode; public string profile; public IntPtr ssid; public IntPtr bssids; public int bssType; public uint flags; }

  static IntPtr Open() { uint neg; IntPtr h; int r = WlanOpenHandle(2, IntPtr.Zero, out neg, out h); if (r != 0) throw new Exception("wlan open " + r); return h; }
  // primera interfaz Wi-Fi (la conectada si hay varias)
  static bool Iface(IntPtr h, out Guid g, out string desc) { int st; return Iface(h, out g, out desc, out st); }
  static bool Iface(IntPtr h, out Guid g, out string desc, out int state) {
    g = Guid.Empty; desc = null; state = 0; IntPtr list;
    if (WlanEnumInterfaces(h, IntPtr.Zero, out list) != 0) return false;
    try {
      int n = Marshal.ReadInt32(list, 0);
      if (n < 1) return false;
      int best = 0;
      for (int i = 0; i < n; i++) if (Marshal.ReadInt32(new IntPtr(list.ToInt64() + 8 + i * 532), 528) == 1) { best = i; break; }
      IntPtr p = new IntPtr(list.ToInt64() + 8 + best * 532);
      byte[] gb = new byte[16]; Marshal.Copy(p, gb, 0, 16); g = new Guid(gb);
      desc = Marshal.PtrToStringUni(new IntPtr(p.ToInt64() + 16));
      state = Marshal.ReadInt32(p, 528);
      return true;
    } finally { WlanFreeMemory(list); }
  }

  public static int Scan() {
    IntPtr h = Open();
    try { Guid g; string d; if (!Iface(h, out g, out d)) return -1; return WlanScan(h, ref g, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero); }
    finally { WlanCloseHandle(h, IntPtr.Zero); }
  }

  public static FaroWifiList List() {
    var res = new FaroWifiList();
    IntPtr h;
    try { h = Open(); } catch { res.noAdapter = true; return res; }
    try {
      Guid g; string d; int st;
      if (!Iface(h, out g, out d, out st)) { res.noAdapter = true; return res; }
      res.iface = d; res.state = st;
      IntPtr list;
      int r = WlanGetAvailableNetworkList(h, ref g, 0, IntPtr.Zero, out list);
      if (r == 5) { res.denied = true; res.code = r; return res; }
      if (r != 0) { res.code = r; return res; }
      var map = new Dictionary<string, FaroWifiNet>();
      try {
        int n = Marshal.ReadInt32(list, 0);
        for (int i = 0; i < n; i++) {
          long b = list.ToInt64() + 8 + (long)i * 628;
          IntPtr p = new IntPtr(b);
          int len = Marshal.ReadInt32(p, 512);
          if (len <= 0 || len > 32) continue;
          byte[] sb = new byte[len]; Marshal.Copy(new IntPtr(b + 516), sb, 0, len);
          string ssid = Encoding.UTF8.GetString(sb).TrimEnd('\0');
          if (ssid.Length == 0) continue;
          int flags = Marshal.ReadInt32(p, 620);
          var x = new FaroWifiNet();
          x.ssid = ssid;
          x.signal = Marshal.ReadInt32(p, 604);
          x.secure = Marshal.ReadInt32(p, 608) != 0;
          x.auth = Marshal.ReadInt32(p, 612);
          x.cipher = Marshal.ReadInt32(p, 616);
          x.connected = (flags & 1) != 0;
          x.known = (flags & 2) != 0;
          x.profile = x.known ? Marshal.PtrToStringUni(p) : null;
          x.connectable = Marshal.ReadInt32(p, 556) != 0;
          FaroWifiNet o;
          if (map.TryGetValue(ssid, out o)) {
            o.connected |= x.connected; o.connectable |= x.connectable;
            if (x.known && !o.known) { o.known = true; o.profile = x.profile; }
            if (x.signal > o.signal) o.signal = x.signal;
          } else map[ssid] = x;
        }
      } finally { WlanFreeMemory(list); }
      res.networks.AddRange(map.Values);
      res.networks.Sort((a, c) => a.connected != c.connected ? (a.connected ? -1 : 1) : c.signal - a.signal);
      res.ok = true;
      return res;
    } finally { WlanCloseHandle(h, IntPtr.Zero); }
  }

  public static int ConnectProfile(string profile) {
    IntPtr h = Open();
    try {
      Guid g; string d; if (!Iface(h, out g, out d)) return -1;
      var c = new CONN(); c.mode = 0; c.profile = profile; c.bssType = 1;
      return WlanConnect(h, ref g, ref c, IntPtr.Zero);
    } finally { WlanCloseHandle(h, IntPtr.Zero); }
  }
  public static int Disconnect() {
    IntPtr h = Open();
    try { Guid g; string d; if (!Iface(h, out g, out d)) return -1; return WlanDisconnect(h, ref g, IntPtr.Zero); }
    finally { WlanCloseHandle(h, IntPtr.Zero); }
  }
  // Perfil nuevo (para todos los usuarios; si Windows no deja, solo para este usuario)
  public static int AddProfile(string xml) {
    IntPtr h = Open();
    try {
      Guid g; string d; if (!Iface(h, out g, out d)) return -1;
      uint reason;
      int r = WlanSetProfile(h, ref g, 0, xml, null, true, IntPtr.Zero, out reason);
      if (r == 5) r = WlanSetProfile(h, ref g, 2, xml, null, true, IntPtr.Zero, out reason);
      return r;
    } finally { WlanCloseHandle(h, IntPtr.Zero); }
  }
  public static int DeleteProfile(string name) {
    IntPtr h = Open();
    try { Guid g; string d; if (!Iface(h, out g, out d)) return -1; return WlanDeleteProfile(h, ref g, name, IntPtr.Zero); }
    finally { WlanCloseHandle(h, IntPtr.Zero); }
  }
  // XML de perfil para redes abiertas, WPA/WPA2/WPA3 personal y OWE. null = tipo no admitido (empresa, WEP?)
  public static string ProfileXml(string ssid, int auth, int cipher, string key) {
    string a, e; bool needKey = true;
    switch (auth) {
      case 1: if (cipher != 0) return null; a = "open"; e = "none"; needKey = false; break;
      case 4: a = "WPAPSK"; e = cipher == 2 ? "TKIP" : "AES"; break;
      case 7: a = "WPA2PSK"; e = cipher == 2 ? "TKIP" : "AES"; break;
      case 9: a = "WPA3SAE"; e = "AES"; break;
      case 10: a = "OWE"; e = "AES"; needKey = false; break;
      default: return null;
    }
    if (needKey && string.IsNullOrEmpty(key)) return null;
    var hex = new StringBuilder();
    foreach (byte bt in Encoding.UTF8.GetBytes(ssid)) hex.Append(bt.ToString("X2"));
    string name = SecurityElement.Escape(ssid);
    return "<?xml version=\"1.0\"?><WLANProfile xmlns=\"http://www.microsoft.com/networking/WLAN/profile/v1\"><name>" + name +
      "</name><SSIDConfig><SSID><hex>" + hex + "</hex><name>" + name + "</name></SSID></SSIDConfig><connectionType>ESS</connectionType>" +
      "<connectionMode>auto</connectionMode><MSM><security><authEncryption><authentication>" + a + "</authentication><encryption>" + e +
      "</encryption><useOneX>false</useOneX></authEncryption>" +
      (needKey ? "<sharedKey><keyType>passPhrase</keyType><protected>false</protected><keyMaterial>" + SecurityElement.Escape(key) + "</keyMaterial></sharedKey>" : "") +
      "</security></MSM></WLANProfile>";
  }
}

public class FaroBtDev { public string name; public string container; public bool connected; public int cod; public bool le; }

// Bluetooth: dispositivos emparejados (lista rapida con CfgMgr32) y conectar/desconectar
// auriculares y altavoces ya emparejados (lo mismo que hace Windows en Configuracion rapida)
public static class FaroBt {
  [DllImport("cfgmgr32.dll", CharSet = CharSet.Unicode)] static extern int CM_Get_Device_ID_List_SizeW(out int len, string filter, int flags);
  [DllImport("cfgmgr32.dll", CharSet = CharSet.Unicode)] static extern int CM_Get_Device_ID_ListW(string filter, char[] buf, int len, int flags);
  [DllImport("cfgmgr32.dll", CharSet = CharSet.Unicode)] static extern int CM_Locate_DevNodeW(out int inst, string id, int flags);
  [DllImport("cfgmgr32.dll")] static extern int CM_Get_DevNode_PropertyW(int inst, ref DEVPROPKEY key, out int type, byte[] buf, ref int size, int flags);
  [StructLayout(LayoutKind.Sequential)] struct DEVPROPKEY { public Guid fmtid; public int pid; }
  static byte[] DevProp(int inst, string g, int pid) {
    var k = new DEVPROPKEY { fmtid = new Guid(g), pid = pid }; int type, size = 0;
    CM_Get_DevNode_PropertyW(inst, ref k, out type, null, ref size, 0);
    if (size <= 0 || size > 4096) return null;
    var buf = new byte[size];
    return CM_Get_DevNode_PropertyW(inst, ref k, out type, buf, ref size, 0) == 0 ? buf : null;
  }
  static string DevStr(int inst, string g, int pid) { var b = DevProp(inst, g, pid); return b == null ? null : Encoding.Unicode.GetString(b).TrimEnd('\0'); }
  public static FaroBtDev[] Devices() {
    var map = new Dictionary<string, FaroBtDev>(StringComparer.OrdinalIgnoreCase);
    var order = new List<string>();
    foreach (string en in new[] { "BTHENUM", "BTHLE" }) {
      int len; if (CM_Get_Device_ID_List_SizeW(out len, en, 0x101) != 0 || len <= 1) continue; // por enumerador, solo presentes
      var buf = new char[len];
      if (CM_Get_Device_ID_ListW(en, buf, len, 0x101) != 0) continue;
      foreach (string id in new string(buf).Split(new[] { '\0' }, StringSplitOptions.RemoveEmptyEntries)) {
        if (!id.StartsWith(en + "\\DEV_", StringComparison.OrdinalIgnoreCase)) continue; // el dispositivo, no sus servicios
        int inst; if (CM_Locate_DevNodeW(out inst, id, 0) != 0) continue;
        var d = new FaroBtDev();
        d.name = DevStr(inst, "a45c254e-df1c-4efd-8020-67d146a850e0", 14) ?? DevStr(inst, "b725f130-47ef-101a-a5f1-02608c9eebac", 10); // FriendlyName / Name
        if (string.IsNullOrEmpty(d.name)) continue;
        var cb = DevProp(inst, "8c7ed206-3f8a-4827-b3ab-ae9e1faefc6c", 2);                       // ContainerId
        d.container = cb != null && cb.Length == 16 ? new Guid(cb).ToString() : null;
        var on = DevProp(inst, "83da6326-97a6-4088-9453-a1923f573b29", 15);                     // conectado
        d.connected = on != null && on.Length > 0 && on[0] != 0;
        var cod = DevProp(inst, "2bd67d8b-8beb-48d5-87e0-6cda3428040a", 10);                    // ClassOfDevice
        d.cod = cod != null && cod.Length >= 4 ? BitConverter.ToInt32(cod, 0) : 0;
        d.le = en == "BTHLE";
        string key = d.container ?? d.name;
        FaroBtDev o;
        if (map.TryGetValue(key, out o)) { o.connected |= d.connected; if (o.cod == 0) o.cod = d.cod; if (o.le && !d.le) { o.le = false; o.name = d.name; } }
        else { map[key] = d; order.Add(key); }
      }
    }
    var res = new List<FaroBtDev>(); foreach (var k in order) res.Add(map[k]);
    return res.ToArray();
  }

  [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class MMDeviceEnumerator { }
  [ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IMMDeviceEnumerator {
    [PreserveSig] int EnumAudioEndpoints(int flow, int mask, out IMMDeviceCollection devices);
    [PreserveSig] int GetDefaultAudioEndpoint(int flow, int role, out IMMDevice dev);
    [PreserveSig] int GetDevice([MarshalAs(UnmanagedType.LPWStr)] string id, out IMMDevice dev);
  }
  [ComImport, Guid("0BD7A1BE-7A1A-44DB-8397-CC5392387B5E"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IMMDeviceCollection {
    [PreserveSig] int GetCount(out int n);
    [PreserveSig] int Item(int i, out IMMDevice dev);
  }
  [ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IMMDevice {
    [PreserveSig] int Activate(ref Guid iid, int ctx, IntPtr prm, [MarshalAs(UnmanagedType.IUnknown)] out object o);
    [PreserveSig] int OpenPropertyStore(int access, out IPropertyStore store);
    [PreserveSig] int GetId([MarshalAs(UnmanagedType.LPWStr)] out string id);
    [PreserveSig] int GetState(out int state);
  }
  [ComImport, Guid("886d8eeb-8cf2-4446-8d02-cdba1dbdcf99"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IPropertyStore {
    [PreserveSig] int GetCount(out int n);
    [PreserveSig] int GetAt(int i, out PROPERTYKEY k);
    [PreserveSig] int GetValue(ref PROPERTYKEY k, out PROPVARIANT v);
  }
  [ComImport, Guid("2A07407E-6497-4A18-9787-32F79BD0D98F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IDeviceTopology {
    [PreserveSig] int GetConnectorCount(out int n);
    [PreserveSig] int GetConnector(int i, out IConnector c);
  }
  [ComImport, Guid("9c2c4058-23f5-41de-877a-df3af236a09e"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IConnector {
    [PreserveSig] int GetType(out int t);
    [PreserveSig] int GetDataFlow(out int f);
    [PreserveSig] int ConnectTo(IntPtr other);
    [PreserveSig] int Disconnect();
    [PreserveSig] int IsConnected([MarshalAs(UnmanagedType.Bool)] out bool on);
    [PreserveSig] int GetConnectedTo(out IntPtr other);
    [PreserveSig] int GetConnectorIdConnectedTo([MarshalAs(UnmanagedType.LPWStr)] out string id);
    [PreserveSig] int GetDeviceIdConnectedTo([MarshalAs(UnmanagedType.LPWStr)] out string id);
  }
  [ComImport, Guid("28F54685-06FD-11D2-B27A-00A0C9223196"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IKsControl {
    [PreserveSig] int KsProperty(ref KSPROPERTY p, int len, IntPtr data, int dataLen, out int ret);
  }
  [StructLayout(LayoutKind.Sequential)] struct KSPROPERTY { public Guid Set; public int Id; public int Flags; }
  [StructLayout(LayoutKind.Sequential)] struct PROPERTYKEY { public Guid fmtid; public int pid; }
  [StructLayout(LayoutKind.Sequential)] struct PROPVARIANT { public ushort vt, r1, r2, r3; public IntPtr p, p2; }
  [DllImport("ole32.dll")] static extern int PropVariantClear(ref PROPVARIANT v);

  static readonly Guid BtAudio = new Guid("7FA06C40-B8F6-4C7E-8556-E8C33A12E54D"); // KSPROPSETID_BtAudio
  static readonly Guid IidTopology = new Guid("2A07407E-6497-4A18-9787-32F79BD0D98F");
  static readonly Guid IidKs = new Guid("28F54685-06FD-11D2-B27A-00A0C9223196");

  static Guid Container(IMMDevice d) {
    IPropertyStore ps;
    if (d.OpenPropertyStore(0, out ps) != 0 || ps == null) return Guid.Empty;
    var k = new PROPERTYKEY { fmtid = new Guid("8c7ed206-3f8a-4827-b3ab-ae9e1faefc6c"), pid = 2 }; // PKEY_Device_ContainerId
    PROPVARIANT v;
    if (ps.GetValue(ref k, out v) != 0) return Guid.Empty;
    try { return v.vt == 72 && v.p != IntPtr.Zero ? (Guid)Marshal.PtrToStructure(v.p, typeof(Guid)) : Guid.Empty; }
    finally { PropVariantClear(ref v); }
  }
  static List<IMMDevice> Endpoints(IMMDeviceEnumerator en) {
    var l = new List<IMMDevice>();
    IMMDeviceCollection col;
    if (en.EnumAudioEndpoints(2, 0xF, out col) != 0 || col == null) return l; // todas las salidas y entradas, en cualquier estado
    int n; col.GetCount(out n);
    for (int i = 0; i < n; i++) { IMMDevice d; if (col.Item(i, out d) == 0 && d != null) l.Add(d); }
    return l;
  }
  // Contenedores (dispositivos fisicos) que tienen salida o entrada de audio
  public static string[] AudioContainers() {
    var en = (IMMDeviceEnumerator)(new MMDeviceEnumerator());
    var s = new HashSet<string>();
    foreach (var d in Endpoints(en)) { Guid c = Container(d); if (c != Guid.Empty) s.Add(c.ToString()); }
    return new List<string>(s).ToArray();
  }
  // Pide al driver Bluetooth que conecte (true) o desconecte (false) el audio de ese dispositivo.
  // Devuelve cuantos filtros respondieron bien; -1 si no tiene audio.
  public static int OneShot(string container, bool connect) { return OneShot(container, connect, false); }
  public static int OneShot(string container, bool connect, bool dry) {
    Guid target = new Guid(container);
    var en = (IMMDeviceEnumerator)(new MMDeviceEnumerator());
    var seen = new HashSet<string>();
    int ok = 0, found = 0;
    foreach (var d in Endpoints(en)) {
      if (Container(d) != target) continue;
      found++;
      object o; Guid iid = IidTopology;
      if (d.Activate(ref iid, 23, IntPtr.Zero, out o) != 0 || o == null) continue;
      var topo = (IDeviceTopology)o;
      int nc; if (topo.GetConnectorCount(out nc) != 0) continue;
      for (int i = 0; i < nc; i++) {
        IConnector c; if (topo.GetConnector(i, out c) != 0 || c == null) continue;
        string ksId; if (c.GetDeviceIdConnectedTo(out ksId) != 0 || string.IsNullOrEmpty(ksId) || !seen.Add(ksId)) continue;
        IMMDevice ks; if (en.GetDevice(ksId, out ks) != 0 || ks == null) continue;
        object ko; Guid kiid = IidKs;
        if (ks.Activate(ref kiid, 23, IntPtr.Zero, out ko) != 0 || ko == null) continue;
        if (dry) { ok++; continue; }
        var p = new KSPROPERTY { Set = BtAudio, Id = connect ? 0 : 1, Flags = 1 }; // ONESHOT_RECONNECT / ONESHOT_DISCONNECT, GET
        int ret;
        if (((IKsControl)ko).KsProperty(ref p, Marshal.SizeOf(typeof(KSPROPERTY)), IntPtr.Zero, 0, out ret) == 0) ok++;
      }
    }
    return found == 0 ? -1 : ok;
  }
}
'@
function Use-Net { if (-not $script:netReady) { Add-Type -TypeDefinition $script:netSrc; $script:netReady = $true } }
function Get-WifiList {
  Use-Net
  $l = [FaroWifi]::List()
  $nets = @($l.networks | ForEach-Object { @{ ssid = $_.ssid; signal = $_.signal; secure = $_.secure; auth = $_.auth; known = $_.known; connected = $_.connected } })
  return @{ ok = $l.ok; denied = $l.denied; noAdapter = $l.noAdapter; code = $l.code; iface = $l.iface; state = $l.state; networks = $nets }
}
function Connect-Wifi([string]$json) {
  Use-Net
  $a = $json | ConvertFrom-Json
  $pw = [string]$a.password
  $l = [FaroWifi]::List()
  if (-not $l.ok) { return @{ ok = $false; error = 'wifi' } }
  $n = @($l.networks | Where-Object { $_.ssid -ceq [string]$a.ssid })[0]
  if (-not $n) { return @{ ok = $false; error = 'notfound' } }
  if ($n.known -and -not $pw) { $r = [FaroWifi]::ConnectProfile($n.profile); return @{ ok = ($r -eq 0); code = $r; created = $false } }
  $xml = [FaroWifi]::ProfileXml($n.ssid, $n.auth, $n.cipher, $pw)
  if (-not $xml) {
    if (-not $pw -and (4, 7, 9) -contains $n.auth) { return @{ ok = $false; needPassword = $true } }
    return @{ ok = $false; unsupported = $true }
  }
  $r = [FaroWifi]::AddProfile($xml)
  if ($r -ne 0) { return @{ ok = $false; code = $r; error = 'profile' } }
  $r = [FaroWifi]::ConnectProfile($n.ssid)
  return @{ ok = ($r -eq 0); code = $r; created = (-not $n.known) }
}
function Get-BtList {
  Use-Net
  $audio = @{}; foreach ($c in [FaroBt]::AudioContainers()) { $audio[$c.ToLower()] = $true }
  $devs = @([FaroBt]::Devices() | ForEach-Object {
    @{ name = $_.name; container = $_.container; connected = $_.connected; cod = $_.cod; le = $_.le; audio = [bool]($_.container -and $audio[$_.container.ToLower()]) }
  })
  return @{ ok = $true; devices = $devs }
}

while ($true) {
  $line = [Console]::In.ReadLine()
  if ($null -eq $line) { break }
  try { $m = $line | ConvertFrom-Json } catch { continue }
  $res = @{ id = $m.id; ok = $true }
  try {
    switch ($m.cmd) {
      'focus'        { $res.ok = [bool](Focus-App $m.arg) }
      'focus-hwnd'   { $res.ok = ([FaroSys]::IsWin([long]$m.arg) -and [FaroNative]::Focus([IntPtr][long]$m.arg)) }
      'close-hwnd'   { $res.ok = [FaroSys]::IsWin([long]$m.arg); if ($res.ok) { [void][FaroNative]::PostMessage([IntPtr][long]$m.arg, 0x10, [IntPtr]::Zero, [IntPtr]::Zero) } }
      'focus-pid'    { $h = Get-MainWindow ([int]$m.arg); $res.ok = ($h -ne [IntPtr]::Zero -and [FaroNative]::Focus($h)) }
      'close-pid'    { $h = Get-MainWindow ([int]$m.arg); if ($h -ne [IntPtr]::Zero) { [void][FaroNative]::PostMessage($h, 0x10, [IntPtr]::Zero, [IntPtr]::Zero) } else { $res.ok = $false } }
      'icon'         { $res.url = [FaroIcons]::Get([string]$m.arg); $res.ok = [bool]$res.url }
      # ventana en primer plano: su hwnd y, si no es la de arg (ya capturada hace poco), su miniatura
      'thumb-fg'     { $fg = [FaroThumbs]::Fg(); $res.hwnd = $fg; if ($fg -ne 0 -and "$fg" -ne "$($m.arg)") { $u = [FaroThumbs]::Get($fg, 480, 300, $true); if ($u) { $res.url = $u } } }
      'thumbs'       { $res.map = @{}; foreach ($hw in ([string]$m.arg).Split(',')) { $n = 0L; if ([long]::TryParse($hw, [ref]$n) -and $n -ne 0) { $u = [FaroThumbs]::Get($n, 480, 300); if ($u) { $res.map["$n"] = $u } } } }
      'fullscreen'   { $res.full = [FaroNative]::ForegroundFullscreen([int]$m.arg) }
      'windows'      { $res.list = @(Get-WindowList) }
      'startapps'    { $res.list = @(foreach ($a in [FaroSys]::StartApps()) { @{ name = $a[0]; appId = $a[1] } }) }
      'key'          { [FaroNative]::Key([byte]$m.arg) }
      'media'        { $r = Get-Media ($m.arg -eq 'thumb'); foreach ($k in $r.Keys) { $res[$k] = $r[$k] } }
      'taskbar-get'  { $res.state = [FaroNative]::GetTaskbarState() }
      'taskbar-hide' { if ($null -eq $script:origTaskbar) { $script:origTaskbar = if ($m.arg -ne '') { [int]$m.arg } else { [FaroNative]::GetTaskbarState() } }; [FaroNative]::SetTaskbarState(1); Start-Sleep -Milliseconds 150; [FaroNative]::ShowTaskbar($false) }
      'taskbar-show' { [FaroNative]::SetTaskbarState([int]$m.arg); [FaroNative]::ShowTaskbar($true); $script:origTaskbar = $null }
      'taskbar-peek' { $res.peeking = [FaroNative]::Peek($m.arg -eq '1') }
      # audio: 0 = salida (altavoces/auriculares), 1 = entrada (micrófono)
      'audio-get'    { Add-Audio $res ([FaroSys]::Audio(0)) }
      'audio-set'    { Add-Audio $res ([FaroSys]::SetVolume(0, [double]$m.arg)) }
      'audio-mute'   { Add-Audio $res ([FaroSys]::SetMute(0, (Mute-Arg $m.arg))) }
      'mic-get'      { Add-Audio $res ([FaroSys]::Audio(1)) }
      'mic-mute'     { Add-Audio $res ([FaroSys]::SetMute(1, (Mute-Arg $m.arg))) }
      'wifi-list'    { $w = Get-WifiList; foreach ($k in $w.Keys) { $res[$k] = $w[$k] } }
      'wifi-scan'    { Use-Net; $res.code = [FaroWifi]::Scan(); $res.ok = ($res.code -eq 0) }
      'wifi-connect' { $w = Connect-Wifi $m.arg; foreach ($k in $w.Keys) { $res[$k] = $w[$k] } }
      'wifi-disconnect' { Use-Net; $res.code = [FaroWifi]::Disconnect(); $res.ok = ($res.code -eq 0) }
      'wifi-forget'  { Use-Net; $res.code = [FaroWifi]::DeleteProfile([string]$m.arg); $res.ok = ($res.code -eq 0) }
      'bt-list'      { $b = Get-BtList; foreach ($k in $b.Keys) { $res[$k] = $b[$k] } }
      'bt-connect'   { Use-Net; $p = ([string]$m.arg).Split(':'); $res.n = [FaroBt]::OneShot($p[0], $p[1] -eq '1'); $res.ok = ($res.n -gt 0) }
      'radios-get'   { $r = Get-Radios; foreach ($k in $r.Keys) { $res[$k] = $r[$k] } }
      'radios-set'   { $p = "$($m.arg)".Split(':'); $r = Set-Radio $p[0] ($p[1] -eq '1'); foreach ($k in $r.Keys) { $res[$k] = $r[$k] } }
      'brightness-get' {
        $b = @(Get-WmiObject -Namespace root/wmi -Class WmiMonitorBrightness)[0]
        if ($b) { $res.value = [int]$b.CurrentBrightness } else { $res.ok = $false; $res.error = 'sin control de brillo' }
      }
      'brightness-set' {
        $mm = @(Get-WmiObject -Namespace root/wmi -Class WmiMonitorBrightnessMethods)[0]
        if ($mm) { $v = [byte][math]::Max(0, [math]::Min(100, [int][double]$m.arg)); $null = $mm.WmiSetBrightness([uint32]1, $v); $res.value = [int]$v }
        else { $res.ok = $false; $res.error = 'sin control de brillo' }
      }
      'lang-get'     { $l = [FaroSys]::Lang(); $res.code = $l[0]; $res.name = $l[1]; $res.code3 = $l[2]; $res.tag = $l[3]; $res.layout = $l[4] }
      'keys'         { $c = $script:combos["$($m.arg)".ToLower()]; if ($c) { [FaroSys]::Combo([byte[]]$c) } else { $res.ok = $false; $res.error = 'combinacion no permitida' } }
      'theme-get'    {
        $a = [Microsoft.Win32.Registry]::GetValue($script:personalize, 'AppsUseLightTheme', 1)
        $s = [Microsoft.Win32.Registry]::GetValue($script:personalize, 'SystemUsesLightTheme', 1)
        $res.light = ($a -ne 0); $res.system = ($s -ne 0)
      }
      'theme-set'    {
        $v = if ($m.arg -eq '1' -or $m.arg -eq 'true') { 1 } else { 0 }
        [Microsoft.Win32.Registry]::SetValue($script:personalize, 'AppsUseLightTheme', $v, [Microsoft.Win32.RegistryValueKind]::DWord)
        [Microsoft.Win32.Registry]::SetValue($script:personalize, 'SystemUsesLightTheme', $v, [Microsoft.Win32.RegistryValueKind]::DWord)
        [FaroSys]::Broadcast('ImmersiveColorSet')
        $res.light = ($v -eq 1); $res.system = ($v -eq 1)
      }
      'dnd-get'      {
        $p = [FaroSys]::DndProfile(); $act = [FaroSys]::DndActive()
        if ($null -eq $p -and $act -lt 0) { $res.ok = $false; $res.error = 'no disponible' }
        else { $res.profile = $p; $res.active = ($act -gt 0); $res.on = (($p -and $p -notmatch 'Unrestricted') -or $act -gt 0) }
      }
      'dnd-set'      {
        $on = ($m.arg -eq '1' -or $m.arg -eq 'true')
        $res.ok = [FaroSys]::DndSet($on)
        if ($res.ok) { Start-Sleep -Milliseconds 150; $p = [FaroSys]::DndProfile(); $act = [FaroSys]::DndActive(); $res.profile = $p; $res.active = ($act -gt 0); $res.on = (($p -and $p -notmatch 'Unrestricted') -or $act -gt 0) }
      }
      'net'          { $n = [FaroSys]::Net(); $res.rx = $n[0]; $res.tx = $n[1] }
      'temp'         { $res.celsius = Get-Temp }
      'fg'           { $f = [FaroSys]::Foreground(); if ($f) { $res.name = $f[0]; $res.path = $f[1]; $res.pid = [int]$f[2] } else { $res.ok = $false } }
      default        { $res.ok = $false; $res.error = 'orden desconocida' }
    }
  } catch { $res.ok = $false; $res.error = "$($_.Exception.Message)" }
  [Console]::Out.WriteLine(($res | ConvertTo-Json -Compress -Depth 3))
  [Console]::Out.Flush()
}

# Si Faro se cierra de golpe (stdin cerrado), devolvemos la barra de tareas de Windows
if ($null -ne $script:origTaskbar) {
  [FaroNative]::ShowTaskbar($true)
  [FaroNative]::SetTaskbarState($script:origTaskbar)
  # por si el hilo vigilante estaba a mitad de una vuelta: repetir tras su intervalo
  Start-Sleep -Milliseconds 1000
  [FaroNative]::ShowTaskbar($true)
  [FaroNative]::SetTaskbarState($script:origTaskbar)
}
