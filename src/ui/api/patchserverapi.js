import { Logger, Events, TalkerAPI } from "cables-shared-client";
import { CgContext } from "cables-corelibs";
import { utils } from "cables";
import { UserSettings, userSettings } from "../components/usersettings.js";
import ModalDialog from "../dialogs/modaldialog.js";
import { notify, notifyError, notifyWarn } from "../elements/notification.js";
import namespace from "../namespaceutils.js";
import { gui } from "../gui.js";
import { platform } from "../platform.js";
import subPatchOpUtil from "../subpatchop_util.js";
import { CmdPatch } from "../commands/cmd_patch.js";
import { logFilter } from "../utils/logfilter.js";
import undo from "../utils/undo.js";
import defaultOps from "../defaultops.js";

/** @typedef {import("cables-shared-client").SerializedPatch} SerializedPatch */
/** @typedef {import("cables-shared-client").ErrorReport} ErrorReport */

export function bytesArrToBase64(arr)
{
    const abc = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"; // base64 alphabet
    const bin = (n) => { return n.toString(2).padStart(8, 0); }; // convert num to 8-bit binary string
    const l = arr.length;
    let result = "";

    for (let i = 0; i <= (l - 1) / 3; i++)
    {
        let c1 = i * 3 + 1 >= l; // case when "=" is on end
        let c2 = i * 3 + 2 >= l; // case when "=" is on end
        let chunk = bin(arr[3 * i]) + bin(c1 ? 0 : arr[3 * i + 1]) + bin(c2 ? 0 : arr[3 * i + 2]);
        let r = chunk.match(/.{1,6}/g).map((x, j) => { return (j == 3 && c2 ? "=" : (j == 2 && c1 ? "=" : abc[+("0b" + x)])); });
        result += r.join("");
    }

    return result;
}

export default class PatchSaveServer extends Events
{
    opCrashed = false;
    _currentProject = null;
    _log = new Logger("patchsaveserver");
    _serverDate = 0;
    _lastErrorReport = null;
    isSaving = false;

    constructor()
    {
        super();
    }

    getUiSettings()
    {
        if (this._currentProject)
            return this._currentProject.ui;
    }

    /**
     * @param {SerializedPatch} patch
     */
    setProject(patch)
    {
        gui.setProjectName(patch.name);
        this._currentProject = patch;
    }

    setServerDate(d)
    {
        this._serverDate = d;
    }

    getServerDate()
    {
        return this._serverDate;
    }

    checkUpdatedSaveForce(updated)
    {
        this.setServerDate(updated);
        gui.closeModal();
        CmdPatch.save(true, () =>
        {
            if (platform.getPatchVersion())
            {
                platform.talkerAPI.send(TalkerAPI.CMD_RELOAD_PATCH, { "patchId": gui.project().shortId });
            }
        });
    }

