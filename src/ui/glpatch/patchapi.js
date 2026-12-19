import { Logger } from "cables-shared-client";
import { Link, Op, Patch } from "cables";
import GlLink from "./gllink.js";
import undo from "../utils/undo.js";
import { hideToolTip } from "../elements/tooltips.js";
import { gui } from "../gui.js";
import GlPatch from "./glpatch.js";
import { UiOp } from "../core_extend_op.js";

/** @typedef {import("../core_extend_patch.js").UiPatch} UiPatch */

const DEFAULT_ACTIVITY = 0;

export default class GlPatchAPI
{
    static MAX_FLOW_SPEED = 25;
    static FLOW_UPDATE_FRAMES = 5;
    static FLOW_SMOOTHING = 0.3;

    /**
     * @param {Patch} patch
     * @param {GlPatch} glpatch
     */
    constructor(patch, glpatch)
    {
        this._log = new Logger("glpatch");

        /** @type {Patch} */
        this._patch = gui.corePatch();
        this._glPatch = glpatch;
        this._glPatch.patchAPI = this;
        this._flowvisStartFrame = 0;
        this._currentFlowMode = -1;

        /** @type {Set<Op>} */
        this._flowOps = new Set();

        this._patch.on(Patch.EVENT_OP_ADDED, this._onAddOp.bind(this));
        this._patch.on(Patch.EVENT_OP_DELETED, this._onDeleteOp.bind(this));
        this._patch.on(Patch.EVENT_PATCHLOADEND, () => { this._glPatch.bringAreaChildsToFront(); });

        this._patch.on("onLink", this._onLink.bind(this));
        this._patch.on(Link.EVENT_UNLINK, this._onUnLink.bind(this));
    }

    /**
     * @private
     */
    _initPatch()
    {
        let i = 0;
        for (i = 0; i < this._patch.ops.length; i++)
        {
            const op = /** @type {UiOp} */ (this._patch.ops[i]);
            this._glPatch.addOp(op);
        }

        for (i = 0; i < this._patch.ops.length; i++)
        {
            const op = this._patch.ops[i];
            if (!op) continue;

            for (let ip = 0; ip < op.portsIn.length; ip++)
            {
                for (let il = 0; il < op.portsIn[ip].links.length; il++)
                {
                    const link = op.portsIn[ip].links[il];

                    let visible = true;// link.portIn.op.uiAttribs.subPatch != gui.patchView.getCurrentSubPatch();

                    const l = new GlLink(
                        this._glPatch,
                        link,
                        link.id,
                        link.portIn.op.id,
                        link.portOut.op.id,
                        link.portIn.name,
                        link.portOut.name,
                        link.portIn.id,
                        link.portOut.id,
                        link.portIn.type,
                        visible,
                        link.portIn.op.uiAttribs.subPatch);
                }
            }
        }
    }

    stopFlowModeActivity()
    {
        for (let i = 0; i < this._patch.ops.length; i++)
        {
            const op = this._patch.ops[i];

            for (let ip = 0; ip < op.portsIn.length; ip++)
            {
                for (let il = 0; il < op.portsIn[ip].links.length; il++)
                {
                    const link = op.portsIn[ip].links[il];
                    this._glPatch.links[link.id].setFlowModeActivity(1, op.portsIn[ip].get());
                }
            }
        }
    }

