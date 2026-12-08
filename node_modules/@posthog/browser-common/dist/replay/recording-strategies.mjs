import { STORED_PERSON_PROPERTIES_KEY } from "../constants.mjs";
import { SDK_DEBUG_REPLAY_MATCHED_RECORDING_TRIGGER_GROUPS, SDK_DEBUG_REPLAY_REMOTE_TRIGGER_MATCHING_CONFIG, SDK_DEBUG_REPLAY_TRIGGER_GROUPS_COUNT, SESSION_RECORDING_EVENT_TRIGGER_ACTIVATED_SESSION, SESSION_RECORDING_IS_SAMPLED, SESSION_RECORDING_PAST_MINIMUM_DURATION, SESSION_RECORDING_REMOTE_CONFIG, SESSION_RECORDING_SAMPLE_RATE, SESSION_RECORDING_TRIGGER_V2_GROUP_EVENT_PREFIX, SESSION_RECORDING_TRIGGER_V2_GROUP_SAMPLING_PREFIX, SESSION_RECORDING_TRIGGER_V2_GROUP_URL_PREFIX, SESSION_RECORDING_URL_TRIGGER_ACTIVATED_SESSION } from "./replay-constants.mjs";
import { AndTriggerMatching, OrTriggerMatching, TRIGGER_PENDING, TriggerGroupMatching, allMatchSessionRecordingStatus, anyMatchSessionRecordingStatus, triggerGroupsMatchSessionRecordingStatus } from "./trigger-matching.mjs";
import { sampleOnProperty } from "../utils/sampling.mjs";
import { isBoolean, isNull, isNullish, isNumber, isObject, isUndefined } from "@posthog/core";
import { createLogger } from "../utils/logger.mjs";
import { matchTriggerPropertyFilters } from "../utils/property-utils.mjs";
const logger = createLogger('[SessionRecording]');
const NOT_SAMPLED_PREFIX = 'x';
function encodeSamplingDecision(sessionId, isSampled) {
    return isSampled ? sessionId : NOT_SAMPLED_PREFIX + sessionId;
}
function decodeSamplingDecision(storedValue, sessionId) {
    if (storedValue === sessionId) return true;
    if (storedValue === NOT_SAMPLED_PREFIX + sessionId) return false;
    return null;
}
class V1RecordingStrategy {
    constructor(_instance, _urlTriggerMatching, _eventTriggerMatching, _linkedFlagMatching, _reportStarted, _tryTakeFullSnapshot, _onTriggerActivated){
        this._instance = _instance;
        this._urlTriggerMatching = _urlTriggerMatching;
        this._eventTriggerMatching = _eventTriggerMatching;
        this._linkedFlagMatching = _linkedFlagMatching;
        this._reportStarted = _reportStarted;
        this._tryTakeFullSnapshot = _tryTakeFullSnapshot;
        this._onTriggerActivated = _onTriggerActivated;
        this._sampleRate = null;
        this._recordingStatusFunction = allMatchSessionRecordingStatus;
    }
    onRemoteConfig(config) {
        this._sampleRate = isNumber(config.sampleRate) ? config.sampleRate : null;
        if ('any' === config.triggerMatchType) {
            this._triggerStatusMatcher = new OrTriggerMatching([
                this._eventTriggerMatching,
                this._urlTriggerMatching
            ]);
            this._recordingStatusFunction = anyMatchSessionRecordingStatus;
        } else {
            this._triggerStatusMatcher = new AndTriggerMatching([
                this._eventTriggerMatching,
                this._urlTriggerMatching
            ]);
            this._recordingStatusFunction = allMatchSessionRecordingStatus;
        }
        this._instance.register_for_session({
            [SDK_DEBUG_REPLAY_REMOTE_TRIGGER_MATCHING_CONFIG]: config.triggerMatchType
        });
        this._urlTriggerMatching.onConfig(config);
        this._eventTriggerMatching.onConfig(config);
        this._linkedFlagMatching.onConfig(config, (flag, variant)=>{
            this._reportStarted('linked_flag_matched', {
                flag,
                variant
            });
            this._onTriggerActivated();
        });
    }
    getStatus(context) {
        return this._recordingStatusFunction({
            receivedFlags: true,
            isRecordingEnabled: true,
            isSampled: context.isSampled,
            rrwebError: context.rrwebError,
            urlTriggerMatching: context.urlTriggerMatching,
            eventTriggerMatching: context.eventTriggerMatching,
            linkedFlagMatching: context.linkedFlagMatching,
            sessionId: context.sessionId
        });
    }
    getMinimumDuration(sessionId) {
        const config = this._instance.get_property(SESSION_RECORDING_REMOTE_CONFIG);
        const duration = config?.minimumDurationMilliseconds;
        return isNumber(duration) ? duration : null;
    }
    checkUrlTriggers(sessionId, onPause, onResume, onActivate) {
        this._urlTriggerMatching.checkUrlTriggerConditions(onPause, onResume, onActivate, sessionId);
    }
    setupEventTriggerListeners(onEvent, sessionId, onActivate) {
        if (0 === this._eventTriggerMatching._eventTriggers.length || !isNullish(this._removeEventTriggerCaptureHook)) return;
        this._removeEventTriggerCaptureHook = onEvent((event)=>{
            try {
                this._eventTriggerMatching.checkEventTriggerConditions(event.event, onActivate, sessionId);
            } catch (e) {
                logger.error('Could not activate event trigger', e);
            }
        });
        return this._removeEventTriggerCaptureHook;
    }
    makeSamplingDecisions(sessionId) {
        const currentSampleRate = this._sampleRate;
        if (!isNumber(currentSampleRate)) {
            this._instance.persistence?.unregister(SESSION_RECORDING_IS_SAMPLED);
            this._instance.persistence?.unregister(SESSION_RECORDING_SAMPLE_RATE);
            return;
        }
        const storedValue = this._instance.get_property(SESSION_RECORDING_IS_SAMPLED);
        const storedSampleRate = this._instance.get_property(SESSION_RECORDING_SAMPLE_RATE);
        const storedIsSampled = decodeSamplingDecision(storedValue, sessionId);
        const sampleRateChanged = isNumber(storedSampleRate) && storedSampleRate !== currentSampleRate;
        const sampledInWithoutStoredRate = isUndefined(storedSampleRate) && storedValue === sessionId;
        const makeDecision = sampleRateChanged || sampledInWithoutStoredRate || !isBoolean(storedIsSampled);
        const shouldSample = makeDecision ? sampleOnProperty(sessionId, currentSampleRate) : storedIsSampled;
        if (makeDecision) if (shouldSample) this._reportStarted('sampled');
        else logger.warn(`Sample rate (${currentSampleRate}) has determined that this sessionId (${sessionId}) will not be sent to the server.`);
        this._instance.persistence?.register({
            [SESSION_RECORDING_IS_SAMPLED]: encodeSamplingDecision(sessionId, shouldSample),
            [SESSION_RECORDING_SAMPLE_RATE]: isNull(storedSampleRate) && storedValue === sessionId ? null : currentSampleRate
        });
    }
    ensureSamplingDecision(sessionId) {
        if (!isNumber(this._sampleRate)) return;
        const storedValue = this._instance.get_property(SESSION_RECORDING_IS_SAMPLED);
        if (!isBoolean(decodeSamplingDecision(storedValue, sessionId))) this.makeSamplingDecisions(sessionId);
    }
    onFlushComplete() {}
    clearConditionalRecordingPersistence() {
        this._instance.persistence?.unregister(SESSION_RECORDING_EVENT_TRIGGER_ACTIVATED_SESSION);
        this._instance.persistence?.unregister(SESSION_RECORDING_URL_TRIGGER_ACTIVATED_SESSION);
        this._instance.persistence?.unregister(SESSION_RECORDING_IS_SAMPLED);
        this._instance.persistence?.unregister(SESSION_RECORDING_SAMPLE_RATE);
        this._instance.persistence?.unregister(SESSION_RECORDING_PAST_MINIMUM_DURATION);
    }
    updateActiveTriggers(sessionId) {}
    hasPendingTriggers(sessionId) {
        return this._triggerStatusMatcher?.triggerStatus(sessionId) === TRIGGER_PENDING;
    }
    getPendingTriggerConditions(sessionId) {
        const legs = [
            {
                label: 'URL condition not matched',
                status: this._urlTriggerMatching.triggerStatusNoSideEffects(sessionId)
            },
            {
                label: 'event condition not matched',
                status: this._eventTriggerMatching.triggerStatusNoSideEffects(sessionId)
            },
            {
                label: 'linked flag condition not matched',
                status: this._linkedFlagMatching.triggerStatusNoSideEffects()
            }
        ];
        return legs.filter(({ status })=>status === TRIGGER_PENDING).map(({ label })=>label);
    }
    stop() {
        this._removeEventTriggerCaptureHook?.();
        this._removeEventTriggerCaptureHook = void 0;
        this._eventTriggerMatching.stop();
        this._urlTriggerMatching.stop();
        this._linkedFlagMatching.stop();
    }
}
class V2TriggerGroupStrategy {
    constructor(_instance, _urlTriggerMatching, _reportStarted, _tryAddCustomEvent, _onTriggerActivated){
        this._instance = _instance;
        this._urlTriggerMatching = _urlTriggerMatching;
        this._reportStarted = _reportStarted;
        this._tryAddCustomEvent = _tryAddCustomEvent;
        this._onTriggerActivated = _onTriggerActivated;
        this._triggerGroupMatchers = [];
        this._triggerGroupSamplingResults = new Map();
        this._hasCompletedInitialFlush = false;
    }
    onRemoteConfig(config) {
        if (!config.triggerGroups || 0 === config.triggerGroups.length) return void logger.warn('[V2Strategy] No trigger groups configured');
        this._setupTriggerGroups(config.triggerGroups);
        this._instance.register_for_session({
            [SDK_DEBUG_REPLAY_REMOTE_TRIGGER_MATCHING_CONFIG]: 'v2_trigger_groups',
            [SDK_DEBUG_REPLAY_TRIGGER_GROUPS_COUNT]: config.triggerGroups.length
        });
        this._urlTriggerMatching.onConfig(config);
    }
    getStatus(context) {
        return triggerGroupsMatchSessionRecordingStatus({
            receivedFlags: true,
            isRecordingEnabled: true,
            isSampled: context.isSampled,
            rrwebError: context.rrwebError,
            urlTriggerMatching: context.urlTriggerMatching,
            eventTriggerMatching: context.eventTriggerMatching,
            linkedFlagMatching: context.linkedFlagMatching,
            sessionId: context.sessionId,
            triggerGroupMatchers: this._triggerGroupMatchers,
            triggerGroupSamplingResults: this._triggerGroupSamplingResults,
            minimumDuration: this.getMinimumDuration(context.sessionId)
        });
    }
    getMinimumDuration(sessionId) {
        let lowestDuration = null;
        for (const matcher of this._triggerGroupMatchers){
            const groupStatus = matcher.triggerStatus(sessionId);
            if ('trigger_activated' === groupStatus) {
                const groupDuration = matcher.group.minDurationMs;
                if (isNumber(groupDuration)) {
                    if (isNull(lowestDuration) || groupDuration < lowestDuration) lowestDuration = groupDuration;
                }
            }
        }
        return lowestDuration;
    }
    checkUrlTriggers(sessionId, onPause, onResume, onActivate) {
        this._urlTriggerMatching.checkUrlBlocklist(onPause, onResume);
        for (const matcher of this._triggerGroupMatchers)matcher.checkUrlTriggerConditions(onPause, onResume, (triggerType)=>{
            if (!this._checkGroupLevelProperties(matcher, void 0)) return;
            matcher.activateTrigger(triggerType, sessionId);
            this.updateActiveTriggers(sessionId);
            this._onTriggerActivated(triggerType);
        }, sessionId);
    }
    setupEventTriggerListeners(onEvent, sessionId, onActivate) {
        this._removeEventTriggerCaptureHook = onEvent((event)=>{
            if (this._hasCompletedInitialFlush) {
                logger.info('[SessionRecorder] Stopping trigger checks - initial buffer flushed');
                this._removeEventTriggerCaptureHook?.();
                this._removeEventTriggerCaptureHook = void 0;
                return;
            }
            try {
                for (const matcher of this._triggerGroupMatchers)matcher.checkEventTriggerConditions(event.event, (triggerType)=>{
                    if (!this._checkGroupLevelProperties(matcher, event.properties)) return;
                    const matchedTriggers = (matcher.group.conditions.events || []).filter((t)=>t.name === event.event);
                    const personProperties = this._instance.get_property(STORED_PERSON_PROPERTIES_KEY);
                    const anyMatched = matchedTriggers.some((t)=>!t.properties || 0 === t.properties.length || matchTriggerPropertyFilters(t.properties, event.properties, personProperties));
                    if (!anyMatched) return;
                    matcher.activateTrigger(triggerType, sessionId);
                    this.updateActiveTriggers(sessionId);
                    this._onTriggerActivated(triggerType);
                }, sessionId);
            } catch (e) {
                logger.error('Could not activate event trigger for trigger groups', e);
            }
        });
        return this._removeEventTriggerCaptureHook;
    }
    makeSamplingDecisions(sessionId) {
        for (const matcher of this._triggerGroupMatchers){
            const group = matcher.group;
            const groupId = group.id;
            const sampleRate = group.sampleRate;
            const storageKey = SESSION_RECORDING_TRIGGER_V2_GROUP_SAMPLING_PREFIX + groupId;
            const storedValue = this._instance.get_property(storageKey);
            let storedDecision = null;
            let sessionChanged = false;
            let sampleRateChanged = false;
            let sampledInWithoutStoredRate = false;
            if (isObject(storedValue)) {
                const storedSessionId = storedValue.sessionId;
                const storedSampleRate = storedValue.sampleRate;
                const storedSampled = storedValue.sampled;
                sessionChanged = 'string' == typeof storedSessionId && storedSessionId !== sessionId;
                sampleRateChanged = isNumber(storedSampleRate) && storedSampleRate !== sampleRate;
                storedDecision = storedSessionId === sessionId && isNumber(storedSampleRate) && storedSampleRate === sampleRate && isBoolean(storedSampled) ? storedSampled : null;
            } else {
                storedDecision = storedValue === sessionId ? true : null;
                sessionChanged = 'string' == typeof storedValue && storedValue !== sessionId;
                sampledInWithoutStoredRate = storedValue === sessionId;
            }
            const makeDecision = sessionChanged || sampleRateChanged || sampledInWithoutStoredRate || !isBoolean(storedDecision);
            const shouldSample = makeDecision ? sampleOnProperty(sessionId + groupId, sampleRate) : storedDecision;
            if (makeDecision) this._tryAddCustomEvent('triggerGroupSamplingDecisionMade', {
                group_id: groupId,
                group_name: group.name,
                sampleRate: sampleRate,
                isSampled: shouldSample
            });
            this._triggerGroupSamplingResults.set(groupId, shouldSample);
            this._instance.persistence?.register({
                [storageKey]: {
                    sessionId,
                    sampleRate,
                    sampled: shouldSample
                }
            });
        }
        this.updateActiveTriggers(sessionId);
    }
    ensureSamplingDecision(sessionId) {}
    onFlushComplete() {
        this._hasCompletedInitialFlush = true;
    }
    clearConditionalRecordingPersistence() {
        this._instance.persistence?.unregister(SESSION_RECORDING_IS_SAMPLED);
        this._instance.persistence?.unregister(SESSION_RECORDING_SAMPLE_RATE);
        this._instance.persistence?.unregister(SESSION_RECORDING_PAST_MINIMUM_DURATION);
        for (const matcher of this._triggerGroupMatchers){
            const groupId = matcher.group.id;
            this._instance.persistence?.unregister(SESSION_RECORDING_TRIGGER_V2_GROUP_EVENT_PREFIX + groupId);
            this._instance.persistence?.unregister(SESSION_RECORDING_TRIGGER_V2_GROUP_URL_PREFIX + groupId);
            this._instance.persistence?.unregister(SESSION_RECORDING_TRIGGER_V2_GROUP_SAMPLING_PREFIX + groupId);
        }
    }
    updateActiveTriggers(sessionId) {
        const recordingGroups = [];
        for (const matcher of this._triggerGroupMatchers){
            const group = matcher.group;
            const groupId = group.id;
            const triggerStatus = matcher.triggerStatus(sessionId);
            const isMatched = 'trigger_activated' === triggerStatus;
            const isSampled = true === this._triggerGroupSamplingResults.get(groupId);
            if (isMatched) recordingGroups.push({
                id: groupId,
                name: group.name,
                matched: true,
                sampled: isSampled
            });
        }
        this._instance.register_for_session({
            [SDK_DEBUG_REPLAY_MATCHED_RECORDING_TRIGGER_GROUPS]: recordingGroups
        });
    }
    hasPendingTriggers(sessionId) {
        for (const matcher of this._triggerGroupMatchers)if (matcher.triggerStatus(sessionId) === TRIGGER_PENDING) return true;
        return false;
    }
    getPendingTriggerConditions(sessionId) {
        return this._triggerGroupMatchers.flatMap((matcher)=>{
            if (matcher.triggerStatusNoSideEffects(sessionId) !== TRIGGER_PENDING) return [];
            return matcher.getPendingTriggerConditions(sessionId).map((condition)=>`trigger group "${matcher.group.name}": ${condition}`);
        });
    }
    stop() {
        this._removeEventTriggerCaptureHook?.();
        this._removeEventTriggerCaptureHook = void 0;
        this._triggerGroupMatchers.forEach((matcher)=>matcher.stop());
        this._triggerGroupMatchers = [];
        this._triggerGroupSamplingResults.clear();
        this._urlTriggerMatching.stop();
    }
    _checkGroupLevelProperties(matcher, eventProperties) {
        const groupProperties = matcher.group.conditions.properties;
        if (!groupProperties || 0 === groupProperties.length) return true;
        const personProperties = this._instance.get_property(STORED_PERSON_PROPERTIES_KEY);
        return matchTriggerPropertyFilters(groupProperties, eventProperties, personProperties);
    }
    _setupTriggerGroups(groups) {
        this._triggerGroupMatchers.forEach((matcher)=>matcher.stop());
        this._triggerGroupMatchers = [];
        this._triggerGroupSamplingResults.clear();
        for (const group of groups){
            const matcher = new TriggerGroupMatching(this._instance, group, (flag, variant)=>{
                this._reportStarted('linked_flag_matched', {
                    flag,
                    variant,
                    group_id: group.id,
                    group_name: group.name
                });
                this._onTriggerActivated();
            });
            this._triggerGroupMatchers.push(matcher);
        }
    }
}
export { V1RecordingStrategy, V2TriggerGroupStrategy, decodeSamplingDecision, encodeSamplingDecision };
