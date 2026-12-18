import { Logger, Events } from "cables-shared-client";
import { gui } from "../gui.js";
import ScClient from "./sc_client.js";
import paramsHelper from "../components/opparampanel/params_helper.js";
import PacoConnector from "./sc_paconnector.js";

/** @typedef {import("./sc_client.js").ScClientPayload} ScClientPayload */
/** @typedef {import("./sc_connection.js").default} ScConnection */

CABLES = CABLES || {};

export default class ScState extends Events
{
    _log = new Logger("scstate");

    /** @type {Object.<String, ScClient>} */
    _clients = {};
    _timeoutRefresh = null;

    /**
     * @param {ScConnection} connection
     */
    constructor(connection)
    {
        super();

        this._connection = connection;

        this._clients[connection.clientId] = new ScClient({
            "username": gui.user.username,
            "userid": gui.user.id,
            "clientId": connection.clientId,
            "isMe": true,
            "isRemoteClient": gui.isRemoteClient,
            "multiplayerCapable": this._connection.multiplayerCapable
        });

        this._registerEventListeners();
    }

    /** @returns {Object.<String, ScClient>} */
    get clients() { return this._clients; }

    /**
     * @param {String} clientId
     * @returns {String|undefined}
     */
    getUserId(clientId)
    {
        if (this._clients[clientId])
            return this._clients[clientId].userid;
    }

    /**
     * @param {String} subPatch subpatch id
     * @returns {(String)[]} userids of clients (excluding own) in the given subpatch
     */
    getUserInSubpatch(subPatch)
    {
        const userIds = [];
        for (const i in this._clients)
        {
            if (!this._clients[i].isMe && this._clients[i].subpatch == subPatch)
                userIds.push(this._clients[i].userid);
        }

        return userIds;
    }

    /**
     * @param {ScClientPayload} payload
     */
    _onPingAnswer(payload)
    {
        let userListChanged = false;
        if (payload.isDisconnected)
        {
            if (this._clients[payload.clientId])
            {
                const wasInMultiplayerSession = this._clients[payload.clientId].inMultiplayerSession;
                if (this._connection.clientId !== payload.clientId)
                {
                    delete this._clients[payload.clientId];
                    this.emitEvent("clientDisconnected", payload, wasInMultiplayerSession);
                    userListChanged = true;
                }
            }
        }
        else
        {
            const client = new ScClient(payload, this._connection.client);
            if (this._clients[payload.clientId])
            {
                if (!payload.inMultiplayerSession && this._clients[payload.clientId].inMultiplayerSession)
                {
                    this.emitEvent("clientLeft", payload);
                    userListChanged = true;
                }
                if (payload.inMultiplayerSession && !this._clients[payload.clientId].inMultiplayerSession)
                {
                    this.emitEvent("clientJoined", payload);
                    userListChanged = true;
                }
            }
            else
            {
                userListChanged = true;
            }
            this._clients[payload.clientId] = client;
        }

        if (payload.startedSession)
        {
            userListChanged = true;
        }

        const cleanupChange = this._cleanUpUserList();
        if (userListChanged || cleanupChange)
        {
            this.emitEvent("userListChanged");
        }
    }

    /** @returns {Number} */
    getNumClients()
    {
        return Object.keys(this._clients).length;
    }

    _cleanUpUserList()
    {
        if (!this._connection.synced) return false;

        const timeOutSeconds = this._connection.PING_INTERVAL * this._connection.PINGS_TO_TIMEOUT;

        let cleanupChange = false;

        Object.keys(this._clients).forEach((clientId) =>
        {
            const client = this._clients[clientId];

            if (client.lastSeen && (this._connection.getTimestamp() - client.lastSeen) > timeOutSeconds)
            {
                if (this._connection.clientId !== clientId)
                {
                    this.emitEvent("clientRemoved", this._clients[client.clientId]);
                    delete this._clients[client.clientId];
                }
                cleanupChange = true;
            }
        });

        return cleanupChange;
    }