    checkUpdated(cb = null, fromSave = false, forceRequest = false)
    {
        if (!gui || !gui.project()) return;
        if (platform.isOffline() && !forceRequest)
        {
            if (cb)cb();
            return;
        }

        gui.jobs().start({
            "id": "checkupdated",
            "title": "check patch was updated",
            "indicator": "canvas"
        });

        platform.talkerAPI.send(TalkerAPI.CMD_CHECK_PATCH_UPDATED, {}, (err, data) =>
        {
            if (err)
            {
                this._log.log("error", err);
                gui.jobs().finish("checkupdated");

                /* ignore errors, unless project got deleted */
                if (cb && err.code === 404) cb(err);
                return;
            }

            platform.setOnline();
            if (gui.isRemoteClient)
            {
                gui.jobs().finish("checkupdated");
                if (cb) cb(null);
                return;
            }

            if (fromSave && data.maintenance && data.disallowSave)
            {
                const html =
                    "Cables is currently in maintenance mode, saving of patches is disallowed.<br/><br/>Leave the browser-window open, and wait until we are finished with the update.<br/><br/>" +
                    "<a class=\"cblbutton\" onclick=\"gui.closeModal();\">Close</a>&nbsp;&nbsp;";
                new ModalDialog(
                    {
                        "title": "Maintenance Mode",
                        "html": html,
                        "warning": true
                    });

                gui.jobs().finish("checkupdated");
            }
            else if (data.updated && (this._serverDate !== data.updated))
            {
                const serverDate = moment(data.updated);
                const localDate = moment(gui.patchView.store.getServerDate());
                if (serverDate.isAfter(localDate))
                {
                    if (fromSave)
                    {
                        let html = "This patch was changed. Your version is out of date. <br/><br/>Last update: " + moment(data.updated).fromNow() + " by " + (data.updatedByUser || "unknown") + "<br/><br/>";
                        html += "<a class=\"cblbutton\" onclick=\"gui.closeModal();\">Close</a>&nbsp;&nbsp;";
                        html += "<a class=\"cblbutton\" onclick=\"gui.patchView.store.checkUpdatedSaveForce('" + data.updated + "');\"><span class=\"icon icon-save\"></span>Save anyway</a>&nbsp;&nbsp;";
                        html += "<a class=\"cblbutton\" onclick=\"CABLES.CMD.PATCH.reload();\"><span class=\"icon icon-refresh\"></span>Reload patch</a>&nbsp;&nbsp;";

                        new ModalDialog({
                            "title": "Meanwhile...",
                            "html": html
                        });

                    }
                    else if (!gui.restriction.visible)
                    {
                        gui.restriction.setMessage("cablesupdate", "This patch was changed by " + (data.updatedByUser || "unknown") + ", " + moment(data.updated).fromNow() + "&nbsp;&nbsp;&nbsp; <a class=\"cblbutton\" onclick=\"CABLES.CMD.PATCH.reload();\"><span class=\"icon icon-refresh\"></span>reload </a>to get the latest update!");
                    }
                    gui.jobs().finish("checkupdated");
                }
                else
                {
                    gui.jobs().finish("checkupdated");
                    if (cb)cb(null);
                }
            }
            else
            {
                if (data.platform && data.platform.buildInfo)
                {
                    let newCore = false;
                    let newUi = false;
                    const buildInfo = data.platform.buildInfo;
                    if (buildInfo.updateWarning)
                    {
                        if (CABLESUILOADER.buildInfo.core) newCore = buildInfo.core.timestamp > CABLESUILOADER.buildInfo.core.timestamp;
                        if (CABLESUILOADER.buildInfo.ui) newUi = buildInfo.ui.timestamp > CABLESUILOADER.buildInfo.ui.timestamp;
                    }

                    if ((!gui.restriction.visible || gui.restriction.showing("cablesbuild")) && (newCore || newUi))
                    {
                        gui.restriction.setMessage("cablesupdate", "cables has been updated! &nbsp;&nbsp;&nbsp; <a class=\"cblbutton\" onclick=\"CABLES.CMD.PATCH.reload();\"><span class=\"icon icon-refresh\"></span>reload </a>to get the latest update!");
                        gui.jobs().finish("checkupdated");
                    }
                    else
                    {
                        gui.jobs().finish("checkupdated");
                    }
                    if (cb)cb(null);
                }
                else
                {
                    gui.jobs().finish("checkupdated");
                    if (cb)cb(null);
                }
            }
        });
    }

