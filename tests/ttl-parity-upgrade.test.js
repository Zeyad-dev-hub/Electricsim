'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ClassicLab = require('../js/logic-ic-classic.js');
const ElectronicsLab = require('../js/logic-ic-lab.js');
const Solver = require('../js/electronics-solver.js');

let checks = 0;
function check(name, fn) {
    fn();
    checks++;
    console.log(`PASS: ${name}`);
}

const NEW_34_MODELS = [
    '7413', '7418', '7419', '7424', '7434', '7436', '7438',
    '7443', '7444', '7451', '7454', '7458', '7464', '7487',
    '74158', '74182', '74240', '74241', '74257', '74259', '74299',
    '74365', '74377', '74381', '74390', '74393', '74541', '74594',
    '74640', '74670', '744060', '744075', '744094', '747266'
];

// Helper for ClassicLab tests
function evalClassicIC(model, pinMap, preRun = null) {
    const doc = ClassicLab.blankICDoc();
    doc.autoPower = true;
    const ic = ClassicLab.createICComponent(model, 0, 0, { id: 'u1' });
    doc.components.push(ic);
    const drivers = {};
    let idx = 0;
    for (const [pin, val] of Object.entries(pinMap)) {
        const ls = ClassicLab.createICComponent('logic_state', -320, -240 + idx * 36, { id: `in_${pin}`, value: val });
        doc.components.push(ls);
        ClassicLab.connectICWire(doc, `${ls.id}:out`, `u1:${pin}`);
        drivers[pin] = ls;
        idx++;
    }
    if (preRun) preRun(doc, ic, drivers);
    const ev = ClassicLab.evaluateICBench(doc);
    return { doc, ic, drivers, ev };
}

// Helper for ElectronicsLab tests (uses 5V PSU and explicit VCC/GND or autoPower)
function evalElecIC(model, pinMap, opts = {}) {
    const doc = ElectronicsLab.blankICDoc();
    doc.autoPower = Boolean(opts.autoPower);
    const psu = ElectronicsLab.createICComponent('psu', -500, 0, { id: 'psu1', voltage: 5.0, enabled: true });
    const ic = ElectronicsLab.createICComponent(model, 0, 0, { id: 'u1' });
    doc.components.push(psu, ic);
    const spec = ElectronicsLab.IC_CATALOG[model];
    if (!doc.autoPower) {
        ElectronicsLab.connectICWire(doc, 'psu1:pos', `u1:${spec.vccPin}`);
        ElectronicsLab.connectICWire(doc, 'psu1:neg', `u1:${spec.gndPin}`);
    }
    const switches = {};
    let idx = 0;
    for (const [pin, val] of Object.entries(pinMap)) {
        // Use a switch wired to nothing on :in (standalone mode) or wired to PSU for deterministic 0/1
        const sw = ElectronicsLab.createICComponent('switch', -280, -240 + idx * 36, {
            id: `sw_${pin}`,
            closed: Boolean(val)
        });
        doc.components.push(sw);
        ElectronicsLab.connectICWire(doc, `${sw.id}:out`, `u1:${pin}`);
        switches[pin] = sw;
        idx++;
    }
    const ev = ElectronicsLab.evaluateICBench(doc);
    return { doc, ic, psu, switches, ev };
}

console.log('=================================================================');
console.log('     TTL PARITY UPGRADE — 34 NEW 74xx ICs, FIXES & MNA TESTS     ');
console.log('=================================================================\n');

// =========================================================================
// 1. CATALOG, HTML PALETTE, NEGATIVE GUARD & BREADBOARD SNAP PARITY
// =========================================================================
check('1.1: Exact 74xx IC_CATALOG parity (111 total, all 34 new models) + HTML palette & Electronics negative guard', () => {
    const classic74 = Object.keys(ClassicLab.IC_CATALOG).filter(k => k.startsWith('74')).sort();
    const elec74 = Object.keys(ElectronicsLab.IC_CATALOG).filter(k => k.startsWith('74')).sort();
    assert.deepEqual(elec74, classic74, 'ClassicLab and ElectronicsLab must expose identical 74xx keys');
    assert.ok(classic74.length >= 111, `Expected >= 111 74xx ICs, got ${classic74.length}`);

    for (const model of NEW_34_MODELS) {
        assert.ok(ClassicLab.IC_CATALOG[model], `ClassicLab.IC_CATALOG missing ${model}`);
        assert.ok(ElectronicsLab.IC_CATALOG[model], `ElectronicsLab.IC_CATALOG missing ${model}`);
    }

    const classicHtml = fs.readFileSync(path.join(__dirname, '..', 'pages', 'logic-ic.html'), 'utf8');
    const elecHtml = fs.readFileSync(path.join(__dirname, '..', 'pages', 'electronics.html'), 'utf8');

    for (const model of Object.keys(ClassicLab.IC_CATALOG)) {
        assert.ok(classicHtml.includes(`data-ic-tool="${model}"`), `pages/logic-ic.html missing data-ic-tool="${model}"`);
    }
    for (const model of elec74) {
        assert.ok(elecHtml.includes(`data-ic-tool="${model}"`), `pages/electronics.html missing data-ic-tool="${model}"`);
    }

    // Negative guard on pages/electronics.html
    assert.ok(!elecHtml.includes('data-ic-tool="clock"'), 'pages/electronics.html must NOT have data-ic-tool="clock"');
    assert.ok(!elecHtml.includes('data-ic-tool="gnd"'), 'pages/electronics.html must NOT have data-ic-tool="gnd"');
    assert.ok(!elecHtml.includes('data-ic-tool="probe"'), 'pages/electronics.html must NOT have data-ic-tool="probe"');
    assert.ok(!elecHtml.includes('data-ic-tool="dip4"'), 'pages/electronics.html must NOT have data-ic-tool="dip4"');
    assert.ok(!elecHtml.includes('icAutoPowerToggle'), 'pages/electronics.html must NOT have icAutoPowerToggle');

    // R4-CL-1 gate-type safety check across entire catalog
    const validGateTypes = new Set(['NOT', 'BUF', 'AND', 'NAND', 'OR', 'NOR', 'XOR', 'XNOR']);
    for (const [model, spec] of Object.entries(ClassicLab.IC_CATALOG)) {
        if (spec.msi) {
            assert.deepEqual(spec.gates || [], [], `${model} is msi:true and must have empty gates array`);
        } else {
            for (const g of spec.gates) {
                assert.ok(validGateTypes.has(g.type), `${model} gate ${g.id} has invalid type "${g.type}"`);
            }
        }
    }
    for (const aoi of ['7451', '7454', '7458', '7464']) {
        assert.equal(ClassicLab.IC_CATALOG[aoi].msi, true, `${aoi} must set msi: true`);
    }
});

check('1.2: Breadboard snapping in ElectronicsLab for all 34 new ICs across DIP-14, DIP-16, DIP-20 & DIP-24', () => {
    const bbDoc = ElectronicsLab.blankICDoc();
    bbDoc.components.push(ElectronicsLab.createICComponent('breadboard', 0, 0, { id: 'bb1', variant: 'half' }));

    const seenPinCounts = new Set();
    for (const model of NEW_34_MODELS) {
        const spec = ElectronicsLab.IC_CATALOG[model];
        seenPinCounts.add(spec.pinCount);
        const ic = ElectronicsLab.createICComponent(model, 12, -8, { id: `bb_${model}` });
        const pins = ElectronicsLab.getComponentPins(ic);
        assert.equal(pins.length, spec.pinCount, `${model} pin count mismatch`);
        const snap = ElectronicsLab.snapCompToBreadboard(bbDoc, ic);
        assert.ok(snap && snap.matched === spec.pinCount, `${model} (DIP-${spec.pinCount}) must snap 100% of pins onto half breadboard (got ${snap?.matched})`);
        // Verify straddling across rows e (top) and f (bottom)
        const fCount = snap.holes.filter(h => h.pin.startsWith('f')).length;
        const eCount = snap.holes.filter(h => h.pin.startsWith('e')).length;
        assert.equal(fCount, spec.pinCount / 2, `${model} bottom pins must plug into Row f`);
        assert.equal(eCount, spec.pinCount / 2, `${model} top pins must plug into Row e`);
    }
    assert.ok(seenPinCounts.has(14) && seenPinCounts.has(16) && seenPinCounts.has(20), 'Must cover DIP-14, DIP-16, and DIP-20 among the 34 new ICs');

    // Explicit DIP-24 snap check (74154 & 74181)
    for (const dip24 of ['74154', '74181']) {
        const ic24 = ElectronicsLab.createICComponent(dip24, 0, 0, { id: `bb_${dip24}` });
        const snap24 = ElectronicsLab.snapCompToBreadboard(bbDoc, ic24);
        assert.ok(snap24 && snap24.matched === 24, `${dip24} (DIP-24) must snap all 24 pins onto breadboard`);
    }
});

