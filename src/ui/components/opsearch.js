import { Events } from "cables-shared-client";
import { CgContext } from "cables-corelibs";
import { Link, Patch, Port, utils } from "cables";
import defaultOps from "../defaultops.js";
import namespace from "../namespaceutils.js";
import opNames from "../opnameutils.js";
import { gui } from "../gui.js";
import { platform } from "../platform.js";

/**
 * @typedef OpSearchListItem
 * @property {string|number} opId simpleId if op has no doc
 * @property {string} name full op name, e.g. Ops.Math.Sum
 * @property {string} summary
 * @property {string} tags
 * @property {string} [description] collections only
 * @property {string} [collectionOpNames] lowercase, space separated op names of a collection
 * @property {string} nscolor namespace css class name
 * @property {boolean} isOp false for collections
 * @property {boolean} userOp
 * @property {boolean} devOp
 * @property {boolean} extensionOp
 * @property {boolean} teamOp
 * @property {boolean} patchOp
 * @property {boolean} isExtension
 * @property {boolean} isTeamNamespace
 * @property {boolean} isCollection
 * @property {string} shortName
 * @property {string} nameSpace
 * @property {string[]} namespaces all parent namespaces, e.g. ["Ops.Math"]
 * @property {string} oldState "", "OLD" or "DEPREC"
 * @property {string} lowercasename
 * @property {string} buttonText
 * @property {string} type "op", "team", "extension" or "patchop"
 * @property {number} pop popularity
 * @property {string} [teamName] collections only
 * @property {string} [teamLink] collections only
 * @property {string} [teamId] collections only
 * @property {number} [numOps] collections only
 * @property {string[]} [ops] collections only
 * @property {number} [id] index in list, set by buildList
 * @property {boolean} [old] deprecated or outdated version
 * @property {string} [abbrev] abbreviation of shortName
 * @property {string} [_summary] lowercase search cache
 * @property {string} [_shortName] lowercase search cache
 * @property {string} [_lowerCaseName] lowercase search cache
 * @property {string} [_nameSpace] lowercase search cache
 * @property {string} [_nameSpaceFull] lowercase search cache
 * @property {number} [score] search score
 * @property {string} [scoreDebug] html explaining the score
 * @property {HTMLElement} [element] result element in opselect
 * @property {boolean} [elementHidden]
 */

/** @typedef NewOpOptions
  * @property {Link} [linkNewLink]
  * @property {Port} [linkNewOpToPort]
  */

/** Searches through the op docs, e.g. for the op select dialog. */
export default class OpSearch extends Events
{

    /** @type {NewOpOptions} */
    newOpOptions = {};
    constructor()
    {
        super();

        /** @type {OpSearchListItem[]} */
        this._list = null;
        this._wordsDb = null;
        this.numPatchops = 0;
        this.originalSearch = "";
        this.hideUserOps = false;
    }

    /** @returns {OpSearchListItem[]} */
    get list()
    {
        return this._list;
    }

    resetList()
    {
        this._list = null;
    }

