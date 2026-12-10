import { Logger, TalkerAPI } from "cables-shared-client";
import { Port } from "cables";
import { shuffleArray } from "cables/src/core/utils.js";
import GlDebugTab from "../components/tabs/tab_debugglui.js";
import MetaHistory from "../components/tabs/tab_history.js";
import LoggingTab from "../components/tabs/tab_logfilter.js";
import OpDocsJson from "../components/tabs/tab_opdocsjson.js";
import OpSerialized from "../components/tabs/tab_opserialized.js";
import OpWatchUiAttribs from "../components/tabs/tab_uiattribs.js";
import GlGuiTab from "../components/tabs/tab_glpatch.js";

import CMD from "./commands.js";
import { platform } from "../platform.js";
import tab_PreferencesDebug from "../components/tabs/tab_preferencesdebug.js";
import { CmdPatch } from "./cmd_patch.js";
import { UserSettings, userSettings } from "../components/usersettings.js";

import Gui, { gui } from "../gui.js";
import GlTimelineDebugTab from "../components/tabs/tab_debugtimeline.js";
import TabThreeDebug from "../components/tabs/tab_threedebug.js";
import TestsTab from "../components/tabs/tab_tests.js";
import OpExampleTestsTab from "../components/tabs/tab_opexampletests.js";
import { OP_TESTS_PATCHLIST_ID, runLoadedPatchTests } from "../tests/optests.js";
import { notify, notifyError } from "../elements/notification.js";

const log = new Logger("CMD DEBUG");
export { CmdDebug };

class CmdDebug
{

    /** @type {import("./commands.js").CommandObject[]} */
    static get commands()
    {

        return [
            {
                "cmd": "Glui debug",
                "category": "debug",
                "func": CmdDebug.debugGlUi,
                "icon": "command"
            },
            {
                "cmd": "Timeline debug",
                "category": "debug",
                "func": CmdDebug.debugTimeline,
                "icon": "command"
            },
            {
                "cmd": "Glui debug colors",
                "category": "debug",
                "userSetting": UserSettings.SETTING_GLUI_DEBUG_COLORS,
                "func": CmdDebug.debugGlUiColors,
                "icon": "command"
            },
            {
                "cmd": "Run ui tests",
                "category": "debug",
                "func": CmdDebug.runTests,
                "icon": "check"
            },
            {
                "cmd": "Run tests in current patch",
                "category": "debug",
                "func": CmdDebug.runPatchTests,
                "icon": "check"
            },
            {
                "cmd": "Run op example tests",
                "category": "debug",
                "func": CmdDebug.runOpExampleTests,
                "icon": "check"
            },
            {
                "cmd": "Run op tests",
                "category": "debug",
                "func": CmdDebug.runOpTests,
                "icon": "check"
            },
            {
                "cmd": "Test all ops",
                "category": "debug",
                "func": CmdDebug.testAllOps,
                "icon": "command"
            },
            {
                "cmd": "Dump global vars",
                "category": "debug",
                "func": CmdDebug.globalVarDump,
                "icon": "command"
            },
            {
                "cmd": "Logging",
                "category": "debug",
                "func": CmdDebug.logging,
                "icon": "command"
            },
            {
                "cmd": "Log console",
                "category": "debug",
                "func": CmdDebug.logConsole,
                "icon": "list"
            },
            {
                "cmd": "Log socketcluster traffic",
                "category": "debug",
                "func": CmdDebug.logSocketCluster,
                "icon": "command"
            },
            {
                "cmd": "Glgui tab",
                "category": "debug",
                "func": CmdDebug.newGlguiTab,
                "icon": "command"
            },
            {
                "cmd": "Toggle multiplayer",
                "category": "debug",
                "func": CmdDebug.toggleMultiplayer,
                "icon": "command"
            },
            {
                "cmd": "Restriction remoteviewer",
                "category": "debug",
                "func": CmdDebug.restrictRemoteView,
                "icon": "command"
            },
            {
                "cmd": "Restriction follow",
                "category": "debug",
                "func": CmdDebug.restrictFollow,
                "icon": "command"
            },
            {
                "cmd": "Restriction explorer",
                "category": "debug",
                "func": CmdDebug.restrictExplorer,
                "icon": "command"
            },
            {
                "cmd": "Restriction full",
                "category": "debug",
                "func": CmdDebug.restrictFull,
                "icon": "command"
            },
            {
                "cmd": "Test op",
                "category": "debug",
                "func": CmdDebug.testOp,
                "icon": "op"
            },
            {
                "cmd": "Show op docs json",
                "func": CmdDebug.watchOpDocsJson,
                "category": "debug",
                "icon": "op"
            },
            {
                "cmd": "Show op serialized",
                "func": CmdDebug.watchOpSerialized,
                "category": "debug",
                "icon": "op"
            },
            {
                "cmd": "Show op uiattribs",
                "func": CmdDebug.watchOpUiAttribs,
                "category": "debug",
                "icon": "op"
            },
            {
                "cmd": "Glui focusOpAnim",
                "func": CmdDebug.focusOpAnim,
                "category": "debug"
            },
            {
                "cmd": "Undo history",
                "func": CmdDebug.undoHistory,
                "category": "debug"
            },
            {
                "cmd": "Test all commands",
                "func": CmdDebug.testCommands,
                "category": "debug"
            },
            {
                "cmd": "Show User Preferences Data",
                "func": CmdDebug.showUserPrefs,
                "category": "debug"
            },

            {
                "cmd": "Three Debug",
                "func": CmdDebug.showThreeDebug,
                "category": "debug"
            }

        ];
    }