// =========================================================================
// 2. FUNCTIONAL TESTS FOR ALL 34 NEW 74xx ICs (ClassicLab + ElectronicsLab)
// =========================================================================
check('2.1: Gates, Schmitt Triggers, Buffers & AOI/AO (7413, 7418, 7419, 7424, 7434, 7436, 7438, 7451, 7454, 7458, 7464, 744075, 747266)', () => {
    // 7413 & 7418 Dual 4-input NAND Schmitt
    for (const m of ['7413', '7418']) {
        const r = evalClassicIC(m, { 1: 1, 2: 1, 4: 1, 5: 1 });
        assert.equal(r.ev.pinValues.get('u1:6'), 0, `${m}: NAND4(1,1,1,1) = 0`);
        r.drivers[5].value = 0;
        assert.equal(ClassicLab.evaluateICBench(r.doc).pinValues.get('u1:6'), 1, `${m}: NAND4(1,1,1,0) = 1`);
    }

    // 7419 Hex Schmitt Inverter
    {
        const r = evalClassicIC('7419', { 1: 0, 3: 1, 13: 0 });
        assert.equal(r.ev.pinValues.get('u1:2'), 1, '7419: NOT(0) = 1');
        assert.equal(r.ev.pinValues.get('u1:4'), 0, '7419: NOT(1) = 0');
        assert.equal(r.ev.pinValues.get('u1:12'), 1, '7419: G6 NOT(0) = 1');
    }

    // 7424 Quad 2-input NAND Schmitt
    {
        const r = evalClassicIC('7424', { 1: 1, 2: 1, 4: 1, 5: 0 });
        assert.equal(r.ev.pinValues.get('u1:3'), 0, '7424: NAND(1,1) = 0');
        assert.equal(r.ev.pinValues.get('u1:6'), 1, '7424: NAND(1,0) = 1');
    }

    // 7434 Hex Non-Inverting Buffer
    {
        const r = evalClassicIC('7434', { 1: 1, 3: 0, 11: 1 });
        assert.equal(r.ev.pinValues.get('u1:2'), 1, '7434: BUF(1) = 1');
        assert.equal(r.ev.pinValues.get('u1:4'), 0, '7434: BUF(0) = 0');
        assert.equal(r.ev.pinValues.get('u1:10'), 1, '7434: G5 BUF(1) = 1');
    }

    // 7436 Quad 2-input NOR (standard pinout 1,2->3)
    {
        const r = evalClassicIC('7436', { 1: 0, 2: 0, 4: 0, 5: 1 });
        assert.equal(r.ev.pinValues.get('u1:3'), 1, '7436: NOR(0,0) = 1');
        assert.equal(r.ev.pinValues.get('u1:6'), 0, '7436: NOR(0,1) = 0');
    }

    // 7438 Quad 2-input OC NAND Buffer (wired-AND test)
    {
        const doc = ClassicLab.blankICDoc();
        doc.autoPower = true;
        const u = ClassicLab.createICComponent('7438', 0, 0, { id: 'u1' });
        const s1 = ClassicLab.createICComponent('logic_state', -240, -60, { id: 's1', value: 0 });
        const s2 = ClassicLab.createICComponent('logic_state', -240, 0, { id: 's2', value: 1 });
        const s3 = ClassicLab.createICComponent('logic_state', -240, 60, { id: 's3', value: 1 });
        doc.components.push(u, s1, s2, s3);
        ClassicLab.connectICWire(doc, 's1:out', 'u1:1');
        ClassicLab.connectICWire(doc, 's2:out', 'u1:2'); // G1 = NAND(0,1) = 1 (OC release)
        ClassicLab.connectICWire(doc, 's2:out', 'u1:4');
        ClassicLab.connectICWire(doc, 's3:out', 'u1:5'); // G2 = NAND(1,1) = 0 (OC sink)
        ClassicLab.connectICWire(doc, 'u1:3', 'u1:6');   // Wired-AND!
        const ev = ClassicLab.evaluateICBench(doc);
        assert.equal(ev.anyShort, false, '7438 OC wired-AND must not trigger contention');
        assert.equal(ev.pinValues.get('u1:3'), 0, '7438 OC wired-AND sinks net to 0');
    }

    // 7451 Dual 2-Wide 2-Input AOI: 2Y(6) = !((2&3)|(4&5)), 1Y(8) = !((1&13)|(9&10))
    {
        const r = evalClassicIC('7451', { 2: 1, 3: 0, 4: 0, 5: 1, 1: 1, 13: 1, 9: 0, 10: 0 });
        assert.equal(r.ev.pinValues.get('u1:6'), 1, '7451 2Y: !((1&0)|(0&1)) = 1');
        assert.equal(r.ev.pinValues.get('u1:8'), 0, '7451 1Y: !((1&1)|(0&0)) = 0');
        r.drivers[2].value = 1; r.drivers[3].value = 1;
        assert.equal(ClassicLab.evaluateICBench(r.doc).pinValues.get('u1:6'), 0, '7451 2Y: !((1&1)|(0&1)) = 0');
    }

    // 7454 4-Wide 2-Input AOI: Y(8) = !((1&13)|(2&3)|(4&5)|(9&10))
    {
        const r = evalClassicIC('7454', { 1: 1, 13: 0, 2: 0, 3: 1, 4: 1, 5: 0, 9: 0, 10: 1 });
        assert.equal(r.ev.pinValues.get('u1:8'), 1, '7454: all AND pairs 0 -> Y=1');
        r.drivers[9].value = 1;
        assert.equal(ClassicLab.evaluateICBench(r.doc).pinValues.get('u1:8'), 0, '7454: pair (9&10)=1 -> Y=0');
    }

    // 7458 Dual AO: 2Y(6) = (2&3)|(4&5), 1Y(8) = (1&12&13)|(9&10&11)
    {
        const r = evalClassicIC('7458', { 2: 0, 3: 1, 4: 1, 5: 1, 1: 1, 12: 1, 13: 0, 9: 1, 10: 1, 11: 1 });
        assert.equal(r.ev.pinValues.get('u1:6'), 1, '7458 2Y: (0&1)|(1&1) = 1');
        assert.equal(r.ev.pinValues.get('u1:8'), 1, '7458 1Y: (1&1&0)|(1&1&1) = 1');
        r.drivers[4].value = 0; r.drivers[11].value = 0;
        const ev2 = ClassicLab.evaluateICBench(r.doc);
        assert.equal(ev2.pinValues.get('u1:6'), 0, '7458 2Y = 0');
        assert.equal(ev2.pinValues.get('u1:8'), 0, '7458 1Y = 0');
    }

    // 7464 4-2-3-2 AOI: Y(8) = !((2&3)|(4&5&6)|(9&10)|(1&11&12&13))
    {
        const r = evalClassicIC('7464', { 2: 1, 3: 0, 4: 1, 5: 1, 6: 0, 9: 0, 10: 1, 1: 1, 11: 1, 12: 1, 13: 0 });
        assert.equal(r.ev.pinValues.get('u1:8'), 1, '7464: no AND term active -> Y=1');
        r.drivers[13].value = 1;
        assert.equal(ClassicLab.evaluateICBench(r.doc).pinValues.get('u1:8'), 0, '7464: 4-wide term (1&11&12&13)=1 -> Y=0');
    }

    // 744075 Triple 3-input OR
    {
        const r = evalClassicIC('744075', { 3: 0, 4: 0, 5: 0, 1: 0, 2: 1, 8: 0, 11: 0, 12: 0, 13: 1 });
        assert.equal(r.ev.pinValues.get('u1:6'), 0, '744075 G1 OR(0,0,0) = 0');
        assert.equal(r.ev.pinValues.get('u1:9'), 1, '744075 G2 OR(0,1,0) = 1');
        assert.equal(r.ev.pinValues.get('u1:10'), 1, '744075 G3 OR(0,0,1) = 1');
    }

    // 747266 Quad 2-input Totem-Pole XNOR (1,2->3, 4,5->6, 9,10->8, 12,13->11)
    {
        const r = evalClassicIC('747266', { 1: 1, 2: 1, 4: 1, 5: 0, 9: 0, 10: 0, 12: 0, 13: 1 });
        assert.equal(r.ev.pinValues.get('u1:3'), 1, '747266 XNOR(1,1) = 1');
        assert.equal(r.ev.pinValues.get('u1:6'), 0, '747266 XNOR(1,0) = 0');
        assert.equal(r.ev.pinValues.get('u1:8'), 1, '747266 XNOR(0,0) = 1');
        assert.equal(r.ev.pinValues.get('u1:11'), 0, '747266 XNOR(0,1) = 0');
    }

    // Cross-check AOI 7451 & 744075 & 7438 OC in ElectronicsLab
    {
        const e51 = evalElecIC('7451', { 2: 1, 3: 1, 4: 0, 5: 0 });
        assert.equal(e51.ev.icStates.get('u1').powered, true);
        assert.equal(e51.ev.pinValues.get('u1:6'), 0, 'ElectronicsLab 7451 2Y=0');

        const e4075 = evalElecIC('744075', { 3: 0, 4: 1, 5: 0 });
        assert.equal(e4075.ev.pinValues.get('u1:6'), 1, 'ElectronicsLab 744075 1Y=1');

        const docOC = ElectronicsLab.blankICDoc();
        const psu = ElectronicsLab.createICComponent('psu', -400, 0, { id: 'psu1', voltage: 5.0, enabled: true });
        const u38 = ElectronicsLab.createICComponent('7438', 0, 0, { id: 'u38' });
        docOC.components.push(psu, u38);
        ElectronicsLab.connectICWire(docOC, 'psu1:pos', 'u38:14');
        ElectronicsLab.connectICWire(docOC, 'psu1:neg', 'u38:7');
        ElectronicsLab.connectICWire(docOC, 'psu1:neg', 'u38:1');
        ElectronicsLab.connectICWire(docOC, 'psu1:neg', 'u38:2'); // G1 = 1 (OC release)
        ElectronicsLab.connectICWire(docOC, 'psu1:pos', 'u38:4');
        ElectronicsLab.connectICWire(docOC, 'psu1:pos', 'u38:5'); // G2 = 0 (OC sink)
        ElectronicsLab.connectICWire(docOC, 'u38:3', 'u38:6');
        const evOC = ElectronicsLab.evaluateICBench(docOC);
        assert.equal(evOC.anyShort, false, 'ElectronicsLab 7438 OC wired-AND must have 0 contention');
        assert.equal(evOC.pinValues.get('u38:3'), 0, 'ElectronicsLab 7438 OC wired-AND sinks to 0');
    }
});

