'use strict';
const assert = require('node:assert/strict');
const LogicValue = require('../js/logic-value.js');
const LogicPropagator = require('../js/logic-propagator.js');
const L = require('../js/logic-presets.js');
require('../js/logic-evaluator.js');

const { Propagator, NetResolver, OscillationDetector, computeSccCriticalPath } = LogicPropagator;

let checks = 0;
function check(name, fn) {
    fn();
    checks++;
    console.log(`PASS: ${name}`);
}

console.log('=================================================================');
console.log('       LOGIC ENGINE UPGRADE — BLACK-BOX VERIFICATION SUITE       ');
console.log('=================================================================\n');

// =========================================================================
// SECTION 1: LogicValue (Value.java parity)
// =========================================================================
console.log('>>> [SECTION 1] LogicValue 5-State Algebra & Multi-Bit Parity');

check('1.1: 5-state singletons, flyweight interning, and NIL', () => {
    assert.equal(LogicValue.NIL.width, 0);
    assert.equal(LogicValue.FALSE.width, 1);
    assert.equal(LogicValue.TRUE.width, 1);
    assert.equal(LogicValue.UNKNOWN.width, 1);
    assert.equal(LogicValue.ERROR.width, 1);

    assert.equal(LogicValue.FALSE.toBinaryString(), '0');
    assert.equal(LogicValue.TRUE.toBinaryString(), '1');
    assert.equal(LogicValue.UNKNOWN.toBinaryString(), 'Z');
    assert.equal(LogicValue.ERROR.toBinaryString(), 'E');
    assert.equal(LogicValue.NIL.toBinaryString(), '-');

    assert.strictEqual(LogicValue.createKnown(1, 0), LogicValue.FALSE);
    assert.strictEqual(LogicValue.createKnown(1, 1), LogicValue.TRUE);
    assert.strictEqual(LogicValue.createUnknown(1), LogicValue.UNKNOWN);
    assert.strictEqual(LogicValue.createError(1), LogicValue.ERROR);
    assert.strictEqual(LogicValue.createKnown(0, 1), LogicValue.NIL);
    assert.strictEqual(LogicValue.createKnown(8, 0xAB), LogicValue.createKnown(8, 0xAB));
});

check('1.2: Normalization priority invariant (E > Z > 0/1) and width masking', () => {
    // Bit 0: error=1, unknown=1, value=1 -> error wins
    // Bit 1: error=0, unknown=1, value=1 -> unknown wins
    // Bit 2: error=0, unknown=0, value=1 -> 1
    // Bit 3: error=0, unknown=0, value=0 -> 0
    // Bits 4..31: masked out for width=4
    const v = LogicValue.fromParts(4, 0b11110001, 0b11110011, 0b11110111);
    assert.equal(v.width, 4);
    assert.equal(v.error, 0b0001);
    assert.equal(v.unknown, 0b0010);
    assert.equal(v.value, 0b0100);
    assert.strictEqual(v.get(0), LogicValue.ERROR);
    assert.strictEqual(v.get(1), LogicValue.UNKNOWN);
    assert.strictEqual(v.get(2), LogicValue.TRUE);
    assert.strictEqual(v.get(3), LogicValue.FALSE);
    assert.equal(v.isError(), true);
    assert.equal(v.isFullyDefined(), false);
    assert.equal(v.toInt(), null);
});

check('1.3: Multi-bit 1..32 bit boundaries & BigInt helpers', () => {
    const v32 = LogicValue.createKnown(32, 0x80000001);
    assert.equal(v32.width, 32);
    assert.equal(v32.isFullyDefined(), true);
    assert.equal(v32.toInt(), 0x80000001);
    assert.equal(v32.toSignedInt(), -2147483647);
    assert.equal(v32.toBigInt(false), 0x80000001n);
    assert.equal(v32.toBigInt(true), -2147483647n);
    assert.equal(v32.formatRadix('hex'), '80000001');

    const fromBig = LogicValue.fromBigInt(32, 0x1DEADBEEFn);
    assert.equal(fromBig.toInt(), 0xDEADBEEF);
    assert.equal(fromBig.formatRadix('hex'), 'deadbeef');

    const v5 = LogicValue.fromBigInt(5, -3n);
    assert.equal(v5.toInt(), 29);
    assert.equal(v5.toSignedInt(), -3);
    assert.equal(v5.toBigInt(true), -3n);
});

check('1.4: combine() and combineLikeWidths() wired & contention algebra', () => {
    assert.strictEqual(LogicValue.FALSE.combine(LogicValue.UNKNOWN), LogicValue.FALSE);
    assert.strictEqual(LogicValue.UNKNOWN.combine(LogicValue.TRUE), LogicValue.TRUE);
    assert.strictEqual(LogicValue.FALSE.combine(LogicValue.FALSE), LogicValue.FALSE);
    assert.strictEqual(LogicValue.TRUE.combine(LogicValue.TRUE), LogicValue.TRUE);
    assert.strictEqual(LogicValue.FALSE.combine(LogicValue.TRUE), LogicValue.ERROR);
    assert.strictEqual(LogicValue.UNKNOWN.combine(LogicValue.ERROR), LogicValue.ERROR);
    assert.strictEqual(LogicValue.NIL.combine(LogicValue.TRUE), LogicValue.TRUE);

    // Multi-bit per-bit resolution: bit0(0+Z=0), bit1(Z+1=1), bit2(0+1=E), bit3(Z+Z=Z)
    const a = LogicValue.fromLogString('Z0Z0', 4);
    const b = LogicValue.fromLogString('Z11Z', 4);
    const combined = LogicValue.combineLikeWidths(4, [a, b]);
    assert.equal(combined.toBinaryString(false), 'ZE10');

    // Empty drivers -> all Z
    assert.equal(LogicValue.combineLikeWidths(4, []).isUnknown(), true);
    // Mismatched widths throw
    assert.throws(() => LogicValue.combineLikeWidths(4, [LogicValue.createKnown(2, 1)]));
});

check('1.5: compatible() asymmetric <DC>/Z pattern matching', () => {
    const pattern = LogicValue.fromLogString('1Z0Z', 4);
    const matchA = LogicValue.fromLogString('1001', 4);
    const matchB = LogicValue.fromLogString('1Z00', 4);
    const mismatch = LogicValue.fromLogString('1111', 4);

    assert.equal(pattern.compatible(matchA), true);
    assert.equal(pattern.compatible(matchB), true);
    assert.equal(pattern.compatible(mismatch), false);
    // Asymmetric: concrete 1001 does NOT match pattern 1Z0Z
    assert.equal(matchA.compatible(pattern), false);
    assert.equal(LogicValue.UNKNOWN.compatible(LogicValue.TRUE), true);
    assert.equal(LogicValue.TRUE.compatible(LogicValue.UNKNOWN), false);
});

check('1.6: Dominant-bit and/or/nand/nor, not, xor (odd vs one-hot)', () => {
    // Dominant bits (Logisim Value.java)
    assert.strictEqual(LogicValue.FALSE.and(LogicValue.UNKNOWN), LogicValue.FALSE);
    assert.strictEqual(LogicValue.FALSE.and(LogicValue.ERROR), LogicValue.FALSE);
    assert.strictEqual(LogicValue.TRUE.and(LogicValue.UNKNOWN), LogicValue.ERROR);
    assert.strictEqual(LogicValue.FALSE.nand(LogicValue.UNKNOWN), LogicValue.TRUE);

    assert.strictEqual(LogicValue.TRUE.or(LogicValue.UNKNOWN), LogicValue.TRUE);
    assert.strictEqual(LogicValue.TRUE.or(LogicValue.ERROR), LogicValue.TRUE);
    assert.strictEqual(LogicValue.FALSE.or(LogicValue.UNKNOWN), LogicValue.ERROR);
    assert.strictEqual(LogicValue.TRUE.nor(LogicValue.UNKNOWN), LogicValue.FALSE);

    assert.strictEqual(LogicValue.UNKNOWN.not(), LogicValue.ERROR);
    assert.strictEqual(LogicValue.ERROR.not(), LogicValue.ERROR);

    // Multi-bit dominant AND/OR
    const vA = LogicValue.fromLogString('01Z1', 4);
    const vB = LogicValue.fromLogString('Z011', 4);
    assert.equal(vA.and(vB).toBinaryString(false), '00E1');
    assert.equal(vA.or(vB).toBinaryString(false), 'E111');

    // XOR odd parity vs one-hot ('one')
    assert.strictEqual(
        LogicValue.xorAll([LogicValue.TRUE, LogicValue.TRUE, LogicValue.TRUE], 'odd'),
        LogicValue.TRUE
    );
    assert.strictEqual(
        LogicValue.xorAll([LogicValue.TRUE, LogicValue.TRUE, LogicValue.TRUE], 'one'),
        LogicValue.FALSE
    );
    assert.strictEqual(
        LogicValue.xorAll([LogicValue.FALSE, LogicValue.TRUE, LogicValue.FALSE], 'one'),
        LogicValue.TRUE
    );
    // Two TRUEs dominate Z in one-hot mode
    assert.strictEqual(
        LogicValue.xorAll([LogicValue.TRUE, LogicValue.TRUE, LogicValue.UNKNOWN], 'one'),
        LogicValue.FALSE
    );
});

check('1.7: controls(), pullEachBitTowards(), extendWidth(), slice(), fromLogString(), formatRadix()', () => {
    // Tri-state control
    assert.strictEqual(LogicValue.FALSE.controls(LogicValue.TRUE), LogicValue.UNKNOWN);
    assert.strictEqual(LogicValue.TRUE.controls(LogicValue.FALSE), LogicValue.FALSE);
    assert.strictEqual(LogicValue.UNKNOWN.controls(LogicValue.TRUE), LogicValue.TRUE);
    assert.strictEqual(LogicValue.ERROR.controls(LogicValue.TRUE), LogicValue.ERROR);

    const busData = LogicValue.fromLogString('1010', 4);
    const busCtrl = LogicValue.fromLogString('1010', 4);
    assert.equal(busCtrl.controls(busData).toBinaryString(false), '1Z1Z');

    // Pull resistor only affects Z bits
    const zBus = LogicValue.fromLogString('1Z0Z', 4);
    assert.equal(zBus.pullEachBitTowards(LogicValue.TRUE).toBinaryString(false), '1101');
    assert.equal(zBus.pullEachBitTowards(LogicValue.FALSE).toBinaryString(false), '1000');
    assert.equal(zBus.pullEachBitTowards(LogicValue.ERROR).toBinaryString(false), '1E0E');

    // Width extension modes
    const neg4 = LogicValue.fromLogString('1010', 4);
    assert.equal(neg4.extendWidth(8, 'zero').toBinaryString(false), '00001010');
    assert.equal(neg4.extendWidth(8, 'one').toBinaryString(false), '11111010');
    assert.equal(neg4.extendWidth(8, 'sign').toBinaryString(false), '11111010');
    assert.equal(LogicValue.createKnown(4, 5).extendWidth(8, 'sign').toBinaryString(false), '00000101');

    // Slice
    const src = LogicValue.fromLogString('11001010', 8);
    assert.equal(src.slice([0, 2, 4, 6]).toBinaryString(false), '1000');
    assert.equal(src.set(0, LogicValue.TRUE).toBinaryString(false), '11001011');

    // fromLogString & formatRadix
    const h = LogicValue.fromLogString('0xA5', 8);
    assert.equal(h.toInt(), 0xA5);
    assert.equal(h.formatRadix('bin'), '10100101');
    assert.equal(h.formatRadix('hex'), 'a5');
    assert.equal(h.formatRadix('oct'), '245');
    assert.equal(h.formatRadix('dec'), '165');
    assert.equal(h.formatRadix('signed'), '-91');
    assert.equal(LogicValue.fromLogString('0o7', 3).toInt(), 7);
    assert.equal(LogicValue.fromLogString('0b1011', 4).toInt(), 11);
    assert.equal(LogicValue.fromLogString('-5', 4).toInt(), 11);
    assert.throws(() => LogicValue.fromLogString('0x1FF', 8));
});

// =========================================================================
// SECTION 2: Propagator & OscillationDetector (Propagator.java parity)
// =========================================================================
console.log('\n>>> [SECTION 2] Propagator & OscillationDetector Parity');

