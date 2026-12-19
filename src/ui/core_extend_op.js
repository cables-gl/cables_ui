/**
 * @typedef LinkObject
 * @property {Port} in
 * @property {Port} out
 */

/**
 * extending core classes for helper functions which will be only available in ui/editor mode
 */

import { Link, Op, Patch, Port } from "cables";
import { Logger } from "cables-shared-client";
import defaultOps from "./defaultops.js";
import gluiconfig from "./glpatch/gluiconfig.js";
import { gui } from "./gui.js";
import { GuiText } from "./text.js";
import { getConverters } from "./components/converterops.js";
import { UiPort } from "./core_extend_port.js";
import GlPatch from "./glpatch/glpatch.js";

/** @typedef {import("cables").Patch<any>} PatchAny */
/** @typedef {import("cables/src/core/core_op.js").OpInstanceId} OpInstanceId */

CABLES.OpUnLinkTempReLinkP1 = null;
CABLES.OpUnLinkTempReLinkP2 = null;

/**
 * @extends Op<UiOp>
 */
class UiOp extends Op
{
    #log = new Logger("uiop");
    static PORT_UIATTR_HOVER = "hover";

    /** @type {Boolean} set by op script Ops.Ui.SubPatchInput */
    innerInput;

    /** @type {Boolean} set by op script Ops.Ui.SubPatchOutput */
    innerOutput;

    deleted = false;

    /**
     * @param {PatchAny} patch
     * @param {string} objName
     */
    constructor(patch, objName, id = null)
    {
        super(patch, objName, id);
        this.initUi();
    }

    isAnimated()
    {
        for (let j = 0; j < this.portsIn.length; j++)
            if (this.portsIn[j].isAnimated()) return true;
        return false;
    }

    #onportsChangeSoon()
    {
        if (!this.portChangeTo)
        {

            this.portChangeTo = CABLES.idleCallbackSoon(this.portChangeTo, () =>
            {
                this.portChangeTo = null;
                this.setUiError("dupeport", null);
                this.setUiError("dupeport", null);

                for (let i = 0; i < this.portsIn.length; i++)
                {
                    if (this.portsIn[i].name.indexOf("\'") > -1 || this.portsIn[i].name.indexOf("\"") > -1)
                        this.setUiError("dupeport", "Invalid portname");

                    for (let j = 0; j < this.portsOut.length; j++)
                        if (this.portsIn[i] != this.portsOut[j] && this.portsIn[i].name == this.portsOut[j].name)
                            this.setUiError("dupeport", "Duplicate Port name: " + this.portsOut[j].name + ". Must be unique!", 2);

                    for (let j = 0; j < this.portsIn.length; j++)
                        if (this.portsIn[i] != this.portsIn[j] && this.portsIn[i].name == this.portsIn[j].name)
                            this.setUiError("dupeport", "Duplicate Port name: " + this.portsIn[j].name + ". Must be unique!", 2);
                }
            });
        }
    }