    saveAs()
    {
        if (gui.showGuestWarning()) return;

        platform.talkerAPI.send(TalkerAPI.CMD_GET_PATCH, {}, (_err, project) =>
        {
            if (_err)
            {
                let msg = _err || "no response";
                if (_err && _err.msg) msg = _err.msg;
                this._log.warn("[save patch error] ", msg);
                const modalOptions = {
                    "warning": true,
                    "title": "Could not clone patch",
                    "text": msg
                };
                new ModalDialog(modalOptions);
                return;
            }

            let hasPrivateUserOps = false;
            if (!project.userList.some((u) => { return u.usernameLowercase === gui.user.usernameLowercase; }))
            {
                hasPrivateUserOps = project.ops.find((op) => { return op.objName && op.objName.startsWith(defaultOps.prefixes.userOp) && !op.objName.startsWith(defaultOps.prefixes.userOp + gui.user.usernameLowercase + "."); });
            }

            const copyCollaborators = project.visibility !== "public"; // don't do this for public patches

            let prompt = "Enter a name for the copy of this patch.";

            const modalNotices = [];

            if (hasPrivateUserOps)
            {
                modalNotices.push("<b>THIS PATCH HAS PRIVATE OPS.</b><br/>You can continue cloning this patch, but probably some things will not work.");
            }

            const checkboxGroups = [];
            const hasCollaborators = project.userList.filter((u) => { return u.username !== gui.user.username; }).length > 0;
            const hasTeams = true;

            if (hasCollaborators)
            {
                const userOpsUsed = gui.patchView.getUserOpsUsedInPatch();
                if (copyCollaborators)
                {
                    const checkboxGroup = { "title": "Invite the following collaborators to the copy:", "checkboxes": [] };
                    project.userList.forEach((user, i) =>
                    {
                        if (user._id !== gui.user.id)
                        {
                            const link = platform.getCablesUrl() + "/user/" + user.username;
                            const checkboxData = {
                                "name": "copy-collab-user-" + i,
                                "value": user._id,
                                "title": "<a href=\"" + link + "\" target=\"blank\">" + user.username + "</a>",
                                "checked": false
                            };
                            if (userOpsUsed.some((userOp) => { return namespace.isUserOpOfUser(userOp.objName, user.usernameLowercase); }))
                            {
                                checkboxData.checked = true;
                                checkboxData.title += "<br/><span class=\"warning\">Collaborator should not be removed, their userops are used in the patch</span>";
                            }
                            checkboxGroup.checkboxes.push(checkboxData);
                        }
                    });
                    if (checkboxGroup.checkboxes.length > 0) checkboxGroups.push(checkboxGroup);
                }
                else
                {
                    modalNotices.push("Collaborators will NOT be copied for public patches!");
                }
            }

            if (hasTeams)
            {
                if (copyCollaborators)
                {
                    const checkboxGroup = { "title": "Add teams to the copy:", "checkboxes": [] };
                    project.teams.forEach((team, i) =>
                    {
                        if (team.allowEdit)
                        {
                            const link = platform.getCablesUrl() + team.link;
                            checkboxGroup.checkboxes.push({
                                "name": "copy-collab-team-" + i,
                                "value": team._id,
                                "title": "<a href=\"" + link + "\" target=\"blank\">" + team.name + "</a>",
                                "checked": false,
                                "disabled": false
                            });
                        }
                    });
                    if (checkboxGroup.checkboxes.length > 0) checkboxGroups.push(checkboxGroup);
                }
            }

            const usedPatchOps = gui.patchView.getPatchOpsUsedInPatch();
            if (usedPatchOps.length > 0)
            {
                let patchOpsText = "Patch ops used in this patch will be copied to the new patch. Create a <a href=\"" + platform.getCablesUrl() + "/myteams/\" target=\"_blank\">team</a> to share ops between patches and users!";
                modalNotices.push(patchOpsText);
            }

            if (project.userId !== gui.user.id)
            {
                let licenceText = "The author of the patch reserves all copyright on this work. Please respect this decision.";
                if (project.settings && project.settings.licence)
                {
                    let licenceName = project.settings.licence;
                    let licenceLink = null;
                    if (licenceName.startsWith("cc"))
                    {
                        let licenceUrl = licenceName.split("cc-", 2)[1];
                        if (licenceName === "cc0") licenceUrl = "cc0";
                        licenceLink = "https://creativecommons.org/licenses/" + licenceUrl + "/4.0/";
                        if (licenceLink) licenceName = "<a href=\"" + licenceLink + "\" target=\"_blank\">" + licenceName.toUpperCase() + "</a>";
                        licenceText = "Patch has a " + licenceName + " Licence. Please respect the licence chosen by the author.";
                    }
                }
                modalNotices.push(licenceText);
            }

            let patchName = gui.project().name;
            if (gui.corePatch() && gui.corePatch().name && gui.corePatch().name !== patchName) patchName = gui.corePatch().name;

            const saveAsModal = new ModalDialog({
                "prompt": true,
                "title": "Save As...",
                "text": prompt,
                "notices": modalNotices,
                "promptValue": "copy of " + patchName,
                "checkboxGroups": checkboxGroups,
                "promptOk": (name, checkboxStates) =>
                {
                    const collabUsers = [];
                    const collabTeams = [];
                    let copyAssets = "";

                    if (checkboxStates)
                    {
                        const keys = Object.keys(checkboxStates);
                        keys.forEach((key) =>
                        {
                            const value = checkboxStates[key];
                            if (value)
                            {
                                if (key.startsWith("copy-collab-team")) collabTeams.push(value);
                                if (key.startsWith("copy-collab-user")) collabUsers.push(value);
                                if (key === "copy-assets-on-clone") copyAssets = "used";
                                if (key === "copy-all-assets-on-clone") copyAssets = "all";
                            }
                        });
                    }

                    gui.jobs().start({ "id": "saveProjectAs", "title": "cloning project" });
                    const patch = this.makePatchSavable();
                    const patchstr = JSON.stringify(patch);
                    let uint8data = pako.deflate(patchstr);
                    let b64 = bytesArrToBase64(uint8data);
                    platform.talkerAPI.send(TalkerAPI.CMD_SAVE_PATCH_AS,
                        {
                            "name": name,
                            "dataB64": b64,
                            "copyCollaborators": copyCollaborators,
                            "collabUsers": collabUsers,
                            "collabTeams": collabTeams,
                            "copyAssets": copyAssets
                        },
                        (err, d) =>
                        {
                            gui.jobs().finish("saveProjectAs");
                            gui.savedState.setSaved("saveAs", 0);
                            if (!err)
                            {
                                const newProjectId = d.shortId ? d.shortId : d._id;
                                platform.talkerAPI.send(TalkerAPI.CMD_GOTO_PATCH, { "id": newProjectId });
                            }
                            else
                            {
                                const modalOptions = {
                                    "warning": true,
                                    "title": "Could not clone patch",
                                    "text": err.msg,
                                    "showOkButton": true
                                };
                                if (err.msg === "ILLEGAL_OPS")
                                {
                                    const docsUrl = platform.getCablesDocsUrl();
                                    modalOptions.text = "You lack permissions to the following ops:";
                                    modalOptions.footer = "Invite the owners of the ops to this patch, join the teams the ops belong to, or convert them to patch ops.";
                                    modalOptions.choice = true;
                                    modalOptions.notices = [];
                                    err.data.forEach((opName) =>
                                    {
                                        modalOptions.notices.push("<a href=\"" + docsUrl + "/op/" + opName + "\">" + opName + "</a>");
                                    });

                                    modalOptions.showOkButton = false;
                                    modalOptions.cancelButton = {
                                        "text": "Convert",
                                        "callback": (done) =>
                                        {
                                            done();
                                            gui.patchView.unselectAllOps();
                                            err.data.forEach((opName) =>
                                            {
                                                const opsInPatch = gui.corePatch().getOpsByObjName(opName);
                                                opsInPatch.forEach((op) =>
                                                {
                                                    gui.patchView.selectOpId(op.id);
                                                });
                                            });

                                            CABLES.CMD.OP.cloneSelectedOps();
                                        }
                                    };
                                }
                                new ModalDialog(modalOptions);
                            }
                        });
                }
            }, false);
            saveAsModal.on("onClose", () => { gui.jobs().finish("saveAs"); });

            // needs to be down here and show the modal once the async requests are done...
            if (gui.user && gui.user.supporterFeatures)
            {
                if (gui.user.supporterFeatures.includes("copy_assets_on_clone"))
                {

                    platform.talkerAPI.send(TalkerAPI.CMD_GET_FILE_LIST, { "source": "patch" }, (err, remoteFiles) =>
                    {
                        let numFiles = 0;
                        if (!err && remoteFiles) numFiles = remoteFiles.filter((remoteFile) => { return !remoteFile.isLibraryFile; }).length;

                        const ops = gui.corePatch().ops;
                        ops.forEach((op) =>
                        {
                            op.portsIn.forEach((portIn) =>
                            {
                                if (portIn.uiAttribs.display === "file")
                                {
                                    const value = portIn.get();
                                    if (value && value.startsWith("/assets/") && !value.startsWith("/assets/" + gui.patchId))
                                    {
                                        numFiles++;
                                    }
                                }
                            });
                        });

                        if (numFiles)
                        {
                            const checkboxGroup = { "title": "Patch assets:", "checkboxes": [] };
                            checkboxGroup.checkboxes.push({
                                "name": "copy-assets-on-clone",
                                "value": true,
                                "title": "Copy used files to new patch"
                            });
                            checkboxGroup.checkboxes.push({
                                "name": "copy-all-assets-on-clone",
                                "value": true,
                                "title": "Copy all files to new patch"
                            });
                            checkboxGroups.push(checkboxGroup);
                            let patchOpsText = "Make sure you have all the rights to any asset you copy over to your new patch!";
                            modalNotices.push(patchOpsText);
                        }
                        saveAsModal.show();
                    });

                }
                else if (gui.user.supporterFeatures.includes("overquota_copy_assets_on_clone"))
                {
                    let patchOpsText = "You are out of asset storage, upgrade your <a href=\"https://cables.gl/support\" target=\"_blank\">cables-support level</a>, to copy assets over to new patches again.";
                    modalNotices.push(patchOpsText);
                    saveAsModal.show();
                }
                else if (!gui.user.supporterFeatures.includes("disabled_copy_assets_on_clone"))
                {
                    let patchOpsText = "Become a <a href=\"https://cables.gl/support\" target=\"_blank\">cables supporter</a>, to copy assets over to new patches.";
                    modalNotices.push(patchOpsText);
                    saveAsModal.show();
                }
                else
                {
                    saveAsModal.show();
                }
            }
            else
            {
                saveAsModal.show();
            }
        });
    }

