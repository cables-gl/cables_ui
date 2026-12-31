import { vec3, mat4 } from "gl-matrix";
import { Port } from "cables";
import { CglContext } from "cables-corelibs/cgl/cgl_state.js";
import { gui } from "../../gui.js";
import undo from "../../utils/undo.js";

/**
 * @typedef GizmoParams
 * @property {Port} posX
 * @property {Port} posY
 * @property {Port} posZ
 * @property {Port} [rotX] degrees, the op has to rotate in the order x,y,z
 * @property {Port} [rotY]
 * @property {Port} [rotZ]
 * @property {Port} [scaleX]
 * @property {Port} [scaleY]
 * @property {Port} [scaleZ]
 * @property {Port} [scale] single value without axis: scale, size, radius...
 * @property {string} [mode]
 * @property {number} [x]
 * @property {number} [y]
 * @property {number} [scaleHandleX]
 * @property {number} [scaleHandleY]
 * @property {number} [xx]
 * @property {number} [xy]
 * @property {number} [yx]
 * @property {number} [yy]
 * @property {number} [zx]
 * @property {number} [zy]
 * @property {vec3} [coord]
 * @property {vec3} [coordX]
 * @property {vec3} [coordY]
 * @property {vec3} [coordZ]
 * @property {number} [dist]
 * @property {Array<Array<{x: number, y: number, front: boolean}>>} [rings]
 */

const AXES = ["X", "Y", "Z"];
const AXIS_COLORS = ["#f00", "#0f0", "#00f"];
const HANDLE_DISTANCE = 50;
const RING_SEGMENTS = 64;
const DEG2RAD = Math.PI / 180;

export default class Gizmo
{

    #params = null;
    #eleCenter = null;
    #eleX = null;
    #eleY = null;
    #eleZ = null;
    #eleXZ = null;
    #eleXY = null;
    #eleYZ = null;
    lineX = null;
    lineY = null;
    lineZ = null;
    #eleScale = null;
    #lineScale = null;
    #eleRings = null;
    #ringPaths = [];

    #origValue = 0;
    #dragSum = 0;
    #dragSumY = 0;
    #dragDir = [0, 0];
    #dragDirY = [0, 0];
    #dragMode = null;

    /** @type {{axis: number, ports: Port[], startValues: number[]}|null} */
    #dragRotation = null;
    hidden = true;
    dragging = false;

    static MODE_TRANSLATE = "translate";
    static MODE_ROTATE = "rotate";
    static MODE_SCALE = "scale";

    static EVENT_GUI_GIZMO_MOVE = "gizmoMove";

    /**
     *
     * @param {CglContext} cgl
     * @param {vec3} ndc normalized device coordinates
     */
    static ndcToCanvasParent(cgl, ndc)
    {
        const canvas = cgl.canvas;
        const w = cgl.canvasWidth / cgl.pixelDensity;
        const h = cgl.canvasHeight / cgl.pixelDensity;

        const scale = new DOMMatrix(canvas.style.transform).a;

        return {
            "x": (canvas.styleMarginLeft || 0) + w * 0.5 + ndc[0] * w * 0.5 * scale,
            "y": (canvas.styleMarginTop || 0) + h * 0.5 - ndc[1] * h * 0.5 * scale
        };
    }

    /**
     * @param {CglContext} cgl
     */
    constructor(cgl)
    {
        this._cgl = cgl;
    }

