import { ele, Logger, TalkerAPI } from "cables-shared-client";
import Tab from "../../elements/tabpanel/tab.js";
import { getHandleBarHtml } from "../../utils/handlebars.js";
import ModalDialog from "../../dialogs/modaldialog.js";
import { gui } from "../../gui.js";
import { platform } from "../../platform.js";
import { editorSession } from "../../elements/tabpanel/editor_session.js";
import { contextMenu } from "../../elements/contextmenu.js";
import { CmdPatch } from "../../commands/cmd_patch.js";
import { ModalOpMove } from "../../dialogs/modalopmove.js";
import Collapsable from "../collapsable.js";
import TabPanel from "../../elements/tabpanel/tabpanel.js";
import TabManageOp from "./tab_manage_op.js";

/** @typedef {import("cables-shared-client").OpDirInfo} OpDirInfo */

export default class ElectronOpDirs
{
    static TABSESSION_NAME = "opdirs";

    /**
     *
     * @param {TabPanel} tabs
     */
    constructor(tabs)
    {
        this._log = new Logger("ElectronOpDirsTab");

        this._count = 0;
        this._timeout = null;

        this._tab = new Tab("Op Directories", { "icon": "folder", "singleton": true, "infotext": "tab_profiler", "padding": true });
        tabs.addTab(this._tab, true);
        this.show();
        editorSession.rememberOpenEditor(ElectronOpDirs.TABSESSION_NAME, ElectronOpDirs.TABSESSION_NAME, {}, true);
        this._tab.on(Tab.EVENT_CLOSE, () => { editorSession.remove(ElectronOpDirs.TABSESSION_NAME, ElectronOpDirs.TABSESSION_NAME); });
    }