    /**
     * @param {Function} cb
     */
    showSaveWarning(cb)
    {
        if (this.opCrashed)
        {
            const modal = new ModalDialog({
                "choice": true,
                "title": "op crashed",
                "text": "An error happened while creating ops, the op may not be in the patch any longer. make sure the patch looks fine and has all ops",

                "okButton": {
                    "text": "Save anyway",
                    "callback": (done) =>
                    {
                        this.saveCurrentProject(() =>
                        {
                            this.opCrashed = false;
                            done();
                        }, true);
                    }
                }
            });
            modal.on("onSubmit", () =>
            {
                this.opCrashed = false;
                modal.close();
                this.saveCurrentProject(cb, true);

            });
            return true;
        }

    }

    /**
     * @param {function} [cb]
     * @param {boolean} force
     */
    saveCurrentProject(cb, force = false)
    {
        if (gui.showGuestWarning()) return;
        if (!force && this.showSaveWarning(cb)) return;
        if (!force && gui.showSaveWarning()) return;

        if (force)
        {
            this._saveCurrentProject(cb);
        }
        else
        {
            this.checkUpdated((err) =>
            {
                if (!err)
                {
                    this._saveCurrentProject(cb);
                }
                else
                {
                    let msg = err || "no response";
                    if (err && err.msg) msg = err.msg;
                    this._log.warn("[save patch error] ", msg);
                    const modalOptions = {
                        "warning": true,
                        "title": "Patch not saved",
                        "text": "Could not save patch: " + msg
                    };
                    new ModalDialog(modalOptions);
                }
            }, true);
        }
        gui.patchView.removeLostSubpatches();
        subPatchOpUtil.saveUnsavedPatchSubpatchOps();
        gui.corePatch().checkLinkTimeWarnings();
    }

