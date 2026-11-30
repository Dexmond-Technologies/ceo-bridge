/* CEO Bridge — Config-Driven Executive Command Deck HUD (GNOME Shell 45-48 ESM)
 * Mounts tactile touch-pad links, webapps, apps, and live service switches
 * directly onto the desktop wallpaper layer behind all open windows.
 * Configure via ~/.config/ceo-bridge/deck.json (auto-reloads on save).
 */
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import Pango from 'gi://Pango';
import St from 'gi://St';

import { Extension } from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as Layout from 'resource:///org/gnome/shell/ui/layout.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';

const HOME = GLib.get_home_dir();
const CONFIG_PATH = GLib.build_filenamev([HOME, '.config', 'ceo-bridge', 'deck.json']);
const STATUS_BIN = GLib.build_filenamev([HOME, '.local', 'bin', 'ceo-bridge-status']);
const ACTION_BIN = GLib.build_filenamev([HOME, '.local', 'bin', 'ceo-bridge-action']);

const ACCENTS = ['cyan', 'sky', 'emerald', 'amber', 'violet', 'rose'];

const FALLBACK_CONFIG = {
    brand: {
        title: '■ CEO BRIDGE // COMMAND CONSOLE',
        subtitle: 'EDIT ~/.config/ceo-bridge/deck.json TO ADD YOUR LINKS & APPS',
        panelLabel: 'BRIDGE',
        readyMessage: '[READY] SYS > EXECUTIVE COMMAND BRIDGE ONLINE',
    },
    settings: {
        statusPollSeconds: 8,
        showTelemetry: true,
        showServices: true,
    },
    sections: [
        {
            id: 'starter',
            title: '01 // QUICK START',
            meta: 'EDIT DECK.JSON',
            accent: 'cyan',
            tiles: [
                { code: '01', name: 'Edit Config', tag: 'CFG', sub: 'Open ~/.config/ceo-bridge/deck.json', type: 'edit-config', target: '' },
                { code: '02', name: 'Mail',        tag: 'WEB', sub: 'Open Mail in App Window',             type: 'webapp',      target: 'https://mail.google.com' },
                { code: '03', name: 'Calendar',    tag: 'CAL', sub: 'Schedule & Briefings',                type: 'webapp',      target: 'https://calendar.google.com' },
                { code: '04', name: 'Terminal',    tag: 'SH',  sub: 'Open Command Shell',                  type: 'terminal',    target: '' },
            ],
        },
    ],
    services: [],
};

function sanitizeAccent(accent) {
    return ACCENTS.includes(accent) ? accent : 'cyan';
}

function readJsonFile(path) {
    try {
        const file = Gio.File.new_for_path(path);
        if (!file.query_exists(null))
            return null;
        const [ok, bytes] = file.load_contents(null);
        if (!ok)
            return null;
        const decoder = new TextDecoder('utf-8');
        return JSON.parse(decoder.decode(bytes));
    } catch (e) {
        console.error(`CEO Bridge: failed to parse ${path}`, e);
        return null;
    }
}

const DeckPanelToggle = GObject.registerClass(
class DeckPanelToggle extends PanelMenu.Button {
    _init(labelText, onToggle) {
        super._init(0.0, 'CEO Bridge', true);
        this._baseLabel = labelText || 'BRIDGE';
        this._label = new St.Label({
            text: `■ ${this._baseLabel}`,
            y_align: Clutter.ActorAlign.CENTER,
            style_class: 'ceo-panel-toggle',
        });
        this.add_child(this._label);
        this.connect('button-press-event', () => {
            onToggle();
            return Clutter.EVENT_STOP;
        });
    }

    setDeckVisible(visible) {
        if (visible) {
            this._label.remove_style_class_name('ceo-panel-toggle-off');
            this._label.set_text(`■ ${this._baseLabel}`);
        } else {
            this._label.add_style_class_name('ceo-panel-toggle-off');
            this._label.set_text(`□ ${this._baseLabel}`);
        }
    }
});

