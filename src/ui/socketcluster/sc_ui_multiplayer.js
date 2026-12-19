import { ele, Events } from "cables-shared-client";
import { notify } from "../elements/notification.js";
import { getHandleBarHtml } from "../utils/handlebars.js";
import Gui, { gui } from "../gui.js";
import { platform } from "../platform.js";
import { contextMenu } from "../elements/contextmenu.js";
import { CmdUi } from "../commands/cmd_ui.js";

/** @typedef {import("./sc_connection.js").default} ScConnection */

export default class ScUiMultiplayer extends Events
{

    /**
     * @param {ScConnection} connection
     */
    constructor(connection)
    {
        super();

        this._connection = connection;
        this._lastMouseX = this._lastMouseY = 0;
        this._mouseTimeout = null;

        if (this._connection.client.isRemoteClient)
        {
            gui.setRestriction(Gui.RESTRICT_MODE_REMOTEVIEW);
        }

        this._registerEventListeners();
    }

    updateMultiplayerBar()
    {
        if (gui.unload) return;
        if (!this._connection.isConnected())
        {
            ele.byId("multiplayerbar").style.display = "none";
            return;
        }

        if (this._connection.multiplayerCapable)
        {
            const el = document.querySelector(".nav_remote_viewer");
            if (el)el.classList.remove("hidden");
        }

        let shownClients = Object.values(this._connection.clients).filter((c) => { return c.multiplayerCapable; });
        if (this._connection.showGuestUsers) shownClients = Object.values(this._connection.clients);
        const clientList = shownClients.sort((a, b) =>
        {
            if (!a.username) a.username = "";
            if (!b.username) b.username = "";
            return a.username.localeCompare(b.username);
        });

        const data = {
            "clients": clientList,
            "multiplayerCapable": this._connection.multiplayerCapable,
            "showMoreOptions": true,
            "cablesurl": platform.getCablesUrl()
        };

        const html = getHandleBarHtml("sc_userlist", data);
        const userList = ele.byId("nav-clientlist");
        userList.innerHTML = html;

        const userListItems = userList.querySelectorAll(".item");
        userListItems.forEach((elem) =>
        {
            const itemId = elem.dataset.clientId;
            let client = this._connection.clients[itemId];
            if (client)
            {
                if (client.isMe)
                {
                    elem.classList.add("me");
                }
                else
                {
                    elem.classList.remove("me");
                }
            }
            elem.addEventListener("pointerdown", (event) =>
            {
                contextMenu.show({ "items": this._getContextMenuItems(event.currentTarget.dataset.clientId) }, event.currentTarget);
            });
        });

        gui.restriction.setMessage(null);
        gui.setRestriction(Gui.RESTRICT_MODE_FULL);

        const moreOptions = userList.querySelector(".more-options");
        if (moreOptions)
        {
            moreOptions.addEventListener("pointerdown", (event) =>
            {
                const items = [];

                items.push({
                    "title": "open chat",
                    "iconClass": "icon icon-message",
                    "func": () => { CABLES.CMD.UI.showChat(); }
                });

                if (items.length > 0)
                {
                    contextMenu.show({ "items": items }, event.currentTarget);
                }
            });
        }
        const mpBar = ele.byId("multiplayerbar");
        if (mpBar)
        {
            if (clientList.length < 2)
            {
                mpBar.style.display = "none";
                gui.setRestriction(Gui.RESTRICT_MODE_FULL);
            }
            else
            {
                mpBar.style.display = "block";
            }
        }
    }

    /**
     * @param {String} clientId id of the client to build the context menu for
     * @returns {Array} context menu items
     */
    _getContextMenuItems(clientId)
    {
        if (!this._connection.multiplayerCapable) return;

        const client = this._connection.clients[clientId];
        const items = [];
        if (client)
        {
            let displayName = client.username;
            items.push({ "title": displayName, "func": () => {} });

            if (this._connection.inMultiplayerSession)
            {
                if (client.isRemoteClient)
                {
                    let title = "remoteviewer";
                    const platformInfo = client.platform || {};
                    if (platformInfo)
                    {
                        title = "";
                        if (platformInfo.name)
                        {
                            title += " " + platformInfo.name;
                        }
                        if (platformInfo.os && platformInfo.os.family)
                        {
                            title += " on " + platformInfo.os.family;
                        }
                    }
                    const icon = platformInfo.isMobile ? "icon-smartphone" : "icon-remoteviewer";
                    items.push({
                        "title": title,
                        "iconClass": "icon " + icon,
                        "func": () => {}
                    });
                    const projectId = gui.project().shortId;
                    if (projectId && client.userid)
                    {
                        items.push({
                            "title": "Open in new window",
                            "func": () =>
                            {
                                window.open(platform.getCablesUrl() + "/remote_client/" + projectId + "?u=" + client.userid);
                            }
                        });
                    }
                }
            }
        }
        return items;
    }

    _registerEventListeners()
    {
        if (this._connection.client.isRemoteClient) return;

        this._connection.state.on("enableMultiplayer", (msg) =>
        {
            if (!msg.started)
            {
                const multiplayerBar = ele.byId("multiplayerbar");
                if (multiplayerBar) multiplayerBar.classList.add("syncing");
            }
        });
        this._connection.state.on("startPatchSync", () =>
        {
            const multiplayerBar = ele.byId("multiplayerbar");
            if (multiplayerBar) multiplayerBar.classList.add("syncing");
        });
        this._connection.state.on("patchSynchronized", () =>
        {
            const multiplayerBar = ele.byId("multiplayerbar");
            if (multiplayerBar) multiplayerBar.classList.remove("syncing");
        });
        this._connection.on("netLeaveSession", this.updateMultiplayerBar.bind(this));
        this._connection.on("connectionError", this.updateMultiplayerBar.bind(this));
        this._connection.state.on("enableMultiplayer", this.updateMultiplayerBar.bind(this));
        this._connection.state.on("userListChanged", this.updateMultiplayerBar.bind(this));
        this._connection.on("connectionChanged", this.updateMultiplayerBar.bind(this));

        this._connection.on("reloadOp", (msg) =>
        {
            if (!this._connection.inMultiplayerSession) return;
            if (msg.opName)
            {
                const opName = msg.opName;
                notify("reloaded code for op", opName);
            }
        });

        this._connection.on("onChatMessage", (payload) =>
        {
            if (payload.clientId === this._connection.clientId) return;
            if (this._connection.chat && this._connection.chat.isOpen()) return;

            // remove html, cut length
            let text = payload.text;
            const el = document.createElement("div");
            el.innerHTML = text;
            text = el.textContent || el.innerText || "";
            const maxLength = 32;
            if (text.length > maxLength)
            {
                text = text.substring(0, maxLength) + "...";
            }

            notify(payload.username + " says:", text, {
                "closeable": true,
                "buttons": [
                    ["<button>Open Chat</button>", function ()
                    {
                        CmdUi.showChat();
                    }]
                ]
            });
        });
    }
}
