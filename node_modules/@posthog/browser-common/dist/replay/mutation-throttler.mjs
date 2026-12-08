import { INCREMENTAL_SNAPSHOT_EVENT_TYPE, MUTATION_SOURCE_TYPE, estimateCompressedEventSize } from "./sessionrecording-utils.mjs";
import { BucketedRateLimiter, isNumber } from "@posthog/core";
import { logger } from "../utils/logger.mjs";
const DEFAULT_MUTATION_BYTES_REFILL_RATE = 25600;
const DEFAULT_MUTATION_RESYNC_INTERVAL_MS = 300000;
class MutationThrottler {
    constructor(_rrweb, _options = {}){
        this._rrweb = _rrweb;
        this._options = _options;
        this._loggedTracker = {};
        this._lastByteRefill = Date.now();
        this._lastResyncAt = -1 / 0;
        this._refillByteBudget = ()=>{
            const now = Date.now();
            const elapsedMs = now - this._lastByteRefill;
            if (elapsedMs <= 0) {
                this._lastByteRefill = now;
                return;
            }
            this._byteTokens = Math.min(this._bytesBucketSize, this._byteTokens + elapsedMs / 1000 * this._bytesRefillRate);
            this._lastByteRefill = now;
        };
        this._onNodeRateLimited = (key)=>{
            if (!this._loggedTracker[key]) {
                this._loggedTracker[key] = true;
                const node = this._getNode(key);
                this._options.onBlockedNode?.(key, node);
            }
        };
        this._getNodeOrRelevantParent = (id)=>{
            const node = this._getNode(id);
            if (node?.nodeName !== 'svg' && node instanceof Element) {
                const closestSVG = node.closest('svg');
                if (closestSVG) return [
                    this._rrweb.mirror.getId(closestSVG),
                    closestSVG
                ];
            }
            return [
                id,
                node
            ];
        };
        this._getNode = (id)=>this._rrweb.mirror.getNode(id);
        this._numberOfChanges = (data)=>(data.removes?.length ?? 0) + (data.attributes?.length ?? 0) + (data.texts?.length ?? 0) + (data.adds?.length ?? 0);
        this.throttleMutations = (event)=>{
            if (event.type !== INCREMENTAL_SNAPSHOT_EVENT_TYPE || event.data.source !== MUTATION_SOURCE_TYPE) return event;
            const data = event.data;
            const initialMutationCount = this._numberOfChanges(data);
            if (data.attributes) {
                const beforeCount = data.attributes.length;
                data.attributes = data.attributes.filter((attr)=>{
                    const [nodeId] = this._getNodeOrRelevantParent(attr.id);
                    const isRateLimited = this._rateLimiter.consumeRateLimit(nodeId);
                    if (isRateLimited) return false;
                    return attr;
                });
                const droppedCount = beforeCount - data.attributes.length;
                if (droppedCount > 0) this._options.onDroppedAttributeMutations?.(droppedCount);
            }
            const mutationCount = this._numberOfChanges(data);
            if (0 === mutationCount && initialMutationCount !== mutationCount) return;
            if (this._byteBudgetDisabled) return event;
            this._refillByteBudget();
            const eventBytes = estimateCompressedEventSize(event);
            if (eventBytes > this._byteTokens) {
                this._options.onDroppedOversizedMutation?.(eventBytes);
                this._scheduleResync();
                return;
            }
            this._byteTokens -= eventBytes;
            return event;
        };
        this._scheduleResync = ()=>{
            if (this._resyncTimer) return;
            const delay = Math.max(0, this._resyncIntervalMs - (Date.now() - this._lastResyncAt));
            this._resyncTimer = setTimeout(()=>{
                this._resyncTimer = void 0;
                this._lastResyncAt = Date.now();
                this._options.requestFullSnapshot?.();
            }, delay);
        };
        this._rateLimiter = new BucketedRateLimiter({
            bucketSize: this._options.bucketSize ?? 100,
            refillRate: this._options.refillRate ?? 10,
            refillInterval: 1000,
            _onBucketRateLimited: this._onNodeRateLimited,
            _logger: logger
        });
        this._bytesBucketSize = this._options.bytesBucketSize ?? 0;
        this._bytesRefillRate = this._options.bytesRefillRate ?? DEFAULT_MUTATION_BYTES_REFILL_RATE;
        this._byteBudgetDisabled = !Number.isFinite(this._bytesBucketSize) || this._bytesBucketSize <= 0;
        this._byteTokens = this._bytesBucketSize;
        const resyncIntervalMs = this._options.resyncIntervalMs;
        this._resyncIntervalMs = isNumber(resyncIntervalMs) && Number.isFinite(resyncIntervalMs) && resyncIntervalMs > 0 ? resyncIntervalMs : DEFAULT_MUTATION_RESYNC_INTERVAL_MS;
    }
    reset() {
        this._loggedTracker = {};
        if (this._resyncTimer) {
            clearTimeout(this._resyncTimer);
            this._resyncTimer = void 0;
        }
        this._lastResyncAt = Date.now();
    }
    stop() {
        this._rateLimiter.stop();
        this.reset();
        this._byteTokens = this._bytesBucketSize;
        this._lastByteRefill = Date.now();
        this._lastResyncAt = -1 / 0;
    }
}
export { DEFAULT_MUTATION_BYTES_REFILL_RATE, DEFAULT_MUTATION_RESYNC_INTERVAL_MS, MutationThrottler };
