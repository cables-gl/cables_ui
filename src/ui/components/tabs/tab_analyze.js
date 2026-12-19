import { Events, Logger, TalkerAPI } from "cables-shared-client";
import { Port } from "cables";
import Tab from "../../elements/tabpanel/tab.js";
import FindTab from "./tab_find.js";
import { gui } from "../../gui.js";
import { platform } from "../../platform.js";
import TabPanel from "../../elements/tabpanel/tabpanel.js";
import { getHandleBarHtml } from "../../utils/handlebars.js";

/** @typedef {import("cables-shared-client").OpDirInfo} OpDirInfo */

/**
 * tab panel analyze patch shows information and statistics about the current patch
 */
export default class AnalyzePatchTab extends Events
{

    #log = new Logger("AnalyzePatchTab");

    /** @type OpDirInfo[] */
    #opdirs;

    /**
     * @param {TabPanel} tabs
     */
    constructor(tabs = null)
    {
        super();
        this._tabs = tabs || gui.mainTabs;

        this._tab = new Tab("Analyze", { "icon": "list", "infotext": "tab_logging", "padding": true, "singleton": true });
        this._tabs.addTab(this._tab, true);
        gui.maintabPanel.show(true);

        if (platform.frontendOptions.hasOpDirectories)
        {
            platform.talkerAPI.send(TalkerAPI.CMD_ELECTRON_GET_PROJECT_OPDIRS, {}, (err, r) =>
            {
                if (err)
                {
                    this.#log.warn("failed to get opdirectories", err);
                }
                else if (r && r.data)
                {
                    this.#opdirs = r.data.filter((opDir) => { return opDir.type === "user" || opDir.type === "patch" || opDir.type === "exportnamespace"; });
                }
                this._html();
            });
        }
        else
        {
            this._html();
        }
    }

    _checkPortTypes(ports)
    {
        let reports = [];
        for (let i = 0; i < ports.length; i++)
        {
            const port = ports[i];
            if (port.type == Port.TYPE_NUMBER && typeof port.get() == "string")
            {
                reports.push({
                    "opId": port.op.id,
                    "opName": port.op.name,
                    "message": ": wrong type! string in number " + port.name
                });

            }
        }
        return reports;

    }