    initUi()
    {
        this.on(Op.EVENT_PORT_ADD, () => { this.#onportsChangeSoon(); });
        this.on(Op.EVENT_PORT_REMOVE, () => { this.#onportsChangeSoon(); });
    }

    undoUnLinkTemporary()
    {
        if (this.shakeLink) this.shakeLink.remove();
        this.shakeLink = null;

        if (this.oldLinks)
        {
            for (let i = 0; i < this.oldLinks.length; i++)
            {
                this.patch.link(
                    this.oldLinks[i].in.op,
                    this.oldLinks[i].in.getName(),
                    this.oldLinks[i].out.op,
                    this.oldLinks[i].out.getName()
                );
            }
            this.oldLinks.length = 0;
        }

        CABLES.OpUnLinkTempReLinkP1 = null;
        CABLES.OpUnLinkTempReLinkP2 = null;
    }

    /**
     * @param {Port} otherPort
     * @param {boolean} countConverters
     */
    countFittingPorts(otherPort, countConverters)
    {
        let count = 0;
        if (otherPort.direction == Port.DIR_IN)
            for (const ipo in this.portsOut) if ((countConverters && getConverters(otherPort, this.portsOut[ipo]).length > 0) || Link.canLink(otherPort, this.portsOut[ipo])) count++;

        if (otherPort.direction == Port.DIR_OUT)
            for (const ipi in this.portsIn) if ((countConverters && getConverters(otherPort, this.portsIn[ipi]).length > 0) || Link.canLink(otherPort, this.portsIn[ipi])) count++;

        return count;
    }

    /**
     * @param {Port} otherPort
     * @param {boolean} inPortsFirst
     * @param {undefined} useConverters
     */
    findFittingPort(otherPort, inPortsFirst = false, useConverters = false)
    {
        if (inPortsFirst)
        {
            for (const ipi in this.portsIn) if ((useConverters && getConverters(otherPort, this.portsIn[ipi]).length > 0) || Link.canLink(otherPort, this.portsIn[ipi])) return this.portsIn[ipi];
            for (const ipo in this.portsOut) if ((useConverters && getConverters(otherPort, this.portsOut[ipo]).length > 0) || Link.canLink(otherPort, this.portsOut[ipo])) return this.portsOut[ipo];
        }
        else
        {
            for (const ipo in this.portsOut) if ((useConverters && getConverters(otherPort, this.portsOut[ipo]).length > 0) || Link.canLink(otherPort, this.portsOut[ipo])) return this.portsOut[ipo];
            for (const ipi in this.portsIn) if ((useConverters && getConverters(otherPort, this.portsIn[ipi]).length > 0) || Link.canLink(otherPort, this.portsIn[ipi])) return this.portsIn[ipi];
        }
    }

    /**
     * disconnect all links
     */
    unLink()
    {
        for (let ipo = 0; ipo < this.portsOut.length; ipo++) this.portsOut[ipo].removeLinks();
        for (let ipi = 0; ipi < this.portsIn.length; ipi++) this.portsIn[ipi].removeLinks();
    }

    unLinkReconnectOthers()
    {
        this.unLinkOptions(true, false);
    }

    unLinkTemporary()
    {
        this.unLinkOptions(true, true);
    }

    /**
     * @param {boolean} tryRelink
     * @param {boolean} temporary
     */
    unLinkOptions(tryRelink, temporary)
    {

        this.shakeLink = null;

        /** @type {LinkObject[]} */
        this.oldLinks = [];

        CABLES.OpUnLinkTempReLinkP1 = null;
        CABLES.OpUnLinkTempReLinkP2 = null;

        // console.log("tryrelink", tryRelink, this.getFirstPortIn(), this.getFirstPortOut());

        if (tryRelink)
        {
            if (
                this.getFirstPortIn() &&
                this.getFirstPortOut() &&
                this.getFirstPortIn().isLinked() &&
                this.getFirstPortOut().isLinked()
            )
            {
                if (this.getFirstPortIn().getType() == this.getFirstPortOut().getType() && this.getFirstPortIn().links[0])
                {
                    CABLES.OpUnLinkTempReLinkP1 = this.getFirstPortIn().links[0].getOtherPort(this.getFirstPortIn());
                    CABLES.OpUnLinkTempReLinkP2 = this.getFirstPortOut().links[0].getOtherPort(this.getFirstPortOut());
                }
            }
        }

        if (temporary)
        {
            for (let ipi = 0; ipi < this.portsIn.length; ipi++)
            {
                for (let i = 0; i < this.portsIn[ipi].links.length; i++)
                {
                    this.oldLinks.push({
                        "in": this.portsIn[ipi].links[i].portIn,
                        "out": this.portsIn[ipi].links[i].portOut
                    });
                }
            }

            for (let ipo = 0; ipo < this.portsOut.length; ipo++)
                for (let i = 0; i < this.portsOut[ipo].links.length; i++)
                    this.oldLinks.push({
                        "in": this.portsOut[ipo].links[i].portIn,
                        "out": this.portsOut[ipo].links[i].portOut
                    });
        }

        this.unLink();

        if (CABLES.OpUnLinkTempReLinkP1 && CABLES.OpUnLinkTempReLinkP2)
            this.shakeLink = this.patch.link(
                CABLES.OpUnLinkTempReLinkP1.op,
                CABLES.OpUnLinkTempReLinkP1.getName(),
                CABLES.OpUnLinkTempReLinkP2.op,
                CABLES.OpUnLinkTempReLinkP2.getName()
            );
    }

    isLinked()
    {
        return this.isLinkedIn() || this.isLinkedOut();
    }

    /**
     * @returns {Boolean}
     */
    isLinkedIn()
    {
        for (let i = 0; i < this.portsIn.length; i++) if (this.portsIn[i] && this.portsIn[i].isLinked()) return true;
        return false;
    }

    /**
     * @returns {Boolean}
     */
    isLinkedOut()
    {
        for (let i = 0; i < this.portsOut.length; i++) if (this.portsOut[i] && this.portsOut[i].isLinked()) return true;
        return false;
    }

    /**
     * @param {number} type
     * @param {string} name
     * @param {number} [count]
     */
    hasParent(type, name, count)
    {
        if (this._ignoreParentChecks) return false;
        count = count || 1;
        count++;
        if (count >= 1000)
        {
            this.#log.log("hasparent loop....", name);
            this._ignoreParentChecks = true;
            return false;
        }
        for (let i = 0; i < this.portsIn.length; i++)
        {
            if (((type === undefined || type === null) || this.portsIn[i].type == type) && this.portsIn[i].isLinked())
            {
                const pi = this.portsIn[i];
                for (let li = 0; li < pi.links.length; li++)
                {
                    if (!pi.links[li]) continue;
                    if (pi.links[li].portOut.op.objName.indexOf(name) > -1) return true;
                    if (pi.links[li].portOut.op.hasParent(type, name, count)) return true;
                }
            }
        }
        return false;
    }

    /**
     * @param {UiOp | Op} op2
     */
    isConnectedTo(op2)
    {
        for (let i = 0; i < this.portsIn.length; i++)
            if (this.portsIn[i].isLinked())
                for (let j = 0; j < this.portsIn[i].links.length; j++)
                    if (this.portsIn[i].links[j].getOtherPort(this.portsIn[i]).op == op2) return this.portsIn[i].links[j];

        for (let i = 0; i < this.portsOut.length; i++)
            if (this.portsOut[i].isLinked())
                for (let j = 0; j < this.portsOut[i].links.length; j++)
                    if (this.portsOut[i].links[j].getOtherPort(this.portsOut[i]).op == op2) return this.portsOut[i].links[j];
    }

    isPatchOp()
    {
        return this.objName.indexOf("Ops.Patch") == 0;
    }

    isTeamOp()
    {
        return this.objName.indexOf("Ops.Team") == 0;
    }

    isUserOp()
    {
        return this.objName.indexOf("Ops.User") == 0;
    }

    isCoreOp()
    {
        return !this.isTeamOp() && !this.isPatchOp() && !this.isUserOp();
    }

    /**
     * @returns {boolean}
     */
    isCustomOp()
    {
        return this.isPatchOp() ||
            ["user", "patch"].includes(gui.opDocs.getOpDocByName(this.objName)?.opDir?.type);
    }

    /**
     * @param {string} id
     */
    getUiError(id)
    {
        return this.uiErrors[id];
    }

    /**
     * @param {string} id
     * @param {string} txt
     * @param {number} level
     * @param {any} options
     */
    setUiError(id, txt, level = 2, options = {})
    {
        if (!txt && !this.hasUiErrors) return;
        if (!txt && !this.uiErrors.hasOwnProperty(id)) return;
        if (this.uiErrors.hasOwnProperty(id) && this.uiErrors[id].txt == txt) return;

        if (id.indexOf(" ") > -1) this.#log.warn("setuierror id cant have spaces! ", id);
        id = id.replaceAll(" ", "_");

        if (!txt && this.uiErrors.hasOwnProperty(id)) delete this.uiErrors[id];
        else
        {
            if (txt && (!this.uiErrors.hasOwnProperty(id) || this.uiErrors[id].txt != txt))
            {
                if (level == undefined) level = 2;
                this.uiErrors[id] = { "txt": txt, "level": level, "id": id, "options": options };
            }
        }

        const errorArr = [];
        for (const i in this.uiErrors) errorArr.push(this.uiErrors[i]);

        this.setUiAttrib({ "uierrors": errorArr });
        this.hasUiErrors = Object.keys(this.uiErrors).length;

        this.emitEvent("uiErrorChange");
    }

    checkLinkTimeWarnings()
    {
        if (!gui.finishedLoading()) return;

        if (this.isInSubpatchop())
        {
            const outer = gui.patchView.getSubPatchOuterOp(this.uiAttribs.subPatch);
            if (outer)
            {
                let subPatchOpError = null;
                if (this.objName == outer.objName) subPatchOpError = "SubPatchOp Recursion error";
                if (this.isPatchOp() && outer.isTeamOp()) subPatchOpError = "SubPatchOp Error: Patch op can't be in team ops";
                if (this.isUserOp() && outer.isTeamOp()) subPatchOpError = "SubPatchOp Error: User op can't be in team ops";
                if (this.isPatchOp() && outer.isCoreOp()) subPatchOpError = "SubPatchOp Error: Patch op can't be in core ops or extensions";
                if (this.isUserOp() && outer.isCoreOp()) subPatchOpError = "SubPatchOp Error: User op can't be in core ops or extensions";

                this.setUiError("subPatchOpNoSaveError", subPatchOpError);
            }
        }

        /**
         * @param {Op} op
         */
        function hasTriggerInput(op)
        {
            if (op.portsIn.length > 0 && op.portsIn[0].type == Port.TYPE_TRIGGER) return true;
            return false;
        }

        let notWorkingMsg = null;
        let working = true;

        if (working && this.objName.indexOf("Ops.Gl.TextureEffects") == 0 && hasTriggerInput(this) && this.objName.indexOf("TextureEffects.ImageCompose") == -1)
        {
            working =
                this.hasParent(Port.TYPE_TRIGGER, "TextureEffects.ImageCompose") ||
                this.hasParent(Port.TYPE_TRIGGER, "TextureEffects.ImageCompose_v2");

            if (!working) notWorkingMsg = GuiText.working_connected_to + "ImageCompose";
        }

        if (this.linkTimeRules.forbiddenParent && working)
        {
            working = !this.hasParent(this.linkTimeRules.forbiddenParentType || null, this.linkTimeRules.forbiddenParent);
            if (!working) notWorkingMsg = GuiText.working_shouldNotBeChildOf + this.linkTimeRules.forbiddenParent + "";
        }

        if (this.linkTimeRules.needsParentOp && working)
        {
            working = this.hasParent(null, this.linkTimeRules.needsParentOp);
            if (!working) notWorkingMsg = GuiText.working_connected_to + this.linkTimeRules.needsParentOp + "";
        }

        if (this.linkTimeRules.needsStringToWork.length > 0)
        {
            for (let i = 0; i < this.linkTimeRules.needsStringToWork.length; i++)
            {
                const p = this.linkTimeRules.needsStringToWork[i];
                if (!p)
                {
                    this.#log.warn("[needsStringToWork] port not found");
                    continue;
                }
                if (p.tempData.linkTimeListener)p.tempData.linkTimeListener = p.off(p.tempData.linkTimeListener);
                if (!p.isLinked() && p.get() == "")
                {
                    working = false;

                    if (!notWorkingMsg) notWorkingMsg = GuiText.working_connected_needs_connections_or_string;
                    else notWorkingMsg += ", ";
                    notWorkingMsg += p.name.toUpperCase();

                    p.tempData.linkTimeListener = p.on("change", (_v, port) =>
                    {
                        if (port.op.checkLinkTimeWarnings)port.op.checkLinkTimeWarnings();
                    });

                    p.setUiAttribs({ "notWorking": true });
                }
                else p.setUiAttribs({ "notWorking": false });
            }
        }

        if (this.linkTimeRules.needsLinkedToWork.length > 0)
        {
            for (let i = 0; i < this.linkTimeRules.needsLinkedToWork.length; i++)
            {
                const p = this.linkTimeRules.needsLinkedToWork[i];
                if (!p)
                {
                    this.#log.warn("[needsLinkedToWork] port not found");
                    continue;
                }
                if (!p.isLinked())
                {
                    working = false;

                    if (!notWorkingMsg) notWorkingMsg = GuiText.working_connected_needs_connections_to;
                    else notWorkingMsg += ", ";
                    notWorkingMsg += p.name.toUpperCase();

                    p.setUiAttribs({ "notWorking": true });
                }
                else p.setUiAttribs({ "notWorking": false });
            }
        }

        let isWebGpu = this.objName.indexOf(defaultOps.prefixes.webgpu) == 0;

        this.setUiError("wrongstride", null);
        this.setUiError("webglgpu", null);
        for (let i = 0; i < this.portsIn.length; i++)
        {
            const port = this.portsIn[i];

            // int inputs
            if (port.uiAttribs.increment == "integer")
            {
                this.setUiError("intfloat", null);
                if (port.get() - Math.floor(port.get()) != 0)
                    this.setUiError("intfloat", "Input is a floating point number, it should be a integer number,use floor,ceil or round op ", 1);
            }

            if (port.uiAttribs.display == "file")
            {
                const uri = String(port.get() || "");
                if (uri != "" &&
                    !uri.startsWith("http://") &&
                    !uri.startsWith("https://") &&
                    !uri.startsWith("file:/") &&
                    !uri.startsWith("/") &&
                    !uri.startsWith("./") && // needed for local files in standalone that are relative to the projectfolder, file-urls can't contain relative paths
                    !uri.startsWith("data:") &&
                    !uri.startsWith("blob:")
                )
                    this.setUiError("protocol", "Invalid URL, should start with https:// or file:/ or a slash, etc.", 1);
                else
                    this.setUiError("protocol", null);
            }

            if (port.links.length && port.links[0])
            {
                const otherPort = port.links[0].getOtherPort(port);

                if (isWebGpu && otherPort.op.objName.indexOf(defaultOps.prefixes.webgl) == 0)
                {
                    this.setUiError("webglgpu", "Mixing webgl/webgpu ops: " + otherPort.op.objName, 1);
                }

                if (port.type == Port.TYPE_ARRAY)
                {

                    if (
                        otherPort.uiAttribs.stride != undefined &&
                        port.uiAttribs.stride != undefined &&
                        otherPort.uiAttribs.stride != port.uiAttribs.stride)
                    {
                        this.setUiError("wrongstride", "Port \"" + port.name + "\" : Incompatible Array" + otherPort.uiAttribs.stride + " to Array" + port.uiAttribs.stride, 1);
                    }
                }
            }
        }

        const hadError = this.hasUiError("notworking");

        if (!working)
        {
            notWorkingMsg = "<span style=\"background-color:black;\" class=\"icon icon-x\"></span>&nbsp;" + notWorkingMsg;
            this.setUiError("notworking", notWorkingMsg, Op.UI_ERRORLEVEL_NOTWORKING);
        }
        else if (hadError)
        {
            this.setUiError("notworking", null);
        }

        if (!hadError && !working)
        {

        }

        const broke = (!hadError && !working);
        if ((hadError && working) || broke)
        {
            clearTimeout(CABLES.timeoutCheckLinkTimeWarning);
            CABLES.timeoutCheckLinkTimeWarning = setTimeout(() =>
            {
                // check all ops for other follow up warnings to be resolved (possible optimization: check only ops under this one...)
                const perf = gui.uiProfiler.start("[coreOpExt] checkLinkTimeWarnings");
                const ops = gui.corePatch().ops;

                for (let i = 0; i < ops.length; i++)
                    if (broke || (ops[i].id != this.id && ops[i].hasUiError("notworking")))
                        ops[i].checkLinkTimeWarnings();

                perf.finish();
            }, 33);
        }
    }

    hasLinks()
    {
        for (let i = 0; i < this.portsIn.length; i++) if (this.portsIn[i].isLinked()) return true;
        for (let i = 0; i < this.portsOut.length; i++) if (this.portsOut[i].isLinked()) return true;
        return false;
    }

    hasFirstInAndOutPortLinked()
    {
        return (this.portsIn.length > 0 && this.getFirstPortIn().isLinked() && this.portsOut.length > 0 && this.getFirstPortOut().isLinked());
    }

    hasFirstInLinked()
    {
        return (this.portsIn.length > 0 && this.getFirstPortIn().isLinked());
    }

    hasFirstOutLinked()
    {
        return (this.portsOut.length > 0 && this.getFirstPortOut().isLinked());
    }

    hasAnyOutLinked()
    {
        for (let i = 0; i < this.portsOut.length; i++) if (this.portsOut[i].isLinked()) return true;
    }

    hasMultipleOutLinked()
    {
        let count = 0;
        for (let i = 0; i < this.portsOut.length; i++)
        {
            if (this.portsOut[i].links.length > 1) return true;
            if (this.portsOut[i].isLinked()) { count++; if (count > 2) return true; }
        }
    }

    hasAnyInLinked()
    {
        for (let i = 0; i < this.portsIn.length; i++) if (this.portsIn[i].isLinked()) return true;
    }

    getFirstLinkedInPort()
    {
        for (let i = 0; i < this.portsIn.length; i++) if (this.portsIn[i].isLinked()) return this.portsIn[i];
    }

    getFirstLinkedInOp()
    {
        for (let i = 0; i < this.portsIn.length; i++) if (this.portsIn[i].isLinked())
        {
            const otherport = this.portsIn[i].links[0].getOtherPort(this.portsIn[i]);
            return otherport.op;
        }
    }

    getLowestLinkedInOp()
    {
        let maxY = -999999;
        let lowestOp = null;
        for (let i = 0; i < this.portsIn.length; i++) if (this.portsIn[i].isLinked())
        {
            if (this.portsIn[i].links[0])
            {
                const otherport = this.portsIn[i].links[0].getOtherPort(this.portsIn[i]);
                const op = /** @type {UiOp} */(otherport.op);

                if (op.getTempPosY() > maxY)
                {
                    maxY = op.getTempPosY();
                    lowestOp = op;
                }
            }
        }

        return lowestOp;
    }

    /**
     * deprecated, kept for compatibility reasons...
     * @deprecated
     */
    isBlueprint2()
    {
        return this.isSubPatch();
    }

    /**
     * @returns {string|undefined} patchId of the subpatch this op contains, if it is a subpatch op
     */
    isSubPatch()
    {
        if (this.storage.blueprintVer === 2) return this.patchId.get();
    }

    /**
     * @returns {string|false} patchId of the nearest subpatch op this op is inside, also through normal subpatches
     */
    isInSubpatchop()
    {
        if (!this.uiAttribs.subPatch || this.uiAttribs.subPatch == Patch.DEFAULT_SUBPATCHID) return false;

        const sop = gui.patchView.getSubPatchOuterOp(this.uiAttribs.subPatch);
        if (sop)
        {
            if (sop.isSubPatch()) return sop.isSubPatch();

            const bp2 = sop.isInSubpatchop();
            if (bp2) return bp2;
        }

        return false;
    }

    /**
     * @param {Op<any>[]} ops
     */
    isInLinkedToOpOutside(ops)
    {
        for (let i = 0; i < this.portsIn.length; i++)
            if (this.portsIn[i].isLinked())
            {
                for (let j = 0; j < this.portsIn[i].links.length; j++)
                {
                    if (ops.indexOf(this.portsIn[i].links[j].getOtherPort(this.portsIn[i]).op) == -1) return true;
                }
            }
    }

    getTempPosX()
    {
        if (this.uiAttribs.translateTemp) return this.uiAttribs.translateTemp.x;
        if (this.uiAttribs.translate) return this.uiAttribs.translate.x;
    }

    getTempPosY()
    {
        if (this.uiAttribs.translateTemp) return this.uiAttribs.translateTemp.y;
        if (this.uiAttribs.translate) return this.uiAttribs.translate.y;
    }

    /**
     * @param {number} x
     * @param {number} y
     */
    setPos(x, y)
    {
        this.setUiAttribs({ "translate": { "x": x, "y": y } });
    }

    /**
     * @param {number} x
     * @param {number} y
     * @param {number} [w]
     * @param {number} [h]
     */
    setTempOpPos(x, y, w, h)
    {
        const pos = {
            "x": x,
            "y": y
        };
        if (w !== undefined && h != undefined)
        {
            pos.w = w;
            pos.h = h;
        }
        else
        {
            pos.w = this.uiAttribs.translateTemp.w;
            pos.h = this.uiAttribs.translateTemp.h;
        }

        this.setUiAttribs({ "translateTemp": pos });
    }

    /**
     * @param {number} y
     */
    setTempOpPosY(y)
    {
        this.setTempOpPos(this.getTempPosX(), y);
    }

    /**
     * @param {number} x
     */
    setTempOpPosX(x)
    {
        this.setTempOpPos(x, this.getTempPosY());
    }

    /**
     * @param {UiOp[]} ops
     * @param {GlPatch} glpatch
     */
    testTempCollision(ops, glpatch)
    {
        for (let j = 0; j < ops.length; j++)
        {
            const b = ops[j];
            if (b.deleted || b == this) continue;

            // this._log.log(b.uiAttribs.translateTemp);

            if (
                (
                    this.getTempPosX() >= b.getTempPosX() &&
                    this.getTempPosX() <= b.getTempPosX() + b.getWidth(glpatch)
                ) &&
                (
                    this.getTempPosY() >= b.getTempPosY() &&
                    this.getTempPosY() <= b.getTempPosY() + b.getHeight(glpatch)
                ))
            {
                // this._log.log("colliding!");
                return b;
            }
        }
    }

    getWidth(glpatch)
    {
        return glpatch.getGlOp(this).w;
    }

    getHeight(glpatch)
    {
        return glpatch.getGlOp(this).h;
    }

    selectChilds(options)
    {
        options = options || {};
        if (!options.oplist)options.oplist = [];

        if (options.oplist.indexOf(this.id) > -1) return;

        options.oplist.push(this.id);

        this.setUiAttrib({ "selected": true });
        for (const ipo in this.portsOut)
        {
            for (const l in this.portsOut[ipo].links)
            {
                this.portsOut[ipo].op.setUiAttrib({ "selected": true });
                if (this.portsOut[ipo].links[l].portIn.op != this)
                    this.portsOut[ipo].links[l].portIn.op.selectChilds(options);
            }
        }
    }

    getUiAttribs()
    {
        return this.uiAttribs || {};
    }

    getSubPatch()
    {
        return this.uiAttribs.subPatch || Patch.DEFAULT_SUBPATCHID;
    }

    getParentSubPatch()
    {
        if (this.uiAttribs.subPatch === Patch.DEFAULT_SUBPATCHID) return Patch.DEFAULT_SUBPATCHID;
        const sop = gui.patchView.getSubPatchOuterOp(this.uiAttribs.subPatch);
        if (sop) return sop.uiAttribs.subPatch;

        return 0;
    }

    /**
     * @param {Port[]} ports
     */
    countVisiblePorts(ports)
    {
        let index = 0;
        for (let i = 0; i < ports.length; i++)
        {
            if (ports[i].uiAttribs.hidePort) continue;
            index++;
        }
        return index;
    }

    getNumVisiblePortsOut()
    {
        return this.countVisiblePorts(this.portsOut);
    }

    getNumVisiblePortsIn()
    {
        return this.countVisiblePorts(this.portsIn);
    }

    /**
     * @param {number} portIndex
     * @param {number} numports
     * @param {boolean} center
     */
    posByIndex(portIndex, numports, center = false)
    {
        if (portIndex == 0)
        {
            if (center) return gluiconfig.portWidth / 2;
            else return 0;
        }

        if (numports === undefined) this.#log.log("posbyindex needs numports param");
        let offCenter = gluiconfig.portWidth * 0.5;
        if (!center)offCenter = 0;

        let p = 0;

        const onePort = (gluiconfig.portWidth + gluiconfig.portPadding);

        if (this.uiAttribs.stretchPorts && this.uiAttribs.resizable)
            p = portIndex * (((this.uiAttribs.width || ((numports - 1) * onePort + gluiconfig.rectResizeSize)) - gluiconfig.rectResizeSize) / (numports - 1));
        else
            p = portIndex * onePort;

        p += (offCenter || 0);
        return p;
    }

    /**
     * @param {string} name
     * @param {OpInstanceId} _opid
     * @param {boolean} [center]
     */
    getPortPosX(name, _opid, center)
    {
        let index = 0;

        if (this.isSubPatchOp() == 2 && this.patchId)
        {
            const portsIn = gui.patchView.getSubPatchExposedPorts(this.patchId.get(), Port.DIR_IN);

            index = 0;
            for (let i = 0; i < portsIn.length; i++)
            {
                if (portsIn[i].uiAttribs.hidePort) continue;
                if (portsIn[i].name == name)
                    return this.posByIndex(index, this.countVisiblePorts(portsIn), center);// * (gluiconfig.portWidth + gluiconfig.portPadding) + offCenter;
                index++;
            }

            const portsOut = gui.patchView.getSubPatchExposedPorts(this.patchId.get(), Port.DIR_OUT);
            index = 0;

            for (let i = 0; i < portsOut.length; i++)
            {
                if (portsOut[i].uiAttribs.hidePort) continue;
                if (portsOut[i].name == name)
                    return this.posByIndex(index, this.countVisiblePorts(portsOut), center);// * (gluiconfig.portWidth + gluiconfig.portPadding) + offCenter;
                index++;
            }
        }

        index = 0;
        for (let i = 0; i < this.portsIn.length; i++)
        {
            if (this.portsIn[i].uiAttribs.hidePort) continue;

            if (this.portsIn[i].name == name) return this.posByIndex(index, this.getNumVisiblePortsIn(), center);

            index++;
        }

        index = 0;
        for (let i = 0; i < this.portsOut.length; i++)
        {
            if (this.portsOut[i].uiAttribs.hidePort) continue;

            if (this.portsOut[i].name == name)
                return this.posByIndex(index, this.getNumVisiblePortsOut(), center);// * (gluiconfig.portWidth + gluiconfig.portPadding) + offCenter;

            index++;
        }

        // this._log.log("could not find port posx ", name, this.getTitle(), opid);

        return 2;
    }

    getFirstPortIn()
    {
        if (this.portsIn.length == 0) return null;
        let portIn = this.portsIn[0];
        if (portIn.ports && portIn.ports.length > 0) portIn = portIn.ports[0];

        return portIn;
    }

    getFirstPortOut()
    {
        if (this.portsOut.length == 0) return null;
        let portOut = this.portsOut[0];
        if (portOut.ports && portOut.ports.length > 0) portOut = portOut.ports[0];

        return portOut;
    }

    startStepDebug()
    {

        for (let ipi = 0; ipi < this.portsIn.length; ipi++)
        {
            const p = /** @type {UiPort} */ (this.portsIn[ipi]);
            p._oldTriggered = p._onTriggered;
            p._onTriggered = p._onStepDebugTriggered;

            p._oldTrigger = p.trigger;
            p.trigger = p._onStepDebugTrigger;

            p._oldSet = p.set;
            p.set = p._onStepDebugSet;
        }

        for (let ipi = 0; ipi < this.portsOut.length; ipi++)
        {
            const p = /** @type {UiPort} */ (this.portsOut[ipi]);
            p._oldTriggered = p._onTriggered;
            p._onTriggered = p._onStepDebugTriggered;

            p._oldTrigger = p.trigger;
            p.trigger = p._onStepDebugTrigger;

            p._oldSet = p.set;
            p.set = p._onStepDebugSet;
        }
    }

    stopStepDebug()
    {

        for (let ipi = 0; ipi < this.portsIn.length; ipi++)
        {
            const p = /** @type {UiPort} */ (this.portsIn[ipi]);
            p._onTriggered = p._oldTriggered;
            p.trigger = p._oldTrigger;
            p.set = p._oldSet;
        }

        for (let ipi = 0; ipi < this.portsOut.length; ipi++)
        {
            const p = /** @type {UiPort} */ (this.portsOut[ipi]);
            p._onTriggered = p._onStepDebugTriggered;
            p.trigger = p._oldTrigger;
            p.set = p._oldSet;
        }
    }

    startProfile()
    {
        for (let ipi = 0; ipi < this.portsIn.length; ipi++)
        {
            const p = /** @type {UiPort} */ (this.portsIn[ipi]);
            if (!p._onTriggeredProfiling) continue;
            p._onTriggered = p._onTriggeredProfiling;
            p.set = p._onSetProfiling;
        }
    }
}

export { UiOp };