    static showUserPrefs()
    {
        new tab_PreferencesDebug(gui.mainTabs);
        gui.maintabPanel.show();
    }

    static showThreeDebug()
    {
        new TabThreeDebug(gui.mainTabs);
        gui.maintabPanel.show();
    }

    static testCommands()
    {
        for (let i = 0; i < CMD.commands.length; i++)
        {
            if (CMD.commands[i].cmd.indexOf("Test all") == -1 &&
            CMD.commands[i].cmd != "Upload file" &&
            CMD.commands[i].cmd != "Clear" &&
            CMD.commands[i].cmd != "Reload patch" &&
            CMD.commands[i].cmd != "Open patch website" &&
            CMD.commands[i].cmd != "Toggle window fullscreen")
            {
                log.log("CMD: " + CMD.commands[i].cmd);
                if (!CMD.commands[i].func)log.error("cmd has no function");
                else CMD.commands[i].func();
            }
        }
    }

    static testBlueprint2()
    {
        const p = gui.corePatch();
        const sub = gui.patchView.getCurrentSubPatch();

        let ops = p.getSubPatchOps(sub, true);

        const serOps = [];

        for (let i = 0; i < ops.length; i++)
        {
            serOps.push(ops[i].getSerialized());
        }

        log.log(JSON.stringify(serOps));
    }

    static globalVarDump()
    {
        CABLESUILOADER.GlobalVarTester.after(window);
    }

    static newGlguiTab()
    {
        new GlGuiTab(gui.mainTabs);
    }

    static toggleMultiplayer()
    {
        platform.talkerAPI.send(
            TalkerAPI.CMD_TOGGLE_MULTIPLAYER_SESSION,
            { "projectId": this._patchId },
            (err, res) =>
            {
            // window reloaded from outside
            }
        );

    /*
     *if (!gui.getSavedState())
     *{
     *    log.log("SHOW MODAL");
     *}
     *else
     *{
     *    platform.talkerAPI.send(
     *        "toggleMultiplayerSession",
     *        { "projectId": this._patchId },
     *        (err, res) =>
     *        {
     *            // window reloaded from outside
     *        },
     *    );
     *}
     */
    }

    static debugGlUiColors()
    {
        userSettings.set(UserSettings.SETTING_GLUI_DEBUG_COLORS, !userSettings.get(UserSettings.SETTING_GLUI_DEBUG_COLORS));

    }

    static debugGlUi()
    {
        new GlDebugTab(gui.mainTabs);
        gui.maintabPanel.show(true);
    }

    static debugTimeline()
    {
        new GlTimelineDebugTab(gui.mainTabs);
        gui.maintabPanel.show(true);
    }

    static logConsole()
    {
        if (gui) gui.showBottomTabs();
        else log.warn("couldnot open bottomtabs");
    }

    static runTests()
    {
        new TestsTab(gui.mainTabs);
        gui.maintabPanel.show(true);
    }

    static async runPatchTests()
    {
        let cases = [];
        let error = "";
        try
        {
            cases = await runLoadedPatchTests(gui.corePatch());
        }
        catch (e)
        {
            error = e.message;
        }

        let passed = 0, failed = 0, knownBugs = 0;
        const lines = [];
        for (let i = 0; i < cases.length; i++)
        {
            passed += cases[i].numPassed;
            failed += cases[i].numFailed;
            knownBugs += cases[i].numKnownBugs;
            for (let j = 0; j < cases[i].failed.length; j++) lines.push("FAIL " + cases[i].name + ": " + cases[i].failed[j]);
            for (let j = 0; j < cases[i].knownBugs.length; j++) lines.push("known bug " + cases[i].name + ": " + cases[i].knownBugs[j]);
        }

        const summary = cases.length + " test cases, " + passed + " passed, " + failed + " failed, " + knownBugs + " known bugs";
        if (error) lines.unshift(error);
        lines.unshift(summary);

        if (error || failed) notifyError(error || summary);
        else notify(summary);
        log.log(lines.join("\n"));
        return lines.join("\n");
    }

    static runOpExampleTests()
    {
        new OpExampleTestsTab(gui.mainTabs);
        gui.maintabPanel.show(true);
    }

    static runOpTests()
    {
        new OpExampleTestsTab(gui.mainTabs, { "listId": OP_TESTS_PATCHLIST_ID });
        gui.maintabPanel.show(true);
    }

    static logging()
    {
        new LoggingTab(gui.mainTabs);
        gui.maintabPanel.show(true);
    }

