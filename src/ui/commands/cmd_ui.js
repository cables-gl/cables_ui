import { TalkerAPI } from "cables-shared-client";
import Preferences from "../components/tabs/tab_preferences.js";
import ChangelogToast from "../dialogs/changelog.js";
import WatchVarTab from "../components/tabs/tab_watchvars.js";
import JobsTab from "../components/tabs/tab_jobs.js";
import HtmlTab from "../components/tabs/tab_html.js";
import WelcomeTab from "../components/tabs/tab_welcome.js";
import CanvasLens from "../components/canvas/canvaslens.js";
import Keypresenter from "../components/keypresenter.js";
import Tips from "../dialogs/tips.js";
import Gui, { gui } from "../gui.js";
import { platform } from "../platform.js";
import { UserSettings, userSettings } from "../components/usersettings.js";
import { UiProfilerTab } from "../components/tabs/tab_uiprofile.js";
import TabInputBindings from "../components/tabs/tab_keybinds.js";
import { notify } from "../elements/notification.js";
import { GpuProfiler } from "../components/tabs/tab_profiler_gpu.js";
import { ProfilerDrawCalls } from "../components/tabs/tab_profiler_drawcalls.js";
import { TabProfilerMemory } from "../components/tabs/tab_profiler_memory.js";
import undo from "../utils/undo.js";
import { editorSession } from "../elements/tabpanel/editor_session.js";
import Tab from "../elements/tabpanel/tab.js";

/** @typedef {import("./commands.js").CommandObject} CommandObject */
/** @typedef {import("cables-shared-client").BuildInfo} BuildInfo */

export { CmdUi };

class CmdUi
{
    static TABSESSION_NAME_BUILDINFO = "buildinfo";

