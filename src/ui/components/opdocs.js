import { Logger } from "cables-shared-client";
import { Port } from "cables";
import defaultOps from "../defaultops.js";
import { getHandleBarHtml } from "../utils/handlebars.js";
import gluiconfig from "../glpatch/gluiconfig.js";
import GlPatch from "../glpatch/glpatch.js";
import GlPort from "../glpatch/glport.js";
import namespace from "../namespaceutils.js";
import opNames from "../opnameutils.js";
import { gui } from "../gui.js";
import { platform } from "../platform.js";

/** Loads and stores the documentation of all ops. */
export default class OpDocs
{
    #log = new Logger("OpDocs");

    /** @type {Object<string, Map<string, import("cables-shared-client").OpDoc>>} */
    #index = {};
    #indexedDocs = null;
    #indexedLength = 0;

    constructor()
    {

        /** @type {import("cables-shared-client").OpDoc[]} */
        this._opDocs = [];
        this.libs = [];
        this.coreLibs = [];
        this._extensions = [];
        this._teamnamespaces = [];
    }

    addCoreOpDocs()
    {
        if (window.logStartup) logStartup("Op docs loaded");

        /** @type {import("cables-shared-client").OpDocsAll} */
        const res = CABLESUILOADER.preload.opDocsAll;
        this._extensions = res.extensions;
        this._teamnamespaces = res.teamNamespaces;
        // this._teamnamespaces = this._teamnamespaces.filter(
        //     (teamnamespace) =>
        //     {
        //         return !!teamnamespace.summary;
        //     });
        this.libs = res.libs;
        this.coreLibs = res.coreLibs;

        this.addOpDocs(res.opDocs);

        this.checkDefaultOpsOutdated();
    }