check('2.1: Min-heap ordering by (time, serial) and unit-delay floor (delay >= 1)', () => {
    const order = [];
    const prop = new Propagator({
        onEventApplied(ev) {
            order.push({ target: ev.targetId, time: ev.time, serial: ev.serial, val: ev.value });
        }
    });

    // delay 0 and -5 must be clamped to >= 1
    prop.schedule('root', 'gA', 'out', 1, null, 3);
    prop.schedule('root', 'gB', 'out', 2, null, 0);
    prop.schedule('root', 'gC', 'out', 3, null, -5);
    prop.schedule('root', 'gD', 'out', 4, null, 2);

    const res = prop.propagate();
    assert.equal(res.isOscillating, false);
    assert.deepEqual(order.map(e => e.target), ['gB', 'gC', 'gD', 'gA']);
    assert.deepEqual(order.map(e => e.time), [1, 1, 2, 3]);
    assert.ok(order[0].serial < order[1].serial);
});

check('2.2: simRandomShift jitter breaks symmetric races', () => {
    const timesNoJitter = [];
    const p1 = new Propagator({ simRandomShift: 0, onEventApplied: ev => timesNoJitter.push(ev.time) });
    for (let i = 0; i < 6; i++) p1.schedule('root', `g${i}`, 'out', 1, null, 1);
    p1.propagate();
    assert.ok(timesNoJitter.every(t => t === 1));

    const timesJitter = [];
    const p2 = new Propagator({ simRandomShift: 2, seed: 42, onEventApplied: ev => timesJitter.push(ev.time) });
    for (let i = 0; i < 6; i++) p2.schedule('root', `g${i}`, 'out', 1, null, 1);
    p2.propagate();
    // Base delay 1 << 2 = 4, plus occasional +1 jitter -> timestamps 4 and 5
    assert.ok(timesJitter.every(t => t === 4 || t === 5));
    assert.ok(new Set(timesJitter).size >= 2, 'Jitter should produce distinct timestamps');
});

check('2.3: simLimit oscillation capture (0.75 * simLimit oscPoints + halt)', () => {
    const recordedAtTick = [];
    let state = 0;
    const prop = new Propagator({
        simLimit: 40,
        onEvalComponents(_dirty, _evs, p) {
            state ^= 1;
            recordedAtTick.push(p.getClock());
            p.schedule('root', 'inv1', 'out', state, 'inv1', 1);
        }
    });
    prop.schedule('root', 'inv1', 'out', 1, null, 1);
    const res = prop.propagate();
    assert.equal(res.isOscillating, true);
    assert.equal(prop.isOscillating, true);
    assert.equal(res.iters, 40);
    assert.ok(res.oscPoints.has('root:inv1:out'));
    assert.equal(recordedAtTick.length, 40);

    // Also verify OscillationDetector threshold directly
    const det = new OscillationDetector(40);
    assert.equal(det.logThreshold, 30);
    assert.equal(det.shouldRecord(29), false);
    assert.equal(det.shouldRecord(30), true);
});

check('2.4: step() single-step execution advances exactly one timestamp', () => {
    const prop = new Propagator();
    prop.schedule('root', 'g1', 'out', 1, null, 1);
    prop.schedule('root', 'g1', 'out', 0, null, 1);
    prop.schedule('root', 'g2', 'out', 1, null, 4);

    const s1 = prop.step();
    assert.equal(s1.clock, 1);
    assert.equal(s1.eventsProcessed, 2);
    assert.equal(prop.isPending(), true);

    const s2 = prop.step();
    assert.equal(s2.clock, 4);
    assert.equal(s2.eventsProcessed, 1);
    assert.equal(prop.isPending(), false);
});

check('2.5: computeSccCriticalPath (Tarjan SCC condensation + longest path)', () => {
    // Graph: A(10) -> [B(15) <-> C(20)] -> D(5), and parallel A(10) -> E(8) -> D(5)
    // SCC {B, C} has combined weight 35, so critical path A -> {B,C} -> D = 10 + 35 + 5 = 50
    const weights = { A: 10, B: 15, C: 20, D: 5, E: 8 };
    const res = computeSccCriticalPath(
        ['A', 'B', 'C', 'D', 'E'],
        [['A', 'B'], ['B', 'C'], ['C', 'B'], ['C', 'D'], ['A', 'E'], ['E', 'D']],
        id => weights[id]
    );
    assert.equal(res.hasCycle, true);
    assert.equal(res.criticalDelay, 50);
    assert.equal(res.nodeToScc.get('B'), res.nodeToScc.get('C'));

    // Single isolated node
    const single = computeSccCriticalPath(['U1'], [], () => 15);
    assert.equal(single.hasCycle, false);
    assert.equal(single.criticalDelay, 15);
});

// =========================================================================
// SECTION 3: NetResolver (CircuitWires.java parity)
// =========================================================================
console.log('\n>>> [SECTION 3] NetResolver Splitters, Tunnels, Pulls & Bus Resolution');

check('3.1: SPLITTER bit-slicing & merging via WireThread', () => {
    const nr = new NetResolver();
    nr.addPin('srcBus:out', 4, 'out');
    nr.addPin('sp:in0', 4, 'io');
    nr.addPin('sp:lo', 2, 'io');
    nr.addPin('sp:hi', 2, 'io');
    nr.addPin('sinkLo:in0', 2, 'in');
    nr.addPin('sinkHi:in0', 2, 'in');

    nr.connect('srcBus:out', 'sp:in0');
    nr.connect('sp:lo', 'sinkLo:in0');
    nr.connect('sp:hi', 'sinkHi:in0');
    nr.addSplitter({
        id: 'sp',
        combinedPin: 'sp:in0',
        combinedWidth: 4,
        branches: [
            { pin: 'sp:lo', bits: [0, 1] },
            { pin: 'sp:hi', bits: [2, 3] }
        ]
    });

    // Forward slicing: 0b1101 -> lo=01 (1), hi=11 (3)
    const res1 = nr.resolveNets(new Map([['srcBus:out', LogicValue.createKnown(4, 0b1101)]]));
    assert.equal(res1.widthMismatches.length, 0);
    assert.equal(res1.pinValues.get('sinkLo:in0').toInt(), 0b01);
    assert.equal(res1.pinValues.get('sinkHi:in0').toInt(), 0b11);

    // Reverse merging: branches drive combined bus (srcBus left floating Z)
    const nrMerge = new NetResolver();
    nrMerge.addPin('drvLo:out', 2, 'out');
    nrMerge.addPin('drvHi:out', 2, 'out');
    nrMerge.addPin('sp:in0', 4, 'io');
    nrMerge.addPin('sp:lo', 2, 'io');
    nrMerge.addPin('sp:hi', 2, 'io');
    nrMerge.addPin('sinkBus:in0', 4, 'in');
    nrMerge.connect('drvLo:out', 'sp:lo');
    nrMerge.connect('drvHi:out', 'sp:hi');
    nrMerge.connect('sp:in0', 'sinkBus:in0');
    nrMerge.addSplitter({
        id: 'sp',
        combinedPin: 'sp:in0',
        combinedWidth: 4,
        branches: [
            { pin: 'sp:lo', bits: [0, 1] },
            { pin: 'sp:hi', bits: [2, 3] }
        ]
    });
    const res2 = nrMerge.resolveNets(new Map([
        ['drvLo:out', LogicValue.createKnown(2, 0b10)],
        ['drvHi:out', LogicValue.createKnown(2, 0b01)]
    ]));
    assert.equal(res2.pinValues.get('sinkBus:in0').toInt(), 0b0110);
});

check('3.2: Width-mismatch detection (widthMismatch)', () => {
    const nr = new NetResolver();
    nr.addPin('a:out', 4, 'out');
    nr.addPin('b:in0', 8, 'in');
    nr.connect('a:out', 'b:in0');
    const res = nr.resolveNets(new Map([['a:out', LogicValue.createKnown(4, 5)]]));
    assert.equal(res.widthMismatches.length, 1);
    assert.equal(res.widthMismatches[0].expectedWidth, 4);
    assert.equal(res.widthMismatches[0].actualWidth, 8);
    assert.ok(res.widthMismatches[0].pinKeys.includes('a:out'));
    assert.ok(res.widthMismatches[0].pinKeys.includes('b:in0'));
});

check('3.3: TUNNEL label aliasing, PULL_RESISTOR (up/down/opposing->E), and multi-driver bus', () => {
    const nr = new NetResolver();
    nr.addPin('drv1:out', 1, 'out');
    nr.addPin('t1:io', 1, 'io');
    nr.addPin('t2:io', 1, 'io');
    nr.addPin('sink:in0', 1, 'in');
    nr.connect('drv1:out', 't1:io');
    nr.connectTunnel('DATA_NET', 't1:io');
    nr.connectTunnel('DATA_NET', 't2:io');
    nr.connect('t2:io', 'sink:in0');

    const resT = nr.resolveNets(new Map([['drv1:out', LogicValue.TRUE]]));
    assert.strictEqual(resT.pinValues.get('sink:in0'), LogicValue.TRUE);

    // Pull-up & Pull-down on floating vs driven
    const nrPull = new NetResolver();
    nrPull.addPin('tri:out', 1, 'out');
    nrPull.addPin('pull:io', 1, 'io');
    nrPull.addPin('out:in0', 1, 'in');
    nrPull.connect('tri:out', 'out:in0');
    nrPull.connect('pull:io', 'out:in0');
    nrPull.addPull('pull:io', 'up');

    assert.strictEqual(nrPull.resolveNets(new Map([['tri:out', LogicValue.UNKNOWN]])).pinValues.get('out:in0'), LogicValue.TRUE);
    assert.strictEqual(nrPull.resolveNets(new Map([['tri:out', LogicValue.FALSE]])).pinValues.get('out:in0'), LogicValue.FALSE);

    // Opposing pulls -> ERROR
    nrPull.addPull('pull:io', 'down');
    assert.strictEqual(nrPull.resolveNets(new Map([['tri:out', LogicValue.UNKNOWN]])).pinValues.get('out:in0'), LogicValue.ERROR);

    // Multi-driver bus resolution: 0+Z -> 0, 0+1 -> E
    const nrBus = new NetResolver();
    nrBus.addPin('d1:out', 4, 'out');
    nrBus.addPin('d2:out', 4, 'out');
    nrBus.addPin('bus:in0', 4, 'in');
    nrBus.connect('d1:out', 'bus:in0');
    nrBus.connect('d2:out', 'bus:in0');
    const rBus = nrBus.resolveNets(new Map([
        ['d1:out', LogicValue.fromLogString('0ZZ1', 4)],
        ['d2:out', LogicValue.fromLogString('ZZ00', 4)]
    ]));
    assert.equal(rBus.pinValues.get('bus:in0').toBinaryString(false), '0Z0E');
});

// =========================================================================
// SECTION 4: Logic Gate Lab Engine Upgrades (logic-model + logic-evaluator)
// =========================================================================
console.log('\n>>> [SECTION 4] Logic Gate Lab Engine Upgrades');

