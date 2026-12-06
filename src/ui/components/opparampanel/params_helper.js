import { Logger, ele } from "cables-shared-client";
import { Patch, Port, utils } from "cables";
import SpreadSheetTab from "../tabs/tab_spreadsheet.js";
import { gui } from "../../gui.js";
import { editorSession } from "../../elements/tabpanel/editor_session.js";
import { createEditor } from "../editor.js";
import { UiOp } from "../../core_extend_op.js";
import { notifyWarn } from "../../elements/notification.js";

const log = new Logger("parmashelper");

/**
 * @param {string} v
 * @param {number} dir
 * @param {PointerEvent|MouseEvent|WheelEvent} e
 */
function inputIncrement(v, dir, e)
{
    const target =/** @type {HTMLInputElement} */(e.target);
    if (target.type == "search") return v;

    if (gui.opParams && gui.opParams.op)
        gui.savedState.setUnSaved("paramsInputIncrement", gui.opParams.op.getSubPatch());

    if (v == "true") return "false";
    if (v == "false") return "true";

    const val = parseFloat(v);
    if (val != val) return v;

    let add = 0.1;

    if (target.classList.contains("inc_int"))add = 1;

    if (e && e.shiftKey && e.metaKey)add = 0.001;
    else if (e && e.altKey && e.shiftKey) add = 10;
    else if (e && e.shiftKey) add = 0.01;
    else if (e && e.altKey) add = 1;

    let r = val + (add * dir);

    if (isNaN(r)) r = 0.0;
    else r = Math.round(1000 * r) / 1000;
    return r;
}

export class ParamInputListeners
{

    /**
     * @param {WheelEvent} event
     */
    static InputListenerMousewheel(event)
    {
        event.preventDefault();
        let delta = -event.deltaY || event.deltaX;

        const target = /** @type {HTMLInputElement} */(event.target);
        if (ele.hasFocus(target))
        {
            if (delta > 0)
            {
                if (event.shiftKey) target.value = String(inputIncrement(target.value, 0.1, event));
                else target.value = String(inputIncrement(target.value, 1, event));
            }
            else
            {
                if (event.shiftKey) target.value = String(String(inputIncrement(target.value, -0.1, event)));
                else target.value = String(inputIncrement(target.value, -1, event));
            }
            target.dispatchEvent(new Event("input"));

            return false;
        }
    }

    /**
     * @param {PointerEvent} e
     */
    static InputListenerCursorKeys(e)
    {
        const target = /** @type {HTMLInputElement} */(e.target);

        target.value = target.value.replaceAll(",", ".");

        switch (e.which)
        {
        case 38: // up
            target.value = String(inputIncrement(target.value, 1, e));
            target.dispatchEvent(new Event("input"));
            return false;

        case 40: // down
            target.value = String(inputIncrement(target.value, -1, e));
            target.dispatchEvent(new Event("input"));
            return false;
        }
    }

    /**
     * @param {number} v
     * @param {HTMLElement} eleInput
     */
    static ValueChangerSetSliderCSS(v, eleInput)
    {
        if (eleInput.dataset.min || eleInput.dataset.max)
            v = utils.map(v, parseFloat(eleInput.dataset.min), parseFloat(eleInput.dataset.max), 0, 1);

        v = Math.max(0, v);
        v = Math.min(1, v);
        const cssv = v * 100;
        const grad = "linear-gradient(0.25turn, var(--numberinput-bar), var(--numberinput-bar) " + cssv + "%, var(--numberinput-bg) " + cssv + "%)";

        eleInput.style.background = grad;
    }

    /**
     * @param {Port} port
     * @param {number} index
     */
    static CheckDefaultValue(port, index)
    {
        if (port.defaultValue !== undefined && port.defaultValue !== null)
        {
            const resetEl = ele.byQuery("#portTitle_in_" + index + "_reset");
            const titleEl = ele.byId("portTitle_in_" + index);
            const isDefault = port.get() == port.defaultValue || port.isLinked();
            if (titleEl) titleEl.classList.toggle("nonDefaultValue", !isDefault);

            if (resetEl)
            {
                if (isDefault)
                {
                    resetEl.classList.add("reset_hidden");
                    resetEl.removeAttribute("tabindex");
                }
                else
                {
                    resetEl.classList.remove("reset_hidden");
                    resetEl.setAttribute("tabindex", 0);
                }
            }
        }
    }

    /**
     * @param {string} opid
     * @param {string} portname
     * @param {Function} [cb]
     */
    static OpenParamSpreadSheetEditor(opid, portname, cb)
    {
        const op = gui.corePatch().getOpById(opid);
        if (!op) return log.warn("paramedit op not found");

        const port = op.getPortByName(portname);
        if (!port) return log.warn("paramedit port not found");

        new SpreadSheetTab(gui.mainTabs, port, port.get(), {
            "title": gui.mainTabs.getUniqueTitle("Array " + portname),
            "onchange": (content) =>
            {
                port.set(content);
                gui.emitEvent("portValueEdited", op, port, content);
            }
        });
    }

