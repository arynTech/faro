// Faro - guardian (JScript, lo ejecuta wscript.exe, que no necesita consola).
// Espera a que el proceso de Faro termine y entonces lanza guard.ps1, que
// devuelve la barra de tareas si Faro se cerro de golpe.
// Uso: wscript //B //Nologo guard.js <pid> <config.json> <guard.ps1>
var args = WScript.Arguments;
var pid = parseInt(args(0), 10), cfg = args(1), ps1 = args(2);
var wmi = GetObject("winmgmts:\\\\.\\root\\cimv2");
function alive() {
  try { return wmi.ExecQuery("SELECT ProcessId FROM Win32_Process WHERE ProcessId=" + pid).Count > 0; }
  catch (e) { return false; }
}
while (alive()) WScript.Sleep(1500);
var sh = new ActiveXObject("WScript.Shell");
sh.Run('powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "' + ps1 + '" -ParentPid 0 -ConfigPath "' + cfg + '"', 0, true);