export default class CeoBridgeExtension extends Extension {
    enable() {
        this._config = FALLBACK_CONFIG;
        this._wrapper = null;
        this._frame = null;
        this._panelToggle = null;
        this._deckVisible = true;
        this._clockTimerId = 0;
        this._statusTimerId = 0;
        this._toastTimerId = 0;
        this._reloadDebounceId = 0;
        this._monitorsChangedId = 0;
        this._configMonitor = null;
        this._configMonitorId = 0;
        this._origUpdateBackgrounds = null;
        this._statusPolling = false;
        this._svcWidgets = {};
        this._tileDots = {};
        this._clockTimeLabel = null;
        this._clockDateLabel = null;
        this._batPill = null;
        this._tempPill = null;
        this._ramPill = null;
        this._statusMsgLabel = null;

        this._loadConfig();
        this._panelToggle = new DeckPanelToggle(this._config.brand.panelLabel, () => this._toggleVisibility());
        Main.panel.addToStatusArea('ceo-bridge-toggle', this._panelToggle, 1, 'right');

        this._origUpdateBackgrounds = Main.layoutManager._updateBackgrounds;
        Main.layoutManager._updateBackgrounds = () => {
            this._origUpdateBackgrounds.call(Main.layoutManager);
            this._rebuildDeck();
        };

        this._monitorsChangedId = Main.layoutManager.connect('monitors-changed', () => {
            this._rebuildDeck();
        });

        this._watchConfig();
        this._rebuildDeck();
        this._startTimers();
    }

    disable() {
        this._stopTimers();
        this._unwatchConfig();

        if (this._monitorsChangedId) {
            Main.layoutManager.disconnect(this._monitorsChangedId);
            this._monitorsChangedId = 0;
        }

        if (this._origUpdateBackgrounds) {
            Main.layoutManager._updateBackgrounds = this._origUpdateBackgrounds;
            this._origUpdateBackgrounds = null;
        }

        this._destroyDeck();

        if (this._panelToggle) {
            this._panelToggle.destroy();
            this._panelToggle = null;
        }
    }

    _loadConfig() {
        const bundledPath = GLib.build_filenamev([this.path, 'deck.default.json']);
        const parsed = readJsonFile(CONFIG_PATH) || readJsonFile(bundledPath);
        if (parsed && Array.isArray(parsed.sections)) {
            this._config = {
                brand: Object.assign({}, FALLBACK_CONFIG.brand, parsed.brand || {}),
                settings: Object.assign({}, FALLBACK_CONFIG.settings, parsed.settings || {}),
                sections: parsed.sections,
                services: Array.isArray(parsed.services) ? parsed.services : [],
            };
        } else {
            this._config = FALLBACK_CONFIG;
        }
    }