    static logSocketCluster()
    {
        if (gui.socket) gui.socket.enableVerboseLogging();
    }

    static restrictRemoteView = () =>
    {
        gui.setRestriction(Gui.RESTRICT_MODE_REMOTEVIEW);
    };

    static restrictFollow = () =>
    {
        gui.setRestriction(Gui.RESTRICT_MODE_FOLLOWER);
    };

    static restrictExplorer = () =>
    {
        gui.setRestriction(Gui.RESTRICT_MODE_EXPLORER);
    };

    static restrictFull = () =>
    {
        gui.setRestriction(Gui.RESTRICT_MODE_FULL);
    };

    static testAllOps()
    {
        let y = 0;
        let ops = [];
        function deleteOps()
        {

            while (ops.length)
            {
                const opdel = ops[0];
                ops.shift();
                if (!opdel) console.warn("no op to del? ");
                else opdel.patch.deleteOp(opdel.id);

            }

            y = 0;
        }

        function load(opname)
        {

            requestIdleCallback(() =>
            {
                y += 30;
                if (!opname.startsWith("Ops.User"))
                    gui.serverOps.loadOpDependencies(opname, () =>
                    {
                        let op;
                        try
                        {
                            op = gui.corePatch().addOp(opname, { "translate": { "y": y, "x": 0 } });
                        }
                        catch (e)
                        {
                            console.log("OP ", opname);
                            console.log("exception", e);
                        }

                        ops.push(op);
                        if (ops.length > 10) deleteOps();

                    });
            });

        }

        Math.randomSeed = 0;
        let allOps = gui.opDocs.getAll();
        allOps = shuffleArray(allOps);

        for (let i = 0; i < allOps.length; i++)
        {
            log.log("creating " + allOps[i].name);
            const opname = allOps[i].name;

            load(opname);
        }

        requestIdleCallback(() =>
        {
            deleteOps();
        });
    }

    static focusOpAnim()
    {
        const ops = gui.patchView.getSelectedOps();
        if (ops.length > 0) gui.patchView.patchRenderer.focusOpAnim(ops[0].id);
    }

    static testOp()
    {
        const ops = gui.patchView.getSelectedOps();

        for (let i = 0; i < ops.length; i++)
        {
            for (let j = 0; j < 100; j++)
            {
                for (let ip = 0; ip < ops[i].portsIn.length; ip++)
                {
                    const p = ops[i].portsIn[ip];

                    if (p.type == Port.TYPE_ARRAY)
                    {
                        const tests = [
                            () => { p.set([]); },
                            () => { p.set(null); },
                            () => { p.set(undefined); },
                            () => { p.set([0]); },
                            () => { p.set([0, 1]); },
                            () => { p.set([0, 1, 2]); },
                            () => { p.set([-0, -1, -2]); },
                            () => { p.set([0, 1, 2, 3]); },
                            () => { p.set([0, 1, 2, 3, 4]); },
                            () => { p.set([0, 1, null, 3, 4]); },
                            () => { p.set([0, "hallo", 2, 3, 4]); }
                        ];
                        tests[Math.floor(tests.length * Math.random())]();
                    }
                    if (p.type == Port.TYPE_NUMBER)
                    {
                        const tests = [
                            () => { p.set(0); },
                            () => { p.set(1); },
                            () => { p.set(1.2); },
                            () => { p.set(100); },
                            () => { p.set(-100); }
                        ];
                        tests[Math.floor(tests.length * Math.random())]();
                    }
                    if (p.type == Port.TYPE_STRING)
                    {
                        const tests = [
                            () => { p.set("hello"); },
                            () => { p.set(""); },
                            () => { p.set(null); },
                            () => { p.set(undefined); }
                        ];
                        tests[Math.floor(tests.length * Math.random())]();
                    }
                    if (p.type == Port.TYPE_OBJECT)
                    {
                        const tests = [
                            () => { p.set(null); },
                            () => { p.set(undefined); },
                            () => { p.set({ "a": () => { log.log(1); } }); },
                            () => { p.set({ "a": 1234 }); },
                            () => { p.set({ "b": null }); }
                        ];
                        tests[Math.floor(tests.length * Math.random())]();
                    }
                    if (p.type == Port.TYPE_TRIGGER)
                    {
                        const tests = [
                            () => { p.trigger(); },
                            () => { }
                        ];
                        tests[Math.floor(tests.length * Math.random())]();
                    }
                }
            }
        }

        log.log("op test finished!");
    }

    static watchOpSerialized()
    {
        new OpSerialized(gui.mainTabs);
        gui.maintabPanel.show(true);
    }

    static watchOpDocsJson()
    {
        new OpDocsJson(gui.mainTabs);
        gui.maintabPanel.show(true);
    }

    static watchOpUiAttribs()
    {
        new OpWatchUiAttribs(gui.mainTabs);
        gui.maintabPanel.show(true);
    }

    static undoHistory()
    {
        new MetaHistory(gui.mainTabs); gui.maintabPanel.show(true);
    }
}
