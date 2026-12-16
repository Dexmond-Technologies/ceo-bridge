#!/usr/bin/env bash
# Install CEO Bridge (Native GNOME Shell Wallpaper HUD + CLI + starter deck.json)
set -euo pipefail

REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
EXT_UUID="ceo-bridge@dexmond.com"
EXT_DIR="$HOME/.local/share/gnome-shell/extensions/$EXT_UUID"
BIN_DIR="$HOME/.local/bin"
CFG_DIR="$HOME/.config/ceo-bridge"
CFG_FILE="$CFG_DIR/deck.json"

echo "=== CEO Bridge Installer ==="

mkdir -p "$BIN_DIR"
mkdir -p -m 0700 "$CFG_DIR"
install -m 0755 "$REPO_DIR/bin/ceo-bridge-status" "$BIN_DIR/ceo-bridge-status"
install -m 0755 "$REPO_DIR/bin/ceo-bridge-action" "$BIN_DIR/ceo-bridge-action"

if [ ! -f "$CFG_FILE" ]; then
  install -m 0600 "$REPO_DIR/config/deck.example.json" "$CFG_FILE"
  echo "Created starter config: $CFG_FILE"
else
  chmod 0600 "$CFG_FILE" || true
  echo "Keeping existing config: $CFG_FILE"
fi

if command -v gnome-shell >/dev/null 2>&1; then
  GNOME_VER="$(gnome-shell --version | awk '{print $3}' | cut -d. -f1)"
  echo "Detected GNOME Shell major version: ${GNOME_VER:-unknown}"

  VARIANT="legacy"
  if [ -n "${GNOME_VER:-}" ] && [ "$GNOME_VER" -ge 45 ] 2>/dev/null; then
    VARIANT="esm"
  fi
  echo "Installing GNOME Shell extension variant: $VARIANT -> $EXT_DIR"

  rm -rf "$EXT_DIR"
  mkdir -p "$EXT_DIR"
  install -m 0644 "$REPO_DIR/gnome-extension/$VARIANT/extension.js" "$EXT_DIR/extension.js"
  install -m 0644 "$REPO_DIR/gnome-extension/$VARIANT/metadata.json" "$EXT_DIR/metadata.json"
  install -m 0644 "$REPO_DIR/gnome-extension/stylesheet.css" "$EXT_DIR/stylesheet.css"
  install -m 0644 "$REPO_DIR/config/deck.example.json" "$EXT_DIR/deck.default.json"

  if command -v gnome-extensions >/dev/null 2>&1; then
    gnome-extensions enable "$EXT_UUID" 2>/dev/null || true
  fi

  echo ""
  echo "Installed! Next steps:"
  echo "  1. Edit your links & apps: $CFG_FILE"
  echo "     (changes auto-reload live — no restart required)"
  echo "  2. If the HUD doesn't appear immediately on Wayland, log out & back in once,"
  echo "     then run: gnome-extensions enable $EXT_UUID"
else
  echo "GNOME Shell not detected — skipped native Linux wallpaper HUD."
  echo "You can use the cross-platform web console directly:"
  echo "  open $REPO_DIR/web/index.html"
fi
