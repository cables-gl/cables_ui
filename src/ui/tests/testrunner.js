import { Patch, Port } from "cables";
import undo from "../utils/undo.js";
import { gui } from "../gui.js";

export const EVENT_TESTCASE_START = "opTestCaseStart";
export const EVENT_TESTCASE_DONE = "opTestCaseDone";
export const EVENT_TESTCASE_CHECK = "opTestCaseCheck";
export const EVENT_TESTCASE_CHECK_END = "opTestCaseCheckEnd";
export const EVENT_TEST_ASSERT = "opTestAssert";
export const ASSERT_ERROR_ID = "testAssert";

const TESTCASE_OP = "Ops.Team.Test.TestCase";
const NUM_FRAMES = 30;
const LOAD_TIMEOUT = 20000;
const FRAMES_TIMEOUT = 10000;
const DONE_TIMEOUT = 20000;

// failing asserts are reported by their events, the others are errors ops show on purpose (ParseObject with malformed json tests, standalone ops on the web)
const IGNORE_ERRORS = ["multimainloop", ASSERT_ERROR_ID, "invalidjson", "notstandalone"];

/**
 * @typedef AssertResult
 * @property {string} opId
 * @property {string} label
 * @property {boolean} passed
 * @property {any} expected
 * @property {any} actual
 * @property {boolean} [knownBug]
 * @property {string} [bug]
 */

/**
 * @typedef TestCaseResult
 * @property {string} [opId] id of the TestCase op
 * @property {string} name
 * @property {boolean} done
 * @property {number} numPassed
 * @property {number} numFailed
 * @property {number} numKnownBugs
 * @property {string[]} failed
 * @property {string[]} [failedOpIds] assert op ids, same order as failed
 * @property {string[]} knownBugs
 * @property {string[]} [knownBugOpIds] assert op ids, same order as knownBugs
 */

/**
 * @typedef TestResult
 * @property {"pass"|"fail"} state
 * @property {string} error problems that are not failing asserts: exceptions, op errors, timeouts
 * @property {TestCaseResult[]} testCases
 */

/**
 * @param {AssertResult} result
 */
function assertErrorText(result)
{
    let text = (result.label || result.opId) + ": expected " + JSON.stringify(result.expected) + ", got " + JSON.stringify(result.actual);
    if (result.knownBug && result.passed) text = (result.label || result.opId) + ": known bug fixed, untick Known Bug";
    if (result.knownBug && result.bug) text += " (" + result.bug + ")";
    return text;
}

/**
 * @param {AssertResult} result
 */
function isFailure(result)
{
    if (result.knownBug) return result.passed;
    return !result.passed;
}

/**
 * runs a test or example patch once and collects TestCase results, exceptions and op errors.
 * use a new instance for every run.
 */
export default class TestRunner
{

    /** @type {Patch} */
    #patch = null;
    #listeners = [];

    /** @type {string[]} */
    #errors = [];

    /** @type {Object<string, {name: string, done: boolean}>} */
    #cases = {};

    /** @type {Object<string, {result: AssertResult, caseId: string}>} */
    #asserts = {};

    #checkingCaseId = null;

    /**
     * replaces the editor's patch with the project, runs it and removes it again
     * @param {any} project with its dependencies loaded
     * @param {boolean} [requireTests] fail when the patch has no TestCase op
     * @returns {Promise<TestResult>}
     */
    async runProject(project, requireTests = false)
    {
        const patch = gui.corePatch();
        const addedIds = [];

        undo.pause();
        patch.clear();
        undo.resume();
        gui.patchView.setCurrentSubPatch(Patch.DEFAULT_SUBPATCHID);

        /** @type {Object<string, boolean>} */
        const oldJobIds = {};
        const oldJobs = patch.loading.getList();
        for (let i = 0; i < oldJobs.length; i++) oldJobIds[oldJobs[i].id] = true;

        this.#start(patch);
        this.#listeners.push(patch.on(Patch.EVENT_OP_ADDED, (op) => { addedIds.push(op.id); }));

        undo.pause();
        try
        {
            Patch.replaceOpIds(project, { "parentSubPatchId": Patch.DEFAULT_SUBPATCHID });
            patch.deSerialize(project);

            // ops that could not be created are skipped by the core without an error
            for (let i = 0; i < project.ops.length; i++)
                if (!patch.getOpById(project.ops[i].id)) this.#errors.push("op not found: " + (project.ops[i].objName || project.ops[i].opId));

            await waitLoaded(patch, oldJobIds);
            if (patch.getOpsByObjName(TESTCASE_OP).length > 0) await this.#waitTestCases();
            else if (requireTests) this.#errors.push("no TestCase op in patch");
            else await waitFrames(patch, NUM_FRAMES);
        }
        catch (e)
        {
            this.#errors.push(e.message);
        }
        finally
        {
            const ops = [];
            for (let i = 0; i < addedIds.length; i++) if (patch.getOpById(addedIds[i])) ops.push(patch.getOpById(addedIds[i]));
            this.#collectOpErrors(ops);

            for (let i = addedIds.length - 1; i >= 0; i--)
                if (patch.getOpById(addedIds[i])) patch.deleteOp(addedIds[i]);

            const jobs = patch.loading.getList();
            for (let i = 0; i < jobs.length; i++)
                if (!oldJobIds[jobs[i].id] && !jobs[i].finished) patch.loading.finished(jobs[i].id);

            this.#stop();
            undo.resume();
        }
        return this.#getResult();
    }

