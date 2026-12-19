import { ele } from "cables-shared-client";
import { Link, Port, utils } from "cables";
import { GuiText } from "../text.js";
import { gui } from "../gui.js";

/** @typedef {import("../glpatch/gllink.js").default} GlLink */

let tooltipTimeout = null;
let eleTooltip = null;
let inited = false;

/**
 * @param {object} e
 * @param {string} txt
 * @param {boolean} [nopadding]
 */
export function showToolTip(e, txt, nopadding)
{
    eleTooltip = eleTooltip || ele.byId("cbltooltip");
    if (!eleTooltip) return;

    ele.show(eleTooltip);

    eleTooltip.classList.toggle("tooltip_nopadding", nopadding);

    if (!inited)
    {
        eleTooltip.addEventListener("mouseover", function (_evt)
        {
            hideToolTip();
        }, true);

        inited = true;
    }

    if (e)
    {
        if (e.style)
        {
            eleTooltip.style.top = e.getBoundingClientRect().top + 25 + "px";
            eleTooltip.style.left = e.getBoundingClientRect().left + "px";
            eleTooltip.style.right = "";
        }
        else
        {
            eleTooltip.style.top = e.clientY + 12 + "px";
            if (e.clientX > window.innerWidth / 2)
            {
                eleTooltip.style.right = (window.innerWidth - e.clientX) + 35 + "px";
                eleTooltip.style.left = "";
            }
            else
            {
                eleTooltip.style.right = "";
                eleTooltip.style.left = e.clientX + 25 + "px";
            }
        }
    }

    eleTooltip.innerHTML = txt;
}

export function hideToolTip()
{
    if (!eleTooltip) return;

    gui.emitEvent("portHovered", null);

    clearTimeout(tooltipTimeout);
    clearInterval(CABLES.UI.hoverInterval);

    CABLES.UI.hoverInterval = -1;
    ele.hide(eleTooltip);
}

/**
 * @param {MouseEvent} e
 */
function eleTtOver(e)
{
    clearTimeout(tooltipTimeout);
    const txt = e.target.dataset.tt;
    if (txt)
        tooltipTimeout = setTimeout(() =>
        {
            showToolTip(e, txt);
        }, 300);
}

/**
 * @param {MouseEvent} _e
 */
function eleTtOut(_e)
{
    if (document.activeElement.classList.contains("tt")) return;
    clearTimeout(tooltipTimeout);
    hideToolTip();
}

// --------------------------

/**
 * @param {string} txt
 * @param {boolean} [param]
 */
export function showInfo(txt, param)
{
    if (!gui || !gui.bottomInfoArea) return;
    if (param)gui.bottomInfoArea.setContentParam(txt);
    else gui.bottomInfoArea.setContent(txt);
}

export function hideInfo()
{
    if (!gui || !gui.bottomInfoArea) return;
    gui.bottomInfoArea.setContent("");
}

function eleInfoOver(e)
{
    if (!gui || !gui.bottomInfoArea) return;
    gui.bottomInfoArea.hoverInfoEle(e);
}

function eleInfoOut(_e)
{
    clearTimeout(tooltipTimeout);
    hideInfo();
}

document.querySelector("body").addEventListener("mouseover", function (evt)
{
    if (!evt || !evt.target || !evt.target.classList) return;
    if (evt.target.classList.contains("tt")) eleTtOver(evt);
    if (evt.target.classList.contains("info")) eleInfoOver(evt);
}, true);

document.querySelector("body").addEventListener("mouseout", function (evt)
{
    if (!evt || !evt.target || !evt.target.classList) return;
    if (evt.target.classList.contains("tt")) eleTtOut(evt);
    if (evt.target.classList.contains("info")) eleInfoOut(evt);
}, true);

function isMultilineString(str)
{
    if (!str || !str.match || !str.length) return false;
    return ((str.match(/\n/g) || []).length > 0);
}