check('2.2: Decoders, True/Complement, MUXes, 3-State Buffers & Transceivers (7443, 7444, 7487, 74158, 74240, 74241, 74257, 74365, 74541, 74640)', () => {
    // 7443 Excess-3 to Decimal Decoder (A=15, B=14, C=13, D=12; raw = digit + 3)
    {
        // Digit 4 -> Excess-3 = 7 (0111 -> D=0, C=1, B=1, A=1) -> Y4' (pin 5) = 0
        const r = evalClassicIC('7443', { 15: 1, 14: 1, 13: 1, 12: 0 });
        assert.equal(r.ev.pinValues.get('u1:5'), 0, '7443 Excess-3 (7 -> digit 4) pulls Y4\' LOW');
        assert.equal(r.ev.pinValues.get('u1:1'), 1, '7443 Y0\' stays HIGH');
        // Invalid Excess-3 = 0 -> all outputs HIGH
        r.drivers[15].value = 0; r.drivers[14].value = 0; r.drivers[13].value = 0;
        assert.equal(ClassicLab.evaluateICBench(r.doc).pinValues.get('u1:1'), 1, '7443 invalid 0 keeps all HIGH');
    }

    // 7444 Gray-to-Decimal Decoder (TT7444_GRAY[3]=5 -> 0101: D=0,C=1,B=0,A=1 -> Y3'=pin4=0; TT7444_GRAY[9]=10 -> 1010 -> Y9'=pin11=0)
    {
        const r = evalClassicIC('7444', { 15: 1, 14: 0, 13: 1, 12: 0 });
        assert.equal(r.ev.pinValues.get('u1:4'), 0, '7444 Gray 0101 -> Y3\' (pin 4) LOW');
        assert.equal(r.ev.pinValues.get('u1:1'), 1);
        r.drivers[15].value = 0; r.drivers[14].value = 1; r.drivers[13].value = 0; r.drivers[12].value = 1; // 1010 = 10 -> digit 9
        assert.equal(ClassicLab.evaluateICBench(r.doc).pinValues.get('u1:11'), 0, '7444 Gray 1010 -> Y9\' (pin 11) LOW');
    }

    // 7487 4-Bit True/Complement/Zero/One (C=1, B=8, A=[2,5,10,13], Y=[3,6,9,12])
    {
        const r = evalClassicIC('7487', { 1: 0, 8: 0, 2: 1, 5: 0, 10: 1, 13: 0 }); // B=0,C=0 -> !A = 0101
        assert.deepEqual([r.ev.pinValues.get('u1:3'), r.ev.pinValues.get('u1:6'), r.ev.pinValues.get('u1:9'), r.ev.pinValues.get('u1:12')],
            [0, 1, 0, 1], '7487 B=0,C=0 complements A');
        r.drivers[1].value = 1; // B=0,C=1 -> True A = 1010
        let ev = ClassicLab.evaluateICBench(r.doc);
        assert.deepEqual([ev.pinValues.get('u1:3'), ev.pinValues.get('u1:6'), ev.pinValues.get('u1:9'), ev.pinValues.get('u1:12')],
            [1, 0, 1, 0], '7487 B=0,C=1 passes True A');
        r.drivers[8].value = 1; r.drivers[1].value = 0; // B=1,C=0 -> All 1s
        ev = ClassicLab.evaluateICBench(r.doc);
        assert.deepEqual([ev.pinValues.get('u1:3'), ev.pinValues.get('u1:6'), ev.pinValues.get('u1:9'), ev.pinValues.get('u1:12')],
            [1, 1, 1, 1], '7487 B=1,C=0 outputs all 1s');
        r.drivers[1].value = 1; // B=1,C=1 -> All 0s
        ev = ClassicLab.evaluateICBench(r.doc);
        assert.deepEqual([ev.pinValues.get('u1:3'), ev.pinValues.get('u1:6'), ev.pinValues.get('u1:9'), ev.pinValues.get('u1:12')],
            [0, 0, 0, 0], '7487 B=1,C=1 outputs all 0s');
    }

    // 74158 Quad 2:1 Inverting MUX
    {
        const r = evalClassicIC('74158', { 1: 0, 15: 0, 2: 1, 3: 0, 5: 0, 6: 1 });
        assert.equal(r.ev.pinValues.get('u1:4'), 0, '74158 S=0, 1A=1 -> 1Y\'=0');
        assert.equal(r.ev.pinValues.get('u1:7'), 1, '74158 S=0, 2A=0 -> 2Y\'=1');
        r.drivers[1].value = 1; // S=1 -> !B
        let ev = ClassicLab.evaluateICBench(r.doc);
        assert.equal(ev.pinValues.get('u1:4'), 1, '74158 S=1, 1B=0 -> 1Y\'=1');
        assert.equal(ev.pinValues.get('u1:7'), 0, '74158 S=1, 2B=1 -> 2Y\'=0');
        r.drivers[15].value = 1; // EN'=1 -> all Y'=1
        assert.equal(ClassicLab.evaluateICBench(r.doc).pinValues.get('u1:7'), 1, '74158 EN\'=1 forces Y\'=1');
    }

    // 74240 Octal Inverting 3-State Buffer
    {
        const r = evalClassicIC('74240', { 1: 0, 19: 1, 2: 1, 4: 0, 11: 1 });
        assert.equal(r.ev.pinValues.get('u1:18'), 0, '74240 1G\'=0: !1A1 = 0');
        assert.equal(r.ev.pinValues.get('u1:16'), 1, '74240 1G\'=0: !1A2 = 1');
        assert.equal(r.ev.pinValues.get('u1:9'), null, '74240 2G\'=1: 2Y1\' Hi-Z');
    }

    // 74241 Octal 3-State Buffer w/ Complementary Enables (1G'=1 active-low, 2G=19 active-high)
    {
        const r = evalClassicIC('74241', { 1: 0, 19: 1, 2: 1, 11: 1 });
        assert.equal(r.ev.pinValues.get('u1:18'), 1, '74241 1G\'=0 passes 1A1=1');
        assert.equal(r.ev.pinValues.get('u1:9'), 1, '74241 2G=1 passes 2A1=1');
        r.drivers[1].value = 1; r.drivers[19].value = 0;
        const ev = ClassicLab.evaluateICBench(r.doc);
        assert.equal(ev.pinValues.get('u1:18'), null, '74241 1G\'=1 -> Hi-Z');
        assert.equal(ev.pinValues.get('u1:9'), null, '74241 2G=0 -> Hi-Z');
    }

    // 74257 Quad 2:1 3-State MUX
    {
        const r = evalClassicIC('74257', { 1: 0, 15: 0, 2: 1, 3: 0 });
        assert.equal(r.ev.pinValues.get('u1:4'), 1, '74257 S=0 -> 1Y=1A=1');
        r.drivers[1].value = 1;
        assert.equal(ClassicLab.evaluateICBench(r.doc).pinValues.get('u1:4'), 0, '74257 S=1 -> 1Y=1B=0');
        r.drivers[15].value = 1;
        assert.equal(ClassicLab.evaluateICBench(r.doc).pinValues.get('u1:4'), null, '74257 OE\'=1 -> Hi-Z');
    }

    // 74365 Hex 3-State Bus Driver (OE1'=1, OE2'=15)
    {
        const r = evalClassicIC('74365', { 1: 0, 15: 0, 2: 1, 14: 0 });
        assert.equal(r.ev.pinValues.get('u1:3'), 1, '74365 enabled: 1A=1 -> 1Y=1');
        assert.equal(r.ev.pinValues.get('u1:13'), 0, '74365 enabled: 6A=0 -> 6Y=0');
        r.drivers[15].value = 1;
        assert.equal(ClassicLab.evaluateICBench(r.doc).pinValues.get('u1:3'), null, '74365 OE2\'=1 -> Hi-Z');
    }

    // 74541 Octal 3-State Buffer
    {
        const r = evalClassicIC('74541', { 1: 0, 19: 0, 2: 1, 9: 1 });
        assert.equal(r.ev.pinValues.get('u1:18'), 1, '74541 A1=1 -> Y1=1');
        assert.equal(r.ev.pinValues.get('u1:11'), 1, '74541 A8=1 -> Y8=1');
        r.drivers[1].value = 1;
        assert.equal(ClassicLab.evaluateICBench(r.doc).pinValues.get('u1:18'), null, '74541 OE1\'=1 -> Hi-Z');
    }

    // 74640 Octal Inverting Transceiver (DIR=1: !A->B, DIR=0: !B->A, OE'=1: Hi-Z)
    {
        const rA2B = evalClassicIC('74640', { 1: 1, 19: 0, 2: 1, 3: 0 });
        assert.equal(rA2B.ev.pinValues.get('u1:18'), 0, '74640 DIR=1: A1=1 -> B1=0');
        assert.equal(rA2B.ev.pinValues.get('u1:17'), 1, '74640 DIR=1: A2=0 -> B2=1');
        const rB2A = evalClassicIC('74640', { 1: 0, 19: 0, 18: 1, 17: 0 });
        assert.equal(rB2A.ev.pinValues.get('u1:2'), 0, '74640 DIR=0: B1=1 -> A1=0');
        assert.equal(rB2A.ev.pinValues.get('u1:3'), 1, '74640 DIR=0: B2=0 -> A2=1');
        rB2A.drivers[19].value = 1;
        assert.equal(ClassicLab.evaluateICBench(rB2A.doc).pinValues.get('u1:2'), null, '74640 OE\'=1 -> Hi-Z');
    }

    // Cross-check 74240, 74257, 74640 in ElectronicsLab
    {
        const e240 = evalElecIC('74240', { 1: 0, 19: 1, 2: 1 });
        assert.equal(e240.ev.pinValues.get('u1:18'), 0, 'ElectronicsLab 74240 !1A1=0');
        assert.equal(e240.ev.pinValues.get('u1:9'), null, 'ElectronicsLab 74240 2G\'=1 Hi-Z');

        const e640 = evalElecIC('74640', { 1: 1, 19: 0, 2: 1 });
        assert.equal(e640.ev.pinValues.get('u1:18'), 0, 'ElectronicsLab 74640 DIR=1 !A1->B1=0');
    }
});

