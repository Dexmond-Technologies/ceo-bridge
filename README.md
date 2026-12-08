# CEO Bridge

**A futuristic, zero-clutter executive command console for founders and CEOs — powered by a single `deck.json` file.**

![CEO Bridge Arctic Cyan HUD Demo](assets/demo-hud.gif)

### 1-Line Install (Linux GNOME 40–48)
```bash
git clone --depth 1 https://github.com/Dexmond-Technologies/ceo-bridge.git && ./ceo-bridge/install.sh
```

Built by [Dexmond Technologies](https://dexmond.com) and released under the MIT license, **CEO Bridge** turns your desktop into a full-bleed, squared-geometry command deck with one-click access to your company links, standalone webapps, local tools, and live service health switches.

---

## Two Ways to Run It

### 1. Native Linux / GNOME Wallpaper HUD (GNOME 40–48)
- Mounts directly onto the **desktop wallpaper layer** — always behind open windows, **zero browser memory overhead**.
- **Top-bar toggle (`■ BRIDGE`)** shows or hides the HUD in one click.
- **Live telemetry header:** real-time digital clock, battery %, CPU temperature, and RAM usage.
- **Auto-reloads** automatically whenever you save `~/.config/ceo-bridge/deck.json`.
- Supports both **GNOME 40–44** (Rocky Linux 9, RHEL 9, Ubuntu 22.04, Debian 12) and **GNOME 45–48** (Fedora 40+, Ubuntu 24.04+, Arch).

### 2. Cross-Platform Web Console (macOS, Windows & Linux)
- Zero-dependency static HTML console (`web/index.html`) using the exact same Arctic Cyan HUD aesthetic and `deck.json` format.
- Includes an in-browser **Edit Links (JSON)** modal + **Import / Export `deck.json`** so you can visually customize your links and save them locally or export directly to your Linux desktop.

---

## Quick Start

### Linux (GNOME Wallpaper HUD)
```bash
git clone https://github.com/Dexmond-Technologies/ceo-bridge.git
cd ceo-bridge
./install.sh
```

`install.sh` automatically:
1. Detects your GNOME Shell version (`legacy` for 40–44 or `esm` for 45–48) and installs the extension.
2. Installs `ceo-bridge-action` and `ceo-bridge-status` into `~/.local/bin/`.
3. Copies the starter config to `~/.config/ceo-bridge/deck.json` (without overwriting an existing one).

> **Wayland note:** After first install, log out and log back in once so GNOME Shell discovers the new extension, then run `gnome-extensions enable ceo-bridge@dexmond.com`.

### macOS / Windows / Any Browser
```bash
git clone https://github.com/Dexmond-Technologies/ceo-bridge.git
open ceo-bridge/web/index.html        # macOS
# or double-click ceo-bridge/web/index.html on Windows
```
Click **EDIT LINKS (JSON)** in the top right to replace the starter links with your own dashboards, CRM, mail, calendar, and internal consoles.

---

## Customizing Your Own Links (`~/.config/ceo-bridge/deck.json`)

Every section, tile, accent color, brand title, and service switch is defined in one JSON file:

```json
{
  "brand": {
    "title": "■ ACME CORP // CEO BRIDGE",
    "subtitle": "FOUNDER WORKSPACE // LINKS, APPS & OPS",
    "panelLabel": "BRIDGE",
    "readyMessage": "[READY] SYS > ACME COMMAND BRIDGE ONLINE"
  },
  "sections": [
    {
      "id": "comms",
      "title": "01 // COMMS & MEETINGS",
      "meta": "CHANNEL MATRIX",
      "accent": "cyan",
      "tiles": [
        {
          "code": "01",
          "name": "Executive Mail",
          "tag": "MAIL",
          "sub": "Standalone Inbox Window",
          "type": "webapp",
          "target": "https://mail.google.com"
        },
        {
          "code": "02",
          "name": "Stripe",
          "tag": "REV",
          "sub": "Live Revenue Dashboard",
          "type": "url",
          "target": "https://dashboard.stripe.com"
        }
      ]
    }
  ]
}
```

### Supported Tile Action Types (`type`)
| Type | Behavior | Example `target` |
|---|---|---|
| `url` | Opens in your default web browser | `"https://dashboard.stripe.com"` |
| `webapp` | Opens in a frameless standalone app window (Chrome/Chromium/Brave/Edge `--app=`, isolated profile, no tabs or toolbar) | `"https://app.slack.com"` |
| `flatpak` | Launches a Flatpak application | `"md.obsidian.Obsidian"` |
| `app` | Launches a native binary/desktop app | `"code"` |
| `terminal` | Opens your terminal (auto-detects WezTerm, Kitty, Alacritty, Ghostty, GNOME Terminal, etc.) and runs a command | `"ollama list; exec $SHELL"` |
| `command` | Runs any shell command in the background | `"xdg-open \"$HOME\""` |
| `edit-config` | Opens `~/.config/ceo-bridge/deck.json` in your editor | `""` |

### Available Section Accents (`accent`)
`cyan` · `sky` · `emerald` · `amber` · `violet` · `rose`

### Live Service Health Checks (`services[].check`)
Each tile in the bottom service bar (or any app tile with a matching `statusKey`) can display a live ON/OFF LED indicator using any of these probe types:
- `{"type": "tcp", "host": "127.0.0.1", "port": 11434}` — TCP port check
- `{"type": "http", "url": "http://127.0.0.1:8080/health"}` — HTTP 2xx/3xx check
- `{"type": "systemd", "unit": "tailscaled.service"}` — system service check
- `{"type": "systemd-user", "unit": "syncthing.service"}` — user service check
- `{"type": "process", "pattern": "ollama"}` — running process check
- `{"type": "mount", "path": "~/encrypted-vault"}` — mountpoint check
- `{"type": "netif", "iface": "wg0"}` — network interface check

---

## Repository Layout
```
ceo-bridge/
├── config/
│   └── deck.example.json          # Starter CEO config (links, webapps, services)
├── gnome-extension/
│   ├── legacy/                    # GNOME Shell 40–44 (imports.gi)
│   ├── esm/                       # GNOME Shell 45–48 (ES modules)
│   └── stylesheet.css             # Arctic Cyan squared HUD theme
├── bin/
│   ├── ceo-bridge-action          # Generic link / webapp / app / terminal dispatcher
│   └── ceo-bridge-status          # Config-driven telemetry & health probe
├── web/
│   └── index.html                 # Cross-platform browser HUD + visual JSON editor
├── install.sh                     # Auto-detecting GNOME 40–48 installer
├── uninstall.sh                   # Clean uninstaller (preserves your deck.json)
└── LICENSE                        # MIT
```

## Uninstall
```bash
./uninstall.sh
```
Your custom `~/.config/ceo-bridge/deck.json` is preserved.

## License
MIT — Copyright (c) 2026 [Dexmond Technologies](https://dexmond.com)
