import { TalkerAPI } from "cables-shared-client";
import { gui } from "../gui.js";
import { platform } from "../platform.js";
import { getOpExamples, runOpExample, TEST_SERVER } from "./opexamples.js";
import { getTestPatches, OP_TESTS_PATCHLIST_ID, runLoadedPatchTests, runTestPatch } from "./optests.js";

/** @typedef {import("./testrunner.js").TestResult} TestResult */
/** @typedef {import("./index.js")} TestsIndex */

/**
 * @typedef TestEntry
 * @property {string} id
 * @property {string} title
 * @property {string} [url]
 */

/**
 * @typedef TestSource
 * @property {string} title tab title, also the prefix of its commands
 * @property {string} sessionName
 * @property {string} entryName what the entries are, for the summary
 * @property {boolean} sendResults post results to discord
 * @property {() => Promise<TestEntry[]>} load
 * @property {(entry: TestEntry) => Promise<TestResult>} run
 */

/** @type {TestsIndex} - loaded on first use, keeps mocha and chai out of the main bundle */
let mochaTests = null;

async function loadMocha()
{
    if (!mochaTests)
    {
        mochaTests = await import("./index.js");
        mochaTests.setup({ "gui": gui, "platform": platform, "TalkerAPI": TalkerAPI });
    }
    return mochaTests;
}

/**
 * runs one top level mocha suite, its nested suites become the test cases
 * @param {string} suiteTitle
 * @returns {Promise<TestResult>}
 */
async function runMochaSuite(suiteTitle)
{
    const tests = await loadMocha();
    return new Promise((resolve) =>
    {
        const cases = {};
        const getCase = (test) =>
        {
            const name = test.parent.fullTitle();
            if (!cases[name]) cases[name] = { "name": name, "done": true, "numPassed": 0, "numFailed": 0, "numKnownBugs": 0, "failed": [], "knownBugs": [] };
            return cases[name];
        };

        const runner = tests.run("^" + escapeRegex(suiteTitle) + " ");
        runner.on(tests.testEvents.EVENT_TEST_PASS, (test) => { getCase(test).numPassed++; });
        runner.on(tests.testEvents.EVENT_TEST_FAIL, (test, err) =>
        {
            const testCase = getCase(test);
            testCase.numFailed++;
            testCase.failed.push(test.title + ": " + (err.message || String(err)));
        });
        runner.on(tests.testEvents.EVENT_RUN_END, () =>
        {
            const testCases = Object.values(cases);
            let failed = false;
            for (let i = 0; i < testCases.length; i++) if (testCases[i].numFailed > 0) failed = true;
            resolve({ "state": failed ? "fail" : "pass", "error": "", "testCases": testCases });
        });
    });
}

/**
 * @param {string} str
 */
function escapeRegex(str)
{
    return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** @type {Object<string, TestSource>} */
export const TEST_SOURCES = {
    "ui": {
        "title": "UI Tests",
        "sessionName": "tests",
        "entryName": "test suites",
        "sendResults": true,
        "load": async () =>
        {
            const tests = await loadMocha();
            return tests.getSuites().map((title) => { return { "id": title, "title": title }; });
        },
        "run": (entry) => { return runMochaSuite(entry.title); }
    },
    "opExamples": {
        "title": "Op Example Tests",
        "sessionName": "opexampletests",
        "entryName": "example patches",
        "sendResults": true,
        "load": async () =>
        {
            return getOpExamples().map((example) => { return { "id": example.projectId, "title": example.opNames.join(", "), "url": TEST_SERVER.serverUrl + "/edit/" + example.projectId }; });
        },
        "run": (entry) => { return runOpExample(entry.id); }
    },
    "opTests": {
        "title": "Op Tests",
        "sessionName": "optests",
        "entryName": "test patches",
        "sendResults": true,
        "load": () =>
        {
            return new Promise((resolve, reject) =>
            {
                getTestPatches(OP_TESTS_PATCHLIST_ID, (err, patches) =>
                {
                    if (err) return reject(err);
                    resolve(patches.map((p) => { return { "id": p.projectId, "title": p.title, "url": TEST_SERVER.serverUrl + "/edit/" + p.projectId }; }));
                });
            });
        },
        "run": (entry) => { return runTestPatch(entry.id); }
    },
    "patch": {
        "title": "Patch Tests",
        "sessionName": "patchtests",
        "entryName": "patches",
        "sendResults": false,
        "load": async () =>
        {
            return [{ "id": gui.project().shortId || gui.project()._id, "title": gui.project().name }];
        },
        "run": () => { return runLoadedPatchTests(gui.corePatch()); }
    }
};
