import { isArray, isBoolean, isFormData, isFunction, isNull, isNullish, isObject, isString, isUndefined } from "@posthog/core";
import { isDocument } from "../utils/type-utils.mjs";
import { createLogger } from "../utils/logger.mjs";
import { formDataToQuery } from "../utils/request-utils.mjs";
import { patch } from "../utils/patch.mjs";
import { isHostOnDenyList } from "./denylist.mjs";
import { defaultNetworkOptions, effectivePayloadLimitBytes, isInitialMaskFallback } from "./network-config.mjs";
const logger = createLogger('[Recorder]');
const isNavigationTiming = (entry)=>'navigation' === entry.entryType;
const isResourceTiming = (entry)=>'resource' === entry.entryType;
function findLast(array, predicate) {
    const length = array.length;
    for(let i = length - 1; i >= 0; i -= 1)if (predicate(array[i])) return array[i];
}
const noopHandler = ()=>{};
function isCompletedNavigationTiming(win, entry) {
    return isNavigationTiming(entry) && win.document?.readyState === 'complete' && entry.loadEventEnd > 0;
}
function completedNavigationEntries(win) {
    if (win.document?.readyState !== 'complete') return [];
    return win.performance.getEntriesByType('navigation').filter((entry)=>isCompletedNavigationTiming(win, entry));
}
function initialEntries(win, options) {
    if (options.recordInitialRequests) return win.performance.getEntries().filter((entry)=>isCompletedNavigationTiming(win, entry) || isResourceTiming(entry) && options.initiatorTypes.includes(entry.initiatorType));
    return options.performanceEntryTypeToObserve.includes('navigation') ? completedNavigationEntries(win) : [];
}
function initPerformanceObserver(cb, win, options) {
    try {
        cb({
            requests: initialEntries(win, options).flatMap((entry)=>prepareRequest(win, {
                    entry,
                    method: void 0,
                    status: void 0,
                    networkRequest: {},
                    isInitial: true
                })),
            isInitial: true
        });
    } catch (e) {
        logger.error('Failed to capture initial performance entries for network capture', e);
    }
    const performanceObserverClass = win.PerformanceObserver;
    const supportedEntryTypes = performanceObserverClass?.supportedEntryTypes;
    if (!performanceObserverClass || !isArray(supportedEntryTypes)) return;
    const entryTypes = supportedEntryTypes.filter((x)=>options.performanceEntryTypeToObserve.includes(x));
    if (!entryTypes.length) return;
    const observer = new performanceObserverClass((entries)=>{
        const wrappedInitiatorFilter = (entry)=>options.recordBody || options.recordHeaders ? 'xmlhttprequest' !== entry.initiatorType && 'fetch' !== entry.initiatorType : true;
        const performanceEntries = entries.getEntries().filter((entry)=>isNavigationTiming(entry) || isResourceTiming(entry) && options.initiatorTypes.includes(entry.initiatorType) && wrappedInitiatorFilter(entry));
        cb({
            requests: performanceEntries.flatMap((entry)=>prepareRequest(win, {
                    entry,
                    method: void 0,
                    status: void 0,
                    networkRequest: {}
                }))
        });
    });
    observer.observe({
        entryTypes
    });
    return ()=>{
        observer.disconnect();
    };
}
function shouldRecordHeaders(type, recordHeaders) {
    return !!recordHeaders && (isBoolean(recordHeaders) || recordHeaders[type]);
}
function isRequest(value) {
    if ("u" < typeof Request) return false;
    if (value instanceof Request) return true;
    try {
        return '[object Request]' === Object.prototype.toString.call(value);
    } catch  {
        return false;
    }
}
const NEVER_RECORD_BODY_CONTENT_TYPES = [
    'image/',
    'video/',
    'audio/',
    'font/',
    'application/octet-stream',
    'application/pdf',
    'application/zip',
    'application/wasm'
];
function shouldRecordBody({ type, recordBody, headers, url }) {
    function matchesContentType(contentTypes) {
        const contentTypeHeader = Object.keys(headers).find((key)=>'content-type' === key.toLowerCase());
        const contentType = contentTypeHeader && headers[contentTypeHeader];
        return contentTypes.some((ct)=>contentType?.toLowerCase().includes(ct));
    }
    function isBlobURL(url) {
        try {
            if ('string' == typeof url) return url.startsWith('blob:');
            if (url instanceof URL) return 'blob:' === url.protocol;
            if (isRequest(url)) return isBlobURL(url.url);
            return false;
        } catch  {
            return false;
        }
    }
    if (!recordBody) return false;
    if (isBlobURL(url)) return false;
    if (matchesContentType(NEVER_RECORD_BODY_CONTENT_TYPES)) return false;
    if (isBoolean(recordBody)) return true;
    if (isArray(recordBody)) return matchesContentType(recordBody);
    const recordBodyType = recordBody[type];
    if (isBoolean(recordBodyType)) return recordBodyType;
    return matchesContentType(recordBodyType);
}
async function getRequestPerformanceEntry(win, initiatorType, url, start, end, attempt = 0) {
    if (attempt > 10) {
        logger.warn('Failed to get performance entry for request', {
            url,
            initiatorType
        });
        return null;
    }
    const urlPerformanceEntries = win.performance.getEntriesByName(url);
    const performanceEntry = findLast(urlPerformanceEntries, (entry)=>isResourceTiming(entry) && entry.initiatorType === initiatorType && (isUndefined(start) || entry.startTime >= start) && (isUndefined(end) || entry.startTime <= end));
    if (!performanceEntry) {
        await new Promise((resolve)=>setTimeout(resolve, 50 * attempt));
        return getRequestPerformanceEntry(win, initiatorType, url, start, end, attempt + 1);
    }
    return performanceEntry;
}
function _tryReadXHRBody({ body, options, url }) {
    if (isNullish(body)) return null;
    const { hostname, isHostDenied } = isHostOnDenyList(url, options);
    if (isHostDenied) return hostname + ' is in deny list';
    if (isString(body)) return body;
    if (isDocument(body)) return body.textContent;
    if (isFormData(body)) return formDataToQuery(body);
    if (isObject(body)) try {
        return JSON.stringify(body);
    } catch  {
        return '[SessionReplay] Failed to stringify response object';
    }
    return '[SessionReplay] Cannot read body of type ' + toString.call(body);
}
function initXhrObserver(cb, win, options) {
    if (!options.initiatorTypes.includes('xmlhttprequest')) return ()=>{};
    const recordRequestHeaders = shouldRecordHeaders('request', options.recordHeaders);
    const recordResponseHeaders = shouldRecordHeaders('response', options.recordHeaders);
    const restorePatch = patch(win.XMLHttpRequest.prototype, 'open', (originalOpen)=>function(method, url, async = true, username, password) {
            const xhr = this;
            try {
                const req = new Request(url);
                const networkRequest = {};
                let start;
                let end;
                const requestHeaders = {};
                const originalSetRequestHeader = xhr.setRequestHeader.bind(xhr);
                xhr.setRequestHeader = (header, value)=>{
                    requestHeaders[header] = value;
                    return originalSetRequestHeader(header, value);
                };
                if (recordRequestHeaders) networkRequest.requestHeaders = requestHeaders;
                const originalSend = xhr.send.bind(xhr);
                xhr.send = (body)=>{
                    if (shouldRecordBody({
                        type: 'request',
                        headers: requestHeaders,
                        url,
                        recordBody: options.recordBody
                    })) networkRequest.requestBody = _tryReadXHRBody({
                        body,
                        options,
                        url
                    });
                    start = win.performance.now();
                    return originalSend(body);
                };
                const cleanup = ()=>{
                    xhr.removeEventListener('readystatechange', readyStateListener);
                    xhr.removeEventListener('error', cleanup);
                    xhr.removeEventListener('abort', cleanup);
                    xhr.removeEventListener('timeout', cleanup);
                };
                const readyStateListener = ()=>{
                    if (xhr.readyState !== xhr.DONE) return;
                    cleanup();
                    end = win.performance.now();
                    const responseHeaders = {};
                    const rawHeaders = xhr.getAllResponseHeaders();
                    const headers = rawHeaders.trim().split(/[\r\n]+/);
                    headers.forEach((line)=>{
                        const parts = line.split(': ');
                        const header = parts.shift();
                        const value = parts.join(': ');
                        if (header) responseHeaders[header] = value;
                    });
                    if (recordResponseHeaders) networkRequest.responseHeaders = responseHeaders;
                    if (shouldRecordBody({
                        type: 'response',
                        headers: responseHeaders,
                        url,
                        recordBody: options.recordBody
                    })) networkRequest.responseBody = _tryReadXHRBody({
                        body: xhr.response,
                        options,
                        url
                    });
                    getRequestPerformanceEntry(win, 'xmlhttprequest', req.url, start, end).then((entry)=>{
                        const requests = prepareRequest(win, {
                            entry,
                            method: method,
                            status: xhr?.status,
                            networkRequest,
                            start,
                            end,
                            url: url.toString(),
                            initiatorType: 'xmlhttprequest'
                        });
                        cb({
                            requests
                        });
                    }).catch(()=>{});
                };
                xhr.addEventListener('readystatechange', readyStateListener);
                xhr.addEventListener('error', cleanup);
                xhr.addEventListener('abort', cleanup);
                xhr.addEventListener('timeout', cleanup);
            } catch (e) {
                logger.error('Failed to instrument XHR for network capture', e);
            }
            originalOpen.call(xhr, method, url.toString(), async, username, password);
        });
    return ()=>{
        restorePatch();
    };
}
const exposesServerTiming = (event)=>!isNull(event) && ('navigation' === event.entryType || 'resource' === event.entryType);
function prepareRequest(win, { entry, method, status, networkRequest, isInitial, start, end, url, initiatorType }) {
    start = entry ? entry.startTime : start;
    end = entry ? entry.responseEnd : end;
    const timeOrigin = Math.floor(Date.now() - win.performance.now());
    const timestamp = Math.floor(timeOrigin + (start || 0));
    const entryJSON = entry ? JSON.parse(JSON.stringify(entry.toJSON())) : {
        name: url
    };
    const requests = [
        {
            ...entryJSON,
            startTime: isUndefined(start) ? void 0 : Math.round(start),
            endTime: isUndefined(end) ? void 0 : Math.round(end),
            timeOrigin,
            timestamp,
            method: method,
            initiatorType: initiatorType ? initiatorType : entry ? entry.initiatorType : void 0,
            status,
            requestHeaders: networkRequest.requestHeaders,
            requestBody: networkRequest.requestBody,
            responseHeaders: networkRequest.responseHeaders,
            responseBody: networkRequest.responseBody,
            isInitial
        }
    ];
    if (exposesServerTiming(entry)) for (const timing of entry.serverTiming || [])requests.push({
        timeOrigin,
        timestamp,
        startTime: Math.round(entry.startTime),
        name: timing.name,
        duration: timing.duration,
        entryType: 'serverTiming'
    });
    return requests;
}
const contentTypePrefixDenyList = [
    'video/',
    'audio/'
];
function _checkForCannotReadResponseBody({ r, options, url }) {
    if ('chunked' === r.headers.get('Transfer-Encoding')) return 'Chunked Transfer-Encoding is not supported';
    const contentType = r.headers.get('Content-Type')?.toLowerCase();
    const contentTypeIsDenied = contentTypePrefixDenyList.some((prefix)=>contentType?.startsWith(prefix));
    if (contentType && contentTypeIsDenied) return `Content-Type ${contentType} is not supported`;
    const { hostname, isHostDenied } = isHostOnDenyList(url, options);
    if (isHostDenied) return hostname + ' is in deny list';
    return null;
}
function isReadableStreamBody(body) {
    return isObject(body) && isFunction(body.getReader) && isFunction(body.tee);
}
const BODY_READ_TIMEOUT_MS = 500;
const BODY_READ_TIMEOUT_MESSAGE = '[SessionReplay] Timeout while trying to read body';
const BODY_READ_FAILED_MESSAGE = '[SessionReplay] Failed to read body';
function bodyReadFailedMessage(reason) {
    return `${BODY_READ_FAILED_MESSAGE}: ${reason}`;
}
function bodyTooLargeMessage(limitBytes) {
    return `[SessionReplay] Body too large to record (> ${limitBytes} bytes)`;
}
function _contentLengthExceedsLimit(r, limitBytes) {
    try {
        const headerValue = r.headers?.get?.('content-length');
        if (!headerValue) return false;
        const contentLength = parseInt(headerValue, 10);
        return Number.isFinite(contentLength) && contentLength > limitBytes;
    } catch  {
        return false;
    }
}
function _readBody(r, options) {
    if (!options.streamNetworkBody) return _tryReadBody(r);
    const limitBytes = effectivePayloadLimitBytes(options);
    if (_contentLengthExceedsLimit(r, limitBytes)) return Promise.resolve(bodyTooLargeMessage(limitBytes));
    return _tryReadBodyStreaming(r, limitBytes);
}
function _tryReadBody(r) {
    return new Promise((resolve)=>{
        const timeout = setTimeout(()=>resolve(BODY_READ_TIMEOUT_MESSAGE), BODY_READ_TIMEOUT_MS);
        try {
            r.clone().text().then((txt)=>resolve(txt), (reason)=>resolve(bodyReadFailedMessage(reason))).finally(()=>clearTimeout(timeout));
        } catch  {
            clearTimeout(timeout);
            resolve(BODY_READ_FAILED_MESSAGE);
        }
    });
}
function concatChunks(chunks, totalBytes) {
    const merged = new Uint8Array(totalBytes);
    let offset = 0;
    for (const chunk of chunks){
        merged.set(chunk, offset);
        offset += chunk.byteLength;
    }
    return merged;
}
function _tryReadBodyStreaming(r, limitBytes) {
    return new Promise((resolve)=>{
        let settled = false;
        let reader;
        function cancel() {
            try {
                reader?.cancel().catch(()=>{});
            } catch  {}
        }
        function done(value) {
            if (settled) return;
            settled = true;
            clearTimeout(timeout);
            cancel();
            resolve(value);
        }
        const timeout = setTimeout(()=>done(BODY_READ_TIMEOUT_MESSAGE), BODY_READ_TIMEOUT_MS);
        let clone;
        try {
            clone = r.clone();
        } catch  {
            done(BODY_READ_FAILED_MESSAGE);
            return;
        }
        const body = clone.body;
        if (!isReadableStreamBody(body) || "u" < typeof TextDecoder) {
            try {
                clone.text().then((txt)=>done(txt), (reason)=>done(bodyReadFailedMessage(reason)));
            } catch  {
                done(BODY_READ_FAILED_MESSAGE);
            }
            return;
        }
        try {
            reader = body.getReader();
        } catch  {
            done(BODY_READ_FAILED_MESSAGE);
            return;
        }
        const chunks = [];
        let received = 0;
        function pump() {
            reader.read().then(({ done: streamDone, value })=>{
                if (settled) return void cancel();
                if (streamDone) return void done(new TextDecoder().decode(concatChunks(chunks, received)));
                if (value) {
                    if (received + value.byteLength > limitBytes) return void done(bodyTooLargeMessage(limitBytes));
                    received += value.byteLength;
                    chunks.push(value);
                }
                pump();
            }, (reason)=>done(bodyReadFailedMessage(reason)));
        }
        pump();
    });
}
async function _tryReadRequestBody({ r, options, url }) {
    const { hostname, isHostDenied } = isHostOnDenyList(url, options);
    if (isHostDenied) return Promise.resolve(hostname + ' is in deny list');
    return _readBody(r, options);
}
async function _tryReadResponseBody({ r, options, url }) {
    const cannotReadBodyReason = _checkForCannotReadResponseBody({
        r,
        options,
        url
    });
    if (!isNull(cannotReadBodyReason)) return Promise.resolve(cannotReadBodyReason);
    return _readBody(r, options);
}
function initLegacyFetchObserver(cb, win, options) {
    if (!options.initiatorTypes.includes('fetch')) return ()=>{};
    const recordRequestHeaders = shouldRecordHeaders('request', options.recordHeaders);
    const recordResponseHeaders = shouldRecordHeaders('response', options.recordHeaders);
    const restorePatch = patch(win, 'fetch', (originalFetch)=>async function(url, init) {
            let req;
            try {
                req = new Request(url, init);
            } catch (e) {
                logger.error('Failed to instrument fetch for network capture', e);
                return originalFetch(url, init);
            }
            let res;
            const networkRequest = {};
            let start;
            let end;
            try {
                try {
                    const requestHeaders = {};
                    req.headers.forEach((value, header)=>{
                        requestHeaders[header] = value;
                    });
                    if (recordRequestHeaders) networkRequest.requestHeaders = requestHeaders;
                    const requestBodyIsReadableStream = isReadableStreamBody(init?.body);
                    if (!requestBodyIsReadableStream && shouldRecordBody({
                        type: 'request',
                        headers: requestHeaders,
                        url,
                        recordBody: options.recordBody
                    })) networkRequest.requestBody = await _tryReadRequestBody({
                        r: req,
                        options,
                        url
                    });
                } catch (e) {
                    logger.error('Failed to record fetch request for network capture', e);
                }
                start = win.performance.now();
                res = isRequest(url) ? await originalFetch(req) : await originalFetch(url, init);
                end = win.performance.now();
                try {
                    const responseHeaders = {};
                    res.headers.forEach((value, header)=>{
                        responseHeaders[header] = value;
                    });
                    if (recordResponseHeaders) networkRequest.responseHeaders = responseHeaders;
                    if (shouldRecordBody({
                        type: 'response',
                        headers: responseHeaders,
                        url,
                        recordBody: options.recordBody
                    })) networkRequest.responseBody = await _tryReadResponseBody({
                        r: res,
                        options,
                        url
                    });
                } catch (e) {
                    logger.error('Failed to record fetch response for network capture', e);
                }
                return res;
            } finally{
                getRequestPerformanceEntry(win, 'fetch', req.url, start, end).then((entry)=>{
                    const requests = prepareRequest(win, {
                        entry,
                        method: req.method,
                        status: res?.status,
                        networkRequest,
                        start,
                        end,
                        url: req.url,
                        initiatorType: 'fetch'
                    });
                    cb({
                        requests
                    });
                }).catch(()=>{});
            }
        });
    return ()=>{
        restorePatch();
    };
}
function initFetchObserver(cb, win, options) {
    if (!options.initiatorTypes.includes('fetch')) return ()=>{};
    const recordRequestHeaders = shouldRecordHeaders('request', options.recordHeaders);
    const recordResponseHeaders = shouldRecordHeaders('response', options.recordHeaders);
    const restorePatch = patch(win, 'fetch', (originalFetch)=>function(url, init) {
            let req;
            try {
                req = new Request(url, init);
            } catch (e) {
                logger.error('Failed to instrument fetch for network capture', e);
                try {
                    return Promise.resolve(originalFetch(url, init));
                } catch (fetchError) {
                    return new Promise((_resolve, reject)=>reject(fetchError));
                }
            }
            const networkRequest = {};
            let start;
            let end;
            const requestCapture = (async ()=>{
                try {
                    const requestHeaders = {};
                    req.headers.forEach((value, header)=>{
                        requestHeaders[header] = value;
                    });
                    if (recordRequestHeaders) networkRequest.requestHeaders = requestHeaders;
                    const requestBodyIsReadableStream = isReadableStreamBody(init?.body);
                    if (!requestBodyIsReadableStream && shouldRecordBody({
                        type: 'request',
                        headers: requestHeaders,
                        url,
                        recordBody: options.recordBody
                    })) networkRequest.requestBody = await _tryReadRequestBody({
                        r: req,
                        options,
                        url
                    });
                } catch (e) {
                    logger.error('Failed to record fetch request for network capture', e);
                }
            })();
            const captureResponse = async (res)=>{
                try {
                    const responseHeaders = {};
                    res.headers.forEach((value, header)=>{
                        responseHeaders[header] = value;
                    });
                    if (recordResponseHeaders) networkRequest.responseHeaders = responseHeaders;
                    if (shouldRecordBody({
                        type: 'response',
                        headers: responseHeaders,
                        url,
                        recordBody: options.recordBody
                    })) networkRequest.responseBody = await _tryReadResponseBody({
                        r: res,
                        options,
                        url
                    });
                } catch (e) {
                    logger.error('Failed to record fetch response for network capture', e);
                }
            };
            const captureTiming = (res)=>getRequestPerformanceEntry(win, 'fetch', req.url, start, end).then((entry)=>{
                    const requests = prepareRequest(win, {
                        entry,
                        method: req.method,
                        status: res?.status,
                        networkRequest,
                        start,
                        end,
                        url: req.url,
                        initiatorType: 'fetch'
                    });
                    cb({
                        requests
                    });
                });
            try {
                start = win.performance.now();
            } catch  {}
            let fetchPromise;
            try {
                fetchPromise = isRequest(url) ? originalFetch(req) : originalFetch(url, init);
            } catch (e) {
                fetchPromise = new Promise((_resolve, reject)=>reject(e));
            }
            const fetchResult = Promise.resolve(fetchPromise).then((response)=>{
                try {
                    end = win.performance.now();
                } catch  {}
                return {
                    status: 'fulfilled',
                    response
                };
            }, (error)=>({
                    status: 'rejected',
                    error
                }));
            const recordTiming = (res)=>{
                captureTiming(res).catch(()=>{});
            };
            return (async ()=>{
                let response;
                let timingRecordedLater = false;
                try {
                    await requestCapture;
                    const result = await fetchResult;
                    if ('rejected' === result.status) throw result.error;
                    response = result.response;
                    if (true === options.returnFetchResponseEarly) {
                        const earlyResponse = response;
                        timingRecordedLater = true;
                        const recordEarlyTiming = ()=>recordTiming(earlyResponse);
                        captureResponse(earlyResponse).then(recordEarlyTiming, recordEarlyTiming);
                        return earlyResponse;
                    }
                    await captureResponse(response);
                    return response;
                } finally{
                    if (!timingRecordedLater) recordTiming(response);
                }
            })();
        });
    return ()=>{
        restorePatch();
    };
}
let initialisedHandler = null;
function initNetworkObserver(callback, win, options) {
    if (!('performance' in win)) return ()=>{};
    if (initialisedHandler) {
        logger.warn('Network observer already initialised, doing nothing');
        return ()=>{};
    }
    const networkOptions = options ? Object.assign({}, defaultNetworkOptions, options) : defaultNetworkOptions;
    let active = true;
    let maskingFailureLogged = false;
    const cb = (data)=>{
        if (!active) return;
        const requests = [];
        let parentRequestDropped = false;
        data.requests.forEach((request)=>{
            const isServerTiming = 'serverTiming' === request.entryType;
            if (isServerTiming && parentRequestDropped) return;
            let maskedRequest;
            try {
                maskedRequest = networkOptions.maskRequestFn(request);
            } catch  {
                if (!maskingFailureLogged) {
                    maskingFailureLogged = true;
                    logger.warn('Network capture masking callback failed; dropping the record. Further masking failures will not be logged for this observer.');
                }
                if (!isServerTiming) parentRequestDropped = true;
                return;
            }
            if (!isServerTiming) parentRequestDropped = !maskedRequest || isInitialMaskFallback(maskedRequest);
            if (maskedRequest) requests.push(maskedRequest);
        });
        if (requests.length > 0) callback({
            ...data,
            requests
        });
    };
    const performanceObserver = initPerformanceObserver(cb, win, networkOptions);
    const wrapsNetworkPrimitives = networkOptions.recordHeaders || networkOptions.recordBody;
    if (!performanceObserver && !wrapsNetworkPrimitives) {
        active = false;
        return noopHandler;
    }
    let xhrObserver = ()=>{};
    let fetchObserver = ()=>{};
    if (wrapsNetworkPrimitives) {
        xhrObserver = initXhrObserver(cb, win, networkOptions);
        fetchObserver = true === networkOptions.captureFetchSynchronously ? initFetchObserver(cb, win, networkOptions) : initLegacyFetchObserver(cb, win, networkOptions);
    }
    initialisedHandler = ()=>{
        active = false;
        performanceObserver?.();
        xhrObserver();
        fetchObserver();
        initialisedHandler = null;
    };
    return initialisedHandler;
}
const NETWORK_PLUGIN_NAME = 'rrweb/network@1';
const getRecordNetworkPlugin = (options)=>({
        name: NETWORK_PLUGIN_NAME,
        observer: initNetworkObserver,
        options: options
    });
export { NETWORK_PLUGIN_NAME, NEVER_RECORD_BODY_CONTENT_TYPES, _contentLengthExceedsLimit, _readBody, _tryReadBodyStreaming, findLast, getRecordNetworkPlugin, shouldRecordBody };
