import { Logger, Events, ele } from "cables-shared-client";
import { Op, Patch } from "cables";
import gluiconfig from "./gluiconfig.js";
import Gui, { gui } from "../gui.js";
import { UserSettings, userSettings } from "../components/usersettings.js";
import GlPatch from "./glpatch.js";
import { UiOp } from "../core_extend_op.js";

/** @typedef {import("../api/opsserver.js").LinterDiag} LinterDiag */

/**
 * @typedef VizLayerOptions
 * @property {number} x
 * @property {number} y
 * @property {number} width
 * @property {number} height
 * @property {number} scale
 * @property {boolean} useGl
 * @property {number} vizLayer
 * @property {number} pixelDensity
 */
/**
 * @typedef VizLayerItem
 * @property {number} posX
 * @property {number} posY
 * @property {number} screenPosX
 * @property {number} screenPosY
 * @property {UiOp} op
 * @property {number} w
 * @property {number} h
 */

/**
 * @typedef VizTextOptions
 * @property {boolean} showWhitespace
 * @property {boolean} showLineNum
 * @property {number} fontSize
 * @property {boolean} zoomText
 * @property {boolean} wrap
 * @property {number} scroll
 * @property {string} syntax
 * @property {LinterDiag[]} diagnostics
 * @property {Object} highlightLines
 */

const MAX_VIZ_NODES = 20;

/** Draws data visualizations on the patchfield (e.g. VizTexture, VizGraph, VizString ops). */
export default class VizLayer extends Events
{

    /**
     * @param {GlPatch} glPatch
     */
    constructor(glPatch)
    {
        super();

        this._log = new Logger("VizLayer");
        this.renderMs = null;
        this._usingGl = false;

        /** @type {VizLayerItem[]} */
        this._items = [];
        this._itemsLookup = {};
        this._glPatch = glPatch;
        this.paused = userSettings.get(UserSettings.PREF_VIZLAYER_PAUSED) || false;

        gui.on(Gui.EVENT_UILOADED, () =>
        {
            this._updateSize();
        });

        this._glPatch.on(GlPatch.EVENT_META_SCROLL, (delta, x, y) =>
        {
            if (delta > 0)delta = 1;
            else delta = -1;
            delta *= 0.01;

            const item = this.getItemByPos(x, y);
            if (item)
            {
                const scrollPort = item.op.getPortByName("Scroll");
                if (scrollPort)
                {
                    scrollPort.setValue(Math.min(1, Math.max(0, scrollPort.get() + delta)));
                }
            }
        });

        userSettings.on(UserSettings.EVENT_CHANGE, (key, value) =>
        {
            if (key == "vizlayerpaused") this.paused = value;
        });

        this._glPatch.on(GlPatch.EVENT_RESIZE, this._updateSize.bind(this));

        this._eleCanvas = document.createElement("canvas");

        this._eleCanvas.id = "gluiPreviewLayer";
        this._eleCanvas.classList.add("gluiPreviewLayer");

        ele.byId("glpatch2").appendChild(this._eleCanvas);

        this._updateSize();

        // gui.corePatch()
        glPatch.cgl.on("beginFrame", () =>
        {
            this._fallBackrendererDisabled = true;
            this._usingGl = true;
            this.renderVizLayer(true);
        });

        gui.corePatch().on(Patch.EVENT_OP_ADDED, (a) =>
        {
            if (a.renderVizLayer || a.renderVizLayerGpu)
            {
                let item = this._itemsLookup[a.id];
                if (item) this._log.log("vizlayer id already exists...");
                if (!item)
                {
                    item = {
                        "op": a,
                        "port": a.portsIn[0],
                        "ports": a.portsIn
                    };

                    this._itemsLookup[a.id] = item;

                    item.op.on("delete", (op) =>
                    {
                        this._removeOpItem(op);
                    });

                    this._items.push(item);
                }
            }
        });
    }