check('4.1: Dominant-input resolution AND floating failure semantics', () => {
    // AND(0, Z) -> 0, NAND(0, Z) -> 1, OR(1, Z) -> 1, NOR(1, Z) -> 0
    for (const [type, cVal, expected] of [
        ['AND', 0, 0], ['NAND', 0, 1], ['OR', 1, 1], ['NOR', 1, 0]
    ]) {
        const doc = L.blank();
        const c = L.createConst(cVal, -100, 0);
        const g = L.createGate(type, 0, 0, 2);
        const o = L.createOutput(doc, 100, 0, 'F');
        doc.consts.push(c);
        doc.gates.push(g);
        doc.outputs.push(o);
        L.connectWire(doc, { nodeId: c.id, pin: 'out' }, { nodeId: g.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: g.id, pin: 'out' }, { nodeId: o.id, pin: 'in0' });

        const ev = L.evaluateCircuit(doc);
        const outRes = ev.nodes.get(o.id);
        assert.equal(outRes.valid, true, `${type}(${cVal}, Z) should be valid`);
        assert.equal(outRes.floating, false, `${type}(${cVal}, Z) should not float`);
        assert.equal(outRes.live, expected, `${type}(${cVal}, Z) must equal ${expected}`);
    }

    // AND(1, Z) and NOT(Z) MUST fail with floating: true, live: null
    {
        const doc = L.blank();
        const c1 = L.createConst(1, -100, 0);
        const gAnd = L.createGate('AND', 0, 0, 2);
        const oAnd = L.createOutput(doc, 100, 0, 'F');
        const gNot = L.createGate('NOT', 0, 80, 1);
        const oNot = L.createOutput(doc, 100, 80, 'G');
        doc.consts.push(c1);
        doc.gates.push(gAnd, gNot);
        doc.outputs.push(oAnd, oNot);
        L.connectWire(doc, { nodeId: c1.id, pin: 'out' }, { nodeId: gAnd.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: gAnd.id, pin: 'out' }, { nodeId: oAnd.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: gNot.id, pin: 'out' }, { nodeId: oNot.id, pin: 'in0' });

        const ev = L.evaluateCircuit(doc);
        assert.equal(ev.nodes.get(oAnd.id).valid, false);
        assert.equal(ev.nodes.get(oAnd.id).floating, true);
        assert.equal(ev.nodes.get(oAnd.id).live, null);
        assert.equal(ev.nodes.get(oNot.id).valid, false);
        assert.equal(ev.nodes.get(oNot.id).floating, true);
        assert.equal(ev.nodes.get(oNot.id).live, null);
    }
});

check('4.2: Variable fanIn (5..16), negatedMask bubbles, xorMode one vs odd, outputMode 0Z/Z1', () => {
    // 8-input AND with negatedMask = 0b00000010 (in1 inverted)
    const doc = L.blank();
    const ins = [];
    for (let i = 0; i < 8; i++) {
        const inp = L.createInput(doc, -200, i * 24, null, i === 1 ? 0 : 1);
        doc.inputs.push(inp);
        ins.push(inp);
    }
    const g8 = L.createGate('AND', 0, 0, 8, null, { negatedMask: 0b00000010 });
    const outF = L.createOutput(doc, 150, 0, 'F');
    doc.gates.push(g8);
    doc.outputs.push(outF);
    ins.forEach((inp, idx) => L.connectWire(doc, { nodeId: inp.id, pin: 'out' }, { nodeId: g8.id, pin: `in${idx}` }));
    L.connectWire(doc, { nodeId: g8.id, pin: 'out' }, { nodeId: outF.id, pin: 'in0' });

    assert.equal(L.validateDocument(doc).length, 0);
    assert.equal(L.evaluateCircuit(doc).nodes.get(outF.id).live, 1);
    ins[1].value = 1;
    assert.equal(L.evaluateCircuit(doc).nodes.get(outF.id).live, 0);

    // 16-input OR
    const doc16 = L.blank();
    const g16 = L.createGate('OR', 0, 0, 16);
    const out16 = L.createOutput(doc16, 150, 0, 'F');
    doc16.gates.push(g16);
    doc16.outputs.push(out16);
    for (let i = 0; i < 16; i++) {
        const inp = L.createInput(doc16, -200, i * 24, null, i === 15 ? 1 : 0);
        doc16.inputs.push(inp);
        L.connectWire(doc16, { nodeId: inp.id, pin: 'out' }, { nodeId: g16.id, pin: `in${i}` });
    }
    L.connectWire(doc16, { nodeId: g16.id, pin: 'out' }, { nodeId: out16.id, pin: 'in0' });
    assert.equal(L.validateDocument(doc16).length, 0);
    assert.equal(L.evaluateCircuit(doc16).nodes.get(out16.id).live, 1);

    // xorMode: 'odd' vs 'one'
    const docXor = L.blank();
    const xA = L.createInput(docXor, -100, -24, 'A', 1);
    const xB = L.createInput(docXor, -100, 0, 'B', 1);
    const xC = L.createInput(docXor, -100, 24, 'C', 1);
    const gOdd = L.createGate('XOR', 0, -48, 3);
    const gOne = L.createGate('XOR', 0, 48, 3, null, { xorMode: 'one' });
    const oOdd = L.createOutput(docXor, 150, -48, 'F');
    const oOne = L.createOutput(docXor, 150, 48, 'G');
    docXor.inputs.push(xA, xB, xC);
    docXor.gates.push(gOdd, gOne);
    docXor.outputs.push(oOdd, oOne);
    for (const [idx, inp] of [xA, xB, xC].entries()) {
        L.connectWire(docXor, { nodeId: inp.id, pin: 'out' }, { nodeId: gOdd.id, pin: `in${idx}` });
        L.connectWire(docXor, { nodeId: inp.id, pin: 'out' }, { nodeId: gOne.id, pin: `in${idx}` });
    }
    L.connectWire(docXor, { nodeId: gOdd.id, pin: 'out' }, { nodeId: oOdd.id, pin: 'in0' });
    L.connectWire(docXor, { nodeId: gOne.id, pin: 'out' }, { nodeId: oOne.id, pin: 'in0' });
    const evXor = L.evaluateCircuit(docXor);
    assert.equal(evXor.nodes.get(oOdd.id).live, 1);
    assert.equal(evXor.nodes.get(oOne.id).live, 0);

    // outputMode: '0Z' (open-drain) and 'Z1' (open-source)
    const docOd = L.blank();
    const odIn = L.createInput(docOd, -100, 0, 'A', 1);
    const g0z = L.createGate('BUF', 0, -36, 1, null, { outputMode: '0Z' });
    const gZ1 = L.createGate('BUF', 0, 36, 1, null, { outputMode: 'Z1' });
    const o0z = L.createOutput(docOd, 120, -36, 'F');
    const oZ1 = L.createOutput(docOd, 120, 36, 'G');
    docOd.inputs.push(odIn);
    docOd.gates.push(g0z, gZ1);
    docOd.outputs.push(o0z, oZ1);
    L.connectWire(docOd, { nodeId: odIn.id, pin: 'out' }, { nodeId: g0z.id, pin: 'in0' });
    L.connectWire(docOd, { nodeId: odIn.id, pin: 'out' }, { nodeId: gZ1.id, pin: 'in0' });
    L.connectWire(docOd, { nodeId: g0z.id, pin: 'out' }, { nodeId: o0z.id, pin: 'in0' });
    L.connectWire(docOd, { nodeId: gZ1.id, pin: 'out' }, { nodeId: oZ1.id, pin: 'in0' });

    const evOd1 = L.evaluateCircuit(docOd);
    assert.strictEqual(evOd1.nodes.get(o0z.id).logicValue, LogicValue.UNKNOWN);
    assert.strictEqual(evOd1.nodes.get(oZ1.id).logicValue, LogicValue.TRUE);
    odIn.value = 0;
    const evOd0 = L.evaluateCircuit(docOd);
    assert.strictEqual(evOd0.nodes.get(o0z.id).logicValue, LogicValue.FALSE);
    assert.strictEqual(evOd0.nodes.get(oZ1.id).logicValue, LogicValue.UNKNOWN);
});

check('4.3: CONTROLLED_BUF, CONTROLLED_INV, ODD_PARITY, EVEN_PARITY, PLA', () => {
    const doc = L.blank();
    const dIn = L.createInput(doc, -144, -48, 'A', 1);
    const enIn = L.createInput(doc, -144, 0, 'B', 1);
    const cIn = L.createInput(doc, -144, 48, 'C', 0);
    const dIn2 = L.createInput(doc, -144, 96, 'D', 1);
    doc.inputs.push(dIn, enIn, cIn, dIn2);

    const triBuf = L.createGate('CONTROLLED_BUF', 0, -96);
    const triInv = L.createGate('CONTROLLED_INV', 0, -24);
    const oddP = L.createGate('ODD_PARITY', 0, 48, 3);
    const evenP = L.createGate('EVEN_PARITY', 0, 120, 3);
    const pla = L.createGate('PLA', 0, 216, 4, null, {
        props: {
            inputs: 3,
            outputs: 2,
            rows: [
                { inPattern: '11-', outPattern: '10' },
                { inPattern: '0-1', outPattern: '01' }
            ]
        }
    });
    doc.gates.push(triBuf, triInv, oddP, evenP, pla);

    const oBuf = L.createOutput(doc, 168, -96, 'F');
    const oInv = L.createOutput(doc, 168, -24, 'G');
    const oOdd = L.createOutput(doc, 168, 48, 'H');
    const oEven = L.createOutput(doc, 168, 120, 'Y');
    const oPla0 = L.createOutput(doc, 168, 192, 'Z');
    const oPla1 = L.createOutput(doc, 168, 240, 'W');
    doc.outputs.push(oBuf, oInv, oOdd, oEven, oPla0, oPla1);

    L.connectWire(doc, { nodeId: dIn.id, pin: 'out' }, { nodeId: triBuf.id, pin: 'in0' });
    L.connectWire(doc, { nodeId: enIn.id, pin: 'out' }, { nodeId: triBuf.id, pin: 'in1' });
    L.connectWire(doc, { nodeId: triBuf.id, pin: 'out' }, { nodeId: oBuf.id, pin: 'in0' });

    L.connectWire(doc, { nodeId: dIn.id, pin: 'out' }, { nodeId: triInv.id, pin: 'in0' });
    L.connectWire(doc, { nodeId: enIn.id, pin: 'out' }, { nodeId: triInv.id, pin: 'in1' });
    L.connectWire(doc, { nodeId: triInv.id, pin: 'out' }, { nodeId: oInv.id, pin: 'in0' });

    for (const [idx, inp] of [dIn, enIn, cIn].entries()) {
        L.connectWire(doc, { nodeId: inp.id, pin: 'out' }, { nodeId: oddP.id, pin: `in${idx}` });
        L.connectWire(doc, { nodeId: inp.id, pin: 'out' }, { nodeId: evenP.id, pin: `in${idx}` });
        L.connectWire(doc, { nodeId: inp.id, pin: 'out' }, { nodeId: pla.id, pin: `in${idx}` });
    }
    L.connectWire(doc, { nodeId: oddP.id, pin: 'out' }, { nodeId: oOdd.id, pin: 'in0' });
    L.connectWire(doc, { nodeId: evenP.id, pin: 'out' }, { nodeId: oEven.id, pin: 'in0' });
    L.connectWire(doc, { nodeId: pla.id, pin: 'out' }, { nodeId: oPla0.id, pin: 'in0' });
    L.connectWire(doc, { nodeId: pla.id, pin: 'out1' }, { nodeId: oPla1.id, pin: 'in0' });

    const ev1 = L.evaluateCircuit(doc);
    assert.equal(ev1.nodes.get(oBuf.id).live, 1);
    assert.equal(ev1.nodes.get(oInv.id).live, 0);
    assert.equal(ev1.nodes.get(oOdd.id).live, 0); // two 1s -> even -> oddParity=0
    assert.equal(ev1.nodes.get(oEven.id).live, 1);
    assert.equal(ev1.nodes.get(oPla0.id).live, 1); // 110 matches 11-
    assert.equal(ev1.nodes.get(oPla1.id).live, 0);

    // Disable tri-state -> Z; change C=1, A=0 -> PLA 0-1 matches out1
    enIn.value = 0;
    dIn.value = 0;
    cIn.value = 1;
    const ev2 = L.evaluateCircuit(doc);
    assert.strictEqual(ev2.nodes.get(oBuf.id).logicValue, LogicValue.UNKNOWN);
    assert.strictEqual(ev2.nodes.get(oInv.id).logicValue, LogicValue.UNKNOWN);
    assert.equal(ev2.nodes.get(oPla0.id).live, 0);
    assert.equal(ev2.nodes.get(oPla1.id).live, 1);
});

