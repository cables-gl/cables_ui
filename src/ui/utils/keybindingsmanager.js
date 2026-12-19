import { Events, Logger } from "cables-shared-client";
import { cloneObject } from "cables/src/core/utils.js";
import { notifyError } from "../elements/notification.js";
import Gui, { gui } from "../gui.js";
import { getHandleBarHtml } from "./handlebars.js";
import { InputBindings } from "../inputbindings.js";

/** @typedef {import("../inputbindings.js").KeyCombo} KeyCombo */

/**
 * @typedef KeyOptions
 * @property {number} [minRestriction]
 * @property {string} [displayGroup]
 * @property {boolean} [cmdCtrl]
 * @property {boolean} [shiftKey]
 * @property {boolean} [altKey]
 * @property {boolean} [ignoreInput]
 * @property {string} [contextMode] only active while this mode is set via setContextMode(), wins over bindings without contextMode
*/

/** Manages keybindings for hotkeys/shortcuts. */
export default class KeyBindingsManager extends Events
{

    /** @type {Map<string, boolean|(() => boolean)>} */
    #modes = new Map();

    constructor()
    {
        super();
        this._log = new Logger("KeyBindingsManager");
        this._keys = [];
        this.shiftKey = false;
        document.addEventListener("keydown", this._onKeyDown.bind(this), false);
        document.addEventListener("keyup", this._onKeyUp.bind(this), false);
        document.addEventListener("keypress", this._onKeyPress.bind(this), false);
    }

    show()
    {
        this._tab = new CABLES.UI.Tab("keyboard shortcuts", { "icon": "help", "infotext": "tab_keys", "padding": true, "singleton": true });
        gui.mainTabs.addTab(this._tab, true);

        const k = this.#prepareKeysForDisplay(this._keys);

        let showDownloadButton = false;
        if (gui && gui.user && (gui.user.isStaff || gui.user.isAdmin)) showDownloadButton = true;

        const html = getHandleBarHtml("tab_keys", { "keys": k, "showDownloadButton": showDownloadButton });
        this._tab.html(html);

        gui.maintabPanel.show(true);
    }

    download()
    {
        const k = this.#prepareKeysForDisplay(this._keys);

        const markdown = getHandleBarHtml("tab_keys_markdown", { "keys": k });

        let element = document.createElement("a");
        element.setAttribute("href", "data:text/plain;charset=utf-8," + encodeURIComponent(markdown));
        element.setAttribute("download", "keys.md");
        element.style.display = "none";
        document.body.appendChild(element);
        element.click();
        document.body.removeChild(element);
    }

    /**
     * @param {any[]} keys
     */
    #prepareKeysForDisplay(keys)
    {
        let k = cloneObject(keys);

        k.sort(function (a, b)
        {
            return a.key.localeCompare(b.key);
        });

        for (let i = 0; i < k.length; i++) k[i].groupName = k[i].options.displayGroup || k[i].target || "global";
        k.sort(function (a, b)
        {
            return a.groupName.localeCompare(b.groupName);
        });

        // remove double entries
        let lastCombined = "";
        let lines = [];
        for (let i = 0; i < k.length; i++)
        {
            let combined = k[i].title + k[i].key + k[i].options.shiftKey + k[i].options.cmdCtrl;
            if (combined != lastCombined) lines.push(k[i]);
            lastCombined = combined;
        }

        let lastGroup = "";
        for (let i = 0; i < lines.length; i++)
        {
            if (lines[i].groupName != lastGroup) lines[i].group = lines[i].groupName;
            lastGroup = lines[i].groupName;

            if (lines[i].key == " ")lines[i].key = "Space";
        }
        lines = lines.filter((key) => { return key.title !== ""; });
        return lines;
    }

    /**
     * @param {KeyCombo} combo
     * @param {string} context
     * @returns {string[]}
     */
    getBuiltinTitles(combo, context)
    {
        const titles = [];
        for (let i = 0; i < this._keys.length; i++)
        {
            const k = this._keys[i];
            if (k.event != "down" || k.key != combo.key) continue;
            if (Boolean(k.options.cmdCtrl) != combo.cmdCtrl || Boolean(k.options.shiftKey) != combo.shift) continue;
            if (k.options.altKey && !combo.alt) continue;

            let keyContext = InputBindings.CONTEXT_GLOBAL;
            if (k.target)
            {
                const targetEle = document.getElementById(k.target);
                if (!targetEle) continue;
                keyContext = targetEle.dataset.keycontext || keyContext;
            }

            if (context != InputBindings.CONTEXT_GLOBAL && keyContext != context) continue;

            const title = k.title || "(unnamed)";
            if (titles.indexOf(title) == -1) titles.push(title);
        }
        return titles;
    }

    /**
     * @param {string} name
     * @param {boolean|(() => boolean)} on a function is asked on every key press
     */
    setContextMode(name, on)
    {
        if (on) this.#modes.set(name, on);
        else this.#modes.delete(name);
    }

