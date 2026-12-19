import { mat4, quat, vec3 } from "gl-matrix";
import { Framebuffer2, Geometry, Mesh, Shader, Uniform } from "cables-corelibs";
import { DEG2RAD } from "cables-corelibs/cgl/cgl_utils.js";
import { nl } from "cables-corelibs/cg/constants.js";
import overlayShaderVert from "./overlaymeshes.vert";
import { gui } from "../../gui.js";

/** @typedef {import("cables").Op} CablesOp */

const helperMeshes = {};
helperMeshes.count = 0;

export default helperMeshes;

helperMeshes.startFramebuffer = function (cgl)
{
    if (!helperMeshes.FB || !helperMeshes.FB.fb)
    {
        helperMeshes.FB = {};

        helperMeshes.FB.fb = new Framebuffer2(cgl, 8, 8, {
            "isFloatingPointTexture": false,
            "depth": true,
            "clear": false,
            "multisampling": true,
            "multisamplingSamples": 4
        });
    }

    if (helperMeshes.FB.oldWidth != cgl.canvasWidth || helperMeshes.FB.oldHeight != cgl.canvasHeight)
    {
        helperMeshes.FB.fb.setSize(cgl.canvasWidth, cgl.canvasHeight);
        helperMeshes.FB.oldWidth = cgl.canvasWidth;
        helperMeshes.FB.oldHeight = cgl.canvasHeight;
    }

    helperMeshes.FB.fb.renderStart(cgl);

    if (cgl.frameCycler != helperMeshes.FB.oldFrameCycle)
    {
        cgl.gl.clearColor(0, 0, 0, 0);
        cgl.gl.clear(cgl.gl.COLOR_BUFFER_BIT | cgl.gl.DEPTH_BUFFER_BIT);
        helperMeshes.FB.oldFrameCycle = cgl.frameCycler;
    }
};

helperMeshes.endFramebuffer = function (cgl)
{
    helperMeshes.FB.fb.renderEnd();
};

helperMeshes.getDefaultShader = function (cgl, options = {})
{
    let name = "defaultShader";

    if (options.billboarded)name = "defaultShaderBillboard";
    if (options.light)name = "defaultShaderLight";

    if (!helperMeshes[name])
    {
        helperMeshes[name] = new Shader(cgl, "marker shader");
        helperMeshes[name].setSource(overlayShaderVert, options.light ? Shader.getDefaultFragmentShader(0.6, 0.5, 0.1) : Shader.getDefaultFragmentShader(0.6, 0.6, 0.6));
        if (options.billboarded)helperMeshes[name].toggleDefine("BILLBOARD", true);
    }
    return helperMeshes[name];
};

helperMeshes.getSelectedShader = function (cgl, options = {})
{
    let name = "selectedShader";

    if (options.billboarded)name = "selectedShaderBillboard";
    if (options.light)name = "selectedShaderLight";

    if (!helperMeshes[name])
    {
        helperMeshes[name] = new Shader(cgl, "marker shader");
        const special = chroma(getComputedStyle(document.documentElement).getPropertyValue("--color-special").trim()).gl();
        helperMeshes[name].setSource(overlayShaderVert, options.light ? Shader.getDefaultFragmentShader(1, 0.85, 0.2) : Shader.getDefaultFragmentShader(special[0], special[1], special[2]));
        if (options.billboarded)helperMeshes[name].toggleDefine("BILLBOARD", true);
    }
    return helperMeshes[name];
};