check('4.4: Multi-bit arithmetic (ADDER_N, SUBTRACTOR_N, MULTIPLIER_N, DIVIDER_N, NEGATOR_N, ABS_N, MINMAX_N, SQRT_N, POW_N)', () => {
    function evalTwoArg(type, aVal, bVal, width = 4, props = {}) {
        const doc = L.blank();
        const inA = L.createInput(doc, -120, -24, 'A', aVal, { width });
        const inB = L.createInput(doc, -120, 24, 'B', bVal, { width });
        const g = L.createGate(type, 0, 0, 2, null, { width, props });
        const out0 = L.createOutput(doc, 120, -24, 'F', { width });
        doc.inputs.push(inA, inB);
        doc.gates.push(g);
        doc.outputs.push(out0);
        L.connectWire(doc, { nodeId: inA.id, pin: 'out' }, { nodeId: g.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: inB.id, pin: 'out' }, { nodeId: g.id, pin: 'in1' });
        L.connectWire(doc, { nodeId: g.id, pin: 'out' }, { nodeId: out0.id, pin: 'in0' });
        const spec = L.getBlockSpec(g, doc);
        let out1 = null;
        if (spec.outputs.length > 1) {
            const w1 = spec.outputs[1].width || width;
            out1 = L.createOutput(doc, 120, 24, 'G', { width: w1 });
            doc.outputs.push(out1);
            L.connectWire(doc, { nodeId: g.id, pin: 'out1' }, { nodeId: out1.id, pin: 'in0' });
        }
        const ev = L.evaluateCircuit(doc);
        return {
            out: ev.nodes.get(out0.id).live,
            out1: out1 ? ev.nodes.get(out1.id).live : null
        };
    }

    function evalOneArg(type, aVal, width = 4, props = {}) {
        const doc = L.blank();
        const inA = L.createInput(doc, -120, 0, 'A', aVal, { width });
        const g = L.createGate(type, 0, 0, 1, null, { width, props });
        const spec = L.getBlockSpec(g, doc);
        const outW = spec.outputs[0].width || width;
        const out0 = L.createOutput(doc, 120, 0, 'F', { width: outW });
        doc.inputs.push(inA);
        doc.gates.push(g);
        doc.outputs.push(out0);
        L.connectWire(doc, { nodeId: inA.id, pin: 'out' }, { nodeId: g.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: g.id, pin: 'out' }, { nodeId: out0.id, pin: 'in0' });
        return L.evaluateCircuit(doc).nodes.get(out0.id).live;
    }

    // ADDER_N: 9 + 10 = 19 -> sum=3, cout=1
    const addRes = evalTwoArg('ADDER_N', 9, 10, 4);
    assert.equal(addRes.out, 3);
    assert.equal(addRes.out1, 1);

    // SUBTRACTOR_N: 3 - 5 -> diff=14 (0xE), bout=1
    const subRes = evalTwoArg('SUBTRACTOR_N', 3, 5, 4);
    assert.equal(subRes.out, 14);
    assert.equal(subRes.out1, 1);

    // MULTIPLIER_N: 7 * 9 = 63 (0x3F) -> lo=0xF, hi=0x3
    const mulRes = evalTwoArg('MULTIPLIER_N', 7, 9, 4);
    assert.equal(mulRes.out, 0xF);
    assert.equal(mulRes.out1, 0x3);

    // DIVIDER_N: 14 / 4 -> q=3, rem=2
    const divRes = evalTwoArg('DIVIDER_N', 14, 4, 4);
    assert.equal(divRes.out, 3);
    assert.equal(divRes.out1, 2);

    // NEGATOR_N & ABS_N: -5 (0b1011 = 11 in 4-bit) -> 5
    assert.equal(evalOneArg('NEGATOR_N', 5, 4), 11);
    assert.equal(evalOneArg('ABS_N', 11, 4), 5);

    // MINMAX_N unsigned & signed
    const mmU = evalTwoArg('MINMAX_N', 14, 3, 4, { signed: false });
    assert.equal(mmU.out, 3);
    assert.equal(mmU.out1, 14);
    const mmS = evalTwoArg('MINMAX_N', 14, 3, 4, { signed: true }); // 14 = -2
    assert.equal(mmS.out, 14);
    assert.equal(mmS.out1, 3);

    // SQRT_N(81) = 9, POW_N(3, 3) mod 16 = 11
    assert.equal(evalOneArg('SQRT_N', 81, 8), 9);
    assert.equal(evalTwoArg('POW_N', 3, 3, 4).out, 11);
});

check('4.5: SHIFTER_N, BIT_ADDER, BIT_FINDER, COMPARATOR_N, BIN2BCD, BCD2SEG, MUX8, DEC38, PRI_ENC83, BIT_SELECTOR', () => {
    // SHIFTER_N (4-bit): lsl, lsr, asr, rol, ror
    for (const [mode, dVal, amt, expected] of [
        ['lsl', 0b0101, 2, 0b0100],
        ['lsr', 0b1010, 1, 0b0101],
        ['asr', 0b1010, 1, 0b1101],
        ['rol', 0b1001, 1, 0b0011],
        ['ror', 0b1001, 1, 0b1100]
    ]) {
        const doc = L.blank();
        const dIn = L.createInput(doc, -120, -24, 'A', dVal, { width: 4 });
        const aIn = L.createInput(doc, -120, 24, 'B', amt, { width: 2 });
        const sh = L.createGate('SHIFTER_N', 0, 0, 2, null, { width: 4, props: { shiftMode: mode } });
        const out = L.createOutput(doc, 120, 0, 'F', { width: 4 });
        doc.inputs.push(dIn, aIn);
        doc.gates.push(sh);
        doc.outputs.push(out);
        L.connectWire(doc, { nodeId: dIn.id, pin: 'out' }, { nodeId: sh.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: aIn.id, pin: 'out' }, { nodeId: sh.id, pin: 'in1' });
        L.connectWire(doc, { nodeId: sh.id, pin: 'out' }, { nodeId: out.id, pin: 'in0' });
        assert.equal(L.evaluateCircuit(doc).nodes.get(out.id).live, expected, `SHIFTER_N ${mode}`);
    }

    // BIT_ADDER (popcount) & BIT_FINDER
    {
        const doc = L.blank();
        const inA = L.createInput(doc, -120, 0, 'A', 0b10110100, { width: 8 });
        const pop = L.createGate('BIT_ADDER', 0, -48, 1, null, { width: 8 });
        const find = L.createGate('BIT_FINDER', 0, 48, 1, null, { width: 8, props: { mode: 'low1' } });
        const oPop = L.createOutput(doc, 120, -48, 'F', { width: 4 });
        const oIdx = L.createOutput(doc, 120, 24, 'G', { width: 3 });
        const oOk = L.createOutput(doc, 120, 72, 'H', { width: 1 });
        doc.inputs.push(inA);
        doc.gates.push(pop, find);
        doc.outputs.push(oPop, oIdx, oOk);
        L.connectWire(doc, { nodeId: inA.id, pin: 'out' }, { nodeId: pop.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: inA.id, pin: 'out' }, { nodeId: find.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: pop.id, pin: 'out' }, { nodeId: oPop.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: find.id, pin: 'out' }, { nodeId: oIdx.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: find.id, pin: 'out1' }, { nodeId: oOk.id, pin: 'in0' });
        const ev = L.evaluateCircuit(doc);
        assert.equal(ev.nodes.get(oPop.id).live, 4);
        assert.equal(ev.nodes.get(oIdx.id).live, 2);
        assert.equal(ev.nodes.get(oOk.id).live, 1);
    }

    // COMPARATOR_N (signed vs unsigned)
    {
        const doc = L.blank();
        const inA = L.createInput(doc, -120, -24, 'A', 0b1111, { width: 4 }); // 15 unsigned, -1 signed
        const inB = L.createInput(doc, -120, 24, 'B', 0b0001, { width: 4 });
        const cmpU = L.createGate('COMPARATOR_N', 0, -48, 2, null, { width: 4, props: { signed: false } });
        const cmpS = L.createGate('COMPARATOR_N', 0, 48, 2, null, { width: 4, props: { signed: true } });
        const oUGt = L.createOutput(doc, 120, -48, 'F');
        const oSLt = L.createOutput(doc, 120, 48, 'G');
        doc.inputs.push(inA, inB);
        doc.gates.push(cmpU, cmpS);
        doc.outputs.push(oUGt, oSLt);
        L.connectWire(doc, { nodeId: inA.id, pin: 'out' }, { nodeId: cmpU.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: inB.id, pin: 'out' }, { nodeId: cmpU.id, pin: 'in1' });
        L.connectWire(doc, { nodeId: cmpU.id, pin: 'out' }, { nodeId: oUGt.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: inA.id, pin: 'out' }, { nodeId: cmpS.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: inB.id, pin: 'out' }, { nodeId: cmpS.id, pin: 'in1' });
        L.connectWire(doc, { nodeId: cmpS.id, pin: 'out2' }, { nodeId: oSLt.id, pin: 'in0' });
        const ev = L.evaluateCircuit(doc);
        assert.equal(ev.nodes.get(oUGt.id).live, 1);
        assert.equal(ev.nodes.get(oSLt.id).live, 1);
    }

    // BIN2BCD & BCD2SEG (1-bit MSI pinouts)
    {
        const doc = L.blank();
        // 13 (0b1101) -> T0=1, ones=3 (0b0011)
        const b3 = L.createConst(1, -180, -48);
        const b2 = L.createConst(1, -180, -16);
        const b1 = L.createConst(0, -180, 16);
        const b0 = L.createConst(1, -180, 48);
        // 8 (0b1000) -> all 7 segments lit (a..g = 1)
        const s3 = L.createConst(1, -180, 160);
        const s2 = L.createConst(0, -180, 192);
        const s1 = L.createConst(0, -180, 224);
        const s0 = L.createConst(0, -180, 256);
        doc.consts.push(b3, b2, b1, b0, s3, s2, s1, s0);

        const b2b = L.createGate('BIN2BCD', 0, 0);
        const b2s = L.createGate('BCD2SEG', 0, 208);
        doc.gates.push(b2b, b2s);

        [b3, b2, b1, b0].forEach((n, i) => L.connectWire(doc, { nodeId: n.id, pin: 'out' }, { nodeId: b2b.id, pin: `in${i}` }));
        [s3, s2, s1, s0].forEach((n, i) => L.connectWire(doc, { nodeId: n.id, pin: 'out' }, { nodeId: b2s.id, pin: `in${i}` }));

        const ev = L.evaluateCircuit(doc);
        const b2bNode = ev.nodes.get(b2b.id);
        assert.equal(b2bNode.pinLives.out, 1);  // T0 = 1
        assert.equal(b2bNode.pinLives.out1, 0); // D3 = 0
        assert.equal(b2bNode.pinLives.out2, 0); // D2 = 0
        assert.equal(b2bNode.pinLives.out3, 1); // D1 = 1
        assert.equal(b2bNode.pinLives.out4, 1); // D0 = 1

        const b2sNode = ev.nodes.get(b2s.id);
        for (let i = 0; i < 7; i++) {
            assert.equal(b2sNode.pinLives[i === 0 ? 'out' : `out${i}`], 1, `'8' lights segment ${i}`);
        }
    }

    // MUX8, DEMUX2, DEMUX8, DEC38, PRI_ENC83, BIT_SELECTOR & Switch exclusion from Truth Table
    {
        const doc = L.blank();
        const d1 = L.createConst(1, -200, 0);
        const d0 = L.createConst(0, -200, 24);
        const sw = L.createSwitch(-200, 72, 1);
        const data8 = L.createInput(doc, -200, 120, 'A', 0b00100000, { width: 8 });
        const selBus = L.createInput(doc, -200, 168, 'B', 5, { width: 3 });
        doc.consts.push(d1, d0, sw);
        doc.inputs.push(data8, selBus);

        const mux8 = L.createGate('MUX8', 0, -96);
        const dec38 = L.createGate('DEC38', 0, 48);
        const enc83 = L.createGate('PRI_ENC83', 0, 240);
        const demux2 = L.createGate('DEMUX2', 240, -96);
        const demux8 = L.createGate('DEMUX8', 240, 120);
        const bsel = L.createGate('BIT_SELECTOR', 0, 420, 2, null, { width: 8 });
        doc.gates.push(mux8, dec38, enc83, demux2, demux8, bsel);

        const oMux = L.createOutput(doc, 180, -96, 'Y0');
        const oDec5 = L.createOutput(doc, 180, 48, 'Y1');
        const oEncV = L.createOutput(doc, 180, 260, 'Y2');
        const oBsel = L.createOutput(doc, 180, 420, 'Y3');
        doc.outputs.push(oMux, oDec5, oEncV, oBsel);

        for (let i = 0; i < 8; i++) {
            L.connectWire(doc, { nodeId: (i === 5 ? d1 : d0).id, pin: 'out' }, { nodeId: mux8.id, pin: `in${i}` });
            L.connectWire(doc, { nodeId: (i === 6 || i === 2 ? d1 : d0).id, pin: 'out' }, { nodeId: enc83.id, pin: `in${i}` });
        }
        // Select = 5 (S2=1, S1=0, S0=1)
        L.connectWire(doc, { nodeId: sw.id, pin: 'out' }, { nodeId: mux8.id, pin: 'in8' });
        L.connectWire(doc, { nodeId: d0.id, pin: 'out' }, { nodeId: mux8.id, pin: 'in9' });
        L.connectWire(doc, { nodeId: d1.id, pin: 'out' }, { nodeId: mux8.id, pin: 'in10' });
        L.connectWire(doc, { nodeId: mux8.id, pin: 'out' }, { nodeId: oMux.id, pin: 'in0' });

        L.connectWire(doc, { nodeId: d1.id, pin: 'out' }, { nodeId: dec38.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: d0.id, pin: 'out' }, { nodeId: dec38.id, pin: 'in1' });
        L.connectWire(doc, { nodeId: d1.id, pin: 'out' }, { nodeId: dec38.id, pin: 'in2' });
        L.connectWire(doc, { nodeId: dec38.id, pin: 'out5' }, { nodeId: oDec5.id, pin: 'in0' });

        L.connectWire(doc, { nodeId: enc83.id, pin: 'out3' }, { nodeId: oEncV.id, pin: 'in0' });

        // DEMUX2: D=1, S=1 -> Y1=1, Y0=0
        L.connectWire(doc, { nodeId: sw.id, pin: 'out' }, { nodeId: demux2.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: d1.id, pin: 'out' }, { nodeId: demux2.id, pin: 'in1' });

        // DEMUX8: D=1, S2=1, S1=0, S0=1 (5) -> Y5=1, others 0
        L.connectWire(doc, { nodeId: sw.id, pin: 'out' }, { nodeId: demux8.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: d1.id, pin: 'out' }, { nodeId: demux8.id, pin: 'in1' });
        L.connectWire(doc, { nodeId: d0.id, pin: 'out' }, { nodeId: demux8.id, pin: 'in2' });
        L.connectWire(doc, { nodeId: d1.id, pin: 'out' }, { nodeId: demux8.id, pin: 'in3' });

        L.connectWire(doc, { nodeId: data8.id, pin: 'out' }, { nodeId: bsel.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: selBus.id, pin: 'out' }, { nodeId: bsel.id, pin: 'in1' });
        L.connectWire(doc, { nodeId: bsel.id, pin: 'out' }, { nodeId: oBsel.id, pin: 'in0' });

        const ev = L.evaluateCircuit(doc);
        assert.equal(ev.nodes.get(oMux.id).live, 1);
        assert.equal(ev.nodes.get(oDec5.id).live, 1);
        assert.equal(ev.nodes.get(enc83.id).pinLives.out, 1);  // Y2=1 (6 = 110)
        assert.equal(ev.nodes.get(enc83.id).pinLives.out1, 1); // Y1=1
        assert.equal(ev.nodes.get(enc83.id).pinLives.out2, 0); // Y0=0
        assert.equal(ev.nodes.get(oEncV.id).live, 1);          // V=1
        assert.equal(ev.nodes.get(demux2.id).pinLives.out, 0);
        assert.equal(ev.nodes.get(demux2.id).pinLives.out1, 1);
        assert.equal(ev.nodes.get(demux8.id).pinLives.out5, 1);
        assert.equal(ev.nodes.get(demux8.id).pinLives.out, 0);
        assert.equal(ev.nodes.get(oBsel.id).live, 1);

        // Verify Switch is strictly excluded from Truth Table variables
        const docSw = L.blank();
        const inA = L.createInput(docSw, -120, -24, 'A', 1);
        const swEn = L.createSwitch(-120, 24, 1);
        const gAnd = L.createGate('AND', 0, 0, 2);
        const outY0 = L.createOutput(docSw, 120, 0, 'Y0');
        docSw.inputs.push(inA);
        docSw.consts.push(swEn);
        docSw.gates.push(gAnd);
        docSw.outputs.push(outY0);
        L.connectWire(docSw, { nodeId: inA.id, pin: 'out' }, { nodeId: gAnd.id, pin: 'in0' });
        L.connectWire(docSw, { nodeId: swEn.id, pin: 'out' }, { nodeId: gAnd.id, pin: 'in1' });
        L.connectWire(docSw, { nodeId: gAnd.id, pin: 'out' }, { nodeId: outY0.id, pin: 'in0' });
        const tt = L.extractTruthTable(docSw, L.evaluateCircuit(docSw));
        assert.deepEqual(tt.vars, ['A'], 'Switch must NOT appear as a variable in Truth Table / K-Map');
        assert.equal(tt.rows.length, 2, 'Truth Table has only 2 rows for single Input A');
        assert.equal(tt.rows[1].outputs.Y0, 1, 'With Switch=1, A=1 -> Y0=1');
        swEn.value = 0;
        const ttOff = L.extractTruthTable(docSw, L.evaluateCircuit(docSw));
        assert.equal(ttOff.rows[1].outputs.Y0, 0, 'With Switch=0, A=1 -> Y0=0');
    }
});

