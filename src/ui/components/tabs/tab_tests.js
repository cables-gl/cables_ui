import { Logger, ele } from "cables-shared-client";
import Tab from "../../elements/tabpanel/tab.js";
import TabPanel from "../../elements/tabpanel/tabpanel.js";
import { editorSession } from "../../elements/tabpanel/editor_session.js";
import { sendTestResults } from "../../tests/optests.js";
import { TEST_SOURCES } from "../../tests/testsources.js";
import { gui } from "../../gui.js";
import { platform } from "../../platform.js";
import { loadProjectIntoPatch } from "../../tests/opexamples.js";

/** @typedef {import("../../tests/testsources.js").TestSource} TestSource */
/** @typedef {import("../../tests/testsources.js").TestEntry} TestEntry */
/** @typedef {import("../../tests/testrunner.js").TestCaseResult} TestCaseResult */

const STATE_LABELS = { "pass": "pass", "fail": "fail", "knownbug": "known bug", "pending": "pending", "running": "running" };

/**
 * the same tab for all kinds of tests, a source from TEST_SOURCES lists the entries and runs them
 */
export default class TestsTab
{
    #log = new Logger("tests");
    #filter = "";
    #sourceName = "";

    /** @type {TestSource} */
    #source = null;
    #tab = null;
    #listEle = null;
    #summaryEle = null;
    #examples = [];
    #rowEles = {};
    #results = {};
    #running = false;
    #stop = false;
    #current = 0;
    #currentTitle = "";
    #total = 0;
    #startTime = 0;
    #commandIds = [];

