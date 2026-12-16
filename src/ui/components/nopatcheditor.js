import { gui } from "../gui.js";
import PatchRenderer from "./patchrenderer.js";

export default class NoPatchEditor extends PatchRenderer
{
    constructor()
    {
        super();
        gui.patchView.setPatchRenderer(null, this);
    }

    get name() { return "nopatch"; }
}