check('4.6: Sequential FFs with PRE\' & trigger modes (rising/falling/high/low)', () => {
    // D_FF with falling edge & PRE'
    const doc = L.blank();
    const inD = L.createInput(doc, -120, -24, 'A', 1);
    const inClk = L.createInput(doc, -120, 24, 'B', 1);
    const dffFall = L.createGate('D_FF', 0, 0, 3, null, { trigger: 'falling' });
    const outQ = L.createOutput(doc, 120, 0, 'F');
    doc.inputs.push(inD, inClk);
    doc.gates.push(dffFall);
    doc.outputs.push(outQ);
    L.connectWire(doc, { nodeId: inD.id, pin: 'out' }, { nodeId: dffFall.id, pin: 'in0' });
    L.connectWire(doc, { nodeId: inClk.id, pin: 'out' }, { nodeId: dffFall.id, pin: 'in1' });
    L.connectWire(doc, { nodeId: dffFall.id, pin: 'out' }, { nodeId: outQ.id, pin: 'in0' });

    // Initial clk=1 -> no falling edge yet
    assert.equal(L.evaluateCircuit(doc).nodes.get(outQ.id).live, 0);
    // Falling edge 1 -> 0 latches D=1
    inClk.value = 0;
    assert.equal(L.evaluateCircuit(doc).nodes.get(outQ.id).live, 1);
    // Rising edge 0 -> 1 does NOT latch D=0
    inD.value = 0;
    inClk.value = 1;
    assert.equal(L.evaluateCircuit(doc).nodes.get(outQ.id).live, 1);

    // Asynchronous PRE' = 0 forces Q=1 on JK_FF / T_FF / SR_FF / D_FF
    for (const ffType of ['D_FF', 'JK_FF', 'T_FF', 'SR_FF']) {
        const d2 = L.blank();
        const c0 = L.createConst(0, -120, 0);
        const ff = L.createGate(ffType, 0, 0, undefined, null, { props: { preN: 0 } });
        const oq = L.createOutput(d2, 120, 0, 'F');
        d2.consts.push(c0);
        d2.gates.push(ff);
        d2.outputs.push(oq);
        const spec = L.BLOCK_SPECS[ffType];
        for (const inp of spec.inputs) {
            if (!inp.optional) L.connectWire(d2, { nodeId: c0.id, pin: 'out' }, { nodeId: ff.id, pin: inp.pin });
        }
        L.connectWire(d2, { nodeId: ff.id, pin: 'out' }, { nodeId: oq.id, pin: 'in0' });
        assert.equal(L.evaluateCircuit(d2).nodes.get(oq.id).live, 1, `${ffType} PRE'=0 must set Q=1`);
    }

    // High-level & Low-level triggers
    const dHigh = L.blank();
    const hD = L.createInput(dHigh, -120, -24, 'A', 1);
    const hClk = L.createInput(dHigh, -120, 24, 'B', 1);
    const hFf = L.createGate('D_FF', 0, 0, 3, null, { trigger: 'high' });
    const hOut = L.createOutput(dHigh, 120, 0, 'F');
    dHigh.inputs.push(hD, hClk);
    dHigh.gates.push(hFf);
    dHigh.outputs.push(hOut);
    L.connectWire(dHigh, { nodeId: hD.id, pin: 'out' }, { nodeId: hFf.id, pin: 'in0' });
    L.connectWire(dHigh, { nodeId: hClk.id, pin: 'out' }, { nodeId: hFf.id, pin: 'in1' });
    L.connectWire(dHigh, { nodeId: hFf.id, pin: 'out' }, { nodeId: hOut.id, pin: 'in0' });
    assert.equal(L.evaluateCircuit(dHigh).nodes.get(hOut.id).live, 1);
    hClk.value = 0;
    hD.value = 0;
    assert.equal(L.evaluateCircuit(dHigh).nodes.get(hOut.id).live, 1); // latched while clk=0
});

