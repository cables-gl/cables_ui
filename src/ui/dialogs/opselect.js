import { ele, ModalBackground } from "cables-shared-client";
import { Link, Port } from "cables";
import defaultOps from "../defaultops.js";
import { getHandleBarHtml } from "../utils/handlebars.js";
import OpTreeList from "../components/opselect_treelist.js";
import { GuiText } from "../text.js";
import Gui, { gui } from "../gui.js";
import OpSearch from "../components/opsearch.js";
import { hideToolTip } from "../elements/tooltips.js";
import opNames from "../opnameutils.js";
import { platform } from "../platform.js";
import { UserSettings, userSettings } from "../components/usersettings.js";

/** @typedef {import("../core_extend_op.js").UiOp} UiOp */
/** @typedef {import("cables").Op} Op */
/** @typedef {import("../components/opsearch.js").OpSearchListItem} OpSearchListItem */

/**
 * @typedef OpSelectOptions
 * @property {string} [search]
 * @property {number} [x]
 * @property {number} [y]
 * @property {string|number} [subPatch]
 * @property {Function} [onOpAdd]
 * @property {boolean} [autoLinkCurrentOp]
 */

CABLES = CABLES || {};
CABLES.UI = CABLES.UI || {};

CABLES.UI.OPSELECT = {};

/** @type {Link} */
CABLES.UI.OPSELECT.linkNewLink = null;

/** @type {Port} */
CABLES.UI.OPSELECT.linkNewOpToPort = null;
CABLES.UI.OPSELECT.newOpPos = { "x": 0, "y": 0 };
CABLES.UI.OPSELECT.maxPop = 0;

const MIN_CHARS_QUERY = 2;

export default class OpSelect
{

    #minimal = false;
    #bg = new ModalBackground();
    #bgHideListener = false;
    displayBoxIndex = 0;
    itemHeight = 0;
    firstTime = true;
    tree = null;
    _eleSearchinfo = null;
    _newOpOptions = {};
    _searchInputEle = null;
    _enterPressedEarly = false;
    _searching = false;
    _typedSinceOpening = false;
    _currentInfo = "";
    _lastScrollTop = -5711;
    _eleOpsearchmodal = null;
    _keyTimeout = null;
    #opSearch;

    constructor()
    {
        this.#opSearch = new OpSearch();

    }

    close()
    {
        this.#bg.hide();
        this._eleOpsearchmodal.style.zIndex = -9999;
        ele.hide(this._eleOpsearchmodal); // keep ~9000 list nodes out of style/paint while closed

        gui.currentModal = null;
        gui.patchView.focus();
    }

    _getQuery()
    {
        const el = ele.byId("opsearch");
        if (!el) return "";
        return el.value || "";
    }

    isMathQuery()
    {
        if (this._getQuery().length > 0)
        {
            let mathPortType = this._getMathPortType();
            for (let i in defaultOps.defaultMathOps[mathPortType])
                if (this._getQuery().charAt(0) === i) return true;
        }
        return false;
    }