helperMeshes.drawCircle = function (op, size)
{

    /** @type {CglContext} */
    const cgl = op.patch.cgl;

    if (!helperMeshes.CIRCLE)
    {
        helperMeshes.CIRCLE = {};

        helperMeshes.CIRCLE.vScale = vec3.create();
        function bufferData()
        {
            let verts = [];
            let tc = [];
            const segments = 80;
            let degInRad = 0;
            const radius = 1;

            for (let i = 0; i <= Math.round(segments); i++)
            {
                degInRad = (360.0 / Math.round(segments)) * i * DEG2RAD;
                verts.push(
                    Math.cos(degInRad) * radius,
                    Math.sin(degInRad) * radius,
                    0
                );
                tc.push(0, 0);
            }

            let geom = new Geometry("sphere marker");
            geom.setPointVertices(verts);
            geom.setTexCoords(tc);
            geom.vertexNormals = verts.slice();
            helperMeshes.CIRCLE.mesh = new Mesh(cgl, geom);
        }

        bufferData();
    }

    if (cgl.lastMesh) cgl.lastMesh.unBind();

    cgl.pushModelMatrix();
    helperMeshes.startFramebuffer(cgl);

    vec3.set(helperMeshes.CIRCLE.vScale, size, size, size);
    mat4.scale(cgl.mvMatrix, cgl.mvMatrix, helperMeshes.CIRCLE.vScale);

    let shader = helperMeshes.getDefaultShader(cgl, { "billboarded": true });

    if (gui.patchView.isCurrentOp(op)) shader = helperMeshes.getSelectedShader(cgl, { "billboarded": true });
    shader.glPrimitive = cgl.gl.LINE_STRIP;

    helperMeshes.CIRCLE.mesh.render(shader);
    helperMeshes.count++;
    cgl.popModelMatrix();
    helperMeshes.endFramebuffer(cgl);
};

/**
 * @param {CglContext} cgl
 * @param {boolean} dashed
 */
function getCircleMesh(cgl, dashed)
{
    const name = dashed ? "SPHERE_OUTLINE_DASHED" : "SPHERE_OUTLINE";
    if (!helperMeshes[name])
    {
        const verts = [];
        const segments = 128;

        // dashed is drawn as LINES, which only connects every other pair of vertices
        const numVerts = dashed ? segments : segments + 1;
        for (let i = 0; i < numVerts; i++)
        {
            const rad = (360 / segments) * i * DEG2RAD;
            verts.push(Math.cos(rad), Math.sin(rad), 0);
        }

        const geom = new Geometry("circle marker");
        geom.setPointVertices(verts);
        geom.setTexCoords(new Array(verts.length / 3 * 2).fill(0));
        geom.vertexNormals = verts.slice();
        helperMeshes[name] = new Mesh(cgl, geom);
    }
    return helperMeshes[name];
}

const outlineMatrix = mat4.create();
const outlineQuat = quat.create();
const outlineNormal = vec3.create();
const outlineCenter = vec3.create();
const outlineScale = vec3.create();
const axisZ = vec3.fromValues(0, 0, 1);

/**
 * visible edge of a unit sphere in the current model matrix, seen from the camera
 *
 * @param {CglContext} cgl
 * @param {Shader} shader
 * @param {boolean} dashed
 */
function drawSphereOutline(cgl, shader, dashed)
{
    mat4.multiply(outlineMatrix, cgl.vMatrix, cgl.mMatrix);
    mat4.invert(outlineMatrix, outlineMatrix);

    let offset = 0;
    let radius = 1;

    const isOrthographic = cgl.pMatrix[15] == 1;
    if (isOrthographic)
    {
        vec3.set(outlineNormal, outlineMatrix[8], outlineMatrix[9], outlineMatrix[10]);
    }
    else
    {
        vec3.set(outlineNormal, outlineMatrix[12], outlineMatrix[13], outlineMatrix[14]);
        const dist = vec3.length(outlineNormal);
        if (dist <= 1) return; // camera is inside, there is no visible edge

        // perspective: the edge is in front of the center and smaller than the radius
        offset = 1 / dist;
        radius = Math.sqrt(1 - offset * offset);
    }

    vec3.normalize(outlineNormal, outlineNormal);
    vec3.scale(outlineCenter, outlineNormal, offset);
    vec3.set(outlineScale, radius, radius, radius);
    quat.rotationTo(outlineQuat, axisZ, outlineNormal);
    mat4.fromRotationTranslationScale(outlineMatrix, outlineQuat, outlineCenter, outlineScale);

    cgl.pushModelMatrix();
    mat4.multiply(cgl.mMatrix, cgl.mMatrix, outlineMatrix);
    shader.glPrimitive = dashed ? cgl.gl.LINES : cgl.gl.LINE_STRIP;
    getCircleMesh(cgl, dashed).render(shader);
    shader.glPrimitive = cgl.gl.LINE_STRIP; // the shader is shared and overrides the primitive of other helper meshes
    cgl.popModelMatrix();
}