function getPortDescription(thePort, overlink)
{
    let str = "";

    let objType = thePort.uiAttribs.objType || "";
    if (objType)objType += " ";

    let stride = "";
    if (thePort.uiAttribs.stride)stride = thePort.uiAttribs.stride;

    str += "<span class=\"tooltip_port\" style=\"background-color:var(--color_port_" + thePort.getTypeString().toLowerCase() + ");\">";
    str += thePort.getTypeString() + stride;
    str += "</span>";

    if (objType)
    {
        objType = objType.charAt(0).toUpperCase() + objType.slice(1);
        str += "<span class=\"tooltip_objtype\">" + objType + "</span>";
    }

    if (thePort.uiAttribs.title) str += " <b>" + thePort.uiAttribs.title + "</b> ";
    else str += " <b>" + thePort.getName() + "</b> ";

    if (!overlink)
    {
        let strInfo = "";

        if (thePort.direction == Port.DIR_IN) strInfo += GuiText.portDirIn;
        if (thePort.direction == Port.DIR_OUT) strInfo += GuiText.portDirOut;
        if (thePort.isLinked()) strInfo += GuiText.portMouseUnlink;
        else strInfo += GuiText.portMouseCreate;
        gui.showInfo(strInfo);
    }

    return str;
}

/**
 * @param {MouseEvent|Object} event
 * @param {Port} port
 * @param {boolean | GlLink} overlink
 * @param {{noRepeat?:boolean, noInfo?:boolean}} [options] noInfo: do not show port mouse hints in the info line
 */
export function updateHoverToolTip(event, port, overlink, options = {})
{
    gui.emitEvent("portHovered", port);
    if (!port) return;

    let txt = getPortDescription(port, overlink || options.noInfo);
    let val = null;

    if (port && !port.uiAttribs.hidePort) //! port.uiAttribs.hideParam
    {
        if (port.type == Port.TYPE_NUMBER)
        {
            val = port.getValueForDisplay();
            if (utils.isNumeric(val))val = Math.round(val * 1000) / 1000;

            txt += "<span class=\"tooltip_value\">" + val + "</span>";
        }
        else if (port.type == Port.TYPE_STRING)
        {
            val = port.getValueForDisplay();
            if (isMultilineString(val))
            {
                val = "\"" + val + "\"";
                txt += ": <span class=\"tooltip_value multiline-string-port\">" + val + "</span>";
            }
            else
            {
                val = "\"" + val + "\"";
                txt += ": <span class=\"tooltip_value\">" + val + "</span>";
            }
        }
        else if (port.type == Port.TYPE_ARRAY)
        {
            val = port.get();
            if (val)
            {
                txt += " (total:" + val.length + ") <span class=\"tooltip_value\">";
                for (let i = 0; i < Math.min(3, val.length); i++)
                {
                    if (i != 0)txt += ", ";

                    if (utils.isNumeric(val[i]))txt += Math.round(val[i] * 1000) / 1000;
                    else if (typeof val[i] == "string")txt += "\"" + val[i] + "\"";
                    else if (typeof val[i] == "object")
                    {
                        txt += "[object]";
                    }
                    else JSON.stringify(val[i]);
                }

                txt += " ... </span>";
            }
            else txt += "<span class=\"tooltip_value\">null</span>";
        }
        else if (port.type == Port.TYPE_OBJECT)
        {
            if (!port.get())txt += "<span class=\"tooltip_value\">null</span>";
            if (port.get())
            {
                if (port.get().getInfoOneLineShort)txt += "<span class=\"tooltip_value\">" + port.get().getInfoOneLineShort() + "</span>";
                else if (port.get().getInfoOneLine)txt += "<span class=\"tooltip_value\">" + port.get().getInfoOneLine() + "</span>";
            }
        }
        else
        {
            txt += "&nbsp;&nbsp;";
        }

        if (gui.patchView.patchRenderer.dragLine && gui.patchView.patchRenderer.dragLine.isActive)
        {
            let oport = gui.patchView.patchRenderer.dragLine.glPort.port;
            if (gui.patchView.patchRenderer.dragLine._startGlPorts[0])
                oport = gui.patchView.patchRenderer.dragLine._startGlPorts[0].port;

            if (!Link.canLink(port, oport))
                txt += "<br/><br/><span class=\"icon icon-alert-triangle icon-warning icon-near-text fleft\"></span> &nbsp;" + Link.canLinkText(port, oport);
        }
    }
    txt += "&nbsp;";

    if (port.apf > 0) txt += "" + Math.round(port.apf * 100) / 100 + " APF ";

    showToolTip(event, txt, true);

    if (overlink)
    {
        clearInterval(CABLES.UI.hoverInterval);
        CABLES.UI.hoverInterval = -1;
    }

    if (!options.noRepeat && CABLES.UI.hoverInterval == -1)
        CABLES.UI.hoverInterval = setInterval(
            () =>
            {
                updateHoverToolTip(event, port, overlink, options);
            }, 50);
}
