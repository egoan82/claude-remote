<div align="center">

# claude-remote

**Maneja desde el celular las sesiones de Claude Code que corren en tu computadora.**

Una PWA pequeña y autoalojada que lista todas las sesiones de Claude Code que corren en tmux y muestra qué está haciendo cada una.
Desde cualquier lugar puedes responder, aprobar, interrumpir y crear sesiones, en privado a través de tu red de Tailscale.

[![Node ≥ 20](https://img.shields.io/badge/node-%E2%89%A520-3c873a?style=for-the-badge&logo=nodedotjs&logoColor=white)](https://nodejs.org)
[![Licencia: MIT](https://img.shields.io/badge/licencia-MIT-ff7a45?style=for-the-badge)](LICENSE)
[![PWA](https://img.shields.io/badge/PWA-instalable-5a0fc8?style=for-the-badge&logo=pwa&logoColor=white)](#6-instalar-en-el-celular)
[![Tailscale](https://img.shields.io/badge/Tailscale-privado-242424?style=for-the-badge&logo=tailscale&logoColor=white)](https://tailscale.com)

[English](README.md) · **Español**

<img src="docs/screenshots/hero.png" alt="claude-remote en un celular y una computadora: lista de sesiones con estado, terminal en vivo, vista Chat con una tarjeta de permiso, temas claro y oscuro" width="100%">

</div>

> [!NOTE]
> La interfaz de la app está en **español**.

---

## Contenido

- [Qué es](#qué-es)
- [Funciones](#funciones)
- [Cómo funciona](#cómo-funciona)
- [Requisitos](#requisitos)
- [Instalación](#instalación)
- [Uso de la app](#uso-de-la-app)
- [El comando `ct`](#el-comando-ct)
- [Configuración](#configuración)
- [Modelo de seguridad](#modelo-de-seguridad)
- [Problemas frecuentes](#problemas-frecuentes)
- [Contribuir](#contribuir)
- [Licencia](#licencia)

## Qué es

Arrancas Claude Code en tu computadora, trabaja un rato y se detiene a preguntar
*"Do you want to make this edit?"* justo cuando no estás frente a ella. **claude-remote** te deja
responder desde el celular.

No usa ninguna función "remote" de Claude Code. Se apoya en dos herramientas que quizá ya usas:

- **tmux**: tus sesiones de Claude Code corren dentro de paneles de tmux, así que siguen vivas y quien tenga el acceso correcto puede unirse a ellas.
- **Tailscale**: el celular llega a tu computadora por tu tailnet privada con HTTPS real (`tailscale serve`), sin abrir puertos y sin exponer nada a internet.

El servidor es un solo proceso de Node.js (sin frameworks ni paso de compilación) que escucha en `127.0.0.1`.

## Funciones

| | |
|---|---|
| 🗂️ **Lista de sesiones con estado en vivo** | Encuentra cada panel de tmux en cuyo árbol de procesos corre `claude` y lo muestra como una tarjeta con la cabecera teñida según su estado: **Espera** (te espera, ámbar sólido), **Trabaja**, **Agente** (espera a un agente en segundo plano), **Libre**, **Terminó** (Claude salió) o **Terminal**. Debajo, un resumen limpio de una línea de lo que pasa (la pregunta pendiente, la línea del spinner, la tarea del agente o la primera oración de la última respuesta de Claude) y el target, la cuenta, el modelo, el contexto y la rama. Los permisos y las preguntas se responden desde la lista con las opciones reales que muestra Claude; desliza una tarjeta a la izquierda (o mantenla presionada) para *Laptop* / *Cerrar*. La lista se refresca cada 3 s; desliza hacia abajo para recargarla al instante. |
| 🖥️ **Terminal \| Chat** | Cada sesión tiene dos vistas hermanas. **Terminal** abre la sesión real de tmux en [xterm.js](https://xtermjs.org) por WebSocket (la misma que ves en la computadora, no una copia). **Chat** muestra la misma conversación como un chat legible que se actualiza en vivo. La elección se recuerda por sesión en cada dispositivo. |
| 🖱️ **Scroll en la terminal** | Desplázate con la rueda del mouse en la computadora o deslizando el dedo en el celular (con inercia). En Claude Code recorre la conversación; en un shell, el historial de tmux (modo copia, que sale solo al volver abajo). |
| 🛂 **Tarjeta de permiso y de pregunta** | Cuando Claude pregunta algo, el chat muestra una tarjeta con sus opciones reales, leídas de la pantalla: en los permisos, la herramienta (p. ej. `Edit(nuxt.config.ts)`) y el diff o el comando; en las preguntas, cada opción con su descripción, las de varias respuestas y el repaso final. Una respuesta se rechaza si la pregunta en pantalla ya cambió. |
| 📊 **Barra de estado** | Modelo, rama de git, % de contexto con una barrita, límites de uso de 5h/7d, costo y modo, que el servidor saca de la statusline de Claude Code en pantalla (los campos que no aparecen se ocultan). En la computadora también muestra el estado de la conexión y el host. |
| ⌨️ **Teclas especiales + Parar** | Un teclado compacto de 6 columnas: `1` `2` `3` para responder menús, `Esc`, `Tab`, `⇧Tab` para cambiar de modo, `←` `↑` `↓` `→` y una tecla roja sólida **Parar** que manda **Ctrl+C** solo si la **mantienes presionada**, para no tocarla por accidente. |
| ✍️ **Caja de prompt** | Para escribir prompts largos con comodidad. El texto de varias líneas se manda como "pegado" (bracketed paste) para que los saltos de línea no lo envíen antes de tiempo. Con teclado físico, **Enter** envía y **Mayús+Enter** hace un salto de línea. |
| 📎 **Adjuntar imágenes y documentos** | Elige una foto o captura, o pégala con Ctrl+V en la computadora. Se achica a 2000 px como máximo en el celular, se sube a tu computadora y Claude la adjunta como `[Image #N]`. En Chat queda como miniatura que puedes quitar hasta que envías, y tus mensajes muestran sus imágenes. También sirve para PDF, Word y Excel, que se ven como tarjetas. |
| 💬 **Vista Chat en vivo** | Lee la transcripción de Claude Code (`.jsonl`) y la muestra como chat: tus mensajes, las respuestas de Claude con Markdown y bloques de código, y las herramientas agrupadas en filas plegables. Los comandos largos se parten en `&&`, `||` y `|` para leerlos fácil, y cada comando o bloque de código tiene un botón para copiarlo. El servidor avisa los cambios de la transcripción por Server-Sent Events, así los mensajes nuevos aparecen unos 0,2 s después de que Claude los escribe, y los que tú mandas salen al instante. Si no encuentra la transcripción, muestra el scrollback de tmux. |
| 🖼️ **Visor de imágenes** | Las rutas de imágenes (png, jpg, gif, webp) que aparecen en la terminal o el chat se pueden tocar y se abren a pantalla completa, con zoom (pellizco, rueda o un toque) y botón para descargar. Si un mensaje trae varias imágenes, se abren como galería: se pasa de una a otra deslizando, con flechas o con miniaturas. Los archivos que Claude manda con `SendUserFile` salen en el chat como miniaturas. El servidor solo entrega imágenes y resuelve los enlaces simbólicos antes de mirar la extensión. |
| 📄 **Visor de markdown** | Los `.md` que Claude manda con `SendUserFile` o nombra en el chat (ruta absoluta, con `~`, relativa o solo el nombre) se abren a pantalla completa con el markdown formateado: títulos, listas, tablas, código y etiquetas HTML comunes como `<br>` o `<details>`. Un botón copia el texto. El servidor solo entrega `.md` que la sesión mandó o nombró; los nombres sueltos los busca en la carpeta de la sesión, en las carpetas que aparecen en la conversación y en la carpeta de memoria de la sesión, y pregunta cuál abrir si hay varios. |
| 🔔 **Avisos push** | Con los hooks opcionales de Claude Code, el celular recibe un aviso cuando Claude necesita permiso o tu atención y, si lo activas en ese dispositivo, cuando Claude termina su turno. Al tocarlo se abre esa sesión. |
| ➕ **Sesión nueva con buscador de proyectos** | Un asistente de 3 pasos (proyecto, comando, nombre) para arrancar Claude en cualquiera de tus repos: busca por nombre o carpeta (sin importar tildes ni mayúsculas, los recientes primero) o escribe una ruta, y marca como favoritas las carpetas que usas a diario. Elige el comando o alias (o una terminal sola, sin Claude) y, si quieres, un nombre para la sesión. |
| 🔖 **Comandos guardados** | Guarda comandos o prompts frecuentes en tu computadora e insértalos en la caja de texto, o envíalos con un toque, desde cualquier dispositivo. |
| 🧩 **/skills en el chat** | Escribe `/skills` en el chat para ver las skills de la sesión (de usuario, del proyecto y de los plugins activos de esa cuenta) con buscador; toca una para escribir `/nombre` en la caja de texto. |
| 🏢 **Oficina** | Un plano en vivo de todas las sesiones de Claude Code de la computadora: cada sesión una oficina, cada subagente un escritorio, y mensajeros que caminan entre oficinas y hasta la tuya cuando una sesión te necesita. Solo metadatos, sin gastar tokens. |
| 🏷️ **Títulos de `/rename`** | Si le pusiste nombre a la conversación con `/rename` de Claude Code, se muestra ese nombre en vez del de la carpeta. |
| 🪟 **Escritorio tipo IDE y vista dividida** | En la computadora tienes un espacio de trabajo tipo IDE: un riel de íconos, un panel de sesiones, una pestaña por sesión abierta y una barra de teclas. Divide las pestañas abiertas lado a lado (hasta 4) en cuadrícula, columnas o filas, u oculta el panel de sesiones para que las terminales usen todo el ancho. En el celular, toca el título de la terminal para saltar a otra sesión. |
| ⚙️ **Ajustes** | Tema, tamaño de letra de la terminal, avisos push, opciones del teclado y la vibración, la ayuda de teclas y una vista de solo lectura de la configuración del servidor (sin secretos), todo en una pantalla. |
| 📱 **PWA instalable** | Agrégala a la pantalla de inicio y se abre a pantalla completa como una app nativa. Pensada primero para el celular, con soporte de safe areas y botones grandes. El estilo "Consola" es compacto y tipo IDE: IBM Plex Sans/Mono, esquinas rectas, cuadritos de estado y un acento verde azulado (teal), en **tema claro y oscuro** (auto sigue al sistema). También funciona bien en escritorio. |

<table>
<tr>
<td align="center"><img src="docs/screenshots/phone-list.png" width="240" alt="Lista de sesiones"><br><sub>Lista de sesiones</sub></td>
<td align="center"><img src="docs/screenshots/phone-terminal.png" width="240" alt="Terminal"><br><sub>Terminal en vivo + teclas</sub></td>
<td align="center"><img src="docs/screenshots/phone-history.png" width="240" alt="Chat"><br><sub>Vista Chat</sub></td>
</tr>
<tr>
<td align="center"><img src="docs/screenshots/phone-chat.png" width="240" alt="Chat con una tarjeta de permiso"><br><sub>Tarjeta de permiso en el chat</sub></td>
<td align="center"><img src="docs/screenshots/phone-new-session.png" width="240" alt="Sesión nueva"><br><sub>Sesión nueva</sub></td>
<td align="center"><img src="docs/screenshots/phone-settings.png" width="240" alt="Ajustes"><br><sub>Ajustes</sub></td>
</tr>
</table>

## Cómo funciona

```mermaid
flowchart LR
  P["📱 Celular<br/>PWA en el navegador"] -- "HTTPS + WebSocket<br/>dentro de tu tailnet" --> TS["tailscale serve<br/>https://&lt;computadora&gt;.&lt;tailnet&gt;.ts.net"]
  TS -- "http://127.0.0.1:7690" --> S["claude-remote<br/>servidor Node.js"]
  S -- "list-panes / capture-pane<br/>attach (node-pty)" --> T["tmux"]
  T --> C1["claude<br/>(sesión A)"]
  T --> C2["claude<br/>(sesión B)"]
  S -. "lee transcripciones<br/>~/.claude/projects/*.jsonl" .-> C1
  H["Hooks de Claude Code<br/>hooks/notify.sh"] -. "POST /api/hook (localhost)" .-> S
  S -. "Web Push" .-> P
```

<details>
<summary>Versión en texto</summary>

```
Celular (PWA) ──HTTPS por Tailscale──▶ tailscale serve ──▶ claude-remote (127.0.0.1:7690) ──▶ tmux ──▶ claude
                                                               ▲
                           Hook de Claude Code (notify.sh) ────┘ ──Web Push──▶ celular
```
</details>

- **Detección**: `tmux list-panes -a` y, por cada panel, recorre el árbol de procesos en `/proc` buscando un proceso llamado `claude`.
- **Estado**: se deduce de lo que hay en pantalla. Un aviso de permiso o de elegir opción es *Espera*, "esc to interrupt" es *Trabaja*, "Waiting for N background agent" es *Agente* y cualquier otra cosa es *Libre*. Los datos de la barra de estado (modelo, rama, contexto, límites, costo, modo) salen de la statusline de Claude Code en pantalla, y la tarjeta de permiso del aviso en pantalla.
- **Terminal**: `node-pty` ejecuta `tmux attach-session -t <panel>` y lo transmite a xterm.js. Cerrar la página solo se desconecta; nunca cierra la sesión. tmux deja la terminal del navegador en pantalla alterna, así que la rueda y el dedo se mandan al servidor (como mucho un mensaje cada 40 ms) y este desplaza el panel: eventos de rueda inyectados en Claude Code con `tmux send-keys -H`, `copy-mode` en un shell.
- **Chat**: encuentra la transcripción de la sesión con `/proc/<pid>/environ` (`CLAUDE_CONFIG_DIR`) y `<config>/sessions/<pid>.json`, y lee los últimos 8 MB del `.jsonl`. Mientras el chat está abierto, `GET /api/panes/:pane/watch` (Server-Sent Events) le avisa a la página cada vez que cambia la transcripción. Claude escribe cada bloque de texto en la transcripción cuando el bloque está completo, así que una respuesta larga se ve en vivo en la terminal pero aparece en el chat cuando termina ese bloque.
- **Avisos**: los hooks `Notification` y `Stop` de Claude Code llaman con `curl` al servidor local, que manda un Web Push (VAPID) a tus dispositivos suscritos. No avisa de una sesión que estás viendo en ese momento en la app. Los avisos de "terminó" (`Stop`) van a todos los dispositivos con `NOTIFY_ON_STOP=1`; si no, solo a los que activaron *Avisar al terminar* (se guarda por suscripción con `POST /api/push/prefs`).

## Requisitos

| | |
|---|---|
| **Sistema** | **Linux.** La detección de sesiones lee `/proc`, así que macOS y Windows no sirven como anfitrión. Como cliente sirve cualquier navegador de celular o escritorio. |
| **Node.js** | ≥ 20 |
| **Herramientas de compilación** | `node-pty` es un módulo nativo: necesitas `python3`, `make` y un compilador de C++ (`sudo apt install build-essential python3`) |
| **tmux** | `sudo apt install tmux` |
| **markitdown** (opcional) | `uv tool install 'markitdown[docx,xlsx,xls]'`, solo para adjuntar Word y Excel |
| **Claude Code** | El CLI `claude`, o un alias o script que lo llame |
| **Tailscale** | En la computadora y en el celular, con **MagicDNS** y **HTTPS Certificates** activos en la consola (DNS → HTTPS Certificates) |
| **systemd** *(opcional)* | Para arrancarlo solo como servicio de usuario |

## Instalación

### 1. Clonar e instalar

```bash
git clone https://github.com/egoan82/claude-remote.git ~/claude-remote
cd ~/claude-remote
make install          # npm ci (compila node-pty y genera los íconos)
```

### 2. Probarlo en local

```bash
make start            # igual que: PORT=7690 node server.js
```

Abre <http://localhost:7690> en la misma computadora. El acceso local siempre está permitido.
En otra terminal arranca una sesión con `ct` (ver [más abajo](#el-comando-ct)) o con `tmux new -s demo claude`, y aparecerá en la lista.

### 3. Servicio de systemd (de usuario)

`claude-remote.service` es una **plantilla**. Edítala antes de instalarla:

```ini
WorkingDirectory=%h/claude-remote                   # dónde clonaste el repo
Environment=PATH=%h/.local/bin:/usr/local/bin:/usr/bin:/bin   # node, tmux y claude deben estar aquí (agrega el bin de nvm si lo usas)
Environment=ALLOWED_LOGINS=you@example.com          # tu usuario de Tailscale
Environment=ALLOWED_IPS=100.x.y.z,100.a.b.c         # IPs de Tailscale de tu celular (y de esta computadora)
Environment=CLAUDE_CMDS=claude                      # comandos/alias que ofrece "Nueva"
Environment=PROJECT_ROOTS=%h/projects:%h/code       # dónde están tus repos
```

Luego:

```bash
make install-service  # la copia a ~/.config/systemd/user y la activa (arranca al iniciar sesión)
make status           # estado del servicio + tailscale serve status
```

`KillMode=process` hace que reiniciar el servicio nunca cierre tus sesiones de tmux.
Para quitarlo: `make uninstall-service`.

> [!TIP]
> Para que siga corriendo aunque cierres tu sesión de usuario: `loginctl enable-linger $USER`.

### 4. Publicarlo en tu tailnet

```bash
make serve            # tailscale serve --bg --https=443 http://127.0.0.1:7690
```

La app queda en `https://<computadora>.<tailnet>.ts.net` (lo muestra `tailscale serve status`), **solo dentro de tu tailnet**.
`make unserve` la quita.

> [!IMPORTANT]
> El acceso por la tailnet está **cerrado por defecto**. Configura `ALLOWED_LOGINS` y/o `ALLOWED_IPS`
> (o, si de verdad quieres que cualquier dispositivo de tu tailnet tenga una terminal, `ALLOW_ANY_TAILNET=1`).
> Las IPs salen en `tailscale status` / `tailscale ip -4`.

**Opcional: ciérralo también a nivel de red.** [`docs/tailscale-acl.hujson`](docs/tailscale-acl.hujson) es una política de
ejemplo de Tailscale en la que solo tu celular puede llegar a tu computadora. Cambia los hosts e IPs de ejemplo por los tuyos,
intégrala en *Access controls* de la consola de Tailscale y revísala con *Preview rules* antes de guardar.

**¿La computadora ya está en otra tailnet (por ejemplo, la de tu empresa)?** El cliente de Tailscale solo tiene una
cuenta activa a la vez. [docs/two-tailnets.es.md](docs/two-tailnets.es.md) explica cómo correr un segundo `tailscaled`
en modo userspace para que la computadora siga en las dos y la app se publique solo en tu tailnet personal.

### 5. Avisos push (opcional)

Registra los hooks en cada carpeta de configuración de Claude Code que uses:

```bash
make hooks DIRS="~/.claude"
# varias configuraciones (p. ej. un perfil de trabajo con CLAUDE_CONFIG_DIR=~/.claude-work):
make hooks DIRS="~/.claude ~/.claude-work"
```

Agrega un hook `Notification` y uno `Stop` que ejecutan `hooks/notify.sh`. El script es idempotente y guarda un respaldo
`settings.json.bak-claude-remote` antes de escribir. El hook nunca bloquea a Claude: usa un timeout de 3 s y
siempre sale con 0, así que si el servidor está apagado no pasa nada.

- Recibes aviso cuando Claude **necesita permiso** o **tu atención**.
- Los avisos de "terminó y espera tu siguiente mensaje" vienen **apagados**, porque son demasiado frecuentes. Actívalos por dispositivo en **Ajustes → Avisar al terminar**, o para todos los dispositivos con `NOTIFY_ON_STOP=1`.
- Si el servidor no está en el puerto 7690, define `CLAUDE_REMOTE_PORT` en el entorno donde corre Claude.

### 6. Instalar en el celular

1. Abre Tailscale en el celular y luego `https://<computadora>.<tailnet>.ts.net` en el navegador.
2. **Android/Chrome**: menú ⋮ → *Agregar a la pantalla principal*. **iPhone/Safari**: Compartir → *Agregar a inicio*.
3. Ábrela desde la pantalla de inicio, entra a **Ajustes** y activa **Avisos push**. Te llegará uno de prueba.

Hace falta HTTPS para instalar la PWA y para recibir avisos; por eso pasa por `tailscale serve`.

## Uso de la app

### Lista de sesiones

<p align="center"><img src="docs/screenshots/phone-list.png" width="260" alt="Lista de sesiones"></p>

Cada sesión de Claude Code que corre en tmux aparece como una tarjeta de tres líneas:

1. **Cabecera** teñida con el color del estado: un cuadrito de estado, el nombre (el título de `/rename` o el nombre de la carpeta), un ícono de laptop si una terminal de la laptop la tiene abierta, y hace cuánto tuvo actividad. La que te espera tiene la cabecera ámbar sólido y borde ámbar.
2. **Estado + resumen** en español, sin el texto crudo de la pantalla (se descartan `? for shortcuts`, las opciones numeradas y los bordes de caja):
   - **Espera**: la pregunta, p. ej. *¿Editar CartSummary.tsx?*. En el celular estas van primero.
   - **Trabaja**: la línea del spinner de Claude, p. ej. *Testing… · 34s · 1.2k tokens*.
   - **Agente / N agentes**: el primer agente y su tarea, p. ej. *Explore: Mapping the storage layer*.
   - **Pregunta**: Claude cerró su turno con una pregunta en texto (sin menú). Cuenta en *Atención* y se quita en cuanto le escribes a la sesión.
   - **Libre**: la primera oración de la última respuesta de Claude.
   - **Terminó** (Claude salió): *Toca para retomar o empezar otra*.
   - **Terminal** (una terminal sola abierta desde **Nueva**, cuadrito hueco): el último `$ comando`.
3. **Detalles**: el target de tmux (`sesión:ventana.panel`), la cuenta de Claude (de `CLAUDE_CONFIG_DIR`, p. ej. `~/.claude-work` → `work`), el modelo, el % de contexto y la rama de git.

Una tarjeta que espera muestra las opciones que ofrece Claude, p. ej. **1 Sí**, **2 Siempre**, **3 No** en un permiso, o las de una pregunta, y se responde desde la lista. **No** además abre la sesión para que expliques. Las preguntas de varias respuestas, y los menús que no se pueden leer, muestran **Abrir para responder**.

**Filtros**: en el celular, pestañas con contadores **Todas · Atención · Activas · Libres**; en computadora, un segmento **Todas / Atención / Activas**. La elección se recuerda.

**Acciones** fuera de la tarjeta: en el celular, **desliza la tarjeta a la izquierda** para ver **Laptop** (la abre en una terminal de la laptop si ninguna la tiene abierta; usa `LAPTOP_TERMINAL`) y **Cerrar**, o **mantenla presionada** para una hoja con *Abrir*, *Abrir en la laptop*, *Copiar target* y *Cerrar la sesión*. En computadora, al pasar el cursor la hora se cambia por los botones de laptop y ×. Cerrar pide confirmación; la conversación queda guardada y se retoma con `ct -- --resume`. Una sesión de Claude abierta en una terminal de la laptop no se puede cerrar desde la app, para no cortarle la sesión a nadie.

Una sesión de Claude sin terminal abierta (por ejemplo, cerraste la pestaña sin salir de Claude) sigue corriendo en segundo plano y no es un error.

Toca una tarjeta para abrirla. La lista se actualiza cada 3 segundos mientras está a la vista; desliza hacia abajo para recargarla al instante.
Sin sesiones aparece un mensaje que explica cómo crear una. Si no hay conexión con el servidor, lo indica un aviso rojo.

### Sesión nueva ("Nueva")

<p align="center"><img src="docs/screenshots/phone-new-session.png" width="240" alt="Asistente de sesión nueva">&nbsp;&nbsp;<img src="docs/screenshots/phone-new-folder.png" width="240" alt="Explorador de carpetas"><br><sub><b>repos</b>: tus repos git · <b>carpetas</b>: explora cualquier carpeta</sub></p>

Toca **Nueva** (a pantalla completa en el celular, un diálogo en la computadora). Es un asistente de 3 pasos:

1. **Proyecto**: busca entre tus repos. Los chips **★ favoritos | repos | carpetas** de arriba de la lista eligen el origen. En **repos** aparece cada repositorio git que esté directamente dentro de una carpeta de `PROJECT_ROOTS`. Busca por nombre y por carpeta, sin importar tildes ni mayúsculas, y los usados hace poco salen primero. También puedes escribir una ruta que empiece con `/` o `~/`. **Enter** elige el primer resultado. **carpetas** sirve para explorar cualquier carpeta: al tocar una se abre y queda elegida, y `..` sube un nivel. Con una carpeta elegida, **★ Favorito** la agrega a los favoritos (tócalo otra vez para quitarla; la × de la lista también la quita). Se guardan en `data/favorites.json`, así todos los dispositivos ven los mismos, y el asistente abre en favoritos cuando tienes alguno.
2. **Comando**: un selector con cada comando o alias de `CLAUDE_CMDS`, más **shell** para abrir solo un shell interactivo en esa carpeta, sin Claude (si no eliges carpeta, abre en `~`). Recuerda el último que usaste.
3. **Nombre** (opcional): nombre de la sesión, en tmux y en Claude (se pasa como `--name`, igual que `ct -n`). El texto de ejemplo muestra el de por defecto: el de la carpeta, con `-2`, `-3`… si ya existe.

Abajo se ve una vista previa informativa, `$ tmux new-session -d -s <nombre> -c <carpeta> <cmd>`, y **Crear sesión** la arranca en segundo plano. Por debajo, el comando corre con `$SHELL -ilc '<cmd>; exec $SHELL -il'`, un shell interactivo de login, así funcionan tus alias y tu PATH, y al salir de Claude te queda el shell.

### Terminal

<p align="center"><img src="docs/screenshots/phone-terminal.png" width="260" alt="Vista de terminal"></p>

La sesión real de tmux, en vivo. La barra muestra el nombre (tócalo para abrir la **hoja de sesiones** y saltar a otra; un contador indica cuántas otras esperan respuesta), el selector **Terminal | Chat** (ver [Chat](#chat)) y un botón rojo de **terminar sesión** (icono de encendido) que, tras confirmar, escribe `/exit` en Claude para que muestre su resumen de salida habitual y quede el shell (solo aparece mientras Claude está abierto). Debajo, la **franja de estado** muestra el modelo, la rama de git, el % de contexto con una barrita, los límites de uso de 5h/7d, el costo y el modo, leídos de la statusline de Claude Code (los campos que no están en pantalla se ocultan). La conexión se recupera sola. Cuando Claude ya salió, una franja sobre las teclas ofrece **Retomar** (vuelve a la misma conversación con `--resume <id>`, leído del mensaje de salida de Claude, o `--continue`) y **+ Nueva** (una conversación nueva), ambas con el comando con que se lanzó la sesión.

El teclado del celular es una cuadrícula de 6 columnas. En **Terminal** tiene dos filas: `1 2 3 Esc ⇧Tab Parar` y luego un **Tab** ancho y resaltado abajo a la izquierda, con `← ↑ ↓ →`.

| Tecla | Manda | Para qué |
|---|---|---|
| **Parar** | `Ctrl+C` | Interrumpir / detener a Claude. Es una tecla roja sólida que hay que **mantener unos 0,6 s**: se va llenando y luego manda Ctrl+C con una vibración. Un toque corto solo muestra *Mantén para detener*. No hace nada con Claude libre ni en los 2,5 s siguientes a otro Parar (*Claude ya está libre* / *Ya se detuvo*): un segundo Ctrl+C cerraría Claude. En terminales siempre lo manda. |
| `1` `2` `3` | el número | Responder menús numerados ("1. Yes / 2. … / 3. No") |
| **Esc** | `Esc` | Cancelar / volver en la interfaz de Claude |
| **Tab** | `Tab` | Autocompletar |
| **⇧Tab** | `Shift+Tab` | Cambiar de modo (p. ej. aceptar ediciones / modo plan) |
| ↑ ↓ | flechas | Moverse por menús y por el historial de prompts |
| ← → | flechas | Mover el cursor dentro de lo que estás escribiendo |

En el celular no hay tecla Enter: el botón de enviar con la caja vacía manda **Enter**. El tamaño de letra de la terminal (`A−`/`A+` en la computadora) está en [Ajustes](#ajustes) en el celular, igual que **Qué hace cada tecla**, la ayuda que lista cada tecla y botón con su icono.

Las teclas no le quitan el foco a la caja de texto, así que el teclado del celular no se cierra.

**Caja de prompt**: escribe y toca el botón de enviar (**Enviar**). Si está vacía, solo manda Enter.
Los prompts de varias líneas se mandan como pegado. Con teclado físico, **Enter** envía y **Mayús+Enter** hace un salto de línea (Ctrl/⌘+Enter también envía).

**📎 Adjuntar imagen**: elige una imagen (png, jpg, gif o webp, hasta 20 MB). En la computadora también puedes pegar una imagen con **Ctrl+V** en la terminal o en el cuadro de texto. Las fotos grandes se achican a 2000 px y se recodifican como JPEG en el celular.
Se guardan en la computadora en `$TMPDIR/claude-remote-uploads/` (permisos 0700; se borran al día) y Claude las adjunta como `[Image #N]`. En Chat quedan como miniaturas que se pueden quitar hasta que envías; en Terminal la ruta se pega enseguida.
Los documentos (pdf, docx, xlsx, xls, hasta 32 MB) usan el mismo botón. Claude lee los PDF directo; los Word y Excel se pasan a Markdown en la computadora con [markitdown](https://github.com/microsoft/markitdown), y Claude recibe la ruta de la copia y la del original. Sin markitdown se manda solo el original.

**🔖 Comandos guardados**: el botón del marcador junto a la caja de texto abre tus comandos. Toca uno para insertarlo en la caja (y revisarlo antes) o ▶ para enviarlo directo; ahí mismo se editan o borran. Arriba hay un buscador que filtra por nombre o texto (sin importar tildes ni mayúsculas). Lo que ya tengas escrito en la caja aparece listo para guardarlo. Se guardan en la computadora en `data/snippets.json`, así todos los dispositivos ven la misma lista.

**🧩 /skills**: en la terminal de Claude Code, `/skills` abre un menú interactivo que no llega a la transcripción, así que el chat no mostraría nada. Si envías `/skills` desde el chat se abre una hoja con las skills que puede usar esa sesión, leídas del disco para su cuenta (su `CLAUDE_CONFIG_DIR`): `<config>/skills`, el `.claude/skills` del proyecto (y de sus carpetas padre) y las skills de los plugins activos (`plugin:skill`). Un buscador filtra por nombre, descripción u origen; al tocar una se escribe `/nombre ` en la caja de texto. Las skills que vienen dentro de Claude Code no son archivos, así que no aparecen.

<p align="center"><img src="docs/screenshots/phone-help.png" width="240" alt="Ayuda de teclas">&nbsp;&nbsp;<img src="docs/screenshots/phone-snippets.png" width="240" alt="Comandos guardados">&nbsp;&nbsp;<img src="docs/screenshots/phone-ended.png" width="240" alt="Tras terminar Claude: Retomar o Nueva">&nbsp;&nbsp;<img src="docs/screenshots/phone-switcher.png" width="240" alt="Hoja de sesiones"><br><sub>Ayuda de teclas (Ajustes) · Comandos guardados · Tras /exit: Retomar o Nueva · Hoja de sesiones</sub></p>

### Chat

<p align="center"><img src="docs/screenshots/phone-history.png" width="260" alt="Vista Chat">&nbsp;&nbsp;<img src="docs/screenshots/phone-chat.png" width="260" alt="Vista Chat con una tarjeta de permiso"><br><sub>Vista Chat · Tarjeta de permiso</sub></p>

Las sesiones de Claude abren en **Chat**, para leer la conversación completa con calma; cambia a **Terminal** en la barra para verla en vivo (los shells y las sesiones terminadas abren ahí). Si cambias, la elección se recuerda por sesión en cada dispositivo y el chat se actualiza en vivo: el servidor avisa los cambios de la transcripción por Server-Sent Events, así los mensajes nuevos aparecen unos 0,2 s después de que Claude los escribe, y los que tú mandas salen al instante. Mientras esperas, una fila al final muestra qué está haciendo Claude, como la tarjeta de la sesión: su estado (**TRABAJA**, **AGENTE**) con puntos animados, la línea del spinner de la terminal (p. ej. `Testing… · 34s · ↓ 1.2k tokens`), la herramienta que está corriendo y los agentes en segundo plano.

> [!NOTE]
> Claude Code escribe cada bloque de texto en la transcripción solo cuando el bloque está completo, así que una respuesta larga se ve en vivo en la terminal pero aparece en el chat cuando termina ese bloque.

- **Tarjeta de permiso**: cuando Claude pide permiso, una tarjeta muestra la herramienta (p. ej. `Edit(nuxt.config.ts)`), el diff si es una edición (líneas − en rojo, + en verde) o el comando a ejecutar, y un botón por cada opción del aviso real en pantalla, p. ej. **1 · Sí**, **2 · Sí, toda la sesión**, **3 · No, explicar**.
- **Tarjeta de pregunta**: cuando Claude hace una pregunta, la tarjeta la muestra con cada opción y su descripción, **Escribir otra respuesta** y **Hablarlo con Claude**. Las de varias respuestas tienen casillas y **Continuar →**, y el último paso repasa tus respuestas antes de **Enviar respuestas**. Un menú que no se puede leer se muestra tal como está en pantalla.
- **Avisos de avance**: las notas cortas que la terminal marca como *summary* también salen en el chat, con la misma etiqueta. El razonamiento privado de Claude no se muestra.
- **Teclas en el chat** (celular): las respuestas van en la tarjeta; el teclado muestra `Tab Esc ⇧Tab ⌨ teclas Parar`; **⌨ teclas** despliega el teclado completo.
- **Tus mensajes** van a la derecha en burbujas. **Los de Claude** van a la izquierda con Markdown: títulos, listas, negritas, código en línea y bloques de código con scroll horizontal y resaltado de sintaxis (el lenguaje declarado, o detectado si es claro).
- **Las herramientas** aparecen como filas compactas con un ícono por tipo (terminal para Bash, archivo para Read/Edit/Write, lupa para Grep/Glob, globo para las web, robot para agentes). Las seguidas se agrupan en **"N herramientas"**; tócalas para desplegarlas.
- **Horas** (HH:MM) y separadores por día (*Hoy*, *Ayer*, fecha).
- **El contexto de plugins** que se inyecta al iniciar la sesión (p. ej. claude-mem, context-mode) y **el resumen de compactación** aparecen como tarjetas plegadas con su origen y tamaño; tócalas para leerlas.
- **⌕ buscar** abre un **buscador** (sin distinguir mayúsculas ni tildes) en mensajes, comandos y notas de plugins. Resalta las coincidencias; el contador y ↑ ↓ (o Enter / Shift+Enter) saltan entre ellas, de la más reciente a la más vieja, cargando mensajes anteriores y abriendo tarjetas plegadas si hace falta.
- **⚒** oculta o muestra las herramientas y se recuerda en el dispositivo. **Ir al final** baja al último mensaje. En conversaciones largas se dibujan primero los últimos 300 mensajes; **Cargar anteriores** trae el resto.
- **Imágenes**: las que adjuntas y los archivos que Claude manda con `SendUserFile` salen como miniaturas, y las rutas de imágenes en los mensajes son enlaces. Al tocar una se abre el visor con las imágenes de ese mensaje (también se abre tocando la ruta de una imagen en la terminal).
- **Archivos markdown**: las rutas `.md` de los mensajes y los `.md` que se mandan con `SendUserFile` se abren en el visor de markdown.
- Si no encuentra la transcripción (p. ej. una sesión que no es de Claude Code), muestra el scrollback de tmux como texto.

<p align="center"><img src="docs/screenshots/phone-viewer.png" width="240" alt="Visor de imágenes"><br><sub>Visor de imágenes: desliza entre las imágenes de un mensaje, pellizca o toca para ampliar; descarga desde la barra</sub></p>

El contenido de la transcripción siempre se escapa antes de darle formato.

### Ajustes

<p align="center"><img src="docs/screenshots/phone-settings.png" width="260" alt="Pantalla de ajustes"></p>

Una pantalla propia (a pantalla completa en el celular; el engranaje del riel de íconos en la computadora):

- **Apariencia**: **Tema** `auto | claro | oscuro` (auto sigue al sistema), **Letra terminal** (− N px +), **Terminal oscura en tema claro** (activada por defecto) y **Tema de la oficina** (`app | claro | oscuro`, puede ser distinto al de la app).
- **Avisos**: **Avisos push** suscribe o da de baja este dispositivo (reemplaza al antiguo botón 🔔; al apagarlo se da de baja). **Avisar al terminar** además avisa a este dispositivo cada vez que Claude termina su turno. **Mostrar teclas** y **Vibrar al tocar teclas**.
- **Ayuda**: **Qué hace cada tecla**, la ayuda de teclas que antes estaba en el botón **?**.
- **Servidor · solo lectura**: `CLAUDE_CMDS`, `PROJECT_ROOTS`, `ALLOWED_LOGINS` (abreviado), `LAPTOP_TERMINAL` y `NOTIFY_ON_STOP`, leídos de `GET /api/config`, que no expone ningún secreto. Se cambian en el entorno (ver [Configuración](#configuración)).
- Abajo se ven la versión y el commit de la app.

El tema, el tamaño de letra y los interruptores se guardan en cada dispositivo.

### Oficina

<p align="center"><img src="docs/screenshots/office-flow.gif" width="100%" alt="La oficina: sesiones, subagentes y mensajeros entre ellas (datos de ejemplo)"></p>

Un plano en vivo de **todas** las sesiones de Claude Code de la computadora, de todas las carpetas de config (`~/.claude`, `~/.claude-work`…), que se abre con el botón **▦**. Cada sesión es una oficina, cada subagente un escritorio con una persona que muestra su tipo y lo que hace (*busca*, *lee*, *edita*, *ejecuta*, *piensa*…), y los muros toman el color del estado. Las oficinas se agrupan por cuenta (*ala*).

- **Tu oficina** («Tú»), siempre arriba: cada sesión que te espera manda un mensajero que hace fila en tu puerta con un sobre ámbar (**?** pregunta, **candado** permiso, **campana** tu turno), y regresa en teal cuando respondes. Encima del plano, la franja de pendientes (del más antiguo al más reciente) abre cada sesión con un toque. Tu oficina es solo visual: tocarla no hace nada.
- **Mensajeros entre sesiones**: los `SendMessage` entre sesiones caminan de puerta a puerta por los pasillos; las respuestas llevan ↩.
- **Flujo**: panel lateral (hoja plegable en el celular) con los mensajes y lo que cambió desde que abriste la oficina: subagentes que nacen o terminan, sesiones que abren, cierran o te esperan. Tocar un mensaje repite su recorrido.
- Filtros **Todas / Atención / Activas**, una pestaña por ala, y **Mapa | Lista** (la lista es la misma información en texto, la alternativa accesible al plano).
- En computadora el plano **se ajusta a la ventana** sin barras de scroll: elige la distribución que se ve más grande y deja que las alas compartan fila. Solo si quedaría por debajo de ~55 % vuelve el scroll. En el celular es una columna con scroll.
- Tocar una oficina abre esa sesión; **Atrás** vuelve luego a la oficina (si la abriste desde la lista, vuelve a la lista).
- **Desacoplar**: ventana flotante siempre encima en Chrome de escritorio (Document Picture-in-Picture), o una mini-ventana movible en lo demás, para verla mientras usas el chat. El botón ↗ la abre en una ventana aparte para otro monitor.
- Tiene su propio tema claro u oscuro en Ajustes (*Tema de la oficina*).

Muestra **solo metadatos, nunca el texto de la conversación**, y no gasta tokens: lee archivos que Claude Code ya escribe (`sessions/<pid>.json`, las transcripciones y los `.meta.json` de los subagentes), servidos por `GET /api/office` y `GET /api/office/watch` (SSE). `OFFICE_CONFIG_DIRS` elige las carpetas que se leen; `node scripts/office-dump.mjs [--watch] [--json]` muestra lo que detecta. El GIF de arriba usa datos inventados y se puede volver a grabar con los scripts de [`docs/office-demo/`](docs/office-demo/).

<p align="center"><img src="docs/screenshots/phone-office.png" width="240" alt="Oficina en el celular">&nbsp;&nbsp;<img src="docs/screenshots/phone-office-list.png" width="240" alt="Vista Lista de la oficina"><br><sub>Oficina en el celular · Vista Lista</sub></p>

<img src="docs/screenshots/desktop-office.png" alt="Oficina en computadora, ajustada a la ventana" width="100%">
<img src="docs/screenshots/desktop-office-light.png" alt="Oficina con el tema claro" width="100%">

### Escritorio

En pantallas de 1024 px o más tienes un espacio de trabajo tipo IDE:

- **Riel de íconos** a la izquierda: **Sesiones** (muestra u oculta el panel de sesiones, también con **Alt+\\**; se recuerda), **Nueva**, **Comandos guardados**, **Chat**, **Oficina** y **Ajustes**.
- **Panel de sesiones**: la lista de sesiones con un orden fijo (por creación) para que las filas no salten; las que esperan respuesta siguen resaltadas.
- **Pestañas**: una pestaña por sesión abierta (la × cierra la pestaña, no la sesión), con el selector **Terminal | Chat**, **⊞ Dividir** y **⏻ Terminar** al lado.
- **Barra de teclas** por grupos: `[RESPONDER 1 2 3] [Esc Tab ⇧Tab] [← ↑ ↓ →] ↵ Enter … A− 13 A+ ■ Ctrl+C`. El grupo **Responder** (solo en Terminal; en Chat las respuestas van en la tarjeta) se pone ámbar mientras Claude espera, con tantos números como opciones. Debajo, el prompt **❯ Escribe a Claude…** con el botón de adjuntar y **Enviar ↵**.
- **Barra de estado** abajo: modelo, rama de git, % de contexto, límites de 5h/7d, costo y modo, más el estado de la conexión y el host.
- **Vista dividida**: **⊞ Dividir** pone las pestañas abiertas lado a lado, hasta **4**. El encabezado dice *Vista dividida · N sesiones* y tiene un selector de disposición, **⊞ Cuadrícula | ▥ Columnas | ▤ Filas** (se recuerda), y **✕ Salir**. Cada panel tiene una barra de título con un asa ⠿ para arrastrar, su estado, su atajo **Alt+N** y ✕. En el panel de sesiones, cada sesión muestra su lugar (1–4), o **+** para agregarla. Haz clic en un panel para darle el foco: las teclas y el prompt actúan sobre ese (se ve como un chip, *→ nombre*).
- **Ordenar la vista dividida**: arrastra un panel por su barra de título sobre otro para intercambiarlos, o arrastra una sesión del panel de sesiones sobre una terminal para ponerla en ese lugar (si ya hay 4, reemplaza a esa terminal).
- **Atajos**: **Alt+1…9** abre la sesión N del panel; **Alt+↑ / Alt+↓** va a la anterior o la siguiente, o pasa el foco entre paneles en la vista dividida; **Alt+\\** oculta o muestra el panel de sesiones.

<img src="docs/screenshots/desktop-list.png" alt="Escritorio: riel de íconos, panel de sesiones y terminal" width="100%">
<img src="docs/screenshots/desktop-terminal.png" alt="Escritorio: terminal con la barra de teclas por grupos y la barra de estado" width="100%">
<img src="docs/screenshots/desktop-split.png" alt="Escritorio: vista dividida" width="100%">
<img src="docs/screenshots/desktop-history.png" alt="Chat en escritorio" width="100%">

## El comando `ct`

Solo se pueden manejar desde el celular las sesiones que corren **dentro de tmux**. `bin/ct` convierte eso en la forma normal de abrir Claude:

```bash
make link-ct                     # enlace en ~/.local/bin/ct

cd ~/projects/myapp
ct                               # sesión tmux "myapp" con claude (si ya existe, se une a ella)
ct -N                            # siempre una sesión nueva: myapp-2, myapp-3, …
ct -n api                        # sesión "api" en tmux y en Claude (nombres con espacios, entre comillas)
ct -- --resume                   # sesión nueva pasando argumentos a claude (elegir una conversación anterior)
ct -- --continue                 # sesión nueva que continúa la última conversación
CLAUDE_CMD=claude-work ct        # usar otro comando o alias de tu shell
```

Al salir de Claude te queda un shell en la misma sesión. Para salir de tmux sin cerrar Claude: `Ctrl-b d`.
Si abriste `claude` en una terminal normal, ciérrala y vuelve a abrirla con `ct -- --continue`.

## Configuración

Todo se configura con variables de entorno: en el servicio de systemd, o delante de `make start` / `node server.js`.

| Variable | Por defecto | Para qué |
|---|---|---|
| `PORT` | `7690` | Puerto en el que escucha el servidor. |
| `HOST` | `127.0.0.1` | Dirección en la que escucha. **Déjalo en localhost.** La única entrada prevista es `tailscale serve`. |
| `ALLOWED_LOGINS` | *(vacío)* | Usuarios de Tailscale permitidos por la tailnet (p. ej. `you@example.com`), separados por coma. |
| `ALLOWED_IPS` | *(vacío)* | IPs de Tailscale (`100.x.y.z`) de los dispositivos permitidos, separadas por coma. Si defines ambas listas, la petición debe cumplir **las dos**. |
| `ALLOW_ANY_TAILNET` | *(apagado)* | `1` deja entrar a cualquier dispositivo de tu tailnet cuando ambas listas están vacías. Sin esto, el acceso por la tailnet se rechaza. |
| `CLAUDE_CMDS` | `claude` | Comandos o alias que ofrece *Nueva*, separados por coma; el primero es el de por defecto. Solo se aceptan nombres con `[A-Za-z0-9_.-]`. |
| `PROJECT_ROOTS` | `~/projects:~/code:~/src` | Carpetas (separadas por `:`) cuyos subdirectorios directos con git se listan en *Nueva*. Las que no existen se ignoran. |
| `OFFICE_CONFIG_DIRS` | todas las `~/.claude*` con carpeta `sessions/` | Carpetas de config de Claude (separadas por `:`) que lee la Oficina. |
| `NOTIFY_ON_STOP` | *(apagado)* | `1` avisa a **todos** los dispositivos cada vez que Claude termina y te espera. Sin esto, solo avisa a los que activaron *Ajustes → Avisar al terminar*. |
| `LAPTOP_TERMINAL` | `gnome-terminal --` | Terminal que usa *Abrir en la laptop*; se le agrega `tmux attach-session -t <panel>`. Ej.: `x-terminal-emulator -e` o `kitty`. |
| `DATA_DIR` | `./data` | Dónde se guardan las llaves VAPID (`vapid.json`) y las suscripciones push (`subscriptions.json`). Se crea con permisos 0700; las llaves se generan solas la primera vez. |
| `VAPID_SUBJECT` | `mailto:claude-remote@localhost` | URI de contacto que se envía a los servicios de push. |
| `SHELL` | `/bin/bash` | Shell con el que se crean las sesiones nuevas (interactivo y de login). |
| `CLAUDE_REMOTE_PORT` | `7690` | *(lo lee `hooks/notify.sh`)* Puerto al que llama el hook. |
| `CLAUDE_CMD` | `claude` | *(lo lee `bin/ct`)* Comando o alias que ejecuta `ct`. |

### Comandos de make

| Comando | Qué hace |
|---|---|
| `make install` | `npm ci`: instala dependencias, compila `node-pty` y genera los íconos |
| `make start` | Corre el servidor en primer plano en `$(PORT)` (7690 por defecto) |
| `make link-ct` | Enlaza `bin/ct` y `bin/tsp` en `~/.local/bin` |
| `make install-service` | Instala y activa el servicio de usuario de systemd |
| `make uninstall-service` | Lo desactiva y lo borra |
| `make install-personal-tailnet` / `make uninstall-personal-tailnet` | Instala / quita un segundo `tailscaled` para tu tailnet personal ([dos tailnets](docs/two-tailnets.es.md)); pide sudo |
| `make personal-up` | Inicia sesión de ese segundo daemon en tu tailnet personal |
| `make serve` / `make unserve` | Publica / quita `https://<computadora>.<tailnet>.ts.net` con `tailscale serve` (por el daemon personal si está instalado) |
| `make hooks DIRS="…"` | Registra los hooks de avisos en esas carpetas de configuración de Claude |
| `make status` | Estado del servicio + `tailscale serve status` |

## Modelo de seguridad

> [!WARNING]
> **Quien pueda abrir esta app tiene una terminal en tu computadora.** Puede escribir en tus sesiones de Claude
> y crear sesiones nuevas con tu usuario. Trata ese acceso como si fuera SSH.
> **Nunca** lo expongas con `tailscale funnel`, un proxy inverso ni redirección de puertos.

Qué lo protege:

1. **Solo localhost.** El servidor escucha en `127.0.0.1`. Desde otro dispositivo solo se llega por `tailscale serve`, es decir, desde tu tailnet y con HTTPS.
2. **Revisión de Host / Origin.** Se rechazan las peticiones (y conexiones WebSocket) cuyo `Host` u `Origin` no sea `localhost`/`127.0.0.1`/`[::1]` o `*.ts.net`. Así ninguna página maliciosa abierta en el navegador de tu computadora puede usar el servidor (CSRF, DNS rebinding).
3. **Lista de permitidos de la tailnet, cerrada por defecto.** Lo que llega por `tailscale serve` trae la IP del dispositivo (`X-Forwarded-For`) y el usuario de Tailscale (`Tailscale-User-Login`), ambos puestos por Tailscale. Deben coincidir con `ALLOWED_LOGINS` / `ALLOWED_IPS`. Si ninguna está definida, se rechaza todo lo que venga de la tailnet salvo que actives `ALLOW_ANY_TAILNET=1`. Los rechazos quedan en el log.
4. **El endpoint de hooks es solo local.** `/api/hook` solo acepta llamadas desde `127.0.0.1`, sin `Origin` y sin encabezados de la tailnet.
5. **Validación de entradas.** Se validan los IDs de panel, los nombres de sesión y los comandos (deben estar en `CLAUDE_CMDS`). Los archivos estáticos se limitan a `public/`, las subidas solo aceptan imágenes de hasta 20 MB y documentos (pdf, docx, xlsx, xls) de hasta 32 MB, guardados con permisos privados, y los cuerpos JSON tienen tamaño máximo.
6. **Política de red (opcional).** Agrega el [ejemplo de ACL de Tailscale](docs/tailscale-acl.hujson) para que solo tu celular pueda llegar a la computadora.

¿Encontraste un problema de seguridad? Abre un *security advisory* privado en el repositorio en vez de un issue público.

## Problemas frecuentes

<details>
<summary><b>"No hay conexión con la laptop" al abrir la app</b></summary>

El celular no llega al servidor. La app guarda una página de ayuda la primera vez que la abres con la laptop encendida, y
la muestra cuando no se puede llegar a la laptop (o Tailscale responde 502/503/504 porque el servicio está caído). Revisa que
la laptop esté despierta, que Tailscale esté activo en ambos dispositivos y que el servicio corra
(`systemctl --user restart claude-remote`). La página reintenta cada 5 segundos y carga la app en cuanto la laptop responde. Usa los colores de la app y sigue el tema claro u oscuro.
</details>

<details>
<summary><b>La lista está vacía, pero Claude está corriendo</b></summary>

Solo se detectan las sesiones **dentro de tmux**, y el proceso debe llamarse `claude`. Abre Claude con `ct`
o dentro de `tmux`. Si usas un script envoltorio, asegúrate de que termine haciendo `exec` del binario real de `claude`.
</details>

<details>
<summary><b>403 "prohibido" / "acceso rechazado" en el log</b></summary>

Estás entrando por la tailnet y no estás en la lista de permitidos. Compara `ALLOWED_LOGINS` / `ALLOWED_IPS`
con `tailscale status`. Los dispositivos con tag no tienen usuario, así que usa su IP. El log dice por qué se rechazó cada petición:
`journalctl --user -u claude-remote -f`.
</details>

<details>
<summary><b><code>make serve</code> falla o el certificado no es válido</b></summary>

Activa **MagicDNS** y **HTTPS Certificates** en la consola de Tailscale (página DNS). La primera petición HTTPS puede tardar unos segundos mientras se emite el certificado.
</details>

<details>
<summary><b>El servicio no encuentra <code>node</code>, <code>tmux</code> o <code>claude</code></b></summary>

Los servicios de usuario de systemd no cargan el perfil de tu shell. Pon las carpetas correctas en `Environment=PATH=…`
(con nvm: `%h/.nvm/versions/node/<versión>/bin`). Luego ejecuta `systemctl --user daemon-reload && systemctl --user restart claude-remote`.
</details>

<details>
<summary><b>No llegan los avisos</b></summary>

- Abre la app desde la PWA **instalada** (con HTTPS) y activa **Ajustes → Avisos push**: debe llegar un aviso de prueba.
- Revisa que los hooks estén en la carpeta de configuración que de verdad usa Claude (`make hooks DIRS="…"`) y reinicia Claude.
- No se avisa de una sesión que estás viendo en la app en ese momento.
- Los avisos de "terminó" necesitan **Ajustes → Avisar al terminar** en ese dispositivo, o `NOTIFY_ON_STOP=1` para todos.
</details>

<details>
<summary><b><code>npm install</code> falla al compilar node-pty</b></summary>

Instala las herramientas de compilación con `sudo apt install build-essential python3` y vuelve a correr `make install`.
</details>

<details>
<summary><b>La vista Chat sale como texto plano en vez de chat</b></summary>

No se encontró la transcripción (p. ej. la sesión usa un `CLAUDE_CONFIG_DIR` que el servidor no puede leer, o no es Claude Code), así que muestra el scrollback de tmux.
</details>

<details>
<summary><b>¿Funciona en macOS?</b></summary>

No como anfitrión: usa `/proc` para encontrar los procesos de Claude y sus transcripciones. Se aceptan contribuciones.
</details>

## Contribuir

Los issues y pull requests son bienvenidos. El proyecto es pequeño a propósito:

- **Sin paso de compilación ni frameworks.** `server.js` + `lib/` en el servidor, JS/CSS sin librerías en `public/`.
- **Primero el celular**: botones de 44 px, sin scroll horizontal a 360 px y campos de texto de ≥ 16 px.
- La interfaz está en español. Si agregas textos, mantén el vocabulario existente.
- Corre `node --check` en los archivos que toques y prueba la app en un viewport de celular antes de abrir el PR.

## Licencia

[MIT](LICENSE) © 2026 Edward Gomez
