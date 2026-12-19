import { Events, Logger, ele } from "cables-shared-client";

/** @typedef {import("../editor.js").EditorOptions} EditorOptions */
/** @typedef {import("../../api/opsserver.js").LinterDiag} LinterDiag */

/**
 * editor base class...
 */

export default class EditorBase extends Events
{
    tab = null;

    /**
     * @param {EditorOptions} options
     */
    constructor(options)
    {
        super();

        this._options = options;
        this.options = options;
        this._log = new Logger("EditorBase");
    }

    getDiagHtmlOuter()
    {

        return "<div class=\"editorDiag\" id=\"editordiag" + this.tab.id + "\"></div>";
    }

    /**
     * @param {LinterDiag[]} arr
     * @param {boolean} [jumpToError]
     */
    setDiags(arr = [], jumpToError = true)
    {
        const eleDiagId = "editordiag" + this.tab.id;
        this.eleDiag = ele.byId(eleDiagId);
        if (!this.eleDiag) return console.warn("editor diagnose panel not found");
        this.eleDiag.innerHTML = "";

        let diags = "";
        let height = "0px";
        if (arr.length > 0) height = "100px";

        const r = document.querySelector(":root");
        this.eleDiag.parentElement.style.setProperty("--editorDiagHeight", height);
        const lineNumsErr = [];
        const lineNumsHint = [];

        for (let i = 0; i < arr.length; i++)
        {
            const d = arr[i];
            const diagLine = document.createElement("div");
            let classname = "diagSeverity" + d.severity;
            if (d.fatal)classname = "diagSeverityFatal";
            diagLine.dataset.line = String(d.line);
            diagLine.dataset.col = String(d.column);
            diagLine.innerHTML = d.message.replaceAll("\n", "<br/>");
            diagLine.classList.add(classname);

            if (d.line != -1)
            {
                diagLine.addEventListener("click", () =>
                {
                    this.gotoLine(d.line);
                    this.focus();
                });

                if (d.fatal)
                {

                    if (jumpToError && lineNumsErr.length == 0) this.gotoLine(d.line);
                    lineNumsErr.push(d.line);
                }
                else
                    lineNumsHint.push(d.line);

            }
            this.eleDiag.appendChild(diagLine);
        }
        if (this.highlightLines)
        {
            if (lineNumsErr.length) this.highlightLines(lineNumsErr, 200, 30, 0);
            else this.highlightLines(lineNumsHint, 0, 0, 0);
        }
    }

    /**
     * @param {number} line
     */
    gotoLine(line)
    {
        throw new Error("gotoline method not implemented.");
    }

    focus()
    {

    }

    save()
    {

    }

    setContent(arg0)
    {
        throw new Error("Method not implemented.");
    }

    /**
     * @returns {string}
     */
    getContent()
    {
        throw new Error("Method not implemented.");
    }

    /**
     * @param {string} syntax
     */
    setSyntax(syntax)
    {
        this._options.syntax = syntax;
    }

}
