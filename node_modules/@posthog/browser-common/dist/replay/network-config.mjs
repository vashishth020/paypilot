import { isFunction, isNullish, isString, isUndefined } from "@posthog/core";
import { convertToURL } from "../utils/request-utils.mjs";
import { logger } from "../utils/logger.mjs";
import { shouldCaptureValue } from "../utils/autocapture-utils.mjs";
import { each } from "../utils/general-utils.mjs";
const LOGGER_PREFIX = '[SessionRecording]';
const REDACTED = 'redacted';
const MAX_PAYLOAD_SIZE_BYTES = 1000000;
function effectivePayloadLimitBytes(options) {
    return Math.min(MAX_PAYLOAD_SIZE_BYTES, options.payloadSizeLimitBytes ?? MAX_PAYLOAD_SIZE_BYTES);
}
const defaultNetworkOptions = {
    initiatorTypes: [
        'audio',
        'beacon',
        'body',
        'css',
        'early-hint',
        'embed',
        'fetch',
        'frame',
        'iframe',
        'icon',
        'image',
        'img',
        'input',
        'link',
        'navigation',
        'object',
        'ping',
        "script",
        'track',
        'video',
        'xmlhttprequest'
    ],
    maskRequestFn: (data)=>data,
    recordHeaders: false,
    recordBody: false,
    recordInitialRequests: false,
    recordPerformance: false,
    performanceEntryTypeToObserve: [
        'first-input',
        'navigation',
        'paint',
        'resource'
    ],
    payloadSizeLimitBytes: MAX_PAYLOAD_SIZE_BYTES,
    payloadHostDenyList: [
        '.lr-ingest.io',
        '.ingest.sentry.io',
        '.clarity.ms',
        'google-analytics.com',
        'analytics.google.com',
        'nr-data.net',
        'datadoghq.com',
        'datadoghq.eu',
        'ddog-gov.com',
        'segment.io',
        'rudderstack.com',
        'amplitude.com',
        'mixpanel.com',
        'hotjar.com',
        'hotjar.io',
        'fullstory.com'
    ],
    streamNetworkBody: false
};
const HEADER_DENY_LIST = [
    'authorization',
    'x-forwarded-for',
    'authorization',
    'cookie',
    'set-cookie',
    'x-api-key',
    'x-real-ip',
    'remote-addr',
    'forwarded',
    'proxy-authorization',
    'x-csrf-token',
    'x-csrftoken',
    'x-xsrf-token'
];
const PAYLOAD_CONTENT_DENY_LIST = [
    'password',
    'secret',
    'passwd',
    'api_key',
    'apikey',
    'auth',
    'credentials',
    'mysql_pwd',
    'privatekey',
    'private_key',
    'token'
];
const HEADER_DENY_SUBSTRINGS = [
    'auth',
    'token',
    'secret',
    'session',
    'api-key',
    'apikey',
    'api_key',
    'credential',
    'password',
    'passwd',
    'cookie',
    'csrf',
    'xsrf'
];
const isDeniedHeader = (header)=>{
    const lower = header.toLowerCase();
    return HEADER_DENY_LIST.includes(lower) || HEADER_DENY_SUBSTRINGS.some((s)=>lower.includes(s));
};
const redactDeniedHeaders = (headers)=>{
    if (!isNullish(headers)) each(Object.keys(headers), (header)=>{
        if (isDeniedHeader(header)) headers[header] = REDACTED;
    });
};
const removeAuthorizationHeader = (data)=>{
    redactDeniedHeaders(data.requestHeaders);
    redactDeniedHeaders(data.responseHeaders);
    return data;
};
const POSTHOG_PATHS_TO_IGNORE = [
    '/s/',
    '/e/',
    '/i/'
];
const ignorePostHogPaths = (data, apiHostConfig, isIngestionEndpoint)=>{
    if (isIngestionEndpoint?.(data.name)) return;
    const url = convertToURL(data.name);
    let replaceValue = 0 === apiHostConfig.indexOf('http') ? convertToURL(apiHostConfig)?.pathname : apiHostConfig;
    if ('/' === replaceValue) replaceValue = '';
    const pathname = url?.pathname.replace(replaceValue || '', '');
    if (url && pathname && POSTHOG_PATHS_TO_IGNORE.some((path)=>0 === pathname.indexOf(path))) return;
    return data;
};
function estimateBytes(payload) {
    return new Blob([
        payload
    ]).size;
}
function enforcePayloadSizeLimit(payload, headers, limit, description) {
    if (isNullish(payload)) return payload;
    let requestContentLength = headers?.['content-length'] || estimateBytes(payload);
    if (isString(requestContentLength)) requestContentLength = parseInt(requestContentLength);
    if (requestContentLength > limit) return LOGGER_PREFIX + ` ${description} body too large to record (${requestContentLength} bytes)`;
    return payload;
}
const limitPayloadSize = (options)=>{
    const limit = effectivePayloadLimitBytes(options);
    return (data)=>{
        if (data?.requestBody) data.requestBody = enforcePayloadSizeLimit(data.requestBody, data.requestHeaders, limit, 'Request');
        if (data?.responseBody) data.responseBody = enforcePayloadSizeLimit(data.responseBody, data.responseHeaders, limit, 'Response');
        return data;
    };
};
function scrubPayload(payload, label) {
    if (isNullish(payload)) return payload;
    let scrubbed = payload;
    if (!shouldCaptureValue(scrubbed, false)) scrubbed = LOGGER_PREFIX + ' ' + label + ' body ' + REDACTED;
    each(PAYLOAD_CONTENT_DENY_LIST, (text)=>{
        if (scrubbed?.length && scrubbed?.indexOf(text) !== -1) scrubbed = LOGGER_PREFIX + ' ' + label + ' body ' + REDACTED + ' as might contain: ' + text;
    });
    return scrubbed;
}
function scrubPayloads(capturedRequest) {
    if (isUndefined(capturedRequest)) return;
    capturedRequest.requestBody = scrubPayload(capturedRequest.requestBody, 'Request');
    capturedRequest.responseBody = scrubPayload(capturedRequest.responseBody, 'Response');
    return capturedRequest;
}
const initialMaskFallbackRequests = new WeakSet();
const isInitialMaskFallback = (request)=>!!request && initialMaskFallbackRequests.has(request);
const buildNetworkRequestOptions = (instanceConfig, remoteNetworkOptions, isIngestionEndpoint)=>{
    const config = {
        payloadSizeLimitBytes: defaultNetworkOptions.payloadSizeLimitBytes,
        performanceEntryTypeToObserve: [
            ...defaultNetworkOptions.performanceEntryTypeToObserve
        ],
        payloadHostDenyList: [
            ...remoteNetworkOptions.payloadHostDenyList || [],
            ...defaultNetworkOptions.payloadHostDenyList
        ]
    };
    const canRecordHeaders = false === instanceConfig.session_recording.recordHeaders ? false : remoteNetworkOptions.recordHeaders;
    const canRecordBody = false === instanceConfig.session_recording.recordBody ? false : remoteNetworkOptions.recordBody;
    const canRecordPerformance = false === instanceConfig.capture_performance ? false : remoteNetworkOptions.recordPerformance;
    const payloadLimiter = limitPayloadSize(config);
    const enforcedCleaningFn = (d)=>payloadLimiter(ignorePostHogPaths(removeAuthorizationHeader(d), instanceConfig.api_host, isIngestionEndpoint));
    const hasDeprecatedMaskFunction = isFunction(instanceConfig.session_recording.maskNetworkRequestFn);
    if (hasDeprecatedMaskFunction && isFunction(instanceConfig.session_recording.maskCapturedNetworkRequestFn)) logger.warn('Both `maskNetworkRequestFn` and `maskCapturedNetworkRequestFn` are defined. `maskNetworkRequestFn` will be ignored.');
    else if (hasDeprecatedMaskFunction) instanceConfig.session_recording.maskCapturedNetworkRequestFn = (data)=>{
        const cleanedURL = instanceConfig.session_recording.maskNetworkRequestFn({
            url: data.name
        });
        if (!cleanedURL && data.isInitial) return;
        return {
            ...data,
            name: cleanedURL?.url
        };
    };
    config.maskRequestFn = isFunction(instanceConfig.session_recording.maskCapturedNetworkRequestFn) ? (data)=>{
        const cleanedRequest = enforcedCleaningFn(data);
        if (!cleanedRequest) return;
        const requiredInitialMetadata = cleanedRequest.isInitial ? {
            name: '',
            entryType: cleanedRequest.entryType,
            startTime: cleanedRequest.startTime,
            duration: cleanedRequest.duration,
            endTime: cleanedRequest.endTime,
            timeOrigin: cleanedRequest.timeOrigin,
            timestamp: cleanedRequest.timestamp,
            isInitial: true
        } : void 0;
        const maskedRequest = instanceConfig.session_recording.maskCapturedNetworkRequestFn?.(cleanedRequest);
        if (isNullish(maskedRequest) && requiredInitialMetadata) {
            initialMaskFallbackRequests.add(requiredInitialMetadata);
            return requiredInitialMetadata;
        }
        return maskedRequest ?? void 0;
    } : (data)=>scrubPayloads(enforcedCleaningFn(data));
    return {
        ...defaultNetworkOptions,
        ...config,
        recordHeaders: canRecordHeaders,
        recordBody: canRecordBody,
        recordPerformance: canRecordPerformance,
        recordInitialRequests: canRecordPerformance,
        streamNetworkBody: true === instanceConfig.session_recording.streamNetworkBody
    };
};
export { MAX_PAYLOAD_SIZE_BYTES, buildNetworkRequestOptions, defaultNetworkOptions, effectivePayloadLimitBytes, isInitialMaskFallback };