check('4.7: REGISTER_N, COUNTER_N, SHIFT_REG_N, RANDOM, RAM, DUAL_RAM, ROM, TRANSMISSION_GATE, POWER_ON_RESET, DO_NOT_CONNECT', () => {
    // REGISTER_N + COUNTER_N + SHIFT_REG_N + RANDOM (8-bit)
    {
        const doc = L.blank();
        const clk = L.createInput(doc, -200, -96, 'A', 0);
        const ld = L.createInput(doc, -200, -48, 'B', 1);
        const up = L.createInput(doc, -200, 0, 'C', 1);
        const si = L.createInput(doc, -200, 48, 'D', 1);
        const dBus = L.createInput(doc, -200, 96, 'E', 0x0E, { width: 4 });
        doc.inputs.push(clk, ld, up, si, dBus);

        const reg = L.createGate('REGISTER_N', 0, -120, 4, null, { width: 4 });
        const cnt = L.createGate('COUNTER_N', 0, 0, 6, null, { width: 4 });
        const sreg = L.createGate('SHIFT_REG_N', 0, 120, 6, null, { width: 4 });
        const rng = L.createGate('RANDOM', 0, 240, 3, null, { width: 8, props: { seed: 0xACE1 } });
        doc.gates.push(reg, cnt, sreg, rng);

        const oReg = L.createOutput(doc, 160, -120, 'F', { width: 4 });
        const oCnt = L.createOutput(doc, 160, -24, 'G', { width: 4 });
        const oOvf = L.createOutput(doc, 160, 24, 'H', { width: 1 });
        const oSreg = L.createOutput(doc, 160, 120, 'Y', { width: 4 });
        const oRng = L.createOutput(doc, 160, 240, 'Z', { width: 8 });
        doc.outputs.push(oReg, oCnt, oOvf, oSreg, oRng);

        L.connectWire(doc, { nodeId: dBus.id, pin: 'out' }, { nodeId: reg.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: clk.id, pin: 'out' }, { nodeId: reg.id, pin: 'in1' });
        L.connectWire(doc, { nodeId: reg.id, pin: 'out' }, { nodeId: oReg.id, pin: 'in0' });

        L.connectWire(doc, { nodeId: clk.id, pin: 'out' }, { nodeId: cnt.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: ld.id, pin: 'out' }, { nodeId: cnt.id, pin: 'in1' });
        L.connectWire(doc, { nodeId: dBus.id, pin: 'out' }, { nodeId: cnt.id, pin: 'in2' });
        L.connectWire(doc, { nodeId: up.id, pin: 'out' }, { nodeId: cnt.id, pin: 'in4' });
        L.connectWire(doc, { nodeId: cnt.id, pin: 'out' }, { nodeId: oCnt.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: cnt.id, pin: 'out1' }, { nodeId: oOvf.id, pin: 'in0' });

        L.connectWire(doc, { nodeId: si.id, pin: 'out' }, { nodeId: sreg.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: clk.id, pin: 'out' }, { nodeId: sreg.id, pin: 'in1' });
        L.connectWire(doc, { nodeId: sreg.id, pin: 'out' }, { nodeId: oSreg.id, pin: 'in0' });

        L.connectWire(doc, { nodeId: clk.id, pin: 'out' }, { nodeId: rng.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: rng.id, pin: 'out' }, { nodeId: oRng.id, pin: 'in0' });

        L.evaluateCircuit(doc); // init clk=0
        clk.value = 1; // rising edge: loads 0x0E into REG & CNT, shifts 1 into SREG, steps RNG
        const ev1 = L.evaluateCircuit(doc);
        assert.equal(ev1.nodes.get(oReg.id).live, 0x0E);
        assert.equal(ev1.nodes.get(oCnt.id).live, 0x0E);
        assert.equal(ev1.nodes.get(oSreg.id).live, 0b0001);
        const rng1 = ev1.nodes.get(oRng.id).live;
        assert.ok(rng1 > 0);

        // Next clock with ld=0 -> counter 0x0E -> 0x0F (OVF=1), then wraps to 0x00
        ld.value = 0;
        clk.value = 0; L.evaluateCircuit(doc);
        clk.value = 1;
        const ev2 = L.evaluateCircuit(doc);
        assert.equal(ev2.nodes.get(oCnt.id).live, 0x0F);
        assert.equal(ev2.nodes.get(oOvf.id).live, 1);
        assert.equal(ev2.nodes.get(oSreg.id).live, 0b0011);
        assert.notEqual(ev2.nodes.get(oRng.id).live, rng1);

        clk.value = 0; L.evaluateCircuit(doc);
        clk.value = 1;
        const ev3 = L.evaluateCircuit(doc);
        assert.equal(ev3.nodes.get(oCnt.id).live, 0x00);
        // Count down from 0 -> wraps to 0x0F
        up.value = 0;
        clk.value = 0; L.evaluateCircuit(doc);
        clk.value = 1;
        assert.equal(L.evaluateCircuit(doc).nodes.get(oCnt.id).live, 0x0F);
    }

    // RAM, DUAL_RAM & ROM read/write + persistence
    {
        const doc = L.blank();
        const addr = L.createInput(doc, -200, -60, 'A', 3, { width: 4 });
        const din = L.createInput(doc, -200, -12, 'B', 0xA5, { width: 8 });
        const we = L.createInput(doc, -200, 36, 'C', 1);
        const clk = L.createInput(doc, -200, 84, 'D', 0);
        doc.inputs.push(addr, din, we, clk);

        const ram = L.createGate('RAM', 0, -96, 7, null, { width: 8, props: { addrBits: 4, dataBits: 8 } });
        const dram = L.createGate('DUAL_RAM', 0, 48, 8, null, { width: 8, props: { addrBits: 4, dataBits: 8 } });
        const rom = L.createGate('ROM', 0, 192, 2, null, { width: 8, props: { addrBits: 4, dataBits: 8, data: [0x11, 0x22, 0x33, 0x44] } });
        doc.gates.push(ram, dram, rom);

        const oRam = L.createOutput(doc, 160, -96, 'F', { width: 8 });
        const oDramB = L.createOutput(doc, 160, 48, 'G', { width: 8 });
        const oRom = L.createOutput(doc, 160, 192, 'H', { width: 8 });
        doc.outputs.push(oRam, oDramB, oRom);

        L.connectWire(doc, { nodeId: addr.id, pin: 'out' }, { nodeId: ram.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: din.id, pin: 'out' }, { nodeId: ram.id, pin: 'in1' });
        L.connectWire(doc, { nodeId: we.id, pin: 'out' }, { nodeId: ram.id, pin: 'in2' });
        L.connectWire(doc, { nodeId: clk.id, pin: 'out' }, { nodeId: ram.id, pin: 'in3' });
        L.connectWire(doc, { nodeId: ram.id, pin: 'out' }, { nodeId: oRam.id, pin: 'in0' });

        // DUAL_RAM: write via Port A, read via Port B
        L.connectWire(doc, { nodeId: addr.id, pin: 'out' }, { nodeId: dram.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: din.id, pin: 'out' }, { nodeId: dram.id, pin: 'in1' });
        L.connectWire(doc, { nodeId: we.id, pin: 'out' }, { nodeId: dram.id, pin: 'in2' });
        L.connectWire(doc, { nodeId: clk.id, pin: 'out' }, { nodeId: dram.id, pin: 'in3' });
        L.connectWire(doc, { nodeId: addr.id, pin: 'out' }, { nodeId: dram.id, pin: 'in4' });
        L.connectWire(doc, { nodeId: dram.id, pin: 'out1' }, { nodeId: oDramB.id, pin: 'in0' });

        L.connectWire(doc, { nodeId: addr.id, pin: 'out' }, { nodeId: rom.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: rom.id, pin: 'out' }, { nodeId: oRom.id, pin: 'in0' });

        L.evaluateCircuit(doc);
        clk.value = 1; // write 0xA5 at addr 3
        const evW = L.evaluateCircuit(doc);
        assert.equal(evW.nodes.get(oRam.id).live, 0xA5);
        assert.equal(evW.nodes.get(oDramB.id).live, 0xA5);
        assert.equal(evW.nodes.get(oRom.id).live, 0x44);

        // Read another addr, then return to addr 3 with WE=0 -> persists 0xA5
        we.value = 0; clk.value = 0; addr.value = 1;
        const evOther = L.evaluateCircuit(doc);
        assert.equal(evOther.nodes.get(oRam.id).live, 0);
        assert.equal(evOther.nodes.get(oRom.id).live, 0x22);

        addr.value = 3;
        const evPersist = L.evaluateCircuit(doc);
        assert.equal(evPersist.nodes.get(oRam.id).live, 0xA5);
        assert.equal(evPersist.nodes.get(oDramB.id).live, 0xA5);
    }

    // TRANSMISSION_GATE, POWER_ON_RESET, DO_NOT_CONNECT
    {
        const doc = L.blank();
        const sigA = L.createInput(doc, -120, -48, 'A', 1);
        const pEn = L.createInput(doc, -120, 0, 'B', 0); // active low
        const nEn = L.createInput(doc, -120, 48, 'C', 1); // active high
        doc.inputs.push(sigA, pEn, nEn);

        const tg = L.createGate('TRANSMISSION_GATE', 0, 0);
        const por = L.createGate('POWER_ON_RESET', 0, 120, 0, null, { props: { durationTicks: 4 } });
        const nc = L.createGate('DO_NOT_CONNECT', 0, 200);
        doc.gates.push(tg, por, nc);

        const oTg = L.createOutput(doc, 120, 0, 'F');
        const oPor = L.createOutput(doc, 120, 120, 'G');
        doc.outputs.push(oTg, oPor);

        L.connectWire(doc, { nodeId: sigA.id, pin: 'out' }, { nodeId: tg.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: pEn.id, pin: 'out' }, { nodeId: tg.id, pin: 'in1' });
        L.connectWire(doc, { nodeId: nEn.id, pin: 'out' }, { nodeId: tg.id, pin: 'in2' });
        L.connectWire(doc, { nodeId: tg.id, pin: 'out' }, { nodeId: oTg.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: por.id, pin: 'out' }, { nodeId: oPor.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: sigA.id, pin: 'out' }, { nodeId: nc.id, pin: 'in0' });

        assert.equal(L.validateDocument(doc).length, 0);
        const e1 = L.evaluateCircuit(doc);
        assert.equal(e1.nodes.get(oTg.id).live, 1);
        assert.equal(e1.nodes.get(oPor.id).live, 1);
        let porFinal = 1;
        for (let step = 0; step < 5; step++) {
            porFinal = L.evaluateCircuit(doc).nodes.get(oPor.id).live;
        }
        assert.equal(porFinal, 0); // POR deasserts after durationTicks elapse

        // Disable transmission gate -> Z
        pEn.value = 1; nEn.value = 0;
        assert.strictEqual(L.evaluateCircuit(doc).nodes.get(oTg.id).logicValue, LogicValue.UNKNOWN);
    }
});

check('4.8: Hierarchical SUBCIRCUIT (nested independent state, propagation, BOM, EXTENDED_PRESETS)', () => {
    // Inner sequential subcircuit: D_FF wrapper (A=D, B=CLK -> F=Q)
    const dffDoc = L.blank();
    const sD = L.createInput(dffDoc, -100, -24, 'A', 0);
    const sClk = L.createInput(dffDoc, -100, 24, 'B', 0);
    const sFf = L.createGate('D_FF', 0, 0);
    const sQ = L.createOutput(dffDoc, 100, 0, 'F');
    dffDoc.inputs.push(sD, sClk);
    dffDoc.gates.push(sFf);
    dffDoc.outputs.push(sQ);
    L.connectWire(dffDoc, { nodeId: sD.id, pin: 'out' }, { nodeId: sFf.id, pin: 'in0' });
    L.connectWire(dffDoc, { nodeId: sClk.id, pin: 'out' }, { nodeId: sFf.id, pin: 'in1' });
    L.connectWire(dffDoc, { nodeId: sFf.id, pin: 'out' }, { nodeId: sQ.id, pin: 'in0' });

    const dffDef = L.createSubcircuitDef('REG_CELL', dffDoc);

    // Outer nested subcircuit: wraps REG_CELL + an AND gate
    const outerDoc = L.blank();
    const oD = L.createInput(outerDoc, -150, -24, 'A', 0);
    const oEn = L.createInput(outerDoc, -150, 24, 'B', 1);
    const oClk = L.createInput(outerDoc, -150, 72, 'C', 0);
    const oAnd = L.createGate('AND', -48, 0, 2);
    outerDoc.inputs.push(oD, oEn, oClk);
    outerDoc.gates.push(oAnd);
    const innerInst = L.addSubcircuitInstance(outerDoc, dffDef, 48, 0);
    outerDoc.gates.push(innerInst);
    const oOut = L.createOutput(outerDoc, 180, 0, 'F');
    outerDoc.outputs.push(oOut);
    L.connectWire(outerDoc, { nodeId: oD.id, pin: 'out' }, { nodeId: oAnd.id, pin: 'in0' });
    L.connectWire(outerDoc, { nodeId: oEn.id, pin: 'out' }, { nodeId: oAnd.id, pin: 'in1' });
    L.connectWire(outerDoc, { nodeId: oAnd.id, pin: 'out' }, { nodeId: innerInst.id, pin: 'in0' });
    L.connectWire(outerDoc, { nodeId: oClk.id, pin: 'out' }, { nodeId: innerInst.id, pin: 'in1' });
    L.connectWire(outerDoc, { nodeId: innerInst.id, pin: 'out' }, { nodeId: oOut.id, pin: 'in0' });

    const outerDef = L.createSubcircuitDef('GATED_REG', outerDoc);

    // Parent doc with TWO independent instances of GATED_REG
    const topDoc = L.blank();
    topDoc.subcircuits = { [dffDef.id]: dffDef, [outerDef.id]: outerDef };
    const pD1 = L.createInput(topDoc, -200, -96, 'A', 1);
    const pEn = L.createInput(topDoc, -200, -48, 'B', 1);
    const pClk1 = L.createInput(topDoc, -200, 0, 'C', 0);
    const pD2 = L.createInput(topDoc, -200, 48, 'D', 0);
    const pClk2 = L.createInput(topDoc, -200, 96, 'E', 0);
    topDoc.inputs.push(pD1, pEn, pClk1, pD2, pClk2);

    const sub1 = L.addSubcircuitInstance(topDoc, outerDef, 0, -48);
    const sub2 = L.addSubcircuitInstance(topDoc, outerDef, 0, 72);
    topDoc.gates.push(sub1, sub2);
    const out1 = L.createOutput(topDoc, 180, -48, 'F');
    const out2 = L.createOutput(topDoc, 180, 72, 'G');
    topDoc.outputs.push(out1, out2);

    L.connectWire(topDoc, { nodeId: pD1.id, pin: 'out' }, { nodeId: sub1.id, pin: 'in0' });
    L.connectWire(topDoc, { nodeId: pEn.id, pin: 'out' }, { nodeId: sub1.id, pin: 'in1' });
    L.connectWire(topDoc, { nodeId: pClk1.id, pin: 'out' }, { nodeId: sub1.id, pin: 'in2' });
    L.connectWire(topDoc, { nodeId: sub1.id, pin: 'out' }, { nodeId: out1.id, pin: 'in0' });

    L.connectWire(topDoc, { nodeId: pD2.id, pin: 'out' }, { nodeId: sub2.id, pin: 'in0' });
    L.connectWire(topDoc, { nodeId: pEn.id, pin: 'out' }, { nodeId: sub2.id, pin: 'in1' });
    L.connectWire(topDoc, { nodeId: pClk2.id, pin: 'out' }, { nodeId: sub2.id, pin: 'in2' });
    L.connectWire(topDoc, { nodeId: sub2.id, pin: 'out' }, { nodeId: out2.id, pin: 'in0' });

    L.evaluateCircuit(topDoc);
    // Clock ONLY sub1 -> out1 becomes 1 while out2 stays 0
    pClk1.value = 1;
    const ev1 = L.evaluateCircuit(topDoc);
    assert.equal(ev1.nodes.get(out1.id).live, 1);
    assert.equal(ev1.nodes.get(out2.id).live, 0);

    // BOM statistics (simple / unique / recursive)
    const bom = L.computeBomStatistics(topDoc);
    assert.equal(bom.simple.gates, 2);
    assert.equal(bom.unique.subcircuits, 1);
    assert.ok(bom.recursive.gates >= 2);
    assert.ok(bom.recursive.transistors > 0);

    // EXTENDED_PRESETS: busAdder4Bit & subcircuitHalfAdder
    assert.ok(L.EXTENDED_PRESETS.busAdder4Bit);
    assert.ok(L.EXTENDED_PRESETS.subcircuitHalfAdder);

    const busDoc = L.makePreset('busAdder4Bit');
    const busEval = L.evaluateCircuit(busDoc);
    const busOut = busDoc.outputs[0];
    assert.equal(busEval.nodes.get(busOut.id).live, (5 + 7) & 0xF);

    const subHalfDoc = L.makePreset('subcircuitHalfAdder');
    const subHalfEval = L.evaluateCircuit(subHalfDoc);
    // Inputs A=1, B=1 -> Carry(F)=1, Sum(G)=0
    const fOut = subHalfDoc.outputs.find(o => o.name === 'F');
    const gOut = subHalfDoc.outputs.find(o => o.name === 'G');
    assert.equal(subHalfEval.nodes.get(fOut.id).live, 1);
    assert.equal(subHalfEval.nodes.get(gOut.id).live, 0);
});