    /**
     * @param {number} flowMode
     */
    updateFlowModeActivity(flowMode)
    {
        if (gui.canvasManager.mode == gui.canvasManager.CANVASMODE_MAXIMIZED) return;
        if (flowMode == 0) return;

        if (this._glPatch.viewBox.zoom > 2700) return;
        const frameCount = this._glPatch.cgl.fpsCounter.frameCount;
        if (this._flowvisStartFrame == 0) this._flowvisStartFrame = this._glPatch.frameCount;
        if (this._glPatch.frameCount - this._flowvisStartFrame < 6) return;
        if (this._glPatch.frameCount % GlPatchAPI.FLOW_UPDATE_FRAMES != 0) return;
        const patchFrame = this._patch.getFrameNum() || 0;

        const perf = gui.uiProfiler.start("[glpatch] update flow mode");

        // visible area in patch coords, computed once per update (cheaper than per-op isOnScreen checks)
        const vb = this._glPatch.viewBox;
        const tl = vb.screenToPatchCoord(0, 0);
        const br = vb.screenToPatchCoord(vb.viewWidth, vb.viewHeight);
        const inView = (glop) => { return glop && glop.visible && glop.x + glop.w >= tl[0] && glop.x <= br[0] && glop.y + glop.h >= tl[1] && glop.y <= br[1]; };

        const subPatchOps = /** @type {UiPatch} */ (this._patch).getSubPatchOps(this._glPatch.subPatch);
        const candidates = new Set(subPatchOps);
        for (const op of subPatchOps)
            for (let ip = 0; ip < op.portsOut.length; ip++)
                for (let il = 0; il < op.portsOut[ip].links.length; il++)
                    candidates.add(op.portsOut[ip].links[il].portIn.op);

        for (const op of this._flowOps)
        {
            const glop = this._glPatch.getGlOp(op);
            if (glop && !candidates.has(op)) glop.flowInView = false;
        }
        this._flowOps = candidates;

        for (const op of candidates)
        {
            if (!op) continue;

            const glop = this._glPatch.getGlOp(op);

            // incoming cables from an op in view are visible even if this op is not
            if (!glop || (!inView(glop) && !op.portsIn.some((p) => { return p.links.some((l) => { return inView(this._glPatch.getGlOp(l.portOut.op)); }); })))
            {
                if (glop) glop.flowInView = false;
                continue;
            }

            if (!glop.flowInView)
            {
                glop.flowInView = true;
                // reset counters, otherwise activity accumulated while out of view shows up when it comes back
                for (let ip = 0; ip < op.portsOut.length; ip++)
                {
                    op.portsOut[ip].activityCounter = 0;
                    op.portsOut[ip].activityCounterStartFrame = frameCount;
                }
                for (let ip = 0; ip < op.portsIn.length; ip++)
                {
                    const thePort = op.portsIn[ip];
                    thePort.activityCounter = 0;
                    thePort.activityCounterStartFrame = frameCount;
                    for (let il = 0; il < thePort.links.length; il++)
                    {
                        thePort.links[il].activityCounter = 0;
                        const glLink = this._glPatch.links[thePort.links[il].id];
                        if (glLink) glLink.flowStartFrame = patchFrame;
                    }
                }
                continue;
            }

            if (op.portsIn && op.portsIn[0] && op.portsIn[0].activityCounterStartFrame == frameCount) continue;

            if (op.portsOut)
                for (let ip = 0; ip < op.portsOut.length; ip++)
                {
                    const thePort = op.portsOut[ip];
                    thePort.apf = thePort.activityCounter / (frameCount - thePort.activityCounterStartFrame);
                    thePort.activityCounter = 0;
                    thePort.activityCounterStartFrame = frameCount;

                    const glp = glop.getGlPort(thePort.name);
                    if (glp)glp.setFlowModeActivity();
                }

            if (op.portsIn)
                for (let ip = 0; ip < op.portsIn.length; ip++)
                {
                    const thePort = op.portsIn[ip];
                    thePort.apf = thePort.activityCounter / (frameCount - thePort.activityCounterStartFrame);
                    thePort.activityCounter = 0;
                    thePort.activityCounterStartFrame = frameCount;

                    const glp = glop.getGlPort(thePort.name);
                    if (glp)glp.setFlowModeActivity();

                    for (let il = 0; il < thePort.links.length; il++)
                    {
                        const link = thePort.links[il];
                        const glLink = this._glPatch.links[link.id];
                        if (!glLink)
                        {
                            link.activityCounter = 0;
                            continue;
                        }

                        if (glLink.flowStartFrame == 0)
                        {
                            glLink.flowStartFrame = patchFrame;
                            link.activityCounter = 0;
                            continue;
                        }

                        const linkFrames = patchFrame - glLink.flowStartFrame;
                        if (linkFrames <= 0) continue;

                        const count = link.activityCounter / linkFrames * GlPatchAPI.FLOW_UPDATE_FRAMES;
                        glLink.flowCount += (count - glLink.flowCount) * GlPatchAPI.FLOW_SMOOTHING;
                        const smoothCount = Math.round(glLink.flowCount);

                        let newClass = 0;
                        if (link.activityCounter >= 1) newClass = 1;

                        if (flowMode == 2)
                        {
                            if (smoothCount >= 10) newClass = Math.min(Math.floor(smoothCount / 10) + 3, GlPatchAPI.MAX_FLOW_SPEED);
                            else if (smoothCount >= 5) newClass = 3;
                            else if (smoothCount >= 2) newClass = 2;
                        }

                        // only fetch/serialize the port value if the activity class actually changes
                        if (newClass != glLink._activity) glLink.setFlowModeActivity(newClass, thePort.get());
                        glLink.flowStartFrame = patchFrame;
                        link.activityCounter = 0;
                    }
                }
        }
        perf.finish();
    }

    reset()
    {
        this._initPatch();
    }

    _onLink(p1, p2, link, fromDeserialize)
    {
        if (p1.direction != 0)
        {
            const t = p2;
            p2 = p1;
            p1 = t;
        }

        if (!link.portOut)
        {
            // this._log.warn("link has no portout!");
            return;
        }

        if (!fromDeserialize)
        {
            const undofunc = ((patch, p1Name, p2Name, op1Id, op2Id) =>
            {
                undo.add({
                    "title": "Link port",
                    "context": {
                        "p1Name": p1Name,
                        "p2Name": p2Name
                    },
                    "undo": () =>
                    {
                        const op1 = patch.getOpById(op1Id);
                        const op2 = patch.getOpById(op2Id);
                        if (!op1 || !op2)
                        {
                            this._log.warn("undo: op not found");
                            return;
                        }
                        if (op1.getPortByName(p1Name))
                            op1.getPortByName(p1Name).removeLinkTo(op2.getPortByName(p2Name));
                    },
                    "redo": () =>
                    {
                        patch.link(patch.getOpById(op1Id), p1Name, patch.getOpById(op2Id), p2Name);
                    }
                });
            })(
                link.portOut.op.patch,
                p1.name,
                p2.name,
                p1.op.id,
                p2.op.id
            );
        }

        let visible = true;// p1.op.uiAttribs.subPatch != gui.patchView.getCurrentSubPatch();
        const l = new GlLink(this._glPatch, link, link.id, p1.op.id, p2.op.id, p1.name, p2.name, p1.id, p2.id, p1.type, visible, p1.op.uiAttribs.subPatch);
    }