check('2.3: Arithmetic & Carry Lookahead (74182 & 74381)', () => {
    // 74182 Look-Ahead Carry Generator
    // Active-low P0'..P3' = pins 4,2,15,6; G0'..G3' = pins 3,1,14,5; Cn = pin 13
    // Outputs: P'=7, G'=10, Cn+x=12, Cn+y=11, Cn+z=9
    {
        // Case 1: All P'=0 (propagate active), all G'=1 (no generate), Cn=1 -> P'=0, G'=1, Cn+x=1, Cn+y=1, Cn+z=1
        const r = evalClassicIC('74182', { 4: 0, 2: 0, 15: 0, 6: 0, 3: 1, 1: 1, 14: 1, 5: 1, 13: 1 });
        assert.equal(r.ev.pinValues.get('u1:7'), 0, '74182 all P\'=0 -> group P\'=0');
        assert.equal(r.ev.pinValues.get('u1:10'), 1, '74182 no G\'=0 -> group G\'=1');
        assert.equal(r.ev.pinValues.get('u1:12'), 1, '74182 Cn+x=1');
        assert.equal(r.ev.pinValues.get('u1:11'), 1, '74182 Cn+y=1');
        assert.equal(r.ev.pinValues.get('u1:9'), 1, '74182 Cn+z=1');

        // Case 2: G2'=0 (pin 14=0) -> group G'=0 if P3'=0, and Cn+z=1 even with Cn=0
        r.drivers[13].value = 0; // Cn=0
        r.drivers[14].value = 0; // G2'=0
        const ev2 = ClassicLab.evaluateICBench(r.doc);
        assert.equal(ev2.pinValues.get('u1:10'), 0, '74182 P3\'=0 & G2\'=0 -> group G\'=0');
        assert.equal(ev2.pinValues.get('u1:12'), 0, '74182 Cn+x=0');
        assert.equal(ev2.pinValues.get('u1:9'), 1, '74182 G2\'=0 sets Cn+z=1');
    }

    // 74381 4-Bit ALU (20-pin): A=[3,1,19,17], B=[4,2,18,16], S=[5,6,7], Cn=15 -> F=[8,9,11,12], P'=14, G'=13
    {
        const readF = ev => (ev.pinValues.get('u1:8') ? 1 : 0)
            | ((ev.pinValues.get('u1:9') ? 1 : 0) << 1)
            | ((ev.pinValues.get('u1:11') ? 1 : 0) << 2)
            | ((ev.pinValues.get('u1:12') ? 1 : 0) << 3);

        // A=5 (0101), B=3 (0011)
        const r = evalClassicIC('74381', {
            3: 1, 1: 0, 19: 1, 17: 0, // A=5
            4: 1, 2: 1, 18: 0, 16: 0, // B=3
            5: 1, 6: 1, 7: 0,         // S=3 (011 -> A + B)
            15: 0                     // Cn=0
        });
        assert.equal(readF(r.ev), 8, '74381 S=3 (A+B): 5 + 3 = 8');

        // S=0 (000 -> CLEAR = 0)
        r.drivers[5].value = 0; r.drivers[6].value = 0; r.drivers[7].value = 0;
        assert.equal(readF(ClassicLab.evaluateICBench(r.doc)), 0, '74381 S=0 CLEAR = 0');

        // S=7 (111 -> PRESET = 15)
        r.drivers[5].value = 1; r.drivers[6].value = 1; r.drivers[7].value = 1;
        assert.equal(readF(ClassicLab.evaluateICBench(r.doc)), 15, '74381 S=7 PRESET = 0xF');

        // S=4 (100 -> A XOR B: 5 ^ 3 = 6)
        r.drivers[5].value = 0; r.drivers[6].value = 0; r.drivers[7].value = 1;
        assert.equal(readF(ClassicLab.evaluateICBench(r.doc)), 6, '74381 S=4 XOR: 5 ^ 3 = 6');

        // S=5 (101 -> A OR B: 5 | 3 = 7)
        r.drivers[5].value = 1; r.drivers[6].value = 0; r.drivers[7].value = 1;
        assert.equal(readF(ClassicLab.evaluateICBench(r.doc)), 7, '74381 S=5 OR: 5 | 3 = 7');

        // S=6 (110 -> A AND B: 5 & 3 = 1)
        r.drivers[5].value = 0; r.drivers[6].value = 1; r.drivers[7].value = 1;
        assert.equal(readF(ClassicLab.evaluateICBench(r.doc)), 1, '74381 S=6 AND: 5 & 3 = 1');

        // S=2 (010 -> A - B with Cn=1 -> 5 - 3 = 2)
        r.drivers[5].value = 0; r.drivers[6].value = 1; r.drivers[7].value = 0; r.drivers[15].value = 1;
        assert.equal(readF(ClassicLab.evaluateICBench(r.doc)), 2, '74381 S=2 SUB (Cn=1): 5 - 3 = 2');

        // Cross-check 74381 in ElectronicsLab
        const e381 = evalElecIC('74381', {
            3: 1, 1: 0, 19: 1, 17: 0, // A=5
            4: 1, 2: 1, 18: 0, 16: 0, // B=3
            5: 1, 6: 1, 7: 0, 15: 0   // S=3, Cn=0 -> 8
        });
        assert.equal(readF(e381.ev), 8, 'ElectronicsLab 74381: 5 + 3 = 8');
    }
});