    _registerEventListeners()
    {
        this._connection.on("onPingAnswer", this._onPingAnswer.bind(this));
        this._connection.on("netCursorPos", (/** @type {ScClientPayload} */ msg) =>
        {
            if (this._connection.client.isRemoteClient) return;
            if (this._clients[msg.clientId])
            {
                if (this._clients[msg.clientId].subpatch != msg.subpatch)
                {
                    this._clients[msg.clientId].subpatch = msg.subpatch;
                    gui.emitEvent("multiUserSubpatchChanged", msg.clientId, msg.subpatch);
                }

                this._clients[msg.clientId].x = msg.x;
                this._clients[msg.clientId].y = msg.y;
                this._clients[msg.clientId].subpatch = msg.subpatch;
                this._clients[msg.clientId].scrollX = msg.scrollX;
                this._clients[msg.clientId].scrollY = msg.scrollY;
            }
        });

        this.on("clientDisconnected", (/** @type {ScClientPayload} */ client, /** @type {Boolean} */ wasInMultiplayerSession = false) =>
        {
            gui.emitEvent("netClientRemoved", { "clientId": client.clientId });
        });

        this.on("clientLeft", (/** @type {ScClientPayload} */ client) =>
        {
            gui.emitEvent("netClientRemoved", { "clientId": client.clientId });
        });

        this.on("patchSynchronized", () =>
        {
            if (this._connection.client.isRemoteClient)
            {
                const menubar = document.getElementById("menubar");
                if (menubar) menubar.classList.add("hidden");
            }
        });

        this._connection.on("clientRemoved", (msg) =>
        {
            this._connection.sendUi("netClientRemoved", msg, true);
            gui.emitEvent("netClientRemoved", msg);
        });

        gui.patchView.on("mouseMove", (x, y) =>
        {
            this._sendCursorPos(x, y);
        });

        gui.on("portValueEdited", (op, port, value) =>
        {
            if (!this._connection.inMultiplayerSession) return;
            if (this._connection.client)
            {
                if (op && port)
                {
                    const payload = {};
                    payload.data = {
                        "event": PacoConnector.PACO_VALUECHANGE,
                        "vars": {
                            "op": op.id,
                            "port": port.name,
                            "v": value
                        }
                    };
                    this._connection.sendPaco(payload);
                }
            }
        });

        gui.corePatch().on("pacoPortValueSetAnimated", (op, index, targetState, defaultValue) =>
        {
            if (!this._connection.inMultiplayerSession) return;
            paramsHelper.setPortAnimated(op, index, targetState, defaultValue);
        });

        gui.corePatch().on("opReloaded", (opName) =>
        {
            if (!this._connection.inMultiplayerSession) return;
            if (this._connection.client)
            {
                this._connection.sendControl("reloadOp", { "opName": opName });
            }
        });

        this._connection.on("netCursorPos", (msg) =>
        {
            if (!this._connection.multiplayerCapable) return false;
            gui.emitEvent("netCursorPos", msg);
        });

        this._connection.on("onPortValueChanged", (vars) =>
        {
            if (!this._connection.inMultiplayerSession) return;
            if (this._connection.client.isRemoteClient) return;

            const selectedOp = gui.patchView.getSelectedOps().find((op) => { return op.id === vars.op; });
            if (selectedOp)
            {
                const portIndex = selectedOp.portsIn.findIndex((port) => { return port.name === vars.port; });
                if (portIndex)
                {
                    clearTimeout(this._timeoutRefresh);
                    this._timeoutRefresh = setTimeout(() =>
                    {
                        selectedOp.refreshParams();
                    }, 50);
                }
            }
        });
    }

    /**
     * @param {Number} x cursor x position in patch coordinates
     * @param {Number} y cursor y position in patch coordinates
     */
    _sendCursorPos(x, y)
    {
        if (!this._connection.isConnected()) return;
        if (this._lastMouseX === x || this._lastMouseY === y) return;

        this._lastMouseX = x;
        this._lastMouseY = y;

        if (this._mouseTimeout) return;

        const subPatch = gui.patchView.getCurrentSubPatch();
        const scrollX = gui.patchView.patchRenderer.viewBox ? gui.patchView.patchRenderer.viewBox.scrollX : null;
        const scrollY = gui.patchView.patchRenderer.viewBox ? gui.patchView.patchRenderer.viewBox.scrollY : null;

        this._mouseTimeout = setTimeout(() =>
        {
            const payload = { "x": this._lastMouseX, "y": this._lastMouseY, "subpatch": subPatch, "scrollX": scrollX, "scrollY": scrollY };
            this._connection.sendUi("netCursorPos", payload);
            this._mouseTimeout = null;
        }, this._connection.netMouseCursorDelay);
    }
}
