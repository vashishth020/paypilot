import { isArray, isNull, isObject, isUndefined } from "@posthog/core";
function circularReferenceReplacer() {
    const ancestors = [];
    return function(_key, value) {
        if (!(isObject(value) || isArray(value))) return value;
        while(ancestors.length > 0 && ancestors[ancestors.length - 1] !== this)ancestors.pop();
        if (ancestors.includes(value)) return '[Circular]';
        ancestors.push(value);
        return value;
    };
}
function estimateStringBytes(data) {
    return new Blob([
        data
    ]).size;
}
const UNSTRINGIFIABLE_EVENT_SIZE = -1;
function estimateSize(sizeable) {
    try {
        const stringifiedData = JSON.stringify(sizeable, circularReferenceReplacer());
        return stringifiedData ? estimateStringBytes(stringifiedData) : 0;
    } catch  {
        return UNSTRINGIFIABLE_EVENT_SIZE;
    }
}
function estimateCompressedEventSize(value) {
    if (isNull(value)) return 4;
    if (isUndefined(value)) return 0;
    switch(typeof value){
        case 'string':
            return value.length + 2;
        case 'number':
            return String(value).length;
        case 'boolean':
            return value ? 4 : 5;
        case 'object':
            {
                if (isArray(value)) {
                    let size = 2;
                    for(let i = 0; i < value.length; i++){
                        if (i > 0) size += 1;
                        const el = value[i];
                        size += isUndefined(el) || isNull(el) ? 4 : estimateCompressedEventSize(el);
                    }
                    return size;
                }
                const obj = value;
                let size = 2;
                let first = true;
                for(const key in obj){
                    if (!Object.prototype.hasOwnProperty.call(obj, key)) continue;
                    const val = obj[key];
                    if (!isUndefined(val)) {
                        if (!first) size += 1;
                        first = false;
                        size += key.length + 3 + estimateCompressedEventSize(val);
                    }
                }
                return size;
            }
        default:
            return 0;
    }
}
const replacementImageURI = 'data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMTYiIGhlaWdodD0iMTYiIHZpZXdCb3g9IjAgMCAxNiAxNiIgZmlsbD0ibm9uZSIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj4KPHJlY3Qgd2lkdGg9IjE2IiBoZWlnaHQ9IjE2IiBmaWxsPSJibGFjayIvPgo8cGF0aCBkPSJNOCAwSDE2TDAgMTZWOEw4IDBaIiBmaWxsPSIjMkQyRDJEIi8+CjxwYXRoIGQ9Ik0xNiA4VjE2SDhMMTYgOFoiIGZpbGw9IiMyRDJEMkQiLz4KPC9zdmc+Cg==';
const FULL_SNAPSHOT_EVENT_TYPE = 2;
const META_EVENT_TYPE = 4;
const INCREMENTAL_SNAPSHOT_EVENT_TYPE = 3;
const PLUGIN_EVENT_TYPE = 6;
const MUTATION_SOURCE_TYPE = 0;
const MAX_MESSAGE_SIZE = 5000000;
function ensureMaxMessageSize(data) {
    let stringifiedData = JSON.stringify(data);
    let size = estimateStringBytes(stringifiedData);
    if (size > MAX_MESSAGE_SIZE) {
        const dataURIRegex = /data:([\w/\-.+]+)(?:;[\w\-.+]+(?:=[\w\-.+%]+)?)*,[^)"'\s\\]*/gim;
        const unfilteredStringifiedData = stringifiedData;
        stringifiedData = stringifiedData.replace(dataURIRegex, (_match, mimeType)=>'image/' === mimeType.toLocaleLowerCase().slice(0, 6) ? replacementImageURI : '');
        if (stringifiedData !== unfilteredStringifiedData) size = estimateStringBytes(stringifiedData);
    }
    return {
        event: JSON.parse(stringifiedData),
        size
    };
}
const CONSOLE_LOG_PLUGIN_NAME = 'rrweb/console@1';
function truncateLargeConsoleLogs(_event) {
    const event = _event;
    const MAX_STRING_SIZE = 2000;
    const MAX_STRINGS_PER_LOG = 10;
    if (event && isObject(event) && event.type === PLUGIN_EVENT_TYPE && isObject(event.data) && event.data.plugin === CONSOLE_LOG_PLUGIN_NAME) {
        if (event.data.payload.payload.length > MAX_STRINGS_PER_LOG) {
            event.data.payload.payload = event.data.payload.payload.slice(0, MAX_STRINGS_PER_LOG);
            event.data.payload.payload.push('...[truncated]');
        }
        const updatedPayload = [];
        for(let i = 0; i < event.data.payload.payload.length; i++)if (event.data.payload.payload[i] && event.data.payload.payload[i].length > MAX_STRING_SIZE) updatedPayload.push(event.data.payload.payload[i].slice(0, MAX_STRING_SIZE) + '...[truncated]');
        else updatedPayload.push(event.data.payload.payload[i]);
        event.data.payload.payload = updatedPayload;
    }
    return _event;
}
const SEVEN_MEGABYTES = 6606028.8;
function splitBuffer(buffer, sizeLimit = SEVEN_MEGABYTES) {
    if (!(buffer.size >= sizeLimit) || !(buffer.data.length > 1)) return [
        buffer
    ];
    {
        const half = Math.floor(buffer.data.length / 2);
        const firstHalfSizes = buffer.sizes.slice(0, half);
        const secondHalfSizes = buffer.sizes.slice(half);
        return [
            splitBuffer({
                size: firstHalfSizes.reduce((a, b)=>a + b, 0),
                data: buffer.data.slice(0, half),
                sizes: firstHalfSizes,
                sessionId: buffer.sessionId,
                windowId: buffer.windowId
            }),
            splitBuffer({
                size: secondHalfSizes.reduce((a, b)=>a + b, 0),
                data: buffer.data.slice(half),
                sizes: secondHalfSizes,
                sessionId: buffer.sessionId,
                windowId: buffer.windowId
            })
        ].flatMap((x)=>x);
    }
}
export { CONSOLE_LOG_PLUGIN_NAME, FULL_SNAPSHOT_EVENT_TYPE, INCREMENTAL_SNAPSHOT_EVENT_TYPE, MAX_MESSAGE_SIZE, META_EVENT_TYPE, MUTATION_SOURCE_TYPE, PLUGIN_EVENT_TYPE, SEVEN_MEGABYTES, UNSTRINGIFIABLE_EVENT_SIZE, circularReferenceReplacer, ensureMaxMessageSize, estimateCompressedEventSize, estimateSize, replacementImageURI, splitBuffer, truncateLargeConsoleLogs };