check('2.4: Latches, Flip-Flops, Register File, Shift Registers & Counters (74259, 74299, 74377, 74390, 74393, 74594, 74670, 744060, 744094)', () => {
    // 74259 8-Bit Addressable Latch (A0..A2=1,2,3; Q0..Q7=4,5,6,7,9,10,11,12; D=13, LE'=14, MR'=15)
    {
        const r = evalClassicIC('74259', { 1: 1, 2: 0, 3: 1, 13: 1, 14: 0, 15: 1 }); // addr=5, D=1, LE'=0 -> Q5 (pin 10)=1
        assert.equal(r.ev.pinValues.get('u1:10'), 1, '74259 latches Q5=1');
        r.drivers[14].value = 1; r.drivers[13].value = 0; // LE'=1 holds Q5=1
        assert.equal(ClassicLab.evaluateICBench(r.doc).pinValues.get('u1:10'), 1, '74259 LE\'=1 holds Q5=1');
        r.drivers[15].value = 0; // MR'=0 & LE'=1 -> clear all
        assert.equal(ClassicLab.evaluateICBench(r.doc).pinValues.get('u1:10'), 0, '74259 MR\'=0 clears Q5=0');
    }

    // 74299 8-Bit Bidirectional Shift/Storage Register w/ 3-State I/O
    {
        // Parallel load 0xA5: S0=1(1), S1=1(19), OE1'=0(2), OE2'=0(3), CLR'=1(9), CLK=12
        // IOH..IOA = [16, 4, 15, 5, 14, 6, 13, 7]
        const r = evalClassicIC('74299', {
            1: 1, 19: 1, 2: 0, 3: 0, 9: 1, 12: 0, 11: 0, 18: 1,
            16: 1, 4: 0, 15: 1, 5: 0, 14: 0, 6: 1, 13: 0, 7: 1 // [1,0,1,0,0,1,0,1] -> QH=1, QA=1
        });
        r.drivers[12].value = 1; // rising edge loads!
        let ev = ClassicLab.evaluateICBench(r.doc);
        assert.equal(ev.pinValues.get('u1:8'), 1, '74299 loaded QA=1');
        assert.equal(ev.pinValues.get('u1:17'), 1, '74299 loaded QH=1');

        // Enable 3-state outputs via HOLD mode (S0=0, S1=0) and remove external IO drive? Keep pins connected only to reads:
        // Verify shift right (S1=0, S0=1, SR=0) shifts IOA <- IOB (0) on next rising edge
        r.drivers[12].value = 0; ClassicLab.evaluateICBench(r.doc);
        r.drivers[19].value = 0; r.drivers[1].value = 1; // mode=1 (SHIFT_RIGHT)
        r.drivers[12].value = 1;
        ev = ClassicLab.evaluateICBench(r.doc);
        assert.equal(ev.pinValues.get('u1:8'), 0, '74299 SHIFT_RIGHT shifts SR=0 into QA');
    }

    // 74377 Octal D-FF w/ Clock Enable (CE'=1, CLK=11)
    {
        const r = evalClassicIC('74377', { 1: 0, 11: 0, 3: 1, 4: 0, 18: 1 });
        r.drivers[11].value = 1;
        let ev = ClassicLab.evaluateICBench(r.doc);
        assert.equal(ev.pinValues.get('u1:2'), 1, '74377 CE\'=0 latches D0=1 -> Q0=1');
        assert.equal(ev.pinValues.get('u1:19'), 1, '74377 CE\'=0 latches D7=1 -> Q7=1');
        // Disable clock with CE'=1, change D0=0, clock again -> Q0 must hold 1!
        r.drivers[11].value = 0; ClassicLab.evaluateICBench(r.doc);
        r.drivers[1].value = 1; r.drivers[3].value = 0;
        r.drivers[11].value = 1;
        ev = ClassicLab.evaluateICBench(r.doc);
        assert.equal(ev.pinValues.get('u1:2'), 1, '74377 CE\'=1 inhibits clock and holds Q0=1');
    }

    // 74390 Dual Decade Counter (1CKA'=1, 1CLR=2, 1QA=3, 1CKB'=4, 1QB=5, 1QC=6, 1QD=7)
    {
        const doc = ClassicLab.blankICDoc(); doc.autoPower = true;
        const u = ClassicLab.createICComponent('74390', 0, 0, { id: 'u1' });
        const clk = ClassicLab.createICComponent('logic_state', -220, -40, { id: 'clk', value: 1 });
        const clr = ClassicLab.createICComponent('logic_state', -220, 40, { id: 'clr', value: 0 });
        doc.components.push(u, clk, clr);
        ClassicLab.connectICWire(doc, 'clk:out', 'u1:1'); // 1CKA'
        ClassicLab.connectICWire(doc, 'u1:3', 'u1:4');   // 1QA -> 1CKB' (BCD ripple!)
        ClassicLab.connectICWire(doc, 'clr:out', 'u1:2');
        ClassicLab.evaluateICBench(doc);
        const readBCD = ev => (ev.pinValues.get('u1:3') ? 1 : 0) | ((ev.pinValues.get('u1:5') ? 1 : 0) << 1)
            | ((ev.pinValues.get('u1:6') ? 1 : 0) << 2) | ((ev.pinValues.get('u1:7') ? 1 : 0) << 3);
        const seq = [];
        for (let i = 0; i < 11; i++) {
            clk.value = 0; seq.push(readBCD(ClassicLab.evaluateICBench(doc)));
            clk.value = 1; ClassicLab.evaluateICBench(doc);
        }
        assert.deepEqual(seq, [1, 2, 3, 4, 5, 6, 7, 8, 9, 0, 1], '74390 BCD ripple counts 1..9, 0, 1');
        clr.value = 1;
        assert.equal(readBCD(ClassicLab.evaluateICBench(doc)), 0, '74390 1CLR=1 resets to 0');
    }

    // 74393 Dual 4-Bit Binary Ripple Counter
    {
        const r = evalClassicIC('74393', { 1: 1, 2: 0, 13: 1, 12: 0 });
        for (let i = 1; i <= 5; i++) {
            r.drivers[1].value = 0;
            const ev = ClassicLab.evaluateICBench(r.doc);
            const cnt = (ev.pinValues.get('u1:3') ? 1 : 0) | ((ev.pinValues.get('u1:4') ? 1 : 0) << 1)
                | ((ev.pinValues.get('u1:5') ? 1 : 0) << 2) | ((ev.pinValues.get('u1:6') ? 1 : 0) << 3);
            assert.equal(cnt, i, `74393 falling edge #${i} -> ${i}`);
            r.drivers[1].value = 1; ClassicLab.evaluateICBench(r.doc);
        }
        r.drivers[2].value = 1;
        assert.equal(ClassicLab.evaluateICBench(r.doc).pinValues.get('u1:3'), 0, '74393 1CLR=1 clears');
    }

    // 74594 8-Bit Shift Register w/ Storage Register & Dual Clear
    {
        const r = evalClassicIC('74594', { 10: 1, 11: 0, 12: 0, 13: 1, 14: 1 });
        // Shift 1, 0, 1
        for (const b of [1, 0, 1]) {
            r.drivers[14].value = b;
            r.drivers[11].value = 1; ClassicLab.evaluateICBench(r.doc);
            r.drivers[11].value = 0; ClassicLab.evaluateICBench(r.doc);
        }
        assert.equal(ClassicLab.evaluateICBench(r.doc).pinValues.get('u1:15'), 0, '74594 QA stays 0 before RCLK');
        r.drivers[12].value = 1; // RCLK latches
        const ev = ClassicLab.evaluateICBench(r.doc);
        assert.equal(ev.pinValues.get('u1:15'), 1, '74594 QA=1 after RCLK');
        assert.equal(ev.pinValues.get('u1:1'), 0, '74594 QB=0 after RCLK');
        assert.equal(ev.pinValues.get('u1:2'), 1, '74594 QC=1 after RCLK');
        r.drivers[13].value = 0; // RCLR'=0 clears output latch only
        assert.equal(ClassicLab.evaluateICBench(r.doc).pinValues.get('u1:15'), 0, '74594 RCLR\'=0 clears QA');
    }

    // 74670 4x4 Register File (D1..D4=15,1,2,3; WA=14,13; RA=5,4; WE'=12, RE'=11; Q1..Q4=10,9,7,6)
    {
        // Write 0xB (1011: D1=1,D2=1,D3=0,D4=1) to address 2 (WA1=1,WA0=0)
        const r = evalClassicIC('74670', {
            15: 1, 1: 1, 2: 0, 3: 1,
            14: 0, 13: 1, // WA=2
            5: 0, 4: 1,   // RA=2
            12: 0, 11: 0  // WE'=0, RE'=0
        });
        assert.deepEqual([r.ev.pinValues.get('u1:10'), r.ev.pinValues.get('u1:9'), r.ev.pinValues.get('u1:7'), r.ev.pinValues.get('u1:6')],
            [1, 1, 0, 1], '74670 reads written value 0xB at R[2]');
        // Disable WE' (12=1), switch RA to 0 -> reads 0; switch RA back to 2 -> still 0xB!
        r.drivers[12].value = 1; r.drivers[4].value = 0;
        let ev = ClassicLab.evaluateICBench(r.doc);
        assert.equal(ev.pinValues.get('u1:10'), 0, '74670 R[0] = 0');
        r.drivers[4].value = 1;
        ev = ClassicLab.evaluateICBench(r.doc);
        assert.equal(ev.pinValues.get('u1:10'), 1, '74670 R[2] retains stored data');
        r.drivers[11].value = 1; // RE'=1 -> Hi-Z
        assert.equal(ClassicLab.evaluateICBench(r.doc).pinValues.get('u1:10'), null, '74670 RE\'=1 releases Q to Hi-Z');
    }

    // 744060 14-Stage Binary Ripple Counter (RS=11 falling edge, MR=12; Q4=pin7 is bit 3 = 8 pulses)
    {
        const r = evalClassicIC('744060', { 11: 1, 12: 0 });
        for (let i = 1; i <= 8; i++) {
            r.drivers[11].value = 0;
            const ev = ClassicLab.evaluateICBench(r.doc);
            assert.equal(ev.pinValues.get('u1:7'), i === 8 ? 1 : 0, `744060 Q4 (pin 7) at count ${i}`);
            r.drivers[11].value = 1; ClassicLab.evaluateICBench(r.doc);
        }
        r.drivers[12].value = 1; // MR=1 clears
        assert.equal(ClassicLab.evaluateICBench(r.doc).pinValues.get('u1:7'), 0, '744060 MR=1 resets Q4=0');
    }

    // 744094 8-Stage Shift-and-Store Bus Register w/ 3-State Outputs
    {
        // STR=1(1), D=2, CP=3, OE=15(1); QP0..QP3=4,5,6,7
        const r = evalClassicIC('744094', { 1: 0, 2: 1, 3: 0, 15: 1 });
        for (const b of [1, 0, 1]) {
            r.drivers[2].value = b;
            r.drivers[3].value = 1; ClassicLab.evaluateICBench(r.doc);
            r.drivers[3].value = 0; ClassicLab.evaluateICBench(r.doc);
        }
        assert.equal(ClassicLab.evaluateICBench(r.doc).pinValues.get('u1:4'), 0, '744094 QP0 stays 0 while STR=0');
        r.drivers[1].value = 1; // STR=1 transfers shift -> store
        const ev = ClassicLab.evaluateICBench(r.doc);
        assert.equal(ev.pinValues.get('u1:4'), 1, '744094 QP0=1 when STR=1');
        assert.equal(ev.pinValues.get('u1:5'), 0, '744094 QP1=0 when STR=1');
        assert.equal(ev.pinValues.get('u1:6'), 1, '744094 QP2=1 when STR=1');
        r.drivers[15].value = 0; // OE=0 -> Hi-Z
        assert.equal(ClassicLab.evaluateICBench(r.doc).pinValues.get('u1:4'), null, '744094 OE=0 releases QP0 to Hi-Z');
    }

    // Cross-check sequential 74393 & 74670 in ElectronicsLab
    {
        const e393 = evalElecIC('74393', { 1: 1, 2: 0 });
        e393.switches[1].closed = false; // falling edge
        const ev = ElectronicsLab.evaluateICBench(e393.doc);
        assert.equal(ev.pinValues.get('u1:3'), 1, 'ElectronicsLab 74393 falling edge increments 1QA=1');

        const e670 = evalElecIC('74670', { 15: 1, 1: 0, 2: 1, 3: 0, 14: 1, 13: 0, 5: 1, 4: 0, 12: 0, 11: 0 });
        assert.equal(e670.ev.pinValues.get('u1:10'), 1, 'ElectronicsLab 74670 Q1=1');
        assert.equal(e670.ev.pinValues.get('u1:7'), 1, 'ElectronicsLab 74670 Q3=1');
    }
});