    finishAnimations()
    {
        gui.savingTitleAnimEnd();

        setTimeout(() =>
        {
            document.getElementById("canvasflash").classList.add("hidden");
            document.getElementById("canvasflash").classList.remove("flash");
        }, 320);
    }

    /**
     * @param {Function} cb
     */
    _saveCurrentProject(cb)
    {
        if (platform.isSaving())
        {
            this._log.log("already saving...");
            return;
        }

        if (gui.showGuestWarning()) return;

        gui.corePatch().emitEvent("uiSavePatch");
        platform.setSaving(true);

        this._savedPatchCallback = cb;

        const currentProject = gui.project();
        CABLES.patch.namespace = currentProject.namespace;
        gui.jobs().start({ "id": "projectsave", "title": "save patch", "indicator": "canvas" });

        setTimeout(() =>
        {
            try
            {
                const data = this.makePatchSavable();
                const datastr = JSON.stringify(data);
                gui.patchView.warnLargestPort();

                const origSize = Math.round(datastr.length / 1024);

                // console.log("origsize", origSize);

                let uint8data = pako.deflate(datastr);
                if (origSize > 1000) this._log.log("saving compressed data", Math.round(uint8data.length / 1024) + "kb (was: " + origSize + "kb)");
                let b64 = bytesArrToBase64(uint8data);

                if (datastr.length > 12 * 1024 * 1024) notifyError("Patch is huge, try to reduce amount of data stored in patch/ports");

                gui.savingTitleAnimStart("Saving Patch...");
                const startTime = performance.now();

                platform.savePatch(
                    {
                        "name": name,
                        "namespace": currentProject._id,
                        "dataB64": b64,
                        "fromBackup": platform.getPatchVersion() || false,
                        "buildInfo":
                        {
                            "core": CABLES.build,
                            "ui": CABLES.UI.build
                        }
                    },
                    (err, r) =>
                    {
                        platform.setSaving(false);

                        if (err)
                        {
                            this._log.warn("[save patch error] ", err.msg || err);
                        }
                        else if (r && r.updated)
                        {
                            this.setServerDate(r.updated);
                        }

                        let saveError = null;
                        if (err) saveError = err;
                        else if (!r || !r.success) saveError = (r && r.msg) || "no response";

                        if (this._savedPatchCallback) this._savedPatchCallback(saveError);
                        this._savedPatchCallback = null;

                        gui.emitEvent("patchsaved");
                        gui.jobs().finish("projectsave");

                        if (!r || !r.success || err)
                        {
                            let msg = err || "no response";
                            if (r && r.msg) msg = r.msg;

                            if (!navigator.onLine)msg = "no internet connection";

                            const modalOptions = {
                                "warning": true,
                                "title": "Patch not saved",
                                "text": "Could not save patch: " + msg
                            };

                            if (msg === "ILLEGAL_OPS")
                            {
                                const docsUrl = platform.getCablesDocsUrl();
                                modalOptions.text = "You lack permissions to the following ops:";
                                modalOptions.footer = "Invite the owners of the ops to this patch, join the teams the ops belong to, or convert them to patch ops.";
                                modalOptions.choice = true;
                                modalOptions.notices = [];
                                r.data.forEach((opName) =>
                                {
                                    modalOptions.notices.push("<a href=\"" + docsUrl + "/op/" + opName + "\">" + opName + "</a>");
                                });

                                modalOptions.cancelButton = {
                                    "text": "Convert",
                                    "callback": (done) =>
                                    {
                                        done();
                                        gui.patchView.unselectAllOps();
                                        r.data.forEach((opName) =>
                                        {
                                            const opsInPatch = gui.corePatch().getOpsByObjName(opName);
                                            opsInPatch.forEach((op) =>
                                            {
                                                gui.patchView.selectOpId(op.id);
                                            });
                                        });

                                        CABLES.CMD.OP.cloneSelectedOps();
                                    }
                                };
                            }
                            if (msg !== "CANCELLED")
                            {
                                new ModalDialog(modalOptions);
                            }
                            else
                            {
                                gui.setStateUnsaved();
                            }

                            this._log.log(r);
                            this.finishAnimations();
                            return;
                        }
                        else
                        {
                            gui.savedState.setSaved("patchServerApi", 0);

                            const patchSummary = gui.getPatchSummary();
                            if (patchSummary && patchSummary.isTest)
                            {
                                notifyWarn("Test patch saved", null, { "force": true });
                            }
                            else
                            if (patchSummary && patchSummary.exampleForOps && patchSummary.exampleForOps.length > 0)
                            {
                                notifyWarn("Example patch saved", null, { "force": true });
                            }
                            else
                            if (patchSummary && patchSummary.isPublic)
                            {
                                notifyWarn("Published patch saved", null, { "force": true });
                            }
                            else
                            {
                                notify("Patch saved (" + data.ops.length + " ops / " + Math.ceil(origSize) + " kb)", null, { "force": true });
                            }
                        }

                        const doSaveScreenshot = gui.corePatch().isPlaying();

                        if (doSaveScreenshot && !platform.manualScreenshot()) this.saveScreenshot();
                        else this.finishAnimations();
                    }
                );
            }
            catch (e)
            {
                platform.setSaving(false);

                let found = false;

                for (let i = 0; i < gui.corePatch().ops.length; i++)
                {
                    try
                    {
                        JSON.stringify(gui.corePatch().ops[i].getSerialized());
                    }
                    catch (e2)
                    {
                        found = true;

                        iziToast.error({
                            "position": "topRight", // bottomRight, bottomLeft, topRight, topLeft, topCenter, bottomCenter, center
                            "theme": "dark",
                            "title": "update",
                            "message": "Error saving patch / serializing op",
                            "progressBar": false,
                            "animateInside": false,
                            "close": true,
                            "timeout": false,
                            "buttons": [
                                [
                                    "<button>Go to op</button>",
                                    function (instance, toast)
                                    {
                                        gui.patchView.focusOp(gui.corePatch().ops[i].id);
                                        gui.patchView.centerSelectOp(gui.corePatch().ops[i].id);

                                        iziToast.hide({}, toast);
                                    }
                                ]
                            ]
                        });

                        break;
                    }
                }

                gui.jobs().finish("projectsave");
                this._log.log(e);
                if (!found) notifyError("error saving patch - try to delete disabled ops");
            }
            finally {}
        }, 100);
    }