/**
 * @param {Op} op
 * @param {number} size radius
 * @param {Object} [options]
 * @param {boolean} [options.outline] only draw the outline facing the camera, without the axis circles
 * @param {boolean} [options.dashed] same as outline, but dashed, e.g. for a falloff
 * @param {boolean} [options.light]
 */
helperMeshes.drawSphere = function (op, size, options = {})
{
    const cgl = op.patch.cgl;

    if (!helperMeshes.SPHERE)
    {
        helperMeshes.SPHERE = {};

        helperMeshes.SPHERE.vScale = vec3.create();
        function bufferData()
        {
            let verts = [];
            let tc = [];
            const segments = 80;
            let i = 0, degInRad = 0;
            const radius = 1;

            for (i = 0; i <= Math.round(segments); i++)
            {
                degInRad = (360.0 / Math.round(segments)) * i * DEG2RAD;
                verts.push(Math.cos(degInRad) * radius);
                verts.push(0);
                verts.push(Math.sin(degInRad) * radius);
                tc.push(0, 0);
            }

            const geom = new Geometry("sphere marker");
            geom.setPointVertices(verts);
            geom.setTexCoords(tc);
            geom.vertexNormals = verts.slice();

            //---

            verts = [];
            tc = [];
            for (i = 0; i <= Math.round(segments) * 1.25; i++)
            {
                degInRad = (360.0 / Math.round(segments)) * i * DEG2RAD;
                verts.push(Math.cos(degInRad) * radius);
                verts.push(Math.sin(degInRad) * radius);
                verts.push(0);
                tc.push(0, 0);
            }

            const geom2 = new Geometry("sphere marker");
            geom2.setPointVertices(verts);
            geom2.setTexCoords(tc);
            geom2.vertexNormals = verts.slice();

            //---

            verts = [];
            tc = [];
            for (i = 0; i <= Math.round(segments); i++)
            {
                degInRad = (360.0 / Math.round(segments)) * i * DEG2RAD;
                verts.push(0);
                verts.push(Math.cos(degInRad) * radius);
                verts.push(Math.sin(degInRad) * radius);
                tc.push(0, 0);
            }

            const geom3 = new Geometry("sphere marker");
            geom3.setPointVertices(verts);
            geom3.setTexCoords(tc);
            geom3.vertexNormals = verts.slice();

            geom.merge(geom2);
            geom.merge(geom3);
            helperMeshes.SPHERE.mesh = new Mesh(cgl, geom);
        }

        bufferData();
    }

    if (cgl.lastMesh) cgl.lastMesh.unBind();

    cgl.pushModelMatrix();
    helperMeshes.startFramebuffer(cgl);

    vec3.set(helperMeshes.SPHERE.vScale, size, size, size);
    mat4.scale(cgl.mvMatrix, cgl.mvMatrix, helperMeshes.SPHERE.vScale);

    let shader = helperMeshes.getDefaultShader(cgl, options);
    if (gui.patchView.isCurrentOp(op)) shader = helperMeshes.getSelectedShader(cgl, options);

    if (!options.outline && !options.dashed)
    {
        shader.glPrimitive = cgl.gl.LINE_STRIP;
        helperMeshes.SPHERE.mesh.render(shader);
    }
    drawSphereOutline(cgl, shader, !!options.dashed);
    helperMeshes.count++;
    cgl.popModelMatrix();

    helperMeshes.endFramebuffer(cgl);
};

