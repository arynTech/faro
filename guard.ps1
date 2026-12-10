# Faro - guardian: espera a que Faro se cierre y, si se cerro de golpe
# (sin devolver la barra de tareas), la devuelve. No usa stdin/stdout.
param([int]$ParentPid, [string]$ConfigPath)
$ErrorActionPreference = 'SilentlyContinue'
$log = Join-Path $env:TEMP 'faro-guard.log'
function Log($t) { try { Add-Content -Path $log -Value ("{0:HH:mm:ss} [{1}] {2}" -f (Get-Date), $ParentPid, $t) } catch { } }
Log 'inicio'
if ($ParentPid -gt 0) { try { (Get-Process -Id $ParentPid).WaitForExit() } catch { } }
Log 'Faro ha terminado'
Start-Sleep -Milliseconds 800
$orig = $null
try { $orig = (Get-Content -Raw -Encoding UTF8 $ConfigPath | ConvertFrom-Json).taskbarOriginalState } catch { }
Log ("estado guardado: " + $orig)
if ($null -eq $orig) { exit }   # cierre normal: Faro ya la devolvio
Add-Type -TypeDefinition @"
using System; using System.Runtime.InteropServices;
public static class FaroGuard {
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int l, t, r, b; }
  [StructLayout(LayoutKind.Sequential)] public struct APPBARDATA { public int cbSize; public IntPtr hWnd; public uint m; public uint e; public RECT rc; public IntPtr lParam; }
  [DllImport("shell32.dll")] static extern UIntPtr SHAppBarMessage(uint msg, ref APPBARDATA d);
  [DllImport("user32.dll")] static extern IntPtr FindWindow(string c, string n);
  [DllImport("user32.dll")] static extern IntPtr FindWindowEx(IntPtr p, IntPtr a, string c, string n);
  [DllImport("user32.dll")] static extern int SetWindowRgn(IntPtr h, IntPtr r, bool redraw);
  [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h, int c);
  public static void Restore(int state) {
    var m = FindWindow("Shell_TrayWnd", null);
    SetWindowRgn(m, IntPtr.Zero, true); ShowWindow(m, 5);
    IntPtr s = IntPtr.Zero;
    while ((s = FindWindowEx(IntPtr.Zero, s, "Shell_SecondaryTrayWnd", null)) != IntPtr.Zero) { SetWindowRgn(s, IntPtr.Zero, true); ShowWindow(s, 5); }
    var d = new APPBARDATA(); d.cbSize = Marshal.SizeOf(d); d.hWnd = m; d.lParam = (IntPtr)state;
    SHAppBarMessage(10, ref d);
  }
}
"@
[FaroGuard]::Restore([int]$orig)
Log 'barra de tareas devuelta'