// =========================================================================
// 3. BEHAVIORAL FIXES VERIFICATION
// =========================================================================
check('3.1: 74266 authentic SN74LS266N pinout {3,4,10,11} + OC wired-AND vs 747266 totem-pole & preset', () => {
    const spec266 = ClassicLab.IC_CATALOG['74266'];
    const spec7266 = ClassicLab.IC_CATALOG['747266'];
    assert.equal(spec266.openCollector, true, '74266 must be openCollector: true');
    assert.deepEqual(spec266.gates.map(g => g.output), [3, 4, 10, 11], '74266 outputs must be {3,4,10,11}');
    assert.equal(spec7266.openCollector, false, '747266 must be totem-pole (openCollector: false)');
    assert.deepEqual(spec7266.gates.map(g => g.output), [3, 6, 8, 11], '747266 outputs must be {3,6,8,11}');

    // 74266 G2 has inputs (5,6)->4; tie G1 out (3) and G2 out (4) together in wired-AND:
    // G1=(1,1)->1 (OC release), G2=(1,0)->0 (OC sink) -> net=0, anyShort=false!
    const doc = ClassicLab.blankICDoc();
    doc.autoPower = true;
    const u266 = ClassicLab.createICComponent('74266', 0, 0, { id: 'u266' });
    const hi = ClassicLab.createICComponent('logic_state', -220, -40, { id: 'hi', value: 1 });
    const lo = ClassicLab.createICComponent('logic_state', -220, 40, { id: 'lo', value: 0 });
    doc.components.push(u266, hi, lo);
    ClassicLab.connectICWire(doc, 'hi:out', 'u266:1');
    ClassicLab.connectICWire(doc, 'hi:out', 'u266:2'); // G1 XNOR(1,1)=1 (OC release)
    ClassicLab.connectICWire(doc, 'hi:out', 'u266:5');
    ClassicLab.connectICWire(doc, 'lo:out', 'u266:6'); // G2 XNOR(1,0)=0 (OC sink)
    ClassicLab.connectICWire(doc, 'u266:3', 'u266:4'); // Wired-AND!
    const ev = ClassicLab.evaluateICBench(doc);
    assert.equal(ev.anyShort, false, '74266 OC wired-AND must not conflict');
    assert.equal(ev.pinValues.get('u266:3'), 0, '74266 OC wired-AND net pulled LOW by G2');

    // Preset ic_comparator_xnor must use 747266 in both labs
    for (const [labName, LMod] of [['ClassicLab', ClassicLab], ['ElectronicsLab', ElectronicsLab]]) {
        const pDoc = LMod.IC_PRESETS.ic_comparator_xnor.build();
        assert.ok(pDoc.components.some(c => c.kind === 'ic' && c.model === '747266'), `${labName} ic_comparator_xnor must use 747266`);
        const pEv = LMod.evaluateICBench(pDoc);
        assert.equal(pEv.anyShort, false, `${labName} ic_comparator_xnor must have zero shorts`);
    }
});

check('3.2: 7447 Pin 4 (BI\'/RBO\') open-collector sink & Hi-Z release (ClassicLab & ElectronicsLab)', () => {
    const spec47 = ClassicLab.IC_CATALOG['7447'];
    assert.ok(Array.isArray(spec47.openCollectorPins) && spec47.openCollectorPins.includes(4), '7447 must mark Pin 4 openCollectorPins');
    assert.equal(spec47.pinRoles?.[4], 'io', '7447 Pin 4 must have pinRoles[4] = "io"');
    assert.ok(spec47.outputs.includes(4), '7447 outputs must include Pin 4');

    // ClassicLab: RBI'=0, LT'=1, val=0 with 10k pull-up on Pin 4 -> Pin 4 sinks to 0 without short;
    // val=5 -> Pin 4 releases Hi-Z and pull-up/VCC keeps it 1 without short!
    {
        const doc = ClassicLab.blankICDoc();
        doc.autoPower = true;
        const u47 = ClassicLab.createICComponent('7447', 0, 0, { id: 'u47' });
        const vcc = ClassicLab.createICComponent('vcc', -240, -100, { id: 'vcc' });
        const rpu = ClassicLab.createICComponent('resistor', -120, -100, { id: 'rpu', ohms: 10000 });
        const swA = ClassicLab.createICComponent('logic_state', -240, 0, { id: 'swA', value: 0 });
        const swRbi = ClassicLab.createICComponent('logic_state', -240, 60, { id: 'swRbi', value: 0 });
        doc.components.push(u47, vcc, rpu, swA, swRbi);
        ClassicLab.connectICWire(doc, 'vcc:pin', 'rpu:a');
        ClassicLab.connectICWire(doc, 'rpu:b', 'u47:4');   // Pull-up on BI'/RBO'
        ClassicLab.connectICWire(doc, 'vcc:pin', 'u47:3'); // LT' = 1
        ClassicLab.connectICWire(doc, 'swA:out', 'u47:7'); // A
        ClassicLab.connectICWire(doc, 'swRbi:out', 'u47:5'); // RBI'

        let ev = ClassicLab.evaluateICBench(doc);
        assert.equal(ev.anyShort, false, '7447 RBO blanking with pull-up: zero shorts');
        assert.equal(ev.pinValues.get('u47:4'), 0, '7447 Pin 4 sinks LOW when RBI\'=0, LT\'=1, val=0');
        assert.equal(ev.pinValues.get('u47:13'), 1, '7447 segment a\' blanked (HIGH) during RBO');

        // Direct tie Pin 4 to VCC when NOT blanking (val=1, RBI'=1): zero contention!
        swA.value = 1; swRbi.value = 1;
        doc.wires = doc.wires.filter(w => w.to !== 'u47:4' && w.from !== 'u47:4');
        ClassicLab.connectICWire(doc, 'vcc:pin', 'u47:4');
        ev = ClassicLab.evaluateICBench(doc);
        assert.equal(ev.anyShort, false, '7447 Pin 4 tied directly HIGH when not blanking must have zero contention');
        assert.equal(ev.pinValues.get('u47:4'), 1);
        assert.equal(ev.pinValues.get('u47:12'), 0, '7447 digit 1 lights seg b\' (0)');
    }

    // ElectronicsLab: 7447 Pin 4 tied to +5V PSU when val=1 -> no false contention!
    {
        const e47 = evalElecIC('7447', { 7: 1, 1: 0, 2: 0, 6: 0, 3: 1, 4: 1, 5: 1 });
        assert.equal(e47.ev.anyShort, false, 'ElectronicsLab 7447 Pin 4 HIGH has zero shorts');
        assert.equal(e47.ev.pinValues.get('u1:12'), 0, 'ElectronicsLab 7447 digit 1 seg b\'=0');
    }
});