/**
 * tip is at the origin, opens along -z, so mat4.targetTo can be used to aim it
 *
 * @param {Op} op
 * @param {number} radius radius of the base
 * @param {number} length distance from tip to base
 */
helperMeshes.drawCone = function (op, radius, length, options = {})
{
    const cgl = op.patch.cgl;

    if (!helperMeshes.CONE)
    {
        helperMeshes.CONE = {};
        helperMeshes.CONE.vScale = vec3.create();

        const verts = [];
        const tc = [];
        const segments = 80;
        const sideLines = 4;

        for (let i = 0; i <= segments; i++)
        {
            const rad = (360 / segments) * i * DEG2RAD;
            const x = Math.cos(rad);
            const y = Math.sin(rad);

            verts.push(x, y, -1);
            tc.push(0, 0);

            if (i < segments && i % (segments / sideLines) == 0)
            {
                // to the tip and back, keeps it one line strip
                verts.push(0, 0, 0, x, y, -1);
                tc.push(0, 0, 0, 0);
            }
        }

        const geom = new Geometry("cone marker");
        geom.setPointVertices(verts);
        geom.setTexCoords(tc);
        geom.vertexNormals = verts.slice();
        helperMeshes.CONE.mesh = new Mesh(cgl, geom);
    }

    if (cgl.lastMesh) cgl.lastMesh.unBind();

    cgl.pushModelMatrix();
    helperMeshes.startFramebuffer(cgl);

    vec3.set(helperMeshes.CONE.vScale, radius, radius, length);
    mat4.scale(cgl.mvMatrix, cgl.mvMatrix, helperMeshes.CONE.vScale);

    let shader = helperMeshes.getDefaultShader(cgl, options);
    if (gui.patchView.isCurrentOp(op)) shader = helperMeshes.getSelectedShader(cgl, options);

    shader.glPrimitive = cgl.gl.LINE_STRIP;
    helperMeshes.CONE.mesh.render(shader);
    helperMeshes.count++;
    cgl.popModelMatrix();

    helperMeshes.endFramebuffer(cgl);
};

helperMeshes.drawAxisMarker = function (op, size)
{
    const cgl = op.patch.cgl;

    if (!helperMeshes.MARKER)
    {
        helperMeshes.MARKER = {};

        const geom = new Geometry("marker");
        geom.setPointVertices([
            0.00001, 0, 0, 1, 0, 0,
            0, 0.00001, 0, 0, 1, 0,
            0, 0, 0.00001, 0, 0, 1
        ]);
        // geom.resetTextureCoords();

        helperMeshes.MARKER.mesh = new Mesh(cgl, geom, { "glPrimitive": cgl.gl.LINES });
        helperMeshes.MARKER.mesh.setGeom(geom);

        const frag = "" + nl + "IN vec3 axisColor;" + nl + "void main()" + nl + "{" + nl + "    vec4 col=vec4(axisColor,1.0);" + nl + "    outColor = col;" + nl + "}";

        const vert = "" + nl
            + "IN vec3 vPosition;" + nl
            + "UNI mat4 projMatrix;" + nl
            + "UNI mat4 mvMatrix;" + nl
            + "OUT vec3 axisColor;" + nl
            + "void main()" + nl
            + "{" + nl
            + "   vec4 pos=vec4(vPosition, 1.0);" + nl
            + "   if(pos.x!=0.0)axisColor=vec3(1.0,0.3,0.0);" + nl
            + "   if(pos.y!=0.0)axisColor=vec3(0.0,1.0,0.2);" + nl
            + "   if(pos.z!=0.0)axisColor=vec3(0.0,0.5,1.0);" + nl
            + "   gl_Position = projMatrix * mvMatrix * pos;" + nl
            + "}";

        helperMeshes.MARKER.shader = new Shader(cgl, "markermaterial");
        helperMeshes.MARKER.shader.setSource(vert, frag);

        helperMeshes.MARKER.vScale = vec3.create();
    }

    helperMeshes.startFramebuffer(cgl);

    if (size === undefined) size = 2;
    cgl.pushModelMatrix();

    cgl.pushShader(helperMeshes.MARKER.shader);

    vec3.set(helperMeshes.MARKER.vScale, size, size, size);
    mat4.scale(cgl.mvMatrix, cgl.mvMatrix, helperMeshes.MARKER.vScale);

    cgl.pushDepthTest(false);

    helperMeshes.MARKER.mesh.render(cgl.getShader());

    helperMeshes.count++;
    cgl.popDepthTest();
    cgl.popShader();
    cgl.popModelMatrix();

    helperMeshes.endFramebuffer(cgl);
};