    buildList()
    {
        const perf = gui.uiProfiler.start("opsearch.getlist");

        const codeOpNames = this._getOpsNamesFromCode([], "Ops", Ops, "");
        let items = this._createListItemsByNames(codeOpNames);

        const docOpName = gui.opDocs.getOpDocs().map((ext) => { return ext.name; });
        items = items.concat(this._createListItemsByNames(docOpName, items));

        const extensionNames = gui.opDocs.getExtensions().map((ext) => { return ext.name; });
        items = items.concat(this._createListItemsByNames(extensionNames, items));

        const teamNamespaces = gui.opDocs.getTeamNamespaces().map((ext) => { return ext.name; });
        items = items.concat(this._createListItemsByNames(teamNamespaces, items));

        const ns = platform.getPatchOpsNamespace();
        const patchOpNames = gui.opDocs.getNamespaceDocs(ns).map((ext) => { return ext.name; });

        this.numPatchops = utils.uniqueArray(patchOpNames || []).length;
        items = items.concat(this._createListItemsByNames(patchOpNames, items));

        const newList = {};
        items.forEach((item) =>
        {
            if (!newList.hasOwnProperty(item.opId))
            {
                newList[item.opId] = item;
            }
        });

        this._list = Object.values(newList);
        this._list.sort((a, b) => { return b.pop - a.pop; });
        perf.finish();

        /// --------------

        let maxPop = 0;

        for (let i = 0; i < this._list.length; i++)
        {
            if (!this._list[i].shortName) this._list[i].shortName = this._list[i].name;

            maxPop = Math.max(this._list[i].pop || 0, maxPop);
            this._list[i].id = i;
            this._list[i].summary = this._list[i].summary || "";
            this._list[i]._summary = this._list[i].summary.toLowerCase();
            this._list[i]._shortName = this._list[i].shortName.toLowerCase();
            this._list[i]._lowerCaseName = this._list[i].name.toLowerCase();
            this._list[i]._nameSpace = this._list[i].nameSpace.toLowerCase() + ".";
            this._list[i]._nameSpaceFull = this._list[i].nameSpace.toLowerCase() + "." + this._list[i].shortName.toLowerCase();

            const opdoc = gui.opDocs.getOpDocByName(this._list[i].name);
            if (namespace.isDeprecatedOp(this._list[i].name) || (opdoc && opdoc.oldVersion)) this._list[i].old = true;
        }
        this._rebuildWordList();
        CABLES.UI.OPSELECT.maxPop = maxPop;
    }

