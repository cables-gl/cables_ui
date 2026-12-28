import { Logger, Events } from "cables-shared-client";
import { Port, Op } from "cables";
import { cloneObject } from "cables/src/core/utils.js";
import GlPort from "./glport.js";
import GlText from "../gldraw/gltext.js";
import GlArea from "./glarea.js";
import undo from "../utils/undo.js";
import gluiconfig from "./gluiconfig.js";
import GlPatch from "./glpatch.js";
import defaultOps from "../defaultops.js";
import namespace from "../namespaceutils.js";
import Gui, { gui } from "../gui.js";
import GlRect from "../gldraw/glrect.js";
import GlTextWriter from "../gldraw/gltextwriter.js";
import { UserSettings, userSettings } from "../components/usersettings.js";
import { UiOp } from "../core_extend_op.js";
import GlRectInstancer from "../gldraw/glrectinstancer.js";
import GlLink from "./gllink.js";
import SuggestionDialog from "../components/suggestiondialog.js";
import OpDocs from "../components/opdocs.js";

/** @typedef {import("cables/src/core/core_patch.js").OpUiAttribs} OpUiAttribs */
/** @typedef {import("cables/src/core/core_op.js").OpUiAttribs} OpUiAttribsType */

/** Renders an op on the patchfield ({@link GlPatch}). */
export default class GlOp extends Events
{

    static COLORINDICATOR_SPACING = 5;
    static COLORINDICATOR_WIDTH = 6;
    static TITLE_ICON_SIZE = 23.66;
    static TITLE_ICON_PADDING_LEFT = 4;
    static TITLE_ICON_PADDING_RIGHT = 2;

    static EVENT_HOVER_START = "hoverStart";
    static EVENT_HOVER_END = "hoverEnd";
    static EVENT_MOVE = "move";
    static EVENT_DRAG = "drag";

    /** @type Logger */
    #log = new Logger("glop");

    /** @type Boolean */
    #visible = true;

    /** @type GlRectInstancer */
    #instancer;

    /** @type String */
    #id;

    /** @type {GlPatch} */
    #glPatch;

    /** @type {GlRect} */
    #glRectArea = null;

    _titleExtPortTimeout = null;
    _titleExtPortLastTime = null;

    /** @type {Port} */
    _titleExtPort = null;
    _titleExtPortListener = null;

    /** @type {GlText} */
    #titleExt = null;

    /** @type {GlText} number of stacks in front of the title */
    #titleStacks = null;

    /** @type {GlRect} */
    #icon = null;

    /** @type {String} current icon */
    #iconName = null;

    /** @type {String} */
    #baseIconName = null;

    /** @type {Boolean} */
    _needsUpdate = true;

    /** @type {GlTextWriter} */
    #textWriter = null;

    /** @type {GlArea} */
    _resizableArea = null;

    /** @type {GlRect} */
    #glRectSelectedBorder = null;

    /** @type {GlRect[]} */
    #glRectsStack = [];
    #oldPosZ = 0;

    /** @type {GlRect} */
    #glRectHighlighted = null;

    /** @type {GlRect} */
    #glRectDragTarget = null;

    /** @type {{x:number,y:number}} */
    #dragSnapPos = null;

    /** @type {GlRect} */
    #glRectBg = null;

    /** @type {GlRect} */
    #rectResize = null;

    /** @type {GlRect} */
    _glColorSwatch = null;

    /** @type {GlRect} */
    _glColorIndicator = null;

    /** @type {GlRect} */
    _glColorIndicatorSpacing = null;

    /** @type {GlRect} */
    #glRerouteDot = null;

    #drawOrder = 0;
    #drawRank = 0;
    #drawSubPatch = null;

    minWidth = 10;

    /** @type GlText */
    _glTitle = null;

    /** @type GlText */
    _glComment = null;

    /** @type {Boolean} */
    _hidePorts = false;

    /** @type {Boolean} */
    _hideBgRect = false;

    displayType = 0;

    /** @type {GlPort[]} */
    #glPorts = [];

    /** @type {OpUiAttribs } */
    opUiAttribs = {};

    flowInView = false;

    /** @type {Object<string,GlLink>} */
    _links = {};
    _visPort = null;

    /** @type {GlRect} */
    _glRectContent = null;
    _passiveDragStartX = null;
    _passiveDragStartY = null;
    _dragOldUiAttribs = null;
    _rectBorder = 0;

    /** @type {GlRect} */
    #glLoadingIndicator = null;

    /** @type {GlRect} */
    #glNotWorkingCross = null;

    /** @type {GlRect} */
    #glDisabledCross = null;

    /** @type {GlRect} */
    #glDotError = null;

    /** @type {GlRect} */
    #glDotWarning = null;

    /** @type {GlRect} */
    #glDotHint = null;

    /** @type {Boolean} */
    _transparent = false;

    /** @type {Boolean} */
    #wasInited = false;

    /** @type {Boolean} */
    #wasInCurrentSubpatch = false;

    /** @type {Boolean} */
    #titlePending = false;

    /** @type {string} */
    #pendingTitle = "";

    /** @type {UiOp} */
    #op;

    /**
     * @param {GlPatch} glPatch
     * @param {GlRectInstancer} instancer
     * @param {UiOp} op
     */
    constructor(glPatch, instancer, op)
    {

        super();

        this.DISPLAY_DEFAULT = 0;
        this.DISPLAY_COMMENT = 1;
        this.DISPLAY_UI_AREA = 2;
        this.DISPLAY_UI_AREA_INSTANCER = 3;
        this.DISPLAY_SUBPATCH = 3;
        this.DISPLAY_REROUTE_DOT = 4;

        this.#id = op.id;

        /** @type {GlPatch} */
        this.#glPatch = glPatch;

        this.#op = op;

        /** @type String */
        this._objName = op.objName;

        this.#instancer = instancer;

        /** @type {Number} */
        this._width = gluiconfig.opWidth;

        /** @type {Number} */
        this._height = gluiconfig.opHeight;

        this.setUiAttribs({}, op.uiAttribs);
        this.bringToFront();
        if (this.#op)
        {
            this.#op.on(Op.EVENT_STORAGE_CHANGE, () =>
            {
                this._storageChanged();
            });

            this.#op.on(Op.EVENT_STACKED_CHANGED, () => { this.#updateStackTitle(); });
            this.#op.on(Op.EVENT_STACK_COPIES_CHANGED, () => { this.#updateStackTitle(); });

            this.#op.on(Op.EVENT_PORT_ORDER_CHANGE, () =>
            {
                this.refreshPorts();
            });

            this.#op.on(Op.EVENT_PORT_REMOVED, () =>
            {
                this.refreshPorts();
            });

            if (this.#op.objName.indexOf("Ops.Ui.Comment") === 0) this.displayType = this.DISPLAY_COMMENT;// todo: better use uiattr comment_title
            // else if (this.#op.objName.indexOf("Ops.Ui.Area") === 0) this.displayType = this.DISPLAY_UI_AREA;
            else if (this.#op.uiAttribs.hasArea) this.displayType = this.DISPLAY_UI_AREA;

        }

        this._initGl();

        gui.on(Gui.EVENT_MOUSEOVERPORT, () =>
        {
            this._onMouseHover();
        });

        gui.on(Gui.EVENT_MOUSEOVERPORT_OUT, (_num) =>
        {
            this._onMouseHover();
        });

        this.#glPatch.on(GlPatch.EVENT_SELECTED_OPS_CHANGED, (_num) =>
        {
            if (!this.#visible) return;
            this._updateSelectedRect();
            if (this.selected) this.#updateSelectedBorderSize();
        });

    }

    get isHidden()
    {
        return this.op.uiAttribs.hidden;
    }

