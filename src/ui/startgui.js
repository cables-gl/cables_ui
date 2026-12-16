import { ele, HandlebarsHelper, TalkerAPI } from "cables-shared-client";
import { Patch } from "cables";
import ServerOps from "./api/opsserver.js";
import NoPatchEditor from "./components/nopatcheditor.js";
import Gui from "./gui.js";
import HtmlInspector from "./elements/canvasoverlays/htmlinspect.js";
import ModalDialog from "./dialogs/modaldialog.js";
import ScConnection from "./socketcluster/sc_connection.js";
import { notifyError } from "./elements/notification.js";
import startIdleListeners from "./components/idlemode.js";
import GlGuiFull from "./glpatch/gluifull.js";
import { platform } from "./platform.js";
import { editorSession } from "./elements/tabpanel/editor_session.js";
import { UserSettings, userSettings } from "./components/usersettings.js";
import { GuiText } from "./text.js";
import { CmdUi } from "./commands/cmd_ui.js";
import AnalyzePatchTab from "./components/tabs/tab_analyze.js";
import undo from "./utils/undo.js";

/**
 * Starts the ui/editor.
 *
 * @param {*} cfg
 */
export default function startUi(cfg)
{
    if (window.logStartup) logStartup("Init UI");
    HandlebarsHelper.initHandleBarsHelper();

    const gui = new Gui(cfg);

    if (gui.isRemoteClient) new NoPatchEditor();
    else new GlGuiFull();

    incrementStartup();
    gui.serverOps = new ServerOps(cfg.patchId, () =>
    {
        gui.init();
        gui.checkIdle();
        gui.initCoreListeners();

        gui.corePatch().timer.setTime(0);
        gui.corePatch().timer.play();

        if (gui.patchView.patchRenderer && gui.patchView.patchRenderer.cgl && !gui.patchView.patchRenderer.cgl.gl)
        {
            new ModalDialog({ "title": "GL Error", "html": "Could not initialize webgl, or it crashed. Try to restart your browser, or try another one..." });
            return;
        }

        platform.talkerAPI.send(TalkerAPI.CMD_GET_PATCH_SUMMARY, {}, (err, summary) =>
        {
            if (err)
                console.log("error in summary", err);

            gui.bind(() =>
            {
                incrementStartup();
                // the patch loads only after the mcp server is listening, a client that reconnects during a long patch load waits instead of being refused
                autoStartMcpServer(() => { platform.initRouting(() =>
                {
                    if (!gui.project()) return;
                    incrementStartup();
                    gui.opSelect().prepare();
                    gui.setPatchSummary(summary.data);
                    userSettings.init();
                    incrementStartup();

                    gui.opSelect().reload();
                    gui.showWelcomeNotifications();
                    incrementStartup();
                    gui.showUiElements();
                    gui.setLayout();
                    gui.opSelect().prepare();
                    incrementStartup();
                    gui.opSelect().search();
                    gui.setElementBgPattern(ele.byId("cablescanvas"));

                    editorSession.open();

                    if (userSettings.get(Gui.PREF_AUDIO_MUTE)) CmdUi.muteAudio(false);

                    gui.setFontSize(userSettings.get(UserSettings.PREF_FONT_SIZE_OFF));

                    gui.on(Gui.EVENT_RESIZE_CANVASCONTAINER, () =>
                    {
                        if (gui.corePatch().cgl.canvas.width == 0 && gui.corePatch().cgl.canvas.height == 0)
                        {
                            let sizeStr = "";
                            sizeStr = gui.corePatch().config.containerElement.clientWidth + " x " + gui.corePatch().config.containerElement.clientHeight;
                            ele.byId("canvasInfoSize").innerHTML = sizeStr;
                        }
                    });

                    userSettings.on(UserSettings.EVENT_CHANGE, function (key, v)
                    {
                        if (key == "fontSizeOff") gui.setFontSize(v);

                        if (key == "bgpattern")
                        {
                            gui.setElementBgPattern(ele.byId("cablescanvas"));
                            gui.setElementBgPattern(ele.byId("bgpreview"));
                        }

                        if (key == "hideSizeBar") gui.setLayout();
                    });

                    gui.bindKeys();
                    ele.byId("maincomponents").style.display = "inline";

                    const socketClusterConfig = platform.getSocketclusterConfig();
                    if (!gui.socket && socketClusterConfig.enabled)
                    {
                        gui.socket = new ScConnection(socketClusterConfig);
                    }

                    startIdleListeners();

                    new HtmlInspector();

                    if (userSettings.get(UserSettings.PREF_OPEN_LOG_TAB) == true) CABLES.CMD.DEBUG.logConsole();

                    gui.maintabPanel.init();

                    gui.corePatch().logStartup("finished loading cables");

                    setTimeout(() =>
                    {
                        if (userSettings.get(UserSettings.PREF_FORCE_WEBGL1)) notifyError("Forcing WebGl v1 ");
                    }, 1000);

                    gui.patchView.checkPatchErrors();

                    const selectedOpIds = [];
                    const selected = gui.patchView.getSelectedOps();
                    for (let i = 0; i < selected.length; i++) selectedOpIds.push(selected[i].id);

                    let startSubPatch = Patch.DEFAULT_SUBPATCHID;
                    const savedSubPatch = gui.project()?.ui?.currentSubPatch;
                    if (savedSubPatch && gui.patchView.getSubPatchOuterOp(savedSubPatch)) startSubPatch = savedSubPatch;

                    gui.patchView.setCurrentSubPatch(startSubPatch, () =>
                    {
                        for (let i = 0; i < selectedOpIds.length; i++) gui.patchView.selectOpId(selectedOpIds[i]);
                    });

                    document.getElementById("loadingstatusLog").style.display = "none";

                    let projectId = gui.patchId;
                    if (gui.project())
                    {
                        projectId = gui.project().shortId || gui.project()._id;
                    }
                    new QRCode(document.getElementById("remote_view_qr"), {
                        "text": platform.getCablesUrl() + "/remote_client/" + projectId,
                        "width": 200,
                        "height": 200,
                        "colorDark": "#000000",
                        "colorLight": "#ffffff",
                        "correctLevel": QRCode.CorrectLevel.H
                    });

                    new QRCode(document.getElementById("patch_view_qr"), {
                        "text": platform.getCablesUrl() + "/p/" + projectId,
                        "width": 200,
                        "height": 200,
                        "colorDark": "#000000",
                        "colorLight": "#ffffff",
                        "correctLevel": QRCode.CorrectLevel.H
                    });

                    if (gui.user) gui.updateActivityFeedIcon(gui.user.activityFeed);

                    gui.emitEvent(Gui.EVENT_RESIZE_CANVASCONTAINER);

                    CABLES.UI.loaded = true;
                    CABLES.UI.loadedTime = performance.now();

                    gui.corePatch().clearSubPatchCache();
                    gui.patchView.highlightExamplePatchOps();

                    const selectedOps = gui.patchView.getSelectedOps();
                    if (selectedOps.length == 1) gui.opParams.show(selectedOps[0]);
                    else gui.patchParamPanel.show();

                    if (gui.serverOps.notFoundOps.length > 0) new AnalyzePatchTab();

                    gui.corePatch().loading.on("finishedAll", () =>
                    {
                        gui.corePatch().checkLinkTimeWarnings();
                    });

                    if (!userSettings.get(UserSettings.PREF_INTRO_COMPLETED))gui.introduction.showIntroduction();
                    setTimeout(() =>
                    {
                        gui.corePatch().checkLinkTimeWarnings();
                        gui.emitEvent(Gui.EVENT_UILOADED);

                    }, 100);
                }); });

            });
        });
    });

    gui.corePatch().logStartup("Init UI done");
}

/**
 * @param {Function} cb
 */
function autoStartMcpServer(cb)
{
    if (!platform.isElectron() || !userSettings.get(UserSettings.PREF_AUTOSTART_MCP)) return cb();

    const opName = "Ops.Team.Lasers.Mcp";
    gui.serverOps.loadOpDependencies(opName, () =>
    {
        undo.pause();
        try
        {
            const op = gui.corePatch().addOp(opName);
            if (op) gui.corePatch().deleteOp(op.id);
        }
        finally
        {
            undo.resume();
            cb();
        }
    });
}
