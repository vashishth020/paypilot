import { isNumber, isObject, isString } from "@posthog/core";
const typedFlagDetailOf = (detail)=>isObject(detail) && 'value' in detail ? detail : void 0;
const legacyValueOf = (value)=>isString(value) ? value : isNumber(value) || isObject(value) || true === value;
export { legacyValueOf, typedFlagDetailOf };