    updateStatusBar()
    {
        if (!this._eleSearchinfo || !this.#opSearch.list) return;

        this.#opSearch.hideUserOps = gui.project().isOpExample || gui.getPatchSummary()?.isPublic;
        const perf = gui.uiProfiler.start("opselect.udpateOptions");
        const num = ele.byQueryAll(".searchbrowser .searchable:not(.hidden)").length;
        const query = this._getQuery();

        this._eleTypeStart = this._eleTypeStart || ele.byId("search_startType");
        this._eleTypeMore = this._eleTypeMore || ele.byId("search_startTypeMore");
        this._eleNoResults = this._eleNoResults || ele.byId("search_noresults");

        if (query.length === 0)
        {
            ele.show(this._eleTypeStart);
            this._showSuggestionsInfo();

            for (let i = 0; i < this.#opSearch.list.length; i++)
                if (this.#opSearch.list[i].element && !this.#opSearch.list[i].elementHidden)
                {
                    this.#opSearch.list[i].elementHidden = true;
                    ele.hide(this.#opSearch.list[i].element);
                }
        }
        else ele.hide(this._eleTypeStart);

        if (query.length > 0 && query.length < MIN_CHARS_QUERY && !this.isMathQuery())
        {
            ele.show(this._eleTypeMore);
            for (let i = 0; i < this.#opSearch.list.length; i++)
            {
                if (!this.#opSearch.list[i].elementHidden)
                {
                    this.#opSearch.list[i].elementHidden = true;
                    ele.hide(this.#opSearch.list[i].element);
                }
            }
            this._eleSearchinfo.innerHMTL = "";
        }
        else ele.hide(this._eleTypeMore);

        if (num === 0 && query.length >= MIN_CHARS_QUERY)
        {
            ele.show(this._eleNoResults);
            this._eleSearchinfo.innerHMTL = "";
        }
        else
        {
            ele.hide(this._eleNoResults);
        }

        let optionsHtml = "";

        if (query.length >= MIN_CHARS_QUERY)
        {
            if (this.#opSearch.hideUserOps)
            {
                optionsHtml += "<span class=\"warning tt\" data-tt=\"Because patch is public or op example\">User ops hidden</span>";
            }
            else
            {
                const isOwner = platform.currentUserIsPatchOwner();
                const isFullCollab = gui.project().users && gui.project().users.includes(gui.user.id);
                const isReadOnlyCollab = gui.project().usersReadOnly && gui.project().usersReadOnly.includes(gui.user.id);

                if (num === 0 && !(isOwner || isFullCollab || isReadOnlyCollab))
                {
                    optionsHtml += "<div class=\"warning\">Your user ops are hidden, you are not a collaborator of patch </div>";
                }
            }

            if (num > 0) optionsHtml += "&nbsp;Found " + num + " ops.";

            let score = 0;

            /** @type {HTMLCollectionOf<HTMLElement>} */
            const selected = document.getElementsByClassName("selected");

            if (query.length > 0 && selected.length > 0)score = Math.round(100 * parseFloat(selected[0].dataset.score)) / 100;

            if (score && score === score)
            {
                let scoredebug = "";

                if (selected.length > 0) scoredebug = selected[0].dataset.scoreDebug;

                optionsHtml += "&nbsp;&nbsp;|&nbsp;&nbsp;<span class=\"tt\" data-tt=\"" + scoredebug + "\">";
                optionsHtml += "Score: " + score;
                optionsHtml += "</span>";
            }
        }

        document.getElementById("opOptions").innerHTML = optionsHtml;
        perf.finish();
    }

    _showSuggestionsInfo()
    {
        if (this.#minimal) return;

        const perf = gui.uiProfiler.start("opselect.suggestioninfo");

        let ops = opNames.getOpsForPortLink(CABLES.UI.OPSELECT.linkNewOpToPort);
        let vizops = opNames.getVizOpsForPortLink(CABLES.UI.OPSELECT.linkNewOpToPort || CABLES.UI.OPSELECT?.linkNewLink?.portOut);

        if (ops.length == 0 && vizops.length == 0 && !CABLES.UI.OPSELECT.linkNewOpToPort && !CABLES.UI.OPSELECT.linkNewLink)
        {
            if (this._eleSearchinfo) this._eleSearchinfo.innerHTML = this.tree.html();
            return;
        }

        let html = "nope...";
        html = getHandleBarHtml("op_select_sugggest", { "ops": ops, "vizops": vizops, "link": CABLES.UI.OPSELECT.linkNewLink, "port": CABLES.UI.OPSELECT.linkNewOpToPort });

        if (this._eleSearchinfo)
            this._eleSearchinfo.innerHTML = html;

        /*
            var helper buttons / shortcuts

            case 1: pressing circle of an existing link on a "typed value" cable - show create button
            case 2: pressing circle of an existing link on a "typed value" cable - show "existing var" button IF a var by that port type exists already
            case 3: dragging out (or clicking title of) a "typed value" input port - show create button
            case 4: dragging out (or clicking title of) a "typed value" input port - show "existing var" button IF a var by that port type exists already
            case 5: pressing circle of an existing link on a trigger cable - show create button
            case 6: pressing circle of an existing link on a trigger cable - show "use existing" button IF already a triggersend exists
            case 7: dragging out (or clicking title of) a trigger input port - show "receive existing trigger" button IF already a triggersend exists
            case 8: dragging out (or clicking title of) a trigger output port - show "send existing trigger" button IF already a triggersend exists

            [case9]: for now we dont set vars when dragging out an output "typed value"-port because the whole discussion if this should be a triggerVar op or not...
        */
        const link = CABLES.UI.OPSELECT.linkNewLink;
        let found = false;
        if (link && link.portIn && (link.portIn.type == Port.TYPE_TRIGGER))
        {
            ele.show(ele.byId("opselect_createTrigger"));
            found = true;
        }
        else ele.hide(ele.byId("opselect_createTrigger"));

        if (CABLES.UI.OPSELECT.linkNewOpToPort && (CABLES.UI.OPSELECT.linkNewOpToPort.type == Port.TYPE_NUMBER || CABLES.UI.OPSELECT.linkNewOpToPort.type == Port.TYPE_STRING || CABLES.UI.OPSELECT.linkNewOpToPort.type == Port.TYPE_ARRAY || CABLES.UI.OPSELECT.linkNewOpToPort.type == Port.TYPE_OBJECT))
        {
            ele.show(ele.byId("opselect_createVar"));
            found = true;
        }
        else ele.hide(ele.byId("opselect_createVar"));

        if (link && link.portIn && (link.portIn.type == Port.TYPE_NUMBER || link.portIn.type == Port.TYPE_STRING || link.portIn.type == Port.TYPE_ARRAY || link.portIn.type == Port.TYPE_OBJECT))
        {
            ele.show(ele.byId("opselect_replaceVar"));
            found = true;
        }
        else ele.hide(ele.byId("opselect_replaceVar"));

        const eleReplaceLinkWithExistingTrigger = ele.byId("replaceLinkTriggerExists");
        if (link && link.portIn && link.portIn.type == Port.TYPE_TRIGGER)
        {
            // show "replace with existing var button..."
            const numExistingTriggers = Object.keys(gui.corePatch().namedTriggers || {}).length;

            if (numExistingTriggers == 0) ele.hide(eleReplaceLinkWithExistingTrigger);
            else
            {
                ele.show(eleReplaceLinkWithExistingTrigger);
                found = true;
            }
        }
        else ele.hide(eleReplaceLinkWithExistingTrigger);

        // case 7 / 8
        const eleCreateWithExistingTrigger = ele.byId("opselect_createTriggerExists");
        if (CABLES.UI.OPSELECT.linkNewOpToPort && CABLES.UI.OPSELECT.linkNewOpToPort.type === Port.TYPE_TRIGGER)
        {
            const numExistingTriggers = Object.keys(gui.corePatch().namedTriggers || {}).length;

            const inPort = (CABLES.UI.OPSELECT.linkNewOpToPort.direction === Port.DIR_IN);
            const eleTitle = ele.byId("createLinkTriggerExists");
            if (eleTitle)
            {
                if (inPort) eleTitle.innerText = "Receive from TriggerReceive";
                else eleTitle.innerText = "Send into TriggerSend";
            }

            if (inPort && !numExistingTriggers)
            {
                ele.hide(eleCreateWithExistingTrigger);
            }
            else
            {
                ele.show(eleCreateWithExistingTrigger);
                found = true;
            }
        }
        else ele.hide(eleCreateWithExistingTrigger);

        const eleCreateWithExistingVar = ele.byId("createLinkVariableExists");
        if (CABLES.UI.OPSELECT.linkNewOpToPort)
        {
            const existingVars = gui.corePatch().getVars(CABLES.UI.OPSELECT.linkNewOpToPort.type);
            if (existingVars.length === 0) ele.hide(eleCreateWithExistingVar);
            else
            {
                ele.show(eleCreateWithExistingVar);
                found = true;
            }
        }
        else ele.hide(eleCreateWithExistingVar);

        const eleReplaceWithExistingVar = ele.byId("replaceLinkVariableExists");
        if ((link && link.portIn))
        {
            // show "replace with existing var button..."
            const existingVars = gui.corePatch().getVars(link.portIn.type);
            if (existingVars.length === 0) ele.hide(eleReplaceWithExistingVar);
            else
            {
                ele.show(eleReplaceWithExistingVar);
                found = true;
            }
        }
        else ele.hide(eleReplaceWithExistingVar);

        perf.finish();
    }

    updateInfo()
    {
        if (this.#minimal) return;
        this._eleSearchinfo = ele.byId("searchinfo");

        let opName = "";

        /** @type {HTMLElement} */
        const selectedEle = ele.byClass("selected");

        if (selectedEle)
        {
            opName = selectedEle.dataset.opname;
        }

        this.updateStatusBar();

        if (!this._typedSinceOpening && (CABLES.UI.OPSELECT.linkNewOpToPort || CABLES.UI.OPSELECT.linkNewLink))
        {
            if (selectedEle)
            {
                if (CABLES.UI.OPSELECT.linkNewOpToPort)
                {
                    if (this._currentInfo == "suggest_" + CABLES.UI.OPSELECT.linkNewOpToPort.op.objName) return;
                    this._currentInfo = "suggest_" + CABLES.UI.OPSELECT.linkNewOpToPort.op.objName;
                }

                if (CABLES.UI.OPSELECT.linkNewLink)
                {
                    this._currentInfo = "suggest_" + CABLES.UI.OPSELECT.linkNewLink.id;
                }
            }

            this._showSuggestionsInfo();
        }
        else if (this._getQuery().length < MIN_CHARS_QUERY)
        {
            this._eleSearchinfo.innerHTML = this.tree.html();
            return;
        }
        else if (opName)
        {
            if (selectedEle)
            {
                if (this._currentInfo == "docs_" + selectedEle.dataset.opname) return;
                this._currentInfo = "docs_" + selectedEle.dataset.opname;
            }
            const perf = gui.uiProfiler.start("opselect.updateInfo");

            this._eleSearchinfo.innerHTML = "??";
            const listItem = this.getListItemByOpName(opName);
            const opDocHtml = gui.opDocs.getHtml(opName, listItem);

            let html = "";
            if (listItem && listItem.isCollection)
            {
                html += opDocHtml;
            }
            else
            {
                html = "<div id=\"opselect-layout\" class=\"op\">";

                const svg = gui.opDocs.getLayoutSvg(opName);
                if (svg)html += svg;
                else html += "<img src=\"" + platform.getCablesUrl() + "/api/op/layout/" + opName + ".svg\"/>";

                html += "</div>";
                html += "<a target=\"_blank\" href=\"" + platform.getCablesDocsUrl() + "/op/" + opName + "\" class=\"button-small\">View Documentation</a>";

                const docs = gui.opDocs.getOpDocByName(opName);

                if (docs)
                {
                    html += "<a class=\"button-small button-icon\" onkeypress=\"ele.keyClick(event,this)\" tabindex=\"0\" onclick=\"CABLES.CMD.OP.manageOp('" + docs.id + "');gui.pressedEscape();\"><span class=\"icon icon-op\"></span></a>";

                    if (docs.allowEdit)
                    {
                        html += "<a class=\"button-small button-icon\" onkeypress=\"ele.keyClick(event,this)\" tabindex=\"0\" onclick=\"gui.serverOps.edit('" + opName + "', false,null,true);gui.pressedEscape();\"><span class=\"icon icon-edit\"></span></a>";
                        if (platform.frontendOptions.hasOpDirectories && docs.opDir)
                            html += "<a class=\"button-small\" onkeypress=\"ele.keyClick(event,this)\" tabindex=\"0\" onclick=\"CABLES.CMD.ELECTRON.openOpDir('" + opName + "');gui.pressedEscape();\"><span class=\"icon icon-folder\"></span></a>";

                    }

                    if (docs.coreLibs && docs.coreLibs.indexOf("standalone_electron") > -1)
                        html += "<br/><br/>this is a <a class=\"link\" href=\"https://cables.gl/standalone\" target=\"_blank\">Standalone</a> op, it will not work fully in the web version.";
                }
                html += opDocHtml;
            }
            this._eleSearchinfo.innerHTML = html;
            perf.finish();
        }
        else
        {
            this._currentInfo = "tree";

            if (this._getQuery().length < MIN_CHARS_QUERY)
                if (this._eleSearchinfo) this._eleSearchinfo.innerHTML = this.tree.html();
        }
    }

    _getMathPortType()
    {
        if (CABLES.UI.OPSELECT.linkNewLink && CABLES.UI.OPSELECT.linkNewLink.portIn && CABLES.UI.OPSELECT.linkNewLink.portIn.type === Port.TYPE_ARRAY) return "array";
        if (CABLES.UI.OPSELECT.linkNewLink && CABLES.UI.OPSELECT.linkNewLink.portIn && CABLES.UI.OPSELECT.linkNewLink.portIn.type === Port.TYPE_STRING) return "string";

        if (CABLES.UI.OPSELECT.linkNewOpToPort && CABLES.UI.OPSELECT.linkNewOpToPort.type === Port.TYPE_ARRAY) return "array";
        if (CABLES.UI.OPSELECT.linkNewOpToPort && CABLES.UI.OPSELECT.linkNewOpToPort.type === Port.TYPE_STRING) return "string";
        return "default";
    }

    getSearchQuery()
    {

    }

    search()
    {
        if (!this.#opSearch.list || !this._html) this.prepare();

        let sq = this._getQuery();
        let mathPortType = this._getMathPortType();
        for (let i in defaultOps.defaultMathOps[mathPortType])
            if (sq.charAt(0) === i)
                sq = defaultOps.defaultMathOps[mathPortType][i];

        sq = sq || "";
        let query = sq.toLowerCase();
        this.firstTime = false;

        const options = {
            "linkNamespaceIsTextureEffects": false
        };

        if (this._newOpOptions.linkNewOpToOp && this._newOpOptions.linkNewOpToOp.objName.toLowerCase().indexOf(".textureeffects") > -1) options.linkNamespaceIsTextureEffects = true;

        if (this._getQuery().length < MIN_CHARS_QUERY && !this.isMathQuery())
            this.#opSearch.search("");
        else
            this.#opSearch.search(query, sq);

        const perf = gui.uiProfiler.start("opselect.searchLoop");

        const found = [];
        for (let i = 0; i < this.#opSearch.list.length; i++)
        {
            this.#opSearch.list[i].element = this.#opSearch.list[i].element || ele.byId("result_" + this.#opSearch.list[i].id);

            if (this.#opSearch.list[i].score > 0)
            {
                this.#opSearch.list[i].element.dataset.score = String(this.#opSearch.list[i].score);
                this.#opSearch.list[i].element.dataset.scoreDebug = this.#opSearch.list[i].scoreDebug;
                this.#opSearch.list[i].elementHidden = false;
                ele.show(this.#opSearch.list[i].element);
                found.push(this.#opSearch.list[i]);
            }
            else
            {
                this.#opSearch.list[i].element.dataset.score = "0.0";
                this.#opSearch.list[i].element.dataset.scoreDebug = "???";
                this.#opSearch.list[i].elementHidden = true;
                ele.hide(this.#opSearch.list[i].element);
            }
        }

        perf.finish();

        const perfSort = gui.uiProfiler.start("opselect.sort");
        found.sort((a, b) => { return b.score - a.score; });

        if (found.length > 0)
        {
            const container = found[0].element.parentElement;
            const fragment = document.createDocumentFragment();
            for (let i = 0; i < found.length; i++) fragment.appendChild(found[i].element);
            container.insertBefore(fragment, container.firstChild);
        }
        perfSort.finish();

        this.navigate(0);

        const perf2 = gui.uiProfiler.start("opselect.searchLoop2");

        if (this.itemHeight === 0)
            this.itemHeight = ele.byClass("searchresult").getBoundingClientRect().height;

        this.updateStatusBar();
        perf2.finish();
    }

    /**
     * @param {number} diff
     */
    navigate(diff)
    {
        const perf2 = gui.uiProfiler.start("opselect.navigate");

        this._typedSinceOpening = true;
        this.displayBoxIndex += diff;

        if (this.displayBoxIndex < 0) this.displayBoxIndex = 0;

        const oBoxCollection = ele.byQueryAll(".searchresult:not(.hidden)");

        if (this.displayBoxIndex >= oBoxCollection.length) this.displayBoxIndex = oBoxCollection.length - 1;
        if (this.displayBoxIndex < 0) this.displayBoxIndex = oBoxCollection.length - 1;

        const cssClass = "selected";

        for (let i = 0; i < oBoxCollection.length; i++) oBoxCollection[i].classList.remove(cssClass);

        if (oBoxCollection[this.displayBoxIndex]) oBoxCollection[this.displayBoxIndex].classList.add(cssClass);

        const perf3 = gui.uiProfiler.start("opselect.navigate.perf3");
        const scrollTop = (this.displayBoxIndex - 5) * (this.itemHeight + 1);

        if (this._lastScrollTop != scrollTop)
        {
            this._lastScrollTop = scrollTop;
            if (this.displayBoxIndex > 5) ele.byClass("searchbrowser").scrollTop = scrollTop; // .scrollTop is expensive!
            else ele.byClass("searchbrowser").scrollTop = 1;
        }
        perf3.finish();

        this.updateInfo();
        perf2.finish();
    }

    reload()
    {
        this.#opSearch.resetList();
        this._html = null;
        this._eleSearchinfo = null;
    }

    prepare()
    {
        this.tree = new OpTreeList();

        if (!this.#opSearch.list)
        {
            const perf = gui.uiProfiler.start("opselect.prepare.list");
            this.#opSearch.buildList();
            perf.finish();
        }

        if (!this._html)
        {
            const perf = gui.uiProfiler.start("opselect.html");

            const head = getHandleBarHtml("op_select");

            this._eleOpsearchmodal = this._eleOpsearchmodal || ele.byId("opsearchmodal");
            this._eleOpsearchmodal.innerHTML = head;

            this._html = getHandleBarHtml("op_select_ops", { "ops": this.#opSearch.list, "texts": GuiText, "patchOps": this.#opSearch.numPatchops });

            ele.byId("searchbrowserContainer").innerHTML = this._html;
            ele.byId("opsearch").addEventListener("input", this.onInput.bind(this));

            ele.forEachClass("addbutton", (e) =>
            {
                e.addEventListener("click", this._onClickAddButton.bind(this));
            });

            perf.finish();
        }
    }

    /**
     * @param {PointerEvent} evt
     */
    _onClickAddButton(evt)
    {

        this.addOp(evt.currentTarget.parentNode.dataset.opname, evt.shiftKey, evt.currentTarget.parentNode.dataset.itemType);
    }

    isOpen()
    {
        return this.#bg.showing;
    }

    /**
     * @param {OpSelectOptions} options
     * @param {UiOp | Op} [linkOp]
     * @param {Port} [linkPort]
     * @param {Link} [link]
     */
    show(options, linkOp, linkPort, link)
    {
        this.displayBoxIndex = 0;

        if (gui.getRestriction() < Gui.RESTRICT_MODE_FULL) return;
        const perf = gui.uiProfiler.start("opselect.show");

        this._eleSearchinfo = ele.byId("searchinfo");

        gui.currentModal = this;

        this._typedSinceOpening = false;
        this._lastScrollTop = -5711;
        this.#minimal = userSettings.get(UserSettings.PREF_MINIOPSELECT) == true;

        this._options = options;
        hideToolTip();

        this._enterPressedEarly = false;
        CABLES.UI.OPSELECT.linkNewLink = link;
        CABLES.UI.OPSELECT.linkNewOpToPort = linkPort;
        CABLES.UI.OPSELECT.newOpPos = options;

        this._newOpOptions =
        {
            "subPatch": options.subPatch,
            "onOpAdd": options.onOpAdd,
            "linkNewOpToPort": linkPort,
            "linkNewOpToOp": linkOp,
            "linkNewLink": link
        };
        this.#opSearch.newOpOptions = this._newOpOptions;

        this._searchInputEle = ele.byId("opsearch");

        if (options.search) this._searchInputEle.value = options.search;

        if (this.firstTime || options.search) this.search();

        if (!this.#opSearch.list || !this._html) this.prepare();

        ele.hide(ele.byId("search_noresults"));

        this.#bg.show();
        if (!this.#bgHideListener)
        {
            this.#bgHideListener = true;
            this.#bg.on("hide", () => { this.close(); });
        }

        ele.show(this._eleOpsearchmodal);
        this._eleOpsearchmodal.style.zIndex = 9999999;

        if (this.#minimal) document.getElementsByClassName("opsearch")[0].classList.add("minimal");
        else document.getElementsByClassName("opsearch")[0].classList.remove("minimal");

        const eleOpsearch = ele.byId("opsearch");

        eleOpsearch.removeEventListener("keydown", this._boundKeydown);
        this._boundKeydown = this.keyDown.bind(this);
        eleOpsearch.addEventListener("keydown", this._boundKeydown);

        this.updateStatusBar();

        setTimeout(() =>
        {
            this.updateInfo();

            perf.finish();

            eleOpsearch.select();
            eleOpsearch.focus();
        }, 50);
    }

    /**
     * @param {string} name
     */
    selectOp(name)
    {
        this._typedSinceOpening = true;

        // only the selected rows: touching every result (thousands of nodes) costs ~150-300ms
        const selected = Array.from(document.getElementsByClassName("selected"));
        for (let i = 0; i < selected.length; i++) if (selected[i].classList.contains("searchresult")) selected[i].classList.remove("selected");

        const el = ele.byQuery(".searchresult[data-opname=\"" + name + "\"]");
        if (el) el.classList.add("selected");

        this.updateInfo();
    }

    /**
     * @param {string} what
     */
    searchFor(what)
    {
        ele.byId("opsearch").value = what;
        this.onInput();
    }

    /**
     * @param {KeyboardEvent} [e]
     */
    onInput(e)
    {
        if (this._keyTimeout)clearTimeout(this._keyTimeout);
        this._typedSinceOpening = true;
        this._searching = true;

        let searchDelay = 0;
        if (this._getQuery().length == 2 && !this.isMathQuery())searchDelay = 250;
        if (this._getQuery().length == 3)searchDelay = 50;

        this._keyTimeout = setTimeout(() =>
        {
            this._keyTimeout = null;
            this._keyTimeout = null;
            this.displayBoxIndex = 0;
            this.updateInfo();
            this.search();

            this._searching = false;
            if (this._enterPressedEarly) this.addSelectedOp();
        }, searchDelay);
    }

    /**
     * @param {string} opname
     * @param {boolean} reopenModal
     * @param {string} itemType
     */
    addOp(opname, reopenModal = false, itemType = "op")
    {
        // this._newOpOptions.onOpAdd = null;

        const sq = this._getQuery();
        const mathPortType = this._getMathPortType();

        for (let i in defaultOps.defaultMathOps[mathPortType])
        {
            if (sq.charAt(0) === i)
            {
                let mathNum = parseFloat(sq.substr(1));
                if (mathPortType == "string")mathNum = sq.substr(1);

                this._newOpOptions.onOpAdd =
                    (op) =>
                    {
                        if (op.portsIn.length > 1 && mathNum == mathNum)
                        {
                            op.portsIn[1].set(mathNum);
                        }
                        op.refreshParams();
                    };
            }
        }

        if (userSettings.get(UserSettings.PREF_OPSELECT_AUTOLINKOPS) && !this._newOpOptions.linkNewOpToPort && !this._newOpOptions.linkNewLink)
        {
            const currentOps = gui.patchView.getSelectedOps();

            if (currentOps.length == 1 && currentOps[0].portsOut.length)
            {
                this._newOpOptions.linkOnlyFirstPort = true;
                this._newOpOptions.linkNewOpToOp = currentOps[0];
                this._newOpOptions.linkNewOpToPort = currentOps[0].portsOut[0];
            }
        }

        if (opname && opname.length > 2)
        {
            this._newOpOptions.createdLocally = true;

            if (itemType === "extension" || itemType === "team" || itemType === "teamteaser")
            {
                gui.opSelect().loadCollection(opname);
            }
            else if (itemType === "patchop")
            {
                gui.opSelect().addPatchOp(opname, reopenModal);
            }
            else
            {
                if (reopenModal)
                {
                    setTimeout(() =>
                    {
                        gui.opSelect().show({
                            "subPatch": gui.patchView.getCurrentSubPatch(),
                            "x": 0,
                            "y": 0
                        });
                    }, 50);
                }

                this.close();
                gui.patchView.addOp(opname, this._newOpOptions);
            }
        }
    }

    /**
     * @param {string} name
     */
    loadCollection(name)
    {
        gui.serverOps.loadCollectionOps(name, () =>
        {
            const q = this._getQuery();
            this.close();
            this.reload();
            this.prepare();
            setTimeout(() =>
            {
                const opts = this._options;

                opts.search = q;
                opts.subPatch = gui.patchView.getCurrentSubPatch();
                this.show(opts, this._newOpOptions.linkNewOpToOp, this._newOpOptions.linkNewOpToPort, this._newOpOptions.linkNewLink);
            }, 50);
        });
    }

    /**
     * @param {string} name
     * @param {boolean} reopenModal
     */
    addPatchOp(name, reopenModal)
    {
        gui.serverOps.loadOpDependencies(name, () =>
        {
            if (reopenModal)
            {
                setTimeout(() =>
                {
                    const opts = this._options;
                    opts.search = name;
                    opts.subPatch = gui.patchView.getCurrentSubPatch();
                    this.show(opts, this._newOpOptions.linkNewOpToOp, this._newOpOptions.linkNewOpToPort, this._newOpOptions.linkNewLink);
                }, 50);
            }

            this.close();
            gui.patchView.addOp(name, this._newOpOptions);
        });
    }

    /**
     * @param {boolean} [reopenModal]
     */
    addSelectedOp(reopenModal)
    {
        const selEle = ele.byClass("selected");
        if (selEle)
        {
            const opname = selEle.dataset.opname;
            this.addOp(opname, reopenModal, selEle.dataset.itemType);
        }
    }

    /**
     * @param {KeyboardEvent} e
     */
    keyDown(e)
    {
        const eleSelected = ele.byClass("selected");

        switch (e.which)
        {
        case 13:

            if (e.shiftKey)
            {
                this.addSelectedOp(true);
                return;
            }

            if (this._searching)
            {
                this._enterPressedEarly = true;
                return;
            }
            else
            {
                this.addSelectedOp();
            }

            e.preventDefault();
            break;

        case 8:
            this.onInput();
            return true;

        case 38: // up

            if (eleSelected) eleSelected.classList.remove("selected");
            e.preventDefault();
            this.navigate(-1);
            break;

        case 40: // down

            if (eleSelected) eleSelected.classList.remove("selected");
            e.preventDefault();
            this.navigate(1);
            break;

        default: return true; // exit this handler for other keys
        }
        // prevent the default action (scroll / move caret)
    }

    /**
     * @param {string} opName
     * @returns {OpSearchListItem}
     */
    getListItemByOpName(opName)
    {
        if (!this.#opSearch.list) return null;
        return this.#opSearch.list.find((item) => { return item.name === opName; });
    }
}