    /**
     * @param {string} opid
     * @param {string} portname
     * @param {Function} [cb]
     * @param {boolean} [userInteraction]
     */
    static OpenParamStringEditor(opid, portname, cb, userInteraction)
    {
        const op = gui.corePatch().getOpById(opid);
        if (!op) return log.warn("paramedit op not found", opid);
        editorSession.startLoadingTab();

        const port = op.getPortByName(portname);
        if (!port) return log.warn("paramedit port not found", portname);

        let name = gui.mainTabs.getUniqueTitle(op.name + " " + port.name);

        const dataId = opid + portname;
        const existingTab = gui.mainTabs.getTabByDataId(dataId);
        if (existingTab)
        {
            gui.mainTabs.activateTabByName(existingTab.title);
            gui.maintabPanel.show(userInteraction);
            return;
        }

        const editorObj = editorSession.rememberOpenEditor("param", name, { "opid": opid, "portname": portname });

        if (editorObj)
        {
            // const t = new EditorTab();
            const editor = createEditor(
                {
                    "title": name,
                    "dataId": dataId,
                    "content": port.get() + "",
                    "name": editorObj.name,
                    "syntax": port.uiAttribs.editorSyntax,
                    "hideFormatButton": port.uiAttribs.hideFormatButton,
                    "editorObj": editorObj,
                    "onClose": function (which)
                    {
                        port.off(valueListener);
                        editorSession.remove(which.editorObj.type, which.editorObj.name);
                    },
                    "onSave": function (setStatus, content)
                    {
                        setStatus("updated " + port.name);
                        // gui.setStateUnsaved();
                        gui.savedState.setUnSaved("saveeditorcontent", op.getSubPatch());
                        gui.jobs().finish("saveeditorcontent");
                        port.setRef(content);
                        gui.emitEvent("portValueEdited", op, port, content);
                    },
                    "onChange": function (e)
                    {
                        // gui.setStateUnsaved();
                        gui.savedState.setUnSaved("editorOnChange", op.getSubPatch());
                    },
                    "onFinished": () =>
                    {
                        gui.mainTabs.activateTabByName(name);
                    }
                });

            function updateDiags()
            {
                if (port.uiAttribs.editorDiagnostics)
                    editor.setDiags(port.uiAttribs.editorDiagnostics);
            }

            updateDiags();

            const valueListener = port.on(Port.EVENT_VALUE_CHANGE, () =>
            {
                const v = port.get() + "";
                if (editor.getContent() !== v) editor.setContent(v);
            });

            port.on(Port.EVENT_UIATTRCHANGE, () =>
            {
                updateDiags();
                editor.setSyntax(port.uiAttribs.editorSyntax);
            });

            gui.corePatch().on(Patch.EVENT_OP_DELETED, (deletedOp) =>
            {
                // todo: get tab and close it...
                // if (deletedOp.id == opid) gui.mainTabs.closeTab(t._tab.id);
            });
        }
        else
        {
            gui.mainTabs.activateTabByName(name);
        }

        if (cb)cb();
        else gui.maintabPanel.show(userInteraction);

        editorSession.finishLoadingTab();
    }
}

// clean.......
const paramsHelper =
{

    "togglePortValBool": (which, checkbox) =>
    {
        // gui.setStateUnsaved();
        gui.savedState.setUnSaved("paramsTogglePortValBool", gui.opParams.op.getSubPatch());

        const inputEle = /** @type {HTMLInputElement} */(document.getElementById(which));
        const checkBoxEle = document.getElementById(checkbox);

        if (!inputEle || !checkBoxEle) return;
        let bool_value = inputEle.value == "true";
        bool_value = !bool_value;

        if (bool_value)
        {
            checkBoxEle.classList.add("checkbox-active");
            checkBoxEle.classList.remove("checkbox-inactive");
        }
        else
        {
            checkBoxEle.classList.add("checkbox-inactive");
            checkBoxEle.classList.remove("checkbox-active");
        }

        inputEle.value = String(bool_value);
        inputEle.dispatchEvent(new Event("input"));
    },

    "updateLinkedColorBoxes": (thePort, thePort1, thePort2, panelid, idx) =>
    {
        const id = "watchcolorpick_in_" + idx + "_" + panelid;
        const portNum = idx;
        const colEle = ele.byId(id);

        if (colEle && thePort1 && thePort && thePort2)
        {
            const inputElements =
            [
                ele.byId("portval_" + portNum + "_" + panelid),
                ele.byId("portval_" + (portNum + 1) + "_" + panelid),
                ele.byId("portval_" + (portNum + 2) + "_" + panelid)
            ];

            if (!inputElements[0] || !inputElements[1] || !inputElements[2])
            {
                colEle.style.backgroundColor = chroma(
                    Math.round(255 * thePort.get()),
                    Math.round(255 * thePort1.get()),
                    Math.round(255 * thePort2.get())
                ).hex();
            }
        }
    }

};

/**
 * @param {UiOp} op
 * @param {string} index
 * @param {any} targetState
 * @param {any} defaultValue
 */
function setPortAnimated(op, index, targetState, defaultValue)
{
    const isOpen = gui.patchView.getSelectedOps()[0] ? op.id === gui.patchView.getSelectedOps()[0].id : false;

    const elVal = ele.byId("portval_" + index);

    if (!targetState)
    {
        // const val = gui.timeLine().removeAnim(op.portsIn[index].anim);
        op.portsIn[index].setAnimated(false);

        // gui.timeLine().setAnim(null);

        if (isOpen && elVal)
        {
            // elVal.value = val;
            elVal.dispatchEvent(new Event("input"));
            elVal.focus();
        }

        op.portsIn[index].op.refreshParams();
        return;
    }

    if (op.isStacked)
    {
        notifyWarn("Stacked ops can not be animated");
        return;
    }

    const portAnimEle = ele.byId("portanim_in_" + index);
    if (isOpen && portAnimEle) portAnimEle.classList.add("timingbutton_active");

    op.portsIn[index].toggleAnim();
    const animOptions = {
        "opid": op.id,
        "name": op.getTitle() + ": " + op.portsIn[index].name,
        "defaultValue": defaultValue
    };
        // gui.timeLine().setAnim(op.portsIn[index].anim, animOptions);
    op.portsIn[index].op.refreshParams();
}

paramsHelper.setPortAnimated = setPortAnimated;

export default paramsHelper;