    /**
     * @param {number} wordIndex
     * @param {string} orig
     * @param {OpSearchListItem[]} list
     * @param {string} query
     */
    _searchWord(wordIndex, orig, list, query)
    {
        if (!query || query === " " || query === "") return;

        const perf = gui.uiProfiler.start("opsearch._searchWord");

        for (let i = 0; i < list.length; i++)
        {
            if (wordIndex > 0 && list[i].score === 0) continue; // when second word was found, but first was not

            let scoreDebug = "<b>Query: " + query + " </b><br/>";
            let found = false;
            let points = 0;

            if (query.length == 36 && list[i].opId == query)
            {
                found = true;
                scoreDebug += "+2 op id<br/>";
                points += 2;
            }

            if (list[i].lowercasename.indexOf(query) > -1)
            {
                if (list[i].name === defaultOps.glMainloop)
                {
                    found = true;
                    scoreDebug += "+2 vip op<br/>";
                    points += 2;
                }
            }

            if (this.preferGApi == CgContext.API_WEBGL)
            {
                if (list[i].name.startsWith(defaultOps.prefixes.webgpu))
                {
                    found = true;
                    scoreDebug += "-5 different graphics api<br/>";
                    points -= 5;
                }
            }
            else if (this.preferGApi == CgContext.API_WEBGPU)
            {
                if (list[i].name.startsWith(defaultOps.prefixes.webgl))
                {
                    found = true;
                    scoreDebug += "-5 different graphics api<br/>";
                    points -= 5;
                }
            }

            if (list[i].abbrev && list[i].abbrev.indexOf(orig) === 0)
            {
                found = true;
                let p = 4;
                if (orig.length === 2)p = 12;
                if (orig.length === 3)p = 10;
                if (orig.length === 4)p = 8;

                if (query === query.toUpperCase())
                {
                    const ppo = 5;
                    p += ppo;
                    scoreDebug += "+" + ppo + " uppercase abbreviation<br/>";
                }

                scoreDebug += "+" + p + " abbreviation<br/>";

                points += p;
            }

            if (list[i].userOp && this.hideUserOps) continue;

            if (list[i].tags.indexOf(query) > -1)
            {
                found = true;
                points += 0.5;
                scoreDebug += "+0.5 found in tags (" + query + ")<br/>";
            }

            if (list[i]._summary.indexOf(query) > -1)
            {
                found = true;
                points += 1;
                scoreDebug += "+1 found in summary (" + query + ")<br/>";
            }

            if (list[i]._nameSpace.indexOf(query) > -1)
            {
                found = true;
                points += 1;
                scoreDebug += "+1 found in namespace (" + query + ")<br/>";
            }

            if (list[i]._shortName.indexOf(query) > -1)
            {
                found = true;
                points += 4;
                scoreDebug += "+4 found in shortname (" + query + ")<br/>";
            }

            if (list[i]._shortName.startsWith(query))
            {
                found = true;
                points += 2;
                scoreDebug += "+2 query startswith shortname<br/>";
            }

            if (list[i]._shortName.endsWith(query))
            {
                found = true;
                points += 2;
                scoreDebug += "+2 query endsWith shortname<br/>";
            }

            if (orig.length > 1 && list[i]._lowerCaseName.indexOf(orig) > -1)
            {
                found = true;
                points += 2;
                scoreDebug += "+2 found full namespace (" + query + ")<br/>";
            }

            if (points == 0)
            {
                if (list[i]._lowerCaseName.indexOf(query) > -1)
                {
                    found = true;
                    points += 2;
                    scoreDebug += "+2 found full namespace (" + query + ")<br/>";
                }
            }

            if (list[i].collectionOpNames && list[i].collectionOpNames.indexOf(orig) > -1)
            {
                found = true;
                points += 1;
                scoreDebug += "+1 is op in collection (" + query + ")<br/>";
            }
            if (list[i].tags)
            {

            }

            if (found)
            {
                if (this.newOpOptions)
                {
                    const firstportfitspoints = 3;
                    const firstportfitsText = "+3 First Port fits<br/>";

                    const docs = gui.opDocs.getOpDocByName(list[i].name);

                    // if (docs && docs.hasOwnProperty("version"))
                    // {
                    //     const p = docs.version * 0.01;
                    //     points += p;
                    //     scoreDebug += "+" + p + " version<br/>";
                    // }

                    /// ////////////////////
                    // namespace similarity

                    let linkPortIn = null;
                    let linkPortOut = null;
                    if (this.newOpOptions.linkNewLink)
                    {
                        linkPortIn = this.newOpOptions.linkNewLink.portIn;
                        linkPortOut = this.newOpOptions.linkNewLink.portOut;
                    }

                    let nspoints = 0;
                    if (this.newOpOptions.linkNewOpToPort)
                    {
                        if (this.newOpOptions.linkNewOpToPort.op)
                            for (let nsi = 0; nsi < list[i].namespaces.length; nsi++)
                            {
                                if (!this.newOpOptions.linkNewOpToPort.op.objName.startsWith(list[i].namespaces[nsi])) break;
                                nspoints++;
                            }
                    }

                    const linksToGl =
                        (this.newOpOptions.linkNewOpToPort && this.newOpOptions.linkNewOpToPort.op && this.newOpOptions.linkNewOpToPort.op.objName.startsWith("Ops.Gl")) ||
                        (linkPortIn && linkPortIn.op.objName.startsWith("Ops.Gl")) ||
                        (linkPortOut && linkPortOut.op.objName.startsWith("Ops.Gl"));

                    if (list[i].nameSpace.startsWith("Ops.Graphics") && linksToGl)
                    {
                        scoreDebug += "+2 compatible namespace similarity<br/>";
                        nspoints += 2;
                    }

                    if (linkPortIn)
                        for (let nsi = 0; nsi < list[i].namespaces.length; nsi++)
                        {
                            if (!linkPortIn.op.objName.startsWith(list[i].namespaces[nsi])) break;
                            nspoints++;
                        }

                    if (linkPortOut)
                        for (let nsi = 0; nsi < list[i].namespaces.length; nsi++)
                        {
                            if (!linkPortOut.op.objName.startsWith(list[i].namespaces[nsi])) break;
                            nspoints++;
                        }

                    if (nspoints > 0)
                    {
                        points += nspoints;
                        scoreDebug += "+" + nspoints + " namespace similarity<br/>";
                    }

                    /// ////////////////////
                    if (docs && docs.layout && docs.layout.portsIn && docs.layout.portsOut && docs.layout.portsIn.length > 0 && docs.layout.portsOut.length > 0)
                    {

                        // when inserting into link - find fitting ports
                        if (linkPortIn && linkPortOut)
                        {
                            let foundPortTypeIn = false;
                            for (let j = 0; j < docs.layout.portsIn.length; j++)
                            {
                                if (docs.layout.portsIn[j] && docs.layout.portsIn[j].type == linkPortIn.type)
                                {
                                    foundPortTypeIn = true;
                                    break;
                                }
                            }

                            let foundPortTypeOut = false;
                            for (let j = 0; j < docs.layout.portsOut.length; j++)
                            {
                                if (docs.layout.portsOut[j] && docs.layout.portsOut[j].type == linkPortOut.type)
                                {
                                    foundPortTypeOut = true;
                                    break;
                                }
                            }

                            if (
                                docs.layout.portsIn[0] && docs.layout.portsOut[0] &&
                                docs.layout.portsIn[0].type == linkPortOut.type &&
                                docs.layout.portsOut[0].type == linkPortIn.type
                            )
                            {
                                points += firstportfitspoints;
                                scoreDebug += firstportfitsText;
                            }

                            if (!foundPortTypeOut && !foundPortTypeIn)
                            {
                                points -= 5.0; // seems harsh, but is only used when dragging a port, so it should be fine...
                                scoreDebug += "-5.0 no compatible port found<br/>";
                            }
                        }

                        // when dragging a port - find fitting  input/output port
                        if (this.newOpOptions.linkNewOpToPort)
                        {
                            let foundPortType = false;
                            if (this.newOpOptions.linkNewOpToPort.direction === Port.DIR_OUT)
                            {
                                if (docs.layout.portsIn[0] && docs.layout.portsIn[0].type == this.newOpOptions.linkNewOpToPort.type)
                                {
                                    points += firstportfitspoints;
                                    scoreDebug += firstportfitsText;
                                }

                                for (let j = 0; j < docs.layout.portsIn.length; j++)
                                {
                                    if (docs.layout.portsIn[j] && docs.layout.portsIn[j].type == this.newOpOptions.linkNewOpToPort.type)
                                    {
                                        foundPortType = true;
                                        break;
                                    }
                                }
                            }
                            else
                            {
                                if (docs.layout.portsOut[0] && docs.layout.portsOut[0].type == this.newOpOptions.linkNewOpToPort.type)
                                {
                                    points += firstportfitspoints;
                                    scoreDebug += firstportfitsText;
                                }

                                for (let j = 0; j < docs.layout.portsOut.length; j++)
                                {
                                    if (docs.layout.portsOut[j] && docs.layout.portsOut[j].type == this.newOpOptions.linkNewOpToPort.type)
                                    {
                                        foundPortType = true;
                                        break;
                                    }
                                }
                            }

                            if (!foundPortType)
                            {
                                points -= 10.0; // seems harsh, but is only used when dragging a port, so it should be fine...
                                scoreDebug += "-10.0 no compatible port found<br/>";
                            }
                        }
                    }
                }

                if (list[i]._shortName.indexOf(orig) === 0)
                {
                    points += 2.5;
                    scoreDebug += "+2.5 found in shortname at beginning (" + query + ")<br/>";

                    if (list[i]._shortName == orig)
                    {
                        points += 2;
                        scoreDebug += "+2 exact name (" + query + ")<br/>";
                    }
                }

                if (list[i]._nameSpace.indexOf("ops.math") > -1)
                {
                    points += 1;
                    scoreDebug += "+1 is math op (" + query + ")<br/>";
                }
                else if (list[i]._nameSpace.indexOf("ops.patch") > -1)
                {
                    points += 3;
                    scoreDebug += "+1 is patch op (" + query + ")<br/>";
                }
                else if (list[i]._nameSpace.indexOf("ops.team") > -1)
                {
                    points += 2;
                    scoreDebug += "+2 is team op (" + query + ")<br/>";
                }

                const shortnessPoints = 2 * Math.round((1.0 - Math.min(1, (list[i]._nameSpace + list[i]._shortName).length / 100)) * 100) / 100;
                points += shortnessPoints;
                scoreDebug += "+" + shortnessPoints + " shortness namespace<br/>";
            }

            if (found && this._list[i].old)
            {
                points -= 1;
                scoreDebug += "-1 outdated<br/>";
            }

            if (found && list[i].pop > 0)
            {
                points += (list[i].pop || 2) / CABLES.UI.OPSELECT.maxPop || 1;
            }

            if (!found) points = 0;

            if (points === 0 && list[i].score > 0) list[i].score = 0;
            else list[i].score += points;

            list[i].scoreDebug = (list[i].scoreDebug || "") + scoreDebug + " (" + Math.round(points * 100) / 100 + " points)<br/><br/>";
        }

        perf.finish();
    }

