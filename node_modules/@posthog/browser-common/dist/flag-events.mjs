import { hasOwnProperty as core_hasOwnProperty, isString, isUndefined } from "@posthog/core";
import { legacyValueOf, typedFlagDetailOf } from "./typed-flag-detail.mjs";
const FEATURE_FLAG_CALLED_EVENT = '$feature_flag_called';
const EXPERIMENT_EXPOSURE_EVENT = '$experiment_exposure';
const EXPERIMENT_SPLIT_REASON = 'experiment_split';
const EXPERIMENT_RULE_TYPE = 'experiment';
const RULE_TYPES_BY_REASON_CODE = {
    targeting_match: [
        'targeted_release',
        'percentage_rollout'
    ],
    [EXPERIMENT_SPLIT_REASON]: [
        EXPERIMENT_RULE_TYPE
    ],
    rollout_miss: [
        'percentage_rollout',
        EXPERIMENT_RULE_TYPE
    ],
    experiment_paused: [
        EXPERIMENT_RULE_TYPE
    ],
    holdout: [
        EXPERIMENT_RULE_TYPE
    ]
};
const CONFIG_VERSION = '$feature_flag_config_version';
const REASON_CODE = '$feature_flag_reason_code';
const RULE_ID = '$feature_flag_rule_id';
const RULE_TYPE = '$feature_flag_rule_type';
const VARIANT_KEY = '$feature_flag_variant_key';
const EXPERIMENT_ID = '$feature_flag_experiment_id';
const FORCED_VARIANT = '$feature_flag_forced_variant';
const ATTRIBUTION_PROPERTIES = [
    CONFIG_VERSION,
    REASON_CODE,
    RULE_ID,
    RULE_TYPE,
    VARIANT_KEY
];
const FLAG_CALLED_NEVER_CARRIES = [
    ...ATTRIBUTION_PROPERTIES,
    '$feature_flag_reason',
    FORCED_VARIANT,
    EXPERIMENT_ID
];
const EXPOSURE_NEVER_CARRIES = [
    CONFIG_VERSION,
    REASON_CODE,
    RULE_TYPE,
    '$experiment_exposure_source',
    EXPERIMENT_ID,
    FORCED_VARIANT
];
const EXPOSURE_PROPERTIES_FROM_FLAG_CALLED = [
    '$feature_flag_id',
    '$feature_flag_version',
    '$feature_flag_request_id',
    '$feature_flag_evaluated_at'
];
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const stringOf = (value)=>isString(value) ? value : void 0;
const ruleAttribution = (record)=>{
    const typed = typedFlagDetailOf(record);
    const metadata = typed?.metadata;
    if (!typed || metadata?.config_version !== 2) return;
    const reasonCode = stringOf(typed.reason?.code) || void 0;
    let ruleId;
    let ruleType;
    let variantKey;
    const allowedRuleTypes = reasonCode && core_hasOwnProperty.call(RULE_TYPES_BY_REASON_CODE, reasonCode) ? RULE_TYPES_BY_REASON_CODE[reasonCode] : void 0;
    const sentRuleId = stringOf(metadata.rule_id);
    const sentRuleType = stringOf(metadata.rule_type);
    if (!typed.failed && allowedRuleTypes && sentRuleId && UUID_PATTERN.test(sentRuleId) && sentRuleType && -1 !== allowedRuleTypes.indexOf(sentRuleType)) {
        if (reasonCode !== EXPERIMENT_SPLIT_REASON) {
            ruleId = sentRuleId;
            ruleType = sentRuleType;
        } else if (isString(metadata.variant_key)) {
            ruleId = sentRuleId;
            ruleType = sentRuleType;
            variantKey = metadata.variant_key;
        }
    }
    return {
        reasonCode,
        ruleId,
        ruleType,
        variantKey
    };
};
const configVersion2FlagEvents = (params)=>{
    const { key, response, record } = params;
    const attribution = ruleAttribution(record);
    const typed = typedFlagDetailOf(record);
    if (!attribution || !typed || (typed.failed ? !isUndefined(response) : legacyValueOf(typed.value) !== response)) return;
    const { reasonCode, ruleId, ruleType, variantKey } = attribution;
    const groups = Object.keys(params.groups).sort().map((type)=>[
            type,
            params.groups[type]
        ]);
    const attributionProperties = {
        [CONFIG_VERSION]: 2
    };
    if (reasonCode) attributionProperties[REASON_CODE] = reasonCode;
    if (ruleId) {
        attributionProperties[RULE_ID] = ruleId;
        attributionProperties[RULE_TYPE] = ruleType;
    }
    const isSplit = isString(variantKey);
    if (isSplit) attributionProperties[VARIANT_KEY] = variantKey;
    return {
        calledKey: JSON.stringify([
            response,
            groups,
            2,
            reasonCode || null,
            ruleId || null,
            ruleType || null,
            isSplit ? variantKey : null
        ]),
        exposureKey: isSplit ? JSON.stringify([
            EXPERIMENT_EXPOSURE_EVENT,
            groups,
            2,
            ruleId,
            variantKey
        ]) : void 0,
        build: (flagCalledProperties)=>{
            const calledProperties = {
                ...flagCalledProperties,
                ...attributionProperties
            };
            delete calledProperties.$feature_flag_reason;
            const called = {
                event: FEATURE_FLAG_CALLED_EVENT,
                properties: calledProperties,
                capture: {
                    omit: FLAG_CALLED_NEVER_CARRIES.filter((name)=>!(name in calledProperties)),
                    keep: ATTRIBUTION_PROPERTIES
                }
            };
            if (!isSplit) return {
                called,
                exposure: void 0
            };
            const exposureProperties = {};
            for (const name of EXPOSURE_PROPERTIES_FROM_FLAG_CALLED)if (!isUndefined(calledProperties[name])) exposureProperties[name] = calledProperties[name];
            exposureProperties.$feature_flag = key;
            exposureProperties.$feature_flag_response = response;
            exposureProperties[VARIANT_KEY] = variantKey;
            exposureProperties[RULE_ID] = ruleId;
            exposureProperties.locally_evaluated = false;
            return {
                called,
                exposure: {
                    event: EXPERIMENT_EXPOSURE_EVENT,
                    properties: exposureProperties,
                    capture: {
                        omit: EXPOSURE_NEVER_CARRIES,
                        keep: []
                    }
                }
            };
        }
    };
};
export { configVersion2FlagEvents, ruleAttribution };
