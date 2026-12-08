import { gzipSync, strFromU8, strToU8 } from "fflate";
import { isArray } from "@posthog/core";
import { EventType, IncrementalSource } from "./rrweb-types.mjs";
import { circularReferenceReplacer, estimateCompressedEventSize, estimateSize } from "./sessionrecording-utils.mjs";
import { createLogger } from "../utils/logger.mjs";
const logger = createLogger('[SessionRecording]');
function gzipText(text) {
    return gzipSync(strToU8(text), {
        mtime: 0
    });
}
function gzipStringToString(serializedData) {
    return strFromU8(gzipSync(strToU8(serializedData)), true);
}
function serializeForCompression(data) {
    try {
        return JSON.stringify(data);
    } catch (e) {
        if (e instanceof RangeError) throw e;
        return JSON.stringify(data, circularReferenceReplacer());
    }
}
function gzipToString(data) {
    return gzipStringToString(serializeForCompression(data));
}
let _gzippedEmptyArray;
function gzipField(data) {
    if (isArray(data) && 0 === data.length) {
        _gzippedEmptyArray = _gzippedEmptyArray ?? gzipToString([]);
        return _gzippedEmptyArray;
    }
    return gzipToString(data);
}
function shouldCompressEvent(event) {
    return event.type === EventType.FullSnapshot || event.type === EventType.IncrementalSnapshot && (event.data.source === IncrementalSource.Mutation || event.data.source === IncrementalSource.StyleSheetRule);
}
const UNCOMPRESSED_MAX_DEPTH = 50;
const COMPRESSED_MAX_DEPTH = 100;
function mapKeepingIdentity(items, fn) {
    let out;
    items.forEach((item, i)=>{
        const mapped = fn(item);
        if (mapped !== item && !out) out = items.slice(0, i);
        out?.push(mapped);
    });
    return out ?? items;
}
function capNodeDepth(node, levelsLeft) {
    if (!node || !('childNodes' in node) || !isArray(node.childNodes) || 0 === node.childNodes.length) return node;
    if (levelsLeft <= 1) return {
        ...node,
        childNodes: []
    };
    const childNodes = mapKeepingIdentity(node.childNodes, (child)=>capNodeDepth(child, levelsLeft - 1));
    return childNodes === node.childNodes ? node : {
        ...node,
        childNodes
    };
}
function capUncompressedEventDepth(event) {
    if (event.type === EventType.FullSnapshot && event.data) {
        const node = capNodeDepth(event.data.node, UNCOMPRESSED_MAX_DEPTH);
        return node === event.data.node ? event : {
            ...event,
            data: {
                ...event.data,
                node
            }
        };
    }
    if (event.type === EventType.IncrementalSnapshot && event.data.source === IncrementalSource.Mutation && isArray(event.data.adds)) {
        const adds = mapKeepingIdentity(event.data.adds, (add)=>{
            const node = capNodeDepth(add.node, UNCOMPRESSED_MAX_DEPTH);
            return node === add.node ? add : {
                ...add,
                node
            };
        });
        return adds === event.data.adds ? event : {
            ...event,
            data: {
                ...event.data,
                adds
            }
        };
    }
    return event;
}
function compressedResult(event) {
    return {
        event,
        size: estimateCompressedEventSize(event)
    };
}
function buildCompressedFullSnapshotEvent(event, data) {
    return {
        ...event,
        data,
        cv: '2024-10'
    };
}
function buildCompressedIncrementalEvent(event, fields) {
    return {
        ...event,
        cv: '2024-10',
        data: {
            ...event.data,
            ...fields
        }
    };
}
function compressEventSync(event) {
    try {
        if (event.type === EventType.FullSnapshot) return compressedResult(buildCompressedFullSnapshotEvent(event, gzipToString(event.data)));
        if (event.type === EventType.IncrementalSnapshot && event.data.source === IncrementalSource.Mutation) return compressedResult(buildCompressedIncrementalEvent(event, {
            texts: gzipField(event.data.texts),
            attributes: gzipField(event.data.attributes),
            removes: gzipField(event.data.removes),
            adds: gzipField(event.data.adds)
        }));
        if (event.type === EventType.IncrementalSnapshot && event.data.source === IncrementalSource.StyleSheetRule) return compressedResult(buildCompressedIncrementalEvent(event, {
            adds: event.data.adds ? gzipToString(event.data.adds) : void 0,
            removes: event.data.removes ? gzipToString(event.data.removes) : void 0
        }));
    } catch (e) {
        logger.warn('could not compress event - will use uncompressed event', e);
    }
    return {
        event,
        size: estimateSize(event)
    };
}
export { COMPRESSED_MAX_DEPTH, UNCOMPRESSED_MAX_DEPTH, buildCompressedFullSnapshotEvent, buildCompressedIncrementalEvent, capUncompressedEventDepth, compressEventSync, compressedResult, gzipField, gzipStringToString, gzipText, gzipToString, serializeForCompression, shouldCompressEvent };