    /** @type {CommandObject[]} */
    static get commands()
    {

        return [{
            "cmd": "Show settings",
            "category": "ui",
            "func": CmdUi.settings,
            "icon": "settings",
            "infotext": "cmd_patchsettings"
        },
        {
            "cmd": "Show files",
            "category": "ui",
            "func": CmdUi.files,
            "icon": "file"
        },
        {
            "cmd": "Toggle Overlays",
            "category": "ui",
            "func": CmdUi.toggleOverlays,
            "icon": "box-dashed"
        },
        {
            "cmd": "Toggle Side Panel",
            "category": "ui",
            "keybindable": true,
            "func": CmdUi.toggleSideTabs,
            "icon": "chevron-left"
        },
        {
            "cmd": "None",
            "keybindable": true,
            "category": " ",
            "func": CmdUi.none,
            "icon": "cables"
        },
        {
            "cmd": "Toggle files",
            "category": "ui",
            "func": CmdUi.toggleFiles,
            "icon": "file"
        },
        {
            "cmd": "Toggle mute",
            "keybindable": true,
            "category": "ui",
            "icon": "volume-2",
            "func": CmdUi.toggleMute
        },
        {
            "cmd": "Mute Audio",
            "keybindable": true,
            "icon": "volume-x",
            "category": "ui",
            "func": CmdUi.muteAudio
        },
        {
            "cmd": "Unmute Audio",
            "keybindable": true,
            "category": "ui",
            "icon": "volume-2",
            "func": CmdUi.unMuteAudio
        },
        {
            "cmd": "Search",
            "keybindable": true,
            "category": "ui",
            "func": CmdUi.showSearch,
            "icon": "search",
            "hotkey": "CMD + f"
        },
        {
            "cmd": "Patch background renderer",
            "category": "ui",
            "func": CmdUi.togglePatchBgRenderer,
            "icon": "canvas_patchbg",
            "hotkey": "CMD + SHIFT + ENTER"
        },
        {
            "cmd": "Patchfield visibility",
            "category": "ui",
            "func": CmdUi.togglePatchBgPatchField,
            "icon": "canvas_op",
            "hotkey": "SHIFT + ENTER"
        },
        {
            "cmd": "Show command pallet",
            "category": "ui",
            "func": CmdUi.showCommandPallet,
            "icon": "search",
            "hotkey": "CMD + P"
        },
        {
            "cmd": "Show changelog",
            "category": "cables",
            "func": CmdUi.showChangelog,
            "icon": "info"
        },
        {
            "cmd": "Show buildinfo",
            "category": "cables",
            "func": CmdUi.showBuildInfo,
            "icon": "info"
        },
        {
            "cmd": "Center patch",
            "keybindable": true,
            "category": "patch",
            "func": CmdUi.centerPatchOps,
            "hotkey": "c",
            "icon": "patch_center",
            "infotext": "cmd_centerpatch"
        },
        {
            "cmd": "Start presentation mode",
            "category": "ui",
            "func": CmdUi.startPresentationMode
        },
        {
            "cmd": "Toggle flow visualization",
            "category": "ui",
            "func": CmdUi.flowVis,
            "icon": "cables",
            "hotkey": "f"
        },
        {
            "cmd": "Jobs",
            "category": "ui",
            "func": CmdUi.jobs,
            "icon": "cables"
        },
        {
            "cmd": "Toggle window fullscreen",
            "category": "ui",
            "func": CmdUi.windowFullscreen,
            "icon": "cables"
        },

        {
            "cmd": "Toggle snap to grid",
            "category": "ui",
            "func": CmdUi.toggleSnapToGrid,
            "icon": "command"
        },
        {
            "cmd": "Toggle texture preview",
            "category": "ui",
            "func": CmdUi.toggleBgTexturePreview,
            "icon": "monitor"
        },
        {
            "cmd": "Ui profiler",
            "category": "ui",
            "func": CmdUi.profileUI,
            "icon": "command"
        },
        {
            "cmd": "Preferences",
            "category": "ui",
            "func": CmdUi.showPreferences,
            "icon": "cables_editor"
        },
        {
            "cmd": "Chat",
            "category": "ui",
            "func": CmdUi.showChat,
            "icon": "command",
            "frontendOption": "hasCommunity"
        },
        {
            "cmd": "Open remote viewer",
            "category": "ui",
            "func": CmdUi.openRemoteViewer,
            "icon": "command",
            "frontendOption": "showRemoteViewer"
        },
        {
            "cmd": "Zoom in",
            "category": "ui",
            "func": CmdUi.zoomIn,
            "icon": "plus",
            "hotkey": "+",
            "infotext": "cmd_zoomin"
        },
        {
            "cmd": "Zoom out",
            "category": "ui",
            "func": CmdUi.zoomOut,
            "icon": "minus",
            "hotkey": "-",
            "infotext": "cmd_zoomout"
        },
        {
            "cmd": "Watch variables",
            "category": "ui",
            "func": CmdUi.watchVars,
            "icon": "align-justify",
            "infotext": "cmd_watchvars"
        },
        {
            "cmd": "GPU Profiler",
            "category": "ui",
            "func": CmdUi.profileGPU,
            "icon": "align-justify",
            "infotext": ""
        },
        {
            "cmd": "Drawcalls Profiler",
            "category": "ui",
            "func": CmdUi.profileDrawCalls,
            "icon": "align-justify",
            "infotext": ""
        },
        {
            "cmd": "Memory Profiler",
            "category": "ui",
            "func": CmdUi.profileMemory,
            "icon": "align-justify",
            "infotext": ""
        },
        {
            "cmd": "Toggle Vizlayer Pause",
            "category": "ui",
            "func": CmdUi.togglePauseVizLayer,
            "infotext": ""
        },
        {
            "cmd": "Show Activity Feed",
            "category": "ui",
            "func": CmdUi.activityFeed,
            "icon": "activity",
            "frontendOption": "hasCommunity"
        },
        {
            "cmd": "Show Welcome",
            "category": "ui",
            "func": CmdUi.welcomeTab,
            "icon": "cables"
        },
        {
            "cmd": "Close all tabs",
            "category": "ui",
            "keybindable": true,
            "func": CmdUi.closeAllTabs
        },
        {
            "cmd": "Show Canvas Lens",
            "category": "ui",
            "keybindable": true,
            "func": CmdUi.canvasLens
        },
        {
            "cmd": "Show Tips",
            "category": "ui",
            "func": CmdUi.showTips
        },
        {
            "cmd": "Undo",
            "category": "ui",
            "func": () => { undo.undo(); }
        },
        {
            "cmd": "Redo",
            "category": "ui",
            "func": () => { undo.redo(); }
        },
        {
            "cmd": "Keybindings",
            "category": "ui",
            "func": CmdUi.keyBindings
        }];

    }

    static settings()
    {
        if (gui.showGuestWarning()) return;
        gui.showSettings();
    }

    static showPreferences()
    {
        if (gui.showGuestWarning()) return;
        new Preferences(gui.mainTabs);
        gui.maintabPanel.show(true);
    }

    static showTips()
    {
        this.tips = new Tips();
        this.tips.show();
    }

    static keyBindings()
    {
        const t = new TabInputBindings(gui.mainTabs);
        gui.maintabPanel.show(true);
    }

    static canvasLens()
    {
        if (!gui.canvasManager.currentCanvas()) return notify("no canvas found");
        new CanvasLens();
    }