    show()
    {
        if (!this._tab) return;

        platform.talkerAPI.send(TalkerAPI.CMD_ELECTRON_GET_PROJECT_OPDIRS, {}, (err, r) =>
        {
            if (!err && r.data)
            {

                /** @type OpDirInfo[] */
                const opDirs = r.data;
                const templateVars = [];
                opDirs.forEach((dir) =>
                {
                    dir.showOptions = true;
                    const ops = [];
                    if (dir.opNames) dir.opNames.forEach((opName) => { ops.push({ "opName": opName, "opId": dir.opIds ? dir.opIds[opName] : null }); });
                    templateVars.push({ ...dir, "ops": ops });
                });

                const hasUserDirs = opDirs.some((dir) => { return dir.type === "user"; });
                const html = getHandleBarHtml("tab_electron_opdirs", { "dirs": templateVars, "hasUserDirs": hasUserDirs });
                this._tab.html(html);

                const opDirTable = ele.byId("opdirtable");
                if (opDirTable)
                {
                    const rows = opDirTable.querySelectorAll(".dirheader .dir");
                    console.log("rows", rows);
                    rows.forEach((row, i) =>
                    {
                        const childEle = opDirTable.querySelector(".ops[data-index='" + i + "']");
                        Collapsable.setup(row, childEle, true);
                    });
                }

                const addButton = this._tab.contentEle.querySelector("#addOpDir");
                if (addButton)
                {
                    addButton.addEventListener("click", () =>
                    {
                        gui.jobs().start({ "id": "addOpDir", "title": "adding op dir" });
                        platform.talkerAPI.send(TalkerAPI.CMD_ELECTRON_ADD_OPDIR, {}, (dirErr, _dirRes) =>
                        {
                            if (!dirErr)
                            {
                                this.show();
                                gui.serverOps.loadOpsInDirs(() =>
                                {
                                    gui.jobs().finish("addOpDir");
                                });
                            }
                            else
                            {
                                new ModalDialog({ "showOkButton": true, "warning": true, "title": "Warning", "text": dirErr.msg });
                                this._log.info(dirErr.msg);
                            }
                        });
                    });
                }

                /** @type {HTMLElement} */
                const removeUserDirsEle = this._tab.contentEle.querySelector("#removeUserOpDirs");
                if (removeUserDirsEle)
                {
                    ele.clickable(removeUserDirsEle, () =>
                    {
                        const modal = new ModalDialog({
                            "title": "Remove user directories?",
                            "text": "All user op directories will be removed from the list, ops may not load afterwards.",
                            "choice": true
                        });
                        modal.on("onSubmit", () =>
                        {
                            gui.jobs().start({ "id": "removeUserOpDirs", "title": "removing user op dirs" });
                            platform.talkerAPI.send(TalkerAPI.CMD_ELECTRON_REMOVE_USER_OPDIRS, {}, (removeErr) =>
                            {
                                if (removeErr)
                                {
                                    new ModalDialog({ "showOkButton": true, "warning": true, "title": "Warning", "text": removeErr.msg });
                                    this._log.info(removeErr.msg);
                                }
                                this.show();
                                gui.serverOps.loadOpsInDirs(() =>
                                {
                                    gui.jobs().finish("removeUserOpDirs");
                                });
                            });
                        });
                    });
                }

                /** @type {HTMLElement} */
                const refreshOpDirs = this._tab.contentEle.querySelector("#refreshOpDirs");
                if (refreshOpDirs)
                {
                    ele.clickable(refreshOpDirs, () =>
                    {
                        gui.jobs().start({ "id": "refreshOpDirs", "title": "refreshing opdirs" });
                        const iconEle = refreshOpDirs.querySelector(".icon");
                        if (iconEle) iconEle.classList.add("rotate");
                        gui.serverOps.loadOpsInDirs(() =>
                        {
                            gui.jobs().finish("refreshOpDirs");
                            this.show();
                        });
                    });
                }

                ele.clickables(this._tab.contentEle, ".opdirthreedot", (e, dataset) =>
                {
                    const contextItems = [];
                    const opDir = opDirs[dataset.index];
                    if (!opDir) return;

                    if (dataset.dir)
                    {
                        contextItems.push({
                            "title": "Open folder",
                            "func": () =>
                            {
                                platform.talkerAPI.send("openDir", { "dir": dataset.dir });
                            }
                        });
                    }

                    if ((opDir.type === "user" || opDir.type === "patch") && dataset.index !== "0")
                    {
                        contextItems.push({
                            "title": "Move to top",
                            "func": () =>
                            {
                                gui.jobs().start({ "id": "moveOpDirToTop", "title": "moving op dir in hierarchy" });
                                const dirIndex = opDirs.findIndex((moveDir) => { return moveDir.dir === dataset.dir; });
                                if (dirIndex > 0)
                                {
                                    const order = opDirs.map((d) => { return d.dir; });
                                    order.unshift(order.splice(dirIndex, 1)[0]);
                                    platform.talkerAPI.send(TalkerAPI.CMD_ELECTRON_SAVE_OPDIRS_ORDER, order, (orderErr) =>
                                    {
                                        if (orderErr)
                                        {
                                            new ModalDialog({ "showOkButton": true, "warning": true, "title": "Warning", "text": orderErr.msg });
                                            this._log.info(orderErr.msg);
                                        }
                                        this.show();
                                        gui.serverOps.loadOpsInDirs(() =>
                                        {
                                            gui.jobs().finish("moveOpDirToTop");
                                        });
                                    });
                                }
                            }
                        });
                    }
                    if (opDir.numUsedOps)
                    {
                        contextItems.push({
                            "title": "Show used ops",
                            "func": () =>
                            {
                                CmdPatch.analyze();
                            }
                        });
                    }
                    if (opDir.removable)
                    {
                        contextItems.push({
                            "title": "Remove",
                            "func": () =>
                            {
                                gui.jobs().start({ "id": "removeOpDir", "title": "removing op dir" });
                                const dir = dataset.dir;
                                platform.talkerAPI.send(TalkerAPI.CMD_ELECTRON_REMOVE_OPDIR, dir, () =>
                                {
                                    this.show();
                                    gui.serverOps.loadOpsInDirs(() =>
                                    {
                                        gui.jobs().finish("removeOpDir");
                                    });
                                });
                            }
                        });
                    }

                    contextMenu.show({ "items": contextItems }, e.target);
                });

                ele.clickables(this._tab.contentEle, ".moveop", (e, dataset) =>
                {
                    new ModalOpMove(dataset.opname, dataset.opid, dataset.dir, opDirs, () =>
                    {
                        gui.jobs().start({ "id": "moveop", "title": "moving op" });
                        this.show();
                        gui.serverOps.loadOpsInDirs(() =>
                        {
                            gui.jobs().finish("moveop");
                        });
                    });
                });

                ele.clickables(this._tab.contentEle, ".manageop", (e, dataset) =>
                {
                    const opId = dataset.opid;
                    const opName = dataset.opname;
                    let opDoc = gui.opDocs.getOpDocById(opId);
                    if (!opDoc)
                    {
                        gui.serverOps.fetchOpDocs(opId, (_err, doc) =>
                        {
                            if (err)
                            {
                                this._log.error("Failed to fetch opdocs for " + opName);
                            }
                            else
                            {
                                new TabManageOp(gui.mainTabs, opId, doc);
                            }
                        });
                    }
                    else
                    {
                        new TabManageOp(gui.mainTabs, opId);
                    }
                });
            }
        });
    }
}

editorSession.addListener(ElectronOpDirs.TABSESSION_NAME, () => { platform.openOpDirsTab(); });