    /**
     * Creates a "typeString" attribute for each port-object in the array (e.g. "Value")
     * @param {array} ports - Array of port objects with a "type" attribute
     */
    addTypeStringToPorts(ports)
    {
        if (!ports) { this.#log.warn("addTypeStringToPorts(): ports is not defined"); return; }
        for (let i = 0; i < ports.length; i++)
        {
            const port = ports[i];
            if (port && typeof port.type !== "undefined")
            {
                port.typeString = Port.portTypeNumberToString(port.type);
            }
        }
    }

    /**
     * Checks for the existence of a documentation text for the port with name `port.name`
     * @param {Object} port - The port-object containing a `name` property to look for
     * @param {Object} opDoc - The doc object of the op
     * @returns {string} - The documeentation for the port as html (markdown parsed)
     */
    getPortDocText(port, opDoc)
    {
        if (!port || !opDoc || !opDoc.docs || !opDoc.docs.ports) { return; }

        const perf = gui.uiProfiler.start("[opdocs] portdocs inner");

        for (let i = 0; i < opDoc.docs.ports.length; i++)
        {
            if (opDoc.docs.ports[i].name === port.name)
            {
                return opDoc.docs.ports[i].text.trim();
            }
        }
        perf.finish();
    }

    /**
     * Sets a `text` property for each port with the documentation
     * @param {Object} ports - Array-like object with ports
     * @param {Object} opDoc - The op doc
     */
    setPortDocTexts(ports, opDoc)
    {
        if (!ports) { this.#log.warn("getPortDocText called with empty argument!"); return; }
        for (let i = 0; i < ports.length; i++)
        {
            const port = ports[i];
            const portDocText = this.getPortDocText(port, opDoc);
            if (portDocText)
            {
                port.text = portDocText;
            }
            else
            {
                port.text = "";
            }
        }
    }

    getStats()
    {
        let countTeamOps = 0;
        let countExtensionOps = 0;
        let countUserOps = 0;
        let countCoreOps = 0;
        for (let i = 0; i < this._opDocs.length; i++)
        {
            if (this._opDocs[i].name.indexOf("Ops.User") == 0)countUserOps++;
            if (this._opDocs[i].name.indexOf("Ops.Team") == 0)countTeamOps++;
            if (this._opDocs[i].name.indexOf("Ops.Extension") == 0)countExtensionOps++;
            else
            {
                countCoreOps++;
            }
            // console.log(this._opDocs[i]);
        }
        return {
            "countCoreOps": countCoreOps,
            "countTeamOps": countTeamOps,
            "countExtensionOps": countExtensionOps,
            "countUserOps": countUserOps
        };
    }

    /**
     * Adds some properties to each doc in the op docs array
     * @param {array} _opDocs - The array of op docs
     */
    extendOpDocs(_opDocs)
    {
        if (!_opDocs) { this.#log.error("No op docs found!"); return; }
        for (let i = 0; i < _opDocs.length; i++)
        {
            const opDoc = _opDocs[i];
            opDoc.category = opNames.getNamespaceClassName(opDoc.name);
            let summaryParsed = false;

            if (opDoc.layout)
            {
                if (opDoc.layout.portsIn)
                {
                    this.addTypeStringToPorts(opDoc.layout.portsIn);
                    this.setPortDocTexts(opDoc.layout.portsIn, opDoc);
                    summaryParsed = true;
                }
                if (opDoc.layout.portsOut)
                {
                    this.addTypeStringToPorts(opDoc.layout.portsOut);
                    this.setPortDocTexts(opDoc.layout.portsOut, opDoc);
                    if (!summaryParsed)
                    {
                        summaryParsed = true;
                    }
                }
            }
            if (namespace.isCollection(opDoc.name))
            {
                if (!summaryParsed)
                {
                    summaryParsed = true;
                }
            }
        }
    }

    /**
     * @param {string} opname
     * @returns {string}
     */
    getSummary(opname)
    {
        for (let i = 0; i < this._opDocs.length; i++)
            if (this._opDocs[i].name == opname)
                return this._opDocs[i].summary || "";

        return "";
    }

    getAll()
    {
        return this._opDocs;
    }

    getExtensions()
    {
        return this._extensions;
    }

    /**
     * @param {Object[]} extensions
     */
    setExtensions(extensions)
    {
        this._extensions = extensions;
    }

    getTeamNamespaces()
    {
        return this._teamnamespaces;
    }

    /**
     * @param {Object[]} teamNamespaces
     */
    setTeamNamespaces(teamNamespaces)
    {
        this._teamnamespaces = teamNamespaces;
    }

    /**
     * @param {string} ns
     */
    getNamespaceDocs(ns)
    {
        let docs = this._opDocs.filter((opDoc) => { return opDoc.name && opDoc.name.startsWith(ns); });
        docs = docs.concat(this._extensions.filter((opDoc) => { return opDoc.name && opDoc.name.startsWith(ns); }));
        docs = docs.concat(this._teamnamespaces.filter((opDoc) => { return opDoc.name && opDoc.name.startsWith(ns); }));
        return docs;
    }

    /**
     * @param {string} opname
     */
    getAttachmentFiles(opname)
    {
        for (let i = 0; i < this._opDocs.length; i++)
            if (this._opDocs[i].name == opname)
                return this._opDocs[i].attachmentFiles || [];
        return [];
    }

    /**
     * @param {import("cables-shared-client").OpDoc} op_docs
     * @param {string} portname
     * @param {number} type
     */
    getPortDoc(op_docs, portname, type)
    {
        let html = "";

        const className = opNames.getPortTypeClassHtml(type);
        html += "<li>";
        html += "<span class=\"" + className + "\">" + portname + "</span>";

        for (let j = 0; j < op_docs.ports.length; j++)
        {
            if (op_docs.ports[j].name == portname)
            {
                html += ":<br/> " + op_docs.ports[j].text;
            }
        }
        html += "</li>";

        return html;
    }

    /**
     * Returns the op documentation object for an op
     * @param {string} opName - Complete op name (long form), e.g. "Ops.Value"
     * @returns {import("cables-shared-client").OpDoc}
     */
    getOpDocByName(opName)
    {
        if (!opName) return null;
        const opDoc = this.findOpDoc("name", opName);
        if (opDoc) return opDoc;
        for (let i = 0; i < this._extensions.length; i++)
        {
            if (this._extensions[i].name === opName)
            {
                return this._extensions[i];
            }
        }
        for (let i = 0; i < this._teamnamespaces.length; i++)
        {
            if (this._teamnamespaces[i].name === opName)
            {
                return this._teamnamespaces[i];
            }
        }

        return this.getOpDocById(opName);
    }

    /**
     * Returns the op documentation object for an op
     * @param {string} opId
     * @returns {import("cables-shared-client").OpDoc|null}
     */
    getOpDocById(opId)
    {
        let doc = this.findOpDoc("id", opId);
        if (doc) return doc;

        doc = this._extensions.find((d) => { return d.id == opId; });
        if (doc) return doc;

        doc = this._teamnamespaces.find((d) => { return d.id == opId; });
        if (doc) return doc;

        return null;
    }

    /**
     * first op doc whose field equals value, like _opDocs.find() but indexed
     * @param {"id"|"name"|"objName"} field
     * @param {string} value
     * @returns {import("cables-shared-client").OpDoc|null}
     */
    findOpDoc(field, value)
    {
        // getAll() hands out the array and callers splice it, a changed length means the index is stale
        if (this.#indexedDocs !== this._opDocs || this.#indexedLength !== this._opDocs.length)
        {
            this.#index = {};
            this.#indexedDocs = this._opDocs;
            this.#indexedLength = this._opDocs.length;
        }

        let map = this.#index[field];
        if (!map)
        {
            map = this.#index[field] = new Map();
            for (let i = 0; i < this._opDocs.length; i++)
            {
                const key = this._opDocs[i][field];
                if (key !== undefined && !map.has(key)) map.set(key, this._opDocs[i]);
            }
        }
        return map.get(value) || null;
    }

    /**
     * Returns the documentation for an op as Html
     * @param {string} opName - The name of the op to get the documentation as Html for
     * @param collectionInfo
     */
    getHtml(opName, collectionInfo = {})
    {
        let opDoc = this.getOpDocByName(opName);
        if (!opDoc)
        {
            opDoc = {
                "name": opName,
                "summary": "No Op Documentation found",
                "userOp": namespace.isUserOp(opName)
            };
        }
        collectionInfo = collectionInfo || {};

        if (!opDoc.isExtended)
        {
            this.extendOpDocs([opDoc]);
            opDoc.isExtended = true;
        }

        const isCollection = namespace.isCollection(opName);

        let collectionTitle = collectionInfo.shortName;
        if (namespace.isExtension(opName)) collectionTitle += " Extension";
        if (collectionInfo.numOps > 0) collectionTitle += " - " + collectionInfo.numOps + " ops";

        const templateVars = {
            "opDoc": opDoc,
            "showScreenshot": !isCollection,
            "screenshotUrl": platform.getCablesUrl() + "/op/screenshot/" + opDoc.name + ".png"
        };
        if (isCollection)
        {
            opDoc.content = opDoc.description;
            templateVars.collection = {
                "name": collectionInfo.name,
                "shortName": collectionInfo.shortName,
                "title": collectionTitle,
                "ops": collectionInfo.ops
            };
            if (collectionInfo.teamName)
            {
                templateVars.collection.team = {
                    "id": collectionInfo.teamId,
                    "name": collectionInfo.teamName
                };
                if (collectionInfo.teamLink) templateVars.collection.team.link = collectionInfo.teamLink;
            }
        }
        return getHandleBarHtml("op-doc-template", templateVars);
    }

    /**
     * @param {string} opname
     * @param {string} portname
     */
    showPortDoc(opname, portname)
    {
        const perf = gui.uiProfiler.start("opdocs.portdoc");

        for (let i = 0; i < this._opDocs.length; i++)
        {
            if (this._opDocs[i].name == opname && this._opDocs[i].layout)
            {
                if (!this._opDocs[i].layout) return;

                let group = null;

                if (this._opDocs[i].layout.portsIn)
                    for (let k = 0; k < this._opDocs[i].layout.portsIn.length; k++)
                        if (this._opDocs[i].layout.portsIn[k].name == portname)
                            group = this._opDocs[i].layout.portsIn[k].group;

                if (group) group += " - ";
                else group = "";

                if (this._opDocs[i].docs && this._opDocs[i].docs.ports)
                {
                    for (let j = 0; j < this._opDocs[i].docs.ports.length; j++)
                    {
                        if (this._opDocs[i].docs.ports[j].name == portname)
                        {
                            gui.showInfoParam("<b>" + group + portname + "</b>: " + this._opDocs[i].docs.ports[j].text);
                            perf.finish();
                            return;
                        }
                    }
                }

                gui.showInfoParam("<b>" + group + portname + "</b> ");
                perf.finish();
                return;
            }
        }

        perf.finish();
    }

    addOpDocs(opDocs = [])
    {
        const perf = gui.uiProfiler.start("[opdocs] addOpDocs");
        const newOpDocs = [];

        opDocs.forEach((doc) =>
        {
            let oldDoc = this._opDocs.findIndex((d) => { return d.id === doc.id; });
            if (oldDoc === -1)
            {
                newOpDocs.push(doc);
            }
            else
            {
                this._opDocs[oldDoc] = doc;
            }

            if (!doc.id)
            {
                this.#log.error("op has no id! ", doc.name, doc);
            }

            if (defaultOps.hideInOpSelect.indexOf(doc.name) > -1)
            {
                doc.hidden = true;
            }
        });
        this._opDocs = this._opDocs.concat(newOpDocs);
        perf.finish();
    }

    /**
     * @param {import("cables-shared-client").OpDoc} opDoc
     */
    removeOpDoc(opDoc)
    {
        let i = this._opDocs.length;
        while (i--)
        {
            const doc = this._opDocs[i];
            if (doc.id === opDoc.id)
            {
                this._opDocs.splice(i, 1);
            }
        }
    }

    getOpDocs()
    {
        return this._opDocs;
    }

    checkDefaultOpsOutdated()
    {
        const perf = gui.uiProfiler.start("[opdocs] checkDefaultOpsOutdated");
        for (const i in defaultOps.defaultOpNames)
        {
            const doc = this.getOpDocByName(defaultOps.defaultOpNames[i]);
            if (!doc && !defaultOps.defaultOpNames[i].includes("Ops.Extension.")) this.#log.warn("default op not found " + i + " " + defaultOps.defaultOpNames[i] + " ... outdated?");
        }

        perf.finish();
    }

    /**
     * @param {string} opname
     */
    getLayoutSvg(opname)
    {
        function glColorToHtml(glCol)
        {
            const r = Math.round(glCol[0] * 255);
            const g = Math.round(glCol[1] * 255);
            const b = Math.round(glCol[2] * 255);

            return "rgb(" + r + ", " + g + ", " + b + ")";
        }

        /**
         * @param {object} port
         * @param {number} x
         * @param {number} y
         */
        function objPortInfill(port, x, y)
        {
            const infillHeight = gluiconfig.portHeight * 0.75;
            const inset = gluiconfig.portHeight - infillHeight;
            const col = gui.theme.colors_objtypes[port.objType] || gui.theme.colors_objtypes.default;
            return "<rect x=\"" + (x + inset) + "\" y=\"" + (y + inset / 2) + "\" width=\"" + (gluiconfig.portWidth - 2 * inset) + "\" height=\"" + infillHeight + "\" fill=\"" + glColorToHtml(col) + "\"/>";
        }

        let svgStr = "";

        const doc = this.getOpDocByName(opname);
        if (doc && doc.layout)
        {
            let width = 200;
            if (doc.layout.portsIn)
                width = Math.max(width, doc.layout.portsIn.length * (gluiconfig.portWidth + gluiconfig.portPadding));

            svgStr += "<?xml version=\"1.0\"?>";
            svgStr += "<svg xmlns=\"http://www.w3.org/2000/svg\" xmlns:xlink=\"http://www.w3.org/1999/xlink\" version=\"1.1\" width=\"" + width + "\" height=\"" + gluiconfig.opHeight + "\">";

            svgStr += "<rect width=\"" + width + "\" height=\"" + gluiconfig.opHeight + "\" fill=\"" + glColorToHtml(gui.theme.colors_patch.opBgRect) + "\"/>";

            let svgOver = "";

            if (doc.layout.portsIn)
                for (let i = 0; i < doc.layout.portsIn.length; i++)
                {
                    if (!doc.layout.portsIn[i]) continue;
                    let posx = i * (gluiconfig.portWidth + gluiconfig.portPadding);

                    const pcol = GlPort.getColor(doc.layout.portsIn[i].type);
                    const cssCol = glColorToHtml(pcol);

                    if (doc.layout.portsIn[i].longPort)
                    {
                        svgOver = "<rect x=\"" + (posx + gluiconfig.portWidth) + "\" width=\"" + ((gluiconfig.portPadding + gluiconfig.portWidth) * (doc.layout.portsIn[i].longPort - 1)) + "\" height=\"" + gluiconfig.portHeight + "\" fill=\"" + glColorToHtml(gui.theme.colors_patch.opBgRect) + "\" opacity=\"0.76\"/>";
                        svgOver += "<rect x=\"" + (posx + gluiconfig.portWidth) + "\" width=\"" + ((gluiconfig.portPadding + gluiconfig.portWidth) * (doc.layout.portsIn[i].longPort - 1)) + "\" height=\"" + gluiconfig.portHeight + "\" fill=\"" + cssCol + "\" opacity=\"0.5\"/>";
                    }

                    svgStr += "<rect x=\"" + posx + "\" width=\"" + gluiconfig.portWidth + "\" height=\"" + gluiconfig.portHeight + "\" fill=\"" + cssCol + "\"/>";
                    if (doc.layout.portsIn[i].type == Port.TYPE_OBJECT) svgStr += objPortInfill(doc.layout.portsIn[i], posx, 0);
                }

            svgStr += svgOver;

            svgOver = "";

            if (doc.layout.portsOut)
                for (let i = 0; i < doc.layout.portsOut.length; i++)
                {
                    if (!doc.layout.portsOut[i]) continue;
                    let posx = i * (gluiconfig.portWidth + gluiconfig.portPadding);
                    const pcol = GlPort.getColor(doc.layout.portsOut[i].type);
                    const cssCol = glColorToHtml(pcol);

                    if (doc.layout.portsOut[i].longPort)
                    {
                        svgOver = "<rect y=\"" + (gluiconfig.opHeight - gluiconfig.portHeight) + "\" x=\"" + (posx + gluiconfig.portWidth) + "\" width=\"" + ((gluiconfig.portPadding + gluiconfig.portWidth) * (doc.layout.portsOut[i].longPort - 1)) + "\" height=\"" + gluiconfig.portHeight + "\" fill=\"" + glColorToHtml(gui.theme.colors_patch.opBgRect) + "\" opacity=\"0.76\"/>";
                        svgOver += "<rect y=\"" + (gluiconfig.opHeight - gluiconfig.portHeight) + "\" x=\"" + (posx + gluiconfig.portWidth) + "\" width=\"" + ((gluiconfig.portPadding + gluiconfig.portWidth) * (doc.layout.portsOut[i].longPort - 1)) + "\" height=\"" + gluiconfig.portHeight + "\" fill=\"" + cssCol + "\" opacity=\"0.5\"/>";
                    }

                    svgStr += "<rect y=\"" + (gluiconfig.opHeight - gluiconfig.portHeight) + "\" x=\"" + posx + "\" width=\"" + gluiconfig.portWidth + "\" height=\"" + gluiconfig.portHeight + "\" fill=\"" + cssCol + "\"/>";
                    if (doc.layout.portsOut[i].type == Port.TYPE_OBJECT) svgStr += objPortInfill(doc.layout.portsOut[i], posx, gluiconfig.opHeight - gluiconfig.portHeight);
                }

            svgStr += svgOver;

            const nsCol = GlPatch.getOpNamespaceColor(opname);
            const cssCol = glColorToHtml(nsCol);

            svgStr += "<text x=\"" + gluiconfig.portWidth + "\" y=\"" + gluiconfig.opHeight * 0.63 + "\" style=\"font-family:roboto, arial;font-size:12px;\" fill=\"" + cssCol + "\">" + (doc.shortNameDisplay || opname) + "</text>";

            svgStr += "</svg>";
        }

        return svgStr;
    }
}