    _updateSize()
    {
        if (this._eleCanvas.width != this._glPatch.cgl.canvasWidth ||
            this._eleCanvas.height != this._glPatch.cgl.canvasHeight)
        {
            this._eleCanvas.style.width = this._glPatch.cgl.canvas.width / window.devicePixelRatio + "px";
            this._eleCanvas.style.height = this._glPatch.cgl.canvas.height / window.devicePixelRatio + "px";

            gui.patchView.updateBoundingRect();
            this._eleCanvas.style.left = gui.patchView.boundingRect.left + "px";
            this._eleCanvas.style.top = gui.patchView.boundingRect.top + "px";
            this._eleCanvas.width = this._glPatch.cgl.canvasWidth;
            this._eleCanvas.height = this._glPatch.cgl.canvasHeight;
            this._canvasCtx = this._eleCanvas.getContext("2d");
        }
    }

    render()
    {

    }

    /**
     * @param {number} x
     * @param {number} y
     */
    getItemByPos(x, y)
    {

        for (let i = 0; i < this._items.length; i++)
        {
            if (x > this._items[i].screenPosX && x < this._items[i].screenPosX + this._items[i].w &&
                y > this._items[i].screenPosY && y < this._items[i].screenPosY + this._items[i].h)
            {
                return this._items[i];

            }

        }
    }

    /**
     * @param {CgpContext} cgp
     */
    renderWebGpuPreviews(cgp)
    {
        for (let i = 0; i < this._items.length; i++)
        {
            const item = this._items[i];
            if (item.op.renderVizLayerGpu) item.op.renderVizLayerGpu(cgp);
        }
    }

    /**
     * @param {boolean} gl
     */
    renderVizLayer(gl)
    {
        const startTime = performance.now();
        if (gui.canvasManager.mode == gui.canvasManager.CANVASMODE_MAXIMIZED) return;
        if (!gl && this._fallBackrendererDisabled)
        {
            if (performance.now() - this.lastGlRendering > 500) this._fallBackrendererDisabled = false;
            return;
        }
        if (gl && !this._glPatch.cgl.hasFrameStarted() && this._usingGl)
        {
            this._usingGl = false;
            return;
        }

        if (gl) this.lastGlRendering = performance.now();

        this._canvasCtx.clearRect(0, 0, this._eleCanvas.width, this._eleCanvas.height);
        this._canvasCtx.fillStyle = gui.theme.colors_vizlayer.colorBackground || "#222";

        const perf = gui.uiProfiler.start("glVizPreviewLayer.renderVizLayer");
        const paddingY = this._glPatch.viewBox.patchToScreenConv(0, 25)[1];

        this._updateSize();

        const w = this._eleCanvas.width;

        let count = 0;
        for (let i = 0; i < this._items.length; i++)
        {
            const item = this._items[i];
            const port = item.port;
            if (!port || !item.op || !item.op.uiAttribs || !item.op.uiAttribs.translate || item.op.uiAttribs.hidden) continue;

            const glop = this._glPatch.getGlOp(item.op);
            if (!glop || glop.opUiAttribs.subPatch != this._glPatch.subPatch) continue;

            item.posX = glop.x;
            item.posY = glop.y;

            const pos = this._glPatch.viewBox.patchToScreenCoords(item.posX, item.posY);
            if (!item.op.uiAttribs.vizLayerFullOpSize)
                pos[1] += paddingY;

            item.screenPosX = pos[0];
            item.screenPosY = pos[1];

            pos[0] *= window.devicePixelRatio;
            pos[1] *= window.devicePixelRatio;

            let ww = glop.w;
            if (glop.opUiAttribs.resizable)ww += gluiconfig.rectResizeSize;

            const sizeOp = this._glPatch.viewBox.patchToScreenConv(ww, glop.h);
            const size = [sizeOp[0], sizeOp[1] - paddingY - (paddingY / 2)];
            item.w = size[0];
            if (item.op.uiAttribs.vizLayerFullOpSize) size[1] = sizeOp[1];
            item.h = size[1];

            sizeOp[0] *= window.devicePixelRatio;
            sizeOp[1] *= window.devicePixelRatio;

            size[0] *= window.devicePixelRatio;
            size[1] *= window.devicePixelRatio;

            if (pos[0] < -sizeOp[0] || pos[1] < -sizeOp[1] || pos[0] > this._eleCanvas.width || pos[1] > this._eleCanvas.height) continue;

            this._canvasCtx.save();

            /*
             * this._canvasCtx.clearRect(pos[0] - 1, pos[1] - 1, size[0] + 2, size[1] + 2);
             * this._canvasCtx.strokeStyle = "transparent";
             */

            let region = new Path2D();
            region.rect(pos[0], pos[1], size[0], size[1]);
            this._canvasCtx.clip(region);

            const scale = 1000 / gui.patchView._patchRenderer.viewBox.zoom * 1.5;

            if (count > MAX_VIZ_NODES || this.paused || Math.max(sizeOp[1], sizeOp[0]) < 20)
            {
                this._canvasCtx.save();
                this._canvasCtx.scale(scale, scale);

                this._canvasCtx.font = "normal 6px sourceCodePro";
                this._canvasCtx.fillStyle = gui.theme.colors_vizlayer.colorText || "#FFF";

                this._canvasCtx.textAlign = "center";
                let text = "paused";
                if (count > MAX_VIZ_NODES)text = "limited";
                this._canvasCtx.fillText(text, (pos[0] + size[0] / 2) / scale, (pos[1] + (size[1] / 2)) / scale);
                this._canvasCtx.restore();
            }
            else
            {
                const layer =
                {
                    "x": pos[0],
                    "y": pos[1],
                    "width": size[0],
                    "height": size[1],
                    "scale": w / gui.patchView._patchRenderer.viewBox.zoom * 0.6,
                    "useGl": this._usingGl,
                    "vizLayer": this,
                    "pixelDensity": window.devicePixelRatio
                };
                if (!item.op.uiAttribs.vizLayerMaxZoom || this._glPatch.viewBox.zoom < item.op.uiAttribs.vizLayerMaxZoom)
                    if (pos[0] === pos[0] && size[0] === size[0])
                    {
                        if (item.op.renderVizLayer)item.op.renderVizLayer(this._canvasCtx, layer, this);
                    }
            }

            item.oldPos = [pos[0], pos[1], size[0], size[1]];

            this._canvasCtx.restore();
            this.renderMs = performance.now() - this.lastGlRendering;

            count++;
        }

        if (gui.texturePreview().needsVizLayer())
            gui.texturePreview().drawVizLayer(this._canvasCtx);

        if (this._glPatch.debugData)
            this._glPatch.debugData.numVizLayers = count;

        perf.finish();
        gui.corePatch().perfProfiler.setDuration("ui vizlayer", performance.now() - startTime);
    }

