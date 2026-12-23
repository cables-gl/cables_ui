import { Logger, Events, ele, TalkerAPI } from "cables-shared-client";
import { Patch, Port, now } from "cables";
import { CgShader, initCGL } from "cables-corelibs";
import defaultTheme from "./defaulttheme.json";
import { platform } from "./platform.js";
import Bookmarks from "./components/bookmarks.js";
import Introduction from "./components/introduction.js";
import Jobs from "./components/jobs.js";
import OpHistory from "./components/ophistory.js";
import OpParampanel from "./components/opparampanel/op_parampanel.js";
import OpSelect from "./dialogs/opselect.js";
import BottomInfoAreaBar from "./elements/bottominfoareabar.js";
import TransformsOverlay from "./elements/canvasoverlays/transformsoverlay.js";
import MainTabPanel from "./elements/tabpanel/maintabpanel.js";
import TabPanel from "./elements/tabpanel/tabpanel.js";
import Tab from "./elements/tabpanel/tab.js";
import KeyBindingsManager from "./utils/keybindingsmanager.js";
import ModalDialog from "./dialogs/modaldialog.js";
import ModalPortValue from "./components/opparampanel/show_port_value_modal.js";
import gluiconfig from "./glpatch/gluiconfig.js";
import TexturePreviewer from "./components/texturepreviewer.js";
import OpDocs from "./components/opdocs.js";
import ModalError from "./dialogs/modalerror.js";
import MetaOpParams from "./components/tabs/meta_opparams.js";
import { getHandleBarHtml } from "./utils/handlebars.js";
import WatchArrayTab from "./components/tabs/tab_watcharray.js";
import Gizmo from "./elements/canvasoverlays/transformgizmo.js";
import { hideInfo, showInfo } from "./elements/tooltips.js";
import LongPressConnector from "./elements/longpressconnector.js";
import CanvasManager from "./components/canvas/canvasmanager.js";
import GuiRestrictions from "./components/guirestrictions.js";
import PatchPanel from "./components/patchpanel.js";
import SavedState from "./components/savedstate.js";
import ModalLoading from "./dialogs/modalloading.js";
import FileManagerEditor from "./components/filemanager_edit.js";
import { notify, notifyError } from "./elements/notification.js";
import LoggingTab from "./components/tabs/tab_logfilter.js";
import HtmlElementOverlay from "./elements/canvasoverlays/htmlelementoverlay.js";
import FileManager from "./components/filemanager.js";
import BottomTabPanel from "./elements/tabpanel/bottomtabpanel.js";
import LogTab from "./components/tabs/tab_log.js";
import UiProfiler from "./components/uiprofiler.js";
import FindTab from "./components/tabs/tab_find.js";
import initSplitPanes from "./elements/splitpane.js";
import undo from "./utils/undo.js";
import { ParamInputListeners } from "./components/opparampanel/params_helper.js";
import { contextMenu } from "./elements/contextmenu.js";
import { UserSettings, userSettings } from "./components/usersettings.js";
import ServerOps from "./api/opsserver.js";
import GlTimelineTab from "./components/tabs/tab_gltimeline.js";
import { GlTimeline } from "./gltimeline/gltimeline.js";
import { UiPatch } from "./core_extend_patch.js";
import PatchView from "./components/patchview.js";
import { CmdPatch } from "./commands/cmd_patch.js";
import { CmdRenderer } from "./commands/cmd_renderer.js";
import { CmdUi } from "./commands/cmd_ui.js";
import TestsTab from "./components/tabs/tab_tests.js";
import { TEST_SOURCES } from "./tests/testsources.js";
import { CmdTimeline } from "./commands/cmd_timeline.js";
import { GuiText } from "./text.js";
import { setUpTheme } from "./theme.js";
import defaultOps from "./defaultops.js";
import IconBar from "./elements/iconbar.js";
import { InputBindings } from "./inputbindings.js";
import TabInputBindings from "./components/tabs/tab_keybinds.js";
import { CmdDebug } from "./commands/cmd_debug.js";
import { isFocusOnEditor } from "./components/editor.js";
import { GradientEditor } from "./dialogs/canv_gradienteditor.js";
import { CommandPalette } from "./dialogs/commandpalette.js";
import { editorSession } from "./elements/tabpanel/editor_session.js";
import Profiler from "./components/tabs/tab_profiler.js";
import TabOpVersionDiff from "./components/tabs/tab_opversiondiff.js";
import TabDebugger from "./components/tabs/tab_debugger.js";
import OpWatchUiAttribs from "./components/tabs/tab_uiattribs.js";
import TabManageOp from "./components/tabs/tab_manage_op.js";
import { TabProfilerMemory } from "./components/tabs/tab_profiler_memory.js";
import ItemManager from "./components/tabs/tab_item_manager.js";
import TabThreeDebug from "./components/tabs/tab_threedebug.js";
import SpreadSheetTab from "./components/tabs/tab_spreadsheet.js";
import StandaloneExport from "./components/tabs/tab_standaloneexport.js";

/** @typedef {import("./theme.js").CablesTheme} CablesTheme */
/** @typedef {import("./api/opsserver.js").User} User */
/** @typedef {import("cables-shared-client").SerializedPatch} SerializedPatch */
/** @typedef {import("./elements/canvasoverlays/transformgizmo.js").GizmoParams} GizmoParams */

/**
 * @type {Gui}
 */
// eslint-disable-next-line import/no-mutable-exports
let gui = null;
export { gui };

/**
 * main singleton class for starting the editor
 */
export default class Gui extends Events
{

    static EVENT_UILOADED = "uiloaded";
    static EVENT_RESIZE = "resize";
    static EVENT_RESIZE_CANVASCONTAINER = "resizecanvas";
    static EVENT_MOUSEOVERPORT = "mouseOverPort";
    static EVENT_MOUSEOVERPORT_OUT = "mouseOverPortOut";

    static EVENT_OP_SELECTIONCHANGED = "opSelectChange";
    static EVENT_THEMECHANGED = "themeChanged";
    static EVENT_REFRESH_MANAGE_OP = "refreshManageOp";

    static RESTRICT_MODE_LOADING = 0;
    static RESTRICT_MODE_BLUEPRINT = 5;
    static RESTRICT_MODE_REMOTEVIEW = 10;
    static RESTRICT_MODE_FOLLOWER = 20;
    static RESTRICT_MODE_EXPLORER = 30;
    static RESTRICT_MODE_FULL = 40;

    static PREF_LAYOUT_EDITORWIDTH = "editorWidth";
    static PREF_LAYOUT_RIGHT_PANEL_WIDTH = "rightpanelWidth";
    static PREF_LAYOUT_BOTTOM_PANEL_HEIGHT = "bottomPanelHeight";
    static PREF_AUDIO_MUTE = "editorAudioMute";
    static TABSESSION_NAME_PATCHSETTINGS = "patchsettings";

    hasAnims = false;
    unload = false;
    defaultOps = defaultOps;

    /** @type {GlTimeline} */
    glTimeline = null;

    /** @type {GlTimelineTab} */
    glTimeLineTab = null;
    longLinkHover = false;

    /** @type {Gizmo[]} */
    #gizmos = [];
    #gizmoMode = Gizmo.MODE_TRANSLATE;

    #oldCanvasWidth = 0;
    #oldCanvasHeight = 0;
    #creatingLogTab = false;
    #oldRightPanelWidth = 300;

    /** @type {UiPatch} */
    #corePatch = null;

    /** @type {ServerOps} */
    serverOps = null;
    socket = null;
    canvasMagnifier = null;
    _timeoutPauseProfiler = null;
    _restrictionMode = Gui.RESTRICT_MODE_LOADING;

    _modalLoading = null;
    _modalLoadingCount = 0;
    a = [1, 2];

    /**
     * @param {object} cfg
     */
    constructor(cfg)
    {
        super();

        // this needs to be called here, to make sure listeners to attach
        // cgl on patch-creation are also called when/if webpack treeshakes
        // cgl/index.js away since it's not directly used anywhere else
        initCGL();

        this.editorSessionId = cfg.editorSessionId;

        editorSession.addListener(Gui.TABSESSION_NAME_PATCHSETTINGS, () => { this.showSettings(); });
        editorSession.addListener(CmdUi.TABSESSION_NAME_BUILDINFO, () => { CmdUi.showBuildInfo(); });
        for (const sourceName in TEST_SOURCES)
            editorSession.addListener(TEST_SOURCES[sourceName].sessionName, (name, data) => { new TestsTab(this.mainTabs, { ...data, "source": sourceName }); });
        editorSession.addListener(Profiler.TABSESSION_NAME, () => { new Profiler(this.mainTabs); });
        editorSession.addListener(TabProfilerMemory.NAME, () => { new TabProfilerMemory(this.mainTabs); });
        editorSession.addListener(TabDebugger.TABSESSION_NAME, () => { new TabDebugger(this.mainTabs); });
        editorSession.addListener(TabThreeDebug.TABSESSION_NAME, () => { new TabThreeDebug(this.mainTabs); });
        editorSession.addListener(OpWatchUiAttribs.TABSESSION_NAME, () => { new OpWatchUiAttribs(this.mainTabs); });
        editorSession.addListener(TabInputBindings.TABSESSION_NAME, () => { new TabInputBindings(this.mainTabs); });
        editorSession.addListener(TabManageOp.TABSESSION_NAME, (name) => { new TabManageOp(this.mainTabs, name); });
        editorSession.addListener(TabOpVersionDiff.TABSESSION_NAME, (name, data) => { new TabOpVersionDiff(this.mainTabs, data.opname || name, data.attachmentName); });
        editorSession.addListener(FindTab.TABSESSION_NAME, (name, data) => { this.find(data.search); });
        editorSession.addListener(ItemManager.TABSESSION_NAME, () => { this.showFileManager(); });
        editorSession.addListener(SpreadSheetTab.TABSESSION_NAME, (name, data) =>
        {
            const op = this.corePatch().getOpById(data.opId);
            if (!op) return console.log("no spread op found..");
            new SpreadSheetTab(this.mainTabs, op.getPortByName(data.portname));
        });

        this._log = new Logger("gui");

        this.theme = /** @type {CablesTheme} */ (/** @type {unknown} */ (defaultTheme));

        /** @type {UserSettings} */
        this.userSettings = userSettings;
        this.uiProfiler = new UiProfiler();

        this.inputBindings = new InputBindings();
        this.canvasManager = new CanvasManager();
        this.keys = new KeyBindingsManager();
        this.opParams = new OpParampanel();
        this.opPortModal = new ModalPortValue();
        this.longPressConnector = new LongPressConnector();

        this.isRemoteClient = cfg.remoteClient;
        this._spaceBarStart = 0;

        this.rendererWidth = gluiconfig.rendererDefaultWidth;
        this.rendererHeight = gluiconfig.rendererDefaultHeight;
        this.showingtwoMetaPanel = true;

        this.patchParamPanel = new PatchPanel();

        this.editorWidth = this.userSettings.get(Gui.PREF_LAYOUT_EDITORWIDTH) || 350;
        this.rightPanelWidth = this.userSettings.get(Gui.PREF_LAYOUT_RIGHT_PANEL_WIDTH) || 450;
        // this.splitpaneRightPos = this.userSettings.get(Gui.PREF_LAYOUT_RIGHT_PANEL_WIDTH) || 450;

        this._cursor = "";
        this.restriction = new GuiRestrictions();

        if (!cfg) cfg = {};
        if (!cfg.usersettings) cfg.usersettings = { "settings": {} };

        let patchConfig = {
            "editorMode": true,
            "containerElement": ele.byId("cablescanvas"),
            "canvas":
            { // "forceWebGl1": cfg.usersettings.settings.forceWebGl1 === true || cfg.usersettings.settings.forceWebGl1 === "true",
                "alpha": true,
                "premultipliedAlpha": true
            },
            "variables": {}
        };
        if (cfg.patchConfig) patchConfig = Object.assign(patchConfig, cfg.patchConfig);

        /** @type {UiPatch} */
        // @ts-ignore
        this.#corePatch = CABLES.patch = new CABLES.Patch(patchConfig);
        this._patchLoadEndiD = this.#corePatch.on(Patch.EVENT_PATCHLOADEND,
            () =>
            {
                this.#corePatch.off(this._patchLoadEndiD);

                this.bookmarks.updateDynamicCommands();
                this.savedState.setSaved("patch load end", 0);

                this.corePatch().logStartup("Patch loaded");
            });