    _html()
    {
        const templateVars = {};

        const patch = gui.corePatch();
        let errors = [];
        for (let i = 0; i < patch.ops.length; i++)
        {
            errors = errors.concat(this._checkPortTypes(patch.ops[i].portsIn));
            errors = errors.concat(this._checkPortTypes(patch.ops[i].portsOut));

        }
        templateVars.errors = errors;
        templateVars.notFoundOps = gui.serverOps.notFoundOps;
        templateVars.hasOpDirectories = platform.frontendOptions.hasOpDirectories;

        const opsCount = {};
        for (let i = 0; i < patch.ops.length; i++)
        {
            const opName = patch.ops[i].objName;
            opsCount[opName] = opsCount[opName] || 0;
            opsCount[opName]++;
        }
        templateVars.opsCount = patch.ops.length;
        templateVars.opsUnique = Object.keys(opsCount).length;

        let numStacked = 0;
        let numStackCopies = 0;
        for (let i = 0; i < patch.ops.length; i++)
        {
            if (!patch.ops[i].isStacked) continue;
            numStacked++;
            numStackCopies += patch.ops[i].getNumStacks() - 1;
        }
        if (numStacked > 0)
        {
            templateVars.numStacked = numStacked;
            templateVars.numStackCopies = numStackCopies;
            templateVars.numStackInstances = (patch.ops.length + numStackCopies);
        }

        const ops = patch.ops;
        const assets = {};
        let assetCount = 0;
        for (let i = 0; i < ops.length; i++)
        {
            for (let j = 0; j < ops[i].portsIn.length; j++)
            {
                if (ops[i].portsIn[j].uiAttribs && ops[i].portsIn[j].uiAttribs.display && ops[i].portsIn[j].uiAttribs.display === "file")
                {
                    const asset = ops[i].portsIn[j].get();
                    if (asset && asset !== "0")
                    {
                        assets[asset] = assets[asset] || 0;
                        assets[asset]++;
                        assetCount++;
                    }
                }
            }
        }
        templateVars.assetCount = assetCount;
        templateVars.assetsUnique = Object.keys(assets).length;

        let hasOpTypes = false;
        {
            let arr = FindTab.searchOutDated(gui.corePatch().ops, []);
            if (arr.length > 0)
            {
                templateVars.outdatedOps = arr.length;
                hasOpTypes = true;
            }
        }
        {
            let arr = FindTab.searchPatchOps(gui.corePatch().ops, []);
            if (arr.length > 0)
            {
                templateVars.patchOps = arr.length;
                hasOpTypes = true;
            }
        }
        {
            let arr = FindTab.searchUserOps(gui.corePatch().ops, []);
            if (arr.length > 0)
            {
                templateVars.userOps = arr.length;
                hasOpTypes = true;
            }
        }
        {
            let arr = FindTab.searchTeamOps(gui.corePatch().ops, []);
            if (arr.length > 0)
            {
                templateVars.teamOps = arr.length;
                hasOpTypes = true;
            }
        }
        {
            let arr = FindTab.searchExtensionOps(gui.corePatch().ops, []);
            if (arr.length > 0)
            {
                templateVars.extensionOps = arr.length;
                hasOpTypes = true;
            }
        }
        {
            let numHidden = 0;
            for (let i = 0; i < patch.ops.length; i++)
            {
                if (patch.ops[i].uiAttribs.hidden) numHidden++;
            }
            templateVars.hiddenOps = numHidden;
            if (numHidden) hasOpTypes = true;
        }
        templateVars.hasOpTypes = hasOpTypes;

        templateVars.variables = Object.keys(CABLES.patch.getVars()).length;

        let numKeys = 0;
        let numAnims = 0;
        let numAnimOps = {};
        for (let i = 0; i < patch.ops.length; i++)
        {
            const op = patch.ops[i];
            for (let j = 0; j < op.portsIn.length; j++)
            {
                if (op.portsIn[j].isAnimated())
                {
                    numAnimOps[i] = true;
                    numAnims++;
                    numKeys += op.portsIn[j].anim.keys.length;
                }
            }

        }
        templateVars.numAnimOps = Object.keys(numAnimOps).length;
        templateVars.numAnims = numAnims;
        templateVars.numKeys = numKeys;

        let opscountSorted = [];
        for (const i in opsCount) opscountSorted.push({ "name": i, "count": opsCount[i] });
        opscountSorted.sort((b, a) => { return a.count - b.count; });

        templateVars.mostUsedOps = [];
        for (let i = 0; i < Math.min(25, opscountSorted.length); i++)
        {
            templateVars.mostUsedOps.push({
                "count": opscountSorted[i].count,
                "opName": opscountSorted[i].name
            });
        }

        if (platform.frontendOptions.hasOpDirectories)
        {
            templateVars.opDirs = [];
            if (this.#opdirs)
            {
                this.#opdirs.forEach((opDir) =>
                {
                    if (opDir.numUsedOps)
                    {
                        const dir = {
                            "dir": opDir.dir,
                            "ops": []
                        };

                        const dirOpNames = opDir.opNames;
                        dirOpNames.forEach((dirOpName) =>
                        {
                            if (opsCount[dirOpName])
                            {
                                dir.ops.push({
                                    "count": opsCount[dirOpName],
                                    "opName": dirOpName
                                });
                            }
                        });
                        templateVars.opDirs.push(dir);
                    }
                });
            }
        }

        const subpatchNumOps = {};
        for (let i = 0; i < patch.ops.length; i++)
        {
            const key = patch.ops[i].uiAttribs.subPatch || "root";

            subpatchNumOps[key] = subpatchNumOps[key] || 0;
            subpatchNumOps[key]++;
        }

        templateVars.subpatchOps = [];
        for (const i in subpatchNumOps)
        {
            templateVars.subpatchOps.push({
                "count": subpatchNumOps[i],
                "opName": i
            });
        }

        /// /////////////////////////////////////////////////
        const serializeSizes = [];
        for (let i = 0; i < patch.ops.length; i++)
        {
            const str = JSON.stringify(patch.ops[i].getSerialized());
            serializeSizes.push({
                "name": patch.ops[i].objName,
                "id": patch.ops[i].id,
                "size": str.length
            });
        }
        serializeSizes.sort((a, b) =>
        {
            return b.size - a.size;
        });

        templateVars.serializeSizes = [];
        for (let i = 0; i < Math.min(25, serializeSizes.length); i++)
        {
            const s = Math.round(serializeSizes[i].size / 1024);
            if (s > 1)
            {
                templateVars.serializeSizes.push({
                    "size": s,
                    "opId": serializeSizes[i].id,
                    "opName": serializeSizes[i].name
                });
            }
        }
        this._tab.html(getHandleBarHtml("tab_analyzepatch", templateVars));
    }
}