    /**
     * @param {Op} op
     */
    _removeOpItem(op)
    {
        if (!op)
        {
            this._log.log("unknown vizlayer to remove");
            return;
        }
        const it = this._itemsLookup[op.id];

        let idx = this._items.indexOf(it);

        if (idx > -1) this._items.splice(idx, 1);
        else this._log.warn("could not find item");

        delete this._itemsLookup[op.id];

        if (this._items.length == 0) this._canvasCtx.clearRect(0, 0, this._eleCanvas.width, this._eleCanvas.height);
    }

    pauseInteraction()
    {
        this._eleCanvas.style["pointer-events"] = "none";
    }

    resumeInteraction()
    {
        this._eleCanvas.style["pointer-events"] = "none";
    }

    clear(ctx, layer)
    {
        ctx.fillStyle = gui.theme.colors_vizlayer.colorBackground || "#222" || "#222";
        ctx.fillRect(layer.x, layer.y, layer.width, layer.height);
    }

    /**
     * fill an area with a checkerboard, e.g. behind transparent images
     * @param {CanvasRenderingContext2D} ctx
     * @param {number} x
     * @param {number} y
     * @param {number} w
     * @param {number} h
     * @param {boolean} [bright]
     */
    drawCheckerboard(ctx, x, y, w, h, bright = false)
    {
        this._checkerPatterns = this._checkerPatterns || {};
        const key = bright ? "bright" : "dark";

        if (!this._checkerPatterns[key])
        {
            // same colors as the canvas background patterns in scss/components/meta.scss
            const colors = bright ? ["#ffffff", "#cccccc"] : ["#333333", "#000000"];
            const s = 8 * window.devicePixelRatio;
            const tile = document.createElement("canvas");
            tile.width = tile.height = s * 2;
            const tileCtx = tile.getContext("2d");
            tileCtx.fillStyle = colors[0];
            tileCtx.fillRect(0, 0, s * 2, s * 2);
            tileCtx.fillStyle = colors[1];
            tileCtx.fillRect(0, 0, s, s);
            tileCtx.fillRect(s, s, s, s);

            this._checkerPatterns[key] = ctx.createPattern(tile, "repeat");
        }

        const pattern = this._checkerPatterns[key];
        // anchored to the area, so the pattern moves with the op instead of staying fixed on screen
        pattern.setTransform(new DOMMatrix([1, 0, 0, 1, x, y]));
        ctx.fillStyle = pattern;
        ctx.fillRect(x, y, w, h);
    }