// =========================================================================
// SECTION 5: Challenger Boundary & Regression Probes
// =========================================================================
console.log('\n>>> [SECTION 5] Challenger Boundary & Regression Probes');

check('5.1: LogicValue 32-bit (0xFFFFFFFF / 0x80000000), width=0, malformed fromLogString', () => {
    const max32 = LogicValue.createKnown(32, 0xFFFFFFFF);
    assert.equal(max32.toInt(), 0xFFFFFFFF);
    assert.equal(max32.toSignedInt(), -1);
    assert.equal(max32.toBigInt(false), 0xFFFFFFFFn);
    assert.equal(max32.toBigInt(true), -1n);
    assert.equal(max32.formatRadix('hex'), 'ffffffff');
    assert.equal(max32.formatRadix('dec'), '4294967295');

    const msb32 = LogicValue.createKnown(32, 0x80000000);
    assert.equal(msb32.toInt(), 0x80000000);
    assert.equal(msb32.toSignedInt(), -2147483648);
    assert.equal(msb32.get(31), LogicValue.TRUE);

    assert.equal(LogicValue.fromLogString('0xFFFFFFFF', 32).toInt(), 0xFFFFFFFF);
    assert.equal(LogicValue.fromLogString('-2147483648', 32).toInt(), 0x80000000);
    for (const bad of ['', '0x', '0b', '0xGG', '4294967296', '-2147483649']) {
        assert.throws(() => LogicValue.fromLogString(bad, bad.includes('429') || bad.includes('214') ? 32 : 4));
    }
});

check('5.2: SPLITTER bit-overlap/gap, wide 32-bit slicing, and 0Z/Z1 wired-AND/wired-OR', () => {
    const nrOverlap = new NetResolver();
    nrOverlap.addPin('comb:in0', 4, 'io');
    nrOverlap.addPin('br0:pin', 2, 'io');
    nrOverlap.addPin('br1:pin', 2, 'io');
    nrOverlap.addSplitter({
        id: 'sp1',
        combinedPin: 'comb:in0',
        combinedWidth: 4,
        branches: [
            { pin: 'br0:pin', bits: [0, 1] },
            { pin: 'br1:pin', bits: [1, 2] }
        ]
    });
    const rConflict = nrOverlap.resolveNets(new Map([
        ['br0:pin', LogicValue.fromLogString('10', 2)],
        ['br1:pin', LogicValue.fromLogString('00', 2)]
    ]));
    assert.equal(rConflict.pinValues.get('comb:in0').toBinaryString(false), 'Z0E0');

    // Wired-AND (0Z + pull-up) and Wired-OR (Z1 + pull-down)
    const doc = L.blank();
    const inA = L.createInput(doc, -150, -48, 'A', 1);
    const inB = L.createInput(doc, -150, 0, 'B', 1);
    const g0zA = L.createGate('BUF', -48, -48, 1, null, { outputMode: '0Z' });
    const g0zB = L.createGate('BUF', -48, 0, 1, null, { outputMode: '0Z' });
    const pu = L.createGate('PULL_RESISTOR', 48, -64, 1, null, { props: { direction: 'up' } });
    const outAnd = L.createOutput(doc, 150, -24, 'F');
    const gZ1A = L.createGate('BUF', -48, 72, 1, null, { outputMode: 'Z1' });
    const gZ1B = L.createGate('BUF', -48, 120, 1, null, { outputMode: 'Z1' });
    const pd = L.createGate('PULL_RESISTOR', 48, 144, 1, null, { props: { direction: 'down' } });
    const outOr = L.createOutput(doc, 150, 96, 'G');
    doc.inputs.push(inA, inB);
    doc.gates.push(g0zA, g0zB, pu, gZ1A, gZ1B, pd);
    doc.outputs.push(outAnd, outOr);
    L.connectWire(doc, { nodeId: inA.id, pin: 'out' }, { nodeId: g0zA.id, pin: 'in0' });
    L.connectWire(doc, { nodeId: inB.id, pin: 'out' }, { nodeId: g0zB.id, pin: 'in0' });
    L.connectWire(doc, { nodeId: g0zA.id, pin: 'out' }, { nodeId: outAnd.id, pin: 'in0' });
    L.connectWire(doc, { nodeId: g0zB.id, pin: 'out' }, { nodeId: outAnd.id, pin: 'in0' });
    L.connectWire(doc, { nodeId: pu.id, pin: 'io' }, { nodeId: outAnd.id, pin: 'in0' });
    L.connectWire(doc, { nodeId: inA.id, pin: 'out' }, { nodeId: gZ1A.id, pin: 'in0' });
    L.connectWire(doc, { nodeId: inB.id, pin: 'out' }, { nodeId: gZ1B.id, pin: 'in0' });
    L.connectWire(doc, { nodeId: gZ1A.id, pin: 'out' }, { nodeId: outOr.id, pin: 'in0' });
    L.connectWire(doc, { nodeId: gZ1B.id, pin: 'out' }, { nodeId: outOr.id, pin: 'in0' });
    L.connectWire(doc, { nodeId: pd.id, pin: 'io' }, { nodeId: outOr.id, pin: 'in0' });
    for (const a of [0, 1]) {
        for (const b of [0, 1]) {
            inA.value = a; inB.value = b;
            const ev = L.evaluateCircuit(doc);
            assert.equal(ev.nodes.get(outAnd.id).live, a & b);
            assert.equal(ev.nodes.get(outOr.id).live, a | b);
        }
    }
});

check('5.3: REGRESSION - SPLITTER must propagate updates in evalMode: event', () => {
    const doc = L.blank();
    const inA = L.createInput(doc, -200, 0, 'A', 0b1010, { width: 4 });
    const buf = L.createGate('BUF', -100, 0, 1, null, { width: 4 });
    const sp = L.createGate('SPLITTER', 0, 0, 1, null, {
        width: 4,
        props: {
            width: 4,
            branches: [
                { label: '0..1', bits: [0, 1] },
                { label: '2..3', bits: [2, 3] }
            ]
        }
    });
    const andGate = L.createGate('AND', 80, 48, 2, null, { width: 2 });
    const cAll1 = L.createConst(3, 0, 96, { width: 2 });
    const outHi = L.createOutput(doc, 180, 48, 'G', { width: 2 });
    doc.inputs.push(inA);
    doc.consts.push(cAll1);
    doc.gates.push(buf, sp, andGate);
    doc.outputs.push(outHi);
    L.connectWire(doc, { nodeId: inA.id, pin: 'out' }, { nodeId: buf.id, pin: 'in0' });
    L.connectWire(doc, { nodeId: buf.id, pin: 'out' }, { nodeId: sp.id, pin: 'in0' });
    L.connectWire(doc, { nodeId: sp.id, pin: 'out1' }, { nodeId: andGate.id, pin: 'in0' });
    L.connectWire(doc, { nodeId: cAll1.id, pin: 'out' }, { nodeId: andGate.id, pin: 'in1' });
    L.connectWire(doc, { nodeId: andGate.id, pin: 'out' }, { nodeId: outHi.id, pin: 'in0' });

    const evEvent = L.evaluateCircuit(doc, { evalMode: 'event' });
    assert.equal(evEvent.nodes.get(outHi.id).live, 2, 'Event-driven Propagator must propagate through SPLITTER WireThreads');
});

check('5.4: REGRESSION - SUBCIRCUIT cyclic self-reference guard & nested BOM statistics', () => {
    // 1. Nested BOM through shared topDoc.subcircuits
    const innerDoc = L.blank();
    const iA = L.createInput(innerDoc, -100, -24, 'A', 1);
    const iB = L.createInput(innerDoc, -100, 24, 'B', 1);
    const iAnd = L.createGate('AND', 0, 0, 2);
    const iOut = L.createOutput(innerDoc, 100, 0, 'F');
    innerDoc.inputs.push(iA, iB);
    innerDoc.gates.push(iAnd);
    innerDoc.outputs.push(iOut);
    L.connectWire(innerDoc, { nodeId: iA.id, pin: 'out' }, { nodeId: iAnd.id, pin: 'in0' });
    L.connectWire(innerDoc, { nodeId: iB.id, pin: 'out' }, { nodeId: iAnd.id, pin: 'in1' });
    L.connectWire(innerDoc, { nodeId: iAnd.id, pin: 'out' }, { nodeId: iOut.id, pin: 'in0' });
    const innerDef = L.createSubcircuitDef('INNER', innerDoc);

    const outerDoc = L.blank();
    outerDoc.gates.push(L.createGate('SUBCIRCUIT', 0, 0, 1, null, { subcircuitId: innerDef.id }));
    const outerDef = L.createSubcircuitDef('OUTER', outerDoc);

    const topBomDoc = L.blank();
    topBomDoc.subcircuits = { [innerDef.id]: innerDef, [outerDef.id]: outerDef };
    topBomDoc.gates.push(L.addSubcircuitInstance(topBomDoc, outerDef, 0, 0));
    const bom = L.computeBomStatistics(topBomDoc);
    assert.equal(bom.recursive.byType.AND, 1, 'computeBomStatistics must traverse nested subcircuits via root subcircuits registry');

    // 2. Cyclic self-referential SUBCIRCUIT (A -> A) must terminate quickly via ancestor cycle guard
    const selfDoc = L.blank();
    const sIn = L.createInput(selfDoc, -100, 0, 'A', 1);
    const sOut = L.createOutput(selfDoc, 100, 0, 'F');
    selfDoc.inputs.push(sIn);
    selfDoc.outputs.push(sOut);
    const defSelf = L.createSubcircuitDef('SELF_SUB', selfDoc);
    const selfInst = L.addSubcircuitInstance(defSelf.doc, defSelf, 0, 0);
    defSelf.doc.gates.push(selfInst);
    L.connectWire(defSelf.doc, { nodeId: sIn.id, pin: 'out' }, { nodeId: selfInst.id, pin: 'in0' });
    L.connectWire(defSelf.doc, { nodeId: selfInst.id, pin: 'out' }, { nodeId: sOut.id, pin: 'in0' });

    const topSelf = L.blank();
    topSelf.subcircuits = { [defSelf.id]: defSelf };
    const tIn = L.createInput(topSelf, -100, 0, 'A', 1);
    const tInst = L.addSubcircuitInstance(topSelf, defSelf, 0, 0);
    const tOut = L.createOutput(topSelf, 100, 0, 'F');
    topSelf.inputs.push(tIn);
    topSelf.gates.push(tInst);
    topSelf.outputs.push(tOut);
    L.connectWire(topSelf, { nodeId: tIn.id, pin: 'out' }, { nodeId: tInst.id, pin: 'in0' });
    L.connectWire(topSelf, { nodeId: tInst.id, pin: 'out' }, { nodeId: tOut.id, pin: 'in0' });

    const t0 = Date.now();
    L.evaluateCircuit(topSelf);
    const elapsed = Date.now() - t0;
    assert.ok(elapsed < 500, `Cyclic self-referential SUBCIRCUIT took ${elapsed}ms (needs ancestor cycle guard)`);
});