    static activityFeed()
    {
        const url = platform.getCablesUrl() + "/myactivityfeed";
        gui.mainTabs.addIframeTab("Activity Feed", url + "?iframe=true", { "icon": "activity", "closable": true, "singleton": true, "gotoUrl": url }, true);
    }

    static closeAllTabs()
    {
        gui.mainTabs.closeAllTabs();
    }

    static openRemoteViewer()
    {
        let projectId = gui.patchId;
        if (gui.project())
        {
            projectId = gui.project().shortId || gui.project()._id;
        }
        if (gui.socket) gui.socket.startRemoteViewer(() =>
        {
            window.open(platform.getCablesUrl() + "/remote_client/" + projectId);
        });
    }

    static files()
    {
        gui.showFileManager(null, true);
    }

    static toggleFiles()
    {
        gui.showFileManager(null, true);
    }

    static windowFullscreen()
    {
        if (document.documentElement.mozRequestFullScreen) document.documentElement.mozRequestFullScreen();
        if (document.documentElement.webkitRequestFullScreen) document.documentElement.webkitRequestFullScreen();
    }

    static muteAudio(showNotify)
    {

        document.getElementById("timelineVolume").classList.remove("icon-volume-2");
        document.getElementById("timelineVolume").classList.add("icon-volume-x");
        document.getElementById("timelineVolume").classList.add("icon-highlight");

        gui.corePatch().setMuted(true);
        userSettings.set(Gui.PREF_AUDIO_MUTE, true);
        if (showNotify)notify("Audio Muted");

    }

    static unMuteAudio()
    {
        document.getElementById("timelineVolume").classList.add("icon-volume-2");
        document.getElementById("timelineVolume").classList.remove("icon-volume-x");
        document.getElementById("timelineVolume").classList.remove("icon-highlight");
        gui.corePatch().setMuted(false);
        userSettings.set(Gui.PREF_AUDIO_MUTE, false);
        notify("Audio Unmuted");
    }

    static toggleMute()
    {
        if (!gui.corePatch().isMuted())
        {
            this.muteAudio(true);
        }
        else
        {
            this.unMuteAudio();
        }
    }

    static showChat()
    {
        if (gui.socket) gui.socket.showChat();
    }

    static toggleBgTexturePreview()
    {
        userSettings.set(UserSettings.PREF_BGPREVIEW, !userSettings.get(UserSettings.PREF_BGPREVIEW));
    }

    static showSearch(str)
    {
        gui.find(str || "");
    }

    static togglePatchBgPatchField()
    {
        if (gui && (gui.canvasManager.mode === gui.canvasManager.CANVASMODE_PATCHBG))
        {
            gui.patchView.toggleVisibility();
        }
    }

    static togglePatchBgRenderer()
    {
        if (gui.canvasManager.mode == gui.canvasManager.CANVASMODE_NORMAL)
            gui.cycleCanvasSize(gui.canvasManager.CANVASMODE_PATCHBG);
        else
            gui.cycleCanvasSize(gui.canvasManager.CANVASMODE_NORMAL);

    }

    static showKeys()
    {
        gui.keys.show();
    }

    static showCommandPallet()
    {
        gui.cmdPalette.show();
    }

    static centerPatchOps()
    {
        gui.patchView.centerView();
    }

    static flowVis()
    {
        userSettings.set(UserSettings.PREF_GLFLOWMODE, !userSettings.get(UserSettings.PREF_GLFLOWMODE));
    }

    static startPresentationMode()
    {
        if (!CABLES.UI.keyPresenter)
        {
            CABLES.UI.keyPresenter = new Keypresenter();
            CABLES.UI.keyPresenter.start();
        }
    }

    /**
     * @param {number} since
     */
    static showChangelog(since)
    {
        (new ChangelogToast()).show();
    }