    dispose()
    {
        this.hidden = true;
        if (this.#eleCenter) this.#eleCenter.remove();
        if (this.#eleX) this.#eleX.remove();
        if (this.#eleY) this.#eleY.remove();
        if (this.#eleZ) this.#eleZ.remove();
        if (this.#eleXZ) this.#eleXZ.remove();
        if (this.#eleXY) this.#eleXY.remove();
        if (this.#eleYZ) this.#eleYZ.remove();
        if (this.lineX) this.lineX.remove();
        if (this.lineY) this.lineY.remove();
        if (this.lineZ) this.lineZ.remove();
        this.#eleScale?.remove();
        this.#lineScale?.remove();
        this.#eleRings?.remove();
    }

    /**
     * @param {number} x2
     * @param {number} y2
     */
    #getDragDir(x2, y2)
    {
        const xd = x2 - this.#params.x;
        const yd = y2 - this.#params.y;
        const length = Math.hypot(xd, yd) || 1;

        const scale = 1 / (length * Math.max(length, 10));
        return [xd * scale, yd * scale];
    }

    /**
     * @param {number} x1
     * @param {number} y1
     * @param {number} x2
     * @param {number} y2
     */
    #setPlaneDragDirs(x1, y1, x2, y2)
    {
        const ax = x1 - this.#params.x;
        const ay = y1 - this.#params.y;
        const bx = x2 - this.#params.x;
        const by = y2 - this.#params.y;

        // the determinant gets close to 0 when looking along the plane, limit the speed
        let det = ax * by - ay * bx;
        if (Math.abs(det) < 500) det = det < 0 ? -500 : 500;

        this.#dragDir = [by / det, -bx / det];
        this.#dragDirY = [-ay / det, ax / det];
    }

    /**
     * @param {number} x1
     * @param {number} y1
     * @param {number} x2
     * @param {number} y2
     */
    #getPlaneTransform(x1, y1, x2, y2)
    {
        const s = 1 / 30;
        const { x, y } = this.#params;
        return "matrix(" + [(x1 - x) * s, (y1 - y) * s, (x2 - x) * s, (y2 - y) * s, 0, 0].map((v) => { return v.toFixed(4); }).join(",") + ")";
    }

    /**
     * @param {GizmoParams} params
     * @param {string} mode
     */
    #getUsableMode(params, mode)
    {
        let ports = [];
        if (mode == Gizmo.MODE_ROTATE) ports = [params.rotX, params.rotY, params.rotZ];
        if (mode == Gizmo.MODE_SCALE) ports = [params.scale, params.scaleX, params.scaleY, params.scaleZ];
        return ports.some((p) => { return this.#isEditable(p); }) ? mode : Gizmo.MODE_TRANSLATE;
    }

    /**
     * @param {GizmoParams} params
     * @param {mat4} m
     * @param {number} radius
     * @param {Function} toScreen
     */
    #getRings(params, m, radius, toScreen)
    {
        const rings = [];
        const rot = mat4.clone(m);
        const isLocal = this.#canRotateLocal(params);
        if (isLocal) mat4.multiply(rot, rot, this.#getRotationMatrix([params.rotX.get(), params.rotY.get(), params.rotZ.get()]));

        const center = vec3.transformMat4(vec3.create(), [0, 0, 0], m);
        const offset = vec3.create();

        for (let axis = 0; axis < 3; axis++)
        {
            if (!isLocal && axis == 1) mat4.rotateX(rot, rot, (params.rotX?.get() || 0) * DEG2RAD);
            if (!isLocal && axis == 2) mat4.rotateY(rot, rot, (params.rotY?.get() || 0) * DEG2RAD);

            const points = [];
            for (let i = 0; i < RING_SEGMENTS; i++)
            {
                const a = i / RING_SEGMENTS * Math.PI * 2;
                const pos = vec3.create();
                pos[(axis + 1) % 3] = Math.cos(a) * radius;
                pos[(axis + 2) % 3] = Math.sin(a) * radius;
                vec3.transformMat4(pos, pos, rot);

                vec3.sub(offset, pos, center);
                const front = vec3.dot(offset, center) <= 0;

                vec3.transformMat4(pos, pos, this._cgl.pMatrix);
                points.push({ ...toScreen(pos), "front": front });
            }
            rings.push(points);
        }
        return rings;
    }

    /**
     * @param {number} axis
     * @param {PointerEvent} e
     */
    #startRingDrag(axis, e)
    {
        const points = this.#params?.rings?.[axis];
        if (!points) return;

        const rect = this.#eleRings.getBoundingClientRect();
        const x = e.clientX - rect.left;
        const y = e.clientY - rect.top;

        let nearest = 0;
        let nearestDist = Infinity;
        for (let i = 0; i < points.length; i++)
        {
            const dist = Math.hypot(points[i].x - x, points[i].y - y) + (points[i].front ? 0 : 8);
            if (dist < nearestDist)
            {
                nearest = i;
                nearestDist = dist;
            }
        }

        const prev = points[(nearest + RING_SEGMENTS - 1) % RING_SEGMENTS];
        const next = points[(nearest + 1) % RING_SEGMENTS];
        const tx = next.x - prev.x;
        const ty = next.y - prev.y;
        const length = Math.hypot(tx, ty) || 1;

        // moving the mouse by one ring radius along the ring is one radian
        const scale = 1 / (length * HANDLE_DISTANCE * DEG2RAD);
        this.#startDrag(this.#params["rot" + AXES[axis]], [tx * scale, ty * scale]);

        if (this.#canRotateLocal(this.#params))
        {
            const ports = [this.#params.rotX, this.#params.rotY, this.#params.rotZ];
            this.#dragRotation = { "axis": axis, "ports": ports, "startValues": ports.map((p) => { return p.get(); }) };
        }
    }

    /**
     * @param {GizmoParams} params
     */
    #canRotateLocal(params)
    {
        return this.#isEditable(params.rotX) && this.#isEditable(params.rotY) && this.#isEditable(params.rotZ);
    }

    /**
     * @param {number[]} degrees
     */
    #getRotationMatrix(degrees)
    {
        const m = mat4.identity(new Array(16));
        mat4.rotateX(m, m, degrees[0] * DEG2RAD);
        mat4.rotateY(m, m, degrees[1] * DEG2RAD);
        mat4.rotateZ(m, m, degrees[2] * DEG2RAD);
        return m;
    }

    /**
     * @param {number[]} m
     * @param {number[]} previous degrees
     */
    #getRotationAngles(m, previous)
    {
        const sinY = Math.max(-1, Math.min(1, m[8]));
        let candidates = [];

        if (Math.abs(sinY) > 0.9999999)
        {
            // gimbal lock: x and z rotate around the same axis, keep z
            const sum = Math.atan2(m[1], m[5]) / DEG2RAD;
            const x = sinY > 0 ? sum - previous[2] : previous[2] - sum;
            candidates = [[x, sinY * 90, previous[2]]];
        }
        else
        {
            const x = Math.atan2(-m[9], m[10]) / DEG2RAD;
            const y = Math.asin(sinY) / DEG2RAD;
            const z = Math.atan2(-m[4], m[0]) / DEG2RAD;
            candidates = [[x, y, z], [x + 180, 180 - y, z + 180]];
        }

        candidates = candidates.map((c) => { return c.map((v, i) => { return v + Math.round((previous[i] - v) / 360) * 360; }); });
        const dist = (c) => { return c.reduce((sum, v, i) => { return sum + Math.abs(v - previous[i]); }, 0); };
        candidates.sort((a, b) => { return dist(a) - dist(b); });
        return candidates[0].map((v) => { return Math.round(v * 10000) / 10000; });
    }

    #dragRotate()
    {
        const { axis, ports, startValues } = this.#dragRotation;
        const m = this.#getRotationMatrix(startValues);
        const axisVec = [0, 0, 0];
        axisVec[axis] = 1;
        mat4.rotate(m, m, this.#dragSum * DEG2RAD, axisVec);

        const angles = this.#getRotationAngles(m, ports.map((p) => { return p.get(); }));
        for (let i = 0; i < 3; i++)
        {
            if (angles[i] == ports[i].get()) continue;
            ports[i].set(angles[i]);
            gui.emitEvent(Gizmo.EVENT_GUI_GIZMO_MOVE, ports[i].op.id, ports[i].getName(), angles[i]);
        }
    }

    /**
     * @param {number} axis
     * @param {number} x
     * @param {number} y
     */
    #startAxisDrag(axis, x, y)
    {
        const prefix = this.#params.mode == Gizmo.MODE_SCALE ? "scale" : "pos";
        this.#startDrag(this.#params[prefix + AXES[axis]], this.#getDragDir(x, y));
    }

    /**
     * @param {Port} port
     * @param {number[]} dragDir
     */
    #startDrag(port, dragDir)
    {
        this._draggingPort = port;
        this._draggingPortY = null;
        this.#dragMode = this.#params.mode;
        this.#dragRotation = null;
        this.#origValue = port.get();
        this.#dragSum = 0;
        this.#dragDir = dragDir;
        this.dragger(this.#eleCenter);
    }

    #getDraggedValue()
    {
        if (this.#dragMode != Gizmo.MODE_SCALE) return this.#origValue + this.#dragSum;

        if (this.#origValue == 0) return Math.max(0, this.#dragSum);
        return this.#origValue * Math.max(0.001, 1 + this.#dragSum);
    }

    /**
     * @param {HTMLElement} container
     */
    #createRings(container)
    {
        const ns = "http://www.w3.org/2000/svg";
        this.#eleRings = document.createElementNS(ns, "svg");
        this.#eleRings.classList.add("gizmoRings");
        this.#eleRings.style.display = "none";

        for (let axis = 0; axis < 3; axis++)
        {
            const group = document.createElementNS(ns, "g");
            const line = document.createElementNS(ns, "path");
            line.classList.add("gizmoRing");
            line.setAttribute("stroke", AXIS_COLORS[axis]);

            const grab = document.createElementNS(ns, "path");
            grab.classList.add("gizmoRingGrab");
            grab.addEventListener("pointerdown", (e) => { this.#startRingDrag(axis, e); });

            group.append(line, grab);
            this.#eleRings.appendChild(group);
            this.#ringPaths.push([line, grab]);
        }
        container.appendChild(this.#eleRings);
    }

    /**
     * @param {any} params
     */
    #updateRings(params)
    {
        this.#eleRings.style.display = params.rings ? "block" : "none";
        if (!params.rings) return;

        for (let axis = 0; axis < 3; axis++)
        {
            let d = "";
            if (this.#isEditable(params["rot" + AXES[axis]]))
                d = "M" + params.rings[axis].map((pt) => { return pt.x.toFixed(1) + " " + pt.y.toFixed(1); }).join("L") + "Z";

            for (const path of this.#ringPaths[axis]) path.setAttribute("d", d);
        }
    }

    /**
     * @param {GizmoParams} params
     * @param {string} [mode]
     */
    set(params, mode = Gizmo.MODE_TRANSLATE)
    {
        if (!params) return this.setParams(params);

        const cgl = this._cgl;
        if (!cgl) return;
        cgl.pushModelMatrix();
        const toScreen = (trans) => { return Gizmo.ndcToCanvasParent(cgl, trans); };

        function distance(x1, y1, x2, y2)
        {
            const xd = x2 - x1;
            const yd = y2 - y1;
            return Math.sqrt(xd * xd + yd * yd);
        }

        const m = mat4.create();
        const pos = vec3.create();
        const trans = vec3.create();
        const transX = vec3.create();
        const transY = vec3.create();
        const transZ = vec3.create();
        const identVec = vec3.create();

        mat4.translate(cgl.mvMatrix, cgl.mvMatrix, [params.posX.get(), params.posY.get(), params.posZ.get()]);
        mat4.multiply(m, cgl.vMatrix, cgl.mvMatrix);

        vec3.transformMat4(pos, identVec, m);

        mode = this.#getUsableMode(params, mode);
        let tempParams = { ...params, "mode": mode };

        // ops scale after rotating, so the scale axes are rotated
        if (mode == Gizmo.MODE_SCALE)
        {
            if (params.rotX) mat4.rotateX(m, m, params.rotX.get() * DEG2RAD);
            if (params.rotY) mat4.rotateY(m, m, params.rotY.get() * DEG2RAD);
            if (params.rotZ) mat4.rotateZ(m, m, params.rotZ.get() * DEG2RAD);
        }

        if (pos[2] > 0)
        {
            tempParams = null;
        }
        else
        {
            vec3.transformMat4(trans, pos, cgl.pMatrix);
            const zero = toScreen(trans);

            // measure with a step much smaller than the camera distance, otherwise the measured points can end up behind the camera
            const scale = Math.max(Math.hypot(m[0], m[1], m[2]), Math.hypot(m[4], m[5], m[6]), Math.hypot(m[8], m[9], m[10])) || 1;
            const step = Math.max(-pos[2], 0.001) * 0.01 / scale;

            // normalize distance to gizmo handles
            vec3.transformMat4(pos, [step, 0, 0], m);
            vec3.transformMat4(transX, pos, cgl.pMatrix);
            let screenDist = toScreen(transX);
            const d1 = distance(zero.x, zero.y, screenDist.x, screenDist.y);

            vec3.transformMat4(pos, [0, step, 0], m);
            vec3.transformMat4(transX, pos, cgl.pMatrix);
            screenDist = toScreen(transX);
            const d2 = distance(zero.x, zero.y, screenDist.x, screenDist.y);

            vec3.transformMat4(pos, [0, 0, step], m);
            vec3.transformMat4(transX, pos, cgl.pMatrix);
            screenDist = toScreen(transX);
            const d3 = distance(zero.x, zero.y, screenDist.x, screenDist.y);

            const d = Math.max(d3, Math.max(d1, d2));
            const w = (step / (d + 0.00000001)) * HANDLE_DISTANCE;
            this._multi = w;

            vec3.transformMat4(pos, [w, 0, 0], m);
            vec3.transformMat4(transX, pos, cgl.pMatrix);

            vec3.transformMat4(pos, [0, w, 0], m);
            vec3.transformMat4(transY, pos, cgl.pMatrix);

            vec3.transformMat4(pos, [0, 0, w], m);
            vec3.transformMat4(transZ, pos, cgl.pMatrix);

            const screenX = toScreen(transX);
            const screenY = toScreen(transY);
            const screenZ = toScreen(transZ);

            // console.log(screenZ);

            tempParams.x = zero.x;
            tempParams.y = zero.y;
            tempParams.scaleHandleX = zero.x + HANDLE_DISTANCE * Math.SQRT1_2;
            tempParams.scaleHandleY = zero.y - HANDLE_DISTANCE * Math.SQRT1_2;
            tempParams.xx = screenX.x;
            tempParams.xy = screenX.y;
            tempParams.yx = screenY.x;
            tempParams.yy = screenY.y;
            tempParams.zx = screenZ.x;
            tempParams.zy = screenZ.y;

            tempParams.coord = trans;
            tempParams.coordX = transX;
            tempParams.coordY = transY;
            tempParams.coordZ = transZ;

            tempParams.dist = w;

            if (mode == Gizmo.MODE_ROTATE) tempParams.rings = this.#getRings(params, m, w, toScreen);
        }

        cgl.popModelMatrix();

        this.setParams(tempParams);
    }

    /**
     * not using port.isLinked(), it is also true for animated ports, which can be dragged
     *
     * @param {Port} [port]
     */
    #isEditable(port)
    {
        return !!port && !port.uiAttribs.greyout && port.links.length == 0 && !port.isBoundToVar();
    }

    setParams(params)
    {
        this.#params = params;
        if (!this._cgl) return;
        if (!this.#eleCenter)
        {
            const container = this._cgl.canvas.parentElement;
            if (!container) return;

            this.#eleCenter = document.createElement("div");
            this.#eleCenter.id = "gizmo";

            this.#eleCenter.style.background = "#fff";
            this.#eleCenter.style.display = "none";
            this.#eleCenter.style.opacity = "0.9";
            this.#eleCenter.style.pointerEvents = "none";
            // this._eleCenter.style['border-radius']="1130px";
            // this._eleCenter.style.transform='scale(2)';
            this.#eleCenter.classList.add("gizmo");
            container.appendChild(this.#eleCenter);

            this.#eleX = document.createElement("div");
            this.#eleX.id = "gizmoX";
            this.#eleX.style.background = "#f00";
            this.#eleX.style.display = "none";
            this.#eleX.classList.add("gizmo");
            container.appendChild(this.#eleX);

            this.#eleXZ = document.createElement("div");
            this.#eleXZ.id = "gizmoXZ";
            this.#eleXZ.style.background = "#f0f";
            this.#eleXZ.style.display = "none";
            this.#eleXZ.style.opacity = "0.5";
            this.#eleXZ.style.borderRadius = "0";
            this.#eleXZ.classList.add("gizmo");
            container.appendChild(this.#eleXZ);

            this.#eleXY = document.createElement("div");
            this.#eleXY.id = "gizmoXY";
            this.#eleXY.style.background = "#ff0";
            this.#eleXY.style.display = "none";
            this.#eleXY.style.opacity = "0.5";
            this.#eleXY.style.borderRadius = "0";
            this.#eleXY.classList.add("gizmo");
            container.appendChild(this.#eleXY);

            this.#eleYZ = document.createElement("div");
            this.#eleYZ.id = "gizmoYZ";
            this.#eleYZ.style.background = "#0ff";
            this.#eleYZ.style.display = "none";
            this.#eleYZ.style.opacity = "0.5";
            this.#eleYZ.style.borderRadius = "0";
            this.#eleYZ.classList.add("gizmo");
            container.appendChild(this.#eleYZ);

            this.#eleY = document.createElement("div");
            this.#eleY.id = "gizmoY";
            this.#eleY.style.background = "#0f0";
            this.#eleY.style.display = "none";
            this.#eleY.classList.add("gizmo");
            container.appendChild(this.#eleY);

            this.#eleZ = document.createElement("div");
            this.#eleZ.id = "gizmoZ";
            this.#eleZ.style.background = "#00f";
            this.#eleZ.style.display = "none";

            this.#eleZ.classList.add("gizmo");
            container.appendChild(this.#eleZ);

            this.lineX = new htmlLine(container, "#f00");
            this.lineY = new htmlLine(container, "#0f0");
            this.lineZ = new htmlLine(container, "#00f");

            this.#eleScale = document.createElement("div");
            this.#eleScale.id = "gizmoScale";
            this.#eleScale.style.background = "#fff";
            this.#eleScale.style.display = "none";
            this.#eleScale.classList.add("gizmo", "gizmoSquare");
            container.appendChild(this.#eleScale);
            this.#lineScale = new htmlLine(container, "#fff");
            this.#eleScale.addEventListener("pointerdown", () =>
            {
                if (this.#params) this.#startDrag(this.#params.scale, this.#getDragDir(this.#params.scaleHandleX, this.#params.scaleHandleY));
            });

            this.#createRings(container);

            this.#eleX.addEventListener("pointerdown", () => { if (this.#params) this.#startAxisDrag(0, this.#params.xx, this.#params.xy); });

            this.#eleY.addEventListener("pointerdown", () => { if (this.#params) this.#startAxisDrag(1, this.#params.yx, this.#params.yy); });

            this.#eleZ.addEventListener("pointerdown", () => { if (this.#params) this.#startAxisDrag(2, this.#params.zx, this.#params.zy); });

            this.#eleXZ.addEventListener(
                "pointerdown",
                () =>
                {
                    if (!this.#params) return;
                    this._draggingPort = this.#params.posX;
                    this.#dragMode = Gizmo.MODE_TRANSLATE;
                    this.#dragRotation = null;
                    this._draggingPortY = this.#params.posZ;

                    this.#origValue = this.#params.posX.get();
                    this._origValueY = this.#params.posZ.get();
                    this.#dragSum = 0;
                    this.#dragSumY = 0;
                    this.#setPlaneDragDirs(this.#params.xx, this.#params.xy, this.#params.zx, this.#params.zy);
                    this.dragger(this.#eleCenter);
                }
            );

            this.#eleXY.addEventListener(
                "pointerdown",
                () =>
                {
                    if (!this.#params) return;
                    this._draggingPort = this.#params.posX;
                    this.#dragMode = Gizmo.MODE_TRANSLATE;
                    this.#dragRotation = null;
                    this._draggingPortY = this.#params.posY;

                    this.#origValue = this.#params.posX.get();
                    this._origValueY = this.#params.posY.get();

                    this.#dragSum = 0;
                    this.#dragSumY = 0;
                    this.#setPlaneDragDirs(this.#params.xx, this.#params.xy, this.#params.yx, this.#params.yy);
                    this.dragger(this.#eleCenter);
                }
            );
            this.#eleYZ.addEventListener(
                "pointerdown",
                () =>
                {
                    if (!this.#params) return;
                    this._draggingPort = this.#params.posZ;
                    this.#dragMode = Gizmo.MODE_TRANSLATE;
                    this.#dragRotation = null;
                    this._draggingPortY = this.#params.posY;

                    this.#origValue = this.#params.posZ.get();
                    this._origValueY = this.#params.posY.get();
                    this.#dragSum = 0;
                    this.#dragSumY = 0;
                    this.#setPlaneDragDirs(this.#params.zx, this.#params.zy, this.#params.yx, this.#params.yy);
                    this.dragger(this.#eleCenter);
                }
            );
        }

        if (!params)
        {
            if (this.hidden) return;
            const self = this;
            setTimeout(() =>
            {
                this.hidden = true;
                this.#eleCenter.style.display = "none";
                this.#eleXZ.style.display = "none";
                this.#eleXY.style.display = "none";
                this.#eleYZ.style.display = "none";
                this.#eleX.style.display = "none";
                this.#eleZ.style.display = "none";
                this.#eleY.style.display = "none";

                this.lineX.hide();
                this.lineZ.hide();
                this.lineY.hide();

                this.#eleScale.style.display = "none";
                this.#lineScale.hide();
                this.#eleRings.style.display = "none";
            }, 1);
            return;
        }

        this.hidden = false;

        const isTranslate = params.mode == Gizmo.MODE_TRANSLATE;
        const isScale = params.mode == Gizmo.MODE_SCALE;
        let axisPorts = [];
        if (isTranslate) axisPorts = [params.posX, params.posY, params.posZ];
        if (isScale) axisPorts = [params.scaleX, params.scaleY, params.scaleZ];
        const [freeX, freeY, freeZ] = [0, 1, 2].map((i) => { return this.#isEditable(axisPorts[i]); });

        if (freeX) this.lineX.show();
        else this.lineX.hide();
        if (freeY) this.lineY.show();
        else this.lineY.hide();
        if (freeZ) this.lineZ.show();
        else this.lineZ.hide();

        this.#eleCenter.style.display = "block";
        this.#eleCenter.style.left = params.x + "px";
        this.#eleCenter.style.top = params.y + "px";

        this.#eleXZ.style.display = isTranslate && freeX && freeZ ? "block" : "none";
        this.#eleXZ.style.left = (params.xx + params.zx) / 2 + "px";
        this.#eleXZ.style.top = (params.xy + params.zy) / 2 + "px";
        this.#eleXZ.style.transform = this.#getPlaneTransform(params.xx, params.xy, params.zx, params.zy);

        this.#eleXY.style.display = isTranslate && freeX && freeY ? "block" : "none";
        this.#eleXY.style.left = (params.xx + params.yx) / 2 + "px";
        this.#eleXY.style.top = (params.xy + params.yy) / 2 + "px";
        this.#eleXY.style.transform = this.#getPlaneTransform(params.xx, params.xy, params.yx, params.yy);

        this.#eleYZ.style.display = isTranslate && freeY && freeZ ? "block" : "none";
        this.#eleYZ.style.left = (params.zx + params.yx) / 2 + "px";
        this.#eleYZ.style.top = (params.zy + params.yy) / 2 + "px";
        this.#eleYZ.style.transform = this.#getPlaneTransform(params.zx, params.zy, params.yx, params.yy);

        this.#eleX.style.display = freeX ? "block" : "none";
        this.#eleX.style.left = params.xx + "px";
        this.#eleX.style.top = params.xy + "px";

        this.#eleY.style.display = freeY ? "block" : "none";
        this.#eleY.style.left = params.yx + "px";
        this.#eleY.style.top = params.yy + "px";

        this.#eleZ.style.display = freeZ ? "block" : "none";
        this.#eleZ.style.left = params.zx + "px";
        this.#eleZ.style.top = params.zy + "px";

        for (const el of [this.#eleX, this.#eleY, this.#eleZ]) el.classList.toggle("gizmoSquare", isScale);

        const freeScale = isScale && this.#isEditable(params.scale);
        this.#eleScale.style.display = freeScale ? "block" : "none";
        this.#eleScale.style.left = params.scaleHandleX + "px";
        this.#eleScale.style.top = params.scaleHandleY + "px";
        if (freeScale) this.#lineScale.show();
        else this.#lineScale.hide();
        this.#lineScale.set(params.x, params.y, params.scaleHandleX, params.scaleHandleY);

        this.#updateRings(params);

        this.lineX.set(params.x, params.y, params.xx, params.xy);
        this.lineY.set(params.x, params.y, params.yx, params.yy);
        this.lineZ.set(params.x, params.y, params.zx, params.zy);
    }

    dragger(el)
    {
        let isDown = false;
        let pointerLockFirstTime = false;
        const self = this;
        const incMode = 0;

        function keydown(e) {}

        const down = (e) =>
        {
            if (CABLES.UI) gui.savedState.setUnSaved("transformDown", this.#params.posX.op.getSubPatch());

            isDown = true;
            this.dragging = true;
            document.addEventListener("pointerlockchange", lockChange, false);
            document.addEventListener("mozpointerlockchange", lockChange, false);
            document.addEventListener("webkitpointerlockchange", lockChange, false);
            document.addEventListener("keydown", keydown, false);
            el.requestPointerLock = el.requestPointerLock || el.mozRequestPointerLock || el.webkitRequestPointerLock;

            // the lock is granted async, the mouse could already be released again
            el.requestPointerLock()?.then(() => { if (!isDown) document.exitPointerLock(); });
        };

        const up = (e) =>
        {
            if (self._draggingPort)
            {
                let changes = [{ "port": self._draggingPort, "oldValue": self.#origValue, "newValue": self._draggingPort.get() }];
                if (self.#dragRotation) changes = self.#dragRotation.ports.map((port, i) => { return { "port": port, "oldValue": self.#dragRotation.startValues[i], "newValue": port.get() }; });
                if (self._draggingPortY) changes.push({ "port": self._draggingPortY, "oldValue": self._origValueY, "newValue": self._draggingPortY.get() });

                const setValues = (key) =>
                {
                    for (const change of changes)
                    {
                        change.port.set(change[key]);
                        gui.emitEvent("portValueEdited", change.port.op, change.port, change[key]);
                    }
                };

                if (changes.some((c) => { return c.oldValue !== c.newValue; }))
                    undo.add({
                        "title": "move gizmo " + changes.map((c) => { return c.port.name; }).join(", "),
                        "undo": function () { setValues("oldValue"); },
                        "redo": function () { setValues("newValue"); }
                    });
            }

            if (CABLES.UI && this.#params) gui.savedState.setUnSaved("transformUp", this.#params.posX.op.getSubPatch());

            isDown = false;
            this.dragging = false;
            document.removeEventListener("pointerlockchange", lockChange, false);
            document.removeEventListener("mozpointerlockchange", lockChange, false);
            document.removeEventListener("webkitpointerlockchange", lockChange, false);
            document.removeEventListener("keydown", keydown, false);

            if (document.exitPointerLock) document.exitPointerLock();

            document.removeEventListener("mouseup", up);
            document.removeEventListener("pointerdown", down);

            document.removeEventListener("pointermove", move, false);

            if (CABLES.UI && self._draggingPort) gui.opParams.show(self._draggingPort.op);
        };

        const move = (e) =>
        {
            if (pointerLockFirstTime)
            {
                pointerLockFirstTime = false;
                return;
            }

            if (CABLES.UI && this.#params) gui.savedState.setUnSaved("transformMove", this.#params.posX.op.getSubPatch());

            if (self._draggingPortY)
            {
                const multi = self._multi || 1;
                let vX = (e.movementX * self.#dragDir[0] + e.movementY * self.#dragDir[1]) * multi;
                let vY = (e.movementX * self.#dragDirY[0] + e.movementY * self.#dragDirY[1]) * multi;

                if (e.shiftKey) vX *= 0.025;
                if (e.shiftKey) vY *= 0.025;
                self.#dragSum += vX;
                self.#dragSumY += vY;
                const newValue = self.#origValue + self.#dragSum;
                const newValueY = self._origValueY + self.#dragSumY;
                self._draggingPort.set(newValue);
                self._draggingPortY.set(newValueY);
                if (CABLES.UI) gui.emitEvent(Gizmo.EVENT_GUI_GIZMO_MOVE, self._draggingPort.op.id, self._draggingPort.getName(), newValue);
                if (CABLES.UI) gui.emitEvent(Gizmo.EVENT_GUI_GIZMO_MOVE, self._draggingPortY.op.id, self._draggingPortY.getName(), newValueY);
            }
            else
            {
                // one axis...
                let v = (e.movementX * self.#dragDir[0] + e.movementY * self.#dragDir[1]);
                if (self.#dragMode == Gizmo.MODE_TRANSLATE) v *= self._multi || 1;
                if (e.shiftKey) v *= 0.025;
                self.#dragSum += v;
                if (self.#dragRotation) return self.#dragRotate();

                const newValue = self.#getDraggedValue();
                self._draggingPort.set(newValue);
                if (CABLES.UI) gui.emitEvent(Gizmo.EVENT_GUI_GIZMO_MOVE, self._draggingPort.op.id, self._draggingPort.getName(), newValue);
            }
        };

        function lockChange(e)
        {
            if (document.pointerLockElement === el || document.mozPointerLockElement === el || document.webkitPointerLockElement === el)
            {
                pointerLockFirstTime = true;
                document.addEventListener("pointermove", move, false);
            }
            else
            {
                // escape clicked...
                self._draggingPort.set(self.#origValue);
                self.#dragRotation?.ports.forEach((port, i) => { port.set(self.#dragRotation.startValues[i]); });
                if (self._draggingPortY) self._draggingPortY.set(self._origValueY);
                up();
            }
        }

        document.addEventListener("mouseup", up);
        document.addEventListener("pointerdown", down);
    }
}

const htmlLine = function (parentElement, color)
{
    let line = null;

    function createLineElement(x, y, length, angle)
    {
        line = document.createElement("div");
        const styles = "border: 1px solid " + color + "; " +
                   "width: " + length + "px; " +
                   "height: 0px; " +
                   "transform: rotate(" + angle + "rad); " +
                   "position: absolute; " +
                   "top: " + y + "px; " +
                   "left: " + x + "px; ";
        line.setAttribute("style", styles);
        line.classList.add("gizmoline");
        return line;
    }

    function setPos(x, y, length, angle)
    {
        line.style.width = length + "px";
        line.style.top = y + "px";
        line.style.left = x + "px";
        line.style.transform = "rotate(" + angle + "rad)";
        line.style["z-index"] = "9999";
    }

    this.set = function (x1, y1, x2, y2)
    {
        let a = x1 - x2,
            b = y1 - y2,
            c = Math.sqrt(a * a + b * b);

        let sx = (x1 + x2) / 2,
            sy = (y1 + y2) / 2;

        let x = sx - c / 2,
            y = sy;

        const alpha = Math.PI - Math.atan2(-b, a);

        setPos(x, y, c, alpha);
    };

    this.remove = function ()
    {
        line.remove();
    };

    this.hide = function ()
    {
        if (line) line.style.display = "none";
    };

    this.show = function ()
    {
        if (line) line.style.display = "block";
    };

    parentElement.appendChild(createLineElement(100, 100, 200, 200));
    this.hide();
};
