import { isBoolean, isNull, isNullish, isNumber, isObject, isString } from "@posthog/core";
import { configVersion2FlagEvents } from "./flag-events.mjs";
import { legacyValueOf, typedFlagDetailOf } from "./typed-flag-detail.mjs";
const UNREADABLE = {};
const isInteger = (value)=>isNumber(value) && value % 1 === 0;
const RECORD_FIELDS = [
    [
        'key',
        isString
    ],
    [
        'failed',
        isBoolean
    ]
];
const REASON_FIELDS = [
    [
        'code',
        isString
    ],
    [
        'condition_index',
        isInteger
    ],
    [
        "description",
        isString
    ]
];
const METADATA_FIELDS = [
    [
        'id',
        isInteger
    ],
    [
        'version',
        isInteger
    ],
    [
        "description",
        isString
    ],
    [
        'has_experiment',
        isBoolean
    ],
    [
        'config_version',
        isInteger
    ],
    [
        'rule_type',
        isString
    ],
    [
        'rule_id',
        isString
    ],
    [
        'variant_key',
        isString
    ],
    [
        'forced_variant',
        isBoolean
    ],
    [
        'experiment_id',
        isInteger
    ]
];
const readFields = (raw, fields)=>{
    if (isNullish(raw)) return;
    if (!isObject(raw)) throw UNREADABLE;
    const read = {};
    for (const [name, is] of fields){
        const value = raw[name];
        if (!isNullish(value)) {
            if (!is(value)) throw UNREADABLE;
            read[name] = value;
        }
    }
    return read;
};
const readTypedRecord = (key, raw)=>{
    const record = readFields(raw, RECORD_FIELDS);
    const sent = raw?.value;
    if (!record || !(isNull(sent) || isBoolean(sent) || isString(sent) || isObject(sent) || isNumber(sent) && isFinite(sent))) throw UNREADABLE;
    const rawMetadata = raw.metadata;
    const metadata = readFields(rawMetadata, METADATA_FIELDS);
    const failed = true === record.failed;
    const value = failed ? null : sent;
    const isJsonValue = isNumber(value) || isObject(value);
    const legacyValue = legacyValueOf(value);
    const detail = {
        key,
        enabled: false !== legacyValue,
        variant: isString(legacyValue) ? legacyValue : null,
        value,
        reason: readFields(raw.reason, REASON_FIELDS),
        metadata: metadata || isJsonValue ? {
            ...metadata,
            payload: failed ? null : isJsonValue ? JSON.stringify(value) : rawMetadata?.payload,
            experiment_id: void 0
        } : void 0,
        failed: failed || void 0
    };
    return detail;
};
const readFlagRecords = (body)=>{
    const flags = isObject(body) ? body.flags : void 0;
    let withoutTypedValues = false;
    if (!isObject(flags)) {
        const featureFlags = isObject(body) ? body.featureFlags : void 0;
        return {
            body,
            withoutTypedValues: isObject(featureFlags) && Object.keys(featureFlags).length > 0
        };
    }
    const rendered = Object.fromEntries(Object.keys(flags).map((key)=>{
        const raw = flags[key];
        if (isObject(raw) && !('value' in raw)) {
            withoutTypedValues = true;
            return [
                key,
                raw
            ];
        }
        try {
            return [
                key,
                readTypedRecord(key, raw)
            ];
        } catch  {
            return [
                key,
                {
                    key,
                    enabled: false
                }
            ];
        }
    }));
    return {
        body: {
            ...body,
            flags: rendered
        },
        withoutTypedValues
    };
};
const TYPED_METADATA_MEMBERS = [
    'config_version',
    'rule_type',
    'rule_id',
    'variant_key',
    'forced_variant'
];
const publicFlagDetail = (detail)=>{
    if (!typedFlagDetailOf(detail)) return detail;
    const legacy = {
        ...detail
    };
    delete legacy.value;
    if (isObject(legacy.metadata)) {
        const metadata = legacy.metadata = {
            ...legacy.metadata
        };
        for (const member of TYPED_METADATA_MEMBERS)delete metadata[member];
    }
    return legacy;
};
const flagsResponseV4 = {
    version: 4,
    read: readFlagRecords,
    publicDetail: publicFlagDetail,
    flagEvents: configVersion2FlagEvents
};
export { flagsResponseV4, publicFlagDetail, readFlagRecords, typedFlagDetailOf };