    /**
     * keys with an active mode first, the mode activated last wins, then keys without mode
     */
    #orderedKeys()
    {
        const modes = [...this.#modes].filter(([_name, on]) => { return typeof on == "function" ? on() : on; }).map(([name]) => { return name; });
        const withMode = modes.reverse().flatMap((mode) => { return this._keys.filter((k) => { return k.options.contextMode == mode; }); });
        const plain = this._keys.filter((k) => { return !k.options.contextMode; });
        return withMode.concat(plain);
    }

    _onKeyUp(e)
    {
        this.shiftKey = false;
        if (gui.inputBindings && gui.inputBindings.handleKey(e)) return;

        const keys = this.#orderedKeys();
        let firedMode = null;
        for (let i = 0; i < keys.length; i++)
        {
            const k = keys[i];
            if (firedMode && k.options.contextMode != firedMode) break;

            if (!k.options.ignoreInput && document.activeElement && (document.activeElement.tagName == "INPUT" || document.activeElement.tagName == "TEXTAREA" || document.activeElement.classList.contains("cm-content"))) continue;

            if (k.key != (e.key + "").toLowerCase() || k.event != "up") continue;

            if (!k.options.ctrlKey)
            {
                if (k.options.cmdCtrl) if (!e.ctrlKey && !e.metaKey) continue;
                if (!k.options.cmdCtrl) if (e.ctrlKey || e.metaKey) continue;
            }
            if (k.options.shiftKey && !e.shiftKey) continue;
            if (!k.options.shiftKey && e.shiftKey) continue;
            if (!k.options.ctrlKey && e.ctrlKey) continue;

            if (!k.target || k.target == e.target.id)
            {
                if (k.options.minRestriction > gui.getRestriction())
                {
                    notifyError("Not allowed");
                    if (!e.dontPreventDefault) e.preventDefault();

                    continue;
                }

                if (k.cb) k.cb(e);
                else this._log.warn("[keys] key event has no callback", k);
                if (k.options.contextMode) firedMode = k.options.contextMode;

                if (!e.dontPreventDefault) e.preventDefault();

                // return;
            }
        }
    }

    /**
     * @param {KeyboardEvent} e
     */
    _onKeyPress(e)
    {
    }

    /**
     * @param {KeyboardEvent} e
     */
    _onKeyDown(e)
    {
        this.shiftKey = e.shiftKey || e.keyCode == 16;
        if (gui.inputBindings && gui.inputBindings.handleKey(e)) return;

        const keys = this.#orderedKeys();
        let firedMode = null;
        for (let i = 0; i < keys.length; i++)
        {
            const k = keys[i];
            if (firedMode && k.options.contextMode != firedMode) break;

            if (k.key != (e.key + "").toLowerCase() || k.event != "down") continue;

            if (!k.options.ctrlKey)
            {
                if (k.options.cmdCtrl) if (!e.ctrlKey && !e.metaKey) continue;
                if (!k.options.cmdCtrl) if (e.ctrlKey || e.metaKey) continue;
            }
            if (k.options.shiftKey && !e.shiftKey) continue;
            if (k.options.altKey && !e.altKey) continue;
            if (!k.options.shiftKey && e.shiftKey) continue;
            if (k.options.minRestriction > gui.getRestriction()) continue;

            if (!k.target || k.target == e.target.id)
            {
                if (k.options.ignoreInput && document.activeElement && (document.activeElement.tagName == "INPUT" || document.activeElement.tagName == "TEXTAREA" || document.activeElement.classList.contains("cm-content"))) continue;

                // gui.log.userInteraction("pressed " + e.key);

                if (k.cb) k.cb(e);
                else this._log.warn("[keys] key event has no callback", k);
                if (k.options.contextMode) firedMode = k.options.contextMode;

                if (!e.dontPreventDefault) e.preventDefault();

                // return;
            }
        }
    }

    /**
     * @param {string} key
     * @param {string} title
     * @param {string} event
     * @param {string} target
     * @param {KeyOptions} options
     * @param {Function} cb
     */
    #addKey(key, title, event, target, options, cb)
    {
        const k =
        {
            "key": key.toLowerCase(),
            "title": title,
            "event": event,
            "target": target,
            "options": options,
            "cb": cb
        };

        const same = (a, b) => { return Boolean(a) == Boolean(b); };
        const double = this._keys.find((o) =>
        {
            return o.key == k.key && o.event == k.event && o.target == k.target &&
                same(o.options.cmdCtrl, options.cmdCtrl) && same(o.options.shiftKey, options.shiftKey) && same(o.options.altKey, options.altKey) &&
                o.options.contextMode == options.contextMode;
        });
        if (double) this._log.warn("[keys] key bound twice:", key, "\"" + double.title + "\" and \"" + title + "\"", target || "global");

        this._keys.push(k);
    }

    /**
    * @callback keyCallback
    * @param {KeyboardEvent} e
    */

    /**
     * @param {string | any[]} key
     * @param {string} title
     * @param {string} event
     * @param {string} target
     * @param {KeyOptions} options
     * @param {keyCallback} cb
     */
    key(key, title, event, target, options, cb)
    {
        options = options || {};
        if (!options.hasOwnProperty("minRestriction")) options.minRestriction = Gui.RESTRICT_MODE_FULL;

        if (Array.isArray(key)) for (let i = 0; i < key.length; i++) this.#addKey(key[i], title, event, target, options, cb);
        else this.#addKey(key, title, event, target, options, cb);
    }
}
