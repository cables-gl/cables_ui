import { ele } from "cables-shared-client";
import { gui } from "../../gui.js";
import Gizmo from "./transformgizmo.js";

export default class TransformsIcon
{
    #opName = "";
    #text = "";
    #hotkeys = [];
    #hovering = false;
    #eleCenter = null;
    #eleIcon = null;
    #icon = null;
    #container = null;

    constructor(cgl, id)
    {
        this._cgl = cgl;
        this._pos = vec3.create();
        this._screenPos = vec2.create();
        this._id = id;
        this.lastUpdate = performance.now();

        if (!cgl || !cgl.canvas) return;
        this.#container = cgl.canvas.parentElement;
        this.#eleCenter = document.createElement("div");

        this.#eleCenter.classList.add("transformSpot", "info");
        this.#eleCenter.dataset.info = "overlay_icon";
        this.#container.appendChild(this.#eleCenter);

        this.#eleCenter.addEventListener("click", (e) =>
        {
            // the second click of a doubleclick would select the next overlapping icon
            if (e.detail < 2) gui.transformOverlay.click(this._screenPos);
        });
        this.#eleCenter.addEventListener("dblclick", () => { this.#cycleGizmo(); });
        this.#eleCenter.addEventListener("contextmenu", (e) =>
        {
            e.preventDefault();
            e.stopPropagation();
            this.#cycleGizmo();
        });
        this.#eleCenter.addEventListener("pointerenter", () => { this.#setHover(true); });
        this.#eleCenter.addEventListener("pointerleave", () => { this.#setHover(false); });
    }

    get id()
    {
        return this._id;
    }

    get screenPos()
    {
        return this._screenPos;
    }

    update()
    {
        this.lastUpdate = performance.now();
        this._updateScreenPos();
        if (this.#eleCenter)
        {
            this.#eleCenter.style.left = this._screenPos[0] + "px";
            this.#eleCenter.style.top = this._screenPos[1] + "px";
        }
    }

    /**
     * @param {number} x
     * @param {number} y
     * @param {number} z
     */
    setPos(x, y, z)
    {
        vec3.set(this._pos, x, y, z);
        this.update();
    }

    /**
     * shown over the canvas icon bar while hovering, after the gizmo hotkeys
     *
     * @param {string} opName
     * @param {string} txt
     */
    setText(opName, txt)
    {
        this.#opName = opName;
        this.#text = txt;
    }

    /**
     * @param {boolean} b
     */
    #setHover(b)
    {
        this.#hovering = b;
        gui.transformOverlay.setHover(this._id, b);
        const el = ele.byId("canvasHoverText");
        el.replaceChildren();
        if (!b) return;

        for (const [key, mode] of this.#hotkeys)
        {
            const elKey = document.createElement("code");
            elKey.classList.add("key");
            elKey.textContent = key;
            const elHotkey = document.createElement("span");
            elHotkey.classList.add("hotkey");
            elHotkey.append(elKey, " " + mode);
            el.append(elHotkey);
        }

        const elName = document.createElement("span");
        elName.classList.add("opname");
        elName.textContent = this.#opName;
        el.append(elName, " " + this.#text);
    }

    #cycleGizmo()
    {
        if (this.#hotkeys.length) gui.cycleGizmoMode(this.#hotkeys.map(([_key, mode]) => { return mode; }));
    }

    /**
     * gizmos of the op besides translate, without any there is nothing to switch and no hotkeys are shown
     *
     * @param {boolean} rotate
     * @param {boolean} scale
     */
    setGizmos(rotate, scale)
    {
        this.#hotkeys = [];
        if (!rotate && !scale) return;
        this.#hotkeys.push(["t", Gizmo.MODE_TRANSLATE]);
        if (rotate) this.#hotkeys.push(["r", Gizmo.MODE_ROTATE]);
        if (scale) this.#hotkeys.push(["s", Gizmo.MODE_SCALE]);
    }

    /**
     * @param {string} [icon] icon name without "icon-" prefix, e.g. "lightbulb"
     */
    setIcon(icon = "circle-dashed")
    {
        if (icon == this.#icon || !this.#eleCenter) return;
        this.#icon = icon;

        if (!this.#eleIcon)
        {
            this.#eleIcon = document.createElement("span");
            this.#eleCenter.appendChild(this.#eleIcon);
        }
        this.#eleIcon.className = "icon icon-" + icon;
        this.#eleCenter.classList.add("transformSpotIcon");
    }

    /**
     * @param {boolean} b
     */
    setHighlight(b)
    {
        this.#eleCenter?.classList.toggle("highlight", b);
    }

    _updateScreenPos()
    {
        if (!this._cgl) return;
        this._cgl.pushModelMatrix();

        const m = mat4.create();
        const pos = vec3.create();
        const emptyvec3 = vec3.create();
        const trans = vec3.create();

        mat4.translate(this._cgl.mvMatrix, this._cgl.mMatrix, this._pos);
        mat4.multiply(m, this._cgl.vMatrix, this._cgl.mMatrix);

        vec3.transformMat4(pos, emptyvec3, m);
        vec3.transformMat4(trans, pos, this._cgl.pMatrix);

        this._cgl.popModelMatrix();

        if (pos[2] > 0)
        {
            this._screenPos[0] = -3000;
        }
        else
        {
            const vp = this._cgl.getViewPort();
            const x = vp[2] - (vp[2] * 0.5 - trans[0] * vp[2] * 0.5);
            const y = vp[3] - (vp[3] * 0.5 + trans[1] * vp[3] * 0.5);

            this._screenPos[0] = x / this._cgl.pixelDensity;
            this._screenPos[1] = y / this._cgl.pixelDensity;
        }
    }

    dispose()
    {
        if (this.#eleCenter) this.#eleCenter.remove();
        if (this.#hovering) this.#setHover(false); // removed elements get no pointerleave
    }
}
