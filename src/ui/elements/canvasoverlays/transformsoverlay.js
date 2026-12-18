import { gui } from "../../gui.js";
import { contextMenu } from "../contextmenu.js";
import TransformsIcon from "./transformsicon.js";

export default class TransformsOverlay
{
    static KEY_CONTEXT_MODE = "gizmo";
    static ICON_SIZE = 22;

    /** @type {string} */
    #hoverId = null;

    constructor()
    {

        /* /** @type {Object<string,TransformsIcon>} */
        this._transforms = {};
        this._lastCheck = 0;

        setInterval(this._cleanUp.bind(this), 2000);
    }

    _cleanUp(diff)
    {
        if (!gui || gui.isRemoteClient) return;

        diff = diff || 500;
        for (const i in this._transforms)
        {
            if (performance.now() - this._transforms[i].lastUpdate > diff)
            {
                this._transforms[i].dispose();
                delete this._transforms[i];
            }
        }
    }

    /**
     * op id hovering
     */
    get hoverId()
    {
        return this.#hoverId;
    }

    /**
     * @param {string} id
     * @param {boolean} b
     */
    setHover(id, b)
    {
        if (!b && this.#hoverId != id) return;
        this.#hoverId = b ? id : null;
    }

    /**
     * @param {string} id
     */
    select(id)
    {
        const op = gui.corePatch().getOpById(id);
        if (!op) return;

        gui.patchView.setCurrentSubPatch(op.uiAttribs.subPatch || 0);
        gui.patchView.centerSelectOp(id);
        gui.opParams.show(id);
        gui.patchView.focus();
    }

    /**
     * @param {vec2} screenPos
     * @param {HTMLElement} el
     */
    showOverlappingMenu(screenPos, el)
    {
        const items = [];
        for (const i in this._transforms)
        {
            const t = this._transforms[i];
            if (Math.abs(t.screenPos[0] - screenPos[0]) < TransformsOverlay.ICON_SIZE && Math.abs(t.screenPos[1] - screenPos[1]) < TransformsOverlay.ICON_SIZE)
                items.push({ "title": t.opName, "info": t.text, "func": () => { this.select(t.id); } });
        }
        contextMenu.show({ "items": items }, el);
    }

    /**
     * Description
     * @param {CgContext|CglContext} cgl
     * @param {string} id
     * @param {number} x
     * @param {number} y
     * @param {number} z
     * @param {object} [options] see gui.setTransform
     */
    add(cgl, id, x, y, z, options = {})
    {
        if (gui.isRemoteClient) return;
        this._transforms[id] = this._transforms[id] || new TransformsIcon(cgl, id);
        this._transforms[id].setPos(x, y, z);

        const op = gui.corePatch().getOpById(id);
        const comment = (op?.uiAttribs.comment || "").trim().split("\n")[0];
        const text = comment ? "// " + comment : options.text || "";
        this._transforms[id].setText(op?.shortName || "", [op?.uiAttribs.extendTitle, text].filter(Boolean).join(" "));
        this._transforms[id].setIcon(options.icon);
        this._transforms[id].setGizmos(options.rotate, options.scale);
        this._transforms[id].setHighlight(!!op?.uiAttribs.selected);

        if (performance.now() - this._lastCheck > 50)
        {
            this._cleanUp(100);

            this._lastCheck = performance.now();
        }
    }

    updateVisibility()
    {
        this.setVisible(gui.shouldDrawOverlay);
    }

    setVisible(b)
    {
        if (!b)
            for (const i in this._transforms)
            {
                this._transforms[i].dispose();
                delete this._transforms[i];
            }
    }
}
