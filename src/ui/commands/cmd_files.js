import { gui } from "../gui.js";
import ModalDialog from "../dialogs/modaldialog.js";

/** @typedef {import("./commands.js").CommandObject} CommandObject */

export { CmdFiles };

class CmdFiles
{

    /** @type {CommandObject[]} */
    static get commands()
    {
        return [
            {
                "cmd": "Replace file path",
                "category": "patch",
                "func": CmdFiles.replaceFilePath
            }];
    }

    static replaceFilePath(from = null, to = null)
    {
        new ModalDialog({
            "prompt": true,
            "title": "Replace String Values",
            "text": "Search for...",
            "promptValue": from || "/assets/",
            "promptOk": (search) =>
            {
                new ModalDialog({
                    "prompt": true,
                    "title": "Replace String Values",
                    "text": "...replace with",
                    "promptValue": to || "/assets/" + gui.project()._id,
                    "promptOk": (replace) =>
                    {
                        gui.fileManager.replaceAssetPorts(search, replace);
                    }
                });
            }
        });
    }
}