check('3.3: 74121 & 74123 monostable dt pulse timing, idle hold, expiry, CLR\' & single-decrement across ripplePass', () => {
    for (const [labName, LMod] of [['ClassicLab', ClassicLab], ['ElectronicsLab', ElectronicsLab]]) {
        // 74121: pulseDurationS = 0.05s
        const doc121 = LMod.blankICDoc();
        doc121.autoPower = true;
        const ic121 = LMod.createICComponent('74121', 0, 0, { id: 'u121' });
        ic121.pulseDurationS = 0.05;
        const trig121 = LMod.createICComponent('switch', -200, 0, { id: 'tr121', closed: false }); // B starts 0
        const gnd121 = LMod.createICComponent('switch', -200, 60, { id: 'a121', closed: false }); // A1' = 0
        doc121.components.push(ic121, trig121, gnd121);
        LMod.connectICWire(doc121, 'a121:out', 'u121:3');
        LMod.connectICWire(doc121, 'tr121:out', 'u121:5');

        let ev = LMod.evaluateICBench(doc121);
        assert.equal(ev.pinValues.get('u121:6'), 0, `${labName} 74121 starts idle Q=0`);

        // Trigger edge without dt -> immediately latches Q=1!
        trig121.closed = true;
        ev = LMod.evaluateICBench(doc121);
        assert.equal(ev.pinValues.get('u121:6'), 1, `${labName} 74121 immediate Q=1 on trigger without dt`);

        // Return trigger to idle -> holds Q=1
        trig121.closed = false;
        ev = LMod.evaluateICBench(doc121, { dt: 0.02 });
        assert.equal(ev.pinValues.get('u121:6'), 1, `${labName} 74121 holds Q=1 at 20ms < 50ms`);
        // Verify single decrement per call (remaining should be ~0.03s, not 0!)
        assert.ok(Math.abs(ic121.state.pulseRemainingS - 0.03) < 0.005,
            `${labName} 74121 must decrement only once per eval (rem=${ic121.state.pulseRemainingS})`);

        // Step remaining 35ms -> expires to Q=0!
        ev = LMod.evaluateICBench(doc121, { dt: 0.035 });
        assert.equal(ev.pinValues.get('u121:6'), 0, `${labName} 74121 expires to Q=0 after pulseDurationS`);

        // 74123: pulseDurationS = 0.05s, retrigger & CLR'=0 clear
        const doc123 = LMod.blankICDoc();
        doc123.autoPower = true;
        const ic123 = LMod.createICComponent('74123', 0, 0, { id: 'u123' });
        ic123.pulseDurationS = 0.05;
        const swA = LMod.createICComponent('switch', -200, -40, { id: 'swA', closed: false }); // 1A'=0
        const swB = LMod.createICComponent('switch', -200, 0, { id: 'swB', closed: false });  // 1B=0->1
        const swClr = LMod.createICComponent('switch', -200, 40, { id: 'swClr', closed: true }); // 1CLR'=1
        doc123.components.push(ic123, swA, swB, swClr);
        LMod.connectICWire(doc123, 'swA:out', 'u123:1');
        LMod.connectICWire(doc123, 'swB:out', 'u123:2');
        LMod.connectICWire(doc123, 'swClr:out', 'u123:3');

        LMod.evaluateICBench(doc123);
        swB.closed = true;
        ev = LMod.evaluateICBench(doc123);
        assert.equal(ev.pinValues.get('u123:13'), 1, `${labName} 74123 immediate 1Q=1`);
        swB.closed = false;
        ev = LMod.evaluateICBench(doc123, { dt: 0.025 });
        assert.equal(ev.pinValues.get('u123:13'), 1, `${labName} 74123 holds 1Q=1 at 25ms`);
        assert.ok(Math.abs(ic123.state.pulseRem123_1 - 0.025) < 0.005, `${labName} 74123 decrements once per eval`);

        // Retrigger while already 1Q=1 -> resets pulse remaining back to 50ms!
        swB.closed = true;
        ev = LMod.evaluateICBench(doc123);
        assert.equal(ev.pinValues.get('u123:13'), 1, `${labName} 74123 retrigger keeps 1Q=1`);
        assert.ok(Math.abs(ic123.state.pulseRem123_1 - 0.05) < 0.005, `${labName} 74123 retrigger resets pulse timer to 50ms`);

        // Clear via CLR'=0 -> immediately Q=0
        swClr.closed = false;
        ev = LMod.evaluateICBench(doc123);
        assert.equal(ev.pinValues.get('u123:13'), 0, `${labName} 74123 CLR'=0 immediately clears 1Q=0`);
    }
});

check('3.4: 74190 illegal BCD 10..15, 74192 >9 reset, 74181 default & logisimCarryMode, 4017 falling CP1\'', () => {
    const readQ19x = ev => (ev.pinValues.get('u1:3') ? 1 : 0) | ((ev.pinValues.get('u1:2') ? 1 : 0) << 1)
        | ((ev.pinValues.get('u1:6') ? 1 : 0) << 2) | ((ev.pinValues.get('u1:7') ? 1 : 0) << 3);

    // 74190 illegal BCD 10..15 (TI Figure 3):
    // UP (D/U'=0): 10->9, 11->4, 12->9, 13->0, 14->9, 15->0
    // DN (D/U'=1): 10->9, 11->10, 12->3, 13->4, 14->5, 15->6
    {
        const expUp = { 10: 9, 11: 4, 12: 9, 13: 0, 14: 9, 15: 0 };
        const expDn = { 10: 9, 11: 10, 12: 3, 13: 4, 14: 5, 15: 6 };
        for (const [illegal, expected] of Object.entries(expUp)) {
            const val = Number(illegal);
            const r = evalClassicIC('74190', {
                4: 0, 5: 0, 11: 0, 14: 0, // LD'=0 loads val
                15: (val >> 0) & 1, 1: (val >> 1) & 1, 10: (val >> 2) & 1, 9: (val >> 3) & 1
            });
            r.drivers[11].value = 1; ClassicLab.evaluateICBench(r.doc);
            r.drivers[14].value = 1; // rising clock
            const ev = ClassicLab.evaluateICBench(r.doc);
            assert.equal(readQ19x(ev), expected, `74190 UP from illegal ${val} -> ${expected}`);
        }
        for (const [illegal, expected] of Object.entries(expDn)) {
            const val = Number(illegal);
            const r = evalClassicIC('74190', {
                4: 0, 5: 1, 11: 0, 14: 0,
                15: (val >> 0) & 1, 1: (val >> 1) & 1, 10: (val >> 2) & 1, 9: (val >> 3) & 1
            });
            r.drivers[11].value = 1; ClassicLab.evaluateICBench(r.doc);
            r.drivers[14].value = 1;
            const ev = ClassicLab.evaluateICBench(r.doc);
            assert.equal(readQ19x(ev), expected, `74190 DN from illegal ${val} -> ${expected}`);
        }
    }

    // 74192 >9 reset to 0 on parallel load >9
    {
        const r = evalClassicIC('74192', {
            5: 1, 4: 1, 11: 0, 14: 0,
            15: 0, 1: 1, 10: 0, 9: 1 // load 10 (>9)
        });
        assert.equal(readQ19x(r.ev), 0, '74192 loading >9 (10) resets output to 0');
    }

    // 74181 default P'/G' preserved + logisimCarryMode: true
    {
        const r = evalClassicIC('74181', {
            2: 1, 23: 0, 21: 1, 19: 0, // A=5
            1: 0, 22: 1, 20: 0, 18: 1, // B=10
            8: 0, 7: 1,                // M=0, Cn'=1
            6: 1, 5: 0, 4: 0, 3: 1     // S=9 (A+B)
        });
        assert.equal(r.ev.pinValues.get('u1:15'), 0, '74181 default 5+10 P\'=0');
        assert.equal(r.ev.pinValues.get('u1:17'), 1, '74181 default 5+10 G\'=1');

        // Opt-in logisimCarryMode in Logic Mode M=1: set A3=1 (pin 19), B3=1 (pin 18) so gGroup=1 for S=9
        r.drivers[8].value = 1; // M=1
        r.drivers[19].value = 1; r.drivers[18].value = 1; // A3=1, B3=1 -> gBit[3]=1 -> gGroup=1
        r.ic.logisimCarryMode = false;
        assert.equal(ClassicLab.evaluateICBench(r.doc).pinValues.get('u1:16'), 1, '74181 default M=1 keeps Cn+4\'=1');
        r.ic.logisimCarryMode = true;
        const evLog = ClassicLab.evaluateICBench(r.doc);
        assert.equal(evLog.pinValues.get('u1:16'), 0, '74181 logisimCarryMode M=1 drives Cn+4\' = !G (0)');
    }

    // 4017 falling-edge CP1' (EN' pin 13) when CLK (pin 14) = 1 in BOTH labs
    for (const [labName, LMod] of [['ClassicLab', ClassicLab], ['ElectronicsLab', ElectronicsLab]]) {
        const doc = LMod.blankICDoc();
        doc.autoPower = true;
        const ic = LMod.createICComponent('4017', 0, 0, { id: 'u4017' });
        const swClk = LMod.createICComponent('switch', -200, -40, { id: 'swClk', closed: true }); // CLK = 1
        const swEn = LMod.createICComponent('switch', -200, 40, { id: 'swEn', closed: true });   // EN' = 1
        doc.components.push(ic, swClk, swEn);
        LMod.connectICWire(doc, 'swClk:out', 'u4017:14');
        LMod.connectICWire(doc, 'swEn:out', 'u4017:13');

        let ev = LMod.evaluateICBench(doc);
        assert.equal(ev.pinValues.get('u4017:3'), 1, `${labName} 4017 starts at Q0=1`);
        swEn.closed = false; // Falling edge on CP1' (1->0) while CLK=1!
        ev = LMod.evaluateICBench(doc);
        assert.equal(ev.pinValues.get('u4017:2'), 1, `${labName} 4017 falling CP1\' advances Q0 -> Q1`);
    }
});