    _watchConfig() {
        this._unwatchConfig();
        try {
            const file = Gio.File.new_for_path(CONFIG_PATH);
            this._configMonitor = file.monitor_file(Gio.FileMonitorFlags.NONE, null);
            this._configMonitorId = this._configMonitor.connect('changed', (_mon, _f, _o, eventType) => {
                if (eventType === Gio.FileMonitorEvent.CHANGES_DONE_HINT ||
                    eventType === Gio.FileMonitorEvent.CREATED ||
                    eventType === Gio.FileMonitorEvent.ATTRIBUTE_CHANGED) {
                    if (this._reloadDebounceId)
                        GLib.source_remove(this._reloadDebounceId);
                    this._reloadDebounceId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 400, () => {
                        this._reloadDebounceId = 0;
                        this._loadConfig();
                        this._rebuildDeck();
                        this._showToast('CFG > RELOADED deck.json');
                        return GLib.SOURCE_REMOVE;
                    });
                }
            });
        } catch (e) {
            console.error('CEO Bridge: config watcher failed', e);
        }
    }

    _unwatchConfig() {
        if (this._reloadDebounceId) {
            GLib.source_remove(this._reloadDebounceId);
            this._reloadDebounceId = 0;
        }
        if (this._configMonitor) {
            if (this._configMonitorId) {
                this._configMonitor.disconnect(this._configMonitorId);
                this._configMonitorId = 0;
            }
            this._configMonitor.cancel();
            this._configMonitor = null;
        }
    }

    _toggleVisibility() {
        this._deckVisible = !this._deckVisible;
        if (this._wrapper)
            this._wrapper.visible = this._deckVisible;
        if (this._panelToggle)
            this._panelToggle.setDeckVisible(this._deckVisible);
    }

    _destroyDeck() {
        if (this._wrapper) {
            this._wrapper.destroy();
            this._wrapper = null;
        }
        this._frame = null;
        this._svcWidgets = {};
        this._tileDots = {};
        this._clockTimeLabel = null;
        this._clockDateLabel = null;
        this._batPill = null;
        this._tempPill = null;
        this._ramPill = null;
        this._statusMsgLabel = null;
    }

    _getPrimaryParent() {
        const primaryIndex = Main.layoutManager.primaryIndex;
        if (Main.layoutManager._bgManagers && Main.layoutManager._bgManagers[primaryIndex]) {
            const mgr = Main.layoutManager._bgManagers[primaryIndex];
            if (mgr && mgr._container)
                return { parent: mgr._container, index: primaryIndex };
        }
        return { parent: Main.layoutManager._backgroundGroup, index: primaryIndex };
    }

    _buildSectionHeader(title, meta, accent) {
        const accentCls = `ceo-accent-${sanitizeAccent(accent)}`;
        const rail = new St.BoxLayout({
            style_class: 'ceo-section-rail',
            vertical: false,
            x_expand: true,
            y_align: Clutter.ActorAlign.CENTER,
        });

        rail.add_child(new St.Label({
            text: '▪',
            style_class: `ceo-section-pip ${accentCls}`,
            y_align: Clutter.ActorAlign.CENTER,
        }));
        rail.add_child(new St.Label({
            text: title || '',
            style_class: `ceo-section-title ${accentCls}`,
            x_expand: true,
            y_align: Clutter.ActorAlign.CENTER,
        }));
        rail.add_child(new St.Label({
            text: meta || '',
            style_class: 'ceo-section-meta',
            y_align: Clutter.ActorAlign.CENTER,
        }));
        return rail;
    }

    _buildHeaderButton(text, onClick) {
        const lbl = new St.Label({
            text,
            style_class: 'ceo-header-btn-label',
            y_align: Clutter.ActorAlign.CENTER,
        });
        lbl.clutter_text.ellipsize = Pango.EllipsizeMode.NONE;

        const btn = new St.Button({
            style_class: 'ceo-header-btn',
            child: lbl,
            reactive: true,
            can_focus: true,
            y_align: Clutter.ActorAlign.CENTER,
        });
        btn.connect('clicked', onClick);
        return btn;
    }

    _rebuildDeck() {
        this._destroyDeck();

        const { parent, index } = this._getPrimaryParent();
        if (!parent)
            return;

        this._wrapper = new St.Widget({
            name: 'CeoBridgeWrapper',
            layout_manager: new Clutter.BinLayout(),
            reactive: false,
            x_expand: true,
            y_expand: true,
            visible: this._deckVisible,
        });

        this._wrapper.add_constraint(new Layout.MonitorConstraint({
            index,
            work_area: true,
        }));

        this._frame = new St.BoxLayout({
            style_class: 'ceo-deck-frame',
            vertical: true,
            reactive: true,
            x_expand: true,
            y_expand: true,
            x_align: Clutter.ActorAlign.FILL,
            y_align: Clutter.ActorAlign.FILL,
        });

        this._frame.add_child(this._buildHeader());

        const matrix = new St.BoxLayout({
            style_class: 'ceo-deck-matrix',
            vertical: true,
            x_expand: true,
            y_expand: true,
            x_align: Clutter.ActorAlign.FILL,
            y_align: Clutter.ActorAlign.FILL,
        });

        for (const section of this._config.sections) {
            const accent = sanitizeAccent(section.accent);
            const band = new St.BoxLayout({
                style_class: 'ceo-band',
                vertical: true,
                x_expand: true,
                y_expand: true,
                x_align: Clutter.ActorAlign.FILL,
                y_align: Clutter.ActorAlign.FILL,
            });

            band.add_child(this._buildSectionHeader(section.title, section.meta, accent));

            const gridLayout = new Clutter.GridLayout({
                column_homogeneous: true,
                row_homogeneous: true,
                column_spacing: 5,
                row_spacing: 0,
            });
            const grid = new St.Widget({
                layout_manager: gridLayout,
                x_expand: true,
                y_expand: true,
                x_align: Clutter.ActorAlign.FILL,
                y_align: Clutter.ActorAlign.FILL,
            });

            const tiles = Array.isArray(section.tiles) ? section.tiles : [];
            tiles.forEach((tile, colIdx) => {
                const btn = this._buildActionTile(tile, `ceo-tile-${accent}`);
                gridLayout.attach(btn, colIdx, 0, 1, 1);
            });

            band.add_child(grid);
            matrix.add_child(band);
        }

        if (this._config.settings.showServices !== false && this._config.services.length > 0) {
            const svcBand = new St.BoxLayout({
                style_class: 'ceo-band',
                vertical: true,
                x_expand: true,
                y_expand: true,
                x_align: Clutter.ActorAlign.FILL,
                y_align: Clutter.ActorAlign.FILL,
            });
            svcBand.add_child(this._buildSectionHeader(
                '06 // LIVE SERVICE CONSOLE',
                'ONE-TAP STATUS SWITCHES',
                'cyan'
            ));
            svcBand.add_child(this._buildServicesRow());
            matrix.add_child(svcBand);
        }

        this._frame.add_child(matrix);
        this._frame.add_child(this._buildFooter());

        this._wrapper.add_child(this._frame);
        parent.add_child(this._wrapper);

        this._updateClock();
        this._pollStatus();
    }

    _buildHeader() {
        const header = new St.Widget({
            style_class: 'ceo-hud-header',
            layout_manager: new Clutter.BinLayout(),
            x_expand: true,
        });

        const brandBox = new St.BoxLayout({
            vertical: true,
            x_expand: true,
            x_align: Clutter.ActorAlign.START,
            y_align: Clutter.ActorAlign.CENTER,
        });
        brandBox.add_child(new St.Label({
            text: this._config.brand.title,
            style_class: 'ceo-brand-title',
        }));
        brandBox.add_child(new St.Label({
            text: this._config.brand.subtitle,
            style_class: 'ceo-brand-sub',
        }));
        header.add_child(brandBox);

        const clockBox = new St.BoxLayout({
            vertical: true,
            x_expand: true,
            x_align: Clutter.ActorAlign.CENTER,
            y_align: Clutter.ActorAlign.CENTER,
            style_class: 'ceo-clock-box',
        });
        this._clockTimeLabel = new St.Label({
            text: '--:--:--',
            style_class: 'ceo-clock-time',
            x_align: Clutter.ActorAlign.CENTER,
        });
        this._clockDateLabel = new St.Label({
            text: '---',
            style_class: 'ceo-clock-date',
            x_align: Clutter.ActorAlign.CENTER,
        });
        clockBox.add_child(this._clockTimeLabel);
        clockBox.add_child(this._clockDateLabel);
        header.add_child(clockBox);

        const rightBox = new St.BoxLayout({
            vertical: false,
            x_expand: true,
            x_align: Clutter.ActorAlign.END,
            y_align: Clutter.ActorAlign.CENTER,
            style_class: 'ceo-header-right',
        });

        if (this._config.settings.showTelemetry !== false) {
            this._batPill = new St.Label({ text: 'BAT --%', style_class: 'ceo-telemetry-pill', y_align: Clutter.ActorAlign.CENTER });
            this._tempPill = new St.Label({ text: 'CPU --°C', style_class: 'ceo-telemetry-pill', y_align: Clutter.ActorAlign.CENTER });
            this._ramPill = new St.Label({ text: 'RAM --', style_class: 'ceo-telemetry-pill', y_align: Clutter.ActorAlign.CENTER });
            this._batPill.clutter_text.ellipsize = Pango.EllipsizeMode.NONE;
            this._tempPill.clutter_text.ellipsize = Pango.EllipsizeMode.NONE;
            this._ramPill.clutter_text.ellipsize = Pango.EllipsizeMode.NONE;
            rightBox.add_child(this._batPill);
            rightBox.add_child(this._tempPill);
            rightBox.add_child(this._ramPill);
        }

        rightBox.add_child(this._buildHeaderButton('EDIT', () => {
            this._runAction('edit-config', '', '', 'OPENING ~/.config/ceo-bridge/deck.json');
        }));
        rightBox.add_child(this._buildHeaderButton('RELOAD', () => {
            this._loadConfig();
            this._rebuildDeck();
            this._showToast('CFG > RELOADED deck.json');
        }));
        rightBox.add_child(this._buildHeaderButton('HIDE', () => this._toggleVisibility()));

        header.add_child(rightBox);
        return header;
    }

    _buildActionTile(tile, catClass) {
        const inner = new St.BoxLayout({
            vertical: true,
            x_expand: true,
            y_expand: true,
            x_align: Clutter.ActorAlign.FILL,
            y_align: Clutter.ActorAlign.FILL,
        });

        const topRow = new St.BoxLayout({
            vertical: false,
            x_expand: true,
            y_align: Clutter.ActorAlign.CENTER,
        });

        topRow.add_child(new St.Label({
            text: tile.code || '--',
            style_class: 'ceo-tile-code',
            x_expand: true,
            y_align: Clutter.ActorAlign.CENTER,
        }));

        if (tile.statusKey) {
            const dot = new St.Label({
                text: '■',
                style_class: 'ceo-dot-off',
                style: 'padding-right: 5px;',
                y_align: Clutter.ActorAlign.CENTER,
            });
            if (!this._tileDots[tile.statusKey])
                this._tileDots[tile.statusKey] = [];
            this._tileDots[tile.statusKey].push(dot);
            topRow.add_child(dot);
        }

        const tagLbl = new St.Label({
            text: tile.tag || (tile.type || 'APP').toUpperCase(),
            style_class: 'ceo-tile-tag',
            y_align: Clutter.ActorAlign.CENTER,
        });
        tagLbl.clutter_text.ellipsize = Pango.EllipsizeMode.NONE;
        topRow.add_child(tagLbl);

        const titleLbl = new St.Label({
            text: tile.name || 'Untitled',
            style_class: 'ceo-tile-title',
            x_expand: true,
        });
        titleLbl.clutter_text.ellipsize = Pango.EllipsizeMode.END;

        const subLbl = new St.Label({
            text: tile.sub || '',
            style_class: 'ceo-tile-sub',
            x_expand: true,
        });
        subLbl.clutter_text.ellipsize = Pango.EllipsizeMode.END;

        inner.add_child(topRow);
        inner.add_child(new St.Widget({ y_expand: true }));
        inner.add_child(titleLbl);
        inner.add_child(subLbl);

        const btn = new St.Button({
            style_class: `ceo-tile ${catClass}`,
            child: inner,
            reactive: true,
            can_focus: true,
            x_expand: true,
            y_expand: true,
            x_align: Clutter.ActorAlign.FILL,
            y_align: Clutter.ActorAlign.FILL,
        });

        btn.connect('clicked', () => {
            const slug = (tile.name || 'app').toLowerCase().replace(/[^a-z0-9]+/g, '-');
            this._runAction(
                tile.type || 'url',
                tile.target || '',
                slug,
                `EXEC > ${(tile.name || '').toUpperCase()} // ${(tile.sub || tile.target || '').toUpperCase()}`
            );
        });

        return btn;
    }

    _buildServicesRow() {
        const gridLayout = new Clutter.GridLayout({
            column_homogeneous: true,
            row_homogeneous: true,
            column_spacing: 5,
            row_spacing: 0,
        });
        const grid = new St.Widget({
            layout_manager: gridLayout,
            x_expand: true,
            y_expand: true,
            x_align: Clutter.ActorAlign.FILL,
            y_align: Clutter.ActorAlign.FILL,
        });

        this._config.services.forEach((svc, idx) => {
            const inner = new St.BoxLayout({
                vertical: true,
                x_expand: true,
                y_expand: true,
                x_align: Clutter.ActorAlign.FILL,
                y_align: Clutter.ActorAlign.FILL,
            });

            const top = new St.BoxLayout({
                vertical: false,
                x_expand: true,
                y_align: Clutter.ActorAlign.CENTER,
                style: 'spacing: 5px;',
            });

            const dot = new St.Label({
                text: svc.alwaysNeutral ? '◈' : '■',
                style_class: svc.alwaysNeutral ? 'ceo-dot-neutral' : 'ceo-dot-off',
                y_align: Clutter.ActorAlign.CENTER,
            });
            const codeLbl = new St.Label({
                text: svc.code || `S${idx + 1}`,
                style_class: 'ceo-tile-code',
                x_expand: true,
                y_align: Clutter.ActorAlign.CENTER,
            });
            const badgeLbl = new St.Label({
                text: svc.alwaysNeutral ? 'HUD' : 'SYNC',
                style_class: svc.alwaysNeutral ? 'ceo-svc-badge-neutral' : 'ceo-svc-badge-off',
                y_align: Clutter.ActorAlign.CENTER,
            });
            badgeLbl.clutter_text.ellipsize = Pango.EllipsizeMode.NONE;

            top.add_child(dot);
            top.add_child(codeLbl);
            top.add_child(badgeLbl);

            const nameLbl = new St.Label({
                text: svc.name || 'SERVICE',
                style_class: 'ceo-svc-name',
                x_expand: true,
            });
            nameLbl.clutter_text.ellipsize = Pango.EllipsizeMode.END;

            const stateLbl = new St.Label({
                text: svc.alwaysNeutral ? (svc.onText || 'READY') : 'POLLING...',
                style_class: 'ceo-svc-state',
                x_expand: true,
            });
            stateLbl.clutter_text.ellipsize = Pango.EllipsizeMode.END;

            inner.add_child(top);
            inner.add_child(new St.Widget({ y_expand: true }));
            inner.add_child(nameLbl);
            inner.add_child(stateLbl);

            const btn = new St.Button({
                style_class: svc.alwaysNeutral ? 'ceo-svc-btn ceo-svc-neutral' : 'ceo-svc-btn ceo-svc-off',
                child: inner,
                reactive: true,
                can_focus: true,
                x_expand: true,
                y_expand: true,
                x_align: Clutter.ActorAlign.FILL,
                y_align: Clutter.ActorAlign.FILL,
            });

            btn.connect('clicked', () => {
                const action = svc.action || {};
                const slug = (svc.key || svc.name || 'svc').toLowerCase().replace(/[^a-z0-9]+/g, '-');
                this._runAction(action.type || 'command', action.target || '', slug, `SVC > ${(svc.name || '').toUpperCase()}`);
                GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 2, () => {
                    this._pollStatus();
                    return GLib.SOURCE_REMOVE;
                });
            });

            if (svc.key)
                this._svcWidgets[svc.key] = { svc, btn, dot, badgeLbl, stateLbl };
            gridLayout.attach(btn, idx, 0, 1, 1);
        });

        return grid;
    }

    _buildFooter() {
        const footer = new St.BoxLayout({
            style_class: 'ceo-footer-bar',
            vertical: false,
            x_expand: true,
            y_align: Clutter.ActorAlign.CENTER,
        });

        this._statusMsgLabel = new St.Label({
            text: this._config.brand.readyMessage,
            style_class: 'ceo-status-msg',
            x_expand: true,
            y_align: Clutter.ActorAlign.CENTER,
        });
        const hint = new St.Label({
            text: `■ ${this._config.brand.panelLabel} [TOP BAR] TOGGLES HUD • CONFIG: ~/.config/ceo-bridge/deck.json`,
            style_class: 'ceo-hint-msg',
            y_align: Clutter.ActorAlign.CENTER,
        });

        footer.add_child(this._statusMsgLabel);
        footer.add_child(hint);
        return footer;
    }

    _nowStamp() {
        const now = GLib.DateTime.new_now_local();
        return now ? now.format('%H:%M:%S') : '--:--:--';
    }

    _showToast(message) {
        if (!this._statusMsgLabel)
            return;
        this._statusMsgLabel.set_text(`[${this._nowStamp()}] ${message}`);
        if (this._toastTimerId) {
            GLib.source_remove(this._toastTimerId);
            this._toastTimerId = 0;
        }
        this._toastTimerId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 6, () => {
            if (this._statusMsgLabel)
                this._statusMsgLabel.set_text(this._config.brand.readyMessage);
            this._toastTimerId = 0;
            return GLib.SOURCE_REMOVE;
        });
    }

    _runAction(type, target, slug, toastMessage) {
        this._showToast(toastMessage);
        try {
            const argv = [ACTION_BIN, String(type), String(target || ''), String(slug || '')];
            Gio.Subprocess.new(argv, Gio.SubprocessFlags.NONE);
        } catch (e) {
            console.error('CEO Bridge action failed', e);
            this._showToast(`ERR > ${e.message}`);
        }
    }

    _startTimers() {
        this._stopTimers();
        const pollSec = Math.max(3, Number(this._config.settings.statusPollSeconds) || 8);
        this._clockTimerId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 1, () => {
            this._updateClock();
            return GLib.SOURCE_CONTINUE;
        });
        this._statusTimerId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, pollSec, () => {
            this._pollStatus();
            return GLib.SOURCE_CONTINUE;
        });
    }

    _stopTimers() {
        if (this._clockTimerId) {
            GLib.source_remove(this._clockTimerId);
            this._clockTimerId = 0;
        }
        if (this._statusTimerId) {
            GLib.source_remove(this._statusTimerId);
            this._statusTimerId = 0;
        }
        if (this._toastTimerId) {
            GLib.source_remove(this._toastTimerId);
            this._toastTimerId = 0;
        }
    }

    _updateClock() {
        if (!this._clockTimeLabel || !this._clockDateLabel)
            return;
        const now = GLib.DateTime.new_now_local();
        if (!now)
            return;
        this._clockTimeLabel.set_text(now.format('%H:%M:%S'));
        this._clockDateLabel.set_text(now.format('%a %b %d').toUpperCase());
    }

    _pollStatus() {
        if (this._statusPolling || !this._frame)
            return;
        this._statusPolling = true;
        try {
            const proc = Gio.Subprocess.new(
                [STATUS_BIN],
                Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_SILENCE
            );
            proc.communicate_utf8_async(null, null, (p, res) => {
                this._statusPolling = false;
                try {
                    const [, stdout] = p.communicate_utf8_finish(res);
                    if (stdout && this._frame) {
                        const data = JSON.parse(stdout.trim());
                        this._applyStatus(data);
                    }
                } catch (_e) {
                    // Ignore transient parse/cancel errors on disable
                }
            });
        } catch (_e) {
            this._statusPolling = false;
        }
    }

    _applyStatus(d) {
        if (!this._frame)
            return;

        if (this._batPill) {
            const icon = (d.bat_state === 'charging' || d.bat_state === 'full') ? ' ⚡' : '';
            const pct = (d.bat !== null && d.bat !== undefined) ? `${d.bat}%` : 'AC';
            this._batPill.set_text(`BAT ${pct}${icon}`);
            this._batPill.remove_style_class_name('ceo-telemetry-warn');
            this._batPill.remove_style_class_name('ceo-telemetry-hot');
            if (typeof d.bat === 'number' && d.bat <= 20 && d.bat_state === 'discharging')
                this._batPill.add_style_class_name('ceo-telemetry-hot');
        }

        if (this._tempPill) {
            const t = (d.temp !== null && d.temp !== undefined) ? `${d.temp}°C` : '--°C';
            this._tempPill.set_text(`CPU ${t}`);
            this._tempPill.remove_style_class_name('ceo-telemetry-warn');
            this._tempPill.remove_style_class_name('ceo-telemetry-hot');
            if (typeof d.temp === 'number' && d.temp >= 85)
                this._tempPill.add_style_class_name('ceo-telemetry-hot');
            else if (typeof d.temp === 'number' && d.temp >= 75)
                this._tempPill.add_style_class_name('ceo-telemetry-warn');
        }

        if (this._ramPill)
            this._ramPill.set_text(`RAM ${d.ram || '--'}`);

        const svcMap = d.services || {};
        for (const [key, dots] of Object.entries(this._tileDots)) {
            const cls = svcMap[key] ? 'ceo-dot-on' : 'ceo-dot-off';
            dots.forEach(dot => dot.set_style_class_name(cls));
        }

        for (const [key, w] of Object.entries(this._svcWidgets)) {
            if (!w || w.svc.alwaysNeutral)
                continue;
            const isOn = !!svcMap[key];
            w.btn.remove_style_class_name('ceo-svc-on');
            w.btn.remove_style_class_name('ceo-svc-warn');
            w.btn.remove_style_class_name('ceo-svc-off');

            if (isOn) {
                const isWarn = !!w.svc.warnWhenOn;
                w.btn.add_style_class_name(isWarn ? 'ceo-svc-warn' : 'ceo-svc-on');
                w.dot.set_style_class_name(isWarn ? 'ceo-dot-warn' : 'ceo-dot-on');
                w.badgeLbl.set_style_class_name(isWarn ? 'ceo-svc-badge-warn' : 'ceo-svc-badge-on');
                w.badgeLbl.set_text(isWarn ? 'OPEN' : 'ON');
                w.stateLbl.set_text(w.svc.onText || 'ONLINE');
            } else {
                w.btn.add_style_class_name('ceo-svc-off');
                w.dot.set_style_class_name('ceo-dot-off');
                w.badgeLbl.set_style_class_name('ceo-svc-badge-off');
                w.badgeLbl.set_text('OFF');
                w.stateLbl.set_text(w.svc.offText || 'OFFLINE');
            }
        }
    }
}