    /**
     * @param {string} query
     * @param {string} [originalSearch]
     */
    search(query, originalSearch)
    {
        this.preferGApi = gui.canvasManager.currentContextCg()?.gApi;

        document.getElementById("realsearch").innerHTML = "";
        document.getElementById("opOptions").innerHTML = "";
        // if (!query) return console.log("no query");

        const origQuery = query;
        if (this._wordsDb) // search through word db
        {
            let q = query;
            const queryParts = [];
            let found = false;
            do
            {
                found = false;
                for (let i = 0; i < this._wordsDb.length; i++)
                {
                    const idx = q.indexOf(this._wordsDb[i]);
                    if (idx > -1) // && queryParts.indexOf(this._wordsDb[i])==-1
                    {
                        found = true;
                        queryParts.push(this._wordsDb[i]);
                        q = q.substr(0, idx) + " " + q.substr(idx + this._wordsDb[i].length, q.length - idx);
                        break;
                    }
                }
            }
            while (found);

            if (queryParts.length > 0)
            {
                let nquery = queryParts.join(" ");
                nquery += " " + q;
                if (nquery.trim() !== query) document.getElementById("realsearch").innerHTML = "Searching for: <b>" + nquery + "</b>";
                query = nquery;
            }
            else document.getElementById("realsearch").innerHTML = "";
        }
        else console.warn("no wordsdb");

        if (query.length > 1 && this._list)
        {
            for (let i = 0; i < this._list.length; i++)
            {
                this._list[i].score = 0;
                this._list[i].scoreDebug = "";
            }

            if (query.indexOf(" ") > -1)
            {
                const words = query.split(" ");
                for (let i = 0; i < words.length; i++) { this._searchWord(i, origQuery, this._list, words[i]); }
            }
            else
            {
                this._searchWord(0, query, this._list, originalSearch);
            }
        }
    }