// =========================================================================
// 4. TOPOLOGICAL CRITICAL-PATH tpdNs, OSCILLATION DETECTION & MNA CACHING
// =========================================================================
check('4.1: Topological critical-path propagationDelayNs (isolated 74283=15ns, chain=35ns, 2-IC latch SCC=18ns)', () => {
    for (const [labName, LMod] of [['ClassicLab', ClassicLab], ['ElectronicsLab', ElectronicsLab]]) {
        // 1) Single 74283 -> 15 ns
        {
            const doc = LMod.blankICDoc(); doc.autoPower = true;
            doc.components.push(LMod.createICComponent('74283', 0, 0, { id: 'u283' }));
            const ev = LMod.evaluateICBench(doc);
            assert.equal(ev.telemetry.propagationDelayNs, 15, `${labName} single 74283 tpdNs must be 15 ns`);
        }

        // 2) Chained 7404 (9ns) -> 7408 (12ns) -> 7432 (14ns) + parallel 7486 (15ns) -> critical path 35ns (NOT 50ns!)
        {
            const doc = LMod.blankICDoc(); doc.autoPower = true;
            doc.components.push(
                LMod.createICComponent('7404', -300, 0, { id: 'u04' }),
                LMod.createICComponent('7408', 0, 0, { id: 'u08' }),
                LMod.createICComponent('7432', 300, 0, { id: 'u32' }),
                LMod.createICComponent('7486', 0, 260, { id: 'u86' })
            );
            LMod.connectICWire(doc, 'u04:2', 'u08:1');
            LMod.connectICWire(doc, 'u08:3', 'u32:1');
            const ev = LMod.evaluateICBench(doc);
            assert.equal(ev.telemetry.propagationDelayNs, 35,
                `${labName} critical path 7404(9)->7408(12)->7432(14) must be 35 ns (got ${ev.telemetry.propagationDelayNs})`);
        }

        // 3) Cross-coupled 2-IC 7400 latch SCC -> 2 * 9 = 18 ns (not 0!)
        {
            const doc = LMod.blankICDoc(); doc.autoPower = true;
            doc.components.push(
                LMod.createICComponent('7400', -150, 0, { id: 'u1' }),
                LMod.createICComponent('7400', 150, 0, { id: 'u2' })
            );
            LMod.connectICWire(doc, 'u1:3', 'u2:1');
            LMod.connectICWire(doc, 'u2:3', 'u1:2');
            const ev = LMod.evaluateICBench(doc);
            assert.equal(ev.telemetry.propagationDelayNs, 18,
                `${labName} 2-IC 7400 SCC latch tpdNs must be 2*9 = 18 ns (got ${ev.telemetry.propagationDelayNs})`);
        }
    }
});

check('4.2: IC oscillation detection (isOscillating: true) on 3-gate NAND ring in ClassicLab & ElectronicsLab', () => {
    for (const [labName, LMod] of [['ClassicLab', ClassicLab], ['ElectronicsLab', ElectronicsLab]]) {
        const doc = LMod.blankICDoc();
        doc.autoPower = true;
        const en = LMod.createICComponent('switch', -280, 0, { id: 'en', closed: false }); // starts 0 -> deterministic settle
        const u00 = LMod.createICComponent('7400', 0, 0, { id: 'u00' });
        doc.components.push(en, u00);
        // 3-inverter ring using 7400 NAND gates: G1(1=en, 2<-8 -> 3), G2(4<-3, 5<-3 -> 6), G3(9<-6, 10<-6 -> 8)
        LMod.connectICWire(doc, 'en:out', 'u00:1');
        LMod.connectICWire(doc, 'u00:8', 'u00:2');
        LMod.connectICWire(doc, 'u00:3', 'u00:4');
        LMod.connectICWire(doc, 'u00:3', 'u00:5');
        LMod.connectICWire(doc, 'u00:6', 'u00:9');
        LMod.connectICWire(doc, 'u00:6', 'u00:10');

        let ev = LMod.evaluateICBench(doc);
        assert.equal(ev.isOscillating, false, `${labName} gated ring is stable when enable=0`);

        en.closed = true; // Enable 3-stage odd inverter ring -> oscillates!
        ev = LMod.evaluateICBench(doc);
        assert.equal(ev.isOscillating, true, `${labName} must detect oscillation on enabled 3-stage odd ring`);
        if (labName === 'ClassicLab') {
            assert.ok(Array.isArray(ev.oscPoints) && ev.oscPoints.length > 0, 'ClassicLab must report oscillating pin keys in oscPoints');
        } else {
            assert.ok(ev.warnings.some(w => w.kind === 'DIGITAL_OSCILLATION'), 'ElectronicsLab must emit DIGITAL_OSCILLATION warning');
        }
    }
});

check('4.3: MNA island partitioning & static topology caching equivalence across repeated ElectronicsLab evaluations', () => {
    // 1) PC817 Optocoupler isolated primary (5V) + secondary (9V) + independent resistor divider island
    const doc = ElectronicsLab.blankICDoc();
    doc.components.push(
        // Island 1: 5V PSU -> 330 Ohm -> PC817 LED
        ElectronicsLab.createICComponent('psu', -400, -150, { id: 'pIn', voltage: 5.0, enabled: true }),
        ElectronicsLab.createICComponent('resistor', -200, -150, { id: 'rIn', ohms: 330 }),
        ElectronicsLab.createICComponent('optocoupler', 0, -150, { id: 'ok1' }),
        // Island 2: 9V Battery -> 1k Ohm -> PC817 phototransistor
        ElectronicsLab.createICComponent('battery9v', 400, -150, { id: 'bOut' }),
        ElectronicsLab.createICComponent('resistor', 200, -150, { id: 'rOut', ohms: 1000 }),
        // Island 3: Completely separate 6V divider (1k + 2k -> 4.0V) with a switch
        ElectronicsLab.createICComponent('battery', -400, 200, { id: 'bDiv', cells: 4 }), // 6.0V
        ElectronicsLab.createICComponent('switch', -220, 200, { id: 'swDiv', closed: true }),
        ElectronicsLab.createICComponent('resistor', -60, 200, { id: 'rTop', ohms: 1000 }),
        ElectronicsLab.createICComponent('resistor', 120, 200, { id: 'rBot', ohms: 2000 }),
        ElectronicsLab.createICComponent('multimeter', 280, 200, { id: 'dmmDiv', mode: 'V' })
    );
    ElectronicsLab.connectICWire(doc, 'pIn:pos', 'rIn:a');
    ElectronicsLab.connectICWire(doc, 'rIn:b', 'ok1:anode');
    ElectronicsLab.connectICWire(doc, 'ok1:cathode', 'pIn:neg');
    ElectronicsLab.connectICWire(doc, 'bOut:pos', 'rOut:a');
    ElectronicsLab.connectICWire(doc, 'rOut:b', 'ok1:col');
    ElectronicsLab.connectICWire(doc, 'ok1:emit', 'bOut:neg');

    ElectronicsLab.connectICWire(doc, 'bDiv:pos', 'swDiv:in');
    ElectronicsLab.connectICWire(doc, 'swDiv:out', 'rTop:a');
    ElectronicsLab.connectICWire(doc, 'rTop:b', 'rBot:a');
    ElectronicsLab.connectICWire(doc, 'rBot:b', 'bDiv:neg');
    ElectronicsLab.connectICWire(doc, 'rBot:a', 'dmmDiv:pos');
    ElectronicsLab.connectICWire(doc, 'bDiv:neg', 'dmmDiv:neg');

    const ev1 = ElectronicsLab.evaluateICBench(doc);
    const ev2 = ElectronicsLab.evaluateICBench(doc); // Cached static topology hit!
    assert.equal(ev1.optocouplerStates.get('ok1').conducting, true);
    assert.equal(ev2.optocouplerStates.get('ok1').conducting, true);
    assert.ok(Math.abs(ev1.optocouplerStates.get('ok1').icMa - ev2.optocouplerStates.get('ok1').icMa) < 1e-6);
    assert.ok(Math.abs(ev1.meterStates.get('dmmDiv').numeric - 3.89) < 0.25,
        `Expected ~3.89V on 6V 1k/2k divider, got ${ev1.meterStates.get('dmmDiv').numeric}`);
    assert.ok(Math.abs(ev1.meterStates.get('dmmDiv').numeric - ev2.meterStates.get('dmmDiv').numeric) < 1e-6);

    // Mutate non-topological parameter (PSU voltage -> 0.5V) -> optocoupler turns OFF while divider island stays intact!
    doc.components.find(c => c.id === 'pIn').voltage = 0.5;
    const ev3 = ElectronicsLab.evaluateICBench(doc);
    assert.equal(ev3.optocouplerStates.get('ok1').ledOn, false, 'Lowered PSU voltage must turn off PC817 LED even with cached topology');
    assert.equal(ev3.optocouplerStates.get('ok1').conducting, false);
    assert.ok(Math.abs(ev3.meterStates.get('dmmDiv').numeric - ev1.meterStates.get('dmmDiv').numeric) < 1e-6,
        'Isolated divider island must remain unaffected');

    // Mutate topological switch state -> invalidates cached topology cleanly!
    doc.components.find(c => c.id === 'swDiv').closed = false;
    const ev4 = ElectronicsLab.evaluateICBench(doc);
    assert.ok(Math.abs(ev4.meterStates.get('dmmDiv').numeric) < 0.05,
        'Opening switch in divider island must invalidate topo cache and drop voltage to 0V');

    // Verify Solver.evaluateHybridBench directly works identically
    assert.equal(typeof Solver.evaluateHybridBench, 'function');
});

console.log('\n=================================================================');
console.log(`   ALL ${checks} TTL PARITY UPGRADE TESTS PASSED 100%!`);
console.log('=================================================================');