helperMeshes.drawLineSourceDest = function (op, sourceX, sourceY, sourceZ, destX, destY, destZ, options = {})
{
    const cgl = op.patch.cgl;
    if (!helperMeshes.ARROW_SRC_DST)
    {
        helperMeshes.ARROW_SRC_DST = {};

        const verts = [];
        verts.push(sourceX, sourceY, sourceZ);
        verts.push(destX, destY, destZ);

        const tc = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
        const geom = new Geometry("helpermesh");
        geom.vertices = verts;
        geom.setTexCoords(tc);
        geom.vertexNormals = verts.slice();
        helperMeshes.ARROW_SRC_DST.geom = geom;
        helperMeshes.ARROW_SRC_DST.cube = new Mesh(cgl, geom, { "glPrimitive": cgl.gl.LINES });
    }
    else
    {
        helperMeshes.ARROW_SRC_DST.geom.setVertices([sourceX, sourceY, sourceZ, destX, destY, destZ]);
        helperMeshes.ARROW_SRC_DST.cube.updateVertices(helperMeshes.ARROW_SRC_DST.geom);
    }

    if (cgl.lastMesh) cgl.lastMesh.unBind();

    cgl.pushModelMatrix();
    helperMeshes.startFramebuffer(cgl);

    let shader = helperMeshes.getDefaultShader(cgl, options);
    if (gui.patchView.isCurrentOp(op)) shader = helperMeshes.getSelectedShader(cgl, options);

    helperMeshes.ARROW_SRC_DST.cube.render(shader);
    helperMeshes.count++;

    cgl.popModelMatrix();
    helperMeshes.endFramebuffer(cgl);
};

helperMeshes.drawArrow = function (op, sizeX, rotX, rotY, rotZ, options = {})
{
    const cgl = op.patch.cgl;

    if (!helperMeshes.ARROW)
    {
        helperMeshes.ARROW = {};
        helperMeshes.ARROW.vScale = vec3.create();

        function bufferData()
        {
            const verts = [];

            verts.push(0, -1, 0);
            verts.push(0.25, -0.75, 0);

            verts.push(0, -1, 0);
            verts.push(-0.25, -0.75, 0);

            verts.push(0, -1, 0);
            verts.push(0, 0, 0);

            const tc = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];

            const geom = new Geometry("helpermesh");
            geom.vertices = verts;
            geom.setTexCoords(tc);
            geom.vertexNormals = verts.slice();

            helperMeshes.ARROW.cube = new Mesh(cgl, geom, { "glPrimitive": cgl.gl.LINES });
        }

        bufferData();
    }

    if (cgl.lastMesh) cgl.lastMesh.unBind();

    cgl.pushModelMatrix();
    helperMeshes.startFramebuffer(cgl);

    vec3.set(helperMeshes.ARROW.vScale, sizeX, sizeX, sizeX);
    mat4.scale(cgl.mvMatrix, cgl.mvMatrix, helperMeshes.ARROW.vScale);

    if (rotX) mat4.rotateX(cgl.mvMatrix, cgl.mvMatrix, rotX * DEG2RAD);
    if (rotY) mat4.rotateY(cgl.mvMatrix, cgl.mvMatrix, rotY * DEG2RAD);
    if (rotZ) mat4.rotateZ(cgl.mvMatrix, cgl.mvMatrix, rotZ * DEG2RAD);

    let shader = helperMeshes.getDefaultShader(cgl, options);
    if (gui.patchView.isCurrentOp(op)) shader = helperMeshes.getSelectedShader(cgl, options);

    helperMeshes.ARROW.cube.render(shader);
    helperMeshes.count++;

    cgl.popModelMatrix();
    helperMeshes.endFramebuffer(cgl);
};