    /**
     * @param {string} v
     * @param {function} [cb]
     */
    setPatchName(v, cb)
    {
        if (!platform.frontendOptions.showSetProjectTitle) return;

        const currentProject = gui.project();
        platform.talkerAPI.send(
            TalkerAPI.CMD_SET_PATCH_NAME,
            {
                "id": currentProject._id,
                "name": v
            },
            (error, re) =>
            {
                if (error && error.msg === "CANCELLED") return;

                const newName = re?.data?.name;
                if (error || !newName)
                {
                    const options = {
                        "title": "Failed to set project name!",
                        "html": error.msg,
                        "warning": true,
                        "showOkButton": true
                    };
                    new ModalDialog(options);
                }
                else
                {
                    gui.setProjectName(newName);
                    gui.patchParamPanel.show(true);
                    if (cb) cb(newName);
                }
            });

    }

    showModalTitleDialog(cb = null)
    {
        if (!platform.frontendOptions.showSetProjectTitle) return;
        const currentProject = gui.project();
        new ModalDialog({
            "prompt": true,
            "title": "Patch Title",
            "text": "Set the title of this patch",
            "promptValue": currentProject.name,
            "promptOk": (v) =>
            {
                this.setPatchName(v, cb);
            }
        });
    }

    /**
     * @param {boolean} [hires]
     * @param {Function} [cb]
     */
    saveScreenshot(hires, cb)
    {
        const thePatch = gui.corePatch();
        const cgl = thePatch.cgl;
        const w = (cgl.canvas.width / cgl.pixelDensity) || 640;
        const h = (cgl.canvas.height / cgl.pixelDensity) || 360;

        let screenshotWidth = 640;
        let screenshotHeight = 360;

        if (hires)
        {
            screenshotWidth = 1280;
            screenshotHeight = 720;
        }

        cgl.setSize(screenshotWidth, screenshotHeight);

        setTimeout(() =>
        {
            cgl.setSize(w, h);
            thePatch.resume();
        }, 300);

        thePatch.pause();
        document.getElementById("canvasflash").classList.remove("hidden");
        document.getElementById("canvasflash").classList.add("flash");

        setTimeout(() =>
        {
            // thePatch.renderOneFrame();
            // thePatch.renderOneFrame();
            gui.jobs().start({ "id": "screenshotsave", "title": "save patch - create screenshot" });

            if (cgl.gApi == CgContext.API_WEBGL) thePatch.resume();

            let url = null;

            const canvas = this._getTopmostCanvas(gui.corePatch().containerElement) || gui.canvasManager.currentCanvas();
            if (canvas) url = canvas.toDataURL();

            const finished =
                (error, re) =>
                {
                    if (error) this._log.warn("[screenshot save error]", error);

                    cgl.setSize(w, h + 1);
                    cgl.setSize(w, h);

                    thePatch.resume(); // must resume here for webgpu
                    gui.jobs().finish("screenshotsave");
                    if (gui.onSaveProject) gui.onSaveProject();
                    if (cb)cb();

                    this.finishAnimations();
                };

            if (url)
            {
                platform.talkerAPI.send(TalkerAPI.CMD_SAVE_PATCH_SCREENSHOT, { "screenshot": url }, finished);
            }
            else finished();

        }, 200);
    }