check('5.5: Interactive Subcircuit Block helpers (blank starter, resize pins, rename, nested HALF_ADD -> FULL_ADD truth table, cycle guard)', () => {
    // 1. Blank starter doc with 2 inputs & 2 outputs
    const haDoc = L.createBlankSubcircuitDoc(2, 2);
    assert.equal(haDoc.inputs.length, 2);
    assert.equal(haDoc.outputs.length, 2);
    assert.deepEqual(L.validateDocument(haDoc), []);

    // Custom pin labels inside subcircuit (A, B -> Sum, Cout)
    haDoc.outputs[0].name = 'Sum';
    haDoc.outputs[1].name = 'Cout';
    const xorG = L.createGate('XOR', 0, -48, 2);
    const andG = L.createGate('AND', 0, 48, 2);
    haDoc.gates.push(xorG, andG);
    L.connectWire(haDoc, { nodeId: haDoc.inputs[0].id, pin: 'out' }, { nodeId: xorG.id, pin: 'in0' });
    L.connectWire(haDoc, { nodeId: haDoc.inputs[1].id, pin: 'out' }, { nodeId: xorG.id, pin: 'in1' });
    L.connectWire(haDoc, { nodeId: haDoc.inputs[0].id, pin: 'out' }, { nodeId: andG.id, pin: 'in0' });
    L.connectWire(haDoc, { nodeId: haDoc.inputs[1].id, pin: 'out' }, { nodeId: andG.id, pin: 'in1' });
    L.connectWire(haDoc, { nodeId: xorG.id, pin: 'out' }, { nodeId: haDoc.outputs[0].id, pin: 'in0' });
    L.connectWire(haDoc, { nodeId: andG.id, pin: 'out' }, { nodeId: haDoc.outputs[1].id, pin: 'in0' });
    const haDef = L.createSubcircuitDef('HALF_ADD', haDoc);

    // 2. Nested FULL_ADD built from TWO instances of HALF_ADD + OR gate (3 inputs, 2 outputs)
    const faDoc = L.createBlankSubcircuitDoc(3, 2);
    faDoc.subcircuits = { [haDef.id]: haDef };
    const ha1 = L.addSubcircuitInstance(faDoc, haDef, -60, -24);
    const ha2 = L.addSubcircuitInstance(faDoc, haDef, 60, -24);
    const orC = L.createGate('OR', 144, 48, 2);
    faDoc.gates.push(ha1, ha2, orC);
    // ha1: A, B -> s1, c1
    L.connectWire(faDoc, { nodeId: faDoc.inputs[0].id, pin: 'out' }, { nodeId: ha1.id, pin: 'in0' });
    L.connectWire(faDoc, { nodeId: faDoc.inputs[1].id, pin: 'out' }, { nodeId: ha1.id, pin: 'in1' });
    // ha2: s1, Cin -> Sum, c2
    L.connectWire(faDoc, { nodeId: ha1.id, pin: 'out' }, { nodeId: ha2.id, pin: 'in0' });
    L.connectWire(faDoc, { nodeId: faDoc.inputs[2].id, pin: 'out' }, { nodeId: ha2.id, pin: 'in1' });
    // Carry out = c1 OR c2
    L.connectWire(faDoc, { nodeId: ha1.id, pin: 'out1' }, { nodeId: orC.id, pin: 'in0' });
    L.connectWire(faDoc, { nodeId: ha2.id, pin: 'out1' }, { nodeId: orC.id, pin: 'in1' });
    L.connectWire(faDoc, { nodeId: ha2.id, pin: 'out' }, { nodeId: faDoc.outputs[0].id, pin: 'in0' });
    L.connectWire(faDoc, { nodeId: orC.id, pin: 'out' }, { nodeId: faDoc.outputs[1].id, pin: 'in0' });
    const faDef = L.createSubcircuitDef('FULL_ADD', faDoc);

    // 3. Top-level circuit instantiating FULL_ADD
    const topDoc = L.blank();
    topDoc.subcircuits = { [haDef.id]: haDef, [faDef.id]: faDef };
    const tA = L.createInput(topDoc, -200, -72, 'A', 0);
    const tB = L.createInput(topDoc, -200, 0, 'B', 0);
    const tC = L.createInput(topDoc, -200, 72, 'C', 0);
    const faInst = L.addSubcircuitInstance(topDoc, faDef, 0, 0);
    const tSum = L.createOutput(topDoc, 200, -36, 'Y0');
    const tCout = L.createOutput(topDoc, 200, 36, 'Y1');
    topDoc.inputs.push(tA, tB, tC);
    topDoc.gates.push(faInst);
    topDoc.outputs.push(tSum, tCout);
    L.connectWire(topDoc, { nodeId: tA.id, pin: 'out' }, { nodeId: faInst.id, pin: 'in0' });
    L.connectWire(topDoc, { nodeId: tB.id, pin: 'out' }, { nodeId: faInst.id, pin: 'in1' });
    L.connectWire(topDoc, { nodeId: tC.id, pin: 'out' }, { nodeId: faInst.id, pin: 'in2' });
    L.connectWire(topDoc, { nodeId: faInst.id, pin: 'out' }, { nodeId: tSum.id, pin: 'in0' });
    L.connectWire(topDoc, { nodeId: faInst.id, pin: 'out1' }, { nodeId: tCout.id, pin: 'in0' });

    // repairDocument MUST preserve all nested multi-pin wires inside FULL_ADD!
    L.repairDocument(topDoc);
    assert.equal(topDoc.subcircuits[faDef.id].doc.wires.length, 8, 'repairDocument must preserve all nested subcircuit wires');
    assert.equal(topDoc.wires.length, 5);

    // Purely combinational nested subcircuit must report hasSequential === false and exact 8-row Truth Table!
    const ev = L.evaluateCircuit(topDoc);
    assert.equal(ev.hasSequential, false, 'Purely combinational subcircuit must not be marked sequential');
    assert.ok(ev.stats.transistors >= 24, `Recursive CMOS transistor count should reflect nested gates, got ${ev.stats.transistors}`);

    const tt = L.extractTruthTable(topDoc, ev);
    assert.equal(tt.rows.length, 8);
    for (const row of tt.rows) {
        const [a, b, c] = row.inputBits;
        const sum = (a + b + c) & 1;
        const cout = (a + b + c) >= 2 ? 1 : 0;
        assert.equal(row.outputs.Y0, sum, `FULL_ADD Sum mismatch for ${a}${b}${c}`);
        assert.equal(row.outputs.Y1, cout, `FULL_ADD Cout mismatch for ${a}${b}${c}`);
    }

    // 4. Cycle detection guard (HALF_ADD cannot contain FULL_ADD because FULL_ADD contains HALF_ADD!)
    assert.equal(L.wouldCreateSubcircuitCycle(topDoc.subcircuits, haDef.id, haDef.id), true);
    assert.equal(L.wouldCreateSubcircuitCycle(topDoc.subcircuits, haDef.id, faDef.id), true);
    assert.equal(L.wouldCreateSubcircuitCycle(topDoc.subcircuits, faDef.id, haDef.id), false);

    // 5. Rename & Resize pins cleanly
    assert.equal(L.renameSubcircuitDef(topDoc, faDef.id, 'FA_1BIT'), true);
    assert.equal(topDoc.subcircuits[faDef.id].name, 'FA_1BIT');
    assert.equal(faInst.label, 'FA_1BIT');
    assert.equal(L.resizeSubcircuitPins(topDoc, faDef.id, 4, 3), true);
    assert.equal(topDoc.subcircuits[faDef.id].doc.inputs.length, 4);
    assert.equal(topDoc.subcircuits[faDef.id].doc.outputs.length, 3);
    assert.equal(L.getBlockSpec(faInst, topDoc).inputs.length, 4);
    assert.equal(L.getBlockSpec(faInst, topDoc).outputs.length, 3);
    assert.equal(L.resizeSubcircuitPins(topDoc, faDef.id, 2, 1), true);
    assert.equal(topDoc.subcircuits[faDef.id].doc.inputs.length, 2);
    assert.equal(topDoc.subcircuits[faDef.id].doc.outputs.length, 1);
    assert.equal(topDoc.wires.length, 3, 'Shrinking subcircuit pins must prune dangling parent wires cleanly');
});

check('5.6: 16 I/O support (A–P inputs, Y0–Y15 outputs, 16x16 Subcircuit & 6-var live-sliced Truth Table)', () => {
    assert.equal(L.MAX_INPUTS, 16);
    assert.equal(L.MAX_OUTPUTS, 16);
    assert.deepEqual(L.INPUT_NAMES, ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M', 'N', 'O', 'P']);
    assert.equal(L.OUTPUT_NAMES[0], 'Y0');
    assert.equal(L.OUTPUT_NAMES[15], 'Y15');

    // 1. 16-input, 16-output Subcircuit block creation & spec
    const sub16Doc = L.createBlankSubcircuitDoc(16, 16);
    assert.equal(sub16Doc.inputs.length, 16);
    assert.equal(sub16Doc.outputs.length, 16);
    assert.deepEqual(L.validateDocument(sub16Doc), []);
    for (let i = 0; i < 16; i++) {
        L.connectWire(sub16Doc, { nodeId: sub16Doc.inputs[i].id, pin: 'out' }, { nodeId: sub16Doc.outputs[i].id, pin: 'in0' });
    }
    const sub16Def = L.createSubcircuitDef('BUS16_BUF', sub16Doc);

    // 2. Top-level 16-in / 16-out circuit instantiating BUS16_BUF
    const doc16 = L.createBlankSubcircuitDoc(16, 16);
    doc16.subcircuits = { [sub16Def.id]: sub16Def };
    const inst16 = L.addSubcircuitInstance(doc16, sub16Def, 0, 0);
    doc16.gates.push(inst16);
    const spec16 = L.getBlockSpec(inst16, doc16);
    assert.equal(spec16.inputs.length, 16);
    assert.equal(spec16.outputs.length, 16);
    for (let i = 0; i < 16; i++) {
        L.connectWire(doc16, { nodeId: doc16.inputs[i].id, pin: 'out' }, { nodeId: inst16.id, pin: `in${i}` });
        L.connectWire(doc16, { nodeId: inst16.id, pin: i === 0 ? 'out' : `out${i}` }, { nodeId: doc16.outputs[i].id, pin: 'in0' });
    }
    doc16.inputs[0].value = 1;  // A = 1
    doc16.inputs[15].value = 1; // P = 1
    const ev16 = L.evaluateCircuit(doc16);
    assert.equal(ev16.nodes.get(doc16.outputs[0].id).live, 1, 'Y0 must reflect input A=1');
    assert.equal(ev16.nodes.get(doc16.outputs[15].id).live, 1, 'Y15 must reflect input P=1');
    assert.equal(ev16.nodes.get(doc16.outputs[7].id).live, 0, 'Y7 must reflect input H=0');

    // 3. Truth table slices cleanly to 64 rows over first 6 vars while holding G..P at live values
    const tt16 = L.extractTruthTable(doc16, ev16, { maxAutoVars: 6 });
    assert.equal(tt16.vars.length, 16);
    assert.equal(tt16.outputs.length, 16);
    assert.equal(tt16.rows.length, 64);
    assert.equal(tt16.rows[0].outputs.Y15, 1, 'Held input P=1 reflects in all 64 slice rows');
});

console.log(`\nSUMMARY: ${checks}/${checks} checks passed in logic-engine-upgrade.test.js`);
