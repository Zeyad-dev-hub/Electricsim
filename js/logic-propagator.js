(function (root) {
    'use strict';

    const LogicValue = typeof module !== 'undefined' && module.exports
        ? require('./logic-value.js')
        : (root.LogicValue || (root.LogicLab && root.LogicLab.LogicValue));

    class EventMinHeap {
        constructor() {
            this._items = [];
        }

        get size() {
            return this._items.length;
        }

        isEmpty() {
            return this._items.length === 0;
        }

        clear() {
            this._items.length = 0;
        }

        peek() {
            return this._items.length > 0 ? this._items[0] : null;
        }

        push(ev) {
            const items = this._items;
            items.push(ev);
            let idx = items.length - 1;
            while (idx > 0) {
                const parent = (idx - 1) >> 1;
                if (EventMinHeap._compare(items[idx], items[parent]) < 0) {
                    const tmp = items[parent];
                    items[parent] = items[idx];
                    items[idx] = tmp;
                    idx = parent;
                } else {
                    break;
                }
            }
        }

        pop() {
            const items = this._items;
            const n = items.length;
            if (n === 0) return null;
            const top = items[0];
            const last = items.pop();
            if (n > 1) {
                items[0] = last;
                let idx = 0;
                const half = (n - 1) >> 1;
                while (idx < half) {
                    let left = (idx << 1) + 1;
                    let right = left + 1;
                    let smallest = left;
                    if (right < items.length && EventMinHeap._compare(items[right], items[left]) < 0) {
                        smallest = right;
                    }
                    if (EventMinHeap._compare(items[smallest], items[idx]) < 0) {
                        const tmp = items[idx];
                        items[idx] = items[smallest];
                        items[smallest] = tmp;
                        idx = smallest;
                    } else {
                        break;
                    }
                }
            }
            return top;
        }

        static _compare(a, b) {
            if (a.time !== b.time) return a.time - b.time;
            return a.serial - b.serial;
        }
    }

    function createXorShift32(seed) {
        let s = (seed | 0) || 0x12345678;
        return function nextInt(bound) {
            s ^= s << 13;
            s ^= s >>> 17;
            s ^= s << 5;
            return ((s >>> 0) % bound) | 0;
        };
    }

    class OscillationDetector {
        constructor(simLimit = 1000) {
            this.simLimit = Math.max(1, simLimit | 0);
            this.logThreshold = Math.floor(0.75 * this.simLimit);
            this.isOscillating = false;
            this.oscPoints = new Set();
        }

        setSimLimit(limit) {
            this.simLimit = Math.max(1, limit | 0);
            this.logThreshold = Math.floor(0.75 * this.simLimit);
        }

        reset() {
            this.isOscillating = false;
            this.oscPoints.clear();
        }

        shouldRecord(iter) {
            return iter >= this.logThreshold;
        }

        recordPoint(stateId, targetId, netOrPinId) {
            const key = `${stateId ?? 'root'}:${targetId ?? ''}:${netOrPinId ?? ''}`;
            this.oscPoints.add(key);
            return key;
        }

        markOscillating() {
            this.isOscillating = true;
        }
    }

    class Propagator {
        constructor(options = {}) {
            this.simLimit = Math.max(1, (options.simLimit != null ? options.simLimit : 1000) | 0);
            this.simRandomShift = Math.max(0, Math.min(3, (options.simRandomShift != null ? options.simRandomShift : 0) | 0));
            this._queue = new EventMinHeap();
            this._clock = 0;
            this._serial = 0;
            this._halfClockCycles = 0;
            this._noiseCount = 0;
            this._rand = createXorShift32(options.seed || 0x5A17C0DE);
            this._detector = new OscillationDetector(this.simLimit);

            this.onEventApplied = typeof options.onEventApplied === 'function' ? options.onEventApplied : null;
            this.onResolveNets = typeof options.onResolveNets === 'function' ? options.onResolveNets : null;
            this.onEvalComponents = typeof options.onEvalComponents === 'function' ? options.onEvalComponents : null;
            this.onClockToggle = typeof options.onClockToggle === 'function' ? options.onClockToggle : null;
        }

        get isOscillating() {
            return this._detector.isOscillating;
        }

        get oscPoints() {
            return this._detector.oscPoints;
        }

        setSimLimit(limit) {
            this.simLimit = Math.max(1, limit | 0);
            this._detector.setSimLimit(this.simLimit);
        }

        setSimRandomShift(shift) {
            this.simRandomShift = Math.max(0, Math.min(3, shift | 0));
        }

        getClock() {
            return this._clock;
        }

        getTickCount() {
            return this._halfClockCycles;
        }

        isPending() {
            return !this._queue.isEmpty();
        }

        schedule(stateId, targetId, pin, value, causeId, delay = 1) {
            let d = Math.floor(Number(delay) || 1);
            if (d < 1) d = 1; // unit-delay floor

            if (this.simRandomShift > 0) {
                d = d << this.simRandomShift;
                const isSubcircuit = causeId && typeof causeId === 'object' && causeId.isSubcircuit;
                if (!isSubcircuit) {
                    if (this._noiseCount > 0) {
                        this._noiseCount--;
                    } else {
                        d += 1;
                        this._noiseCount = this._rand(1 << this.simRandomShift);
                    }
                }
            }

            const ev = {
                time: this._clock + d,
                serial: this._serial++,
                stateId: stateId ?? 'root',
                targetId,
                pin: pin ?? 'out',
                value,
                causeId: causeId ?? null
            };
            this._queue.push(ev);
            return ev;
        }

        toggleClocks() {
            this._halfClockCycles++;
            if (this.onClockToggle) {
                return this.onClockToggle(this._halfClockCycles, this);
            }
            return true;
        }

        reset() {
            this._clock = 0;
            this._serial = 0;
            this._halfClockCycles = 0;
            this._noiseCount = 0;
            this._queue.clear();
            this._detector.reset();
        }

        clear() {
            this._queue.clear();
        }

        _stepInternal(recordOsc) {
            if (this._queue.isEmpty()) {
                return {
                    clock: this._clock,
                    eventsProcessed: 0,
                    isOscillating: this._detector.isOscillating,
                    changedPoints: []
                };
            }

            const nextTime = this._queue.peek().time;
            this._clock = nextTime;

            const eventsAtTick = [];
            const changedPoints = [];
            const dirtyTargets = new Set();

            while (!this._queue.isEmpty() && this._queue.peek().time === this._clock) {
                const ev = this._queue.pop();
                eventsAtTick.push(ev);
                changedPoints.push({
                    stateId: ev.stateId,
                    targetId: ev.targetId,
                    pin: ev.pin,
                    value: ev.value
                });
                if (ev.targetId != null) {
                    dirtyTargets.add(ev.targetId);
                }
                if (recordOsc) {
                    this._detector.recordPoint(ev.stateId, ev.targetId, ev.pin);
                }
                if (this.onEventApplied) {
                    this.onEventApplied(ev, this);
                }
            }

            if (this.onResolveNets) {
                const touched = this.onResolveNets(eventsAtTick, this);
                if (Array.isArray(touched)) {
                    for (let i = 0; i < touched.length; i++) {
                        dirtyTargets.add(touched[i]);
                    }
                }
            }

            if (this.onEvalComponents) {
                this.onEvalComponents(dirtyTargets, eventsAtTick, this);
            }

            return {
                clock: this._clock,
                eventsProcessed: eventsAtTick.length,
                isOscillating: this._detector.isOscillating,
                changedPoints
            };
        }

        step() {
            return this._stepInternal(false);
        }

        propagate() {
            this._detector.reset();
            const oscThreshold = this.simLimit;
            const logThreshold = this._detector.logThreshold;
            let iters = 0;

            while (!this._queue.isEmpty()) {
                if (iters >= oscThreshold) {
                    this._detector.markOscillating();
                    return {
                        clock: this._clock,
                        iters,
                        isOscillating: true,
                        oscPoints: new Set(this._detector.oscPoints)
                    };
                }
                const recordOsc = iters >= logThreshold;
                this._stepInternal(recordOsc);
                iters++;
            }

            this._detector.reset();
            return {
                clock: this._clock,
                iters,
                isOscillating: false,
                oscPoints: new Set()
            };
        }
    }

    class DisjointSet {
        constructor() {
            this.parent = new Map();
            this.rank = new Map();
        }

        makeSet(x) {
            if (!this.parent.has(x)) {
                this.parent.set(x, x);
                this.rank.set(x, 0);
            }
            return x;
        }

        find(x) {
            if (!this.parent.has(x)) {
                this.makeSet(x);
                return x;
            }
            let root = x;
            while (this.parent.get(root) !== root) {
                root = this.parent.get(root);
            }
            let cur = x;
            while (cur !== root) {
                const nxt = this.parent.get(cur);
                this.parent.set(cur, root);
                cur = nxt;
            }
            return root;
        }

        union(a, b) {
            const ra = this.find(a);
            const rb = this.find(b);
            if (ra === rb) return ra;
            const rankA = this.rank.get(ra) || 0;
            const rankB = this.rank.get(rb) || 0;
            if (rankA < rankB) {
                this.parent.set(ra, rb);
                return rb;
            }
            if (rankA > rankB) {
                this.parent.set(rb, ra);
                return ra;
            }
            this.parent.set(rb, ra);
            this.rank.set(ra, rankA + 1);
            return ra;
        }
    }

    class NetResolver {
        constructor() {
            this.reset();
        }

        reset() {
            this._dsu = new DisjointSet();
            this._pins = new Map();       // pinKey -> { pinKey, width, role, meta }
            this._tunnels = new Map();    // label -> Set<pinKey>
            this._pulls = new Map();      // pinKey -> Array<'up'|'down'|'error'>
            this._splitters = [];         // { id, combinedPin, combinedWidth, bitMappings: [{ combinedBit, branchPin, branchBit }] }
            this._compiled = null;
        }

        addPin(pinKey, width = 1, role = 'io', meta = null) {
            this._dsu.makeSet(pinKey);
            const w = width == null ? null : (width | 0);
            this._pins.set(pinKey, {
                pinKey,
                width: w,
                role: role || 'io',
                meta
            });
            this._compiled = null;
            return this;
        }

        connect(pinA, pinB) {
            if (!pinA || !pinB) return this;
            this._dsu.makeSet(pinA);
            this._dsu.makeSet(pinB);
            if (!this._pins.has(pinA)) this.addPin(pinA, null, 'io');
            if (!this._pins.has(pinB)) this.addPin(pinB, null, 'io');
            this._dsu.union(pinA, pinB);
            this._compiled = null;
            return this;
        }

        connectTunnel(label, pinKey) {
            const normLabel = String(label || '').trim();
            if (!normLabel || !pinKey) return this;
            this._dsu.makeSet(pinKey);
            if (!this._pins.has(pinKey)) this.addPin(pinKey, null, 'io');
            let set = this._tunnels.get(normLabel);
            if (!set) {
                set = new Set();
                this._tunnels.set(normLabel, set);
            }
            const first = set.values().next().value;
            set.add(pinKey);
            if (first && first !== pinKey) {
                this._dsu.union(first, pinKey);
            }
            this._compiled = null;
            return this;
        }

        addPull(pinKey, direction) {
            if (!pinKey) return this;
            this._dsu.makeSet(pinKey);
            if (!this._pins.has(pinKey)) this.addPin(pinKey, null, 'io');
            let norm = null;
            if (direction === LogicValue.TRUE || direction === 'up' || direction === 'pullup' || direction === 1 || direction === '1') {
                norm = 'up';
            } else if (direction === LogicValue.FALSE || direction === 'down' || direction === 'pulldown' || direction === 0 || direction === '0') {
                norm = 'down';
            } else if (direction === LogicValue.ERROR || direction === 'error') {
                norm = 'error';
            }
            if (norm) {
                let arr = this._pulls.get(pinKey);
                if (!arr) {
                    arr = [];
                    this._pulls.set(pinKey, arr);
                }
                arr.push(norm);
            }
            this._compiled = null;
            return this;
        }

        /**
         * Registers a SPLITTER mapping.
         * Accepts:
         * {
         *   id,
         *   combinedPin,
         *   combinedWidth,
         *   // Either bitMappings: [{ combinedBit, branchPin, branchBit }]
         *   // OR branches: [{ pin, bits: [0, 1, ...] }] (where bits[branchBit] = combinedBit)
         * }
         */
        addSplitter(splitterDef) {
            if (!splitterDef || !splitterDef.combinedPin) return this;
            const combinedWidth = splitterDef.combinedWidth | 0;
            const mappings = [];
            if (Array.isArray(splitterDef.bitMappings)) {
                for (let i = 0; i < splitterDef.bitMappings.length; i++) {
                    const m = splitterDef.bitMappings[i];
                    mappings.push({
                        combinedBit: m.combinedBit | 0,
                        branchPin: m.branchPin,
                        branchBit: m.branchBit | 0
                    });
                }
            } else if (Array.isArray(splitterDef.branches)) {
                for (let b = 0; b < splitterDef.branches.length; b++) {
                    const br = splitterDef.branches[b];
                    const bits = br.bits || [];
                    for (let j = 0; j < bits.length; j++) {
                        mappings.push({
                            combinedBit: bits[j] | 0,
                            branchPin: br.pin,
                            branchBit: j
                        });
                    }
                }
            }
            this._dsu.makeSet(splitterDef.combinedPin);
            if (!this._pins.has(splitterDef.combinedPin)) {
                this.addPin(splitterDef.combinedPin, combinedWidth > 0 ? combinedWidth : null, 'io');
            }
            for (let i = 0; i < mappings.length; i++) {
                const bp = mappings[i].branchPin;
                this._dsu.makeSet(bp);
                if (!this._pins.has(bp)) this.addPin(bp, null, 'io');
            }
            this._splitters.push({
                id: splitterDef.id || `splitter_${this._splitters.length}`,
                combinedPin: splitterDef.combinedPin,
                combinedWidth,
                bitMappings: mappings
            });
            this._compiled = null;
            return this;
        }

        compile() {
            const bundleMap = new Map(); // rootKey -> bundleObj
            const pinToBundle = new Map();

            for (const [pinKey, info] of this._pins.entries()) {
                const root = this._dsu.find(pinKey);
                let bundle = bundleMap.get(root);
                if (!bundle) {
                    bundle = {
                        netId: root,
                        pinKeys: [],
                        driverPins: [],
                        sinkPins: [],
                        widths: new Set(),
                        width: 1,
                        widthMismatch: null,
                        pullUp: false,
                        pullDown: false,
                        pullError: false,
                        pullVal: LogicValue.UNKNOWN,
                        hasThreadCrossings: false,
                        threads: null
                    };
                    bundleMap.set(root, bundle);
                }
                bundle.pinKeys.push(pinKey);
                if (info.role === 'out' || info.role === 'io') {
                    bundle.driverPins.push(pinKey);
                }
                if (info.role === 'in' || info.role === 'io') {
                    bundle.sinkPins.push(pinKey);
                }
                if (info.width != null && info.width > 0) {
                    bundle.widths.add(info.width);
                }
                pinToBundle.set(pinKey, bundle);
            }

            // Apply pulls to bundles
            for (const [pinKey, dirs] of this._pulls.entries()) {
                const bundle = pinToBundle.get(pinKey);
                if (!bundle) continue;
                for (let i = 0; i < dirs.length; i++) {
                    if (dirs[i] === 'up') bundle.pullUp = true;
                    else if (dirs[i] === 'down') bundle.pullDown = true;
                    else if (dirs[i] === 'error') bundle.pullError = true;
                }
            }

            const widthMismatches = [];
            for (const bundle of bundleMap.values()) {
                if (bundle.pullUp && bundle.pullDown) {
                    bundle.pullUp = false;
                    bundle.pullDown = false;
                    bundle.pullError = true;
                }
                if (bundle.pullError) bundle.pullVal = LogicValue.ERROR;
                else if (bundle.pullUp) bundle.pullVal = LogicValue.TRUE;
                else if (bundle.pullDown) bundle.pullVal = LogicValue.FALSE;
                else bundle.pullVal = LogicValue.UNKNOWN;

                if (bundle.widths.size > 1) {
                    const arr = Array.from(bundle.widths).sort((a, b) => a - b);
                    bundle.width = -1;
                    bundle.widthMismatch = {
                        netId: bundle.netId,
                        expectedWidth: arr[0],
                        actualWidth: arr[arr.length - 1],
                        widths: arr,
                        pinKeys: bundle.pinKeys.slice()
                    };
                    widthMismatches.push(bundle.widthMismatch);
                } else if (bundle.widths.size === 1) {
                    bundle.width = bundle.widths.values().next().value;
                } else {
                    bundle.width = 1;
                }
            }

            // Build WireThread DSU across valid bundles connected by splitters
            const threadDsu = new DisjointSet();
            const threadMeta = new Map(); // threadKey -> { netId, bitIndex }
            const makeThreadKey = (netId, bitIdx) => `${netId}#${bitIdx}`;

            if (this._splitters.length > 0) {
                for (const bundle of bundleMap.values()) {
                    if (bundle.width <= 0) continue;
                    for (let b = 0; b < bundle.width; b++) {
                        const tk = makeThreadKey(bundle.netId, b);
                        threadDsu.makeSet(tk);
                        threadMeta.set(tk, { netId: bundle.netId, bitIndex: b });
                    }
                }

                for (let i = 0; i < this._splitters.length; i++) {
                    const sp = this._splitters[i];
                    const combBundle = pinToBundle.get(sp.combinedPin);
                    if (!combBundle || combBundle.width <= 0) continue;
                    for (let j = 0; j < sp.bitMappings.length; j++) {
                        const m = sp.bitMappings[j];
                        const brBundle = pinToBundle.get(m.branchPin);
                        if (!brBundle || brBundle.width <= 0) continue;
                        if (m.combinedBit < 0 || m.combinedBit >= combBundle.width) continue;
                        if (m.branchBit < 0 || m.branchBit >= brBundle.width) continue;
                        const tkA = makeThreadKey(combBundle.netId, m.combinedBit);
                        const tkB = makeThreadKey(brBundle.netId, m.branchBit);
                        threadDsu.union(tkA, tkB);
                    }
                }
            }

            // Group thread members
            const threadGroups = new Map(); // threadRoot -> { members: [{ netId, bitIndex }], pullUp, pullDown, pullError, pullVal }
            if (this._splitters.length > 0) {
                for (const [tk, meta] of threadMeta.entries()) {
                    const root = threadDsu.find(tk);
                    let grp = threadGroups.get(root);
                    if (!grp) {
                        grp = {
                            id: root,
                            members: [],
                            pullUp: false,
                            pullDown: false,
                            pullError: false,
                            pullVal: LogicValue.UNKNOWN
                        };
                        threadGroups.set(root, grp);
                    }
                    grp.members.push(meta);
                    const bundle = bundleMap.get(meta.netId);
                    if (bundle) {
                        grp.pullUp = grp.pullUp || bundle.pullUp;
                        grp.pullDown = grp.pullDown || bundle.pullDown;
                        grp.pullError = grp.pullError || bundle.pullError;
                    }
                }

                for (const grp of threadGroups.values()) {
                    if (grp.pullUp && grp.pullDown) {
                        grp.pullUp = false;
                        grp.pullDown = false;
                        grp.pullError = true;
                    }
                    if (grp.pullError) grp.pullVal = LogicValue.ERROR;
                    else if (grp.pullUp) grp.pullVal = LogicValue.TRUE;
                    else if (grp.pullDown) grp.pullVal = LogicValue.FALSE;
                    else grp.pullVal = LogicValue.UNKNOWN;

                    if (grp.members.length > 1) {
                        for (let i = 0; i < grp.members.length; i++) {
                            const b = bundleMap.get(grp.members[i].netId);
                            if (b) {
                                b.hasThreadCrossings = true;
                                if (!b.threads) b.threads = new Array(b.width);
                                b.threads[grp.members[i].bitIndex] = grp;
                            }
                        }
                    }
                }
            }

            this._compiled = {
                bundles: bundleMap,
                pinToBundle,
                widthMismatches,
                threadGroups
            };
            return this._compiled;
        }

        _getDrivenValue(drivenValues, pinKey) {
            if (!drivenValues) return null;
            if (drivenValues instanceof Map) return drivenValues.get(pinKey) || null;
            return drivenValues[pinKey] || null;
        }

        resolveNets(drivenValues) {
            const compiled = this._compiled || this.compile();
            const bundleLocalVals = new Map();
            const bundleValues = new Map();
            const pinValues = new Map();

            // Step 1: Combine local drivers for each bundle using LogicValue.combineLikeWidths()
            for (const bundle of compiled.bundles.values()) {
                if (bundle.width <= 0) {
                    bundleLocalVals.set(bundle.netId, LogicValue.NIL);
                    bundleValues.set(bundle.netId, LogicValue.NIL);
                    continue;
                }
                const drivenList = [];
                for (let i = 0; i < bundle.driverPins.length; i++) {
                    const pk = bundle.driverPins[i];
                    const val = this._getDrivenValue(drivenValues, pk);
                    if (val && val !== LogicValue.NIL) {
                        if (val.width === bundle.width) {
                            drivenList.push(val);
                        } else if (val.width === 1 && bundle.width > 1) {
                            // 1-bit constant Z/E broadcast
                            if (val === LogicValue.UNKNOWN) drivenList.push(LogicValue.createUnknown(bundle.width));
                            else if (val === LogicValue.ERROR) drivenList.push(LogicValue.createError(bundle.width));
                            else drivenList.push(val.extendWidth(bundle.width, 'zero'));
                        } else {
                            drivenList.push(LogicValue.createError(bundle.width));
                        }
                    }
                }
                const localVal = LogicValue.combineLikeWidths(bundle.width, drivenList);
                bundleLocalVals.set(bundle.netId, localVal);

                if (!bundle.hasThreadCrossings) {
                    const resolved = bundle.pullVal !== LogicValue.UNKNOWN
                        ? localVal.pullEachBitTowards(bundle.pullVal)
                        : localVal;
                    bundleValues.set(bundle.netId, resolved);
                }
            }

            // Step 2: Resolve cross-bundle WireThreads (splitters)
            const threadResolvedVal = new Map();
            for (const bundle of compiled.bundles.values()) {
                if (bundle.width <= 0 || !bundle.hasThreadCrossings) continue;
                const bits = new Array(bundle.width);
                const localVal = bundleLocalVals.get(bundle.netId);
                for (let b = 0; b < bundle.width; b++) {
                    const grp = bundle.threads && bundle.threads[b];
                    if (!grp) {
                        let bitVal = localVal.get(b);
                        if (bitVal === LogicValue.UNKNOWN && bundle.pullVal !== LogicValue.UNKNOWN) {
                            bitVal = bundle.pullVal;
                        }
                        bits[b] = bitVal;
                    } else {
                        let tv = threadResolvedVal.get(grp.id);
                        if (!tv) {
                            tv = LogicValue.UNKNOWN;
                            for (let m = 0; m < grp.members.length; m++) {
                                const mem = grp.members[m];
                                const mVal = bundleLocalVals.get(mem.netId);
                                if (mVal && mVal !== LogicValue.NIL) {
                                    tv = tv.combine(mVal.get(mem.bitIndex));
                                }
                            }
                            if (tv === LogicValue.UNKNOWN && grp.pullVal !== LogicValue.UNKNOWN) {
                                tv = grp.pullVal;
                            }
                            threadResolvedVal.set(grp.id, tv);
                        }
                        bits[b] = tv;
                    }
                }
                bundleValues.set(bundle.netId, LogicValue.fromBits(bits));
            }

            // Step 3: Map resolved values back to every pin
            for (const [pinKey, bundle] of compiled.pinToBundle.entries()) {
                pinValues.set(pinKey, bundleValues.get(bundle.netId) || LogicValue.NIL);
            }

            return {
                bundleValues,
                pinValues,
                widthMismatches: compiled.widthMismatches
            };
        }
    }

    /**
     * Tarjan's SCC condensation + Topological Longest-Path DP.
     * Reusable by both Logic Gate Lab and Logic IC Lab (`tpdNs` critical path).
     *
     * @param {Array} nodes - array of node IDs or node objects
     * @param {Array|Map} edges - array of [u, v] or { from, to }, OR Map<u, Iterable<v>>
     * @param {Function} getWeight - (node) => number (non-negative weight, default 1)
     */
    function computeSccCriticalPath(nodes, edges, getWeight) {
        const nodeList = Array.isArray(nodes) ? nodes : Array.from(nodes || []);
        const adj = new Map();
        for (let i = 0; i < nodeList.length; i++) {
            adj.set(nodeList[i], new Set());
        }

        if (edges instanceof Map) {
            for (const [u, vs] of edges.entries()) {
                if (!adj.has(u)) adj.set(u, new Set());
                if (vs) {
                    for (const v of vs) {
                        if (!adj.has(v)) adj.set(v, new Set());
                        adj.get(u).add(v);
                    }
                }
            }
        } else if (Array.isArray(edges)) {
            for (let i = 0; i < edges.length; i++) {
                const e = edges[i];
                const u = Array.isArray(e) ? e[0] : e.from;
                const v = Array.isArray(e) ? e[1] : e.to;
                if (u === undefined || v === undefined) continue;
                if (!adj.has(u)) adj.set(u, new Set());
                if (!adj.has(v)) adj.set(v, new Set());
                adj.get(u).add(v);
            }
        }

        const allNodes = Array.from(adj.keys());
        if (allNodes.length === 0) {
            return {
                criticalDelay: 0,
                sccs: [],
                nodeToScc: new Map(),
                sccOrder: [],
                dist: [],
                hasCycle: false
            };
        }

        let index = 0;
        const indices = new Map();
        const lowlink = new Map();
        const onStack = new Set();
        const stack = [];
        const sccs = []; // Tarjan pushes SCCs in reverse topological order

        function strongConnect(v) {
            indices.set(v, index);
            lowlink.set(v, index);
            index++;
            stack.push(v);
            onStack.add(v);

            const neighbors = adj.get(v);
            if (neighbors) {
                for (const w of neighbors) {
                    if (!indices.has(w)) {
                        strongConnect(w);
                        lowlink.set(v, Math.min(lowlink.get(v), lowlink.get(w)));
                    } else if (onStack.has(w)) {
                        lowlink.set(v, Math.min(lowlink.get(v), indices.get(w)));
                    }
                }
            }

            if (lowlink.get(v) === indices.get(v)) {
                const component = [];
                while (true) {
                    const w = stack.pop();
                    onStack.delete(w);
                    component.push(w);
                    if (w === v) break;
                }
                sccs.push(component);
            }
        }

        for (let i = 0; i < allNodes.length; i++) {
            const v = allNodes[i];
            if (!indices.has(v)) strongConnect(v);
        }

        // Reverse Tarjan order -> topological order (sources first)
        sccs.reverse();
        const numSccs = sccs.length;
        const nodeToScc = new Map();
        const sccWeight = new Array(numSccs).fill(0);
        let hasCycle = false;

        for (let c = 0; c < numSccs; c++) {
            const comp = sccs[c];
            if (comp.length > 1) hasCycle = true;
            let wSum = 0;
            for (let j = 0; j < comp.length; j++) {
                const node = comp[j];
                nodeToScc.set(node, c);
                const w = typeof getWeight === 'function' ? Number(getWeight(node)) : 1;
                wSum += Number.isFinite(w) ? w : 0;
                if (comp.length === 1 && adj.get(node) && adj.get(node).has(node)) {
                    hasCycle = true;
                }
            }
            sccWeight[c] = wSum;
        }

        // Build condensed DAG predecessors
        const preds = Array.from({ length: numSccs }, () => new Set());
        for (const u of allNodes) {
            const su = nodeToScc.get(u);
            for (const v of adj.get(u)) {
                const sv = nodeToScc.get(v);
                if (su !== sv) {
                    preds[sv].add(su);
                }
            }
        }

        // Longest path DP in topological order
        const dist = new Array(numSccs).fill(0);
        let criticalDelay = 0;
        for (let c = 0; c < numSccs; c++) {
            let maxPred = 0;
            for (const p of preds[c]) {
                if (dist[p] > maxPred) maxPred = dist[p];
            }
            dist[c] = sccWeight[c] + maxPred;
            if (dist[c] > criticalDelay) criticalDelay = dist[c];
        }

        return {
            criticalDelay,
            sccs,
            nodeToScc,
            sccOrder: sccs.map((_, idx) => idx),
            dist,
            hasCycle
        };
    }

    const exported = {
        Propagator,
        NetResolver,
        OscillationDetector,
        computeSccCriticalPath,
        EventMinHeap,
        DisjointSet
    };

    root.LogicPropagator = exported;
    if (root.LogicLab) {
        root.LogicLab.Propagator = Propagator;
        root.LogicLab.NetResolver = NetResolver;
        root.LogicLab.OscillationDetector = OscillationDetector;
        root.LogicLab.computeSccCriticalPath = computeSccCriticalPath;
    }

    if (typeof module !== 'undefined' && module.exports) {
        module.exports = exported;
    }
})(typeof window !== 'undefined' ? window : globalThis);
