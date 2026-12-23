<div align="center">

# claude-remote

**Drive the Claude Code sessions running on your computer from your phone.**

A small, self-hosted PWA that lists every Claude Code session running in tmux, shows what each one is doing,
and lets you answer, approve, interrupt and start sessions from anywhere, privately through your Tailscale network.

[![Node ≥ 20](https://img.shields.io/badge/node-%E2%89%A520-3c873a?style=for-the-badge&logo=nodedotjs&logoColor=white)](https://nodejs.org)
[![License: MIT](https://img.shields.io/badge/license-MIT-ff7a45?style=for-the-badge)](LICENSE)
[![PWA](https://img.shields.io/badge/PWA-installable-5a0fc8?style=for-the-badge&logo=pwa&logoColor=white)](#6-install-it-on-your-phone)
[![Tailscale](https://img.shields.io/badge/Tailscale-private-242424?style=for-the-badge&logo=tailscale&logoColor=white)](https://tailscale.com)

**English** · [Español](README.es.md)

<img src="docs/screenshots/hero.png" alt="claude-remote on a phone and a computer: session list with status, live terminal, chat view with a permission card, light and dark themes" width="100%">

</div>

> [!NOTE]
> The app's interface is in **Spanish** (for example, *Nueva* = New, *Espera* = Waiting for you,
> *Trabaja* = Working, *Agente* = Waiting for an agent, *Libre* = Idle, *Parar* / *Detener* = Stop, *Ajustes* = Settings,
> *Sí* = Yes). This README translates every label it mentions.

---

## Contents

- [What it is](#what-it-is)
- [Features](#features)
- [How it works](#how-it-works)
- [Requirements](#requirements)
- [Installation](#installation)
- [Using the app](#using-the-app)
- [The `ct` helper](#the-ct-helper)
- [Configuration](#configuration)
- [Security model](#security-model)
- [Troubleshooting / FAQ](#troubleshooting--faq)
- [Contributing](#contributing)
- [License](#license)

## What it is

You start Claude Code on your computer, it works for a while, and then it stops to ask
*"Do you want to make this edit?"* while you're away from the desk. **claude-remote** lets you
answer from your phone.

It doesn't use any Claude Code "remote" feature. It relies on two things you may already use:

- **tmux**: your Claude Code sessions run inside tmux panes, so they keep running and anyone with the right access can attach to them.
- **Tailscale**: your phone reaches your computer over your private tailnet with real HTTPS (`tailscale serve`), with no open ports and nothing exposed to the internet.

The server is a single Node.js process (no framework, no build step) bound to `127.0.0.1`.

## Features

| | |
|---|---|
| 🗂️ **Session list with live status** | Finds every tmux pane whose process tree runs `claude` and shows it as a card whose header is tinted with its state: **Espera** (waiting for you, solid amber), **Trabaja** (working), **Agente** (waiting for a background agent), **Libre** (idle), **Terminó** (Claude exited) or **Terminal**. Below it, a clean one-line summary of what is happening (the pending question, the spinner line, the agent's task or the first sentence of Claude's last reply) and the target, account, model, context and branch. Permissions and questions can be answered right from the list with the real options Claude shows; swipe a card left (or long-press it) for *Laptop* / *Cerrar*. The list refreshes every 3 s; pull down to refresh it right away. |
| 🖥️ **Terminal \| Chat** | Every session has two sibling views. **Terminal** opens the real tmux session in [xterm.js](https://xtermjs.org) over a WebSocket (the same session you see on your computer, not a copy). **Chat** shows the same conversation as a readable chat that updates live. The choice is remembered per session on each device. |
| 🖱️ **Terminal scrolling** | Scroll the terminal with the mouse wheel on a computer or by swiping on the phone (with momentum). In Claude Code it scrolls the conversation; in a shell, the tmux scrollback (copy mode, which exits on its own when you get back to the bottom). |
| 🛂 **Permission and question card** | When Claude asks something, the chat shows a card with its real options, read from the screen: for permissions, the tool (e.g. `Edit(nuxt.config.ts)`) and the diff or command; for questions, each option with its description, multi-select, and the final review of your answers. An answer is rejected if the prompt on screen already changed. |
| 📊 **Status bar** | Model, git branch, context % with a small bar, 5h/7d usage limits, cost and mode, parsed on the server from Claude Code's statusline on screen (fields that aren't there are hidden). On a computer it also shows the connection state and the host. |
| ⌨️ **Special keys + Parar** | A compact 6-column key pad: `1` `2` `3` to answer menus, `Esc`, `Tab`, `⇧Tab` to switch modes, `←` `↑` `↓` `→`, and a solid red **Parar** (Stop) key that sends **Ctrl+C** only when you **hold** it, so it can't be hit by accident. |
| ✍️ **Prompt box** | Write long prompts comfortably. Multi-line text is sent as a bracketed paste, so line breaks don't submit early. With a hardware keyboard, **Enter** sends and **Shift+Enter** adds a new line. |
| 📎 **Attach images and documents** | Pick a photo or screenshot, or paste one with Ctrl+V on a computer. It is shrunk to a 2000 px maximum on the phone, uploaded to your computer, and Claude attaches it as `[Image #N]`. In Chat it stays as a removable thumbnail until you send the message, and your sent messages show their images. PDF, Word and Excel files work too and appear as file cards. |
| 💬 **Live chat view** | Reads the session's Claude Code transcript (`.jsonl`) and shows it as a chat: your messages, Claude's answers with Markdown and code blocks, and tool calls grouped into collapsible rows. Long commands are split at `&&`, `||` and `|` so they are easy to read, and every command or code block has a copy button. The server pushes transcript changes over Server-Sent Events, so new messages show up about 0.2 s after Claude writes them, and the ones you send appear at once. If no transcript is found, it falls back to the tmux scrollback. |
| 🖼️ **Image viewer** | Image paths (png, jpg, gif, webp) shown in the terminal or the chat are tappable and open full screen, with zoom (pinch, wheel or tap) and a download button. If a message has several images, they open as a gallery: swipe, arrows or thumbnails move between them. Files Claude sends with `SendUserFile` show up in the chat as thumbnails. The server only serves image files, and it resolves symlinks before checking the extension. |
| 📄 **Markdown viewer** | `.md` files Claude sends with `SendUserFile` or names in the chat (absolute, `~` or relative path, or just the file name) open full screen with the markdown rendered: headings, lists, tables, code, and common HTML tags such as `<br>` or `<details>`. A button copies the source. The server only serves `.md` files that the session sent or mentioned; it looks for bare names in the session folder, in folders named in the conversation and in the session's memory folder, and asks which one to open when several match. |
| 🔔 **Push notifications** | With the optional Claude Code hooks, your phone gets a notification when Claude needs permission or your attention, and, if you turn it on for that device, when Claude finishes its turn. Tapping it opens that session. |
| ➕ **New session with project search** | A 3-step stepper (project, command, name) to start Claude in any of your repos: search by name or folder (accents and case ignored, recent ones first) or type a path, and star the folders you use every day as favorites. Choose which command or alias to run (or a plain shell without Claude) and, optionally, a session name. |
| 🔖 **Saved commands** | Save frequent commands or prompts on your computer and insert them into the prompt box, or send them with one tap, from any device. |
| 🧩 **/skills in the chat** | Type `/skills` in the chat to browse the session's skills (user, project and enabled plugins of that account) with search; tap one to write `/name` in the prompt box. |
| 🏢 **Office** | A live map of every Claude Code session on the computer: each session a room, each subagent a desk, and messengers walking between rooms and to your own office when a session needs you. Metadata only, no tokens. |
| 🏷️ **`/rename` titles** | If you named a conversation with Claude Code's `/rename`, that name is shown instead of the folder name. |
| 🪟 **Desktop workspace + split view** | On a computer you get an IDE-like layout: an icon rail, a sessions panel, one tab per open session, and a key bar. Split the open tabs side by side (up to 4) as a grid, columns or rows, or hide the sessions panel to give the terminals the full width. On the phone, tap the terminal title to jump to another session. |
| ⚙️ **Settings** | Theme, terminal font size, push notifications, key pad and vibration options, the keys help, and a read-only view of the server configuration (no secrets), all in one screen. |
| 📱 **Installable PWA** | Add it to your home screen and it opens full screen like a native app. Built mobile-first with safe-area support and big touch targets. The "Consola" look is dense and IDE-like: IBM Plex Sans/Mono, angular corners, small square status indicators and a teal accent, in **light and dark themes** (auto follows the OS). Works fine on desktop too. |

<table>
<tr>
<td align="center"><img src="docs/screenshots/phone-list.png" width="240" alt="Session list"><br><sub>Session list</sub></td>
<td align="center"><img src="docs/screenshots/phone-terminal.png" width="240" alt="Terminal"><br><sub>Live terminal + keys</sub></td>
<td align="center"><img src="docs/screenshots/phone-history.png" width="240" alt="Chat"><br><sub>Chat view</sub></td>
</tr>
<tr>
<td align="center"><img src="docs/screenshots/phone-chat.png" width="240" alt="Chat with a permission card"><br><sub>Permission card in the chat</sub></td>
<td align="center"><img src="docs/screenshots/phone-new-session.png" width="240" alt="New session"><br><sub>New session</sub></td>
<td align="center"><img src="docs/screenshots/phone-settings.png" width="240" alt="Settings"><br><sub>Settings</sub></td>
</tr>
</table>

## How it works

```mermaid
flowchart LR
  P["📱 Phone<br/>PWA in the browser"] -- "HTTPS + WebSocket<br/>inside your tailnet" --> TS["tailscale serve<br/>https://&lt;computer&gt;.&lt;tailnet&gt;.ts.net"]
  TS -- "http://127.0.0.1:7690" --> S["claude-remote<br/>Node.js server"]
  S -- "list-panes / capture-pane<br/>attach (node-pty)" --> T["tmux"]
  T --> C1["claude<br/>(session A)"]
  T --> C2["claude<br/>(session B)"]
  S -. "reads transcripts<br/>~/.claude/projects/*.jsonl" .-> C1
  H["Claude Code hooks<br/>hooks/notify.sh"] -. "POST /api/hook (localhost)" .-> S
  S -. "Web Push" .-> P
```

<details>
<summary>Plain-text version</summary>

```
Phone (PWA) ──HTTPS via Tailscale──▶ tailscale serve ──▶ claude-remote (127.0.0.1:7690) ──▶ tmux ──▶ claude
                                                              ▲
                          Claude Code hook (notify.sh) ───────┘ ──Web Push──▶ phone
```
</details>

- **Discovery**: `tmux list-panes -a`, then for each pane it walks the process tree in `/proc` looking for a process named `claude`.
- **Status**: guessed from what's on screen. A permission or choice prompt means *waiting*, "esc to interrupt" means *working*, "Waiting for N background agent" means *waiting for an agent*, anything else is *idle*. The status bar fields (model, branch, context, limits, cost, mode) are parsed from Claude Code's statusline on screen, and the permission card from the prompt on screen.
- **Terminal**: `node-pty` runs `tmux attach-session -t <pane>` and streams it to xterm.js. Closing the page detaches; it never kills the session. tmux keeps the browser terminal on the alternate screen, so the wheel and swipes are sent to the server instead (throttled to one message per 40 ms) and it scrolls the pane: mouse-wheel events injected into Claude Code with `tmux send-keys -H`, `copy-mode` for a shell.
- **Chat**: finds the session's transcript through `/proc/<pid>/environ` (`CLAUDE_CONFIG_DIR`) and `<config>/sessions/<pid>.json`, then parses the last 8 MB of the `.jsonl`. While the chat is open, `GET /api/panes/:pane/watch` (Server-Sent Events) tells the page every time the transcript changes. Claude writes each text block to the transcript when the block is complete, so a long reply streams in the terminal but appears in the chat when that block finishes.
- **Notifications**: Claude Code `Notification` and `Stop` hooks `curl` the local server, which sends a Web Push (VAPID) to your subscribed devices. No notification is sent for a session you're currently viewing in the app. "Finished" (`Stop`) notifications go to every device with `NOTIFY_ON_STOP=1`, otherwise only to the devices that turned on *Avisar al terminar* (stored per subscription through `POST /api/push/prefs`).

## Requirements

| | |
|---|---|
| **OS** | **Linux.** Session detection reads `/proc`, so macOS and Windows are not supported as the host. Any phone or desktop browser works as the client. |
| **Node.js** | ≥ 20 |
| **Build tools** | `node-pty` is a native module: you need `python3`, `make` and a C++ compiler (`sudo apt install build-essential python3`) |
| **tmux** | `sudo apt install tmux` |
| **markitdown** (optional) | `uv tool install 'markitdown[docx,xlsx,xls]'`, only to attach Word and Excel files |
| **Claude Code** | The `claude` CLI, or a shell alias or wrapper for it |
| **Tailscale** | On the computer and the phone, with **MagicDNS** and **HTTPS certificates** enabled in the admin console (DNS → HTTPS Certificates) |
| **systemd** *(optional)* | To start it automatically as a user service |

## Installation

### 1. Clone and install

```bash
git clone https://github.com/egoan82/claude-remote.git ~/claude-remote
cd ~/claude-remote
make install          # npm ci (builds node-pty and generates the app icons)
```

### 2. Try it locally

```bash
make start            # same as: PORT=7690 node server.js
```

Open <http://localhost:7690> on the same computer. Local access is always allowed.
Start a session in another terminal with `ct` (see [below](#the-ct-helper)) or plain `tmux new -s demo claude`, and it shows up in the list.

### 3. Run it as a service (systemd user unit)

`claude-remote.service` is a **template**. Edit it before installing it:

```ini
WorkingDirectory=%h/claude-remote                   # where you cloned it
Environment=PATH=%h/.local/bin:/usr/local/bin:/usr/bin:/bin   # node, tmux and claude must be here (add nvm's bin if you use it)
Environment=ALLOWED_LOGINS=you@example.com          # your Tailscale login
Environment=ALLOWED_IPS=100.x.y.z,100.a.b.c         # your phone's (and this computer's) Tailscale IPs
Environment=CLAUDE_CMDS=claude                      # commands/aliases offered by "Nueva"
Environment=PROJECT_ROOTS=%h/projects:%h/code       # where your repos live
```

Then:

```bash
make install-service  # copies it to ~/.config/systemd/user and enables it (starts at login)
make status           # service status + tailscale serve status
```

`KillMode=process` makes sure that restarting the service never kills your tmux sessions.
To remove it: `make uninstall-service`.

> [!TIP]
> To keep it running after you log out, enable lingering: `loginctl enable-linger $USER`.

### 4. Publish it to your tailnet

```bash
make serve            # tailscale serve --bg --https=443 http://127.0.0.1:7690
```

Your app is now at `https://<computer>.<tailnet>.ts.net` (shown by `tailscale serve status`), **only inside your tailnet**.
`make unserve` turns it off.

> [!IMPORTANT]
> Access through the tailnet is **denied by default**. Set `ALLOWED_LOGINS` and/or `ALLOWED_IPS`
> (or, if you really want every device in your tailnet to have a shell, `ALLOW_ANY_TAILNET=1`).
> Find the IPs with `tailscale status` / `tailscale ip -4`.

**Optional: lock it down at the network level.** [`docs/tailscale-acl.hujson`](docs/tailscale-acl.hujson) is an example
Tailscale policy where only your phone can reach your computer. Replace the example hosts and IPs with your own,
merge it into *Access controls* in the Tailscale admin console, and use *Preview rules* before saving.

**Is the computer already on another tailnet (for example, your employer's)?** The Tailscale client keeps only one
account active at a time. [docs/two-tailnets.md](docs/two-tailnets.md) shows how to run a second `tailscaled` in
userspace mode so the computer stays on both and the app is published only on your personal tailnet.

### 5. Push notifications (optional)

Register the hooks in every Claude Code config directory you use:

```bash
make hooks DIRS="~/.claude"
# several configs (e.g. a work profile using CLAUDE_CONFIG_DIR=~/.claude-work):
make hooks DIRS="~/.claude ~/.claude-work"
```

This adds a `Notification` and a `Stop` hook that run `hooks/notify.sh`. The script is idempotent, and it backs up
`settings.json` to `settings.json.bak-claude-remote` before writing. The hook never blocks Claude: it uses a 3 s timeout
and always exits 0, so nothing happens if the server is down.

- You get a notification when Claude **needs permission** or **your attention**.
- "Finished and waiting for your next message" notifications are **off by default** because they're too frequent. Turn them on per device in **Ajustes → Avisar al terminar** (Settings → Notify when finished), or for every device with `NOTIFY_ON_STOP=1`.
- If the hook can't reach the server on 7690 (custom port), set `CLAUDE_REMOTE_PORT` in the environment Claude runs in.

### 6. Install it on your phone

1. Open Tailscale on the phone, then open `https://<computer>.<tailnet>.ts.net` in the browser.
2. **Android/Chrome**: menu ⋮ → *Add to Home screen*. **iPhone/Safari**: Share → *Add to Home Screen*.
3. Open it from the home screen, then go to **Ajustes** (Settings) and turn on **Avisos push** (push notifications). A test notification confirms it works.

HTTPS is required both to install the PWA and to receive push, which is why it goes through `tailscale serve`.

## Using the app

### Session list

<p align="center"><img src="docs/screenshots/phone-list.png" width="260" alt="Session list"></p>

Every Claude Code session running in tmux appears as a card with three lines:

1. **Header** tinted with the state colour: a status square, the name (the `/rename` title, or the folder name), a laptop icon when a laptop terminal has it open, and how long ago it was active. The card waiting for you has a solid amber header and an amber border.
2. **State + summary**, in plain Spanish instead of raw screen text (prompts like `? for shortcuts`, numbered options and box borders are dropped):
   - **Espera** (waiting for you): the question, e.g. *¿Editar CartSummary.tsx?* (Edit CartSummary.tsx?). These cards are sorted first on the phone.
   - **Trabaja** (working): Claude's spinner line, e.g. *Testing… · 34s · 1.2k tokens*.
   - **Agente / N agentes** (waiting for background agents): the first agent and its task, e.g. *Explore: Mapping the storage layer*.
   - **Pregunta** (question): Claude ended its turn with a question in plain text (no menu). It counts under *Atención* and clears as soon as you write to the session.
   - **Libre** (idle): the first sentence of Claude's last reply.
   - **Terminó** (Claude exited): *Toca para retomar o empezar otra* (tap to resume or start another).
   - **Terminal** (a plain terminal opened from **Nueva**, hollow square): the last `$ command`.
3. **Details**: the tmux target (`session:window.pane`), the Claude account (from `CLAUDE_CONFIG_DIR`, e.g. `~/.claude-work` → `work`), model, context % and git branch.

A card that is waiting shows the options Claude offers, e.g. **1 Sí**, **2 Siempre**, **3 No** (Yes / Always / No) for a permission, or the options of a question, and answers right from the list. **No** also opens the session so you can explain. Multi-select questions, and menus that can't be read, show **Abrir para responder** (Open to answer).

**Filters**: tabs with counts on the phone, **Todas · Atención · Activas · Libres** (All · Needs attention · Working or waiting for agents · Idle); a **Todas / Atención / Activas** segment on a computer. The choice is remembered.

**Actions** live outside the card: on the phone, **swipe a card left** to reveal **Laptop** (open it in a terminal on the laptop, when none has it open; uses `LAPTOP_TERMINAL`) and **Cerrar** (Close), or **long-press** it for a sheet with *Abrir* (Open), *Abrir en la laptop*, *Copiar target* (Copy target) and *Cerrar la sesión*. On a computer, hovering a card swaps the time for the laptop and × buttons. Closing asks for confirmation; the conversation is kept, so you can resume it with `ct -- --resume`. A Claude session that is open in a laptop terminal can't be closed from the app, so nobody's session is cut off.

A Claude session with no terminal attached (for example, you closed the tab without exiting Claude) keeps running in the background and is not an error.

Tap a card to open it. The list refreshes every 3 seconds while visible; pull down to refresh it right away.
With no sessions you get an empty state that explains how to start one. If the server can't be reached, a red banner says so.

### New session (“Nueva”)

<p align="center"><img src="docs/screenshots/phone-new-session.png" width="240" alt="New session stepper">&nbsp;&nbsp;<img src="docs/screenshots/phone-new-folder.png" width="240" alt="Folder browser"><br><sub><b>repos</b>: your git repos · <b>carpetas</b>: browse any folder</sub></p>

Tap **Nueva** (full screen on the phone, a dialog on a computer). It is a 3-step stepper:

1. **Proyecto**: search your repos. The chips **★ favoritos | repos | carpetas** (favorites | repos | folders) above the list pick the source. Every git repository directly inside a `PROJECT_ROOTS` folder is listed under **repos**. The search matches name and parent folder, ignores accents and case, and shows recently used projects first. You can also type a path starting with `/` or `~/`. **Enter** picks the first result. **carpetas** browses any folder instead: tap a folder to open and select it, `..` goes up one level. Once a folder is picked, **★ Favorito** next to it adds it to the favorites (tap again to remove; × in the list also removes it). Favorites are stored in `data/favorites.json`, so every device shares them, and the stepper opens on favorites whenever you have any.
2. **Comando**: a segment with each command or alias from `CLAUDE_CMDS`, plus **shell** for a plain interactive shell in that folder without Claude (with no folder chosen it starts in `~`). It remembers your last choice.
3. **Nombre** (optional): session name, in tmux and in Claude (passed as `--name`, like `ct -n`). The placeholder shows the default: the folder name, with `-2`, `-3`… added if that name is taken.

The footer shows an informational preview, `$ tmux new-session -d -s <name> -c <dir> <cmd>`, and **Crear sesión** (Create session) starts it detached. Under the hood the command runs through `$SHELL -ilc '<cmd>; exec $SHELL -il'`, an interactive login shell, so your aliases and PATH work, and you get a shell back when Claude exits.

### Terminal

<p align="center"><img src="docs/screenshots/phone-terminal.png" width="260" alt="Terminal view"></p>

The real tmux session, live. The header shows the session name (tap it to open the **session switcher**, a sheet with all your sessions; a badge counts the other ones waiting for a reply), the **Terminal | Chat** switch (see [Chat](#chat)), and a red **end session** button (power icon) that, after confirming, types `/exit` into Claude so it prints its usual exit summary and the shell stays open (only shown while Claude is running). Below it, the **status strip** shows the model, git branch, context % with a small bar, 5h/7d usage limits, cost and mode, read from Claude Code's statusline (fields that aren't on screen are hidden). The connection reconnects automatically. Once Claude has exited, a strip above the keys offers **Retomar** (Resume: reopens the same conversation with `--resume <id>`, read from Claude's exit message, or `--continue`) and **+ Nueva** (a fresh conversation), both using the command the session was started with.

The phone key pad is a 6-column grid. In **Terminal** it has two rows: `1 2 3 Esc ⇧Tab Parar`, then a wide accent **Tab** at the bottom left and `← ↑ ↓ →`.

| Key | Sends | Use it for |
|---|---|---|
| **Parar** (Stop) | `Ctrl+C` | Interrupt / stop Claude. It's a solid red key you must **hold for about 0.6 s**: it fills up, then sends Ctrl+C with a vibration. A short tap only shows *Mantén para detener* (hold to stop). It does nothing while Claude is idle or within 2.5 s of the last stop (*Claude ya está libre* / *Ya se detuvo*), because a second Ctrl+C would quit Claude. Terminals always get it. |
| `1` `2` `3` | the digit | Answer numbered menus ("1. Yes / 2. … / 3. No") |
| **Esc** | `Esc` | Cancel / go back in Claude's UI |
| **Tab** | `Tab` | Autocomplete |
| **⇧Tab** | `Shift+Tab` | Cycle modes (e.g. auto-accept edits / plan mode) |
| ↑ ↓ | arrow keys | Move through menus and prompt history |
| ← → | arrow keys | Move the cursor inside what you are typing |

There is no Enter key on the phone: the send button with an empty box sends **Enter**. The terminal font size (`A−`/`A+` on a computer) is in [Settings](#settings-ajustes) on the phone, and so is **Qué hace cada tecla** (What each key does), the help that lists every key and button with its icon.

The keys never steal focus, so the phone keyboard stays open.

**Prompt box**: type and tap the send button (**Enviar**). Sending an empty box just presses Enter.
Multi-line prompts are sent as a bracketed paste. With a hardware keyboard, **Enter** sends and **Shift+Enter** adds a new line (Ctrl/⌘+Enter also sends).

**📎 Attach image**: pick an image (png, jpg, gif, webp, up to 20 MB). On a computer you can also paste an image with **Ctrl+V** in the terminal or the prompt box. Large photos are resized to 2000 px and re-encoded as JPEG on the phone.
The file is saved on the computer in `$TMPDIR/claude-remote-uploads/` (mode 0700, deleted after a day), and Claude attaches it as `[Image #N]`. In Chat it stays as a removable thumbnail until you send; in Terminal its path is pasted right away.
Documents (pdf, docx, xlsx, xls, up to 32 MB) use the same button. Claude reads PDFs directly; Word and Excel files are converted to Markdown on the computer with [markitdown](https://github.com/microsoft/markitdown), and Claude gets the path of both the copy and the original. Without markitdown only the original is sent.

**🔖 Saved commands**: the bookmark button next to the prompt box opens your saved commands. Tap one to insert it into the box (to review it first), or ▶ to send it right away; edit or delete them there too. A search box at the top filters them by name or text (accents and case ignored). Whatever is already typed in the box is pre-filled so you can save it. They are stored on the computer in `data/snippets.json`, so every device sees the same list.

**🧩 /skills**: in Claude Code's terminal, `/skills` opens an interactive menu that never reaches the transcript, so the chat would show nothing. Sending `/skills` from the chat instead opens a sheet with the skills that session can use, read from disk for its account (its `CLAUDE_CONFIG_DIR`): `<config>/skills`, the project's `.claude/skills` (and its parent folders) and the skills of enabled plugins (`plugin:skill`). A search box filters by name, description or source; tapping one writes `/name ` in the prompt box. Skills built into Claude Code itself are not files, so they are not listed.

<p align="center"><img src="docs/screenshots/phone-help.png" width="240" alt="Key help">&nbsp;&nbsp;<img src="docs/screenshots/phone-snippets.png" width="240" alt="Saved commands">&nbsp;&nbsp;<img src="docs/screenshots/phone-ended.png" width="240" alt="After ending Claude: Retomar or Nueva">&nbsp;&nbsp;<img src="docs/screenshots/phone-switcher.png" width="240" alt="Session switcher"><br><sub>Key help (Settings) · Saved commands · After /exit: Retomar or Nueva · Session switcher</sub></p>

### Chat

<p align="center"><img src="docs/screenshots/phone-history.png" width="260" alt="Chat view">&nbsp;&nbsp;<img src="docs/screenshots/phone-chat.png" width="260" alt="Chat view with a permission card"><br><sub>Chat view · Permission card</sub></p>

Claude sessions open in **Chat**, a readable version of the whole conversation; switch to **Terminal** in the header for the live one (shells and ended sessions open there). If you switch, the choice is remembered per session on each device, and the chat updates live: the server pushes transcript changes over Server-Sent Events, so new messages show up about 0.2 s after Claude writes them, and the messages you send appear at once. While you wait, a row at the bottom shows what Claude is doing, like the session card: its state (**TRABAJA** working, **AGENTE** waiting for an agent) with animated dots, the spinner line from the terminal (e.g. `Testing… · 34s · ↓ 1.2k tokens`), the tool it is running and any background agents.

> [!NOTE]
> Claude Code writes each text block to the transcript only when the block is complete, so a long reply streams in the terminal but shows up in the chat when that block finishes.

- **Permission card**: when Claude asks for permission, a card shows the tool (e.g. `Edit(nuxt.config.ts)`), the diff for edits (− lines in red, + lines in green) or the command to run, and one button per option of the real prompt on screen, e.g. **1 · Sí**, **2 · Sí, toda la sesión**, **3 · No, explicar** (Yes · Yes, for the whole session · No, explain).
- **Question card**: when Claude asks a question, the card shows it with each option and its description, **Escribir otra respuesta** (type another answer) and **Hablarlo con Claude** (chat about this). Multi-select questions have checkboxes and **Continuar →** (Continue), and the last step reviews your answers before **Enviar respuestas** (Submit answers). A menu that can't be read is shown as it is on screen.
- **Progress notes**: the short notes the terminal marks as *summary* also appear in the chat, with the same tag. Claude's private reasoning is not shown.
- **Keys in the chat** (phone): answers are in the card; the pad shows `Tab Esc ⇧Tab ⌨ teclas Parar`; **⌨ teclas** (keys) expands the full key pad.
- **Your messages** are on the right in bubbles. **Claude's** are on the left with Markdown: headings, lists, bold, inline code and horizontally scrollable code blocks with syntax highlighting (the declared language, or detected when it is clear).
- **Tool calls** appear as compact rows with an icon per type (terminal for Bash, file for Read/Edit/Write, magnifier for Grep/Glob, globe for web tools, robot for agents). Consecutive calls collapse into **“N herramientas”**; tap to expand.
- **Timestamps** (HH:MM) and day separators (*Hoy* = today, *Ayer* = yesterday).
- **Plugin context** injected at session start (e.g. claude-mem, context-mode) and the **compaction summary** show up as collapsed cards with their source and size; tap to read them.
- **⌕ buscar** (search) opens a search bar (case- and accent-insensitive) over messages, commands and plugin notes. Matches are highlighted; the counter and ↑ ↓ (or Enter / Shift+Enter) jump between them, newest first, loading older messages and opening collapsed cards as needed.
- **⚒** hides or shows tool calls and is remembered on the device. **Ir al final** jumps to the bottom. Long conversations render the last 300 messages first; **Cargar anteriores** loads earlier ones.
- **Images**: the ones you attach and the files Claude sends with `SendUserFile` appear as thumbnails, and image paths in messages are links. Tapping one opens the image viewer with the images of that message (also reachable by tapping an image path in the terminal).
- **Markdown files**: `.md` paths in messages and `.md` files sent with `SendUserFile` open in the markdown viewer.
- If the transcript can't be found (e.g. a session not started by Claude Code), it shows the tmux scrollback as plain text.

<p align="center"><img src="docs/screenshots/phone-viewer.png" width="240" alt="Image viewer"><br><sub>Image viewer: swipe between the images of a message, pinch or tap to zoom, download from the header</sub></p>

Transcript content is always HTML-escaped before formatting.

### Settings (“Ajustes”)

<p align="center"><img src="docs/screenshots/phone-settings.png" width="260" alt="Settings screen"></p>

A screen of its own (full screen on the phone; the gear in the icon rail on a computer):

- **Apariencia** (Appearance): **Tema** (Theme) `auto | claro | oscuro` (auto | light | dark; auto follows the OS), **Letra terminal** (terminal font size, − N px +), and **Terminal oscura en tema claro** (keep the terminal dark in the light theme, on by default) and **Tema de la oficina** (Office theme: `app | claro | oscuro`, it can differ from the app).
- **Avisos** (Notifications): **Avisos push** subscribes or unsubscribes this device (it replaces the old 🔔 button; turning it off unsubscribes the device). **Avisar al terminar** (Notify when finished) also notifies this device every time Claude finishes its turn. **Mostrar teclas** (Show keys) and **Vibrar al tocar teclas** (Vibrate on key press).
- **Ayuda** (Help): **Qué hace cada tecla** (What each key does), the key help that used to be behind the **?** button.
- **Servidor · solo lectura** (Server · read only): `CLAUDE_CMDS`, `PROJECT_ROOTS`, `ALLOWED_LOGINS` (shortened), `LAPTOP_TERMINAL` and `NOTIFY_ON_STOP`, read from `GET /api/config`, which exposes no secrets. Change them in the environment (see [Configuration](#configuration)).
- The footer shows the app version and commit.

Theme, font size and the toggles are stored on each device.

### Office (“Oficina”)

<p align="center"><img src="docs/screenshots/office-flow.gif" width="100%" alt="The office: sessions, subagents and messengers moving between them (demo data)"></p>

A live map of **every** Claude Code session on the computer, from every config folder (`~/.claude`, `~/.claude-work`…), opened with the **▦** button. Each session is a room, each subagent a desk with a person showing its type and what it is doing (*busca*, *lee*, *edita*, *ejecuta*, *piensa*…), and the room's walls take the state colour. Rooms are grouped by account (*wing*).

- **Your office** (“Tú”), always at the top: every session waiting for you sends a messenger that queues at your door with an amber envelope (**?** question, **lock** permission, **bell** your turn), and it walks back in teal when you answer. Above the map, the strip of pending items (oldest first) opens each session with one tap. Your office is decoration only: tapping it does nothing.
- **Messengers between sessions**: `SendMessage` between sessions walks from door to door along the corridors; replies carry ↩.
- **Flujo** (Flow): a side panel (a foldable sheet on the phone) with the messages and what changed since you opened the office: subagents starting or finishing, sessions opening, closing or waiting for you. Tap a message to replay its walk.
- **Todas / Atención / Activas** filters, one tab per wing, and **Mapa | Lista** (the list is the same information as text, the accessible alternative to the map).
- On a computer the map **fits the window** with no scrollbars: it picks the layout that looks largest, letting wings share a row. Only when it would shrink below ~55 % does it scroll instead. On the phone it is one column you scroll.
- Tap a room to open that session; **Back** then returns to the office (opened from the list, it returns to the list).
- **Desacoplar** (Detach): a floating always-on-top window in desktop Chrome (Document Picture-in-Picture), or a movable mini window elsewhere, so you can watch it while you use the chat. The ↗ button opens it in a separate window for a second monitor.
- It has its own light/dark theme in Settings (*Tema de la oficina*).

It shows **metadata only, never conversation text**, and uses no tokens: it reads files Claude Code already writes (`sessions/<pid>.json`, the transcripts and the subagents' `.meta.json`), served by `GET /api/office` and `GET /api/office/watch` (SSE). `OFFICE_CONFIG_DIRS` picks the folders to read; `node scripts/office-dump.mjs [--watch] [--json]` prints what it detects. The GIF above uses invented data and can be re-recorded with the scripts in [`docs/office-demo/`](docs/office-demo/).

<p align="center"><img src="docs/screenshots/phone-office.png" width="240" alt="Office on the phone">&nbsp;&nbsp;<img src="docs/screenshots/phone-office-list.png" width="240" alt="Office list view"><br><sub>Office on the phone · List view</sub></p>

<img src="docs/screenshots/desktop-office.png" alt="Office on a computer, fitted to the window" width="100%">
<img src="docs/screenshots/desktop-office-light.png" alt="Office with the light theme" width="100%">

### Desktop

On a screen 1024 px or wider you get an IDE-like workspace:

- **Icon rail** on the left: **Sesiones** (Sessions; toggles the sessions panel, also **Alt+\\**, remembered), **Nueva** (New), **Comandos guardados** (Saved commands), **Chat**, **Oficina** (Office) and **Ajustes** (Settings).
- **Sessions panel**: the session list with a stable order (by creation) so rows don't jump around; sessions waiting for you are still highlighted.
- **Tabs**: one tab per open session (× closes the tab, not the session), with the **Terminal | Chat** segment, **⊞ Dividir** (Split) and **⏻ Terminar** (End session) next to them.
- **Key bar** in groups: `[RESPONDER 1 2 3] [Esc Tab ⇧Tab] [← ↑ ↓ →] ↵ Enter … A− 13 A+ ■ Ctrl+C`. The **Responder** (Answer) group (Terminal only; in Chat the card has the answers) turns amber while Claude waits, with as many numbers as there are options. Below it, the prompt **❯ Escribe a Claude…** (Write to Claude…) with the attach button and **Enviar ↵** (Send).
- **Status bar** at the bottom: model, git branch, context %, 5h/7d limits, cost and mode, plus the connection state and the host.
- **Split view**: **⊞ Dividir** puts the open tabs side by side, up to **4**. The header reads *Vista dividida · N sesiones* (Split view · N sessions) and has a layout segment, **⊞ Cuadrícula | ▥ Columnas | ▤ Filas** (grid | columns | rows, remembered), and **✕ Salir** (Exit). Each panel has a title bar with a ⠿ drag handle, its status, its **Alt+N** shortcut and ✕. In the sessions panel, every session shows its slot (1–4), or **+** to add it. Click a panel to focus it: the keys and the prompt act on the focused one (shown as a chip, *→ name*).
- **Arrange the split**: drag a panel by its title bar onto another to swap them, or drag a session from the panel onto a terminal to put it in that spot (it replaces that terminal when 4 are already open).
- **Shortcuts**: **Alt+1…9** opens session N of the panel; **Alt+↑ / Alt+↓** goes to the previous/next session, or moves focus between panels in split view; **Alt+\\** hides or shows the sessions panel.

<img src="docs/screenshots/desktop-list.png" alt="Desktop: icon rail, sessions panel and terminal" width="100%">
<img src="docs/screenshots/desktop-terminal.png" alt="Desktop: terminal with the grouped key bar and the status bar" width="100%">
<img src="docs/screenshots/desktop-split.png" alt="Desktop: split view" width="100%">
<img src="docs/screenshots/desktop-history.png" alt="Desktop chat" width="100%">

## The `ct` helper

Only sessions running **inside tmux** can be driven from the phone. `bin/ct` makes that the default way to start Claude:

```bash
make link-ct                     # symlink to ~/.local/bin/ct

cd ~/projects/myapp
ct                               # tmux session "myapp" running claude (attaches if it already exists)
ct -N                            # always a new session: myapp-2, myapp-3, …
ct -n api                        # session named "api" in tmux and in Claude (quote names with spaces)
ct -- --resume                   # new session, passing arguments to claude (pick an old conversation)
ct -- --continue                 # new session continuing the last conversation
CLAUDE_CMD=claude-work ct        # use another command or shell alias
```

When Claude exits you keep a shell in the same session. Detach without closing Claude with `Ctrl-b d`.
If you started `claude` in a normal terminal, close it and reopen it with `ct -- --continue`.

## Configuration

All settings are environment variables. Put them in the systemd unit, or prefix them to `make start` / `node server.js`.

| Variable | Default | Description |
|---|---|---|
| `PORT` | `7690` | Port the server listens on. |
| `HOST` | `127.0.0.1` | Bind address. **Keep it on localhost.** `tailscale serve` is the only intended way in. |
| `ALLOWED_LOGINS` | *(empty)* | Comma-separated Tailscale logins (e.g. `you@example.com`) allowed through the tailnet. |
| `ALLOWED_IPS` | *(empty)* | Comma-separated Tailscale IPs (`100.x.y.z`) of the devices allowed through the tailnet. If both lists are set, a request must match **both**. |
| `ALLOW_ANY_TAILNET` | *(off)* | `1` allows any device in your tailnet when both lists above are empty. Without it, tailnet access is rejected. |
| `CLAUDE_CMDS` | `claude` | Comma-separated commands or shell aliases offered in *Nueva*; the first is the default. Only `[A-Za-z0-9_.-]` names are accepted. |
| `PROJECT_ROOTS` | `~/projects:~/code:~/src` | Colon-separated folders whose direct children that are git repos are listed in *Nueva*. Missing folders are skipped. |
| `OFFICE_CONFIG_DIRS` | every `~/.claude*` with a `sessions/` folder | Colon-separated Claude config folders the Office reads. |
| `NOTIFY_ON_STOP` | *(off)* | `1` sends a push to **every** device each time Claude finishes and waits for you. Without it, only the devices that turned on *Ajustes → Avisar al terminar* get it. |
| `LAPTOP_TERMINAL` | `gnome-terminal --` | Terminal command used by *Abrir en la laptop*; `tmux attach-session -t <pane>` is appended. E.g. `x-terminal-emulator -e` or `kitty`. |
| `DATA_DIR` | `./data` | Where VAPID keys (`vapid.json`) and push subscriptions (`subscriptions.json`) are stored. Created with mode 0700 and generated on first run. |
| `VAPID_SUBJECT` | `mailto:claude-remote@localhost` | Contact URI sent to push services. |
| `SHELL` | `/bin/bash` | Shell used to start new sessions (as an interactive login shell). |
| `CLAUDE_REMOTE_PORT` | `7690` | *(read by `hooks/notify.sh`)* Port the hook posts to. |
| `CLAUDE_CMD` | `claude` | *(read by `bin/ct`)* Command or alias `ct` runs. |

### Make targets

| Target | What it does |
|---|---|
| `make install` | `npm ci`: installs dependencies, builds `node-pty`, generates the icons |
| `make start` | Runs the server in the foreground on `$(PORT)` (default 7690) |
| `make link-ct` | Symlinks `bin/ct` and `bin/tsp` into `~/.local/bin` |
| `make install-service` | Installs and enables the systemd user unit |
| `make uninstall-service` | Disables and removes it |
| `make install-personal-tailnet` / `make uninstall-personal-tailnet` | Installs / removes a second `tailscaled` for your personal tailnet ([two tailnets](docs/two-tailnets.md)); asks for sudo |
| `make personal-up` | Logs that second daemon in to your personal tailnet |
| `make serve` / `make unserve` | Publishes / unpublishes `https://<computer>.<tailnet>.ts.net` with `tailscale serve` (through the personal daemon if it is installed) |
| `make hooks DIRS="…"` | Registers the push-notification hooks in those Claude config dirs |
| `make status` | Service status + `tailscale serve status` |

## Security model

> [!WARNING]
> **Anyone who can open this app has a shell on your computer.** They can type into your Claude sessions,
> and start new ones, as your user. Treat access to it like SSH access.
> **Never** expose it with `tailscale funnel`, a reverse proxy or port forwarding.

What protects it:

1. **Localhost only.** The server binds to `127.0.0.1`. The only way in from another device is `tailscale serve`, i.e. from inside your tailnet, over HTTPS.
2. **Host / Origin checks.** Requests (and WebSocket upgrades) whose `Host` or `Origin` isn't `localhost`/`127.0.0.1`/`[::1]` or `*.ts.net` are rejected. A malicious web page open in your desktop browser can't drive the server (CSRF, DNS rebinding).
3. **Tailnet allowlist, closed by default.** Requests arriving through `tailscale serve` carry the device IP (`X-Forwarded-For`) and the Tailscale login (`Tailscale-User-Login`), both set by Tailscale. They must match `ALLOWED_LOGINS` / `ALLOWED_IPS`. With neither set, everything from the tailnet is rejected unless you opt in with `ALLOW_ANY_TAILNET=1`. Rejections are logged.
4. **Hook endpoint is local-only.** `/api/hook` only accepts calls from `127.0.0.1` without an `Origin` and without tailnet headers.
5. **Input validation.** Pane ids, session names and commands are validated (commands must be in `CLAUDE_CMDS`), static file paths are confined to `public/`, uploads are limited to images ≤ 20 MB and documents (pdf, docx, xlsx, xls) ≤ 32 MB, stored with private permissions, and JSON bodies are size-limited.
6. **Network policy (optional).** Add the [Tailscale ACL example](docs/tailscale-acl.hujson) so only your phone can reach the computer at all.

Found a security issue? Please open a private security advisory on the repository instead of a public issue.

## Troubleshooting / FAQ

<details>
<summary><b>"No hay conexión con la laptop" when opening the app</b></summary>

The phone can't reach the server. The app caches a help page the first time you open it with the laptop on, and shows it
whenever the laptop is unreachable (or Tailscale answers 502/503/504 because the service is down). Check that the laptop is
awake, that Tailscale is on in both devices, and that the service runs (`systemctl --user restart claude-remote`).
The page retries every 5 seconds and loads the app as soon as the laptop answers. It uses the app's colors and follows the light/dark theme.
</details>

<details>
<summary><b>The list is empty, but Claude is running</b></summary>

Only sessions **inside tmux** are detected, and the process must be named `claude`. Start Claude with `ct`,
or inside `tmux`. If you use a wrapper script, make sure it ends up `exec`-ing the real `claude` binary.
</details>

<details>
<summary><b>403 “prohibido” / “acceso rechazado” in the server log</b></summary>

You're coming through the tailnet and you aren't on the allowlist. Check `ALLOWED_LOGINS` / `ALLOWED_IPS`
against `tailscale status`. Tagged devices have no user login, so use their IP. The server log says why each request was rejected:
`journalctl --user -u claude-remote -f`.
</details>

<details>
<summary><b><code>make serve</code> fails or the certificate is invalid</b></summary>

Enable **MagicDNS** and **HTTPS Certificates** in the Tailscale admin console (DNS page). The first HTTPS request can take a few seconds while the certificate is issued.
</details>

<details>
<summary><b>The service can't find <code>node</code>, <code>tmux</code> or <code>claude</code></b></summary>

systemd user units don't load your shell profile. Put the right directories in the unit's `Environment=PATH=…`
(for nvm: `%h/.nvm/versions/node/<version>/bin`). Then run `systemctl --user daemon-reload && systemctl --user restart claude-remote`.
</details>

<details>
<summary><b>No push notifications</b></summary>

- Open the app from the **installed** PWA over HTTPS and turn on **Ajustes → Avisos push**: you should get a test notification.
- Make sure the hooks are installed in the config dir Claude actually uses (`make hooks DIRS="…"`), then restart Claude.
- Notifications are skipped for a session you're viewing in the app at that moment.
- "Finished" notifications need **Ajustes → Avisar al terminar** on that device, or `NOTIFY_ON_STOP=1` for every device.
</details>

<details>
<summary><b><code>npm install</code> fails building node-pty</b></summary>

Install the build tools: `sudo apt install build-essential python3`, then `make install` again.
</details>

<details>
<summary><b>The Chat view shows plain text instead of a chat</b></summary>

The transcript couldn't be located (e.g. the session was started with a custom `CLAUDE_CONFIG_DIR` the server can't read, or it isn't Claude Code), so it fell back to the tmux scrollback.
</details>

<details>
<summary><b>Does it work on macOS?</b></summary>

Not as the host: it reads `/proc` to find Claude processes and their transcripts. Contributions welcome.
</details>

## Contributing

Issues and pull requests are welcome. The project is intentionally small:

- **No build step and no framework.** `server.js` + `lib/` on the server, vanilla JS/CSS in `public/`.
- Keep it **mobile-first**: 44 px touch targets, no horizontal scroll at 360 px, inputs ≥ 16 px.
- UI text is in Spanish. If you add strings, keep them consistent with the existing vocabulary.
- Run `node --check` on the files you touch and try the app on a phone-sized viewport before opening a PR.

## License

[MIT](LICENSE) © 2026 Edward Gomez
