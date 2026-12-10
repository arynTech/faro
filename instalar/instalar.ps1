# Faro - instalar o actualizar en este PC y dejarlo "siempre activo".
# Uso, desde la carpeta del proyecto y despues de "npm run dist":
#   powershell -NoProfile -ExecutionPolicy Bypass -File instalar\instalar.ps1
# Que hace:
#   1. Cierra el Faro instalado (como si pulsaras Salir, devolviendo la barra de tareas)
#   2. Copia la app a %LOCALAPPDATA%\Programs\Faro
#   3. Anade Faro al menu Inicio
#   4. Crea la tarea programada "Faro": al iniciar sesion abre faro-siempre.js, que reabre Faro si se cierra sin querer
#   5. Lo abre
# Tus ajustes (%APPDATA%\faro-dock) no se tocan.
param([string]$Origen = (Join-Path $PSScriptRoot '..\dist\win-unpacked'))
$ErrorActionPreference = 'Stop'
$destino = Join-Path $env:LOCALAPPDATA 'Programs\Faro'
$exe = Join-Path $destino 'Faro.exe'
$Origen = (Resolve-Path $Origen).Path
if (-not (Test-Path (Join-Path $Origen 'Faro.exe'))) { throw "No encuentro Faro.exe en $Origen. Ejecuta antes: npm run dist" }

function Get-FaroProcs { @(Get-CimInstance Win32_Process -Filter "Name='Faro.exe'" | Where-Object { $_.ExecutablePath -eq $exe }) }
function Get-Procs([string]$name, [string]$like) { @(Get-CimInstance Win32_Process -Filter "Name='$name'" | Where-Object { $_.CommandLine -like $like }) }

# 1. Cerrar el Faro instalado
if ((Get-FaroProcs).Count) {
  Write-Host 'Cerrando Faro...'
  Start-Process -FilePath $exe -ArgumentList '--quit'
  for ($i = 0; $i -lt 60 -and (Get-FaroProcs).Count; $i++) { Start-Sleep -Milliseconds 250 }
  Get-FaroProcs | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
}
# el vigilante, y esperar a que el guardian de la barra de tareas termine
Get-Procs 'wscript.exe' '*faro-siempre.js*' | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
for ($i = 0; $i -lt 40 -and (Get-Procs 'wscript.exe' "*$destino*guard.js*").Count; $i++) { Start-Sleep -Milliseconds 250 }

# 2. Copiar la app
Write-Host "Copiando a $destino ..."
New-Item -ItemType Directory -Force $destino | Out-Null
robocopy $Origen $destino /MIR /R:5 /W:1 /NFL /NDL /NJH /NJS /NP | Out-Null
if ($LASTEXITCODE -ge 8) { throw "No se pudo copiar la app (robocopy $LASTEXITCODE)" }
Copy-Item (Join-Path $PSScriptRoot 'faro-siempre.js') $destino -Force

# 3. Menu Inicio
$lnk = Join-Path ([Environment]::GetFolderPath('Programs')) 'Faro.lnk'
$s = (New-Object -ComObject WScript.Shell).CreateShortcut($lnk)
$s.TargetPath = $exe; $s.WorkingDirectory = $destino; $s.Description = 'Faro: dock estilo Mac'; $s.Save()

# arranques antiguos de Faro en "Ejecutar" (ahora arranca la tarea)
$run = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run'
foreach ($n in (Get-Item $run).GetValueNames()) {
  if ([string](Get-ItemProperty $run).$n -match '\\Faro\.exe') { Remove-ItemProperty $run -Name $n; Write-Host "Quitado arranque antiguo: $n" }
}

# 4. Tarea programada
$yo = "$env:USERDOMAIN\$env:USERNAME"
$accion = New-ScheduledTaskAction -Execute 'wscript.exe' -Argument ('//B //Nologo "' + (Join-Path $destino 'faro-siempre.js') + '"') -WorkingDirectory $destino
$inicio = New-ScheduledTaskTrigger -AtLogOn -User $yo
$ajustes = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit ([TimeSpan]::Zero) -MultipleInstances IgnoreNew -Priority 4
$quien = New-ScheduledTaskPrincipal -UserId $yo -LogonType Interactive -RunLevel Limited
Register-ScheduledTask -TaskName 'Faro' -Description 'Abre Faro al iniciar sesion y lo vuelve a abrir si se cierra sin querer.' -Action $accion -Trigger $inicio -Settings $ajustes -Principal $quien -Force | Out-Null

# 5. Abrir
Start-ScheduledTask -TaskName 'Faro'
for ($i = 0; $i -lt 60 -and -not (Get-FaroProcs).Count; $i++) { Start-Sleep -Milliseconds 250 }
if ((Get-FaroProcs).Count) { Write-Host "Listo: Faro instalado en $destino y abierto." -ForegroundColor Green }
else { Write-Host 'Faro instalado, pero no se ha abierto todavia.' -ForegroundColor Yellow }