        this.on("libLoadError",
            (libName) =>
            {
                this.showLibLoadError(libName);
            });

        this.on("ShaderError",

            /**
             * @param {CgShader} shader
             */
            (shader) =>
            {
                if (this.userSettings.get(UserSettings.PREF_SHOW_ALL_SHADER_ERRORS))
                    CABLES.UI.showShaderError(shader);
            });

        /** @type {PatchView} */
        this.patchView = new PatchView(this.#corePatch);

        this.#corePatch.gui = this;

        this._jobs = new Jobs();
        this.cmdPalette = new CommandPalette();

        this.fileManager = null;
        this.fileManagerEditor = new FileManagerEditor();

        this._opselect = new OpSelect();
        this.introduction = new Introduction();
        this.transformOverlay = new TransformsOverlay();
        this.htmlEleOverlay = null;

        this.opDocs = new OpDocs();
        this.opHistory = new OpHistory();

        this.mainTabs = new TabPanel("maintabs");
        this.maintabPanel = new MainTabPanel(this.mainTabs);

        this.bottomTabs = new TabPanel("bottomtabs");
        this.bottomTabPanel = new BottomTabPanel(this.bottomTabs);

        this.chat = null;

        this.metaTabs = new TabPanel("metatabpanel");

        this.savedState = new SavedState();
        this.savedState.pause();
        this._savedStateChangesBlueprintSubPatches = [];

        this.metaTexturePreviewer = new TexturePreviewer();
        this.metaKeyframes = null;
        this.bookmarks = new Bookmarks();
        this.bottomInfoArea = new BottomInfoAreaBar();

        this.metaOpParams = new MetaOpParams(this.metaTabs);

        /** @type {User} */
        this.user = null;
        this.onSaveProject = null;
        this.lastNotIdle = now();

        this._oldShowingEditor = false;

        this._currentProject = null;

        this.currentModal = null;
        // @ts-ignore
        gui = window.gui = this;
    }

    get patchId()
    {
        return this.project().shortId;
    }

    project()
    {
        return this._currentProject;
    }

    /**
     * @param {SerializedPatch} p
     */
    setProject(p)
    {
        this._currentProject = p;
        this.setProjectName(p.name || "unknown");
        this.patchParamPanel.deserialize(p);
    }

    opSelect()
    {
        if (!this._opselect) this._opselect = new OpSelect();
        return this._opselect;
    }

    /** @returns {GlTimeline} */
    timeLine()
    {
        return this.glTimeline;
    }

    /** @deprecated */
    scene()
    {
        return this.#corePatch;
    }

    /**
     * @returns {UiPatch}
     */
    corePatch()
    {
        return this.#corePatch;
    }

    jobs()
    {
        return this._jobs;
    }

    get shouldDrawOverlay()
    {
        if (this.isRemoteClient) return false;
        if (!this.userSettings.get(UserSettings.PREF_OVERLAYS_SHOW)) return false;

        return true;
    }

    /**
     * @param {string} title
     */
    startModalLoading(title)
    {
        this._modalLoadingCount++;
        this._modalLoading = this._modalLoading || new ModalLoading(title);
        return this._modalLoading;
    }

    endModalLoading()
    {
        this._modalLoadingCount--;
        if (this._modalLoadingCount == 0 && this._modalLoading)
        {
            this._modalLoading.close();
            this._modalLoading = null;
        }
    }

    finishedLoading()
    {
        return CABLES.UI.loaded;
    }

    /**
     * @param {Number} idx
     * @param {string} opid
     * @param {String} subpatch
     */
    focusFindResult(idx, opid, subpatch)
    {
        this._find?.setClicked(idx);
        if (this.keys.shiftKey)
        {
            this.opParams.show(opid);
        }
        else
        {
            gui.patchView.gotoOp(opid);
            // this.patchView.unselectAllOps();
            // this.patchView.centerSelectOp(opid);
            // this.patchView.setCurrentSubPatch(subpatch, () =>
            // {
            //     // this.patchview
            //     this.opParams.show(opid);
            //     this.patchView.focusOpAnim(opid);
            //     this.patchView.patchRenderer.viewBox.centerSelectedOps();
            //     this.patchView.centerSelectOp(opid);
            // });
        }

        this.patchView.focus();
    }

    /**
     * @param {string} opid
     */
    hlFindResult(opid)
    {
        const op = this.corePatch().getOpById(opid);
        if (op)op.setUiAttrib({ "highlightedMore": true });
    }

    /**
     * @param {string} opid
     */
    hlUnFindResult(opid)
    {
        const op = this.corePatch().getOpById(opid);
        if (op)op.setUiAttrib({ "highlightedMore": false });
    }

    /**
     * @param {String} str
     */
    find(str = "")
    {
        if (this._find && this._find.isClosed()) this._find = null;

        if (str == undefined) return this._find;
        this.maintabPanel.show(true);

        if (!this._find) this._find = new FindTab(this.mainTabs, str);
        this._find.search(str);

        this.maintabPanel.show(true);
        this._find.focus();
    }

    texturePreview()
    {
        return this.metaTexturePreviewer;
    }

    showSaveWarning()
    {
        if (this.showGuestWarning()) return true;
        if (this.showBackupSaveWarning()) return true;
        return false;
    }

    showGuestWarning()
    {
        if (gui.isGuestEditor())
        {
            new ModalDialog({
                "warning": true,
                "title": "Demo Editor",
                "html": GuiText.guestHint + "<br/><br/><a href=\"" + platform.getCablesUrl() + "/signup\" target=\"_blank\" class=\"bluebutton\">Sign up</a> <a onclick=\"gui.pressedEscape();\" target=\"_blank\" class=\"cblbutton\">Close</a>"
            });
            return true;
        }
    }

    showBackupSaveWarning()
    {
        if (!platform.getPatchVersion()) return false;

        const html = "You are overwriting your original patch with a backup! Are you sure?<br/><br/>Saving will redirect back to the original patch.<br/><br/>" +
            "<a class=\"cblbutton\" onclick=\"gui.patchView.store.checkUpdatedSaveForce('');\"><span class=\"icon icon-save\"></span>Yes, save</a>&nbsp;&nbsp;" +
            "<a class=\"cblbutton\" onclick=\"CABLES.CMD.PATCH.saveAs();\"><span class=\"icon icon-save\"></span>No, save as a copy</a>&nbsp;&nbsp;" +
            "<a class=\"cblbutton\" onclick=\"gui.closeModal();\">Cancel</a>&nbsp;&nbsp;";

        new ModalDialog(
            {
                "title": "Saving Backup",
                "html": html
            });
        return true;
    }

    isGuestEditor()
    {
        return this.user && this.user.username == "guest";
    }

    getParamPanelEleId()
    {
        let eleId = "options";
        // if (!gui.showTwotaPanels()) eleId = "options_meta";
        return eleId;
    }

    isShowingModal()
    {
        return gui.currentModal != null;
    }

    closeModal()
    {
        if (gui.currentModal) gui.currentModal.close();
    }

    // showTwoMetaPanels()
    // {
    //     let r = true;
    //     if (this.rendererWidth < 1000) r = false;

    //     const haschanged = this.showingtwoMetaPanel != r;
    //     this.showingtwoMetaPanel = r;

    //     if (haschanged)
    //         this.metaOpParams.updateVisibility(r);

    //     console.log("showtwometa", r);
    //     return r;
    //     // return r;
    // }

    /**
     * @param {String} opid
     * @param {String} which
     */
    watchArray(opid, which)
    {
        const op = gui.corePatch().getOpById(opid);
        if (!op)
        {
            this._log.warn("opid not found:", opid);
            return;
        }
        const port = op.getPort(which);
        if (!port) this._log.warn("port not found:", which);

        new WatchArrayTab(gui.mainTabs, op, port, {});
        gui.maintabPanel.show(true);
    }

    pauseInteractionSplitpanes()
    {
        const iframes = ele.byQueryAll("iframe,canvas");
        for (let i = 0; i < iframes.length; i++) iframes[i].style["pointer-events"] = "none";
        this.patchView.pauseInteraction();
    }

    resumeInteractionSplitpanes()
    {
        const iframes = ele.byQueryAll("iframe,canvas");
        for (let i = 0; i < iframes.length; i++) iframes[i].style["pointer-events"] = "initial";
        this.patchView.resumeInteraction();
    }

