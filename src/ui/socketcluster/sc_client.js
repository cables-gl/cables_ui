/**
 * @typedef {Object} ScClientPlatform
 * @property {String} [ua]
 * @property {String} [name]
 * @property {Object} [os]
 * @property {String} [os.family]
 * @property {Boolean} [isMobile]
 */

/**
 * @typedef {Object} ScClientPayload
 * @property {String} username
 * @property {String|Number} userid
 * @property {String} [clientId]
 * @property {Boolean} [isMe]
 * @property {Boolean} isRemoteClient
 * @property {Boolean} multiplayerCapable
 * @property {Number} [lastSeen]
 * @property {ScClientPlatform} [platform]
 * @property {Number} [x]
 * @property {Number} [y]
 * @property {String|Number} [subpatch]
 * @property {Number} [scrollX]
 * @property {Number} [scrollY]
 * @property {Boolean} [inMultiplayerSession]
 * @property {Boolean} [isDisconnected]
 * @property {Boolean} [startedSession]
 * @property {Object} [center]
 */

/**
 * @typedef {Object} ScClientOwnClient
 * @property {String} clientId
 */

export default class ScClient
{

    /** @type {String} */
    username = "";

    /** @type {String|Number} */
    userid = "";

    /** @type {String} */
    clientId = "";

    /** @type {Number} */
    lastSeen = 0;

    /** @type {Boolean} */
    isMe = false;

    /** @type {Boolean} */
    isRemoteClient = false;

    /** @type {ScClientPlatform} */
    platform = null;

    /** @type {Number} */
    x = 0;

    /** @type {Number} */
    y = 0;

    /** @type {String|Number} */
    subpatch = 0;

    /** @type {Number} */
    scrollX = 0;

    /** @type {Number} */
    scrollY = 0;

    /** @type {Boolean} */
    inMultiplayerSession = false;

    /** @type {Boolean} */
    multiplayerCapable = false;

    /** @type {Boolean} */
    isDisconnected = false;

    /**
     * @param {ScClientPayload} payload
     * @param {ScClientOwnClient} [ownClient]
     */
    constructor(payload, ownClient)
    {
        let isOwnAnswer = false;
        if (ownClient && ownClient.clientId)
        {
            isOwnAnswer = payload.clientId === ownClient.clientId;
        }

        this.username = payload.username;
        this.userid = payload.userid;
        this.clientId = payload.clientId;
        this.lastSeen = payload.lastSeen;
        this.isMe = isOwnAnswer;
        this.isRemoteClient = payload.isRemoteClient;
        this.platform = payload.platform;
        if (this.platform)
        {
            this.platform.isMobile = (/Android/i.test(this.platform.ua) || /iPhone|iPad|iPod/i.test(this.platform.ua));
        }
        this.x = payload.x;
        this.y = payload.y;
        this.subpatch = payload.subpatch;
        this.scrollX = payload.scrollX;
        this.scrollY = payload.scrollY;
        this.inMultiplayerSession = payload.inMultiplayerSession;
        this.multiplayerCapable = payload.multiplayerCapable;
    }
}