    /**
     * @param {HTMLElement} container
     * @returns {HTMLCanvasElement}
     */
    _getTopmostCanvas(container)
    {
        if (!container) return null;

        const canvases = container.querySelectorAll("canvas");
        let topmost = null;
        let topmostZ = -Infinity;
        for (let i = 0; i < canvases.length; i++)
        {
            const canvas = canvases[i];
            const style = window.getComputedStyle(canvas);
            const rect = canvas.getBoundingClientRect();
            if (style.display == "none" || style.visibility == "hidden" || parseFloat(style.opacity) == 0) continue;
            if (rect.width == 0 || rect.height == 0 || canvas.width == 0 || canvas.height == 0) continue;

            const z = parseInt(style.zIndex) || 0;
            if (z >= topmostZ)
            {
                topmost = canvas;
                topmostZ = z;
            }
        }
        return topmost;
    }

    /**
     * @param {string} title
     */
    createErrorReport(title)
    {

        /** @type {ErrorReport} */
        const report = {};
        report.title = title;
        if (gui && gui.project && gui.project())report.patchTitle = gui.project().name;

        const log = [];
        for (let i = logFilter.logs.length - 1; i >= 0; i--)
        {
            const l = logFilter.logs[i];
            let newLine = {
                "initiator": l.initiator,
                "errorStack": l.errorStack,
                "args": [],
                "level": l.level
            };

            log.push(newLine);

            for (let j = 0; j < l.args.length; j++)
            {
                const arg = l.args[j];
                let newArg = "";

                try
                {
                    newArg = structuredClone(arg);
                }
                catch (e)
                {
                    if (arg)
                    {
                        if (arg.constructor.name == "Op")
                        {
                            newArg = { "objName": arg.objName, "id": arg.id, "opId": arg.opId };
                        }
                        else if (arg.getSerialized)
                        {
                            newArg = arg.getSerialized();
                        }
                        else if (arg.serialize)
                        {
                            newArg = arg.serialize();
                        }
                        else
                        {
                            newArg = " unknown, could not serialize:" + arg.constructor.name;
                        }
                    }
                    else
                    {
                        this._log.log("no arg", e);
                    }
                }
                newLine.args.push(newArg);

                if (arg)
                {
                    if (arg.message)newLine.args.push("message: " + arg.message);
                    if (arg.error)
                    {
                        if (arg.error.message)
                            newLine.args.push("error message: " + arg.error.message);
                        else
                            newLine.args.push("error message str: " + JSON.stringify(arg.error));
                    }
                    if (arg.reason) newLine.args.push("reason: " + arg.reason.message);
                }
            }
        }

        report.log = log;

        let history = [];
        if (undo) history = undo.getCommands();
        history = history.slice(-10);

        report.time = Date.now();
        report.history = history;

        report.url = document.location.href;
        report.infoLanguage = navigator.language;

        report.cablesUrl = platform.getCablesUrl();
        report.platformVersion = platform.getCablesVersion();
        if (gui && gui.isRemoteClient) report.platformVersion += " REMOTE CLIENT";
        report.browserDescription = platform.description;

        if (gui && gui.project && gui.project()) report.projectId = gui.project()._id;
        if (gui && gui.user)
        {
            report.username = gui.user.username;
            report.userId = gui.user.id;
        }

        try
        {
            if (gui && gui.corePatch().cgl && gui.corePatch().cgl.gl)
            {
                const gl = gui.corePatch().cgl.gl;
                report.glRenderer = gl.getParameter(gl.VERSION);
            }
            else
            {
                report.glRenderer = "no cgl loaded";
            }
        }
        catch (e)
        {
            this._log.log(e);
        }

        return report;
    }

