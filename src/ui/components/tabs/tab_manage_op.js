import { Logger, ele, TalkerAPI } from "cables-shared-client";
import { Port, utils } from "cables";
import { EventListener } from "cables-shared-client/src/eventlistener.js";
import Sortable from "sortablejs";
import TabOpVersionDiff from "./tab_opversiondiff.js";
import { CmdOps } from "../../commands/cmd_op.js";
import { CmdPatch } from "../../commands/cmd_patch.js";
import { editorSession } from "../../elements/tabpanel/editor_session.js";
import Tab from "../../elements/tabpanel/tab.js";
import { getHandleBarHtml } from "../../utils/handlebars.js";
import { hideToolTip, showToolTip } from "../../elements/tooltips.js";
import subPatchOpUtil from "../../subpatchop_util.js";
import Gui, { gui } from "../../gui.js";
import { platform } from "../../platform.js";
import { contextMenu } from "../../elements/contextmenu.js";
import namespace from "../../namespaceutils.js";
import ModalOpDependencies from "../../dialogs/modalopdependencies.js";
import ModalOpAttachments from "../../dialogs/modalopattachments.js";
import ModalOpCredits from "../../dialogs/modalopcredits.js";
import ModalError from "../../dialogs/modalerror.js";
import ModalDialog from "../../dialogs/modaldialog.js";
import { ModalOpMove } from "../../dialogs/modalopmove.js";

/**
 * tab panel for managing ops: attachments,libs etc.
 */
export default class TabManageOp
{
    static TABSESSION_NAME = "manageOp";

    #log = new Logger("TabManageOp");
    #initialized = false;

    /** @type {EventListener[]} */
    #refreshListener = [];

    /** @type {EventListener[]} */
    #refreshCoreListener = [];
    #currentName;
    #currentId;
    #id = utils.shortId();
    #opId = null;

    /** @type {Tab} */
    #tab;

    /** @type {number} */
    #timeout;

    /** @type {import("cables-shared-client").OpDoc} */
    #opDoc;