    _rebuildWordList()
    {
        if (!this._list) return;
        const buildWordDB = {};
        for (let i = 0; i < this._list.length; i++)
        {
            const res = this._list[i].name.split(/(?=[A-Z,0-9,/.])/);

            for (let j = 0; j < res.length; j++)
            {
                if (res[j][res[j].length - 2] === "_") res[j] = res[j].substr(0, res[j].length - 2);
                if (res[j][0] === ".") res[j] = res[j].substr(1);
                if (res[j].length > 2) buildWordDB[res[j].toLowerCase()] = 1;
            }

            let shortName = "";
            const ccParts = this._list[i].shortName.split(/(?=[A-Z,0-9,/.])/);
            for (let j = 0; j < ccParts.length; j++)
                shortName += ccParts[j].substr(0, 1);
            this._list[i].abbrev = shortName.toLocaleLowerCase();
        }

        this._wordsDb = Object.keys(buildWordDB);
        this._wordsDb.sort((a, b) => { return b.length - a.length; });
    }

    _getOpsNamesFromCode(opnames, ns, val, parentname)
    {
        if (Object.prototype.toString.call(val) === "[object Object]")
        {
            for (const propertyName in val)
            {
                if (val.hasOwnProperty(propertyName))
                {
                    const opName = ns + "." + parentname + propertyName;
                    if (typeof (Patch.getOpClass(opName)) === "function") opnames.push(opName);
                    opnames = this._getOpsNamesFromCode(opnames, ns, val[propertyName], parentname + propertyName + ".");
                }
            }
        }
        return opnames;
    }

