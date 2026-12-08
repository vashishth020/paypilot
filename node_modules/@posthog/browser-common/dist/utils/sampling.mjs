import { clampToRange, isArray, isUndefined } from "@posthog/core";
import { logger } from "./logger.mjs";
function appendArray(currentValue, sampleType) {
    return [
        ...currentValue ? currentValue : [],
        ...isArray(sampleType) ? sampleType : [
            sampleType
        ]
    ];
}
function updateThreshold(currentValue, percent) {
    return (isUndefined(currentValue) ? 1 : currentValue) * percent;
}
function simpleHash(str) {
    let hash = 0;
    for(let i = 0; i < str.length; i++){
        hash = (hash << 5) - hash + str.charCodeAt(i);
        hash |= 0;
    }
    return Math.abs(hash);
}
function sampleOnProperty(prop, percent) {
    return simpleHash(prop) % 100 < clampToRange(100 * percent, 0, 100, logger);
}
export { appendArray, sampleOnProperty, simpleHash, updateThreshold };