    /**
     * @param {import("../../elements/tabpanel/tabpanel.js").default} tabs
     * @param {String} opId
     * @param {import("cables-shared-client").OpDoc} [opDoc]
     */
    constructor(tabs, opId, opDoc = null)
    {
        if (!opId)
        {
            editorSession.remove(TabManageOp.TABSESSION_NAME, opId);
            return;
        }

        this.#opDoc = gui.opDocs.getOpDocById(opId) || opDoc;
        if (!this.#opDoc && opId.startsWith("Ops."))
        {
            this.#log.warn("manage op paramerter should not be objname, but id", opId);
            this.#opDoc = gui.opDocs.getOpDocByName(opId);
            if (opDoc) opId = opDoc.id;
            else return;
        }

        this.#opId = opId;

        let opObjName = "";
        if (this.#opDoc) opObjName = this.#opDoc.name;

        this.#currentName = opObjName;
        this.#currentId = opId;

        this.#tab = new Tab(opObjName, {
            "icon": "op",
            "infotext": "tab_code",
            "padding": true,
            "tabPanel": tabs,
            "singleton": true
        });
        tabs.addTab(this.#tab, true);
        this.show();

        this.#tab.on("close", () =>
        {
            editorSession.remove(TabManageOp.TABSESSION_NAME, this.#currentId);

            for (let i in this.#refreshListener)
                gui.off(this.#refreshListener[i]);

            for (let i in this.#refreshCoreListener)
                gui.corePatch().off(this.#refreshCoreListener[i]);

        });

        gui.maintabPanel.show(true);

        this.#refreshListener.push(
            gui.on(Gui.EVENT_REFRESH_MANAGE_OP, (name) =>
            {
                if (name === undefined || this.#currentName == name) this.show();
            }));

        this.#refreshCoreListener.push(
            gui.corePatch().on("opReloaded", (name) =>
            {
                if (name === undefined || this.#currentName == name) this.show();
            }));

    }

    init()
    {
        if (this.#initialized) return;
        this._initialized = true;
    }

    /**
    *
    * @param {Array<Object>} items items with .readableType and .readable
    * @param {Array<string>} order - order of readableTypes, matched with startsWith
    * @returns {Array<Object>}
    */
    sortFilesByReadableType(items, order = [])
    {
        const normalizedOrder = order.map((o) => { return o.toLowerCase(); });

        function getRank(readableType)
        {
            const type = readableType.toLowerCase();
            let bestIndex = -1;
            let bestLength = -1;
            normalizedOrder.forEach((prefix, i) =>
            {
                if (type.startsWith(prefix) && prefix.length > bestLength)
                {
                    bestIndex = i;
                    bestLength = prefix.length;
                }
            });
            return bestIndex === -1 ? Infinity : bestIndex;
        }

        return [...items].sort((a, b) =>
        {
            const aRank = getRank(a.readableType || "");
            const bRank = getRank(b.readableType || "");

            if (aRank !== bRank) return aRank - bRank;

            if (aRank === Infinity)
            {
                const typeCompare = a.readableType.localeCompare(b.readableType);
                if (typeCompare !== 0) return typeCompare;
            }

            return a.readable.localeCompare(b.readable);
        });
    }

    show()
    {
        editorSession.remove(TabManageOp.TABSESSION_NAME, this.#currentId);
        editorSession.rememberOpenEditor(TabManageOp.TABSESSION_NAME, this.#currentId, {
            "opname": this.#currentName,
            "opid": this.#currentId
        }, true);

        this.#id = utils.shortId();
        // on a refresh keep the old content until the new one is ready, a spinner in between flickers
        if (!this.#tab.contentEle.querySelector(".tabManageOp")) this.#tab.html("<div class=\"loading\" style=\"width:40px;height:40px;\"></div>");
        const opDoc = gui.opDocs.getOpDocById(this.#currentId) || this.#opDoc;

        if (!opDoc)
        {
            this.#tab.html("unknown op/no opdoc...<br/>this may be related to patch access restrictions<br/>please try in original patch");
            this.#tab.remove();
            return;
        }

        // timeout needed to not have multiple requests and refreshes when saving i.e. subpatchops
        clearTimeout(this.#timeout);
        this.#timeout = setTimeout(() =>
        {
            platform.talkerAPI.send(TalkerAPI.CMD_GET_OP_INFO, { "opName": opDoc.id }, (error, res) =>
            {
                if (error) this.#log.warn("error api?", error);

                const perf = gui.uiProfiler.start("showOpCodeMetaPanel");
                let changelog = [];
                const opName = this.#currentName;
                let summary = "";
                let portJson = null;
                let credits = opDoc.credits;

                if (res.changelog && res.changelog.length > 0) changelog = res.changelog;
                if (res.credits && res.credits.length > 0) credits = res.credits;

                let opFiles = [];

                this.canEditOp = gui.serverOps.canEditOp(gui.user, opName);

                if (res.attachmentFiles)
                {
                    for (let i = 0; i < res.attachmentFiles.length; i++)
                    {
                        const filename = res.attachmentFiles[i];
                        let displayInfo = TabManageOp.getAttachmentDisplayInfo(filename);
                        opFiles.push({
                            "src": filename,
                            "type": "attachment",
                            "readable": displayInfo.readableFilename,
                            "readableType": displayInfo.readableType,
                            "editable": true,
                            "removable": this.canEditOp,
                            "depType": "attachment",
                            "fileType": displayInfo.fileType
                        });

                        if (filename === "att_ports.json")
                        {
                            const ops = gui.corePatch().getOpsByObjName(opName);

                            if (ops && ops.length > 0)
                            {
                                try
                                {
                                    portJson = JSON.parse(ops[0].attachments.ports_json);
                                }
                                catch (e)
                                {
                                    this.#log.error(e);
                                }
                            }
                        }
                    }
                }

                gui.serverOps.getCoreLibs(opName).forEach((coreLib) =>
                {
                    opFiles.push({
                        "src": coreLib.name,
                        "type": "corelib",
                        "readable": coreLib.name,
                        "readableType": "Dependency: Corelib",
                        "editable": false,
                        "removable": this.canEditOp,
                        "depType": "corelib",
                        "fileType": "js"
                    });
                });

                gui.serverOps.getOpLibs(opName).forEach((lib) =>
                {
                    opFiles.push({
                        "src": lib.name,
                        "type": "lib",
                        "readable": lib.name,
                        "readableType": "Dependency: Old Library",
                        "editable": false,
                        "removable": this.canEditOp,
                        "depType": "lib",
                        "fileType": "js"
                    });
                });

                if (opDoc.dependencies)
                {
                    opDoc.dependencies.forEach((dep) =>
                    {
                        dep.readable = dep.src;
                        if (dep.readable && dep.readable.startsWith("./")) dep.readable = dep.readable.replace("./", "");

                        let readable = dep.readable;
                        let readableType = "Dependency: Common JS";
                        if (dep.type === "module") readableType = "Dependency: Module exported as: " + dep.export;
                        if (dep.type === "npm") readableType = "Dependency: NPM";

                        if (dep.type === "op")
                        {
                            readable = dep.opName;
                            readableType = "Op";
                            if (dep.oldVersion) readableType += " (newer version available!)";
                        }
                        const external = dep.src.startsWith("http");
                        opFiles.push({
                            "src": dep.src,
                            "type": "dependency",
                            "readable": readable,
                            "readableType": readableType,
                            "editable": dep.type !== "op" && !external,
                            "external": external,
                            "depType": dep.type,
                            "depOp": dep.opName,
                            "fileType": "js"
                        });
                    });
                }

                const order = [
                    "Op",
                    "Include",
                    "Shader",
                    "Vertex",
                    "Fragment",
                    "Stylesheet",
                    "Static",
                    "Dependency: Corelib",
                    "Dependency: Library",
                    "Dependency: Module",
                    "Dependency: Common"
                ];
                opFiles = this.sortFilesByReadableType(opFiles, order);

                summary = gui.opDocs.getSummary(opName) || "No Summary";
                const portGroups = [];
                if (portJson && portJson.ports)
                {
                    portJson.ports = subPatchOpUtil.sortPortsJsonPorts(portJson.ports);

                    const inputs = [];
                    for (const p of portJson.ports)
                    {
                        if (p.dir != 0) continue;

                        let displayValue = p.value;
                        if (typeof p.value == "number") displayValue = String(Math.round(p.value * 1000) / 1000);

                        inputs.push({ ...p, "displayValue": displayValue });
                    }

                    const outputs = portJson.ports.filter((p) => { return p.dir != 0; });
                    if (inputs.length) portGroups.push({ "title": "Inputs", "ports": inputs });
                    if (outputs.length) portGroups.push({ "title": "Outputs", "ports": outputs });
                }

                this.canDeleteOp = this.canEditOp;// && namespace.isPatchOp(opName);
                if (platform.frontendOptions.opDeleteInEditor) this.canDeleteOp = this.canEditOp;

                const html = getHandleBarHtml("tab_manage_op", {
                    "cablesUrl": platform.getCablesUrl(),
                    "layoutUrl": platform.getCablesUrl() + "/api/op/layout/" + opName + ".svg",
                    "url": platform.getCablesDocsUrl(),
                    "opLayoutSvg": gui.opDocs.getLayoutSvg(opName),
                    "opid": opDoc.id,
                    "opname": opDoc.name,
                    "changelog": changelog,
                    "credits": credits,
                    "opDoc": opDoc,
                    "opFiles": opFiles,
                    "viewId": this.#id,
                    "subPatchSaved": gui.savedState.isSavedSubOp(opName),
                    "portJson": portJson,
                    "portGroups": portGroups,
                    "summary": summary,
                    "canEditOp": this.canEditOp,
                    "canDeleteOp": this.canDeleteOp,
                    "readOnly": !this.canEditOp,
                    "user": gui.user,
                    "warns": res.warns,
                    "visibilityString": res.visibilityString,
                    "hasDependencies": (opDoc.coreLibs && opDoc.coreLibs.length) || (opDoc.libs && opDoc.libs.length) || (opDoc.dependencies && opDoc.dependencies.length)
                });

                const oldScroll = this.#tab.contentEle.querySelector(".tabContentScrollContainer");
                const scrollTop = oldScroll ? oldScroll.scrollTop : 0;
                this.#tab.html(html);
                const newScroll = this.#tab.contentEle.querySelector(".tabContentScrollContainer");
                if (newScroll) newScroll.scrollTop = scrollTop;

                ele.clickables(this.#tab.contentEle, ".opthreedot", (e, dataset) =>
                {
                    const contextItems = [];

                    let opDoc = gui.opDocs.getOpDocById(this.#opId) || this.#opDoc;

                    if (platform.isElectron() && opDoc && opDoc.opDir)
                    {
                        contextItems.push({
                            "title": "Open folder",
                            // "iconClass": "icon icon-folder",
                            "func": () =>
                            {
                                window.CABLES.CMD.ELECTRON.openOpDir(this.#currentName);
                            }
                        });
                        contextItems.push({
                            "title": "Move op",
                            "func": () =>
                            {
                                platform.talkerAPI.send(TalkerAPI.CMD_ELECTRON_GET_PROJECT_OPDIRS, {}, (err, r) =>
                                {
                                    if (!err && r.data)
                                    {

                                        /** @type import("cables-shared-client").OpDirInfo[] */
                                        const opDirs = r.data;
                                        new ModalOpMove(opDoc.name, opDoc.id, opDoc.opDir?.dir, opDirs, () =>
                                        {
                                            gui.serverOps.loadOpsInDirs(() =>
                                            {
                                                gui.emitEvent(Gui.EVENT_REFRESH_MANAGE_OP, opDoc.name);
                                            });
                                        });
                                    }
                                });
                            }
                        });

                        contextItems.push({
                            "title": "Copy path",
                            "func": () =>
                            {
                                window.CABLES.CMD.ELECTRON.copyOpDirToClipboard(opDoc.opDir?.dir);
                            }
                        });
                    }

                    contextItems.push({
                        "title": "Diff previous version",
                        "func": () =>
                        {

                            new TabOpVersionDiff(gui.mainTabs, opDoc.name);
                        }
                    });

                    if (opDoc.hasPublicRepo)
                        contextItems.push({
                            "title": "View on github",
                            "func": () =>
                            {
                                window.open(platform.getCablesDocsUrl() + "/op/" + this.#currentName + "/github", "_blank");

                            }
                        });
                    if (this.canEditOp)
                        contextItems.push({
                            "title": "Rename op",
                            "func": () =>
                            {
                                CmdOps.renameOp(this.#currentName);
                            }
                        });
                    if (this.canEditOp)
                        contextItems.push({
                            "title": "Set op summary",
                            "func": () =>
                            {
                                CmdPatch.editOpSummary(opDoc.id, this.#currentName, opDoc.summary);

                            }
                        });
                    if (this.canEditOp)
                        contextItems.push({
                            "title": "Add Credits",
                            "func": () =>
                            {
                                new ModalOpCredits(opDoc);
                            }
                        });

                    if (this.canDeleteOp)
                        contextItems.push({
                            "title": "Delete Op",
                            "func": () =>
                            {
                                if (platform.frontendOptions.opDeleteInEditor)
                                    CmdPatch.deleteOp(opDoc.id);
                                else
                                    window.open(platform.getCablesUrl() + "/op/delete/" + opDoc.name, "_blank");
                            }
                        });

                    contextMenu.show({ "items": contextItems }, e.target);
                });

                ele.clickables(this.#tab.contentEle, ".dependency-add", (e, dataset) =>
                {
                    if (this.canEditOp) new ModalOpDependencies(opDoc);
                });

                ele.clickables(this.#tab.contentEle, ".attachment-add", (e, dataset) =>
                {
                    if (this.canEditOp) new ModalOpAttachments(opDoc);
                });

                ele.clickables(this.#tab.contentEle, ".dependency-options", (e, dataset) =>
                {
                    const depSrc = dataset.depsrc;
                    const depType = dataset.deptype;
                    const external = dataset.external && dataset.external === "true";
                    if (depType !== "corelib" && opDoc.dependencies)
                    {
                        opDoc.dependencies.find((d) => { return d.src == depSrc && d.type == depType; });
                    }
                    else if (depType === "corelib" && opDoc.coreLibs)
                    {
                        opDoc.coreLibs.find((d) => { return d === depSrc; });
                    }

                    const items = [];

                    let downloadable = depType !== "corelib" && depType !== "op" && depType !== "attachment" && !external;
                    if (depType === "lib") downloadable = depSrc.startsWith("/assets/");

                    if (downloadable)
                    {
                        items.push({
                            "title": "download",
                            "iconClass": "icon icon-download",
                            "func": () =>
                            {
                                let scriptSrc = "";
                                if (depSrc.startsWith("http") || depSrc.startsWith("/assets/"))
                                {
                                    scriptSrc = depSrc;
                                }
                                else if (depSrc.startsWith("./"))
                                {
                                    scriptSrc = platform.getSandboxUrl() + "/api/oplib/" + opName + depSrc.replace(".", "");
                                }
                                if (scriptSrc)
                                {
                                    let element = document.createElement("a");
                                    element.setAttribute("href", scriptSrc);
                                    element.setAttribute("download", "");
                                    element.style.display = "none";
                                    document.body.appendChild(element);
                                    element.click();
                                    document.body.removeChild(element);
                                }
                            }
                        });
                    }

                    if (external)
                    {
                        items.push({
                            "title": "open url",
                            "iconClass": "icon icon-external",
                            "func": () =>
                            {
                                window.open(depSrc, "_blank");
                            }
                        });
                    }

                    if (depType === "op")
                    {
                        const dep = gui.opDocs.getOpDocById(depSrc) || this.#opDoc;
                        if (dep && dep.oldVersion && dep.newestVersion && dep.newestVersion.name)
                        {
                            items.push({
                                "title": "upgrade",
                                "iconClass": "icon icon-op",
                                "func": (ee) =>
                                {
                                    gui.serverOps.addOpDependency(opDoc.id, dep.newestVersion.name, depType, null, () =>
                                    {
                                        gui.serverOps.removeOpDependency(opDoc.id, depSrc, depType, () =>
                                        {
                                            gui.emitEvent(Gui.EVENT_REFRESH_MANAGE_OP, opName);
                                        }, true);
                                    });
                                }
                            });
                        }
                    }

                    items.push({
                        "title": "remove",
                        "iconClass": "icon icon-x",
                        "func": (ee) =>
                        {
                            switch (depType)
                            {
                            case "corelib":
                                gui.serverOps.removeCoreLib(opName, depSrc);
                                break;
                            case "lib":
                                gui.serverOps.removeOpLib(opName, depSrc);
                                break;
                            case "attachment":
                                gui.serverOps.deleteAttachment(opName, opDoc.id, depSrc, true);
                                break;
                            case "commonjs":
                            case "module":
                            default:
                                gui.serverOps.removeOpDependency(opDoc.id, depSrc, depType, () =>
                                {
                                    gui.emitEvent(Gui.EVENT_REFRESH_MANAGE_OP, opName);
                                });
                                break;
                            }
                        }
                    });

                    if (items.length > 0)
                    {
                        contextMenu.show({ "items": items }, event.currentTarget);
                    }

                });

                ele.clickables(this.#tab.contentEle, ".credit-options", (e, dataset) =>
                {
                    const creditIndex = dataset.hasOwnProperty("creditindex") ? dataset.creditindex : -1;
                    const opCredit = credits[creditIndex];
                    const items = [];
                    if (opCredit)
                    {
                        items.push({
                            "title": "edit",
                            "iconClass": "icon icon-edit",
                            "func": (ee) =>
                            {
                                new ModalOpCredits(opDoc, opCredit);
                            }
                        },
                        {
                            "title": "remove",
                            "iconClass": "icon icon-x",
                            "func": (ee) =>
                            {
                                gui.serverOps.removeOpCredit(opDoc, opCredit, (err, res) =>
                                {
                                    if (!err)
                                    {
                                        gui.emitEvent(Gui.EVENT_REFRESH_MANAGE_OP, opName);
                                    }
                                    else
                                    {
                                        new ModalDialog({
                                            "title": "Failed to remove credit",
                                            "warning": true,
                                            "text": err ? err.msg || err : "unknown error"
                                        });
                                    }
                                });
                            }
                        });
                    }

                    if (items.length > 0)
                    {
                        contextMenu.show({ "items": items }, event.currentTarget);
                    }

                });

                if (this.canEditOp)
                {
                    if (portJson && portJson.ports)
                    {
                        const buttonCreate = ele.byId(this.#id + "_port_create");
                        if (buttonCreate) buttonCreate.addEventListener("click", () =>
                        {
                            subPatchOpUtil.portEditDialog(opName);
                        });

                        for (let i = 0; i < portJson.ports.length; i++)
                        {
                            const p = portJson.ports[i];
                            if (!p || !p.id) continue;

                            const id = p.id;
                            const buttonDelete = ele.byId(this.#id + "_port_delete_" + id);
                            if (buttonDelete) buttonDelete.addEventListener("click", () =>
                            {
                                subPatchOpUtil.portJsonDelete(opName, id);
                            });

                            const selectDisplay = /** @type {HTMLSelectElement} */ (ele.byId(this.#id + "_port_display_" + id));
                            const current = subPatchOpUtil.getPortDisplay(p);
                            const displays = subPatchOpUtil.getPortDisplayOptions(p.type, current);
                            if (selectDisplay && displays.length && p.dir == 0)
                            {
                                for (let j = 0; j < displays.length; j++)
                                {
                                    const o = document.createElement("option");
                                    o.value = displays[j].value;
                                    o.innerText = displays[j].title;
                                    o.selected = displays[j].value == current;
                                    selectDisplay.appendChild(o);
                                }
                                ele.show(selectDisplay);
                                selectDisplay.addEventListener("change", () =>
                                {
                                    const port = structuredClone(p);
                                    subPatchOpUtil.setPortDisplay(port, selectDisplay.value);
                                    subPatchOpUtil.portJsonUtil(opName, id, { "port": port });
                                });
                            }

                            const buttonTitle = ele.byId(this.#id + "_port_title_" + id);
                            if (buttonTitle) buttonTitle.addEventListener("click", () =>
                            {
                                subPatchOpUtil.portEditDialog(opName, id, p);
                            });
                        }

                        const portsTable = ele.byId(this.#id + "_ports");
                        if (portsTable)
                            portsTable.querySelectorAll(".portDragList").forEach((listEle) =>
                            {
                                new Sortable(listEle, {
                                    "animation": 150,
                                    "forceFallback": true, // native drag and drop does not reorder table rows here
                                    "handle": ".portDragHandle",
                                    "ghostClass": "portDragGhost",
                                    "onEnd": (e) =>
                                    {
                                        if (e.oldIndex == e.newIndex) return;
                                        const ids = [];
                                        portsTable.querySelectorAll("[data-portid]").forEach((row) => { ids.push(row.dataset.portid); });
                                        subPatchOpUtil.portJsonSetOrder(opName, ids);
                                    }
                                });
                            });
                    }
                }
                else
                {
                    document.querySelectorAll("#metatabpanel .libselect select, #metatabpanel .libselect a").forEach((opLibSelect) =>
                    {
                        opLibSelect.disabled = true;
                        opLibSelect.addEventListener("pointerenter", (event) =>
                        {
                            showToolTip(event.currentTarget, "you are not allowed to add libraries to this op");
                        });
                        opLibSelect.addEventListener("pointerleave", (event) =>
                        {
                            hideToolTip();
                        });
                    });

                    document.querySelectorAll("#metatabpanel .libselect").forEach((select) =>
                    {
                        select.classList.add("inactive");
                    });
                }
                perf.finish();
            });
        }, 100);
    }

    /**
     *
     * @param {string} attachmentFileName
     * @returns {{filename: string, fileType: string, readableType: string, readableFilename: string}}
     */
    static getAttachmentDisplayInfo(attachmentFileName)
    {
        let readable = attachmentFileName.substr(4);
        const isStatic = attachmentFileName.startsWith("att_bin_");
        if (isStatic) readable = attachmentFileName.substr(8);
        readable = readable.replace(".", "_");

        let fileType = "";
        let readableType = "String";
        if (isStatic)
        {
            readableType = "Binary Attachment";
            fileType = "bin";
        }
        if (readable.startsWith("inc_"))
        {
            readableType = "Included JS file";
            readable = readable.replace("inc_", "");
        }
        if (readable.endsWith("_glsl"))
        {
            fileType = "gl";
            readableType = "Shader code";
            const index = readable.lastIndexOf("_glsl");
            if (index >= 0) readable = readable.slice(0, index) + ".glsl" + readable.slice(index + 5);
        }
        if (readable.endsWith("_wgsl"))
        {
            fileType = "wg";
            readableType = "Shader code";
            const index = readable.lastIndexOf("_wgsl");
            if (index >= 0) readable = readable.slice(0, index) + ".wgsl" + readable.slice(index + 5);
        }
        if (readable.endsWith("_frag"))
        {
            fileType = "gl";
            readableType = "Fragment shader";
            const index = readable.lastIndexOf("_frag");
            if (index >= 0) readable = readable.slice(0, index) + ".frag" + readable.slice(index + 5);
        }
        if (readable.endsWith("_vert"))
        {
            fileType = "gl";
            readableType = "Vertex shader";
            const index = readable.lastIndexOf("_vert");
            if (index >= 0) readable = readable.slice(0, index) + ".vert" + readable.slice(index + 5);
        }
        if (readable.endsWith("_js"))
        {
            fileType = "js";
            const index = readable.lastIndexOf("_js");
            if (index >= 0) readable = readable.slice(0, index) + ".js" + readable.slice(index + 3);
        }
        if (readable.endsWith("_css"))
        {
            fileType = "css";
            readableType = "Stylesheet";
            const index = readable.lastIndexOf("_css");
            if (index >= 0) readable = readable.slice(0, index) + ".css" + readable.slice(index + 4);
        }
        return {
            "filename": attachmentFileName,
            "fileType": fileType,
            "readableType": readableType,
            "readableFilename": readable
        };
    }
}
