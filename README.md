# Faro

Dock para Windows 11 al estilo del Mac. Sustituye a la barra de tareas de Windows: la oculta mientras Faro está abierto y la devuelve al cerrarlo.

- Dos diseños: **Dock** (centrado, con efecto lupa) y **Barra** (a lo ancho, con widgets en píldoras).
- Plantillas de diseño, cinco estilos (Liquid Glass, iOS Glass, Negro, Blanco, Medianoche) y tamaño ajustable en vivo.
- Se oculta solo y aparece al llevar el ratón al borde de la pantalla.
- Buscador de apps dentro del dock.
- Widgets:
  - conexiones, volumen, CPU/RAM/temperatura, batería y tiempo de pantalla;
  - relojes, calendario, el tiempo y música;
  - tareas, foto y uso de IA (Claude, ChatGPT/Codex).

## Usarlo

Hace falta [Node.js](https://nodejs.org) (versión 20 o superior).

```powershell
npm install
npm start
```

Ajustes: clic derecho en el dock → **Ajustes de Faro**.

## Crear el .exe

```powershell
npm run dist
```

Se crea `dist/Faro 1.0.0.exe`, una versión portable que no hace falta instalar.

## Instalarlo en tu PC (siempre activo)

Después de `npm run dist`:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File instalar\instalar.ps1
```

- Copia Faro a `%LOCALAPPDATA%\Programs\Faro` y lo añade al menú Inicio.
- Crea la tarea programada **Faro**, que lo abre al iniciar sesión (si «Iniciar con Windows» está activado en Ajustes) y lo vuelve a abrir en unos segundos si se cierra de golpe.
- Si lo cierras tú (**Salir de Faro**), se queda cerrado hasta que lo abras desde el menú Inicio o vuelvas a iniciar sesión.
- Para actualizar: `git pull`, `npm run dist` y otra vez `instalar.ps1`. Tus ajustes no se tocan.
- Para quitarlo: `Unregister-ScheduledTask Faro` y borra la carpeta.

## Estructura

| Archivo | Qué hace |
|---|---|
| `main.js` | Proceso principal de Electron: ventanas, configuración, IPC |
| `preload.js` | API `window.faro` (contrato entre el dock y el proceso principal) |
| `native.js` + `helper.ps1` | Funciones de Windows: audio, radios, barra de tareas, iconos… |
| `guard.js` + `guard.ps1` | Devuelven la barra de tareas si Faro se cierra de golpe |
| `instalar/` | Instalación «siempre activo»: `instalar.ps1` y el vigilante `faro-siempre.js` |
| `ai-usage.js` | Uso de las IAs |
| `src/dock.js`, `src/dock.css` | El dock / la barra |
| `src/widgets/` | Un archivo por grupo de widgets |
| `src/catalog.js` | Lista de widgets (la usan el dock y los ajustes) |
| `src/settings.*` | Ventana de ajustes |

La configuración de cada usuario se guarda en `%APPDATA%\faro-dock\config.json`.

## Si la barra de tareas de Windows no vuelve

Abre Faro y ciérralo desde el menú (clic derecho → **Salir de Faro**). Si aun así no vuelve, reinicia «Explorador de Windows» desde el Administrador de tareas.
