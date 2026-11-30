#!/usr/bin/env bash
# Uninstall CEO Bridge (preserves ~/.config/ceo-bridge/deck.json)
set -euo pipefail

EXT_UUID="ceo-bridge@dexmond.com"
EXT_DIR="$HOME/.local/share/gnome-shell/extensions/$EXT_UUID"

if command -v gnome-extensions >/dev/null 2>&1; then
  gnome-extensions disable "$EXT_UUID" 2>/dev/null || true
fi

rm -rf "$EXT_DIR"
rm -f "$HOME/.local/bin/ceo-bridge-status" "$HOME/.local/bin/ceo-bridge-action"

echo "CEO Bridge uninstalled."
echo "Your config was kept at: $HOME/.config/ceo-bridge/deck.json"