helperMeshes.drawXPlane = function (op, sizeX, rotX, rotY, rotZ)
{
    const cgl = op.patch.cgl;

    if (!helperMeshes.XPLANE)
    {
        helperMeshes.XPLANE = {};
        helperMeshes.XPLANE.vScale = vec3.create();

        function bufferData()
        {
            const verts = [
                -1, -1, 0,
                1, 1, 0,
                -1, 1, 0,
                1, -1, 0,
                1, 1, 0,
                -1, 1, 0,
                -1, -1, 0,
                1, -1, 0
            ];

            const tc = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];

            const geom = new Geometry("helpermesh");
            geom.vertices = verts;
            geom.setTexCoords(tc);
            geom.vertexNormals = verts.slice();

            helperMeshes.XPLANE.mesh = new Mesh(cgl, geom, cgl.gl.LINE_STRIP);
        }

        bufferData();
    }

    if (cgl.lastMesh) cgl.lastMesh.unBind();

    cgl.pushModelMatrix();
    helperMeshes.startFramebuffer(cgl);

    vec3.set(helperMeshes.XPLANE.vScale, sizeX, sizeX, sizeX);
    mat4.scale(cgl.mvMatrix, cgl.mvMatrix, helperMeshes.XPLANE.vScale);

    if (rotX) mat4.rotateX(cgl.mvMatrix, cgl.mvMatrix, rotX * DEG2RAD);
    if (rotY) mat4.rotateY(cgl.mvMatrix, cgl.mvMatrix, rotY * DEG2RAD);
    if (rotZ) mat4.rotateZ(cgl.mvMatrix, cgl.mvMatrix, rotZ * DEG2RAD);

    let shader = helperMeshes.getDefaultShader(cgl);
    if (gui.patchView.isCurrentOp(op)) shader = helperMeshes.getSelectedShader(cgl);

    helperMeshes.XPLANE.mesh.render(shader);
    helperMeshes.count++;

    cgl.popModelMatrix();
    helperMeshes.endFramebuffer(cgl);
};

/**
 * @param {CglContext} cgl
 */
function getDashedCubeMesh(cgl)
{
    if (!helperMeshes.CUBE_DASHED)
    {
        const verts = [];
        const dashes = 16;
        const segments = dashes * 2 - 1; // starts and ends with a dash, so corners are closed

        for (let axis = 0; axis < 3; axis++)
            for (const a of [-1, 1])
                for (const b of [-1, 1])
                    for (let i = 0; i <= segments; i++)
                    {
                        const v = [0, 0, 0];
                        v[axis] = (i / segments) * 2 - 1;
                        v[(axis + 1) % 3] = a;
                        v[(axis + 2) % 3] = b;
                        verts.push(...v);
                    }

        const geom = new Geometry("dashed cube marker");
        geom.setPointVertices(verts);
        geom.setTexCoords(new Array(verts.length / 3 * 2).fill(0));
        geom.vertexNormals = verts.slice();
        helperMeshes.CUBE_DASHED = new Mesh(cgl, geom);
    }
    return helperMeshes.CUBE_DASHED;
}

/**
 * @param {Op} op
 * @param {number} sizeX half of the width
 * @param {number} [sizeY] default sizeX
 * @param {number} [sizeZ] default sizeX
 * @param {Object} [options]
 * @param {boolean} [options.dashed] e.g. for a falloff
 */
