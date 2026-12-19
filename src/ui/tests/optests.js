import { Logger, TalkerAPI } from "cables-shared-client";
import { Patch } from "cables";
import { platform } from "../platform.js";
import { UserSettings, userSettings } from "../components/usersettings.js";
import { loadProject, TEST_SERVER } from "./opexamples.js";
import TestRunner from "./testrunner.js";

/** @typedef {import("./testrunner.js").TestResult} TestResult */

const log = new Logger("optests");

export const OP_TESTS_PATCHLIST_ID = "jRV_GF";

/**
 * posts test results to the discord info channel of dev.cables.gl, only with an api key in the preferences
 * @param {string} msg
 */
export function sendTestResults(msg)
{
    const apiKey = userSettings.get(UserSettings.PREF_API_KEY);
    if (!apiKey) return;

    if (platform.isElectron())
    {
        platform.talkerAPI.send(TalkerAPI.CMD_ELECTRON_SEND_DISCORD, { "msg": msg, "server": TEST_SERVER.serverUrl });
        return;
    }

    fetch(TEST_SERVER.serverUrl + "/api/webhooks/discord", {
        "method": "POST",
        "headers": { "x-apikey": apiKey, "content-type": "application/json" },
        "body": JSON.stringify({ "channel": "info", "msg": msg })
    }).then((response) =>
    {
        if (!response.ok) log.warn("sending test results failed:", response.status, response.statusText);
    }).catch((e) => { log.warn("sending test results failed:", e.message); });
}

/**
 * @typedef TestPatch
 * @property {string} projectId
 * @property {string} title
 */

/**
 * @param {string} listId
 * @param {(err: Error|null, tests?: TestPatch[]) => void} cb
 */
export function getTestPatches(listId, cb)
{
    platform.talkerAPI.send(TalkerAPI.CMD_GET_PATCHLIST_PATCHES, { "listId": listId }, (err, r) =>
    {
        if (err) return cb(new Error("could not load patchlist " + listId + ": " + (err.msg || err)));
        if (!r) return cb(new Error("could not load patchlist " + listId + ": no answer from the platform"));

        const tests = [];
        const projects = r.data || [];
        for (let i = 0; i < projects.length; i++)
            tests.push({ "projectId": projects[i].shortId || projects[i]._id, "title": projects[i].name });
        cb(null, tests);
    });
}

/**
 * @param {string} projectId
 * @returns {Promise<TestResult>}
 */
export async function runTestPatch(projectId)
{
    return new TestRunner().runProject(await loadProject(projectId, TEST_SERVER), true);
}

/**
 * @param {Patch} patch
 * @returns {Promise<TestResult>}
 */
export function runLoadedPatchTests(patch)
{
    return new TestRunner().runLoadedPatch(patch);
}