    _textWrap(str, max)
    {
        const space = " ";
        const lines = str.split("\n");
        const newLines = [];
        const newLinesIdx = [];

        for (let i = 0; i < lines.length; i++)
        {
            const words = lines[i].split(" ");
            let charCount = 0;
            let lineWords = [];
            for (let j = 0; j < words.length; j++)
            {
                charCount += words[j].length + 1;

                if (charCount - 1 > max && lineWords.length > 0)
                {
                    newLines.push(lineWords.join(space));
                    newLinesIdx.push(i);
                    charCount = words[j].length + 1;
                    lineWords = [];
                }
                lineWords.push(words[j]);
            }
            newLines.push(lineWords.join(space));
            newLinesIdx.push(i);
        }

        return {
            "linesIdx": newLinesIdx,
            "lines": newLines
        };
    }

    /**
     * @param {CanvasRenderingContext2D} ctx
     * @param {VizLayerOptions} layer
     * @param {string[]} lines
     * @param {VizTextOptions} options
     */
    renderText(ctx, layer, lines, options)
    {
        let indent = "";

        let fs = Math.max(1, options.fontSize);
        if (options.zoomText)fs *= (1.0 / layer.scale);
        let padding = fs * 0.25;
        const lineHeight = fs + padding;
        let numLines = Math.floor(layer.height / layer.scale / lineHeight);

        ctx.font = "normal " + fs + "px sourceCodePro";
        ctx.fillStyle = gui.theme.colors_vizlayer.colorText || "#FFF";

        if (options.showLineNum) for (let i = 0; i < (lines.length + " ").length; i++) indent += " ";

        const charWidth = ctx.measureText("M").width;
        const numChars = Math.floor((layer.width / layer.scale - padding * 2) / charWidth) - indent.length;

        ctx.fillStyle = gui.theme.colors_vizlayer.colorText || "#FFF";

        let hl = options.syntax && options.syntax != "text";

        let linesIdx = null;
        let lb = "\n";
        if (options.showWhitespace) lb = "⏎" + lb;

        if (options.wrap)
        {
            const r = this._textWrap(lines.join(lb), numChars);
            lines = r.lines;
            linesIdx = r.linesIdx;
        }

        let offset = Math.floor((options.scroll || 0) * lines.length);
        offset = Math.max(offset, 0);
        offset = Math.min(offset, lines.length - numLines);
        if (lines.length < numLines) offset = 0;

        let lastline = -1;

        let redlines = {};
        if (options.diagnostics)
            for (let i = 0; i < options.diagnostics.length; i++)
                if (!redlines[options.diagnostics[i].line])
                    redlines[options.diagnostics[i].line] = options.diagnostics[i];

        for (let i = offset; i < offset + numLines; i += 1)
        {
            if (i >= lines.length || i < 0) continue;

            let line = lines[i];
            if (options.showWhitespace)
            {
                line = line.replaceAll(" ", "·");
                line = line.replaceAll("\t", "⇿");
                line = line.replaceAll("\n", "⏎\n");
            }
            if (line.length > numChars) line = line.substring(0, Math.max(0, numChars - 3)) + "...";

            if (options.highlightLines && options.highlightLines.lines && options.highlightLines.lines.includes(i))
            {

                ctx.fillStyle = "#555555";
                ctx.fillRect(
                    layer.x / layer.scale + padding,
                    layer.y / layer.scale + ((i - offset) * lineHeight) + 3,
                    layer.width,
                    lineHeight
                );

            }

            if (redlines[i])
            {

            }
            if (redlines[i + 1])
            {
                ctx.fillStyle = "#550000";
                ctx.fillRect(
                    layer.x / layer.scale + padding,
                    layer.y / layer.scale + ((i - offset) * lineHeight) + 3,
                    layer.width,
                    lineHeight
                );
            }

            if (options.showLineNum)
            {
                let idx = i;
                if (linesIdx)idx = linesIdx[i];

                if (lastline != idx)
                {
                    lastline = idx;
                    ctx.fillStyle = gui.theme.colors_vizlayer.colorLineNumbers || "#888";
                    ctx.fillText(String(idx + 1),
                        layer.x / layer.scale + padding,
                        layer.y / layer.scale + lineHeight + ((i - offset) * lineHeight));
                    ctx.fillStyle = gui.theme.colors_vizlayer.colorText || "#FFF";
                }
            }
            if (hl)
            {
                const data = hljs.highlight(line, { "language": options.syntax });

                let fake = "";
                for (let j = 0; j < data._emitter.rootNode.children.length; j++)
                {
                    const child = data._emitter.rootNode.children[j];
                    let nextChild = null;
                    if (data._emitter.rootNode.children.length >= j + 1) nextChild = data._emitter.rootNode.children[j + 1];
                    if (typeof child == "string")
                    {
                        ctx.fillStyle = gui.theme.colors_vizlayer.colorText || "#888";
                        ctx.fillText(indent + fake + child,
                            layer.x / layer.scale + padding,
                            layer.y / layer.scale + lineHeight + ((i - offset) * lineHeight));
                        for (let k = 0; k < child.length; k++) fake += " ";
                    }
                    else
                    {
                        if (child.scope && child.children)
                        {
                            if (child.scope == "built_in")ctx.fillStyle = "#418ce9"; // blue
                            else if (child.scope == "comment")ctx.fillStyle = "#49d6b2"; // green
                            else if (child.scope == "number")ctx.fillStyle = "#49d6b2"; // cyan
                            else if (options.syntax == "js" && child.scope == "string" && nextChild && nextChild == ": ")
                            {
                                ctx.fillStyle = "#ecce64";
                            }
                            else if (child.scope == "string")ctx.fillStyle = "#d57272";
                            else if (child.scope == "literal")ctx.fillStyle = "#49d6b2"; // cyan
                            else if (child.scope == "meta" || child.scope == "keyword" || child.scope == "type") ctx.fillStyle = "#ecce64"; // yello
                            else
                            {
                                ctx.fillStyle = "#d00";
                            }
                            for (let l = 0; l < child.children.length; l++)
                            {
                                ctx.fillText(indent + fake + child.children[l],
                                    layer.x / layer.scale + padding,
                                    layer.y / layer.scale + lineHeight + ((i - offset) * lineHeight));
                                for (let k = 0; k < child.children[l].length; k++) fake += " ";
                            }
                        }
                    }
                }
            }
            else
            {
                ctx.fillText(indent + line,
                    layer.x / layer.scale + padding,
                    layer.y / layer.scale + lineHeight + ((i - offset) * lineHeight));
            }

            if (redlines[i])
            {

                ctx.fillStyle = "#220000";
                ctx.fillRect(
                    layer.x / layer.scale + padding,
                    layer.y / layer.scale + ((i - offset) * lineHeight) + 3,
                    layer.width,
                    lineHeight
                );
                ctx.fillStyle = "#ffffff";
                ctx.fillText(indent + redlines[i].message,
                    layer.x / layer.scale + padding,
                    layer.y / layer.scale + lineHeight + ((i - offset) * lineHeight));

            }
        }

        const gradHeight = 30;

        if (offset > 0)
        {
            const radGrad = ctx.createLinearGradient(0, layer.y / layer.scale + 5, 0, layer.y / layer.scale + gradHeight);
            radGrad.addColorStop(0, gui.theme.colors_vizlayer.colorBackground || "#222");
            radGrad.addColorStop(1, "rgba(34,34,34,0.0)");
            ctx.fillStyle = radGrad;
            ctx.fillRect(layer.x / layer.scale, layer.y / layer.scale, layer.width, gradHeight);
        }

        if ((offset + numLines) < lines.length)
        {
            const radGrad = ctx.createLinearGradient(0, layer.y / layer.scale + layer.height / layer.scale - gradHeight + 5, 0, layer.y / layer.scale + layer.height / layer.scale - gradHeight + gradHeight);
            radGrad.addColorStop(1, gui.theme.colors_vizlayer.colorBackground || "#222");
            radGrad.addColorStop(0, "rgba(34,34,34,0.0)");
            ctx.fillStyle = radGrad;
            ctx.fillRect(layer.x / layer.scale, layer.y / layer.scale + layer.height / layer.scale - gradHeight, layer.width, gradHeight);
        }
    }
}