helperMeshes.drawCube = function (op, sizeX, sizeY, sizeZ, options = {})
{
    const cgl = op.patch.cgl;

    if (!helperMeshes.CUBE)
    {
        helperMeshes.CUBE = {};
        helperMeshes.CUBE.vScale = vec3.create();

        function bufferData()
        {
            const verts = new Float32Array([
                -1, -1, 1,
                1, -1, 1,
                1, 1, 1,
                -1, 1, 1,
                -1, -1, 1,

                -1, -1, -1,
                1, -1, -1,
                1, 1, -1,
                -1, 1, -1,
                -1, -1, -1,

                -1, -1, -1,
                -1, 1, -1,
                -1, 1, 1,
                -1, -1, 1,
                -1, -1, -1,

                1, -1, -1,
                1, 1, -1,
                1, 1, 1,
                1, -1, 1,
                1, -1, -1
            ]);

            const tc = new Float32Array([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);

            const geom = new Geometry("helpermesh");
            geom.vertices = verts;
            geom.setTexCoords(tc);
            geom.vertexNormals = verts.slice();

            helperMeshes.CUBE.mesh = new Mesh(cgl, geom, cgl.gl.LINE_STRIP);
        }

        bufferData();
    }

    if (cgl.lastMesh) cgl.lastMesh.unBind();

    cgl.pushModelMatrix();
    helperMeshes.startFramebuffer(cgl);

    if (sizeY == undefined) sizeY = sizeX;
    if (sizeZ == undefined) sizeZ = sizeX;
    vec3.set(helperMeshes.CUBE.vScale, sizeX, sizeY, sizeZ);
    mat4.scale(cgl.mvMatrix, cgl.mvMatrix, helperMeshes.CUBE.vScale);

    let shader = helperMeshes.getDefaultShader(cgl);
    if (gui.patchView.isCurrentOp(op)) shader = helperMeshes.getSelectedShader(cgl);

    if (options.dashed)
    {
        shader.glPrimitive = cgl.gl.LINES;
        getDashedCubeMesh(cgl).render(shader);
    }

    shader.glPrimitive = cgl.gl.LINE_STRIP;
    if (!options.dashed) helperMeshes.CUBE.mesh.render(shader);
    helperMeshes.count++;

    cgl.popModelMatrix();
    helperMeshes.endFramebuffer(cgl);
};

/**
 * box for orthographic, frustum for perspective projections
 *
 * @param {CablesOp} op
 * @param {mat4} viewProjMatrix
 */
helperMeshes.drawFrustum = function (op, viewProjMatrix)
{
    const cgl = op.patch.cgl;

    cgl.pushModelMatrix();
    if (mat4.invert(cgl.mMatrix, viewProjMatrix)) helperMeshes.drawCube(op, 1);
    cgl.popModelMatrix();
};

helperMeshes.drawMarkerLayer = function (cgl, size)
{
    if (!gui.shouldDrawOverlay) return;

    if (helperMeshes.count == 0) return;
    helperMeshes.count = 0;

    if (!helperMeshes.FB || !helperMeshes.FB.fb) return;

    const currentViewPort = cgl.getViewPort();
    const w = currentViewPort[2];
    const h = currentViewPort[3];

    if (!helperMeshes.fullscreenRectMesh || helperMeshes.FSWIDTH != w || helperMeshes.FSHEIGHT != h)
    {
        const fsGeom = new Geometry("fullscreen rectangle");

        helperMeshes.FSWIDTH = w;
        helperMeshes.FSHEIGHT = h;

        // prettier-ignore
        fsGeom.vertices = new Float32Array([
            w, h, 0,
            0, h, 0,
            w, 0, 0,
            0, 0, 0
        ]);

        fsGeom.texCoords = new Float32Array([
            1.0, 1.0,
            0.0, 1.0,
            1.0, 0.0,
            0.0, 0.0
        ]);

        fsGeom.vertexNormals = new Float32Array([
            0, 0, 1,
            0, 0, 1,
            0, 0, 1,
            0, 0, 1
        ]);

        fsGeom.verticesIndices = new Uint16Array([
            0, 1, 2,
            3, 1, 2
        ]);

        // helperMeshes.fsGeom=fsGeom;
        if (!helperMeshes.fullscreenRectMesh) helperMeshes.fullscreenRectMesh = new Mesh(cgl, fsGeom);
        else helperMeshes.fullscreenRectMesh.setGeom(fsGeom);

        // ------------

        if (!helperMeshes.fullscreenRectShader)
        {
            const shader = new Shader(cgl, "marker overlay");

            const shader_frag = "" + nl
                + "UNI sampler2D tex;" + nl
                + "IN vec2 texCoord;" + nl
                + "void main()" + nl
                + "{"

            /*
                 * +nl+'   vec3 gray = vec3(dot( vec3(0.2126,0.7152,0.0722),  texture2D(tex,vec2(texCoord.x,(1.0-texCoord.y))).rgb ));'
                 * +nl+'   gl_FragColor = vec4(gray,1.0);'
                 */

                    + nl
                + "   gl_FragColor = texture2D(tex,texCoord);"
                // +nl+'   if(gl_FragColor.a<0.5)gl_FragColor.a=0.7;'

                    + nl
                + "}";

            const shader_vert = "" + nl
                + "IN vec3 vPosition;" + nl
                + "UNI mat4 projMatrix;" + nl
                + "UNI mat4 mvMatrix;" + nl
                + "OUT vec2 texCoord;" + nl
                + "IN vec2 attrTexCoord;" + nl
                + "void main()" + nl
                + "{" + nl
                + "   vec4 pos=vec4(vPosition, 1.0);" + nl
                + "   texCoord=vec2(attrTexCoord.x,1.0-attrTexCoord.y);" + nl
                + "   gl_Position = projMatrix * mvMatrix * pos;" + nl
                + "}";

            shader.setSource(shader_vert, shader_frag);
            shader.texUniform = new Uniform(shader, "t", "tex", 0);

            helperMeshes.fullscreenRectShader = shader;

            /*
             * shader.bindTextures = function ()
             * {
             *     cgl.gl.activeTexture(cgl.gl.TEXTURE0);
             *     cgl.gl.bindTexture(cgl.gl.TEXTURE_2D, helperMeshes.FB.fb.getTextureColor().tex);
             * };
             */
        }
    }

    cgl.gl.clear(cgl.gl.DEPTH_BUFFER_BIT);
    cgl.pushPMatrix();
    mat4.identity(cgl.pMatrix);
    mat4.ortho(cgl.pMatrix, 0, w, h, 0, -10.0, 1000);

    cgl.pushModelMatrix();
    mat4.identity(cgl.mvMatrix);

    cgl.pushViewMatrix();
    mat4.identity(cgl.vMatrix);

    helperMeshes.fullscreenRectShader.popTextures();
    helperMeshes.fullscreenRectShader.pushTexture(helperMeshes.fullscreenRectShader.texUniform, helperMeshes.FB.fb.getTextureColor().tex);

    cgl.pushShader(helperMeshes.fullscreenRectShader);

    /*
     * helperMeshes.fullscreenRectShader.bind();
     * cgl.getShader().bind
     */

    /*
     * for (var i =0;i< cgl.gl.getProgramParameter(cgl.getShader().getProgram(), cgl.gl.ACTIVE_ATTRIBUTES) ; i++)
     * {
     *     console.log(i, cgl.gl.getActiveAttrib(cgl.getShader().getProgram(), i) );
     * }
     */

    cgl.pushBlend(true);

    cgl.gl.blendEquation(cgl.gl.FUNC_ADD);
    cgl.gl.blendFunc(cgl.gl.ONE, cgl.gl.ONE_MINUS_SRC_ALPHA);

    helperMeshes.fullscreenRectMesh.render(cgl.getShader());
    cgl.gl.blendFunc(cgl.gl.SRC_ALPHA, cgl.gl.ONE_MINUS_SRC_ALPHA);

    cgl.gl.clear(cgl.gl.DEPTH_BUFFER_BIT);
    cgl.popBlend();

    cgl.popShader();

    cgl.popPMatrix();
    cgl.popModelMatrix();
    cgl.popViewMatrix();

    cgl.frameCycler = !cgl.frameCycler;
};