    /**
     * @param {ErrorReport} report
     */
    sendErrorReport(report, manualSend = true)
    {
        if (!manualSend && !userSettings.get(UserSettings.PREF_SEND_ERROR_REPORTS)) return;

        const doneCallback = (err, res) =>
        {
            if (manualSend)
            {
                const modalOptions = {
                    "title": "Thank you",
                    "showOkButton": true,
                    "text": "We will look into it"
                };
                new ModalDialog(modalOptions);
            }

            if (res && res.data && res.data.url)
                this._log.warn("sent error report: ", res.data.url);

            CABLES.lastError = null;
        };

        let sendReport = true;
        if (!manualSend)
        {
            if (this._lastErrorReport) sendReport = (performance.now() - this._lastErrorReport) > 2000;
        }

        if (!sendReport)
        {
            doneCallback();
        }
        else
        {
            this._lastErrorReport = performance.now();
            report.browserInfo = platformLib;
            report.buildInfo = CABLESUILOADER.buildInfo;
            try
            {
                const stringReport = JSON.stringify(report);
                if (stringReport.length > 10 * 1024 * 1024)
                {
                    this._log.warn("did not send error report - too big! " + Math.round(stringReport.length / 1024 / 1024) + " mb");
                    doneCallback();
                }
                else
                {
                    platform.talkerAPI.send(TalkerAPI.CMD_SEND_ERROR_REPORT, report, doneCallback);
                }
            }
            catch (e)
            {
                this._log.warn("did not send error report - failed to stringify", e.message);
                doneCallback();
            }

        }
    }

    makePatchSavable()
    {
        const ops = gui.corePatch().ops;
        const blueprintIds = [];

        for (let i = 0; i < ops.length; i++)
        {
            const op = ops[i];
            if (!op || !op.uiAttribs) continue;

            if (op.isSubPatchOp() && op.uiAttribs.blueprintSubpatch)
            {
                blueprintIds.push(op.uiAttribs.blueprintSubpatch);

                if (op.patchId && op.isInSubpatchop())
                {
                    blueprintIds.push(op.patchId.get());
                }
            }

            if (op.uiAttribs.title === utils.getShortOpName(op.objName)) delete op.uiAttribs.title;
        }

        let data = gui.corePatch().serialize({ "asObject": true });

        data.ops = data.ops || [];

        for (let i = 0; i < data.ops.length; i++)
        {
            if (data.ops[i].uiAttribs.commentOverwrite) delete data.ops[i].uiAttribs.commentOverwrite;
            if (data.ops[i].uiAttribs.hasOwnProperty("heatmapIntensity")) delete data.ops[i].uiAttribs.heatmapIntensity;
            if (data.ops[i].uiAttribs.error) delete data.ops[i].uiAttribs.error;
            if (data.ops[i].uiAttribs.warning) delete data.ops[i].uiAttribs.warning;
            if (data.ops[i].uiAttribs.hint) delete data.ops[i].uiAttribs.hint;
            if (data.ops[i].uiAttribs.uierrors) delete data.ops[i].uiAttribs.uierrors;
            if (data.ops[i].uiAttribs.extendTitle) delete data.ops[i].uiAttribs.extendTitle;
            if (data.ops[i].uiAttribs.loading) delete data.ops[i].uiAttribs.loading;
            if (data.ops[i].uiAttribs.history) delete data.ops[i].uiAttribs.history;

            if (data.ops[i].uiAttribs.hasOwnProperty("selected")) delete data.ops[i].uiAttribs.selected;
            if (data.ops[i].uiAttribs.subPatch == 0) delete data.ops[i].uiAttribs.subPatch;

            if (data.ops[i].uiAttribs.hasOwnProperty("fromNetwork")) delete data.ops[i].uiAttribs.fromNetwork;
        }

        // delete subpatch 2 ops
        let isu = data.ops.length;
        while (isu--)
            if (data.ops[isu].uiAttribs.blueprintSubpatch2 || (data.ops[isu].uiAttribs.subPatch && data.ops[isu].uiAttribs.subPatch.indexOf("bp2sub_") == 0))
                data.ops.splice(isu, 1);

        if (blueprintIds.length > 0)
        {
            let i = data.ops.length;
            // iterate backwards so we can splice
            while (i--)
            {
                const op = data.ops[i];
                if (op.uiAttribs && op.uiAttribs.subPatch && blueprintIds.includes(op.uiAttribs.subPatch))
                {
                    data.ops.splice(i, 1);
                }
            }
        }

        data.ui = {
            "viewBox": {},
            "renderer": {},
            "timeline": {}
        };

        data.ui.texPreview = gui.metaTexturePreviewer.serialize();
        data.ui.bookmarks = gui.bookmarks.getBookmarks();

        gui.patchView.serialize(data.ui);
        gui.patchParamPanel.serialize(data.ui);

        data.ui.renderer.w = Math.max(0, gui.rendererWidth);
        data.ui.renderer.h = Math.max(0, gui.rendererHeight);
        data.ui.renderer.s = Math.abs(gui.corePatch().cgl.canvasScale) || 1;

        if (gui.glTimeline)data.ui.timeline = gui.glTimeline.savePatchData();
        return data;
    }
}