    /**
     * restarts all TestCase ops of the patch as it is and waits for their results
     * @param {Patch} patch
     * @returns {Promise<TestResult>}
     */
    async runLoadedPatch(patch)
    {
        this.#start(patch);
        try
        {
            const testCases = patch.getOpsByObjName(TESTCASE_OP);
            if (testCases.length == 0) throw new Error("no TestCase op in patch");
            // _onTriggered fires the op's handler like the param panel button, trigger() only follows links
            for (let i = 0; i < testCases.length; i++) testCases[i].getPortByName("Run Again")._onTriggered();
            await this.#waitTestCases();
        }
        catch (e)
        {
            this.#errors.push(e.message);
        }
        finally
        {
            this.#collectOpErrors(patch.ops);
            this.#stop();
        }
        return this.#getResult();
    }

    /**
     * @param {Patch} patch
     */
    #start(patch)
    {
        this.#patch = patch;
        this.#listeners.push(patch.on(EVENT_TESTCASE_START, (opId, name) => { this.#cases[opId] = { "name": name, "done": false }; }));
        this.#listeners.push(patch.on(EVENT_TESTCASE_DONE, (opId) => { if (this.#cases[opId]) this.#cases[opId].done = true; }));
        this.#listeners.push(patch.on(EVENT_TESTCASE_CHECK, (opId) => { this.#checkingCaseId = opId; }));
        this.#listeners.push(patch.on(EVENT_TESTCASE_CHECK_END, () => { this.#checkingCaseId = null; }));
        this.#listeners.push(patch.on(EVENT_TEST_ASSERT, (result) => { this.#asserts[result.opId] = { "result": result, "caseId": this.#checkingCaseId }; }));
        this.#listeners.push(patch.on(Port.EVENT_EXCEPTION, (ex, op) => { this.#errors.push("exception in " + op.objName + ": " + ex.message); }));

        // errors outside of port callbacks (timers, loaders, promises) only reach the window
        window.addEventListener("error", this.#onWindowError);
        window.addEventListener("unhandledrejection", this.#onRejection);
    }

    #stop()
    {
        for (let i = 0; i < this.#listeners.length; i++) this.#patch.off(this.#listeners[i]);
        this.#listeners = [];
        window.removeEventListener("error", this.#onWindowError);
        window.removeEventListener("unhandledrejection", this.#onRejection);
    }

    /** @param {ErrorEvent} e */
    #onWindowError = (e) => { this.#errors.push(e.message); };

    /** @param {PromiseRejectionEvent} e */
    #onRejection = (e) => { this.#errors.push("unhandled rejection: " + (e.reason && e.reason.message ? e.reason.message : String(e.reason))); };

    /**
     * @param {any[]} ops
     */
    #collectOpErrors(ops)
    {
        for (let i = 0; i < ops.length; i++)
        {
            if (!ops[i].hasUiErrors) continue;
            for (const id in ops[i].uiErrors)
            {
                const err = ops[i].uiErrors[id];
                if (err.level < 2 || IGNORE_ERRORS.includes(id)) continue;
                this.#errors.push(ops[i].objName + ": " + err.txt);
            }
        }
    }

    #waitTestCases()
    {
        const startTime = performance.now();
        return new Promise((resolve, reject) =>
        {
            const check = () =>
            {
                const ids = Object.keys(this.#cases);
                const unfinished = [];
                for (let i = 0; i < ids.length; i++)
                    if (!this.#cases[ids[i]].done) unfinished.push(this.#cases[ids[i]].name || ids[i]);

                if (ids.length > 0 && unfinished.length == 0) return resolve();
                if (performance.now() - startTime > DONE_TIMEOUT)
                {
                    if (ids.length == 0) return reject(new Error("no TestCase started"));
                    return reject(new Error("TestCase not done: " + unfinished.join(", ")));
                }
                setTimeout(check, 50);
            };
            check();
        });
    }

    /**
     * @returns {TestResult}
     */
    #getResult()
    {
        const testCases = this.#getCases();
        const errors = [...this.#errors];
        if (Object.keys(this.#cases).length > 0 && Object.keys(this.#asserts).length == 0) errors.push("no assert was checked");

        let failed = errors.length > 0;
        for (let i = 0; i < testCases.length; i++) if (testCases[i].numFailed > 0 || !testCases[i].done) failed = true;

        return { "state": failed ? "fail" : "pass", "error": errors.join("\n"), "testCases": testCases };
    }

    /**
     * @returns {TestCaseResult[]}
     */
    #getCases()
    {
        const byId = {};
        const caseIds = Object.keys(this.#cases);
        for (let i = 0; i < caseIds.length; i++)
        {
            const testCase = this.#cases[caseIds[i]];
            byId[caseIds[i]] = { "opId": caseIds[i], "name": testCase.name || caseIds[i], "done": testCase.done, "numPassed": 0, "numFailed": 0, "numKnownBugs": 0, "failed": [], "failedOpIds": [], "knownBugs": [], "knownBugOpIds": [] };
        }

        const assertIds = Object.keys(this.#asserts);
        for (let i = 0; i < assertIds.length; i++)
        {
            const entry = this.#asserts[assertIds[i]];
            const caseId = entry.caseId || "none";
            if (!byId[caseId]) byId[caseId] = { "name": "asserts outside of a TestCase", "done": true, "numPassed": 0, "numFailed": 0, "numKnownBugs": 0, "failed": [], "failedOpIds": [], "knownBugs": [], "knownBugOpIds": [] };

            if (entry.result.knownBug && !entry.result.passed)
            {
                byId[caseId].numKnownBugs++;
                byId[caseId].knownBugs.push(assertErrorText(entry.result));
                byId[caseId].knownBugOpIds.push(entry.result.opId);
            }
            else if (!isFailure(entry.result))
            {
                byId[caseId].numPassed++;
            }
            else
            {
                byId[caseId].numFailed++;
                byId[caseId].failed.push(assertErrorText(entry.result));
                byId[caseId].failedOpIds.push(entry.result.opId);
            }
        }
        return Object.values(byId);
    }
}

/**
 * @param {Patch} patch
 * @param {Object<string, boolean>} oldJobIds
 */
function waitLoaded(patch, oldJobIds)
{
    const startTime = performance.now();
    return new Promise((resolve, reject) =>
    {
        const check = () =>
        {
            const unfinished = [];
            const jobs = patch.loading.getList();
            for (let i = 0; i < jobs.length; i++)
                if (!oldJobIds[jobs[i].id] && !jobs[i].finished) unfinished.push(jobs[i].type + " " + jobs[i].name);

            if (unfinished.length == 0) return resolve();
            if (performance.now() - startTime > LOAD_TIMEOUT) return reject(new Error("loading timeout: " + unfinished.join(", ")));
            setTimeout(check, 100);
        };
        check();
    });
}

/**
 * @param {Patch} patch
 * @param {number} numFrames
 */
function waitFrames(patch, numFrames)
{
    const startTime = performance.now();
    const startFrame = patch.getFrameNum();
    return new Promise((resolve, reject) =>
    {
        const check = () =>
        {
            const frames = patch.getFrameNum() - startFrame;
            if (frames >= numFrames) return resolve();
            if (performance.now() - startTime > FRAMES_TIMEOUT) return reject(new Error("no frames rendered (" + frames + "/" + numFrames + ")"));
            setTimeout(check, 50);
        };
        check();
    });
}
