/* eslint-disable import/no-extraneous-dependencies, import/no-unresolved, no-await-in-loop, no-console */

import fs, { createReadStream, createWriteStream } from "node:fs";
import { once } from "node:events";
import os from "node:os";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { generateFont } from "@playcanvas/font-tools";
import { createMsdfgenGlyphSource } from "@playcanvas/font-tools/glyph-source-msdfgen";
import { createNodeImageBackend } from "@playcanvas/font-tools/image-backend-node";
import paper from "paper";
import potrace from "potrace";
import sharp from "sharp";
import svg2ttf from "svg2ttf";
import { SVGIcons2SVGFontStream } from "svgicons2svgfont";

// Run with: npm run build
// Input: icons/*.svg (monochrome artwork, strokes allowed)
// Output: dist/icons.json and dist/icons-N.png

const TRACE_SIZE = 2048;
const GLYPH_SIZE = 128;
const PX_RANGE = 12;
const FIRST_CODEPOINT = 0xE000;
const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const INPUT_DIR = path.join(SCRIPT_DIR, "icons");
const OUTPUT_DIR = path.join(SCRIPT_DIR, "dist");
const fsp = fs.promises;
const trace = promisify(potrace.trace);

function setSvgSize(svg, size, iconName)
{
    const root = svg.match(/<svg\b[^>]*>/i)?.[0];
    if (!root) throw new Error(iconName + ": missing <svg> root element");
    if (!/\bviewBox\s*=/i.test(root)) throw new Error(iconName + ": a viewBox is required");

    const sizedRoot = root
        .replace(/\s(?:width|height)\s*=\s*(["']).*?\1/gi, "")
        .replace(/<svg\b/i, "<svg width=\"" + size + "\" height=\"" + size + "\"");
    return svg.replace(root, sizedRoot);
}

async function outlineIcon(svg, iconName)
{
    const sizedSvg = setSvgSize(svg.replaceAll("currentColor", "#000000"), TRACE_SIZE, iconName);
    const png = await sharp(Buffer.from(sizedSvg))
        .flatten({ "background": "#FFFFFF" })
        .png()
        .toBuffer();
    const traced = await trace(png, {
        "threshold": 128,
        "turdSize": 100,
        "optTolerance": 0.05,
        "alphaMax": 1
    });
    const paths = [...traced.matchAll(/<path\b[^>]*\bd="([^"]+)"[^>]*>/gi)];
    if (paths.length === 0) throw new Error(iconName + ": tracing produced no paths");

    const compound = new paper.CompoundPath(paths.map((match) =>
    {
        return match[1];
    }).join(" "));
    // Potrace uses even-odd filling; TTF needs alternating nonzero contours.
    compound.reorient(false, true);
    const pathData = compound.pathData;
    compound.remove();
    if (!pathData) throw new Error(iconName + ": outlining produced an empty path");

    return "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"" + TRACE_SIZE +
        "\" height=\"" + TRACE_SIZE + "\" viewBox=\"0 0 " + TRACE_SIZE + " " + TRACE_SIZE +
        "\"><path d=\"" + pathData + "\" fill=\"#000000\" fill-rule=\"nonzero\"/></svg>";
}

async function buildIconFont(icons, tempDir)
{
    const svgFontPath = path.join(tempDir, "icons.svg");
    const fontStream = new SVGIcons2SVGFontStream({
        "fontName": "cables-icons",
        "fontHeight": 1000,
        "normalize": true,
        "preserveAspectRatio": true,
        "fixedWidth": true,
        "centerHorizontally": true,
        "centerVertically": true,
        "log": () => {}
    });
    const completed = pipeline(fontStream, createWriteStream(svgFontPath));

    for (let i = 0; i < icons.length; i++)
    {
        const glyph = createReadStream(icons[i].path);
        glyph.metadata = {
            "unicode": [String.fromCodePoint(FIRST_CODEPOINT + i)],
            "name": icons[i].name
        };
        if (!fontStream.write(glyph)) await once(fontStream, "drain");
    }
    fontStream.end();
    await completed;

    const svgFont = await fsp.readFile(svgFontPath, "utf8");
    const ttf = svg2ttf(svgFont, { "ts": 0 });
    return new Uint8Array(ttf.buffer);
}

function createMetadata(data, icons)
{
    const result = {
        "type": "msdf",
        "glyphSize": GLYPH_SIZE,
        "pxrange": PX_RANGE,
        "pages": data.info.maps.map((page, index) =>
        {
            return {
                "file": "icons-" + index + ".png",
                "width": page.width,
                "height": page.height
            };
        }),
        "icons": {}
    };

    for (let i = 0; i < icons.length; i++)
    {
        const char = data.chars[String.fromCodePoint(FIRST_CODEPOINT + i)];
        if (!char) throw new Error(icons[i].name + ": no MSDF glyph was generated");
        result.icons[icons[i].name] = {
            "page": char.map,
            "x": char.x,
            "y": char.y,
            "width": char.width,
            "height": char.height,
            "xadvance": char.xadvance,
            "xoffset": char.xoffset,
            "yoffset": char.yoffset,
            "scale": char.scale,
            "range": char.range,
            "bounds": char.bounds
        };
    }
    return result;
}

async function main()
{
    const files = (await fsp.readdir(INPUT_DIR, { "withFileTypes": true }))
        .filter((entry) =>
        {
            return entry.isFile() && entry.name.endsWith(".svg");
        })
        .map((entry) =>
        {
            return entry.name;
        })
        .sort();
    if (files.length === 0) throw new Error("No SVG files found in " + INPUT_DIR);

    const tempDir = await fsp.mkdtemp(path.join(os.tmpdir(), "cables-icons-"));
    let glyphSource = null;
    try
    {
        paper.setup(new paper.Size(TRACE_SIZE, TRACE_SIZE));
        const icons = [];
        for (const file of files)
        {
            const name = path.basename(file, ".svg");
            const svg = await fsp.readFile(path.join(INPUT_DIR, file), "utf8");
            const outlinedPath = path.join(tempDir, file);
            await fsp.writeFile(outlinedPath, await outlineIcon(svg, name));
            icons.push({ "name": name, "path": outlinedPath });
            console.log("Outlined " + name);
        }

        const ttf = await buildIconFont(icons, tempDir);
        glyphSource = await createMsdfgenGlyphSource(ttf);
        const { data, textures } = await generateFont({
            "chars": icons.map((_, index) =>
            {
                return FIRST_CODEPOINT + index;
            }),
            "fontName": "cables-icons",
            "glyphSource": glyphSource,
            "imageBackend": createNodeImageBackend(),
            "size": GLYPH_SIZE,
            "pxrange": PX_RANGE
        });
        const metadata = createMetadata(data, icons);

        await fsp.mkdir(OUTPUT_DIR, { "recursive": true });
        const oldFiles = await fsp.readdir(OUTPUT_DIR);
        await Promise.all(oldFiles
            .filter((file) =>
            {
                return file === "icons.json" || /^icons-\d+\.png$/.test(file);
            })
            .map((file) =>
            {
                return fsp.rm(path.join(OUTPUT_DIR, file));
            }));

        await fsp.writeFile(path.join(OUTPUT_DIR, "icons.json"), JSON.stringify(metadata, null, 2) + "\n");
        for (let i = 0; i < textures.length; i++)
            await fsp.writeFile(path.join(OUTPUT_DIR, "icons-" + i + ".png"), textures[i]);

        console.log("Generated " + icons.length + " icons in " + textures.length + " atlas page(s): " + OUTPUT_DIR);
    }
    finally
    {
        glyphSource?.dispose();
        await fsp.rm(tempDir, { "recursive": true, "force": true });
    }
}

main().catch((error) =>
{
    console.error(error);
    process.exitCode = 1;
});