    /**
     * @param {string[]} _opNames
     * @param {OpSearchListItem[]} [listItems]
     * @returns {OpSearchListItem[]}
     */
    _createListItemsByNames(_opNames, listItems = [])
    {
        if (!_opNames) return;
        const items = [];
        for (let i = 0; i < _opNames.length; i++)
        {
            const opName = _opNames[i];
            if (!opName) continue;
            const parts = opName.split(".");
            const lowerCaseName = opName.toLowerCase() + "_" + parts.join("").toLowerCase();
            const opDoc = gui.opDocs.getOpDocByName(opName);
            let shortName = opNames.getShortName(opName, true);
            let hidden = false;
            let opDocHidden = false;
            let opId = null;

            if (opDoc)
            {
                opId = opDoc.id;
                opDocHidden = opDoc.hidden;
                hidden = opDoc.hidden;
                shortName = opDoc.shortNameDisplay;
            }

            if (namespace.isDevOp(opName) && !platform.isDevEnv()) hidden = true;

            parts.length -= 1;
            const nameSpace = parts.join(".");

            if (namespace.isCollection(opName))
            {
                const inUse = listItems && listItems.some((op) => { return op.name.startsWith(opName); });
                if (inUse) hidden = true;
            }

            if (!hidden)
            {
                let oldState = "";
                if (hidden)oldState = "OLD";
                if (opDocHidden)oldState = "OLD";
                if (namespace.isDeprecatedOp(opName)) oldState = "DEPREC";

                let popularity = -1;
                let summary = gui.opDocs.getSummary(opName);
                let type = "op";
                if (namespace.isTeamNamespace(opName)) type = "team";
                if (namespace.isTeamNamespace(opName)) type = "teamteaser";
                if (namespace.isExtension(opName)) type = "extension";
                if (namespace.isPatchOp(opName)) type = "patchop";

                const isTeamOp = namespace.isTeamOp(opName);
                const isCollection = namespace.isCollection(opName);

                let collectionOpNames = null;
                if (isCollection)
                {
                    const a = gui.opDocs.getNamespaceDocs(opName);
                    if (a && a.length > 0 && a[0].ops) collectionOpNames = a[0].ops.join(" ").toLowerCase();
                }

                let buttonText = "Add";
                if (isCollection) buttonText = "Load";
                // if (isCollection)console.log(opName, opDoc);
                if (namespace.isTeamNamespace(opName) && opDoc.teamName && !opDoc.currentUserIsMember) buttonText = null;
                // if (isCollection && opDoc.teamName) console.log(opDoc);

                /** @type {OpSearchListItem} */
                const op = {
                    "opId": opId || utils.simpleId(),
                    "name": opName,
                    "summary": summary,
                    "collectionOpNames": collectionOpNames,
                    "nscolor": opNames.getNamespaceClassName(opName),
                    "isOp": !namespace.isCollection(opName),
                    "userOp": namespace.isUserOp(opName),
                    "devOp": namespace.isDevOp(opName),
                    "extensionOp": namespace.isExtensionOp(opName),
                    "teamOp": namespace.isTeamOp(opName),
                    "patchOp": namespace.isPatchOp(opName),
                    "isExtension": namespace.isExtension(opName),
                    "isTeamNamespace": isTeamOp,
                    "shortName": shortName,
                    "tags": Array.isArray(opDoc?.tags) ? opDoc.tags.join(",") : (typeof opDoc?.tags === "string" ? opDoc.tags : ""),
                    "nameSpace": nameSpace,
                    "oldState": oldState,
                    "lowercasename": lowerCaseName,
                    "isCollection": isCollection,
                    "buttonText": buttonText,
                    "type": type,
                    "pop": popularity,
                    "namespaces": []
                };

                if (namespace.isCollection(opName))
                {
                    op.isOp = false;
                    op.pop = 1;
                    if (opDoc)
                    {
                        op.summary = opDoc.summary;
                        op.description = opDoc.description;
                        op.teamName = opDoc.teamName;
                        op.teamLink = opDoc.teamLink;
                        op.teamId = opDoc.teamId;
                        op.numOps = opDoc.numOps;
                        op.ops = opDoc.ops || [];
                    }
                }

                let ns = "Ops";
                for (let j = 1; j < parts.length; j++)
                {
                    ns += "." + parts[j];
                    op.namespaces.push(ns);
                }

                items.push(op);
            }
        }
        return items;
    }
}
