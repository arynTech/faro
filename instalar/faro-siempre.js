// Faro - siempre activo (JScript, lo ejecuta wscript.exe sin ventana).
// Lo abre la tarea programada "Faro" al iniciar sesion (ver instalar.ps1) y vive junto a Faro.exe.
// Cada 5 s: si Faro no esta abierto y no lo cerraste tu (archivo "detenido"), lo vuelve a abrir.
var sh = new ActiveXObject("WScript.Shell");
var fso = new ActiveXObject("Scripting.FileSystemObject");
var dir = fso.GetParentFolderName(WScript.ScriptFullName);
var exe = dir + "\\Faro.exe";
var data = sh.ExpandEnvironmentStrings("%APPDATA%") + "\\faro-dock";
var flag = data + "\\detenido";
var wmi = GetObject("winmgmts:\\\\.\\root\\cimv2");
var query = "SELECT ProcessId FROM Win32_Process WHERE Name='Faro.exe' AND ExecutablePath='" + exe.replace(/\\/g, "\\\\") + "'";

function running() {
  try { return wmi.ExecQuery(query).Count > 0; } catch (e) { return true; }   // ante la duda, no abrir otro
}
// "Iniciar con Windows" desactivado en Ajustes: al iniciar sesion no se abre (si lo abres tu, si se vigila)
function autostartOff() {
  try {
    var f = fso.OpenTextFile(data + "\\config.json", 1);
    var t = f.ReadAll(); f.Close();
    return /"autostart"\s*:\s*false/.test(t);
  } catch (e) { return false; }
}

// Sesion nueva: lo que se cerro en la anterior no cuenta
try { if (fso.FileExists(flag)) fso.DeleteFile(flag, true); } catch (e) {}
if (autostartOff()) { try { if (fso.FolderExists(data)) fso.CreateTextFile(flag, true).Close(); } catch (e) {} }

var starts = [];
while (true) {
  if (!fso.FileExists(flag) && fso.FileExists(exe) && !running()) {
    var now = new Date().getTime();
    while (starts.length && now - starts[0] > 600000) starts.shift();
    // si se cierra una y otra vez (fallo al arrancar), como mucho 5 intentos cada 10 minutos
    if (starts.length < 5) {
      starts.push(now);
      sh.Run('"' + exe + '" --background', 1, false);
      WScript.Sleep(15000);
      continue;
    }
  }
  WScript.Sleep(5000);
}