    _onUnLink(a, b, link)
    {
        if (!link) return;

        const undofunc = ((patch, p1Name, p2Name, op1Id, op2Id) =>
        {
            undo.add({
                "title": "Unlink port",
                "context": {
                    "p1Name": p1Name,
                    "p2Name": p2Name
                },
                "undo": () =>
                {
                    patch.link(patch.getOpById(op1Id), p1Name, patch.getOpById(op2Id), p2Name);
                },
                "redo": () =>
                {
                    const op1 = patch.getOpById(op1Id);
                    const op2 = patch.getOpById(op2Id);
                    if (!op1 || !op2)
                    {
                        this._log.warn("undo: op not found");
                        return;
                    }
                    op1.getPortByName(p1Name).removeLinkTo(op2.getPortByName(p2Name));
                }
            });
        })(
            link.portOut.op.patch,
            link.portIn.getName(),
            link.portOut.getName(),
            link.portIn.op.id,
            link.portOut.op.id
        );

        this._glPatch.deleteLink(link.id);
    }

    /**
     * @param {UiOp} op
     * @param {boolean} fromDeserialize
     */
    _onAddOp(op, fromDeserialize)
    {
        this._glPatch.addOp(op, fromDeserialize);
        if (!fromDeserialize)
        {
            gui.patchView.avoidSamePosition(op);
            gui.patchView.testCollision(op);
        }

        if (op.checkLinkTimeWarnings)op.checkLinkTimeWarnings();

        op.on(Op.EVENT_PORT_ADD, (p) =>
        {
            const glop = this._glPatch.getGlOp(op);
            if (glop) glop.updateSize();
        });
    }

    /**
     * @param {UiOp} op
     */
    _onDeleteOp(op)
    {
        if (!undo.paused()) gui.savedState.setUnSaved("patchApiOnDeleteOp", op.getSubPatch());

        let updateSubs = false;

        if (op.isSubPatchOp()) updateSubs = true;

        this._glPatch.deleteOp(op.id);

        clearInterval(CABLES.UI.hoverInterval);
        CABLES.UI.hoverInterval = -1;
        hideToolTip();

        if (updateSubs)
            gui.bookmarks.needRefreshSubs = true;
    }

    /**
     * @param {string} opid
     */
    showOpParams(opid)
    {
        setTimeout(() =>
        {
            const op = gui.corePatch().getOpById(opid);
            gui.opParams.show(op);
        }, 33);
    }

    /**
     * @param {string} opIdIn
     * @param {string} opIdOut
     * @param {string} portIdIn
     * @param {string} portIdOut
     */
    removeLink(opIdIn, opIdOut, portIdIn, portIdOut)
    {
        const opIn = gui.corePatch().getOpById(opIdIn);
        const pIn = opIn.getPortById(portIdIn);
        const opOut = gui.corePatch().getOpById(opIdOut);
        const pOut = opOut.getPortById(portIdOut);
        if (!pOut) return;
        const l = pOut.getLinkTo(pIn);

        if (l) l.remove();
        else this._log.error("could not remove link");
    }

    /*
     * addOpIntoLink(opIdIn, opIdOut, portIdIn, portIdOut, x, y)
     * {
     *     const opIn = gui.corePatch().getOpById(opIdIn);
     *     const pIn = opIn.getPortById(portIdIn);
     *     const opOut = gui.corePatch().getOpById(opIdOut);
     *     const pOut = opOut.getPortById(portIdOut);
     *     const link = pOut.getLinkTo(pIn);
     *     // options, linkOp, linkPort, link)
     *     gui.opSelect().show({ "x": 0,
     *         "y": 0,
     *         "onOpAdd": (op) =>
     *         {
     *             // op.setUiAttrib({ "translate": { "x": coord[0], "y": coord[1] } });
     *             op.setUiAttrib({ "translate": { "x": x, "y": y } });
     *         } }, null, null, link);
     * }
     */

    deleteOp(id)
    {
        gui.corePatch().deleteOp(id, true);
    }

    setOpUiAttribs(opid, attrName, val)
    {
        const op = gui.corePatch().getOpById(opid);
        if (!op)
        {
            this._log.warn("[setOpUiAttribs] op not found");
            return;
        }

        const attr = {};
        attr[attrName] = val;
        op.setUiAttrib(attr);
    }

    _watchOp(op)
    {
    }
}
