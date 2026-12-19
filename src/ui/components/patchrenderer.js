import { Events } from "cables-shared-client";

/** @typedef {import("cables-shared-client").SerializedPatch} SerializedPatch */
/** @typedef {import("../glpatch/keynav.js").KeyNav} KeyNav */
/** @typedef {import("../core_extend_op.js").UiOp} UiOp */
/** @typedef {import("../glpatch/glop.js").default} GlOp */

/**
 * Base for patch renderers (GlPatch, NoPatchEditor), defines what PatchView can call on them.
 */
export default class PatchRenderer extends Events
{

    /** @returns {string} */
    get name() { return ""; }

    /** @returns {boolean} */
    isFocused() { return false; }

    focus() {}

    dispose() {}

    /**
     * @param {number} _x
     * @param {number} _y
     * @param {number} _w
     * @param {number} _h
     */
    setSize(_x, _y, _w, _h) {}

    /** @param {SerializedPatch} _proj */
    setProject(_proj) {}

    /** @returns {boolean} */
    isDraggingPort() { return false; }

    /** @returns {string|number} */
    getCurrentSubPatch() { return 0; }

    /**
     * @param {string} _sub
     * @param {function} [_next]
     */
    setCurrentSubPatch(_sub, _next) {}

    /**
     * @param {number} _x
     * @param {number} _y
     */
    center(_x, _y) {}

    /** @returns {KeyNav} */
    getKeyNav() { return null; }

    /**
     * @param {UiOp} _op
     * @returns {GlOp}
     */
    getGlOp(_op) { return null; }

    /** @param {Object<string, GlOp>|GlOp[]} _glOps */
    updateOpsAreaMembership(_glOps) {}
}
