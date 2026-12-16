import { Patch, Port, utils } from "cables";
import { CablesConstants } from "cables-shared-client";
import { gui } from "../../gui.js";
import namespace from "../../namespaceutils.js";
import opNames from "../../opnameutils.js";
import { platform } from "../../platform.js";
import { GuiText } from "../../text.js";
import { handleBarPrecompiled } from "../../utils/handlebars.js";
import { UserSettings, userSettings } from "../usersettings.js";

class PortHtmlGenerator
{
    constructor(panelId)
    {
        this._panelId = panelId;
        this._templateHead = handleBarPrecompiled("params_op_head");
        this._templatePortGeneral = handleBarPrecompiled("params_port_general");
        this._templatePortGeneralEnd = handleBarPrecompiled("params_port_general_end");
        this._templatePortInput = handleBarPrecompiled("params_port_input");
        this._templatePortOutput = handleBarPrecompiled("params_port_output");
        this._templatePortsHead = handleBarPrecompiled("params_ports_head");
    }

    getHtmlOpHeader(op)
    {
        let isBookmarked = false;
        let oldversion = false;
        let newestVersion = false;
        let hasExample = false;
        let doc = null;

        if (op) isBookmarked = gui.bookmarks.hasBookmarkWithId(op.id);

        const canEditOp = gui.serverOps.canEditOp(gui.user, op.objName);
        if (namespace.isDeprecatedOp(op.objName))
        {
            op.isDeprecated = true;
            const notDeprecatedName = op.objName.replace("Deprecated.", "");
            const alt = Patch.getOpClass(notDeprecatedName);
            if (alt) op.isDeprecatedAlternative = notDeprecatedName;
        }
        if (namespace.isDevOp(op.objName)) op.isExperimental = true;

        if (gui.opDocs)
        {
            op.summary = gui.opDocs.getSummary(op.objName);
            doc = gui.opDocs.getOpDocByName(op.objName);
        }

        if (doc)
        {
            hasExample = doc.hasExample;
            if (doc.oldVersion) oldversion = doc.oldVersion;
            newestVersion = doc.newestVersion;
        }

        // subpatch ops and their inner input/output ops link to managing the subpatch op's ports
        let managePortsOpId = null;
        let portsOp = op;
        if (op.innerInput || op.innerOutput) portsOp = gui.patchView.getSubPatchOuterOp(op.uiAttribs.subPatch);
        if (portsOp && portsOp.storage && portsOp.storage.blueprintVer === 2) managePortsOpId = portsOp.opId;

        let opChanged = false;
        if (gui.serverOps.opIdsChangedOnServer[op.opId])
            opChanged = true;

        // check the op code, because many ops do not call setTransform while overlays are hidden
        const transformCall = String(Patch.getOpClass(op.objName)).match(/gui\.setTransform\((?:[^;]*"icon": "([\w-]+)")?/);

        const o = {
            "op": op,
            "panelid": this._panelId,
            "frontendOptions": platform.frontendOptions,
            "isBookmarked": isBookmarked,
            "colorClass": opNames.getNamespaceClassName(op.objName),
            "texts": GuiText,
            "user": gui.user,
            "optitle": op.isCustomOp() ? "{" + op.getTitle() + "}" : op.getTitle(),
            "canEditOp": canEditOp,
            "opChanged": opChanged,
            "oldVersion": oldversion,
            "minified": userSettings.get(UserSettings.PREF_MINIFIED_OP_HEAD),
            "newestVersion": newestVersion,
            "cablesUrl": platform.getCablesUrl(),
            "hasExample": hasExample,
            "managePortsOpId": managePortsOpId,
            "canStack": gui.patchView.canStackOp(op),
            "isStacked": op.isStacked,
            "numStackCopies": op.getNumStacks(),
            "transformIcon": transformCall && (transformCall[1] || "gizmo"),
            "overlaysShown": gui.shouldDrawOverlay
        };

        o.cablesDocsUrl = platform.getCablesDocsUrl();

        return this._templateHead(o, { "allowProtoPropertiesByDefault": true, "allowProtoMethodsByDefault": true });
    }

    /**
     * @param {string} dir
     * @param {string} title
     */
    getHtmlHeaderPorts(dir, title)
    {
        return this._templatePortsHead({
            "dirStr": dir,
            "title": title,
            "texts": GuiText,
        }, { "allowProtoPropertiesByDefault": true, "allowProtoMethodsByDefault": true });
    }

    /**
     * @param {Array<Port>} ports
     * @returns {string}
     */
    getHtmlInputPorts(ports)
    {
        let html = "";
        let lastGroup = null;

        for (let i = 0; i < ports.length; i++)
        {
            const opGroup = ports[i].uiAttribs.group;
            let startGroup = null;
            let groupSpacer = false;
            const portGroupNames = [];

            if (!ports[i].uiAttribs.hideParam)
            {
                if (lastGroup != opGroup && !opGroup) groupSpacer = true;

                if (lastGroup != opGroup)
                {
                    groupSpacer = true;
                    lastGroup = opGroup;
                    startGroup = lastGroup;
                    for (let j = 0; j < ports.length; j++)
                    {
                        if (ports[j].uiAttribs.group == startGroup)
                        {
                            portGroupNames.push(ports[j].name);
                        }
                    }
                }
            }

            ports[i].tempData.watchId = "in_" + i;

            const tmplData = {
                "port": ports[i],
                "panelid": this._panelId,
                "startGroup": startGroup,
                "groupSpacer": groupSpacer,
                "portGroupNames": portGroupNames,
                "dirStr": "in",
                "cablesUrl": platform.getCablesUrl(),
                "openLocalFiles": platform.frontendOptions.openLocalFiles,
                "portnum": i,
                "isInput": true,
                "op": ports[i].op,
                "texts": GuiText
            };

            if (ports[i].uiAttribs.useVariable)
                tmplData.vars = ports[i].op.patch.getVars(ports[i].type);

            if (ports[i].uiAttribs.display === "file")
            {
                const url = String(ports[i].value || "");
                const patchAsset = url.startsWith("/assets/" + gui.project()._id);
                let fileType = "";
                if (patchAsset)
                {
                    const fileName = utils.filename(url);
                    const suffix = "." + fileName.split(".").pop();
                    for (let key in CablesConstants.FILETYPES)
                    {
                        const typeSuffixes = CablesConstants.FILETYPES[key];
                        if (typeSuffixes.includes(suffix))
                        {
                            fileType = key;
                            break;
                        }
                    }
                    const editableFiles = CablesConstants.EDITABLE_FILETYPES || [];
                    tmplData.fileEditable = !platform.isElectron() && editableFiles.includes(fileType);
                    tmplData.fileType = fileType;
                    tmplData.fileName = fileName;
                }
            }

            html += this._templatePortGeneral(tmplData, { "allowProtoPropertiesByDefault": true, "allowProtoMethodsByDefault": true });
            html += this._templatePortInput(tmplData, { "allowProtoPropertiesByDefault": true, "allowProtoMethodsByDefault": true });
            html += this._templatePortGeneralEnd(tmplData, { "allowProtoPropertiesByDefault": true, "allowProtoMethodsByDefault": true });
        }
        return html;
    }

    /**
     * @param {Array<Port>} ports
     * @returns {string}
     */
    getHtmlOutputPorts(ports)
    {
        let lastGroup = null;
        let html = "";
        for (const i in ports)
        {
            if (
                ports[i].getType() == Port.TYPE_NUMBER ||
                ports[i].getType() == Port.TYPE_ARRAY ||
                ports[i].getType() == Port.TYPE_STRING ||
                ports[i].getType() == Port.TYPE_OBJECT) ports[i].tempData.watchId = "out_" + i;

            let startGroup = null;
            let groupSpacer = false;

            const portGroupNames = [];

            const opGroup = ports[i].uiAttribs.group;

            if (lastGroup != opGroup && !opGroup) groupSpacer = true;
            if (lastGroup != opGroup)
            {
                groupSpacer = true;
                lastGroup = opGroup;
                startGroup = lastGroup;

                for (let j = 0; j < ports.length; j++)
                {
                    if (ports[j].uiAttribs.group == startGroup)
                        portGroupNames.push(ports[j].name);
                }
            }

            const tmplData = {
                "port": ports[i],
                "dirStr": "out",
                "panelid": this._panelId,
                "groupSpacer": groupSpacer,
                "startGroup": startGroup,
                "portGroupNames": portGroupNames,
                "portnum": i,
                "isInput": false,
                "op": ports[i].op
            };
            html += this._templatePortGeneral(tmplData, { "allowProtoPropertiesByDefault": true, "allowProtoMethodsByDefault": true });
            html += this._templatePortOutput(tmplData, { "allowProtoPropertiesByDefault": true, "allowProtoMethodsByDefault": true });
            html += this._templatePortGeneralEnd(tmplData, { "allowProtoPropertiesByDefault": true, "allowProtoMethodsByDefault": true });
        }

        return html;
    }
}

export { PortHtmlGenerator };
