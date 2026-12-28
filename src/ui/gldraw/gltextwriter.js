import { CglContext, Texture } from "cables-corelibs";
import GlRectInstancer from "./glrectinstancer.js";
import iconAtlas from "./msdf_icons.json";

/**
 * @typedef {Object} GlTextWriterOptions
 * @property {String} [name]
 * @property {Number} [initNum]
 */

/**
 * one font texture per gl context, shared by all text writers on it
 * @type {WeakMap<CglContext, Texture>}
 */
const fontTextures = new WeakMap();

/** @type {WeakMap<CglContext, Texture[]>} */
const iconTextures = new WeakMap();

/** Writes text with an msdf font texture, using {@link GlRectInstancer}. */
export default class GlTextWriter
{

    #fontTex = null;
    #cgl = null;
    #rectDrawer = null;
    #iconBatches = [];
    #name = "unknown";

    /**
     * @param {CglContext} cgl
     * @param {GlTextWriterOptions} options
     */
    constructor(cgl, options)
    {
        this.#cgl = cgl;
        options = options || {};
        if (options.name) this.#name = options.name;
        if (!cgl) throw new Error("[gltextwriter] no cgl");

        this.#rectDrawer = new GlRectInstancer(cgl, { "initNum": options.initNum, "name": "textrects_" + this.#name });
    }

    get rectDrawer() { return this.#rectDrawer; }

    #getIconBatch(page)
    {
        if (!this.#iconBatches[page])
        {
            this.#iconBatches[page] = new GlRectInstancer(this.#cgl, {
                "initNum": 100,
                "name": "icons" + page + "_" + this.#name
            });
        }
        return this.#iconBatches[page];
    }

    #getIconTextures()
    {
        if (!iconTextures.has(this.#cgl))
        {
            const textures = iconAtlas.pages.map((page) =>
            {
                return Texture.load(this.#cgl, "img/msdf-" + page.file, null, {
                    "flip": false,
                    "filter": Texture.FILTER_LINEAR,
                    "imgBitmap": true
                });
            });
            iconTextures.set(this.#cgl, textures);
        }
        return iconTextures.get(this.#cgl);
    }

    /**
     * @param {String} name
     * @param {Object} [options]
     * @returns {import("./glrect.js").default}
     */
    createIconRect(name, options)
    {
        const icon = iconAtlas.icons[name];
        if (!icon) throw new Error("[gltextwriter] unknown icon: " + name);
        const page = iconAtlas.pages[icon.page];
        if (!page) throw new Error("[gltextwriter] invalid atlas page for icon: " + name);

        const rect = this.#getIconBatch(icon.page).createRect(options || { "name": "icon_" + name, "interactive": false });
        rect.setTexRect(icon.x / page.width, icon.y / page.height, icon.width / page.width, icon.height / page.height);
        rect.setTexture(0);
        return rect;
    }

    /**
     * @param {Number} resX
     * @param {Number} resY
     * @param {Number} scrollX
     * @param {Number} scrollY
     * @param {Number} zoom
     */
    render(resX, resY, scrollX, scrollY, zoom)
    {
        if (!this.#fontTex)
        {
            if (!fontTextures.has(this.#cgl)) fontTextures.set(this.#cgl, Texture.load(this.#cgl, "img/worksans-regular.webp", null, { "flip": false, "filter": Texture.FILTER_LINEAR, "imgBitmap": true }));
            this.#fontTex = fontTextures.get(this.#cgl);
        }
        this.#rectDrawer.setTexture(0, this.#fontTex, true);

        this.#rectDrawer.render(resX, resY, scrollX, scrollY, zoom);

        if (this.#iconBatches.length > 0)
        {
            const textures = this.#getIconTextures();
            for (let i = 0; i < this.#iconBatches.length; i++)
            {
                const batch = this.#iconBatches[i];
                if (!batch) continue;
                batch.setTexture(0, textures[i], true);
                batch.render(resX, resY, scrollX, scrollY, zoom);
            }
        }
    }

    getFontTexture()
    {
        return this.#fontTex;
    }

    setDebugRenderer(i)
    {
        this.#rectDrawer.setDebugRenderer(i);
        for (const batch of this.#iconBatches) if (batch) batch.setDebugRenderer(i);
    }
}