    _storageChanged()
    {
        if (this.#op.uiAttribs.hasArea)
            this._rectBorder = 1;

        if (this.#op?.isSubPatchOp())
        {
            this.displayType = this.DISPLAY_SUBPATCH;
            this._rectBorder = 1;

            if (this.#op.isSubPatchOp()) this._rectBorder = gluiconfig.subPatchOpBorder;
            this._updateColors();
            this.refreshPorts();

            this.#op.patch.on(Port.EVENT_SUBPATCH_EXPOSE, (subpatchid) =>
            {
                if (this.#op && this.#op.patchId && this.#op.patchId.get() === subpatchid) this.refreshPorts();
            });
        }
    }

    _initWhenFirstInCurrentSubpatch()
    {
        if (this.#wasInCurrentSubpatch) return;
        if (!this.isInCurrentSubPatch()) return;

        this.#wasInCurrentSubpatch = true;

        if (this.#titlePending)
        {
            this.#titlePending = false;
            this.setTitle(this.#pendingTitle);
        }

        this._storageChanged();
        this.refreshPorts();

        if (this.#glRectBg)
        {
            this.#glRectBg.on(GlRect.EVENT_DRAG, this._onBgRectDrag.bind(this));
            this.#glRectBg.on(GlRect.EVENT_DRAGEND, this._onBgRectDragEnd.bind(this));
            this.#glRectBg.on(GlRect.EVENT_POINTER_DOWN, this._onMouseDown.bind(this));

            this.#glRectBg.on(GlRect.EVENT_POINTER_HOVER, this._onMouseHover.bind(this));
            this.#glRectBg.on(GlRect.EVENT_POINTER_UNHOVER, this._onMouseUnHover.bind(this));
            this.#glRectBg.on(GlRect.EVENT_POINTER_UP, this._onMouseUp.bind(this));
        }

        this._needsUpdate = true;
        this.setHover(false);
        this.updateVisible();
        this.updateSize();
        this.updatePosition();
    }

    _initGl()
    {
        this.#glRectBg = this.#instancer.createRect({ "interactive": true, "draggable": true, "name": "opBg" });
        this.#glRectBg.setSize(gluiconfig.opWidth, gluiconfig.opHeight);
        this.#glRectBg.setColorArray(gui.theme.colors_patch.opBgRect);

        this._initWhenFirstInCurrentSubpatch();
        this.#wasInited = true;
    }

    get objName() { return this._objName; }

    get wasInCurrentSubpatch() { return this.#wasInCurrentSubpatch; }

    get glPatch() { return this.#glPatch; }

    get isDragging() { if (this.#glRectBg) return this.#glRectBg.isDragging; else return false; }

    get x() { if (this.opUiAttribs.translate) return this.opUiAttribs.translate.x; else return 0; }

    get y() { if (this.opUiAttribs.translate) return this.opUiAttribs.translate.y; else return 0; }

    get w() { return this._width; }

    get h() { return this._height; }

    get id() { return this.#id; }

    get title() { return this.opUiAttribs.title; }

    get op() { return this.#op; }

    /**
     * @param {any} _rect
     * @param {any} _offx
     * @param {any} _offy
     * @param {any} _button
     * @param {any} _e
     */
    _onBgRectDrag(_rect, _offx, _offy, _button, _e)
    {
        if (gui.longPressConnector.isActive()) return;
        if (!this.#glRectBg) return;
        if (gui.getRestriction() < Gui.RESTRICT_MODE_FULL) return;

        const glOps = this.#getDragGlOps();
        const ids = Object.keys(glOps);

        if (ids.length == 0) return;
        if (this.#glPatch.isDraggingPort()) return;

        if (!glOps[ids[0]].isPassiveDrag())
            for (const i in glOps)
                glOps[i].startPassiveDrag();

        let offX = this.#glRectBg.dragOffsetX;
        let offY = this.#glRectBg.dragOffsetY;

        if (this.glPatch.mouseState.shiftKey)
            if (Math.abs(offX) > Math.abs(offY)) offY = 0;
            else offX = 0;

        for (const i in glOps)
            glOps[i].setPassiveDragOffset(offX, offY, false);

        this.#glPatch.opShakeDetector.move(offX);

        if (gui.patchView.getSelectedOps().length == 1) this.#glRectBg.setOpacity(0.8, false);
    }

    get drawOrder() { return this.#drawOrder; }

    /**
     * @param {number} rank
     */
    set drawRank(rank)
    {
        if (this.#drawRank == rank) return;
        this.#drawRank = rank;
        this.updatePosition();
    }

    bringToFront()
    {
        const subPatch = this.getSubPatch();
        if (this.#drawSubPatch != subPatch || this.#drawRank != this.#glPatch.getOpDrawTop(subPatch))
        {
            this.#drawSubPatch = subPatch;
            this.#drawOrder = this.#glPatch.nextOpDrawOrder();
            this.#drawRank = this.#glPatch.nextOpDrawRank(subPatch);
            this.updatePosition();
        }
        if (this._resizableArea) this._resizableArea.bringChildrenToFront();
    }

    getPosZ()
    {
        if (!this.op) return gluiconfig.zPosOps;
        if (this.opUiAttribs.hasArea && !this.opUiAttribs.collapsable) return gluiconfig.zPosAreas;
        let z = gluiconfig.zPosOps;
        if ((this._resizableArea && this.opUiAttribs.collapsable) || this.#glPatch.isCollapsableAreaId(this.op.attribs.area)) z = gluiconfig.zPosOpsInAreas;
        else if (!this.op.isLinked()) z = gluiconfig.zPosOpsUnlinked;
        return z - Math.min(this.#drawRank, gluiconfig.zOpsMaxDrawRank) * gluiconfig.zOpSlot;
    }

    #getDragGlOps()
    {
        const glOps = {};
        const selected = this.#glPatch.selectedGlOps;
        for (const i in selected)
        {
            const areaId = selected[i].op.attribs.areaId;
            if (selected[i]._resizableArea && (selected[i].opUiAttribs.collapsable || selected[i].opUiAttribs.moveChilds) && areaId)
            {
                const childs = gui.corePatch().getAreaChildOpsDeep(areaId);
                for (let c = 0; c < childs.length; c++)
                {
                    const child = this.#glPatch.getGlOp(childs[c]);
                    if (child && child != selected[i]) glOps[child.id] = child;
                }
            }
            glOps[i] = selected[i];
        }
        return glOps;
    }

    _onBgRectDragEnd()
    {
        const glOps = this.#getDragGlOps();

        const oldUiAttribs = JSON.parse(this._dragOldUiAttribs);

        if (!this.#op || !oldUiAttribs || !oldUiAttribs.translate) return;

        let changed =
            oldUiAttribs.translate.x != this.#op.uiAttribs.translate.x ||
            oldUiAttribs.translate.y != this.#op.uiAttribs.translate.y;

        if (changed)
        {
            const undoGroup = undo.startGroup();

            for (const i in glOps) glOps[i].endPassiveDrag();
            this.#glPatch.updateOpsAreaMembership(this.#glPatch.selectedGlOps);

            const undof = (scope, _oldUiAttribs) =>
            {
                if (!scope.#op) return;

                const newUiAttr = JSON.stringify(scope.#op.uiAttribs);
                undo.add({
                    "title": "Move op",
                    "undo": () =>
                    {
                        try
                        {
                            const u = JSON.parse(_oldUiAttribs);
                            // scope._glRectBg.setPosition(u.translate.x, u.translate.y);
                            scope.#glPatch.patchAPI.setOpUiAttribs(scope.#id, "translate", { "x": u.translate.x, "y": u.translate.y });
                        }
                        catch (e) {}
                    },
                    "redo": () =>
                    {
                        const u = JSON.parse(newUiAttr);
                        scope.#glPatch.patchAPI.setOpUiAttribs(scope.#id, "translate", { "x": u.translate.x, "y": u.translate.y });

                    /*
                     * scope.op.uiAttribs.translate = { "x": u.translate.x, "y": u.translate.y };
                     * scope._glRectBg.setPosition(u.translate.x, u.translate.y);
                     */
                    }
                });
            };
            undof(this, this._dragOldUiAttribs + "");

            gui.patchView.testCollision(this.#op);

            undo.endGroup(undoGroup, "Move Ops");
        }
        else for (const i in glOps) glOps[i].endPassiveDrag();
    }

    /**
     * @param {PointerEvent} e
     */
    _onMouseDown(e)
    {
        if (gui.getRestriction() < Gui.RESTRICT_MODE_EXPLORER) return;

        if (!this.#op)
        {
            this.#log.warn("glop no op", this);
            return;
        }

        const perf = gui.uiProfiler.start("[glop] mouseDown");

        this.#glPatch.getKeyNav().setStartOp(this.#op);

        if (this.#op.uiAttribs.selectChildsOnClick && this.#op.uiAttribs.area)
        {
            const padding = 0;
            if (this.opUiAttribs.translate)
                this.#glPatch._selectOpsInRect(
                    this.opUiAttribs.translate.x - padding,
                    this.opUiAttribs.translate.y - padding,
                    this.opUiAttribs.translate.x + this.opUiAttribs.area.w + padding,
                    this.opUiAttribs.translate.y + this.opUiAttribs.area.h + padding
                );
        }

        this.#glPatch.opShakeDetector.down(e.offsetX, e.offsetY);

        if (!e.shiftKey)
            if (e.pointerType == "mouse")
            {
                if (this.isHovering()) this.#glPatch.patchAPI.showOpParams(this.#id);
            }
            else
            {
                this.#glPatch.patchAPI.showOpParams(this.#id);
            }

        if (e.altKey || e.metaKey)
        {
            if (!e.shiftKey) this.#glPatch.unselectAll();
            gui.patchView.selectChilds(this.op.id);
            this.#glPatch.emitEvent(GlPatch.EVENT_SELECTED_OPS_CHANGED, gui.patchView.getSelectedOps());
        }

        if (!this.selected)
        {
            if (!e.shiftKey) this.#glPatch.unselectAll();
            this.#glPatch.selectOpId(this.id);
        }

        if (this.#op && this.#op.uiAttribs)
        {
            this._dragOldUiAttribs = JSON.stringify(this.#op.uiAttribs);

            if (this.#glPatch.mouseState.buttonMiddle)
            {
                if (userSettings.get(UserSettings.PREF_QUICKLINK_MIDDLEMOUSE)) gui.longPressConnector.longPressStart(this.#op, e, { "delay": 10 });
            }
            else
            {
                if (userSettings.get(UserSettings.PREF_QUICKLINK_LONGPRESS)) gui.longPressConnector.longPressStart(this.#op, e);
            }
        }

        perf.finish();
    }

    _onMouseHover()
    {
        if (this.#glRectBg?.isHovering())
        {
            if (this.#glPatch.portDragLine?.isActive && this.#glPatch.portDragLine?.glOp != this && this.glPatch.hoverPort == null)
            {
                if (!this.#glPatch.suggestionTeaser)
                {
                    gui.longLinkHover = false;
                    this.#glPatch.suggestionTeaser = new SuggestionDialog([
                        { "name": "" },
                        { "name": "" }
                    ],
                    null,
                    // @ts-ignore
                    { "clientX": 0, "clientY": 0 },
                    null,
                    null,
                    null,
                    null,
                    { "noAnim": false, "tease": true, "hide": true, "opacity": 0.5 });
                }

                setTimeout(() =>
                {
                    gui.longLinkHover = true;
                    if (this.#glPatch.suggestionTeaser)
                    {
                        gui.longLinkHover = true;
                        this.#glPatch.suggestionTeaser.close();

                        this.#glPatch.suggestionTeaser = new SuggestionDialog([
                            { "name": "" },
                            { "name": "" },
                            { "name": "" }
                        ],
                        null,
                        // @ts-ignore
                        { "clientX": 0, "clientY": 0 },
                        null,
                        null,
                        null,
                        null,
                        { "noAnim": false, "tease": true, "hide": true, "opacity": 0.5 });

                    }
                }, 400);

                this.#glPatch.suggestionTeaser.show();
                this.#glPatch.suggestionTeaser.setPos(this.#glPatch.viewBox.mouseX, this.#glPatch.viewBox.mouseY);
            }
            if (this.glPatch.hoverPort != null) this._onMouseUnHover();
        }
    }

    _onMouseUnHover()
    {
        if (this.#glPatch.suggestionTeaser)
        {
            this.#glPatch.suggestionTeaser.close();
            this.#glPatch.suggestionTeaser = null;
        }
    }

    /**
     * @param {any} e
     */
    _onMouseUp(e)
    {
        if (this.#glPatch.mouseState.buttonMiddle)
        {
            if (gui.longPressConnector.isActive()) gui.longPressConnector.finish(e, this.#op);
        }

        this.#glPatch.opShakeDetector.up();
        this.#glPatch.emitEvent(GlPatch.EVENT_MOUSE_UP_OVER_OP, e, this.#id);
        this._onMouseUnHover();

        this.endPassiveDrag();
        this.glPatch.snap.update();
    }

    /**
     * @param {OpUiAttribsType} newAttribs
     * @param {OpUiAttribsType} attr
     */
    setUiAttribs(newAttribs, attr)
    {
        const perf = gui.uiProfiler.start("[glop] setuiattribs");

        if (newAttribs && this.#isOnlyTranslate(newAttribs))
        {
            const from = { "x": this.x, "y": this.y };
            this.opUiAttribs.translate = { "x": attr.translate.x, "y": attr.translate.y };
            this.updatePosition();
            if (undo.isExecuting()) this.#glPatch.animateOpFrom(this.#op, from);
            perf.finish();
            return;
        }

        if (newAttribs && newAttribs.selected) this.#glPatch.selectOpId(this.#id);
        if (newAttribs && !this.opUiAttribs.selected && newAttribs.selected) this.#glPatch.selectOpId(this.#id);

        this.opUiAttribs = cloneObject(attr) || {};

        if (this.opUiAttribs.extendTitlePort && (!this._titleExtPort || this._titleExtPort.name != this.opUiAttribs.extendTitlePort))
        {
            if (this._titleExtPort)
            {
                this._titleExtPort.off(this._titleExtPortlister);
                this._titleExtPort = null;
            }
            this._titleExtPort = this.#op.getPort(this.opUiAttribs.extendTitlePort);
            if (this._titleExtPort)
            {
                this._titleExtPortlister = this._titleExtPort.on("change", () =>
                {
                    clearTimeout(this._titleExtPortTimeout);
                    if (performance.now() - this._titleExtPortLastTime < 50)
                    {
                        this._titleExtPortTimeout = setTimeout(() => { this.update(); }, 50);
                    }
                    this.update();
                    this._titleExtPortLastTime = performance.now();
                });
            }
        }

        if (this.opUiAttribs.display == "reroute")
        {
            this.displayType = this.DISPLAY_REROUTE_DOT;
            this._hideBgRect = true;
        }
        if (newAttribs.hasOwnProperty("highlighted")) this._updateHighlighted();
        if (newAttribs.hasOwnProperty("highlightedMore")) this._updateHighlighted();

        if (newAttribs.hasOwnProperty("hidden")) this.updateVisible();
        if (newAttribs.color) this._updateColors();

        if (newAttribs.hasOwnProperty("loading")) this._updateIndicators();
        if (newAttribs.hasOwnProperty("subPatch") && newAttribs.subPatch != this.#drawSubPatch) this.bringToFront();
        if (newAttribs.hasOwnProperty("translate")) this.updatePosition();

        if (newAttribs.hasOwnProperty("resizable"))
        {
            for (let i = 0; i < this.#glPorts.length; i++) this.#glPorts[i].updateSize();
            this.updateSize();
        }

        if (newAttribs.hasOwnProperty("areaCollapsed"))
        {
            this._resizableArea.update();
            this._needsUpdate = true;

            this.update();
            const ops = gui.corePatch().getOpsByArea(this.op.attribs.area);

            for (let i = 0; i < ops.length; i++)
            {
                const glop = this.#glPatch.getGlOp(ops[i]);
                for (const j in glop._links)
                {
                    glop._links[j].updateVisible();
                }
            }
        }

        perf.finish();
        this._needsUpdate = true;
    }

    /**
     * @param {object} newAttribs
     */
    #isOnlyTranslate(newAttribs)
    {
        if (!newAttribs.translate || !this.opUiAttribs) return false;
        for (const i in newAttribs)
            if (i != "translate") return false;
        return true;
    }

    get uiAttribs()
    {
        return this.opUiAttribs;
    }

    updateIfNeeded()
    {
        if (this._needsUpdate) this.update();
        this._needsUpdate = false;
        if (this._resizableArea) this._resizableArea.updateAnim();
    }

    /**
     * @param {String} iconName name of an icon in the MSDF icon atlas
     */
    setIcon(iconName)
    {
        this.#baseIconName = iconName;
        if (!this.#updateIcon()) return;
        this.updateSize();
        this.updatePosition();
        this.#glPatch.needsRedraw = true;
    }

    /** @returns {Number|null} highest-priority error level for the icon */
    #getIconErrorLevel()
    {
        const errors = this.opUiAttribs.uierrors;
        if (!errors) return null;

        let level = null;
        for (let i = 0; i < errors.length; i++)
        {
            if (errors[i].id != "notworking" && errors[i].level == Op.UI_ERRORLEVEL_ERROR) return Op.UI_ERRORLEVEL_ERROR;
            if (errors[i].level == Op.UI_ERRORLEVEL_WARNING) level = Op.UI_ERRORLEVEL_WARNING;
        }
        return level;
    }

    /** @returns {Boolean} whether the rendered icon changed */
    #updateIcon()
    {
        const errorLevel = this.#getIconErrorLevel();
        const iconName = errorLevel === null ? this.#baseIconName : "alert-triangle";
        if (iconName === this.#iconName) return false;
        if (!this.#textWriter || !this.#glRectBg) return false;

        if (this.#icon) this.#icon = this.#icon.dispose();
        this.#icon = null;
        this.#iconName = null;

        if (iconName)
        {
            this.#icon = this.#textWriter.createIconRect(iconName, {
                "name": "icon",
                "parent": this.#glRectBg,
                "interactive": false
            });
            this.#icon.setSize(GlOp.TITLE_ICON_SIZE, GlOp.TITLE_ICON_SIZE);
            this.#updateIconColor();
            this.#icon.visible = this.visible;
        }

        this.#iconName = iconName;
        return true;
    }

    #updateIconColor()
    {
        if (!this.#icon) return;

        const errorLevel = this.#getIconErrorLevel();
        if (errorLevel !== null)
        {
            const color = errorLevel == Op.UI_ERRORLEVEL_ERROR ? gui.theme.colors_patch.opError : gui.theme.colors_patch.opErrorWarning;
            this.#icon.setColorArray(color);
            return;
        }

        const color = this.opUiAttribs.heatmapIntensity ? [1, 1, 1, 1] : this._OpNameSpaceColor || [0.8, 0.8, 0.8, 1];
        this.#icon.setColor(color[0], color[1], color[2], 1);
    }

    /**
     * @param {string} [title]
     * @param {GlTextWriter} [textWriter]
     */
    setTitle(title, textWriter)
    {
        if (textWriter) this.#textWriter = textWriter;

        if (!this.#wasInCurrentSubpatch)
        {
            this.#titlePending = true;
            this.#pendingTitle = title;
            return;
        }

        const perf = gui.uiProfiler.start("[glop] set title");

        if (!title) title = this.#op.getTitle();
        if (title === undefined)title = "";

        if (
            this.displayType != this.DISPLAY_COMMENT &&
            this.displayType != this.DISPLAY_UI_AREA &&
            title != "var set" &&
            title != "var get" &&
            title != "*" &&
            title != "/" &&
            title != "+" &&
            title != "-" &&
            title != this.#op.shortName) title = "\"" + title + "\"";

        if (this.opUiAttribs.mathTitle)
        {
            let mathStr = "";

            if (this.#op.portsIn[0].getVariableName())mathStr += "#" + this.#op.portsIn[0].getVariableName();
            else if (!this.#op.portsIn[0].isLinked()) mathStr += this.#op.portsIn[0].get();
            else if (!this.#op.portsIn[1].isLinked())mathStr += "x";

            if (this.#op.objName.indexOf(defaultOps.defaultOpNames.Sum) == 0) mathStr += " + ";
            else if (this.#op.objName.indexOf(defaultOps.defaultOpNames.Multiply) == 0) mathStr += " * ";
            else if (this.#op.objName.indexOf(defaultOps.defaultOpNames.Divide) == 0) mathStr += " / ";
            else if (this.#op.objName.indexOf(defaultOps.defaultOpNames.Subtract) == 0) mathStr += " - ";
            else if (this.#op.objName.indexOf(defaultOps.defaultOpNames.GreaterThan) == 0) mathStr += " > ";
            else if (this.#op.objName.indexOf(defaultOps.defaultOpNames.LessThan) == 0) mathStr += " < ";
            else if (this.#op.objName.indexOf(defaultOps.defaultOpNames.Equals) == 0) mathStr += " == ";
            else if (this.#op.objName.indexOf(defaultOps.defaultOpNames.EqualsString) == 0) mathStr += " == ";
            else mathStr += "?";

            if (this.#op.portsIn[1].getVariableName())mathStr += "#" + this.#op.portsIn[1].getVariableName();
            else if (!this.#op.portsIn[1].isLinked()) mathStr += this.#op.portsIn[1].get();
            else if (!this.#op.portsIn[0].isLinked()) mathStr += "x";

            title = mathStr;
        }

        if (this.#op.isCustomOp()) title = "{" + title + "}";

        if (!this._glTitle)
        {
            this._glTitle = new GlText(this.#textWriter, title);
            this._glTitle.setParentRect(this.#glRectBg);
            this._OpNameSpaceColor = GlPatch.getOpNamespaceColor(this.#op.objName);

            if (this.#op.objName.indexOf("Ops.Ui.Comment") === 0)
            {
                this.displayType = this.DISPLAY_COMMENT;
                this._hidePorts = true;
                this._hideBgRect = true;
                this._transparent = true;
            }

            if (this.opUiAttribs.comment_title) // this._op.objName.indexOf("Ops.Ui.Comment") === 0
            {
                this._hidePorts = true;
                this._glTitle.scale = 4;
            }
            this._updateColors();
        }
        else
        {
            if (this._glTitle.text != String(title)) this._glTitle.text = String(title);
        }

        if (this.#baseIconName === null && namespace.isTeamOp(this._objName)) this.setIcon("users");
        else this.#updateIcon();

        perf.finish();
        if (this.#op.isStacked) this.#updateStackTitle(false);
        this.updateSize();
    }

    _updateCommentPosition()
    {
        if (this._glComment)
        {
            let x = this.w + gluiconfig.portWidth;
            if (this.#rectResize) x += this.#rectResize.w;
            if (this._glColorSwatch) x += this._height / 2;
            if (!this._hideBgRect) this._glComment.setPosition(x, 0, gluiconfig.zOpLayerTitle); // normal op comment
            else this._glComment.setPosition(12, this._height, gluiconfig.zOpLayerTitle); // comment op (weird hardcoded values because of title scaling)
        }
    }

    _updateSelectedRect()
    {
        if (!this.#visible || !this.selected)
        {
            if (this.#glRectSelectedBorder) this.#glRectSelectedBorder.visible = false;
            return;
        }

        if (this.selected)
        {
            if (!this.#glRectSelectedBorder)
            {
                if (!this.#instancer) return; // how?

                this.#glRectSelectedBorder = this.#instancer.createRect({ "name": "rectSelected", "parent": this.#glRectBg, "interactive": false });
                this.#glRectSelectedBorder.setColorArray(gui.theme.colors_patch.selected);

                this.#glRectSelectedBorder.visible = this.#visible;
                this.updateSize();
                this.updatePosition();
            }
            this.#glRectSelectedBorder.visible = true;
        }
    }

    #updateSelectedBorderSize()
    {
        if (!this.#glRectSelectedBorder) return;
        if (this._resizableArea)
        {
            // this.#glRectSelectedBorder.setBorder(gluiconfig.subPatchOpBorder);
            this.#glRectSelectedBorder.setSize(0, 0);
        }
        else if (this.#glPatch.getNumSelectedOps() > 1) this.#glRectSelectedBorder.setSize(this._width + gui.theme.patch.selectedOpBorderX, this._height + gui.theme.patch.selectedOpBorderY);
        else this.#glRectSelectedBorder.setSize(0, 0);
    }

    updateSelectedBorder()
    {
        this.#updateSelectedBorderSize();
    }

    updateSize()
    {
        let portsWidthIn = 0;
        let portsWidthOut = 0;

        if (!this.#glRectBg) return;

        const perf = gui.uiProfiler.start("[glop] updatesize");

        let oldGroup = "";
        let groupIndex = 0;
        for (let i = 0; i < this.#glPorts.length; i++)
        {
            if (this.#glPorts[i].port.uiAttribs.group != oldGroup)
            {
                oldGroup = this.#glPorts[i].port.uiAttribs.group;
                groupIndex++;
            }
            this.#glPorts[i].groupIndex = groupIndex;
        }

        const oldHeight = this._height;
        for (let i = 0; i < this.#glPorts.length; i++)
        {
            if (this.#glPorts[i].direction == Port.DIR_IN) portsWidthIn += this.#glPorts[i].width + gluiconfig.portPadding;
            else portsWidthOut += this.#glPorts[i].width + gluiconfig.portPadding;
        }

        if (portsWidthIn != 0) portsWidthIn -= gluiconfig.portPadding;
        if (portsWidthOut != 0) portsWidthOut -= gluiconfig.portPadding;

        this._width = this._getTitleWidth();
        this.minWidth = this._width = Math.max(this._width, Math.max(portsWidthOut, portsWidthIn));
        if (this._glTitle) this._height = Math.max(this._glTitle.height + 5, this.#glRectBg.h);

        if (this.opUiAttribs.height) this._height = this.glPatch.snap.snapY(this.opUiAttribs.height);
        if (this.opUiAttribs.width) this._width = this.glPatch.snap.snapX(Math.max(this.minWidth, this.opUiAttribs.width));

        if (this._height < gluiconfig.opHeight) this._height = gluiconfig.opHeight;

        // if (this.displayType == this.DISPLAY_UI_AREA) this._width = this._height = 20;

        if (this.displayType == this.DISPLAY_REROUTE_DOT)
        {
            this._hidePorts = true;
            this._width = this._height = gluiconfig.opHeight * 0.35;
        }

        if (oldHeight != this._height)
            for (let i = 0; i < this.#glPorts.length; i++)
                this.#glPorts[i].updateSize();

        if (this.#rectResize)
            this.#rectResize.setPosition(this._width, this._height - this.#rectResize.h, gluiconfig.zOpLayerDecoration);

        if (this._glColorIndicator)
        {
            let h = this._height;
            if (this.#glRectArea)h = this.#glRectArea.h;
            if (this.opUiAttribs.area)h = this.opUiAttribs.area.h;

            this._glColorIndicator.setPosition(-GlOp.COLORINDICATOR_WIDTH - GlOp.COLORINDICATOR_SPACING, 0.04, gluiconfig.zOpLayerDecoration);
            this._glColorIndicator.setSize(GlOp.COLORINDICATOR_WIDTH, h);
            this._glColorIndicatorSpacing.setSize(GlOp.COLORINDICATOR_SPACING, h);
        }

        if (this._glColorIndicator && !this.opUiAttribs.color)
        {
            this._glColorIndicator.dispose();
            this._glColorIndicator = null;
            this._glColorIndicatorSpacing.dispose();
            this._glColorIndicatorSpacing = null;
        }

        let ext = 0;
        const indicSize = 0.4;
        if (this.#rectResize)ext += this.#rectResize.w;
        if (this._glColorSwatch)ext += this._height * (indicSize + indicSize);
        this.#glRectBg.setSize(this._width + ext, this._height);
        if (this.#glNotWorkingCross) this.#glNotWorkingCross.setSize(this.#glRectBg.w - gluiconfig.opCrossInsetX * 2, this.#glRectBg.h - gluiconfig.opCrossInsetY * 2);
        if (this.#glDisabledCross) this.#glDisabledCross.setSize(this.#glRectBg.w - gluiconfig.opCrossInsetX * 2, this.#glRectBg.h - gluiconfig.opCrossInsetY * 2);

        if (this._glColorSwatch)
        {
            this._glColorSwatch.setPosition(this._width + (this._height * indicSize * 0.5), this._height * ((1.0 - indicSize) / 2), gluiconfig.zOpLayerDecoration);
            this._glColorSwatch.setSize(this._height * indicSize, this._height * indicSize);
            this._width += this._height * indicSize;
        }

        this.#updateSelectedBorderSize();
        this.#updateStackRects();
        if (this.opUiAttribs.widthOnlyGrow) this._width = Math.max(this._width, this.#glRectBg.w);

        perf.finish();
        this._updateHighlighted();
        this._updateCommentPosition();
    }

    /**
     * @param {boolean} [reposition] false while setting the title, the op is positioned later
     */
    #updateStackTitle(reposition = true)
    {
        if (!this.#glRectBg || !this.#textWriter) return;
        const oldText = this.#titleStacks ? this.#titleStacks.text : null;

        if (this.#op.isStacked && !this.#titleStacks)
        {
            this.#titleStacks = new GlText(this.#textWriter, " ");
            this.#titleStacks.setParentRect(this.#glRectBg);
            this.#titleStacks.setColor(1, 1, 1, 1);
            this.#titleStacks.visible = this.visible;
        }
        if (!this.#op.isStacked && this.#titleStacks) this.#titleStacks = this.#titleStacks.dispose();
        if (this.#titleStacks) this.#titleStacks.text = this.#op.getNumStacks() + "x ";

        const newText = this.#titleStacks ? this.#titleStacks.text : null;
        if (oldText === newText || !reposition) return;

        this.updateSize();
        this.updatePosition();
    }

    #updateStackRects()
    {
        const numRects = this.#op.isStacked ? 2 : 0;

        while (this.#glRectsStack.length > numRects) this.#glRectsStack.pop().dispose();
        while (this.#glRectsStack.length < numRects)
        {
            const opStackGap = 2;
            const opStackBrighten = 0.2;
            const opStackShadeStep = 0.03;

            const r = this.#instancer.createRect({ "name": "opStack", "parent": this.#glRectBg, "interactive": false });
            r.setShape(GlRect.SHAPE_STACK);
            const col = gui.theme.colors_patch.opBgRect;
            const b = opStackBrighten + this.#glRectsStack.length * opStackShadeStep;
            r.setColor(0.5, 0.5, 0.5, 1);
            r.setShapeParam(b);
            this.#glRectsStack.push(r);
        }

        for (let i = 0; i < this.#glRectsStack.length; i++) this.#glRectsStack[i].setSize(this.#glRectBg.w, this.#glRectBg.h);
        this.#updateStackRectsPosition();
    }

    /**
     * stack indicators are drawn behind all ops and cables
     */
    #updateStackRectsPosition()
    {
        for (let i = 0; i < this.#glRectsStack.length; i++)
        {
            const offset = (i + 1) * 2;
            this.#glRectsStack[i].setPosition(offset, offset, gluiconfig.zPosStackRects + i * gluiconfig.zOpLayerStep - this.getPosZ());
        }
    }

    /**
     * @param {GlLink} l
     */
    addLink(l)
    {
        if (!this.opUiAttribs.translate) this.opUiAttribs.translate = { "x": 0, "y": 0 };

        this._links[l.id] = l;
        l.updateVisible();
        this.updatePosition();
    }

    /**
     * @returns {Boolean}
     */
    isHovering()
    {
        if (this.#glRectBg) return this.#glRectBg.isHovering();
    }

    /**
     * @param {Boolean} h
     */
    setHover(h)
    {
        if (!this._isHovering && h) this.emitEvent(GlOp.EVENT_HOVER_START);
        if (this._isHovering && !h) this.emitEvent(GlOp.EVENT_HOVER_END);

        this._isHovering = h;
    }

    #disposeDots()
    {
        if (this.#glDotError) this.#glDotError = this.#glDotError.dispose();
        if (this.#glDotWarning) this.#glDotWarning = this.#glDotWarning.dispose();
        if (this.#glDotHint) this.#glDotHint = this.#glDotHint.dispose();
        if (this.#glLoadingIndicator) this.#glLoadingIndicator = this.#glLoadingIndicator.dispose();
        if (this.#glNotWorkingCross) this.#glNotWorkingCross = this.#glNotWorkingCross.dispose();
    }

    dispose()
    {
        this._disposed = true;
        this._links = {};

        if (this.#glRerouteDot) this.#glRerouteDot = this.#glRerouteDot.dispose();
        if (this.#glRectArea) this.#glRectArea = this.#glRectArea.dispose();
        if (this.#glRectBg) this.#glRectBg = this.#glRectBg.dispose();
        if (this.#glRectSelectedBorder) this.#glRectSelectedBorder = this.#glRectSelectedBorder.dispose();
        for (let i = 0; i < this.#glRectsStack.length; i++) this.#glRectsStack[i].dispose();
        this.#glRectsStack = [];
        if (this.#glRectHighlighted) this.#glRectHighlighted = this.#glRectHighlighted.dispose();
        if (this.#glRectDragTarget) this.#glRectDragTarget = this.#glRectDragTarget.dispose();
        if (this._glTitle) this._glTitle = this._glTitle.dispose();
        if (this._glComment) this._glComment = this._glComment.dispose();
        if (this.#titleExt) this.#titleExt = this.#titleExt.dispose();
        if (this.#titleStacks) this.#titleStacks = this.#titleStacks.dispose();
        if (this.#icon) this.#icon = this.#icon.dispose();
        // if (this._glRectRightHandle) this._glRectRightHandle = this._glRectRightHandle.dispose();
        if (this._resizableArea) this._resizableArea = this._resizableArea.dispose();
        if (this.#rectResize) this.#rectResize = this.#rectResize.dispose();
        if (this._glColorSwatch) this._glColorSwatch = this._glColorSwatch.dispose();
        if (this._glColorIndicator) this._glColorIndicator = this._glColorIndicator.dispose();
        if (this._glColorIndicatorSpacing) this._glColorIndicatorSpacing = this._glColorIndicatorSpacing.dispose();

        this.#disposeDots();
        if (this.#glDisabledCross) this.#glDisabledCross = this.#glDisabledCross.dispose();

        for (let i = 0; i < this.#glPorts.length; i++) this.#glPorts[i].dispose();

        this.#op = null;
        this.#glPorts.length = 0;
        this.#instancer = null;
    }

    /**
     * @param {string} linkId
     */
    removeLink(linkId)
    {
        const l = this._links[linkId];
        if (l)
        {
            delete this._links[linkId];
            this.update();
        }

        // if (this.displayType == this.DISPLAY_REROUTE_DOT && Object.keys(this._links).length == 0){
        //    this.#glPatch.deleteOp(this.#op.id);
        //    gui.corePatch()
        // }
    }

    refreshPorts()
    {
        for (let i = 0; i < this.#glPorts.length; i++) this.#glPorts[i].dispose();
        this.#glPorts.length = 0;

        let portsIn = [];
        let portsOut = [];

        if (!this.#op) return;

        portsIn = portsIn.concat(this.#op.portsIn);

        if (this.displayType === this.DISPLAY_SUBPATCH)
        {
            const ports = gui.patchView.getSubPatchExposedPorts(this.#op.patchId.get(), Port.DIR_IN);

            for (let i = 0; i < ports.length; i++)
                if (portsIn.indexOf(ports[i]) == -1) portsIn.push(ports[i]);
        }

        portsOut = portsOut.concat(this.#op.portsOut);

        if (this.displayType === this.DISPLAY_SUBPATCH)
        {
            const ports = portsOut.concat(gui.patchView.getSubPatchExposedPorts(this.#op.patchId.get(), Port.DIR_OUT));
            for (let i = 0; i < ports.length; i++)
                if (portsOut.indexOf(ports[i]) == -1) portsOut.push(ports[i]);
        }

        this._setupPorts(portsIn);
        this._setupPorts(portsOut);
        this.initColorSwatch();
    }

    /**
     * @param {Port[]} ports
     */
    _setPortIndexAttribs(ports)
    {
        ports = ports.sort((a, b) =>
        {
            return (a.uiAttribs.order || 0) - (b.uiAttribs.order || 0);
        });

        let count = 0;
        let emit = false;
        for (let i = 0; i < ports.length; i++)
        {

            if (this.op.getSubPatch() != ports[i].op.getSubPatch())
            {
                const key = "glPortIndex_" + (ports[i].uiAttribs.order || 0) + this.op.id;
                const o = {};
                o[key] = count;

                if (ports[i].uiAttribs[key] != count) emit = true;

                ports[i].setUiAttribs(o);
            }
            else
            {
                if (ports[i].uiAttribs.glPortIndex != count) emit = true;
                ports[i].setUiAttribs({ "glPortIndex": count });
            }

            if (ports[i].uiAttribs.display == "dropdown") continue;
            if (ports[i].uiAttribs.display == "readonly") continue;
            if (ports[i].uiAttribs.hidePort) continue;
            count++;
        }

        if (emit)
        {
            ports[0].op.emitEvent(GlPort.EVENT_GLPORTORDER_CHANGED);
            if (this.op.getSubPatch() != ports[0].op.getSubPatch()) this.#op.emitEvent(GlPort.EVENT_GLPORTORDER_CHANGED);
        }
        return ports;
    }

    initColorSwatch()
    {
        if (!this.#op) return;
        const ports = this.#op.portsIn;
        let found = false;

        for (let i = 0; i < ports.length; i++)
        {
            if (ports[i].uiAttribs.colorPick)
            {
                if (!this._glColorSwatch)
                {
                    const colorPorts = [ports[i], ports[i + 1], ports[i + 2], ports[i + 3]];

                    this._glColorSwatch = this.#instancer.createRect({ "name": "colorSwatch", "interactive": false, "parent": this.#glRectBg });
                    this._glColorSwatch.setShape(GlRect.SHAPE_FILLED_CIRCLE);

                    this._glColorSwatch.setColor(colorPorts[0].get(), colorPorts[1].get(), colorPorts[2].get(), 1);
                    this.updateSize();

                    const updateColorIndicator = () =>
                    {
                        this._glColorSwatch?.setColor(colorPorts[0]?.get(), colorPorts[1]?.get(), colorPorts[2]?.get(), colorPorts[3]?.get());
                    };

                    colorPorts[0].on(Port.EVENT_UIATTRCHANGE, (attrs, _port) =>
                    {
                        if (attrs.hasOwnProperty("heatmapIntensity")) this._updateColors();

                        if (attrs.hasOwnProperty("greyout"))
                        {
                            if (attrs.greyout)
                            {
                                if (this._glColorSwatch)
                                    this._glColorSwatch = this._glColorSwatch.dispose();
                            }
                            else
                            {
                                this.initColorSwatch();
                            }

                            this.updateSize();
                        }

                    });
                    colorPorts[0].on(Port.EVENT_VALUE_CHANGE, updateColorIndicator);
                    colorPorts[1].on(Port.EVENT_VALUE_CHANGE, updateColorIndicator);
                    colorPorts[2].on(Port.EVENT_VALUE_CHANGE, updateColorIndicator);
                    if (colorPorts[3])colorPorts[3].on("change", updateColorIndicator);
                }
                found = true;
            }
        }

        if (!found && this._glColorSwatch)
        {
            this._glColorSwatch.dispose();
            this._glColorSwatch = null;
        }
    }

    /**
     * @param {Port[]} ports
     */
    _setupPorts(ports)
    {
        let count = 0;

        ports = this._setPortIndexAttribs(ports);

        ports = ports.sort(
            (a, b) =>
            {
                return (a.uiAttribs.order || 0) - (b.uiAttribs.order || 0);
            });

        for (let i = 0; i < ports.length; i++)
        {
            if (ports[i].uiAttribs.display == "dropdown") continue;
            if (ports[i].uiAttribs.display == "readonly") continue;
            if (ports[i].uiAttribs.hidePort) continue;
            // console.log("setupport", ports[i].name);

            this._setupPort(count, ports[i]);
            count++;
        }
    }

    /**
     * @param {number} i
     * @param {Port} p
     */
    _setupPort(i, p)
    {
        const glp = new GlPort(this.#glPatch, this, this.#instancer, p, i, this.#glRectBg);
        this.#glPorts.push(glp);
    }

    updatePosition()
    {
        // ops in subpatches that were never shown are positioned when they are shown first
        if (!this.#wasInCurrentSubpatch) return;
        if (!this.#glRectBg) return;
        if (!this.opUiAttribs.translate) return;
        if (!this.#visible) return;

        if (this.#updateIcon()) this.updateSize();

        this.opUiAttribs.translate.x = this.opUiAttribs.translate.x || 1;
        this.opUiAttribs.translate.y = this.opUiAttribs.translate.y || 1;
        const z = this.getPosZ();
        this.#glRectBg.setPosition(this.opUiAttribs.translate.x, this.opUiAttribs.translate.y, z);
        if (this.#oldPosZ != z)
        {
            this.#oldPosZ = z;
            this.#updateStackRectsPosition();
            for (const i in this._links) if (this._links[i]) this._links[i].update();
        }

        if (this.#glRectSelectedBorder) this.#glRectSelectedBorder.setPosition(-gui.theme.patch.selectedOpBorderX / 2, -gui.theme.patch.selectedOpBorderY / 2, this._resizableArea ? gluiconfig.zOpSlot * 0.75 : gluiconfig.zPosSelectedOpsBorder - this.getPosZ());

        if (this.#icon) this.#icon.setPosition(this._getIconPosition(), (this._height - this.#icon.h) / 2, gluiconfig.zOpLayerTitle);
        if (this.#titleStacks) this.#titleStacks.setPosition(gluiconfig.OpTitlePaddingLeftRight, 0, gluiconfig.zOpLayerTitle);
        if (this._glTitle) this._glTitle.setPosition(this._getTitlePosition(), 0, gluiconfig.zOpLayerTitle);
        if (this.#titleExt) this.#titleExt.setPosition(this._getTitleExtPosition(), 0, gluiconfig.zOpLayerTitle);
        this._updateCommentPosition();
        this._updateIndicators();
        if (this._resizableArea) this._resizableArea.update();

        if (this.opUiAttribs.translate)
            if (this._oldPosx != this.opUiAttribs.translate.x || this._oldPosy != this.opUiAttribs.translate.y)
            {
                this._oldPosx = this.opUiAttribs.translate.x;
                this._oldPosy = this.opUiAttribs.translate.y;
                this.emitEvent(GlOp.EVENT_MOVE);
            }
    }

    getUiAttribs()
    {
        return this.opUiAttribs;
    }

    _getTitleWidth()
    {
        let w = 0;
        if (this.#titleStacks) w += this.#titleStacks.width;
        if (this.#icon) w += this.#icon.w + GlOp.TITLE_ICON_PADDING_RIGHT;
        if (this.#titleExt) w += this.#titleExt.width + gluiconfig.OpTitlePaddingExtTitle;
        if (this._glTitle) w += this._glTitle.width;

        const leftPadding = this.#icon && !this.#titleStacks ? GlOp.TITLE_ICON_PADDING_LEFT : gluiconfig.OpTitlePaddingLeftRight;
        w += leftPadding + gluiconfig.OpTitlePaddingLeftRight;

        return w;
    }

    _getIconPosition()
    {
        if (this.#titleStacks) return gluiconfig.OpTitlePaddingLeftRight + this.#titleStacks.width;
        if (this.#icon) return GlOp.TITLE_ICON_PADDING_LEFT;
        return gluiconfig.OpTitlePaddingLeftRight;
    }

    _getTitlePosition()
    {
        let x = this._getIconPosition();
        if (this.#icon) x += this.#icon.w + GlOp.TITLE_ICON_PADDING_RIGHT;
        return x;
    }

    _getTitleExtPosition()
    {
        return this._getTitlePosition() + this._glTitle.width + gluiconfig.OpTitlePaddingExtTitle;
    }

    updateVisible()
    {
        if (!this.#wasInCurrentSubpatch && this.isInCurrentSubPatch())
        {
            if (!this.#wasInited) this._initGl();
            this._initWhenFirstInCurrentSubpatch();
        }
        this._setVisible();

    }

    set visible(v)
    {
        this._setVisible(v);
    }

    get visible()
    {
        if (!this.isInCurrentSubPatch() || this.opUiAttribs.hidden) return false;
        return this.#visible;
    }

    getSubPatch()
    {
        return this.opUiAttribs.subPatch;
    }

    isInCurrentSubPatch()
    {
        return this.opUiAttribs.subPatch == this.#glPatch.subPatch;
    }

    /**
     * @param {boolean} [v]
     */
    _setVisible(v)
    {
        // console.log("set visi", v, this.#visible);
        let changed = false;
        if (this.#visible == v) return;
        if (v !== undefined)
        {
            changed = true;
            this.#visible = v;
        }

        let visi = this.#visible;

        if (this.opUiAttribs.hidden || !this.isInCurrentSubPatch()) visi = false;

        if (this.#glRectBg) this.#glRectBg.visible = visi;
        if (this._resizableArea) this._resizableArea.visible = visi;
        if (this.#rectResize) this.#rectResize.visible = visi;
        if (this.#titleExt) this.#titleExt.visible = visi;
        if (this.#titleStacks) this.#titleStacks.visible = visi;
        if (this.#icon) this.#icon.visible = visi;
        if (this._glTitle) this._glTitle.visible = visi;
        if (this._glComment) this._glComment.visible = visi;

        if (this.#glDotHint) this.#glDotHint.visible = visi;
        if (this.#glDotWarning) this.#glDotWarning.visible = visi;
        if (this.#glDotError) this.#glDotError.visible = visi;
        if (this.#glNotWorkingCross) this.#glNotWorkingCross.visible = visi;
        if (this.#glDisabledCross) this.#glDisabledCross.visible = visi;

        if (changed) this._updateIndicators();

        if (changed)
        {
            // console.log("chandeg", this._links);
            for (const i in this._links)
            {

                // console.log("change visible ");
                this._links[i].updateVisible();
            }
        }
        if (!visi) this._isHovering = false;
    }

    _updateHighlighted()
    {
        if (this._disposed) return;
        if (this.uiAttribs.highlighted)
        {
            if (!this.#glRectHighlighted && this.isInCurrentSubPatch())
                this.#glRectHighlighted = this.#instancer.createRect({ "name": "oploading", "draggable": false, "interactive": false });

            if (this.#glRectHighlighted)
            {
                if (this.#glRectBg?.isHovering() && this.#glPatch.portDragLine?.isActive && this.glPatch.hoverPort == null) this.#glRectHighlighted.setColorArray(this.#glPatch.portDragLine.color);
                else if (this.uiAttribs.highlightedMore) this.#glRectHighlighted.setColor(0.8, 0.8, 0.8, 1);
                else this.#glRectHighlighted.setColor(0.5, 0.5, 0.5, 1);

                this.#glRectHighlighted.setSize(this.#glRectBg.w + 8, this.#glRectBg.h + 8);
                this.#glRectHighlighted.setPosition(this.#glRectBg.x - 4, this.#glRectBg.y - 4, this.#glRectBg.z + gluiconfig.zOpLayerHighlight);
                this.#glRectHighlighted.visible = true;

            }
        }
        if (this.#glRectHighlighted && !this.uiAttribs.highlighted) this.#glRectHighlighted = this.#glRectHighlighted.dispose();
    }

    _updateIndicators()
    {
        if (this._disposed) return;
        if (!this.isInCurrentSubPatch())
        {

            /*
             * if (this._glDotHint) this._glDotHint.visible = false;
             * if (this._glDotWarnings) this._glDotWarnings.visible = false;
             * if (this._glDotError) this._glDotError.visible = false;
             * if (this._glNotWorkingCross) this._glNotWorkingCross.visible = false;
             * if (this._glLoadingIndicator) this._glLoadingIndicator.visible = false;
             */

            // return;
        }

        if (this.opUiAttribs.loading)
        {
            if (!this.#glLoadingIndicator && this.isInCurrentSubPatch())
            {
                this.#glLoadingIndicator = this.#instancer.createRect({ "name": "oploading", "parent": this.#glRectBg, "draggable": false, "interactive": false });
                this.#glLoadingIndicator.setSize(gui.theme.patch.opStateIndicatorSize, gui.theme.patch.opStateIndicatorSize);
                this.#glLoadingIndicator.setColorArray(gui.theme.colors_patch.opErrorHint);
                this.#glLoadingIndicator.setShape(8);

                this.#glLoadingIndicator.setColor(1, 1, 1, 1);

                this.#glLoadingIndicator.setPosition(-(this._height * 0.125), (this._height * 0.375), gluiconfig.zOpLayerIndicator);
                this.#glLoadingIndicator.visible = true;
            }
        }
        if (!this.opUiAttribs.loading && this.#glLoadingIndicator)
            this.#glLoadingIndicator = this.#glLoadingIndicator.dispose();

        if (!this.#op.enabled)
        {
            if (!this.#glDisabledCross)
            {
                this.#glDisabledCross = this.#instancer.createRect({ "parent": this.#glRectBg, "interactive": false, "name": "disabled cross" });
                this.#glDisabledCross.setSize(this.#glRectBg.w - gluiconfig.opCrossInsetX * 2, this.#glRectBg.h - gluiconfig.opCrossInsetY * 2);
                this.#glDisabledCross.setColorArray(gui.theme.colors_patch.opDisabledCross);
                this.#glDisabledCross.setShape(GlRect.SHAPE_CROSS_THIN);
                this.#glDisabledCross.setPosition(gluiconfig.opCrossInsetX, gluiconfig.opCrossInsetY, gluiconfig.zOpLayerDecoration);
            }
            this.#glDisabledCross.visible = this.visible;
        }
        else if (this.#glDisabledCross) this.#glDisabledCross = this.#glDisabledCross.dispose();

        if (this.opUiAttribs.uierrors && this.opUiAttribs.uierrors.length > 0)
        {
            let hasHints = false;
            let hasWarnings = false;
            let hasErrors = false;
            let notworking = false;

            for (let i = 0; i < this.opUiAttribs.uierrors.length; i++)
            {
                if (this.opUiAttribs.uierrors[i].level == Op.UI_ERRORLEVEL_HINT) hasHints = true;
                if (this.opUiAttribs.uierrors[i].level == Op.UI_ERRORLEVEL_WARNING) hasWarnings = true;
                if (this.opUiAttribs.uierrors[i].id == "notworking") notworking = this.#op.enabled; // disabled cross replaces it, same z layer
                else if (this.opUiAttribs.uierrors[i].level == Op.UI_ERRORLEVEL_ERROR) hasErrors = true;
            }

            let dotX = 0 - gui.theme.patch.opStateIndicatorSize / 2;
            const dotY = this.h / 2 - gui.theme.patch.opStateIndicatorSize / 2;

            if (hasHints && !this.#glDotHint)
            {
                this.#glDotHint = this.#instancer.createRect({ "parent": this.#glRectBg, "interactive": false, "name": "hint dot" });
                this.#glDotHint.setSize(gui.theme.patch.opStateIndicatorSize, gui.theme.patch.opStateIndicatorSize);
                this.#glDotHint.setColorArray(gui.theme.colors_patch.opErrorHint);
                this.#glDotHint.setShape(GlRect.SHAPE_FILLED_CIRCLE);
                this.#glDotHint.visible = this.#visible;
            }

            if (hasWarnings && !this.#glDotWarning)
            {
                this.#glDotWarning = this.#instancer.createRect({ "parent": this.#glRectBg, "interactive": false, "name": "warn dot" });
                this.#glDotWarning.setSize(gui.theme.patch.opStateIndicatorSize, gui.theme.patch.opStateIndicatorSize);
                this.#glDotWarning.setColorArray(gui.theme.colors_patch.opErrorWarning);
                this.#glDotWarning.setShape(GlRect.SHAPE_FILLED_CIRCLE);
                this.#glDotWarning.visible = this.#visible && hasWarnings;
            }

            if (hasErrors && !this.#glDotError)
            {
                this.#glDotError = this.#instancer.createRect({ "parent": this.#glRectBg, "interactive": false, "name": "error dot" });
                this.#glDotError.setSize(gui.theme.patch.opStateIndicatorSize, gui.theme.patch.opStateIndicatorSize);
                this.#glDotError.setColorArray(gui.theme.colors_patch.opError);
                this.#glDotError.setShape(GlRect.SHAPE_FILLED_CIRCLE);
                this.#glDotError.interactive = false;
                this.#glDotError.visible = this.#visible && hasErrors;
            }

            if (notworking && !this.#glNotWorkingCross)
            {
                this.#glNotWorkingCross = this.#instancer.createRect({ "parent": this.#glRectBg, "interactive": false, "name": "notwork cross" });
                this.#glNotWorkingCross.setSize(this.#glRectBg.w - gluiconfig.opCrossInsetX * 2, this.#glRectBg.h - gluiconfig.opCrossInsetY * 2);
                this.#glNotWorkingCross.setColorArray(gui.theme.colors_patch.opNotWorkingCross);
                this.#glNotWorkingCross.setShape(GlRect.SHAPE_CROSS_THIN);
                this.#glNotWorkingCross.interactive = false;
                this.#glNotWorkingCross.visible = this.visible && notworking;
            }

            if (hasHints)
            {
                this.#glDotHint.setPosition(dotX, dotY, gluiconfig.zOpLayerIndicator);
                this.#glDotHint.visible = this.visible && hasHints;

                dotX += 2;
            }

            if (hasWarnings)
            {
                this.#glDotWarning.setPosition(dotX, dotY, gluiconfig.zOpLayerIndicator);
                this.#glDotWarning.visible = this.visible && hasWarnings;
                dotX += 2;
            }

            if (hasErrors)
            {
                this.#glDotError.setPosition(dotX, dotY, gluiconfig.zOpLayerIndicator);
                this.#glDotError.visible = this.visible && hasErrors;
                dotX += 2;
            }

            if (notworking)
            {
                this.#glNotWorkingCross.setPosition(gluiconfig.opCrossInsetX, gluiconfig.opCrossInsetY, gluiconfig.zOpLayerDecoration);
                this.#glNotWorkingCross.visible = this.visible && notworking;
            }

            if (!hasHints && this.#glDotHint) this.#glDotHint = this.#glDotHint.dispose();
            if (!hasWarnings && this.#glDotWarning) this.#glDotWarning = this.#glDotWarning.dispose();
            if (!hasErrors && this.#glDotError) this.#glDotError = this.#glDotError.dispose();
            if (!notworking && this.#glNotWorkingCross) this.#glNotWorkingCross = this.#glNotWorkingCross.dispose();
            if (!hasHints && this.#glDotHint) this.#glDotHint = this.#glDotHint.dispose();
        }
        else
        {
            if (this.#glDotHint) this.#glDotHint = this.#glDotHint.dispose();
            if (this.#glDotWarning) this.#glDotWarning = this.#glDotWarning.dispose();
            if (this.#glDotError) this.#glDotError = this.#glDotError.dispose();
            if (this.#glNotWorkingCross) this.#glNotWorkingCross = this.#glNotWorkingCross.dispose();
            if (this.#glDotHint) this.#glDotHint = this.#glDotHint.dispose();
        }

        if (
            (!this.opUiAttribs.uierrors || this.opUiAttribs.uierrors.length == 0) &&
            (this.#glDotError || this.#glDotWarning || this.#glDotHint))
        {
            this.#disposeDots();
        }
    }

    /**
     * @param {string} str
     */
    _shortenExtTitle(str)
    {
        if (str.startsWith("data:") && str.indexOf(":") > -1)
        {
            const parts = str.split(";");
            str = parts[0];
        }
        if (str.length > 50)str.slice(0, 50);
        return str;
    }

    update()
    {
        if (this._disposed) return;
        if (!this.#wasInCurrentSubpatch) return this._setVisible();
        let doUpdateSize = false;

        if (!this.opUiAttribs) return;

        if (
            (
                this.opUiAttribs.scopeArea || this.opUiAttribs.hasArea || this.displayType == this.DISPLAY_UI_AREA
            )
            && !this._resizableArea)
        {

            this._resizableArea = new GlArea(this.#instancer, this);
            this.updatePosition();
            this._resizableArea.bringChildrenToFront();
            if (this.opUiAttribs.scopeArea)
            {
                const startScope = this.op.getPortByName("areaScopeBegin");
                if (startScope && !startScope.isLinked())
                {
                    const opdocBegin = gui.opDocs.getOpDocByName(this.op.objName);

                    let endOpName = opdocBegin.nameNoVersion + "End";
                    if (opdocBegin.version)endOpName += "_v" + opdocBegin.version;

                    // console.log("scope area create...", endOpName);
                    gui.patchView.addOp(endOpName, { "onOpAdd": (endOp) =>
                    {
                        endOp.setPos(this.x, this.y + 200);
                        // const glEndop = this.#glPatch.getGlOp(endOp);
                        const endScope = endOp.getPortByName("areaScopeEnd");
                        this.op.patch.link(startScope.op, startScope.name, endScope.op, endScope.name);

                    } });

                }

            }
        }

        // extended title
        if (this.displayType != this.DISPLAY_COMMENT)
        {
            if (!this.#titleExt &&
                (
                    this.opUiAttribs.hasOwnProperty("extendTitle") ||
                    this.opUiAttribs.hasOwnProperty("extendTitlePort")))
            {
                this.#titleExt = new GlText(this.#textWriter, " ");
                this.#titleExt.setParentRect(this.#glRectBg);
                this.#titleExt.setColorArray(gui.theme.colors_patch.opTitleExt);

                this.#titleExt.visible = this.visible;
            }
            if (this.#titleExt &&
                (!this.opUiAttribs.hasOwnProperty("extendTitle") || this.opUiAttribs.extendTitle == null || this.opUiAttribs.extendTitle == undefined) &&
                (!this.opUiAttribs.hasOwnProperty("extendTitlePort") || !this.opUiAttribs.extendTitlePort))
            {
                this.#titleExt.dispose();
                this.#titleExt = null;
            }
        }

        if (!this.opUiAttribs.resizable && this.#rectResize)
        {
            this.#rectResize.dispose();
            this.#rectResize = null;

            this.#op.setUiAttribs({
                "height": 1,
                "width": 0
            });
            this.updateSize();
        }

        if (this.opUiAttribs.hasArea && this.#glRectArea)
        {
            this.#glRectArea = this.#instancer.createRect({ "name": "area", "parent": this.#glRectBg, "interactive": false });
            this.#glRectArea.setColor(0, 0, 0, 0.15);
        }

        if (this.opUiAttribs.resizable && !this.#rectResize)
        {
            this.#rectResize = this.#instancer.createRect({ "name": "op resize", "parent": this.#glRectBg, "draggable": true, "interactive": true });
            this.#rectResize.setShape(GlRect.SHAPE_TRIANGLE_BOTTOM);

            if (this.opUiAttribs.hasOwnProperty("resizableX")) this.#rectResize.draggableX = this.opUiAttribs.resizableX;
            if (this.opUiAttribs.hasOwnProperty("resizableY")) this.#rectResize.draggableY = this.opUiAttribs.resizableY;

            this.#rectResize.setSize(gluiconfig.rectResizeSize, gluiconfig.rectResizeSize);
            this.#rectResize.setPosition((this.opUiAttribs.width || 0) - this.#rectResize.w, (this.opUiAttribs.height || 0) - this.#rectResize.h, gluiconfig.zOpLayerDecoration);
            this.#rectResize.setColor(0.24, 0.24, 0.24, 1);

            this.#rectResize.draggable = true;
            this.#rectResize.draggableMove = true;
            this.#rectResize.interactive = true;

            doUpdateSize = true;

            this.#rectResize.on(GlRect.EVENT_POINTER_HOVER, (rect) =>
            {
                this.#glPatch.hoverResizeRect = rect;
            });

            this.#rectResize.on(GlRect.EVENT_POINTER_UNHOVER, (rect) =>
            {
                if (this.#glPatch.hoverResizeRect == rect) this.#glPatch.hoverResizeRect = null;
            });

            this.#rectResize.on(GlRect.EVENT_DRAG, (_e) =>
            {
                if (this.#rectResize)
                {
                    let w = this.#rectResize.x - this.x - this.#rectResize.w / 2;
                    let h = this.#rectResize.y - this.y + this.#rectResize.h / 2;

                    w = Math.max(this.minWidth, w);

                    if (this.opUiAttribs.forceAspect)
                    {
                        h = w * 1 / this.opUiAttribs.forceAspect;

                    }
                    else
                    {
                        w = this.glPatch.snap.snapX(w);
                        h = this.glPatch.snap.snapY(h);

                    }

                    for (let i = 0; i < this.#glPorts.length; i++)
                        this.#glPorts[i].updateSize();

                    if (this.#op) this.#op.setUiAttrib({ "height": h, "width": w });
                    if (this.#op) this.#op.emitEvent("resize", { "height": h, "width": w });
                    this.updateSize();
                }
            });
        }

        const comment = this.opUiAttribs.commentOverwrite || this.opUiAttribs.comment || this.opUiAttribs.comment_text;

        if (comment)
        {
            if (!this._glComment)
            {
                this._glComment = new GlText(this.#textWriter, comment);
                this._glComment.setParentRect(this.#glRectBg);
                this._glComment.setColorArray(gui.theme.colors_patch.patchComment);
            }

            if (comment != this._glComment.text) this._glComment.text = comment;
            this._glComment.visible = this.visible;
        }
        else if (this._glComment) this._glComment = this._glComment.dispose();

        if (this.opUiAttribs.hasOwnProperty("comment_title")) this.setTitle(this.opUiAttribs.comment_title);
        else if (this.opUiAttribs.title != this._glTitle.text) this.setTitle(this.opUiAttribs.title);

        if (this.#titleExt)
        {
            if (this.opUiAttribs.hasOwnProperty("extendTitlePort") && this.opUiAttribs.extendTitlePort)
            {
                const thePort = this.#op.getPort(this.opUiAttribs.extendTitlePort);
                if (thePort)
                {
                    let portVar = thePort.get();
                    if (thePort.type == Port.TYPE_NUMBER) portVar = Math.round(portVar * 10000) / 10000;
                    const str = this._shortenExtTitle(" " + thePort.getTitle() + ": " + portVar);

                    if (str != this.#titleExt.text)
                    {
                        this.#titleExt.text = str;
                        doUpdateSize = true;
                    }
                }
            }
            else
            if (this.opUiAttribs.hasOwnProperty("extendTitle"))
            {
                const str = this._shortenExtTitle(" " + this.opUiAttribs.extendTitle);

                // @ts-ignore
                if (this.#titleExt.textOrig != str)
                {
                    // @ts-ignore
                    this.#titleExt.textOrig = str;

                    let shortenStr = str;
                    if (shortenStr.length > 30)shortenStr = str.substring(0, 30) + "...";
                    this.#titleExt.text = shortenStr;
                    doUpdateSize = true;
                }
            }
        }

        if (doUpdateSize) this.updateSize();
        this.updatePosition();
        this._updateColors();
        this._updateIndicators();

        if (this.displayType == this.DISPLAY_REROUTE_DOT)
        {
            if (!this.#glRerouteDot)
                this.#glRerouteDot = this.#instancer.createRect({ "name": "reroutedog", "draggable": false, "interactive": false });

            this._glTitle.text = "";
            this.#glRerouteDot.setSize(this._width, this._height);

            this.#glRerouteDot.setPosition(-0.5, 0, gluiconfig.zOpLayerIndicator);
            this.#glRerouteDot.setParent(this.#glRectBg);

            this.#glRerouteDot.setColorArray(GlPort.getInactiveColor(this.#glPorts[0].port.type));
            this.#glRerouteDot.setShape(GlRect.SHAPE_FILLED_CIRCLE);

            this.#glRectBg.setColor(0, 0, 0, 0);
        }

        for (const i in this._links) if (this._links[i]) this._links[i].update();
        this.#glPatch.needsRedraw = true;
    }

    /*
     * _updateSizeRightHandle()
     * {
     *     if (!this._glRectRightHandle) return;
     *     this._glRectRightHandle.setPosition(this.w, 0);
     *     this._glRectRightHandle.setSize(5, this.h);
     * }
     */

    _updateColors()
    {
        if (!this.#glRectBg || !this._glTitle) return;

        this.#updateIconColor();

        if (this.opUiAttribs.heatmapIntensity)
        {
            this._glTitle.setColor(1, 1, 1, 1);
            this.#glRectBg.setColor(
                0.1 + (this.opUiAttribs.heatmapIntensity), 0.1, 0.3 - (0.3 * this.opUiAttribs.heatmapIntensity), 1);
            return;
        }

        if (this.opUiAttribs.comment_title)
        {
            if (this.opUiAttribs.hasOwnProperty("color") && this.opUiAttribs.color)
            {
                this._glTitle.setColorArray(chroma.hex(this.opUiAttribs.color).gl());
                this.updateSize();
            }
            else this._glTitle.setColorArray(gui.theme.colors_patch.patchComment);
        }
        else
        {
            if (this._OpNameSpaceColor)
                this._glTitle.setColor(this._OpNameSpaceColor[0], this._OpNameSpaceColor[1], this._OpNameSpaceColor[2]);
            else this._glTitle.setColor(0.8, 0.8, 0.8);
        }

        this.#glRectBg.setBorder(this._rectBorder);

        if (this.opUiAttribs.selected)
        {
            this.#glRectBg.setSelected(true);

            if (gui.theme.colors_patch.opBgRectSelected) this.#glRectBg.setColorArray(gui.theme.colors_patch.opBgRectSelected);
        }
        else
        {
            this.#glRectBg.setSelected(false);

            if (this._transparent)
            {
                // @ts-ignore
                this.#glRectBg.setColorArray(gui.theme.colors_patch.transparent);
            }
            else
            {
                // console.log("${}", this.glPatch.viewBox.zoom);
                this.#glRectBg.setColorArray(gui.theme.colors_patch.opBgRect);
                if (this.opUiAttribs.hasOwnProperty("color") && this.opUiAttribs.color)
                {
                    // if (this.glPatch.viewBox.zoom > 1000)
                    // {

                    //     this._glRectBg.setColorArray(chroma.hex(this.opUiAttribs.color).gl());
                    // }
                    // else
                    //     // this._glRectBg.setColorArray(chroma.hex(this.opUiAttribs.color).darken(3.3).gl());

                    //     /*
                    //      * if (!this._glRectRightHandle && this.displayType != this.DISPLAY_UI_AREA)
                    //      * {
                    //      *     this._glRectRightHandle = this._instancer.createRect();
                    //      *     this._glRectRightHandle.setParent(this._glRectBg);
                    //      *     this._updateSizeRightHandle();
                    //      * }
                    //      */

                //     // if (this._glRectRightHandle) this._glRectRightHandle.setColor(chroma.hex(this.opUiAttribs.color).gl());
                }
                else
                {

                /*
                     * if (this._glRectRightHandle && this.opUiAttribs.color == null)
                     * {
                     *     this._glRectRightHandle.dispose();
                     *     this._glRectRightHandle = null;
                     * }
                     */
                }
            }
        }
        if (this.opUiAttribs.hasOwnProperty("color") && this.opUiAttribs.color)
        {
            // this._glRectBg.setColorArray(chroma.hex(this.opUiAttribs.color).darken(3.3).gl());
            if (!this._glColorIndicator)
            {

                this._glColorIndicator = this.#instancer.createRect({ "name": "colorindicator", "interactive": false, "parent": this.#glRectBg });
                this._glColorIndicator.setParent(this.#glRectBg);

                this._glColorIndicatorSpacing = this.#instancer.createRect({ "name": "cispacing", "interactive": false, "parent": this.#glRectBg });
                this._glColorIndicatorSpacing.setParent(this.#glRectBg);
                this._glColorIndicatorSpacing.setPosition(-GlOp.COLORINDICATOR_SPACING, 0, gluiconfig.zOpLayerDecoration);
                this._glColorIndicatorSpacing.setSize(GlOp.COLORINDICATOR_SPACING, this._height);
            }
            this._glColorIndicator.setColorArray(chroma.hex(this.opUiAttribs.color).gl());
        }

        if (this.displayType === this.DISPLAY_UI_AREA && !this.selected)
        {
            this.#glRectBg.setColor(0, 0, 0, 0.15);
        }
        else
        {
            this.#glRectBg.setOpacity(0.9, false);
            this._glTitle.setOpacity(1);
        }

        if (this.#glNotWorkingCross)
        {
            this._glTitle.setOpacity(0.7);
        }

        if (this._hideBgRect && !this.selected)
        {
            this.#glRectBg.setOpacity(0.0, true);
        }

        if (this._hidePorts) for (let i = 0; i < this.#glPorts.length; i++) this.#glPorts[i].rect.setOpacity(0);

        if (this._glColorIndicatorSpacing)
        {
            let col = this.#glRectBg.color;
            this._glColorIndicatorSpacing.setColorArray(col);
        }
    }

    get selected() { return this.opUiAttribs.selected; }

    set selected(s)
    {
        if (!this.#op) return;
        if (this.selected != s || s != this.opUiAttribs.selected)
        {
            if (s != this.opUiAttribs.selected)
            {
                if (s) this.bringToFront();
                this.#op.setUiAttribs({ "selected": s });

                for (const i in this._links) this._links[i].updateColor();

                this.#glPatch._updateNumberOfSelectedOps();
                if (s) this.#glPatch.selectOpId(this.#id);
            }

            this.updatePosition();
            this._updateSelectedRect();
        }
    }

    /**
     * @param {string} id
     * @param {boolean} center
     */
    getPortPos(id, center = true)
    {
        if (!this.#op) return;
        this._setPortIndexAttribs(this.#op.portsIn);

        if (this.displayType == this.DISPLAY_REROUTE_DOT)
        {

            /*
             * this._setPortIndexAttribs(this._op.portsIn);
             * return this.w / 2;
             */
        }

        return this.#op.getPortPosX(id, null, center, this.w);
    }

    isPassiveDrag()
    {
        return !(this._passiveDragStartX == null && this._passiveDragStartY == null);
    }

    endPassiveDrag()
    {
        if (this.#glRectDragTarget) this.#glRectDragTarget = this.#glRectDragTarget.dispose();

        let from = null;
        if (this.#dragSnapPos && this.#op)
        {
            from = { "x": this.x, "y": this.y };
            this.opUiAttribs.translate = this.#dragSnapPos;
            this.#op.uiAttribs.translate = { "x": this.x, "y": this.y };
        }
        this.#dragSnapPos = null;

        if (this._passiveDragStartX !== null && this._passiveDragStartY !== null)
            if (this._passiveDragStartX != this.x || this._passiveDragStartY != this.y)
            {
                this.#commitDragPosition();

                (function (scope, newX, newY, oldX, oldY)
                {
                    undo.add({
                        "title": "Move op",
                        "undo": function ()
                        {
                            try
                            {
                                scope.#glPatch.patchAPI.setOpUiAttribs(scope.#id, "translate", { "x": newX, "y": newY });
                            }
                            catch (e) {}
                        },
                        "redo": function ()
                        {
                            scope.#glPatch.patchAPI.setOpUiAttribs(scope.#id, "translate", { "x": oldX, "y": oldY });
                        }
                    });
                }(this, this._passiveDragStartX, this._passiveDragStartY, this.x, this.y));

                gui.savedState.setUnSaved("opDrag", this.op.getSubPatch());
            }

        this._passiveDragStartX = null;
        this._passiveDragStartY = null;

        if (from) this.#glPatch.animateOpFrom(this.#op, from);
    }

    #commitDragPosition()
    {
        const x = this.x;
        const y = this.y;
        this.#op.uiAttribs.translate = { "x": this._passiveDragStartX, "y": this._passiveDragStartY };
        this.#op.setUiAttrib({ "translate": { "x": x, "y": y } });
    }

    /** dark rect showing where the dragged op will snap to on release */
    #updateDragTargetRect()
    {
        if (!this.#glRectBg || !this.#instancer) return;
        if (!this.#glRectDragTarget)
        {
            this.#glRectDragTarget = this.#instancer.createRect({ "name": "dragTarget", "interactive": false });
            this.#glRectDragTarget.setColor(0, 0, 0, 0.25);
        }

        this.#glRectDragTarget.visible = this.#dragSnapPos.x != this.x || this.#dragSnapPos.y != this.y;
        this.#glRectDragTarget.setSize(this.#glRectBg.w, this.#glRectBg.h);
        this.#glRectDragTarget.setPosition(this.#dragSnapPos.x, this.#dragSnapPos.y, gluiconfig.zPosDragTarget);
    }

    startPassiveDrag()
    {
        this._passiveDragStartX = this.x;
        this._passiveDragStartY = this.y;
    }

    /**
     * @param {number} x
     * @param {number} y
     */
    setPassiveDragOffset(x, y)
    {
        if (!this.#op) return;
        if (!this._passiveDragStartX) this.startPassiveDrag();

        if (gui.patchView.getSelectedOps().length == 1 && this.opUiAttribs.moveableOnlyY)x = 0;
        x = this._passiveDragStartX + x;
        y = this._passiveDragStartY + y;

        if (this.op.tempData.scopeAreaStartOp) x = this.op.tempData.scopeAreaStartOp.uiAttribs.translate.x;

        this.#dragSnapPos = {
            "x": this.#glPatch.snap.snapOpX(x, this.#op),
            "y": this.#glPatch.snap.snapY(y, this.#glPatch._pressedCtrlKey)
        };
        if (this.op.tempData.scopeAreaStartOp) this.#dragSnapPos.x = x;

        const reduceMotion = userSettings.get(UserSettings.PREF_REDUCE_MOTION);
        if (reduceMotion)
        {
            x = this.#dragSnapPos.x;
            y = this.#dragSnapPos.y;
        }

        if (x != this.x || y != this.y)
        {
            this.#op.uiAttribs.translate = { "x": x, "y": y };
            this.opUiAttribs.translate = { "x": x, "y": y };
            this.updatePosition();
        }
        if (!reduceMotion) this.#updateDragTargetRect();
        this.emitEvent(GlOp.EVENT_DRAG);

        if (!this.#op) return;
        if (this.op.tempData.scopeAreaEndOp)
        {
            const scopeEndOp = this.op.tempData.scopeAreaEndOp;
            scopeEndOp.setPos(this.op.uiAttribs.translate.x, scopeEndOp.uiAttribs.translate.y);

            this._resizableArea.update();
        }

    }

    /**
     * @param {string} name
     */
    getGlPort(name)
    {
        for (let i = 0; i < this.#glPorts.length; i++)
            if (this.#glPorts[i].name == name)
                return this.#glPorts[i];
    }

    /**
     * @param {string} opid
     * @param {string} portname
     */
    getGlPortsLinkedToPort(opid, portname)
    {
        const ports = [];

        for (const i in this._links)
        {
            if (this._links[i].nameInput == portname && this._links[i].opIdInput == opid)
            {
                const op = this.#glPatch.getOp(this._links[i].opIdOutput);
                ports.push(op.getGlPort(this._links[i].nameOutput));
            }
            if (this._links[i].nameOutput == portname && this._links[i].opIdOutput == opid)
            {
                const op = this.#glPatch.getOp(this._links[i].opIdInput);
                if (op)ports.push(op.getGlPort(this._links[i].nameInput));
            }
        }

        return ports;
    }

    updateTheme()
    {
        this._OpNameSpaceColor = GlPatch.getOpNamespaceColor(this.#op.objName);
        this._updateColors();

        for (const i in this._links) this._links[i].updateTheme();
        for (let i = 0; i < this.#glPorts.length; i++) this.#glPorts[i]._updateColor();

        this.update();
        this.updateSize();
        this._updateIndicators();

        if (this.#titleExt) this.#titleExt.setColorArray(gui.theme.colors_patch.opTitleExt);
        if (this.#glRectSelectedBorder) this.#glRectSelectedBorder.setColorArray(gui.theme.colors_patch.selectedBorder || gui.theme.colors_patch.selected);

        if (this.#glDotHint) this.#glDotHint.setColorArray(gui.theme.colors_patch.opErrorHint);
        if (this.#glDotWarning) this.#glDotWarning.setColorArray(gui.theme.colors_patch.opErrorWarning);
        if (this.#glDotError) this.#glDotError.setColorArray(gui.theme.colors_patch.opError);
        if (this.#glNotWorkingCross) this.#glNotWorkingCross.setColorArray(gui.theme.colors_patch.opNotWorkingCross);
        if (this.#glDisabledCross) this.#glDisabledCross.setColorArray(gui.theme.colors_patch.opDisabledCross);

        if (this.#glDotHint) this.#glDotHint.setSize(gui.theme.patch.opStateIndicatorSize, gui.theme.patch.opStateIndicatorSize);
        if (this.#glDotWarning) this.#glDotWarning.setSize(gui.theme.patch.opStateIndicatorSize, gui.theme.patch.opStateIndicatorSize);
        if (this.#glDotError) this.#glDotError.setSize(gui.theme.patch.opStateIndicatorSize, gui.theme.patch.opStateIndicatorSize);
        if (this.#glLoadingIndicator) this.#glLoadingIndicator.setSize(gui.theme.patch.opStateIndicatorSize, gui.theme.patch.opStateIndicatorSize);
    }

    updateVizFlowMode()
    {
        for (let i = 0; i < this.#glPorts.length; i++)
            this.#glPorts[i]._updateColor();

        for (let i in this._links)
            this._links[i].setFlowModeActivity(0, 0);
    }

    isOnScreen()
    {

        const vb = this.glPatch.viewBox;
        const tl = vb.screenToPatchCoord(0, 0);
        const br = vb.screenToPatchCoord(vb.viewWidth, vb.viewHeight);

        const onScreen = this.visible && this.x + this.w >= tl[0] &&
            this.x <= br[0] &&
            this.y + this.h >= tl[1] &&
            this.y <= br[1];

        return onScreen;
    }
}
