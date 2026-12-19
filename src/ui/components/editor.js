import { Port } from "cables";
import { contextMenu } from "../elements/contextmenu.js";
import { gui } from "../gui.js";
import { platform } from "../platform.js";
import { GuiText } from "../text.js";
import EditorBase from "./tabs/tab_editor.js";
import EditorTabCodemirror from "./tabs/tab_editor_codemirror.js";
import EditorTabTextArea from "./tabs/tab_editor_textarea.js";
import TabManageOp from "./tabs/tab_manage_op.js";
import TabOpVersionDiff from "./tabs/tab_opversiondiff.js";
import { UserSettings, userSettings } from "./usersettings.js";

/** @typedef {import("../elements/tabpanel/editor_session.js").EditorSessionOptions} EditorSessionOptions */
/** @typedef {import("../elements/tabpanel/tab.js").default} Tab */

/**
 * @typedef EditorOptions
 * @property {string} [title]
 * @property {string} [name]
 * @property {string} [dataId]
 * @property {string} [syntax]
 * @property {string} [attachmentName]
 * @property {boolean} [singleton]
 * @property {string} [allowEditReason]
 * @property {string} [content]
 * @property {boolean} [showSaveButton]
 * @property {boolean} [hideFormatButton]
 * @property {boolean} [loading]
 * @property {boolean} [allowEdit]
 * @property {EditorSessionOptions} [editorObj]
 * @property {function} [onClose]
 * @property {function} [onSave]
 * @property {function} [onFinished]
 */

/**
 * @param {EditorOptions} options
 * @returns {EditorBase}
 */
export function createEditor(options)
{
    if (userSettings.get(UserSettings.PREF_TEXTEDITOR) == "textarea") return new EditorTabTextArea(options);
    else if (userSettings.get(UserSettings.PREF_TEXTEDITOR) == "cmhx") return new EditorTabCodemirror(options, true);
    else if (userSettings.get(UserSettings.PREF_TEXTEDITOR) == "cmvim") return new EditorTabCodemirror(options, false, true);
    // else if (userSettings.get(UserSettings.PREF_TEXTEDITOR) == "ace") return new EditorTabAce(options);
    else return new EditorTabCodemirror(options);

}

export function isFocusOnEditor()
{
    const isEdit = document.activeElement.classList.contains("ace_text-input") ||
                   document.activeElement.classList.contains("cm-textfield") ||
                   document.activeElement.classList.contains("cm-content");
    return isEdit;
}

/**
 * @param {Port} port
 */
export function codeWatcher(port)
{
    const opts = {
        "allowEdit": false,
        "title": port.getTitle(),
        "content": port.get(),
        "syntax": port.uiAttribs.editorSyntax
    };

    function setContent()
    {
        ed.setContent(port.get());
        ed.setSyntax(port.uiAttribs.editorSyntax);
        if (port.uiAttribs.editorDiagnostics) ed.setDiags(port.uiAttribs.editorDiagnostics);
    }

    const ed = createEditor(opts);
    port.on(Port.EVENT_VALUE_CHANGE, setContent);
    port.on(Port.EVENT_UIATTRCHANGE, setContent);

    setContent();
    return ed;
}

/**
 * @param {Tab} tab
 * @param {EditorBase} editor
 */
export function createOpDocButton(tab, editor)
{

    if (editor._options.allowEdit)
    {
        if (editor._options.onSave || editor._options.showSaveButton)
            tab.addButton(GuiText.editorSaveButton, () =>
            {
                editor.save();
            });

        let hideFormatButton = !!editor._options.hideFormatButton;
        if (!hideFormatButton && editor._options.syntax && editor._options.syntax === "js") hideFormatButton = false;
        else hideFormatButton = true;

        if (!platform.frontendOptions.showFormatCodeButton)hideFormatButton = true;

        if (editor.format && editor._options.allowEdit && !hideFormatButton)
            tab.addButton(GuiText.editorFormatButton, () => { editor.format(); });
    }

    let opname = null;
    editor._options.editorObj = editor._options.editorObj || null;
    if (editor._options.editorObj?.type === "op") opname = editor._options.editorObj.name;
    if (editor._options.editorObj?.data && editor._options.editorObj?.data.opname) opname = editor._options.editorObj.data.opname;

    if (!opname)
    {
        const d = gui.opDocs.getOpDocById(editor._options.name);
        if (d)opname = d.name;
    }

    let opId = null;
    if (opname)
    {
        const opdoc = gui.opDocs.getOpDocByName(opname);
        if (opdoc)
        {
            opId = opdoc.id;
        }
        else
        {
            this._log.warn("could not get opdoc:" + opname);
        }

        tab.addButton("<span class=\"icon icon-op\"></span> Manage Op", () => { new TabManageOp(gui.mainTabs, opId); });

        if (opdoc && opdoc.attachmentFiles && opdoc.attachmentFiles.length)
        {
            const el = tab.addButton("<span class=\"icon icon-chevron-down\"></span>Op Files", () =>
            {
                const items = [];

                items.push({
                    "iconClass": "fileTypeColor_js",
                    "iconText": "js",
                    "title": opdoc.name + ".js",
                    "func": () =>
                    {
                        gui.serverOps.edit(opdoc.name, false, null, true);
                    }
                });

                for (let i = 0; i < opdoc.attachmentFiles.length; i++)
                {
                    const fn = opdoc.attachmentFiles[i];
                    let displayInfo = TabManageOp.getAttachmentDisplayInfo(fn);
                    items.push({
                        "iconClass": "fileTypeColor_" + displayInfo.fileType,
                        "iconText": displayInfo.fileType,
                        "title": displayInfo.readableFilename,
                        "func": () =>
                        {
                            gui.serverOps.editAttachment(opname, fn);
                        }
                    });
                }

                contextMenu.show({ "items": items }, el);
            });
        }

        tab.addButton("Op Docs", () => { window.open(platform.getCablesDocsUrl() + "/op/" + opname); });

    }
    if (platform.isDevEnv() && document.location.href.indexOf("local") > -1)
        tab.addButton("<span class=\"info nomargin icon icon-1_25x icon-copy\"  ></span>", () =>
        {
            let path = opname + "/" + opname + ".js";
            navigator.clipboard.writeText(path);
        });

    if (platform.frontendOptions.openLocalFiles && editor._options.allowEdit)
    {
        tab.addButton("<span class=\"info nomargin icon icon-1_25x icon-folder\" data-info=\"electron_openfolder\" ></span>",
            (e) =>
            {
                if (e.ctrlKey || e.metaKey) CABLES.CMD.ELECTRON.copyOpDirToClipboard(opId);
                else CABLES.CMD.ELECTRON.openOpDir(opname);
            });
    }
}