    showBottomTabs()
    {
        if (this.#creatingLogTab) return;
        if (!this.logTab)
        {
            // creating the tab switches tabs, an error logged there would create the tab again endlessly
            this.#creatingLogTab = true;
            try { this.logTab = new LogTab(this.bottomTabs); }
            finally { this.#creatingLogTab = false; }
        }

        if (!this.bottomTabPanel.isVisible())
        {
            this.bottomTabPanel.show(true);
            gui.setLayout();
            gui.mainTabs.emitEvent("resize");
        }

    }

    hideBottomTabs()
    {
        this.bottomTabPanel.hide(true);

        gui.mainTabs.emitEvent("resize");
        gui.setLayout();
        gui.mainTabs.emitEvent("resize");
    }

    checkScroll()
    {
        if (document.body.scrollTop > 0)
        {
            document.body.scrollTo(0, 0);
        }

    }

    setLayout()
    {
        if (this.unload) return;
        this.pauseProfiling();
        // const wasFocussed = this.patchView.patchRenderer.isFocused;

        this.checkScroll();

        const perf = this.uiProfiler.start("gui.setlayout");
        let canvasScale = 1;
        this._elSplitterRight = this._elSplitterRight || ele.byId("splitterRightPanel");
        this._elSplitterRenderer = this._elSplitterRenderer || ele.byId("splitterRenderer");
        this._elSplitterBottom = this._elSplitterBottom || ele.byId("splitterBottomTabs");
        this._elSplitterMaintabs = this._elSplitterMaintabs || ele.byId("splitterMaintabs");

        this._elCanvasFlash = this._elCanvasFlash || ele.byId("canvasflash");
        this._elIconbarLeft = this._elIconbarLeft || ele.byId("iconbar_sidebar_left");

        this.patchView.updateBoundingRect();

        this._elPatch = this.patchView.element;
        this._elBgPreview = ele.byId("bgpreview");
        this._elBgPreviewButtonContainer = ele.byId("bgpreviewButtonsContainer");

        this._elOptions = this._elOptions || ele.byId("options");
        this._elMenubar = this._elMenubar || ele.byId("menubar");
        this._elInfoArea = this._elInfoArea || ele.byId("infoArea");
        this._elInfoAreaParam = this._elInfoAreaParam || ele.byId("infoAreaParam");
        this._elProgressbar = this._elProgressbar || ele.byId("uploadprogresscontainer");

        this._elGlCanvasDom = this.canvasManager.currentCanvas() || ele.byId("glcanvas");

        this._elMaintab = this._elMaintab || ele.byId("maintabs");
        this._elEditor = this._elEditor || ele.byId("editor");
        this._elLibrary = this._elLibrary || ele.byId("library");
        this._elEditorMinimized = this._elEditorMinimized || ele.byId("editorminimized");
        this._elEditorMaximized = this._elEditorMaximized || ele.byId("editormaximized");

        this._elBreadcrumbNav = this._elBreadcrumbNav || ele.byId("breadcrumb_nav");

        this._elCablesCanvasContainer = this._elCablesCanvasContainer || ele.byId("cablescanvas");
        this._elGlUiPreviewLayer = this._elGlUiPreviewLayer || ele.byId("gluiPreviewLayer");

        this.canvasInfoUiHeight = 36;

        let patchHeight = window.innerHeight;

        // if (this.bottomTabPanel.isVisible()) patchHeight -= this.bottomTabPanel.getHeight();

        if (this.isRemoteClient)
        {
            this.canvasManager.mode = this.canvasManager.CANVASMODE_MAXIMIZED;
            this._elGlCanvasDom.classList.add("maximized");
            this.rendererWidth = 0;
        }

        if (this.isRemoteClient)
        {
            this._elMenubar.style.zIndex = 40;
            const lis = ele.byQueryAll("#menubar li");

            lis[0].setAttribute("onclick", "");
            for (let i = 1; i < lis.length; i++) lis[i].classList.add("hidden");
        }

        if (this.rendererWidth === undefined || this.rendererHeight === undefined)
        {
            this.rendererWidth = window.innerWidth * 0.4;
            this.rendererHeight = window.innerHeight * 0.25;
        }
        if (this.canvasManager.mode == this.canvasManager.CANVASMODE_MAXIMIZED)
        {
            this.rendererWidth = window.innerWidth;
            this.rendererHeight = window.innerHeight;
        }

        if (this.#corePatch.cgl && this.#corePatch.cgl.canvasScale) canvasScale = this.#corePatch.cgl.canvasScale;

        this.rendererWidthScaled = this.rendererWidth * canvasScale;// for command "scale canvas"
        this.rendererHeightScaled = this.rendererHeight * canvasScale;

        this.rendererWidth = Math.floor(this.rendererWidth);
        this.rendererHeight = Math.floor(this.rendererHeight);

        let editorWidth = this.editorWidth;
        if (!this.maintabPanel.isVisible())editorWidth = 0;
        if (editorWidth > window.innerWidth - this.rendererWidth)editorWidth = window.innerWidth - this.rendererWidth - 20;
        if (editorWidth > window.innerWidth - this.rightPanelWidth)editorWidth = window.innerWidth - this.rightPanelWidth - 20;

        let patchWidth = window.innerWidth;
        if (this.canvasManager.mode == this.canvasManager.CANVASMODE_PATCHBG)
        {
            patchWidth = window.innerWidth;
            this.rendererHeightScaled = 0;
        }
        if (this.canvasManager.mode == this.canvasManager.CANVASMODE_POPOUT) this.rendererHeightScaled = 0;

        const infoAreaHeight = this.bottomInfoArea.getHeight();
        const menubarHeight = 0;
        const optionsWidth = this.rightPanelWidth;

        patchHeight -= infoAreaHeight;

        const patchLeft = 0;

        if (this.maintabPanel.isVisible())
        {
            const editorbarHeight = 767;
            const editorHeight = patchHeight - editorbarHeight;

            this._elMaintab.style.left = "px";
            this._elMaintab.style.top = 0 + "px";
            this._elMaintab.style.height = (editorHeight - 2) + "px";
            this._elMaintab.style.width = editorWidth + "px";

            this._elSplitterMaintabs.style.display = "block";
            this._elSplitterMaintabs.style.left = editorWidth + "px";
            this._elSplitterMaintabs.style.height = patchHeight + 2 + "px";
            this._elSplitterMaintabs.style.width = 5 + "px";
            this._elSplitterMaintabs.style.top = menubarHeight + "px";

            this._elEditorMinimized.style.display = "none";
            this._elEditorMinimized.style.left = 0 + "px";

            this._elEditorMaximized.style.display = "block";
            this._elEditorMaximized.style.left = editorWidth + 5 + "px";

            this._elBreadcrumbNav.style.left = editorWidth + 15 + "px";

            gui.mainTabs.updateSize();
        }
        else
        {
            this._elEditorMaximized.style.display = "none";

            if (this.mainTabs.getNumTabs() > 0) this._elEditorMinimized.style.display = "block";
            else this._elEditorMinimized.style.display = "none";

            this._elSplitterMaintabs.style.display = "none";

            this._elBreadcrumbNav.style.left = 15 + "px";
        }

        // menu bar top
        let menupos = 0;
        const minmaxButtonSize = 35;
        if (this.maintabPanel.isVisible()) menupos += editorWidth;
        if (this.mainTabs.getNumTabs() > 0) menupos += minmaxButtonSize;
        this._elMenubar.style.left = menupos + 10 + "px";
        const rMenuBar = this._elMenubar.getBoundingClientRect();
        const mpMenuBar = ele.byId("multiplayerbar");
        if (mpMenuBar) mpMenuBar.style.left = rMenuBar.x + rMenuBar.width + 10 + "px";

        this._elProgressbar.style.left = menupos + 10 + 8 + "px";
        this._elProgressbar.style.top = rMenuBar.y + rMenuBar.height - 5 + "px";

        this._elBreadcrumbNav.style.left = menupos + 5 + "px";
        this._elBreadcrumbNav.style.top = 60 + "px";

        if (this.rendererWidth < 100) this.rendererWidth = 100;

        if (this.canvasManager.mode == this.canvasManager.CANVASMODE_FLOAT || this.canvasManager.mode == this.canvasManager.CANVASMODE_PATCHBG)
        {
            this._elSplitterRight.style.top = 0 + "px";
            this._elSplitterRight.style.height = (patchHeight) + "px";
        }
        else
        {
            this._elSplitterRight.style.top = (this.rendererHeight + this.canvasInfoUiHeight) + "px";
            this._elSplitterRight.style.height = (patchHeight + 2 - this.rendererHeight) + "px";
        }

        this._elSplitterRight.style.left = (window.innerWidth - this.rightPanelWidth - 4) + "px";
        this._elSplitterRenderer.style.top = this.rendererHeightScaled + "px";
        this._elSplitterRenderer.style.width = this.rendererWidthScaled + "px";

        this.patchView.setSize(patchLeft, menubarHeight, patchWidth, patchHeight);

        this._elPatch.style.height = patchHeight + "px";
        this._elPatch.style.width = patchWidth + "px";
        this._elPatch.style.top = 0 + "px";
        this._elPatch.style.left = patchLeft + "px";

        const elRestriction = ele.byId("restriction_container");
        if (elRestriction)
        {
            const fieldLeft = this.getLeftPanelsMaxWidth();
            const fieldWidth = patchWidth - fieldLeft - this.rightPanelWidth;
            elRestriction.style.left = fieldLeft + fieldWidth / 2 + "px";
            elRestriction.style.top = "auto";
            elRestriction.style.bottom = infoAreaHeight + this.getBottomPanelHeight() + 40 + "px";
        }

        this._elLibrary.style.left = 0 + "px";
        this._elLibrary.style.width = window.innerWidth - this.rendererWidthScaled + "px";
        this._elLibrary.style.bottom = 0;

        this._elIconbarTimeline = this._elIconbarTimeline || ele.byId("iconbar_sidebar_timeline");
        if (this._elIconbarTimeline)
        {
            this._elIconbarTimeline.style.left = (patchWidth / 2) + "px";
            this._elIconbarTimeline.style.bottom = 10 + infoAreaHeight + "px";
            if (!this.hasAnims) this._elIconbarTimeline.style.display = "none";
            else this._elIconbarTimeline.style.display = "inline-block";
        }

        this._elIconbarBottom = this._elIconbarBottom || ele.byId("iconbar_sidebar_bottom");
        if (this._elIconbarBottom)
        {
            this._elIconbarBottom.style.right = this.rightPanelWidth + 20 + "px";
            this._elIconbarBottom.style.bottom = 10 + infoAreaHeight + "px";
        }

        if (this._elIconbarLeft)
        {
            if (this.userSettings.get(UserSettings.PREF_HIDE_SIZE_BAR))
            {
                this._elIconbarLeft.style.display = "none";
            }
            else
            {
                this._elIconbarLeft.style.display = "block";
                this._elIconbarLeft.style.bottom = 10 + infoAreaHeight + "px";

                if (this.maintabPanel.isVisible()) this._elIconbarLeft.style.left = editorWidth + 20 + "px";
                else this._elIconbarLeft.style.left = 10 + "px";
            }
        }

        let metaWidth = this.rightPanelWidth - optionsWidth;

        this._elOptions.style.right = 0 + "px";

        if (this.canvasManager.mode == this.canvasManager.CANVASMODE_FLOAT)
        {
            this._elOptions.style.top = (0) + "px";
            this._elOptions.style.height = window.innerHeight - this.bottomTabPanel.getHeight() + "px";
        }
        else
        {
            this._elOptions.style.top = (this.rendererHeightScaled + this.canvasInfoUiHeight) + "px";
            this._elOptions.style.height = window.innerHeight - this.bottomTabPanel.getHeight() - this.rendererHeightScaled + "px";
        }

        this._elOptions.style.width = (optionsWidth + 1) + "px";
        this._elOptions.style.display = "block";

        const elCanvasIcons = ele.byId("canvasicons");
        elCanvasIcons.style.height = this.canvasInfoUiHeight + "px";
        elCanvasIcons.style.width = (this.rendererWidth * canvasScale) + "px";

        if (this.canvasManager.mode == this.canvasManager.CANVASMODE_FLOAT)
        {
            elCanvasIcons.style.right = optionsWidth + "px";
            this._elSplitterRenderer.style.right = optionsWidth + "px";
        }
        else if (this.canvasManager.mode == this.canvasManager.CANVASMODE_PATCHBG)
        {
            elCanvasIcons.style.width = optionsWidth + "px";
        }
        else
        {
            this._elSplitterRenderer.style.right = 0 + "px";
            elCanvasIcons.style.right = (0) + "px";
        }

        const widthResizeIcon = 30;

        let canvasIconBarWidth = this.rendererWidth - widthResizeIcon - 10;
        if (this.canvasManager.mode == this.canvasManager.CANVASMODE_PATCHBG)
        {
            canvasIconBarWidth = optionsWidth;
        }
        ele.byId("canvasIconBar").style.width = canvasIconBarWidth + "px";

        let top = 0;
        if (this.canvasManager.mode == this.canvasManager.CANVASMODE_PATCHBG) top = 0;
        else top = this.rendererHeightScaled + 1;
        elCanvasIcons.style.top = top + "px";

        this._elMenubar.style.top = 0 + "px";

        if (!this.bottomInfoArea.showing) this._elInfoArea.style.height = 0 + "px";
        else this._elInfoArea.style.height = infoAreaHeight + "px";

        this._elInfoAreaParam.style.right = "0px";
        this._elInfoAreaParam.style.width = this.rightPanelWidth + "px";

        ele.byId("maintabs").style.top = menubarHeight + "px";
        ele.byId("maintabs").style.height = (window.innerHeight - menubarHeight - infoAreaHeight - this.bottomTabPanel.getHeight()) + "px";

        if (this.bottomTabPanel.isVisible())
        {
            this._elSplitterBottom.style.display = "block";
            this._elSplitterBottom.style.width = patchWidth + "px";
            this._elSplitterBottom.style.bottom = (infoAreaHeight + this.bottomTabPanel.getHeight()) + "px";

            this._eleBottomTabs = ele.byId("bottomtabs");
            this._eleBottomTabs.style.width = patchWidth + "px";
            this._eleBottomTabs.style.bottom = infoAreaHeight + "px";
            this._eleBottomTabs.style.height = this.bottomTabPanel.getHeight() + "px";
            this._eleBottomTabs.style.left = 0 + "px";

            this.bottomTabs.updateSize();
        }

        const tabPanelTop = ele.byQuery("#maintabs .tabpanel");
        let tabPanelTopHeight = 0;
        if (tabPanelTop) tabPanelTopHeight = tabPanelTop.getBoundingClientRect().height;

        ele.byQuery("#maintabs .contentcontainer").style.height = window.innerHeight - menubarHeight - infoAreaHeight - this.bottomTabPanel.getHeight() - tabPanelTopHeight + "px";

        let metaTabPanelTabsHeight = 0;
        const metaTabPanelTabs = ele.byQuery("#metatabpanel .tabpanel");
        if (metaTabPanelTabs) metaTabPanelTabsHeight = metaTabPanelTabs.getBoundingClientRect().height;

        ele.byQuery("#metatabpanel .contentcontainer").style.height = window.innerHeight - this.rendererHeightScaled - infoAreaHeight - metaTabPanelTabsHeight - tabPanelTopHeight - menubarHeight - 1 + "px";

        let canvasContWidth = 0;
        let canvasContHeight = 0;
        let canvasContRightNum = 0;
        let canvasContRightStr = "";
        let canvasContTop = 0;

        if (this.canvasManager.mode == this.canvasManager.CANVASMODE_POPOUT)
        {
            this._elCablesCanvasContainer.style.left = 0 + "px";
            canvasContRightStr = "initial";
            this._elCablesCanvasContainer.style.top = "0px";
            this._elCablesCanvasContainer.style["z-index"] = 1;
        }
        else
        if (this.canvasManager.mode == this.canvasManager.CANVASMODE_MAXIMIZED)
        {
            this._elCablesCanvasContainer.style.left = 0 + "px";
            canvasContRightStr = "initial";

            canvasContWidth = window.innerWidth;
            canvasContHeight = window.innerHeight;
            this._elGlCanvasDom.style.width = canvasContWidth + "px";
            this._elGlCanvasDom.style.height = canvasContHeight + "px";

            this._elGlCanvasDom.setAttribute("width", window.innerWidth);
            this._elGlCanvasDom.setAttribute("height", window.innerHeight);

            this._elCablesCanvasContainer.style["z-index"] = 40;
        }
        else if (this.canvasManager.mode == this.canvasManager.CANVASMODE_PATCHBG)
        {
            const r = this._elPatch.getBoundingClientRect();

            this._elCablesCanvasContainer.style.left = 0 + "px";
            this._elCablesCanvasContainer.style.top = 0 + "px";

            canvasContWidth = r.width;
            canvasContHeight = r.height;
            canvasContRightStr = "initial";
            this.canvasManager.setSize(r.width, r.height);

            this._elCablesCanvasContainer.style["z-index"] = -1;
        }
        else if (this.canvasManager.mode == this.canvasManager.CANVASMODE_NORMAL)
        {
            this._elCablesCanvasContainer.style["z-index"] = 10;

            this.canvasManager.setSize(this.rendererWidth, this.rendererHeight);

            canvasContWidth = this.rendererWidth;
            canvasContHeight = this.rendererHeight;
            this._elCablesCanvasContainer.style.left = "initial";
            this._elCablesCanvasContainer.style["transform-origin"] = "top right";
            this._elCablesCanvasContainer.style.transform = "scale(" + canvasScale + ")";
        }
        else if (this.canvasManager.mode == this.canvasManager.CANVASMODE_FLOAT)
        {
            this._elCablesCanvasContainer.style["z-index"] = 10;

            this.canvasManager.setSize(this.rendererWidth, this.rendererHeight);

            canvasContWidth = this.rendererWidth;
            canvasContHeight = this.rendererHeight;
            canvasContRightNum = optionsWidth;

            this._elCablesCanvasContainer.style.left = "initial";
            this._elCablesCanvasContainer.style["transform-origin"] = "top right";
            this._elCablesCanvasContainer.style.transform = "scale(" + canvasScale + ")";
        }

        this._elCablesCanvasContainer.style.width = canvasContWidth + "px";
        this._elCablesCanvasContainer.style.height = canvasContHeight + "px";
        this._elCablesCanvasContainer.style.right = canvasContRightNum + "px";

        // flashing canvas overlay when saving
        this._elCanvasFlash.style.width = canvasContWidth + "px";
        this._elCanvasFlash.style.height = canvasContHeight + "px";
        this._elCanvasFlash.style.right = (canvasContRightStr || canvasContRightNum) + "px";
        this._elCanvasFlash.style.top = canvasContTop + "px";

        this._elBgPreview.style.right = (this.rendererWidthScaled + canvasContRightNum + 10) + "px";
        this._elBgPreview.style.top = (menubarHeight + 55) + "px";

        this._elBgPreviewButtonContainer.style.right = (this.rendererWidthScaled + canvasContRightNum) + "px";

        this.emitEvent("setLayout");

        if (this.corePatch().cgl) this.#corePatch.cgl.updateSize();
        if (document.activeElement == document.body) gui.patchView.focus();

        perf.finish();
    }

    getRightPanelsMaxWidth()
    {
        if (this.canvasManager.mode == this.canvasManager.CANVASMODE_FLOAT)
            return this.rightPanelWidth + this.rendererWidth;

        return Math.max(this.rightPanelWidth, this.rendererWidth);

    }

    getLeftPanelsMaxWidth()
    {
        if (this.maintabPanel.isVisible()) return this.editorWidth;
        else return 0;
    }

    getBottomPanelHeight()
    {
        if (this.bottomTabPanel.isVisible()) return this.bottomTabPanel.getHeight();
        else return 0;
    }

    getTopPanelHeight()
    {
        if (this.canvasManager.mode == this.canvasManager.CANVASMODE_FLOAT) return this.rendererHeight;
        else return 0;
    }

    // _switchCanvasSizeNormal()
    // {
    //     if (this.canvasManager.mode != this.canvasManager.CANVASMODE_NORMAL)
    //         this.canvasManager.mode = this.canvasManager.CANVASMODE_NORMAL;

    //     this.rendererWidth = this._oldCanvasWidth;
    //     this.rendererHeight = this._oldCanvasHeight;
    // }

    setCanvasPatchBg()
    {
        this.#oldCanvasWidth = this.rendererWidth;
        this.#oldCanvasHeight = this.rendererHeight;

        if (this.canvasManager.mode != this.canvasManager.CANVASMODE_PATCHBG)
            this.canvasManager.mode = this.canvasManager.CANVASMODE_PATCHBG;

        this.rightPanelWidth = this.#oldCanvasWidth;

        ele.byId("canvasPatchBg").classList.add("icon-highlight");
    }

    toggleMaximized()
    {
        if (this.canvasManager.mode == this.canvasManager.CANVASMODE_MAXIMIZED) this.cycleCanvasSize(this.canvasManager.CANVASMODE_NORMAL);
        else this.cycleCanvasSize(this.canvasManager.CANVASMODE_MAXIMIZED);
    }

    cycleCanvasSize(mode)
    {

        if (this.canvasManager.mode == this.canvasManager.CANVASMODE_NORMAL)
        {
            this.#oldRightPanelWidth = this.rightPanelWidth;
            this.#oldCanvasWidth = this.rendererWidth;
            this.#oldCanvasHeight = this.rendererHeight;
        }

        if (mode == undefined)
        {
            this.canvasManager.mode++;
            this.canvasManager.mode %= 3;
        }
        else
        {
            this.canvasManager.mode = mode;
        }

        if (this.canvasManager.mode == this.canvasManager.CANVASMODE_PATCHBG)
        {
            this.setCanvasPatchBg();
            ele.byId("canvasPatchBg").classList.add("icon-highlight");
        }
        else
            ele.byId("canvasPatchBg").classList.remove("icon-highlight");

        if (this.canvasManager.mode == this.canvasManager.CANVASMODE_MAXIMIZED)
        {
            this.patchView.patchRenderer.restoreSubPatchViewBox(this.patchView.getCurrentSubPatch());

            if (!this.notifiedFullscreen) notify("Press escape to exit maximized mode");
            this.notifiedFullscreen = true;
        }

        if (this.canvasManager.mode == this.canvasManager.CANVASMODE_NORMAL)
        {
            this.patchView.patchRenderer.storeSubPatchViewBox();
            this.rightPanelWidth = this.#oldRightPanelWidth;
            this.rendererWidth = this.#oldCanvasWidth;
            this.rendererHeight = this.#oldCanvasHeight;
        }

        if (this.canvasManager.getCanvasUiBar())
            this.canvasManager.getCanvasUiBar().showCanvasModal(false);

        this.setLayout();
    }

    isShowingTiming()
    {
        return this.hasAnims;
    }

    showTiming()
    {
        this.bottomTabPanel.show(true);
        this.setLayout();
    }

    /**
     * @param {boolean} show
     */
    showLoadingProgress(show)
    {
        if (this.unload) return;
        if (show)
        {
            ele.byId("nav-logo_idle").classList.add("logoFadeout");
            ele.byId("nav-logo_idle").classList.remove("logoFadein");
            ele.byId("nav-loading").classList.remove("hidden");
        }
        else
        {
            setTimeout(() =>
            {
                ele.byId("nav-logo_idle").classList.remove("logoFadeout");
                ele.byId("nav-logo_idle").classList.add("logoFadein");
                ele.byId("nav-loading").classList.add("hidden");
            }, 250);
        }
    }

    /**
     * @param {Object} data
     */
    updateActivityFeedIcon(data)
    {
        if (!data) return;
        const feedIcon = ele.byId("nav-item-activity");
        if (feedIcon)
        {
            const actionable = feedIcon.querySelector(".dot");
            if (data.action_required)
            {
                ele.show(feedIcon);
                ele.show(actionable);
            }
            else
            {
                ele.hide(feedIcon);
                ele.hide(actionable);
            }
        }
    }

    hideTiming()
    {
        this._showTiming = false;
        ele.hide(ele.byId("timing"));
        gui.setLayout();
    }

    hideTimeline()
    {
        if (this.glTimeLineTab) this.glTimeLineTab.close();
    }

    showTimeline()
    {
        if (this.glTimeLineTab) this.glTimeLineTab.activate();
        else this.glTimeLineTab = new GlTimelineTab(gui.bottomTabs);
    }

    toggleTimeline()
    {
        if (this.glTimeline) this.glTimeline.toggle();
        else this.glTimeLineTab = new GlTimelineTab(gui.bottomTabs);
    }

    refreshFileManager()
    {
        if (this.fileManager) this.fileManager.refresh();
        else this.showFileManager(null, true);
    }

    savingTitleAnimEnd()
    {
        const elePatchName = ele.byId("patchname");
        elePatchName.classList.remove("blinking");

        if (elePatchName.dataset.patchname != "undefined")
            setTimeout(() =>
            {
                elePatchName.innerHTML = elePatchName.dataset.patchname;
            }, 200);
    }

    /**
     * @param {string} title
     */
    savingTitleAnimStart(title)
    {
        document.getElementById("patchname").innerHTML = title;
        document.getElementById("patchname").classList.add("blinking");
    }

    /**
     * @param {Function} cb
     * @param {boolean} userInteraction
     * @returns {FileManager}
     */
    getFileManager(cb, userInteraction)
    {
        if (!this.fileManager) this.fileManager = new FileManager(cb, userInteraction);
        return this.fileManager;
    }

    showLogging()
    {
        new LoggingTab(gui.mainTabs);
        gui.maintabPanel.show(true);
    }

    /**
     * @param {Function} cb
     * @param {boolean} userInteraction
     */
    showFileManager(cb = null, userInteraction = false)
    {
        this.getFileManager(cb, userInteraction);

        this.fileManager.show(userInteraction);
        gui.mainTabs.activateTabByName("Files");

        if (cb) cb();
    }

    /**
     * @param {string} name
     */
    setProjectName(name)
    {
        if (name && name !== "undefined")
        {
            ele.byId("patchname").innerHTML = name;
            ele.byId("patchname").dataset.patchname = name;
            gui.corePatch().name = name;
            if (this._currentProject) this._currentProject.name = name;
        }
    }

    getPatchSummary()
    {
        if (!this._currentProject) return null;
        return this._currentProject.summary;
    }

    /**
     * @param {Object} projectSummary
     */
    setPatchSummary(projectSummary)
    {
        this._currentProject.summary = projectSummary;
    }

    /**
     * refetch the patch summary (description, licence, visibility, ...) via talkerapi and refresh the patch panel
     */
    updatePatchSummary()
    {
        platform.talkerAPI.send(TalkerAPI.CMD_GET_PATCH_SUMMARY, {}, (err, summary) =>
        {
            if (err || !summary || !summary.data || !this._currentProject) return;
            this.setPatchSummary(summary.data);

            const title = summary.data.title;
            if (title)
            {
                this.setProjectName(title);
                // have the title of the patch-editor iframe updated
                platform.talkerAPI.send(TalkerAPI.CMD_UPDATE_PATCH_NAME, { "name": title });
            }
            this.patchParamPanel.show(true);
        });
    }

    createProject()
    {
        if (platform.isElectron())
        {

            platform.talkerAPI.send(TalkerAPI.CMD_CREATE_NEW_PATCH, { "name": "New patch" });
            return;
        }
        if (gui.showGuestWarning()) return;

        const randomize = this.userSettings.get(UserSettings.PREF_RANDOMIZE_PATCH_NAME, true);
        let title = "Enter a name for your new project";
        if (randomize) title += ", leave empty for random name";
        new ModalDialog({
            "prompt": true,
            "title": "New Project",
            "text": title,
            "promptValue": randomize ? "" : "new project",
            "promptOk": (name) =>
            {
                if (randomize || name) platform.talkerAPI.send(TalkerAPI.CMD_CREATE_NEW_PATCH, { "name": name });
            }
        });
    }

    /* Goes through all nav items and replaces "mod" with the OS-dependent modifier key */
    replaceNavShortcuts()
    {
        let els = ele.byQueryAll(".shortcut");

        for (let i in els)
        {
            const newShortcut = this.bottomInfoArea.replaceShortcuts(els[i].innerHTML || "");
            if (els[i].innerHTML) els[i].innerHTML = newShortcut;
        }
    }

    /**
     * @param {string} selector
     */
    serializeForm(selector)
    {
        const json = {};
        Array.from(ele.byQuery(selector).elements).forEach((e) =>
        {
            json[e.getAttribute("name")] = e.value;
        });
        return json;
    }

    /**
     * @param {HTMLBaseElement} el
     */
    rendererContextMenu(el)
    {
        contextMenu.show(
            {
                "items":
                    [
                        {
                            "title": "Reset canvas size",
                            "func": CmdRenderer.resetSize
                        },
                        {
                            "title": "Set canvas size",
                            "func": CmdRenderer.changeSize
                        },
                        {
                            "title": "Set canvas scale",
                            "func": CmdRenderer.scaleCanvas
                        },
                        {
                            "title": "Canvas Magnifier",
                            "func": CmdRenderer.canvasMagnifier
                        },
                        {
                            "title": "Maximize Canvas",
                            "func": CmdRenderer.maximizeCanvas
                        },
                        {
                            "title": "Canvas As Patch Background",
                            "func": CmdUi.togglePatchBgRenderer
                        }
                    ]
            }, el);
    }

    /**
     * @param {HTMLElement} el
     */
    rendererAspectMenu(el)
    {
        contextMenu.show(
            {
                "items":
                    [
                        {
                            "title": "32:9",
                            "func": function () { CmdRenderer.aspect(32 / 9); }
                        },
                        {
                            "title": "21:9",
                            "func": function () { CmdRenderer.aspect(21 / 9); }
                        },
                        {
                            "title": "16:9",
                            "func": function () { CmdRenderer.aspect(16 / 9); }
                        },
                        {
                            "title": "16:10",
                            "func": function () { CmdRenderer.aspect(16 / 10); }
                        },
                        {
                            "title": "4:3",
                            "func": function () { CmdRenderer.aspect(4 / 3); }
                        },
                        {
                            "title": "5:4",
                            "func": function () { CmdRenderer.aspect(5 / 4); }
                        },
                        {
                            "title": "1:1",
                            "func": function () { CmdRenderer.aspect(1); }
                        },
                        {
                            "title": "1:2",
                            "func": function () { CmdRenderer.aspect(1 / 2); }
                        },
                        {
                            "title": "9:16",
                            "func": function () { CmdRenderer.aspect(9 / 16); }
                        }
                    ]
            }, el);
    }

    /**
     * @param {String} converterId
     * @param {String} projectId
     * @param {String} fileId
     * @param {String} converterName
     * @param fileName
     */
    showConverter(converterId, projectId, fileId, converterName, fileName = null)
    {
        const html = getHandleBarHtml(
            "params_convert", {
                "converterId": converterId,
                "converterName": converterName,
                "projectId": projectId,
                "fileId": fileId,
                "fileName": fileName
            });

        new ModalDialog({ "html": html });
    }

    /**
     * @param {String} _projectId
     * @param {String} fileId
     * @param {String} converterId
     */
    converterStart(_projectId, fileId, converterId)
    {
        ele.show(ele.byId("converterprogress"));
        ele.hide(ele.byId("converterform"));

        const json = {};
        const converterForm = ele.byId("converterform");
        if (converterForm)
        {
            converterForm.querySelectorAll("input,select,textarea").forEach((e) =>
            {
                let value = e.value;
                if (e.type === "checkbox")
                {
                    if (e.checked)
                    {
                        value = e.value || true;
                        if (value === "on") value = true;
                    }
                    else
                    {
                        value = false;
                    }
                }
                json[e.getAttribute("name")] = value;
            });
        }

        platform.talkerAPI.send(TalkerAPI.CMD_CONVERT_FILE,
            {
                "fileId": fileId,
                "converterId": converterId,
                "options": json
            },
            function (err, res)
            {
                ele.hide(ele.byId("converterprogress"));
                ele.show(ele.byId("converteroutput"));
                ele.show(ele.byId("converterClose"));

                if (err)
                {
                    const converterOutput = ele.byId("converteroutput");
                    if (err.msg === "OVER_QUOTA")
                    {
                        converterOutput.innerHTML = "You are over quota for this action. Increase your <a href=\"" + platform.getCablesUrl() + "/support\" target='_blank'>support level</a> to get more space!";
                    }
                    else
                    {
                        converterOutput.innerHTML = "Something went wrong while converting..." + (err.msg || "");
                    }
                }
                else
                {
                    let html = "";

                    if (res && res.info) html = res.info;
                    else html = "Finished!";

                    ele.byId("converterClose").classList.remove("hidden");
                    ele.byId("converteroutput").innerHTML = html;

                    FileManager.updatedFiles.push(fileId);
                }
                gui.refreshFileManager();
            });
    }

    /**
     * @param {Function} cb
     */
    bind(cb)
    {
        this.bottomInfoArea.on("changed", this.setLayout.bind(this));

        let lastTimeRecent = 0;
        const navCablesLogo = ele.byId("nav_logo_area");

        navCablesLogo.addEventListener("pointerenter", () =>
        {
            if (lastTimeRecent != 0 && performance.now() - lastTimeRecent < 30000) return;
            platform.talkerAPI.send(TalkerAPI.CMD_GET_RECENT_PATCHES, {}, (_err, r) =>
            {

                lastTimeRecent = performance.now();

                let str = "";
                str += "<li id=\"nav_support\" class=\"nav_support\" >❤️ &nbsp;Support cables</li>";
                str += "<li id=\"nav_help_forum\">Report Problems</li>";

                str += "<li class=\"divide\"></li>";

                if (platform.frontendOptions.showMyLinks)
                    str += "<li id=\"nav_mypatches\"><a target=\"_blank\" href=\"" + platform.getCablesUrl() + "/mypatches\">My Patches</a></li>";

                str += "<li id=\"nav_patch_new\">Create New Empty Patch</li>";

                if (platform.frontendOptions.showOpenPatch)
                {
                    let item = "<li><a onclick='CABLES.platform.talkerAPI.send(\"gotoPatch\");' class=\"mine\" target=\"_top\">Open Patch<span class='shortcut'><p><span class='key key_cmd'></span><code>o</code></p></span></a></li>";
                    str += this.bottomInfoArea.replaceShortcuts(item);
                }

                str += "<li class=\"divide\"></li>";

                if (r)
                    for (let i = 0; i < Math.min(5, r.length); i++)
                    {
                        const url = platform.getCablesUrl() + "/edit/" + r[i].shortId;
                        str += "<li><a href=\"" + url + "\" class=\"mine\" target=\"_top\">Open Patch " + r[i].name + "</a></li>";
                    }

                str += "<li class=\"divide\"></li>";

                str += "<li id=\"nav_cablesweb\"><a target=\"_blank\" href=\"" + platform.getCablesDocsUrl() + "/\">Open cables.gl</a></li>";
                if (platform.isElectron) str += "<li id=\"nav_close\">Quit</li>";
                ele.byId("nav_recentpatches").innerHTML = str;

                ele.byId("nav_patch_new").addEventListener("click", () => { CmdPatch.newPatch(); });
                ele.byId("nav_help_forum").addEventListener("click", () => { window.open("https://github.com/cables-gl/cables/issues", "_blank"); });
                ele.byId("nav_support").addEventListener("click", () => { window.open(platform.getCablesDocsUrl() + "/support", "_blank"); });

                if (platform.isElectron) ele.byId("nav_close").addEventListener("click", () => { window.close(); });

                if (this.user.isSupporter) ele.hide(ele.byId("nav_support"));
            });
        });

        ele.byId("nav_cmdplt").addEventListener("click", () => { gui.cmdPalette.show(); });
        ele.byId("nav_search").addEventListener("click", () => { gui.find(""); });

        ele.byId("nav_createBackup").addEventListener("click", () => { CmdPatch.createBackup(); });
        ele.byId("nav_viewBackups").addEventListener("click", () => { CmdPatch.showBackups(); });

        ele.byId("nav_userbindings").addEventListener("click", () => { new TabInputBindings(); });
        ele.byId("nav_preferences").addEventListener("click", () => { CmdUi.showPreferences(); });
        ele.byId("nav_viewProjectLink").addEventListener("click", (e) =>
        {
            e.preventDefault();
            const projectId = this._currentProject ? this._currentProject.shortId : null;
            if (projectId)
            {
                const url = platform.getCablesUrl() + "/p/" + projectId;
                const win = window.open(url, "_blank");
                win.focus();
            }
        });
        ele.byId("nav_remoteViewerLink").addEventListener("click", () => { CmdUi.openRemoteViewer(); });

        ele.byId("nav_patch_save").addEventListener("click", () => { CmdPatch.save(); });
        ele.byId("nav_patch_saveas").addEventListener("click", () => { CmdPatch.saveAs(); });
        ele.byId("nav_patch_export").addEventListener("click", () =>
        {
            if (platform.isElectron())
            {
                new StandaloneExport(this.mainTabs);
                this.maintabPanel.show(true);
            }
            else CmdPatch.export();
        });

        if (platform.frontendOptions.hasOpDirectories)
        {
            const opDirEle = ele.byId("nav_patch_add_opdir");
            if (opDirEle)
            {
                ele.show(opDirEle);
                opDirEle.addEventListener("click", () => { platform.openOpDirsTab(); });
            }
        }

        const uploadEle = ele.byId("nav_uploadfile");
        if (uploadEle)
        {
            uploadEle.addEventListener("click", CmdPatch.uploadFileDialog);
            if (!platform.frontendOptions.showAssetUpload) uploadEle.innerText = "Add file";
        }

        if (!platform.frontendOptions.showPatchSettings) ele.hide(ele.byId("nav_patch_settings"));
        if (!platform.frontendOptions.showPatchViewPage) ele.hide(ele.byId("nav_patch_page"));

        const exportLink = ele.byId("nav_patch_export");

        if (!platform.frontendOptions.showMyLinks) ele.hide(ele.byId("nav_mypatches"));

        if (!platform.frontendOptions.showPatchBackups)
        {
            ele.hide(ele.byId("nav_viewBackups"));
            ele.hide(ele.byId("nav_createBackup"));
        }

        if (platform.frontendOptions.showChangeLogLink) ele.byId("nav_changelog").addEventListener("click", () => { window.open(platform.getCablesDocsUrl() + "/changelog", "_blank"); });
        else ele.hide(ele.byId("nav_changelog"));

        if (platform.frontendOptions.showBuildInfoMenuLink) ele.byId("nav_buildinfo").addEventListener("click", () => { CmdUi.showBuildInfo(); });
        else ele.hide(ele.byId("nav_buildinfo"));

        // --- Help menu
        // Documentation

        ele.byId("nav_help_keys").addEventListener("click", () => { CmdUi.showKeys(); });
        ele.byId("nav_help_documentation").addEventListener("click", () => { window.open(platform.getCablesDocsUrl() + "/docs", "_blank"); });

        ele.byId("nav_help_tips").addEventListener("click", () => { CmdUi.showTips(); });

        // Introduction
        ele.byId("nav_help_introduction").addEventListener("click", () => { gui.introduction.showIntroduction(); });
        ele.byId("nav_help_video").addEventListener("click", () => { window.open("https://www.youtube.com/cablesgl", "_blank"); });

        ele.byId("nav_op_createOp").addEventListener("click", () => { gui.serverOps.createDialog(); });
        ele.byId("nav_op_patchOp").addEventListener("click", () =>
        {
            gui.patchView.unselectAllOps();
            CmdPatch.createSubPatchOp();
        });
        ele.byId("nav_filemanager").addEventListener("click", () => { gui.showFileManager(null, true); });

        ele.byId("nav_timeline").addEventListener("click", () =>
        {
            CmdTimeline.toggleTimeline();
        });

        ele.byId("nav_gpuprofiler").addEventListener("click", () => { CmdUi.profileGPU(); });
        ele.byId("nav_log").addEventListener("click", () => { CmdDebug.logConsole(); });

        ele.byId("nav_profiler").addEventListener("click", () => { CmdPatch.patchProfiler(); });
        ele.byId("nav_patchanalysis").addEventListener("click", () => { CmdPatch.analyze(); });
        ele.byId("nav_patchdebugger").addEventListener("click", () => { CmdPatch.patchDebugger(); });
        ele.byId("nav_keybindings").addEventListener("click", () => { CmdUi.keyBindings(); });

        if (!platform.isTrustedPatch())
        {
            ele.byId("nav_op_createOp").classList.add("nav-greyout");
            ele.byId("nav_op_patchOp").classList.add("nav-greyout");
            ele.byId("nav_uploadfile").classList.add("nav-greyout");

            ele.byId("nav_createBackup").classList.add("nav-greyout");
            ele.byId("nav_viewBackups").classList.add("nav-greyout");
            ele.byId("nav_patch_save").classList.add("nav-greyout");
        }
        else if (platform.patchIsBackup())
        {
            ele.hide(ele.byId("nav_createBackup"));
        }

        ele.byId("nav-item-activity").addEventListener("click", () =>
        {
            CmdUi.activityFeed();
        });

        // ele.byId("nav-item-bpReload").addEventListener("click", () => { CmdPatch.updateLocalChangedBlueprints(); });

        this.htmlEleOverlay = new HtmlElementOverlay();
        this.canvasManager.init();
        this.canvasManager.updateCanvasUi();
        cb();
    }

    onResize()
    {
        if (this.canvasManager.getCanvasUiBar()) this.canvasManager.getCanvasUiBar().showCanvasModal(false);
        this.canvasManager.blur();
        this.mainTabs.emitEvent("resize");
        this.setLayout();
        this.setLayout(); // yes, twice....
        gui.emitEvent(Gui.EVENT_RESIZE);

    }

    bindKeys()
    {
        if (gui.isRemoteClient) return;

        this.keys.key("Tab", "cycle tab", "down", null, { "altKey": true, "ignoreInput": false }, () =>
        {
            gui.maintabPanel.tabs.cycleActiveTab();
        });

        // opens editor for 1st string port found on an op with shift+e
        this.keys.key("e", "shift-e editor", "down", null, { "cmdCtrl": false, "shiftKey": true, "ignoreInput": true }, () =>
        {
            if (gui.patchView.getSelectedOps().length !== 1 || !gui.patchView.getSelectedOps()[0].portsIn.length) return;

            const selectedOp = gui.patchView.getSelectedOps();
            const selectedOpId = selectedOp[0].id;

            let port = null;

            for (let i = 0; i < selectedOp[0].portsIn.length; i++)
            {
                port = selectedOp[0].portsIn[i];
                if (port.uiAttribs && port.uiAttribs.editShortcut) break;
            }

            if (port && !port.isLinked())
            {
                if (port.uiAttribs.display === "editor")
                    ParamInputListeners.OpenParamStringEditor(selectedOpId, port.name, null, true);
                if (port.uiAttribs.display === "gradient")
                {
                    const portIdx = selectedOp[0].portsIn.indexOf(port);
                    const openerEle = document.querySelector("[id^=\"watchgradient_in_" + portIdx + "_\"]");
                    const editor = new GradientEditor(selectedOpId, port.name, { "openerEle": openerEle });
                    editor.show();
                }
            }
        });

        const getSettingKeys = (keybindName, defaultKey) =>
        {
            let val = defaultKey;
            const setting = String(this.userSettings.get(keybindName) || "");
            if (setting)
            {
                if (setting.indexOf(",") > 0)
                {
                    const keys = setting.split(",");
                    if (keys) keys.map((item) => { return item.trim(); });
                    val = keys;
                }
                else val = setting;
            }

            return val;
        };

        const esc = (e) =>
        {
            if (document.activeElement.getAttribute("contenteditable") == "true") return false;

            if (document.activeElement)
                if (gui.isShowingModal() ||
                    (
                        document.activeElement.tagName != "INPUT" &&
                        document.activeElement.tagName != "TEXTAREA"
                    ) ||
                    !document.activeElement.classList.contains("notIgnoreEscape"))
                {
                    this.pressedEscape(e);
                    this.patchView.focus();
                }
                else
                {
                    return false;
                }
        };

        this.keys.key(getSettingKeys("keybind_escape", "escape"), "Open \"Op Create\" dialog (or close current dialog)", "down", null, {}, esc);
        this.keys.key(getSettingKeys("keybind_escape", "escape"), "Open \"Op Create\" dialog (or close current dialog)", "down", null, { "shiftKey": true }, esc);

        this.keys.key("Escape", "Toggle Tab Area", "down", null, { "cmdCtrl": true }, () => { this.maintabPanel.toggle(true); this.setLayout(); });
        this.keys.key("b", "Toggle Tab Area", "down", null, { "cmdCtrl": true }, () => { this.maintabPanel.toggle(true); this.setLayout(); });

        this.keys.key("p", "Open Command Palette", "down", null, { "cmdCtrl": true }, () => { this.cmdPalette.show(); });
        this.keys.key("Enter", "", "down", null, { "cmdCtrl": false, "ignoreInput": true }, () =>
        {

            const elePromptOk = ele.byId(ModalDialog.MODAL_OK_BUTTON_ID);
            if (elePromptOk)
            {
                // elePromptOk.click();
                elePromptOk.dispatchEvent(new PointerEvent("pointerdown"));
            }

        });
        this.keys.key("Enter", "Cycle size of renderer between normal and Fullscreen", "down", null, { "cmdCtrl": true }, () => { this.cycleCanvasSize(); });
        this.keys.key("Enter", "Cycle patchfield visibility", "down", null, { "cmdCtrl": false, "shiftKey": true }, () =>
        {
            CmdUi.togglePatchBgPatchField();
        });

        this.keys.key("z", "undo", "down", null, { "ignoreInput": true, "cmdCtrl": true }, () => { undo.undo(); });
        this.keys.key("z", "redo", "down", null, { "ignoreInput": true, "cmdCtrl": true, "shiftKey": true }, () => { undo.redo(); });

        this.keys.key("u", "undo", "down", null, { "ignoreInput": true }, () => { undo.undo(); });
        this.keys.key("u", "redo", "down", null, { "ignoreInput": true, "shiftKey": true }, () => { undo.redo(); });

        this.keys.key(",", "Patch Settings", "down", null, { "ignoreInput": true, "cmdCtrl": true }, () => { CmdUi.settings(); });

        this.keys.key("f", "Find/Search in patch", "down", null, { "cmdCtrl": true }, (e) =>
        {
            if (!(isFocusOnEditor()) && !gui.isShowingModal()) CmdUi.showSearch();
            else e.dontPreventDefault = true;
        });

        const gizmoKeyOptions = { "contextMode": TransformsOverlay.KEY_CONTEXT_MODE, "displayGroup": "Gizmo, while hovering the canvas", "ignoreInput": true };
        this.keys.key("t", "Translate gizmo", "down", null, gizmoKeyOptions, () => { this.#setGizmoMode(Gizmo.MODE_TRANSLATE); });
        this.keys.key("r", "Rotate gizmo", "down", null, gizmoKeyOptions, () => { this.#setGizmoMode(Gizmo.MODE_ROTATE); });
        this.keys.key("s", "Scale gizmo", "down", null, gizmoKeyOptions, () => { this.#setGizmoMode(Gizmo.MODE_SCALE); });

        const canvasContainer = ele.byId("cablescanvas");
        const hasGizmo = () => { return !!this.transformOverlay.hoverId || this.#gizmos.some((g) => { return g && !g.hidden; }); };
        canvasContainer.addEventListener("pointerenter", () => { this.keys.setContextMode(TransformsOverlay.KEY_CONTEXT_MODE, hasGizmo); });
        canvasContainer.addEventListener("pointerleave", () => { this.keys.setContextMode(TransformsOverlay.KEY_CONTEXT_MODE, false); });

        this.keys.key("s", "Save patch as new patch", "down", null, { "cmdCtrl": true, "shiftKey": true }, () =>
        {
            CmdPatch.saveAs();
        });

        this.keys.key("s", "Save patch", "down", null, { "cmdCtrl": true }, () =>
        {
            gui.corePatch().checkExtensionOpPatchAssets();

            if ((isFocusOnEditor()) &&
                 gui.mainTabs.getSaveButton() &&
                 gui.maintabPanel.isVisible())
            {
                gui.mainTabs.getSaveButton().cb();
            }
            else
            {
                CmdPatch.save();
            }
        });

        this.keys.key(" ", "Play/Pause timeline", "down", null, { "ignoreInput": true }, () =>
        {
            if (document.activeElement.tagName == "BODY" || document.activeElement.tagName == "DIV") gui.toggleTimelinePlay();

            if (this._spaceBarStart === 0) this._spaceBarStart = Date.now();
        });
        gui.keys.key(" ", "Rewind and play Timeline", "down", null, { "cmdCtrl": true }, (_e) => { gui.corePatch().timer.setTime(0); gui.corePatch().timer.play(); });

        this.keys.key(" ", "Play/Pause timeline", "up", null, { "ignoreInput": true }, () =>
        {
            if (document.activeElement.tagName == "CANVAS")
            {
                const timeused = Date.now() - this._spaceBarStart;
                if (timeused < 250) gui.toggleTimelinePlay();
            }
            this._spaceBarStart = 0;
        });

        this.keys.key("o", "Toggle Overlays", "down", null, { "ignoreInput": true }, () =>
        {
            CmdUi.toggleOverlays();
        });
    }

    toggleTimelinePlay()
    {
        gui.corePatch().timer.togglePlay();

    }

    /**
     * @param {KeyboardEvent} e
     */
    pressedEscape(e)
    {
        const canvasBarUi = this.canvasManager.getCanvasUiBar();
        if (canvasBarUi) canvasBarUi.showCanvasModal(false);
        this.emitEvent("pressedEscape");

        if (this.fileManager) this.fileManager.setFilePort(null);

        if (e && (e.ctrlKey || e.altKey || e.metaKey)) return;

        if (gui.longPressConnector.isActive()) gui.longPressConnector.longPressCancel();
        else if (this.canvasMagnifier) this.canvasMagnifier = this.canvasMagnifier.close();
        else if (this.#corePatch.cgl && this.rendererWidth * this.#corePatch.cgl.canvasScale > window.innerWidth * 0.9)
        {
            if (this.canvasManager.mode == this.canvasManager.CANVASMODE_MAXIMIZED)
            {
                this.cycleCanvasSize();
            }
            else
            {
                this.rendererWidth = window.innerWidth * 0.4;
                this.rendererHeight = window.innerHeight * 0.25;
            }

            this._elGlCanvasDom.classList.remove("maximized");
            this.setLayout();
            if (canvasBarUi) canvasBarUi.showCanvasModal(true);
        }
        else if (CABLES.UI.suggestions)
        {
            CABLES.UI.suggestions.close();
            CABLES.UI.suggestions = null;
        }
        else if (gui.cmdPalette.isVisible()) gui.cmdPalette.close();
        else if (contextMenu.isVisible()) contextMenu.close();
        else if (gui.isShowingModal())
        {
            gui.closeModal();

            if (this.maintabPanel?.tabs?.getActiveTab()?.editor)
            {
                setTimeout(() =>
                {
                    this.maintabPanel?.tabs?.getActiveTab().editor.focus();
                }, 50); // why...
            }
        }
        else if (this._opselect.isOpen()) this._opselect.close();
        else if (this.maintabPanel.isVisible() && gui.userSettings.get(UserSettings.PREF_ESCAPE_CLOSETABS)) this.maintabPanel.hide();
        else
        {
            if (e)
            {
                CABLES.UI.OPSELECT.linkNewOpToPort =
                    CABLES.UI.OPSELECT.linkNewLink = null;
                gui.opSelect().show({
                    "subPatch": this.patchView.getCurrentSubPatch(),
                    "x": 0,
                    "y": 0,
                    "autoLinkCurrentOp": e.shiftKey
                });
            }
        }

        setTimeout(() =>
        {
            ele.forEachClass("tooltip", (/** @type {Element | HTMLElement} */ el) =>
            {
                ele.hide(el);
            });
        }, 50);
    }

    /**
     * @param {string} libName
     */
    showLibLoadError(libName)
    {
        iziToast.error({
            "position": "topRight",
            "theme": "dark",
            "title": "error",
            "message": "failed to load library: " + libName,
            "progressBar": false,
            "animateInside": false,
            "close": true,
            "timeout": false
        });
    }

    showUiElements()
    {
        this._log.logGui("&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;____&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;________&nbsp;&nbsp;___________&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;______&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;______");
        this._log.logGui("._(//&nbsp;&nbsp;&nbsp;/&nbsp;&nbsp;&nbsp;___)\\_&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;/(_\\___&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;/(___&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;/&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;/&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;/&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;/");
        this._log.logGui("|&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;_/___)\\&nbsp;_&nbsp;&nbsp;/&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;_&nbsp;&nbsp;/&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;/______)/&nbsp;&nbsp;&nbsp;&nbsp;_/(___&nbsp;/&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;/(_____..___&nbsp;");
        this._log.logGui("|_&nbsp;&nbsp;&nbsp;&nbsp;\\/&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;/&nbsp;_&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;/_/&nbsp;&nbsp;&nbsp;&nbsp;_/&nbsp;&nbsp;&nbsp;_//&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;/&nbsp;&nbsp;&nbsp;&nbsp;_)&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;/&nbsp;____&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;||&nbsp;&nbsp;//");
        this._log.logGui("&nbsp;/&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;_/&nbsp;&nbsp;/&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;/_\\&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;\\&nbsp;&nbsp;&nbsp;&nbsp;\\(&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;/&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;\\&nbsp;&nbsp;&nbsp;&nbsp;_/&nbsp;&nbsp;&nbsp;_&nbsp;/&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;_||_/&nbsp;&nbsp;");
        this._log.logGui("/___________)__/&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;__________\\____________\\______&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;\\\\/________)diP");
        this._log.logGui("-&nbsp;------------/________/------------------------------\\_______\\-------------&nbsp;-&nbsp;&nbsp;&nbsp;&nbsp;");

        this._log.logGui("");

        ele.show(ele.byId("mainContainer"));
        ele.show(ele.byId("cablescanvas"));

        ele.byId("menubar").classList.remove("hidden");

        if (this.userSettings.get(UserSettings.PREF_SHOW_UI_PERF) == true) CmdUi.profileUI();

        if (this.#corePatch.hasAnimatedPorts() && this.userSettings.get(GlTimeline.USERSETTING_TL_OPENED))CmdTimeline.openGlTimeline();

        this._elGlCanvasDom.addEventListener("pointerenter", () =>
        {
            gui.showInfo(GuiText.canvas);
        });

        this._elGlCanvasDom.addEventListener("pointerleave", () =>
        {
            hideInfo();
        });

        if (this.userSettings.get(UserSettings.PREF_PRESENTATIONMODE)) CmdUi.startPresentationMode();

        if (this.#corePatch.cgl && this.#corePatch.cgl.aborted)
        {
            new ModalDialog({
                "warning": true,
                "title": "no webgl",
                "html": "your browser does not support webgl"
            });
            return;
        }
        if (this.userSettings.get(UserSettings.PREF_OPEN_LOG_TAB) == true) this.showLogging();

        gui.transformOverlay.updateVisibility();

        this.iconBarLeft = new IconBar("sidebar_left");
        this.iconBarPatchNav = new IconBar("sidebar_bottom");
        this.iconBarTimeline = new IconBar("sidebar_timeline");

        if (this.getRestriction() != Gui.RESTRICT_MODE_REMOTEVIEW &&
            this.userSettings.get(UserSettings.PREF_SHOW_TIPPS) &&
            this.userSettings.get(UserSettings.PREF_INTRO_COMPLETED)) CmdUi.showTips();

        if (platform.frontendOptions.showWelcome && this.corePatch().ops.length == 0) CmdUi.welcomeTab(true);

        let ver = "";
        ver += platform.getCablesVersion();
        if (platform.isDevEnv()) ver += " (dev)";
        this._log.groupCollapsed("welcome to cables " + ver + "!");

        if (platform.getPatchVersion())
            gui.restriction.setMessage("backup", "This is a backup version, saving will overwrite the current version!");

        console.log("start up times:"); // eslint-disable-line no-console
        console.table(CABLESUILOADER.startup.log); // eslint-disable-line no-console
        console.groupEnd(); // eslint-disable-line no-console

        if (this.isRemoteClient) this._log.logGui("REMOTE CLIENT SESSION");

        this._log.logGui("browser: " + platformLib.description);

        const branches = {};

        const buildInfo = CABLESUILOADER.buildInfo;
        if (buildInfo.ui && buildInfo.ui.git)
        {
            const branch = buildInfo.ui.git.branch;
            if (!branches.hasOwnProperty(branch)) branches[branch] = [];
            branches[branch].push("ui");
            this._log.logGui("BuildInfo: [" + branch + "] UI buildmessage: " + buildInfo.ui.git.message);
        }

        if (buildInfo.core && buildInfo.core.git)
        {
            const branch = buildInfo.core.git.branch;
            if (!branches.hasOwnProperty(branch)) branches[branch] = [];
            branches[branch].push("core");
            this._log.logGui("BuildInfo: [" + branch + "] CORE buildmessage: " + buildInfo.core.git.message);
        }

        if (buildInfo.api && buildInfo.api.git)
        {
            const branch = buildInfo.api.git.branch;
            if (!branches.hasOwnProperty(branch)) branches[branch] = [];
            branches[branch].push("api");
            this._log.logGui("BuildInfo: [" + branch + "] API buildmessage: " + buildInfo.api.git.message);
        }

        if (buildInfo.shared && buildInfo.shared.git)
        {
            const branch = buildInfo.shared.git.branch;
            if (!branches.hasOwnProperty(branch)) branches[branch] = [];
            branches[branch].push("shared");
            this._log.logGui("BuildInfo: [" + branch + "] SHARED buildmessage: " + buildInfo.shared.git.message);
        }

        if (Object.keys(branches).length > 1)
        {
            let msg = "Diverting branches: ";
            let first = true;
            for (const branch in branches)
            {
                if (!first) msg += ", ";
                first = false;
                const repos = branches[branch].join(" and ");
                msg += repos + " on " + branch;
            }
            // this._log.error(msg);
            notifyError("git branches", msg);
        }

        gui.savedState.setSavedAll("showUiElements");
        gui.savedState.resume();

        gui.metaTabs.loadCurrentTabUsersettings();
        gui.patchView.focus();

        setTimeout(() =>
        {
            gui.setLayout();
            gui.mainTabs.emitEvent("resize");
        }, 100);

        setTimeout(() =>
        {
            ele.hide(ele.byId("loadingstatus"));
        }, 0);
    }

    showWelcomeNotifications()
    {
        if (!gui.isRemoteClient && platform.showGitBranchWarning) platform.showGitBranchWarning();
        if (!gui.isRemoteClient && platform.showBrowserWarning) platform.showBrowserWarning();
        if (!gui.isRemoteClient && platform.showStartupChangelog) platform.showStartupChangelog();
    }

    /**
     * @param {string} opname
     * @param {any} _html
     * @param {function} cb
     */
    getOpDoc(opname, _html, cb)
    {
        cb(this.opDocs.getHtml(opname));
    }

    showSettings()
    {
        window.onmessage = (e) =>
        {
            if (e.data && typeof e.data == "string")
            {
                const c = e.data.split(":");
                if (c.length > 1)
                {
                    if (c[0] == "projectsettings") this.updatePatchSummary();
                    if (c[0] == "notify") notify(c[1]);
                    if (c[0] == "notifyerror") notifyError(c[1]);
                    if (c[0] == "cmd" && c[1] == "saveproject") this.patchView.store.saveCurrentProject();
                }
            }
        };

        const url = platform.getCablesUrl() + "/patch/" + this.project().shortId + "/settings?iframe=true";
        const tab = gui.mainTabs.addIframeTab("Patch Settings", url, { "icon": "settings", "closable": true, "singleton": true, "gotoUrl": platform.getCablesUrl() + "/patch/" + this.project().shortId + "/settings" }, true);

        editorSession.rememberOpenEditor(Gui.TABSESSION_NAME_PATCHSETTINGS, Gui.TABSESSION_NAME_PATCHSETTINGS, {}, true);
        tab.on(Tab.EVENT_CLOSE, () =>
        {
            editorSession.remove(Gui.TABSESSION_NAME_PATCHSETTINGS, Gui.TABSESSION_NAME_PATCHSETTINGS);
            this.updatePatchSummary();
        });
    }

    /**
     * @param {string} [str]
     */
    setCursor(str)
    {
        if (!str) str = "auto";
        document.body.classList.remove("cursor_" + this._cursor);
        document.body.classList.add("cursor_" + str);
        this._cursor = str;
    }

    getSavedState()
    {
        return this.savedState.isSaved;
    }

    /**
     * switch the gizmo, selects the op of the hovered icon if needed
     *
     * @param {string} mode
     */
    #setGizmoMode(mode)
    {
        if (this.#gizmos.some((g) => { return g?.dragging; })) return;
        this.#gizmoMode = mode;

        const id = this.transformOverlay.hoverId;
        if (id && !this.corePatch().getOpById(id)?.isCurrentUiOp()) this.transformOverlay.select(id);
    }

    /**
     * @param {string[]} modes available modes of the op
     */
    cycleGizmoMode(modes)
    {
        const current = Math.max(0, modes.indexOf(this.#gizmoMode)); // translate is shown if the mode is not available
        this.#setGizmoMode(modes[(current + 1) % modes.length]);
    }

    /**
     * @param {GizmoParams|null} params
     * @param {number} [idx]
     */
    setTransformGizmo(params, idx)
    {
        if (params == null && idx === undefined)
        {
            for (let i = 0; i < this.#gizmos.length; i++) this.#gizmos[i]?.set(params);
            return;
        }

        idx = idx || 0;
        if (!this.#gizmos[idx]) this.#gizmos[idx] = new Gizmo(this.corePatch().cgl);

        if (!this.shouldDrawOverlay)
        {
            this.#gizmos[idx].set(null);
            return;
        }

        this.#gizmos[idx].set(params, this.#gizmoMode);
    }

    /**
     * @param {string} id
     * @param {number} x
     * @param {number} y
     * @param {number} z
     * @param {object} [options]
     * @param {string} [options.text] shown after the op name if the op has no comment, e.g. the name of a body
     * @param {string} [options.icon] icon name without "icon-" prefix, e.g. "lightbulb"
     * @param {boolean} [options.rotate] op passes rotation ports to setTransformGizmo
     * @param {boolean} [options.scale] op passes scale ports to setTransformGizmo
     */
    setTransform(id, x, y, z, options = {})
    {
        if (this.shouldDrawOverlay) this.transformOverlay.add(this.corePatch().cgl, id, x, y, z, options);
    }

    /**
     * @param {HTMLElement} el
     */
    setElementBgPattern(el)
    {
        if (!el) return;
        el.classList.remove("bgPatternDark");
        el.classList.remove("bgPatternBright");
        el.classList.remove("bgPatternBlack");
        el.classList.remove("bgPatternWhite");
        el.classList.remove("bgPatternRed");
        el.classList.remove("bgPatternGrey");
        el.classList.remove("bgPatternBlue");

        el.classList.add(this.userSettings.get(UserSettings.PREF_BGPATTERN) || "bgPatternDark");
    }

    notIdling()
    {
        this.lastNotIdle = now();
    }

    checkIdle()
    {
        const idling = (now() - this.lastNotIdle) / 1000;
        if (idling > 30 * 60)
        {
        }
        else
        {
            setTimeout(gui.checkIdle, 1000 * 60 * 2);
        }
    }

    setStateUnsaved()
    {
        this.savedState.setUnSaved("unknown", 0);
    }

    /**
     * @param {function} cb
     */
    reloadDocs(cb)
    {
        gui.opDocs.addCoreOpDocs();
        if (cb) cb();
    }

    pauseProfiling()
    {
        if (!this.#corePatch.cgl || !this.#corePatch.cgl.profileData) return;
        this.#corePatch.cgl.profileData.pause = true;

        clearTimeout(this._timeoutPauseProfiler);
        this._timeoutPauseProfiler = setTimeout(() =>
        {
            this.#corePatch.cgl.profileData.pause = false;
        }, 200);
    }

    /**
     * @param {number} r
     */
    hideElementsByRestriction(r)
    {
        if (r == Gui.RESTRICT_MODE_REMOTEVIEW)
        {
            ele.byId("undev").style.display = "none";
            ele.byId("infoAreaContainer").style.display = "none";
            ele.forEachClass("splitter", (el) =>
            {
                ele.hide(el);
            });
        }

        if (r < Gui.RESTRICT_MODE_FULL)
        {
            const optionsPanel = ele.byId("options");
            if (optionsPanel) optionsPanel.classList.add("readonly");

            const tabpanel = ele.byId("metatabpanel");
            if (tabpanel)
            {
                tabpanel.querySelectorAll(".tabcontent").forEach(
                    (tab) =>
                    {
                        tab.classList.add("readonly");
                        tab.inert = true;
                    });
            }
            const timeline = ele.byId("timing");
            if (timeline) timeline.classList.add("readonly");

            const tlIconBar = ele.byId("iconbar_sidebar_timeline");
            if (tlIconBar) ele.hide(tlIconBar);
        }
        else
        {
            const optionsPanel = ele.byId("options");
            if (optionsPanel)
            {
                optionsPanel.classList.remove("readonly");
            }
            const tabpanel = ele.byId("metatabpanel");
            if (tabpanel)
            {
                tabpanel.querySelectorAll(".tabcontent").forEach((tab) =>
                {
                    tab.classList.remove("readonly");
                    // @ts-ignore
                    tab.inert = false;
                });
            }
            const timeline = ele.byId("timing");
            if (timeline)
                timeline.classList.remove("readonly");

            const tlIconBar = ele.byId("iconbar_sidebar_timeline");
            if (tlIconBar) ele.show(tlIconBar);
        }

        if (this.iconBarLeft) this.iconBarLeft.setVisible(r > Gui.RESTRICT_MODE_FOLLOWER);
        if (this.iconBarPatchNav) this.iconBarPatchNav.setVisible(r > Gui.RESTRICT_MODE_FOLLOWER);
        if (this.bottomInfoArea) this.bottomInfoArea.setVisible(r > Gui.RESTRICT_MODE_FOLLOWER);
    }

    /**
     * @param {CablesTheme} theme
     */
    setTheme(theme)
    {
        setUpTheme(theme);
    }

    init()
    {

        this.setTheme(/** @type {CablesTheme} */ (/** @type {unknown} */ (structuredClone(defaultTheme))));

        if (window.localStorage.getItem("cables_theme") && window.localStorage.getItem("cables_theme") != "null" && window.localStorage.getItem("cables_theme") != "undefined")
        {
            try
            {
                this._log.log("🌈 found theme in localstorage!", JSON.parse(window.localStorage.getItem("cables_theme")));
                this.setTheme(JSON.parse(window.localStorage.getItem("cables_theme")));
            }
            catch (e)
            {
                this._log.error(e);
            }
        }

        hljs.configure({ "ignoreUnescapedHTML": true });

        if (this.isRemoteClient) this.setRestriction(Gui.RESTRICT_MODE_REMOTEVIEW);
        else this.setRestriction(Gui.RESTRICT_MODE_FULL);

        initSplitPanes();

        ele.byId("undev").addEventListener("pointerEnter", () =>
        {
            gui.showInfo(GuiText.undevLogo);
        });

        ele.byId("undev").addEventListener("pointerLeave", () =>
        {
            hideInfo();
        });

        this.replaceNavShortcuts();
    }

    /**
     * @param {number} v
     */
    setFontSize(v)
    {
        v = v || 0;
        document.documentElement.style.setProperty("--font-size-off", (v || 0) + "px");
    }

    /**
     * @param {object} u
     */
    setUser(u)
    {
        this.user = u;
    }

    initCoreListeners()
    {

        this.#corePatch.on(Port.EVENT_ANIM_TOGGLE, (_options) =>
        {
            this.hasAnims = true;
        });
        this.#corePatch.on("portAnimCreated", () =>
        {

        });

        this.#corePatch.on(Port.EVENT_ANIM_UPDATED, (_options) =>
        {
            if (!this.hasAnims)
            {
                this.hasAnims = true;
                this.setLayout();
            }
        });

        this.#corePatch.on("criticalError", (options) =>
        {
            new ModalError(options);
        });

        this.#corePatch.on("renderDelayStart", () =>
        {
        });

        this.#corePatch.on("renderDelayEnd", () =>
        {
        });

        this.#corePatch.checkExtensionOpPatchAssets();

    }

    /**
     * @param {string} txt
     */
    showInfoParam(txt)
    {
        showInfo(txt, true);
    }

    /**
     * @param {string} txt
     */
    showInfo(txt)
    {
        showInfo(txt);
    }

    /**
     * @param {number} r
     */
    setRestriction(r)
    {
        if (this._restrictionMode !== r)
        {
            this._restrictionMode = r;
            this.hideElementsByRestriction(r);
            this.emitEvent("restrictionChange", r);
            this.setLayout();
        }
    }

    getRestriction()
    {
        return this._restrictionMode;
    }

    getSavedStateChangesBlueprintSubPatches()
    {
        return [];// this._savedStateChangesBlueprintSubPatches; // old blueprints
    }

    getDefaultTheme()
    {
        return structuredClone(defaultTheme);
    }

    hide()
    {
        if (gui)gui.unload = true;
        this.#corePatch.pause();

        const eles = ["gluiPreviewLayer", "maincomponents", "mainContainer", "cablescanvas"].map((id) => { return ele.byId(id); });
        eles.push(...document.querySelectorAll("canvas"));
        eles.forEach((el) =>
        {
            if (!el) return;
            el.style.transition = "none";
            el.style.opacity = "0.0000000001";
        });
        document.body.style["pointer-events"] = "none";
    }

    /**
     * @param {string} id
     * @param {string} opname
     * @param {string} portname
     */
    hoverPortStart(id, opname, portname)
    {
        this.lastHoverPort = this.corePatch().getOpById(id)?.getPortByName(portname);
        this.lastHoverPort?.setUiAttribs({ "hover": true });
        this.opDocs.showPortDoc(opname, portname);
    }

    hoverPortEnd()
    {
        this.lastHoverPort?.setUiAttribs({ "hover": false });
    }

    /**
     * @param {function} cb
     */
    showVarSelect(cb)
    {
        const list = [];
        const vars = gui.corePatch().getVars();

        for (const i in vars)
            list.push({ "cmd": i, "func": (e) => { cb(e); } });

        const cp = new CommandPalette({ "showIcons": true,
            "cablesCommands": false,
            "showCategory": false,
            "commands": list });
        cp.show();
    }
}