    static showBuildInfo()
    {
        let infoHtml = "no info available";

        /** @type {BuildInfo} */
        const buildInfo = CABLESUILOADER.buildInfo;
        if (buildInfo)
        {
            infoHtml = "";
            const uiBuild = buildInfo.ui;
            const coreBuild = buildInfo.core;
            const apiBuild = buildInfo.api;

            if (coreBuild)
            {
                infoHtml += "<h3>Core</h3>";
                infoHtml += "created: " + moment(coreBuild.created).fromNow() + " (" + coreBuild.created + ")<br/>";
                if (coreBuild.git)
                {
                    infoHtml += "branch: " + coreBuild.git.branch + "<br/>";
                    infoHtml += "message: " + coreBuild.git.message + "<br/>";
                }
            }

            if (uiBuild)
            {
                infoHtml += "<h3>UI</h3>";
                infoHtml += "created: " + moment(uiBuild.created).fromNow() + " (" + uiBuild.created + ")<br/>";
                if (uiBuild.git)
                {
                    infoHtml += "branch: " + uiBuild.git.branch + "<br/>";
                    infoHtml += "message: " + uiBuild.git.message + "<br/>";
                }
            }

            if (apiBuild)
            {
                infoHtml += "<h3>Platform</h3>";
                infoHtml += "created: " + moment(apiBuild.created).fromNow() + " (" + apiBuild.created + ")<br/>";
                if (apiBuild.git)
                {
                    infoHtml += "branch: " + apiBuild.git.branch + "<br/>";
                    infoHtml += "message: " + apiBuild.git.message + "<br/>";
                    if (apiBuild.version) infoHtml += "version: " + apiBuild.version + "<br/>";
                    if (apiBuild.git.tag) infoHtml += "tag: " + apiBuild.git.tag + "<br/>";
                }
                if (apiBuild.platform)
                {
                    if (apiBuild.platform.node) infoHtml += "node: " + apiBuild.platform.node + "<br/>";
                    if (apiBuild.platform.npm) infoHtml += "npm: " + apiBuild.platform.npm + "<br/>";
                }
            }
        }

        const htmlTab = new HtmlTab(gui.mainTabs, infoHtml, "Build Info", { "icon": "info" });

        editorSession.rememberOpenEditor(CmdUi.TABSESSION_NAME_BUILDINFO, CmdUi.TABSESSION_NAME_BUILDINFO, {}, true);
        htmlTab._tab.on(Tab.EVENT_CLOSE, () => { editorSession.remove(CmdUi.TABSESSION_NAME_BUILDINFO, CmdUi.TABSESSION_NAME_BUILDINFO); });
    }

    /**
     * @param {boolean} userInteraction
     */
    static welcomeTab(userInteraction)
    {
        platform.talkerAPI.send(TalkerAPI.CMD_GET_RECENT_PATCHES, {}, (err, r) =>
        {
            const t = new WelcomeTab(gui.mainTabs, { "patches": r });
            gui.mainTabs.activateTab(t.id);
            gui.maintabPanel.show(userInteraction);
        });
    }

    static toggleOverlays()
    {
        const act = !userSettings.get(UserSettings.PREF_OVERLAYS_SHOW);
        userSettings.set(UserSettings.PREF_OVERLAYS_SHOW, act);
        gui.emitEvent("overlaysChanged", act);
        if (!act) gui.setTransformGizmo(null);
        gui.transformOverlay.updateVisibility();
        gui.canvasManager.getCanvasUiBar()?.updateIconState();
        document.querySelectorAll(".overlayToggleIcon").forEach((el) => { el.classList.toggle("icon-highlight", act); });
        notify("Overlays " + (act ? "on" : "off"));
    }

    static toggleSnapToGrid()
    {
        userSettings.set(UserSettings.PREF_SNAPTOGRID_LEGACY, !userSettings.get(UserSettings.PREF_SNAPTOGRID));
    }

    static toggleIntroCompleted()
    {
        userSettings.set(UserSettings.PREF_INTRO_COMPLETED, !userSettings.get(UserSettings.PREF_INTRO_COMPLETED));

        if (!userSettings.get(UserSettings.PREF_INTRO_COMPLETED)) gui.introduction.showIntroduction();
    }

    static showAutomaton()
    {
        new CABLES.UI.AutomatonTab(gui.mainTabs);
    }

    static profileGPU()
    {
        new GpuProfiler(gui.mainTabs);
        gui.maintabPanel.show(true);
    }

    static profileDrawCalls()
    {
        new ProfilerDrawCalls(gui.mainTabs);
        gui.maintabPanel.show(true);
    }

    static profileMemory()
    {
        new TabProfilerMemory(gui.mainTabs);
        gui.maintabPanel.show(true);
    }

    static profileUI()
    {
        new UiProfilerTab(gui.mainTabs);
        gui.maintabPanel.show(true);
    }

    static zoomOut()
    {
        gui.patchView.zoomStep(1);
    }

    static zoomIn()
    {
        gui.patchView.zoomStep(-1);
    }

    static watchVars()
    {
        new WatchVarTab(gui.mainTabs);
    }

    static jobs()
    {
        new JobsTab(gui.mainTabs);
        gui.maintabPanel.show(true);
    }

    static togglePauseVizLayer()
    {
        userSettings.set(UserSettings.PREF_VIZLAYER_PAUSED, !userSettings.get(UserSettings.PREF_VIZLAYER_PAUSED));
    }

    static none()
    {
    }

    static toggleSideTabs()
    {
        gui.maintabPanel.toggle(true);
        gui.setLayout();
    }

}