    /**
     * @param {TabPanel} tabs
     * @param {any} [data]
     */
    constructor(tabs, data = {})
    {
        this.#sourceName = data.source;
        this.#source = TEST_SOURCES[data.source];

        this.#tab = new Tab(this.#source.title, { "icon": "check", "singleton": true, "padding": true });
        if (tabs.addTab(this.#tab, true) != this.#tab) return;

        this.#filter = data.filter || "";
        this.#rememberSession();
        this.#tab.on(Tab.EVENT_CLOSE, () =>
        {
            this.#stop = true;
            this.#removeCommands();
            editorSession.remove(this.#source.sessionName, this.#source.sessionName);
        });

        // buttons and commands (command palette, mcp) do the same, the commands exist as long as the tab is open
        const title = this.#tab.title;
        const actions = [
            { "label": "Run all", "cmd": title + ": run all", "func": async () => { await this.run(this.#getFiltered()); return this.getReport(); } },
            { "label": "Run failed", "cmd": title + ": run failed", "func": async () => { await this.runFailed(); return this.getReport(); } },
            { "label": "Stop", "cmd": title + ": stop", "func": () => { this.#stop = true; return "stopping"; } },
            { "label": "Randomize", "cmd": title + ": randomize", "func": () => { this.randomize(); return "randomized"; } },
            { "cmd": title + ": report", "func": () => { return this.getReport(); } }
        ];
        for (let i = 0; i < actions.length; i++)
        {
            if (actions[i].label) this.#tab.addButton(actions[i].label, actions[i].func);
            this.#commandIds.push(gui.cmdPalette.addDynamic("debug", actions[i].cmd, actions[i].func, "check"));
        }

        this.#tab.html("<div class=\"tabContentScrollContainer testsTab\"><div class=\"testsSummary sticky\"></div><input class=\"medium info testsFilter\" type=\"search\" placeholder=\"filter\"/><table class=\"testsTable\"><thead><tr><th>Status</th><th>Test</th><th>Passed</th><th>Failed</th><th>Known Bugs</th><th>Asserts</th></tr></thead></table></div>");
        this.#summaryEle = this.#tab.contentEle.querySelector(".testsSummary");
        this.#listEle = this.#tab.contentEle.querySelector(".testsTable");

        const filterEle = this.#tab.contentEle.querySelector(".testsFilter");
        filterEle.value = this.#filter;
        filterEle.addEventListener("input", () => { this.#setFilter(filterEle.value); });

        this.#loadEntries();
    }

    #loadEntries()
    {
        this.#source.load().then((entries) =>
        {
            this.#examples = entries;
            this.#showEntries();
        }).catch((e) => { this.#summaryEle.innerText = e.message; });
    }

    #showEntries()
    {
        for (let i = 0; i < this.#examples.length; i++) this.#addRow(this.#examples[i]);
        this.#applyFilter();
    }

    #removeCommands()
    {
        for (let i = 0; i < this.#commandIds.length; i++) gui.cmdPalette.removeDynamic(this.#commandIds[i]);
        this.#commandIds = [];
    }

    /**
     * text report of the current results, failing patches with their TestCases and failing asserts
     * @returns {string}
     */
    getReport()
    {
        const examples = this.#getFiltered();
        const lines = [];
        let numPatches = 0;
        let numFailedPatches = 0;
        let numPassed = 0;
        let numFailed = 0;
        let numKnownBugs = 0;
        let numPending = 0;

        for (let i = 0; i < examples.length; i++)
        {
            const result = this.#results[examples[i].id];
            if (!result || result.state == "pending" || result.state == "running")
            {
                numPending++;
                continue;
            }
            numPatches++;
            const failed = result.state == "fail";
            if (failed) numFailedPatches++;
            lines.push((failed ? "FAILED " : "ok     ") + examples[i].title + (examples[i].url ? " (" + examples[i].id + ")" : ""));
            if (result.error) lines.push("  ERROR " + result.error.split("\n").join("\n  "));

            const cases = result.testCases || [];
            for (let j = 0; j < cases.length; j++)
            {
                const c = cases[j];
                numPassed += c.numPassed;
                numFailed += c.numFailed;
                numKnownBugs += c.numKnownBugs || 0;
                if (!failed) continue;
                lines.push("  " + c.name + (c.done ? "" : " (NOT DONE)") + ": " + c.numPassed + " passed, " + c.numFailed + " failed, " + (c.numKnownBugs || 0) + " known bugs");
                for (let k = 0; k < c.failed.length; k++) lines.push("    FAIL " + c.failed[k]);
            }
        }

        let head = numPatches + " " + this.#source.entryName + ", " + numFailedPatches + " failed. asserts: " + numPassed + " passed, " + numFailed + " failed, " + numKnownBugs + " known bugs";
        if (numPending) head += ", " + numPending + " not run";
        if (this.#running) head += ", still running " + this.#current + "/" + this.#total;
        lines.unshift(head);
        return lines.join("\n");
    }

    #rememberSession()
    {
        editorSession.rememberOpenEditor(this.#source.sessionName, this.#source.sessionName, { "source": this.#sourceName, "filter": this.#filter }, true);
    }

    /**
     * @param {string} filter
     */
    #setFilter(filter)
    {
        this.#filter = filter;
        this.#rememberSession();
        this.#applyFilter();
    }

    /**
     * @param {TestEntry} example
     */
    #matchesFilter(example)
    {
        const filter = this.#filter.toLowerCase();
        if (!filter) return true;
        return example.title.toLowerCase().includes(filter);
    }

    #getFiltered()
    {
        const examples = [];
        for (let i = 0; i < this.#examples.length; i++)
            if (this.#matchesFilter(this.#examples[i])) examples.push(this.#examples[i]);
        return examples;
    }

    #applyFilter()
    {
        for (let i = 0; i < this.#examples.length; i++)
        {
            const rowEle = this.#rowEles[this.#examples[i].id];
            if (this.#matchesFilter(this.#examples[i])) rowEle.classList.remove("hidden");
            else rowEle.classList.add("hidden");
        }
        this.#updateSummary();
    }

    randomize()
    {
        if (this.#running) return;
        for (let i = this.#examples.length - 1; i > 0; i--)
        {
            const j = Math.floor(Math.random() * (i + 1));
            const tmp = this.#examples[i];
            this.#examples[i] = this.#examples[j];
            this.#examples[j] = tmp;
        }
        for (let i = 0; i < this.#examples.length; i++) this.#listEle.appendChild(this.#rowEles[this.#examples[i].id]);
    }

    async runFailed()
    {
        const failed = [];
        const examples = this.#getFiltered();
        for (let i = 0; i < examples.length; i++)
            if (this.#results[examples[i].id] && this.#results[examples[i].id].state == "fail") failed.push(examples[i]);
        return this.run(failed);
    }

    /**
     * @param {TestEntry[]} examples
     */
    async run(examples)
    {
        if (this.#running || examples.length == 0) return;
        this.#running = true;
        this.#stop = false;
        this.#current = 0;
        this.#total = examples.length;
        this.#startTime = performance.now();

        for (let i = 0; i < examples.length; i++) this.#setResult(examples[i].id, "pending");

        for (let i = 0; i < examples.length; i++)
        {
            if (this.#stop) break;
            const example = examples[i];
            this.#current = i + 1;
            this.#currentTitle = example.title;
            this.#setResult(example.id, "running");
            try
            {
                // eslint-disable-next-line no-await-in-loop
                const result = await this.#source.run(example);
                if (result.state == "fail") this.#log.warn("failed:", example.title, result.error);
                this.#setResult(example.id, result.state, result.error, result.testCases);
            }
            catch (e)
            {
                // e.g. the patch could not be loaded, the runners themselves do not throw
                this.#log.warn("failed:", example.title, e.message);
                this.#setResult(example.id, "fail", e.message, []);
            }
        }

        this.#running = false;
        this.#updateSummary();

        if (this.#source.sendResults) sendTestResults(this.#getDiscordReport(examples));
    }

    /**
     * @param {TestEntry[]} examples
     * @returns {string}
     */
    #getDiscordReport(examples)
    {
        const failedLines = [];
        let numFailedPatches = 0;
        let numPassed = 0;
        let numFailed = 0;
        let numKnownBugs = 0;

        for (let i = 0; i < examples.length; i++)
        {
            const result = this.#results[examples[i].id];
            if (!result) continue;
            const cases = result.testCases || [];
            for (let j = 0; j < cases.length; j++)
            {
                numPassed += cases[j].numPassed;
                numFailed += cases[j].numFailed;
                numKnownBugs += cases[j].numKnownBugs || 0;
            }
            if (result.state != "fail") continue;

            numFailedPatches++;
            if (examples[i].url) failedLines.push("🔴 **" + examples[i].title + "** [" + examples[i].id + "](<" + examples[i].url + ">)");
            else failedLines.push("🔴 **" + examples[i].title + "**");
            if (result.error) failedLines.push("> " + result.error.split("\n")[0]);
            for (let j = 0; j < cases.length; j++)
            {
                const c = cases[j];
                if (c.numFailed == 0 && c.done) continue;
                failedLines.push("> " + c.name + (c.done ? "" : " (not finished)"));
                for (let k = 0; k < c.failed.length; k++) failedLines.push("> - " + c.failed[k]);
            }
        }

        const lines = [];
        if (numFailedPatches == 0) lines.push("🟢 **" + this.#tab.title + "**: all " + examples.length + " " + this.#source.entryName + " passed");
        else lines.push("🔴 **" + this.#tab.title + "**: " + numFailedPatches + " of " + examples.length + " " + this.#source.entryName + " failed");
        let asserts = "asserts: " + numPassed + " passed · " + numFailed + " failed";
        if (numKnownBugs) asserts += " · 🟡 " + numKnownBugs + " known bugs";
        if (this.#stop) asserts += " · stopped";
        lines.push(asserts);
        if (failedLines.length) lines.push("", ...failedLines);
        return lines.join("\n");
    }

    /**
     * @param {TestEntry} example
     */
    #addRow(example)
    {
        const bodyEle = document.createElement("tbody");
        bodyEle.classList.add("testsTest");
        this.#listEle.appendChild(bodyEle);
        this.#rowEles[example.id] = bodyEle;
        this.#renderRows(example, "", "", null);
    }

    /**
     * @param {string} id
     */
    #getExample(id)
    {
        for (let i = 0; i < this.#examples.length; i++)
            if (this.#examples[i].id == id) return this.#examples[i];
        return null;
    }

    /**
     * @param {string} id
     * @param {string} state
     * @param {string} [errorText]
     * @param {TestCaseResult[]} [testCases]
     */
    #setResult(id, state, errorText, testCases)
    {
        this.#results[id] = { "state": state, "error": errorText, "numKnownBugs": countKnownBugs(testCases), "testCases": testCases || [] };
        this.#renderRows(this.#getExample(id), state, errorText, testCases);

        this.#updateSummary();
    }

    /**
     * @param {TestEntry} example
     * @param {string} state
     * @param {string} errorText
     * @param {TestCaseResult[]} testCases
     */
    #renderRows(example, state, errorText, testCases)
    {
        const bodyEle = this.#rowEles[example.id];
        bodyEle.innerHTML = "";

        let numPassed = 0;
        let numFailed = 0;
        let numKnownBugs = 0;
        if (testCases)
        {
            for (let i = 0; i < testCases.length; i++)
            {
                numPassed += testCases[i].numPassed;
                numFailed += testCases[i].numFailed;
                numKnownBugs += testCases[i].numKnownBugs || 0;
            }
        }

        let displayState = state;
        if (state == "pass" && numKnownBugs > 0) displayState = "knownbug";

        const titleEle = document.createElement("a");
        titleEle.innerText = example.title;
        ele.clickable(titleEle, () => { this.run([example]); });

        const testEle = document.createElement("span");
        testEle.append(titleEle);
        if (example.url)
        {
            const linkEle = document.createElement("a");
            linkEle.classList.add("link");
            linkEle.innerText = example.id;
            ele.clickable(linkEle, () => { window.open(example.url, "_blank"); });
            testEle.append(" (", linkEle, ")");

            if (platform.isElectron())
            {
                const loadEle = document.createElement("a");
                loadEle.classList.add("link");
                loadEle.innerText = "load";
                ele.clickable(loadEle, () =>
                {
                    loadProjectIntoPatch(example.id).catch((e) => { this.#log.warn("could not load", example.id, e.message); });
                });
                testEle.append(" ", loadEle);
            }
        }

        const rowEle = createRow("testsPatchRow", displayState, testEle, testCases ? [numPassed, numFailed, numKnownBugs] : null);
        bodyEle.appendChild(rowEle);

        if (testCases)
        {
            for (let i = 0; i < testCases.length; i++)
            {
                const testCase = testCases[i];
                const caseKnownBugs = testCase.numKnownBugs || 0;
                let caseState = "pass";
                if (caseKnownBugs > 0) caseState = "knownbug";
                if (testCase.numFailed > 0 || !testCase.done) caseState = "fail";

                let name = testCase.name;
                if (!testCase.done) name += ", not finished";
                bodyEle.appendChild(createRow("testsCaseRow", caseState, opLink(name, testCase.opId), [testCase.numPassed, testCase.numFailed, caseKnownBugs]));

                for (let j = 0; j < testCase.failed.length; j++) bodyEle.appendChild(createDetailRow("testsAssertFail", opLink(testCase.failed[j], testCase.failedOpIds?.[j])));
                for (let j = 0; j < (testCase.knownBugs || []).length; j++) bodyEle.appendChild(createDetailRow("testsAssertKnownBug", opLink(testCase.knownBugs[j], testCase.knownBugOpIds?.[j])));
            }
        }

        if (errorText)
        {
            const errEle = document.createElement("pre");
            errEle.classList.add("testsError");
            errEle.innerText = errorText;
            bodyEle.appendChild(createDetailRow("testsErrorRow", errEle));
        }
    }

    #updateSummary()
    {
        let numPassed = 0;
        let numFailed = 0;
        let numKnownBugs = 0;
        const examples = this.#getFiltered();
        for (let i = 0; i < examples.length; i++)
        {
            const result = this.#results[examples[i].id];
            if (!result) continue;
            if (result.state == "pass") numPassed++;
            if (result.state == "fail") numFailed++;
            numKnownBugs += result.numKnownBugs;
        }

        let html = examples.length + (" " + this.#source.entryName + " ");
        if (this.#running) html += "running " + this.#current + "/" + this.#total + "... ";
        html += "<span class=\"pass\">" + numPassed + " passed</span> ";
        html += "<span class=\"fail\">" + numFailed + " failed</span> ";
        if (numKnownBugs > 0) html += "<span class=\"knownbug\">" + numKnownBugs + " known bugs</span> ";
        if (!this.#running && this.#startTime) html += "in " + Math.round((performance.now() - this.#startTime) / 1000) + "s";
        if (this.#running)
        {
            const titleEle = document.createElement("div");
            titleEle.classList.add("testsCurrent");
            titleEle.innerText = this.#currentTitle;
            html += titleEle.outerHTML;
            html += "<div class=\"testsProgress\"><div style=\"width:" + (100 * (this.#current - 1) / this.#total) + "%\"></div></div>";
        }
        this.#summaryEle.innerHTML = html;
    }
}

/**
 * @param {TestCaseResult[]} [testCases]
 */
function countKnownBugs(testCases)
{
    let num = 0;
    if (!testCases) return num;
    for (let i = 0; i < testCases.length; i++) num += testCases[i].numKnownBugs || 0;
    return num;
}

/**
 * runs of other patches delete their ops afterwards, only ops still in the patch can be jumped to
 * @param {string} text
 * @param {string} [opId]
 * @returns {string|HTMLElement}
 */
function opLink(text, opId)
{
    if (!opId || !gui.corePatch().getOpById(opId)) return text;
    const buttonEle = document.createElement("a");
    buttonEle.classList.add("iconbutton");
    buttonEle.innerHTML = "<span class=\"icon icon-op\"></span>";
    ele.clickable(buttonEle, () => { gui.patchView.gotoOp(opId); });

    const spanEle = document.createElement("span");
    spanEle.append(buttonEle, " ", text);
    return spanEle;
}

/**
 * @param {string} className
 * @param {string} state
 * @param {string|HTMLElement} content
 * @param {number[]} counts
 */
function createRow(className, state, content, counts)
{
    const rowEle = document.createElement("tr");
    rowEle.classList.add(className);
    if (state) rowEle.classList.add(state);

    const statusEle = document.createElement("td");
    statusEle.classList.add("testsStatus");
    if (state) statusEle.classList.add(state);
    statusEle.innerText = STATE_LABELS[state] || "";
    rowEle.appendChild(statusEle);

    const testEle = document.createElement("td");
    testEle.append(content);
    rowEle.appendChild(testEle);

    const countClasses = ["", "fail", "knownbug"];
    for (let i = 0; i < 3; i++)
    {
        const countEle = document.createElement("td");
        countEle.classList.add("testsCount");
        if (counts)
        {
            countEle.innerText = String(counts[i]);
            if (countClasses[i] && counts[i] > 0) countEle.classList.add(countClasses[i]);
        }
        rowEle.appendChild(countEle);
    }

    const totalEle = document.createElement("td");
    totalEle.classList.add("testsCount");
    if (counts) totalEle.innerText = String(counts[0] + counts[1] + counts[2]);
    rowEle.appendChild(totalEle);
    return rowEle;
}

/**
 * @param {string} className
 * @param {string|HTMLElement} content
 */
function createDetailRow(className, content)
{
    const rowEle = document.createElement("tr");
    rowEle.classList.add(className);
    rowEle.appendChild(document.createElement("td"));
    const cellEle = document.createElement("td");
    cellEle.colSpan = 5;
    cellEle.append(content);
    rowEle.appendChild(cellEle);
    return rowEle;
}
