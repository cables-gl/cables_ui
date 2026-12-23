import { TalkerAPI, Logger } from "cables-shared-client";
import { Patch } from "cables";
import undo from "../utils/undo.js";
import { gui } from "../gui.js";
import { platform } from "../platform.js";
import namespace from "../namespaceutils.js";
import ModalDialog from "../dialogs/modaldialog.js";
import TestRunner from "./testrunner.js";

/** @typedef {import("./testrunner.js").TestResult} TestResult */

const log = new Logger("opexamples");

// example and op test patches are always loaded from the dev server
export const TEST_SERVER = { "serverUrl": "https://dev.cables.gl", "assetUrl": "https://devsandbox.cables.gl" };

/**
 * @typedef OpExample
 * @property {string} projectId
 * @property {string[]} opNames
 */

/**
 * @returns {OpExample[]}
 */
export function getOpExamples()
{
    const byId = {};
    const examples = [];
    const docs = gui.opDocs.getAll();
    for (let i = 0; i < docs.length; i++)
    {
        const id = docs[i].exampleProjectId;
        if (!id || !namespace.isCoreOp(docs[i].name)) continue;
        if (!byId[id])
        {
            byId[id] = { "projectId": id, "opNames": [] };
            examples.push(byId[id]);
        }
        byId[id].opNames.push(docs[i].name);
    }
    return examples;
}

/**
 * @param {string} projectId
 * @returns {Promise<TestResult>}
 */
export async function runOpExample(projectId)
{
    return new TestRunner().runProject(await loadProject(projectId, TEST_SERVER));
}

/**
 * replaces the ops of the current patch with the ops of a test patch, the project itself (name, file) stays the same
 * asks for confirmation first, marks the project as unsaved and adds an undo step to restore the previous ops
 * @param {string} projectId
 */
export async function loadProjectIntoPatch(projectId)
{
    const project = await loadProject(projectId, TEST_SERVER);
    const patch = gui.corePatch();

    const modal = new ModalDialog({
        "choice": true,
        "warning": true,
        "title": "Load example patch",
        "text": "This replaces all ops of the current patch with the ops of the example patch. The project itself (name, file) stays the same. The previous ops can be restored with undo."
    });

    modal.on("onSubmit", () =>
    {
        try
        {
            const oldPatch = patch.serialize({ "asObject": true });

            const applyPatch = (ser) =>
            {
                const wasPaused = undo.paused();
                undo.pause();
                try
                {
                    patch.clear();
                    gui.patchView.setCurrentSubPatch(Patch.DEFAULT_SUBPATCHID);
                    patch.deSerialize(structuredClone(ser));
                }
                finally
                {
                    if (!wasPaused) undo.resume();
                }
                gui.savedState.setUnSaved("loadProjectIntoPatch", 0);
            };

            applyPatch(project);

            undo.add({
                "title": "load example patch",
                "undo": () => { applyPatch(oldPatch); },
                "redo": () => { applyPatch(project); }
            });
        }
        catch (e)
        {
            log.warn("could not load example patch", projectId, e);
        }
    });
}

/**
 * @param {string} projectId
 * @param {{serverUrl: string, assetUrl: string}} [server] load the patch from this server instead of the platform default
 * @returns {Promise<any>}
 */
export async function loadProject(projectId, server = null)
{
    const project = await loadPatch(projectId, server);
    if (!project || !project.ops) throw new Error("could not load patch " + projectId);

    return new Promise((resolve) => { gui.serverOps.loadProjectDependencies(project, resolve); });
}

/**
 * @param {string} projectId
 * @param {{serverUrl: string, assetUrl: string}} [server]
 * @returns {Promise<any>}
 */
async function loadPatch(projectId, server = null)
{
    if (!server && !platform.isElectron())
    {
        return new Promise((resolve) =>
        {
            platform.talkerAPI.send(TalkerAPI.CMD_GET_PATCH, { "id": projectId }, (err, project) => { resolve(err ? null : project); });
        });
    }

    const serverUrl = server ? server.serverUrl : platform.getCablesDocsUrl();
    const response = await fetch(serverUrl + "/api/project/" + encodeURIComponent(projectId) + "/patch.json");
    if (!response.ok) return null;
    const project = await response.json();
    const assetUrl = server ? server.assetUrl : platform.getCommunitySandboxUrl();

    for (let i = 0; i < project.ops.length; i++)
    {
        const portsIn = project.ops[i].portsIn || [];
        for (let j = 0; j < portsIn.length; j++)
        {
            const value = portsIn[j].value;
            if (typeof value != "string") continue;
            if (value.startsWith("/assets/")) portsIn[j].value = assetUrl + value;
            else if (value.startsWith("assets/")) portsIn[j].value = assetUrl + "/" + value;
        }
    }
    return project;
}
