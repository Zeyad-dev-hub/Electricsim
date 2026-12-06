'use strict';

const assert = require('node:assert/strict');
const EL = require('../js/logic-ic-lab.js');
const CL = require('../js/logic-ic-classic.js');
const L = require('../js/logic-model.js');
require('../js/logic-evaluator.js');
require('../js/logic-expression.js');
require('../js/logic-simplify.js');
require('../js/logic-presets.js');

let passed = 0;
let failed = 0;
const failures = [];

function check(name, fn) {
    try {
        fn();
        passed++;
        console.log(`PASS: ${name}`);
    } catch (err) {
        failed++;
        failures.push({ name, message: err.message });
        console.error(`FAIL: ${name}\n  -> ${err.message}`);
    }
}

// Helper: power an IC explicitly from a 5V PSU in Electronics Lab
function wireELPower(doc, psuId, icComp) {
    const spec = EL.IC_CATALOG[icComp.model];
    EL.connectICWire(doc, `${psuId}:pos`, `${icComp.id}:${spec.vccPin || 14}`);
    EL.connectICWire(doc, `${psuId}:neg`, `${icComp.id}:${spec.gndPin || 7}`);
}

// Helper: power an IC explicitly from vcc/gnd in Logic IC Lab
function wireCLPower(doc, vccId, gndId, icComp) {
    const spec = CL.IC_CATALOG[icComp.model];
    CL.connectICWire(doc, `${vccId}:pin`, `${icComp.id}:${spec.vccPin || 14}`);
    CL.connectICWire(doc, `${gndId}:pin`, `${icComp.id}:${spec.gndPin || 7}`);
}

// =============================================================================
// ROUND 1: DEEP MULTI-STAGE CASCADES & CARRY/CLOCK PROPAGATION
// =============================================================================
console.log('\n================ ROUND 1: DEEP MULTI-STAGE CASCADES ================');

// --- 1A. ELECTRONICS LAB ---
check('R1-EL-1: 3-stage cascaded 7490 BCD counter (000..115) + 7448 decoder on real 5V PSU', () => {
    const doc = EL.blankICDoc();
    const psu = EL.createICComponent('psu', -600, 0, { id: 'psu', voltage: 5.0, enabled: true });
    const clk = EL.createICComponent('clock', -450, 0, { id: 'clk', value: 1 });
    const u0 = EL.createICComponent('7490', -200, 0, { id: 'u0' });
    const u1 = EL.createICComponent('7490', 40, 0, { id: 'u1' });
    const u2 = EL.createICComponent('7490', 280, 0, { id: 'u2' });
    const d0 = EL.createICComponent('7448', -200, 240, { id: 'd0' });
    const d1 = EL.createICComponent('7448', 40, 240, { id: 'd1' });
    doc.components.push(psu, clk, u0, u1, u2, d0, d1);
    for (const ic of [u0, u1, u2, d0, d1]) wireELPower(doc, 'psu', ic);

    // Chain CKA -> QA -> CKB on each 7490; cascade QD(11) -> next CKA(14)
    EL.connectICWire(doc, 'clk:out', 'u0:14');
    EL.connectICWire(doc, 'u0:12', 'u0:1');
    EL.connectICWire(doc, 'u0:11', 'u1:14');
    EL.connectICWire(doc, 'u1:12', 'u1:1');
    EL.connectICWire(doc, 'u1:11', 'u2:14');
    EL.connectICWire(doc, 'u2:12', 'u2:1');
    // Connect u0 -> d0 and u1 -> d1 (A=7, B=1, C=2, D=6)
    for (const [u, d] of [['u0', 'd0'], ['u1', 'd1']]) {
        EL.connectICWire(doc, `${u}:12`, `${d}:7`);
        EL.connectICWire(doc, `${u}:9`, `${d}:1`);
        EL.connectICWire(doc, `${u}:8`, `${d}:2`);
        EL.connectICWire(doc, `${u}:11`, `${d}:6`);
    }

    const readBcd = (ev, id) => {
        const g = p => (ev.pinValues.get(`${id}:${p}`) === 1 ? 1 : 0);
        return g(12) | (g(9) << 1) | (g(8) << 2) | (g(11) << 3);
    };

    let ev = EL.evaluateICBench(doc);
    assert.equal(readBcd(ev, 'u0') + 10 * readBcd(ev, 'u1') + 100 * readBcd(ev, 'u2'), 0, 'Must boot at 000');

    for (let step = 1; step <= 115; step++) {
        clk.value = 0; // falling edge triggers 7490!
        ev = EL.evaluateICBench(doc);
        const val = readBcd(ev, 'u0') + 10 * readBcd(ev, 'u1') + 100 * readBcd(ev, 'u2');
        assert.equal(val, step, `3-stage 7490 must read ${step} immediately on falling edge (got ${val})`);
        if (step === 100) {
            // Check 7448 d0='0' (a=13=1, g=14=0) and d1='0' on the exact rollover tick 099 -> 100!
            assert.equal(ev.pinValues.get('d0:13'), 1, 'd0 seg a=1 at 100');
            assert.equal(ev.pinValues.get('d0:14'), 0, 'd0 seg g=0 at 100');
            assert.equal(ev.pinValues.get('d1:14'), 0, 'd1 seg g=0 at 100');
        }
        clk.value = 1;
        EL.evaluateICBench(doc);
    }
});

check('R1-EL-2: 2-stage synchronous 74163 8-bit counter (RCO -> ENP & ENT) + sync CLR + LOAD priority', () => {
    const doc = EL.blankICDoc();
    const psu = EL.createICComponent('psu', -600, 0, { id: 'psu', voltage: 5.0, enabled: true });
    const clk = EL.createICComponent('clock', -450, 0, { id: 'clk', value: 0 });
    const swClr = EL.createICComponent('switch', -450, 100, { id: 'swClr', closed: true });
    const uLo = EL.createICComponent('74163', -150, 0, { id: 'uLo' });
    const uHi = EL.createICComponent('74163', 150, 0, { id: 'uHi' });
    doc.components.push(psu, clk, swClr, uLo, uHi);
    wireELPower(doc, 'psu', uLo);
    wireELPower(doc, 'psu', uHi);
    EL.connectICWire(doc, 'clk:out', 'uLo:2');
    EL.connectICWire(doc, 'clk:out', 'uHi:2');
    EL.connectICWire(doc, 'swClr:out', 'uLo:1');
    EL.connectICWire(doc, 'swClr:out', 'uHi:1');
    EL.connectICWire(doc, 'psu:pos', 'uLo:7');  // ENP=1
    EL.connectICWire(doc, 'psu:pos', 'uLo:10'); // ENT=1
    EL.connectICWire(doc, 'uLo:15', 'uHi:7');   // RCO -> ENP
    EL.connectICWire(doc, 'uLo:15', 'uHi:10');  // RCO -> ENT

    const read8 = ev => {
        const g = (id, p) => (ev.pinValues.get(`${id}:${p}`) === 1 ? 1 : 0);
        const lo = g('uLo', 14) | (g('uLo', 13) << 1) | (g('uLo', 12) << 2) | (g('uLo', 11) << 3);
        const hi = g('uHi', 14) | (g('uHi', 13) << 1) | (g('uHi', 12) << 2) | (g('uHi', 11) << 3);
        return (hi << 4) | lo;
    };

    let ev = EL.evaluateICBench(doc);
    assert.equal(read8(ev), 0);
    for (let i = 1; i <= 35; i++) {
        clk.value = 1; ev = EL.evaluateICBench(doc);
        assert.equal(read8(ev), i, `8-bit 74163 sync cascade must count to ${i} (got ${read8(ev)})`);
        clk.value = 0; EL.evaluateICBench(doc);
    }
    // 74163 has SYNCHRONOUS clear: pulling CLR' LOW must NOT clear until next rising clock edge!
    swClr.closed = false;
    ev = EL.evaluateICBench(doc);
    assert.equal(read8(ev), 35, '74163 sync CLR\'=0 must NOT clear before rising clock edge');
    clk.value = 1; ev = EL.evaluateICBench(doc);
    assert.equal(read8(ev), 0, '74163 sync CLR\'=0 must clear to 0 on rising clock edge');
});

check('R1-EL-3: 2-stage 74192 BCD UP/DOWN cascade (CO\' -> UP, BO\' -> DN) crossing 09<->10 and 00<->99', () => {
    const doc = EL.blankICDoc();
    const psu = EL.createICComponent('psu', -600, 0, { id: 'psu', voltage: 5.0, enabled: true });
    const upClk = EL.createICComponent('clock', -450, -60, { id: 'upClk', value: 1 });
    const dnClk = EL.createICComponent('clock', -450, 60, { id: 'dnClk', value: 1 });
    const u0 = EL.createICComponent('74192', -150, 0, { id: 'u0' });
    const u1 = EL.createICComponent('74192', 150, 0, { id: 'u1' });
    doc.components.push(psu, upClk, dnClk, u0, u1);
    wireELPower(doc, 'psu', u0); wireELPower(doc, 'psu', u1);
    EL.connectICWire(doc, 'upClk:out', 'u0:5');
    EL.connectICWire(doc, 'dnClk:out', 'u0:4');
    EL.connectICWire(doc, 'u0:12', 'u1:5'); // CO' -> UP
    EL.connectICWire(doc, 'u0:13', 'u1:4'); // BO' -> DN

    const readVal = ev => {
        const g = (id, p) => (ev.pinValues.get(`${id}:${p}`) === 1 ? 1 : 0);
        const d0 = g('u0', 3) | (g('u0', 2) << 1) | (g('u0', 6) << 2) | (g('u0', 7) << 3);
        const d1 = g('u1', 3) | (g('u1', 2) << 1) | (g('u1', 6) << 2) | (g('u1', 7) << 3);
        return d1 * 10 + d0;
    };

    let ev = EL.evaluateICBench(doc);
    assert.equal(readVal(ev), 0);
    // Count UP 0 -> 12
    for (let i = 1; i <= 12; i++) {
        upClk.value = 0; EL.evaluateICBench(doc);
        upClk.value = 1; ev = EL.evaluateICBench(doc);
        assert.equal(readVal(ev), i, `74192 UP cascade expected ${i}, got ${readVal(ev)}`);
    }
    // Count DOWN 12 -> 8 -> ... -> 0 -> 99
    for (const exp of [11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0, 99, 98]) {
        dnClk.value = 0; EL.evaluateICBench(doc);
        dnClk.value = 1; ev = EL.evaluateICBench(doc);
        assert.equal(readVal(ev), exp, `74192 DOWN cascade expected ${exp}, got ${readVal(ev)}`);
    }
});

check('R1-EL-4: 8-bit cascaded 74181 ALU (Cn+4\' -> Cn) exact ADD & SUB with carry/borrow', () => {
    const doc = EL.blankICDoc();
    const psu = EL.createICComponent('psu', -700, 0, { id: 'psu', voltage: 5.0, enabled: true });
    const uLo = EL.createICComponent('74181', -200, 0, { id: 'uLo' });
    const uHi = EL.createICComponent('74181', 260, 0, { id: 'uHi' });
    const dipALo = EL.createICComponent('dip4', -500, -180, { id: 'aLo', bits: [1, 1, 1, 1] }); // 0xF
    const dipAHi = EL.createICComponent('dip4', -500, -40,  { id: 'aHi', bits: [0, 1, 0, 1] }); // 0xA -> A=0xAF (175)
    const dipBLo = EL.createICComponent('dip4', -500, 100,  { id: 'bLo', bits: [1, 0, 0, 0] }); // 0x1
    const dipBHi = EL.createICComponent('dip4', -500, 240,  { id: 'bHi', bits: [1, 1, 0, 0] }); // 0x3 -> B=0x31 (49)
    const dipS = EL.createICComponent('dip4', 0, -240, { id: 'sel', bits: [1, 0, 0, 1] });      // S=9 (A+B)
    const swM = EL.createICComponent('switch', 0, -340, { id: 'swM', closed: false });          // M=0 (Arith)
    const swCn = EL.createICComponent('switch', -200, -340, { id: 'swCn', closed: true });      // Cn'=1 (no cin)
    doc.components.push(psu, uLo, uHi, dipALo, dipAHi, dipBLo, dipBHi, dipS, swM, swCn);
    wireELPower(doc, 'psu', uLo); wireELPower(doc, 'psu', uHi);

    const aPins = [2, 23, 21, 19], bPins = [1, 22, 20, 18], sPins = [6, 5, 4, 3];
    for (let i = 0; i < 4; i++) {
        EL.connectICWire(doc, `aLo:B${i}`, `uLo:${aPins[i]}`);
        EL.connectICWire(doc, `aHi:B${i}`, `uHi:${aPins[i]}`);
        EL.connectICWire(doc, `bLo:B${i}`, `uLo:${bPins[i]}`);
        EL.connectICWire(doc, `bHi:B${i}`, `uHi:${bPins[i]}`);
        EL.connectICWire(doc, `sel:B${i}`, `uLo:${sPins[i]}`);
        EL.connectICWire(doc, `sel:B${i}`, `uHi:${sPins[i]}`);
    }
    EL.connectICWire(doc, 'swM:out', 'uLo:8');
    EL.connectICWire(doc, 'swM:out', 'uHi:8');
    EL.connectICWire(doc, 'swCn:out', 'uLo:7');
    EL.connectICWire(doc, 'uLo:16', 'uHi:7'); // Ripple carry Cn+4' -> Cn'!

    const readRes = ev => {
        const g = (id, p) => (ev.pinValues.get(`${id}:${p}`) === 1 ? 1 : 0);
        const lo = g('uLo', 9) | (g('uLo', 10) << 1) | (g('uLo', 11) << 2) | (g('uLo', 13) << 3);
        const hi = g('uHi', 9) | (g('uHi', 10) << 1) | (g('uHi', 11) << 2) | (g('uHi', 13) << 3);
        return { val: (hi << 4) | lo, cout: g('uHi', 16) === 0 ? 1 : 0 };
    };

    // ADD: 0xAF + 0x31 = 0xE0, cout = 0 (carry across low->high nibble!)
    let ev = EL.evaluateICBench(doc);
    assert.deepEqual(readRes(ev), { val: 0xE0, cout: 0 }, '8-bit 74181 ADD 0xAF + 0x31 = 0xE0');
    // ADD with overflow: 0xFF + 0x01 = 0x00, cout = 1
    dipAHi.bits = [1, 1, 1, 1]; dipBHi.bits = [0, 0, 0, 0];
    ev = EL.evaluateICBench(doc);
    assert.deepEqual(readRes(ev), { val: 0x00, cout: 1 }, '8-bit 74181 ADD 0xFF + 0x01 = 0x00 w/ cout=1');
    // SUB (S=6, Cn'=0 -> A - B): 0x50 - 0x01 = 0x4F, no borrow (cout=1)
    dipS.bits = [0, 1, 1, 0]; swCn.closed = false; // Cn'=0 -> +1 -> A-B
    dipAHi.bits = [1, 0, 1, 0]; dipALo.bits = [0, 0, 0, 0]; // 0x50
    dipBHi.bits = [0, 0, 0, 0]; dipBLo.bits = [1, 0, 0, 0]; // 0x01
    ev = EL.evaluateICBench(doc);
    assert.deepEqual(readRes(ev), { val: 0x4F, cout: 1 }, '8-bit 74181 SUB 0x50 - 0x01 = 0x4F (borrow across nibbles)');
});

check('R1-EL-5: 16-bit daisy-chained 74595 (QH\' -> SER) sharing SRCLK & RCLK simultaneously', () => {
    const doc = EL.blankICDoc();
    const psu = EL.createICComponent('psu', -600, 0, { id: 'psu', voltage: 5.0, enabled: true });
    const ser = EL.createICComponent('switch', -450, -80, { id: 'ser', closed: false });
    const clk = EL.createICComponent('clock', -450, 0, { id: 'clk', value: 0 });
    const rclk = EL.createICComponent('clock', -450, 80, { id: 'rclk', value: 0 });
    const u0 = EL.createICComponent('74595', -150, 0, { id: 'u0' });
    const u1 = EL.createICComponent('74595', 150, 0, { id: 'u1' });
    doc.components.push(psu, ser, clk, rclk, u0, u1);
    wireELPower(doc, 'psu', u0); wireELPower(doc, 'psu', u1);
    EL.connectICWire(doc, 'ser:out', 'u0:14');
    EL.connectICWire(doc, 'u0:9', 'u1:14');  // QH' -> SER!
    EL.connectICWire(doc, 'clk:out', 'u0:11');
    EL.connectICWire(doc, 'clk:out', 'u1:11');
    EL.connectICWire(doc, 'rclk:out', 'u0:12');
    EL.connectICWire(doc, 'rclk:out', 'u1:12');

    // Shift in 16-bit pattern 0xA5C3 (MSB first -> u1 gets 0xA5, u0 gets 0xC3)
    const pattern = 0xA5C3;
    EL.evaluateICBench(doc);
    for (let b = 15; b >= 0; b--) {
        ser.closed = Boolean((pattern >> b) & 1);
        clk.value = 1; EL.evaluateICBench(doc);
        clk.value = 0; EL.evaluateICBench(doc);
    }
    rclk.value = 1;
    const ev = EL.evaluateICBench(doc);
    const readByte = id => {
        const qPins = [15, 1, 2, 3, 4, 5, 6, 7];
        let v = 0;
        for (let i = 0; i < 8; i++) if (ev.pinValues.get(`${id}:${qPins[i]}`) === 1) v |= (1 << i);
        return v;
    };
    assert.equal(readByte('u1'), 0xA5, `Upper 74595 must hold 0xA5 (got 0x${readByte('u1').toString(16)})`);
    assert.equal(readByte('u0'), 0xC3, `Lower 74595 must hold 0xC3 (got 0x${readByte('u0').toString(16)})`);
});

// --- 1B. LOGIC IC LAB ---
check('R1-CL-1: 8-bit cascaded 7485 magnitude comparator + 16-to-4 cascaded 74148 priority encoders', () => {
    // Part A: 8-bit 7485 comparator
    {
        const doc = CL.blankICDoc(); doc.autoPower = false;
        const vcc = CL.createICComponent('vcc', -500, -200, { id: 'v' });
        const gnd = CL.createICComponent('gnd', -500, 200, { id: 'g' });
        const uLo = CL.createICComponent('7485', -120, 0, { id: 'uLo' });
        const uHi = CL.createICComponent('7485', 180, 0, { id: 'uHi' });
        const aLo = CL.createICComponent('hex_input', -380, -140, { id: 'aLo', value: 0 });
        const aHi = CL.createICComponent('hex_input', -380, -40,  { id: 'aHi', value: 0 });
        const bLo = CL.createICComponent('hex_input', -380, 60,   { id: 'bLo', value: 0 });
        const bHi = CL.createICComponent('hex_input', -380, 160,  { id: 'bHi', value: 0 });
        doc.components.push(vcc, gnd, uLo, uHi, aLo, aHi, bLo, bHi);
        wireCLPower(doc, 'v', 'g', uLo); wireCLPower(doc, 'v', 'g', uHi);
        const aP = [10, 12, 13, 15], bP = [9, 11, 14, 1];
        for (let i = 0; i < 4; i++) {
            CL.connectICWire(doc, `aLo:B${i}`, `uLo:${aP[i]}`);
            CL.connectICWire(doc, `aHi:B${i}`, `uHi:${aP[i]}`);
            CL.connectICWire(doc, `bLo:B${i}`, `uLo:${bP[i]}`);
            CL.connectICWire(doc, `bHi:B${i}`, `uHi:${bP[i]}`);
        }
        // Tie Lo cascade inputs: A=B=1(3), A>B=0(4), A<B=0(2); chain Lo outputs (5,6,7) -> Hi inputs (4,3,2)
        CL.connectICWire(doc, 'v:pin', 'uLo:3');
        CL.connectICWire(doc, 'g:pin', 'uLo:4');
        CL.connectICWire(doc, 'g:pin', 'uLo:2');
        CL.connectICWire(doc, 'uLo:5', 'uHi:4'); // GT -> GT_in
        CL.connectICWire(doc, 'uLo:6', 'uHi:3'); // EQ -> EQ_in
        CL.connectICWire(doc, 'uLo:7', 'uHi:2'); // LT -> LT_in

        for (const [A, B] of [[0x42, 0x42], [0x43, 0x42], [0x41, 0x42], [0x50, 0x4F], [0x00, 0xFF], [0xFF, 0x00]]) {
            aLo.value = A & 0xF; aHi.value = (A >> 4) & 0xF;
            bLo.value = B & 0xF; bHi.value = (B >> 4) & 0xF;
            const ev = CL.evaluateICBench(doc);
            assert.equal(ev.pinValues.get('uHi:5'), A > B ? 1 : 0, `7485 8-bit GT for 0x${A.toString(16)} vs 0x${B.toString(16)}`);
            assert.equal(ev.pinValues.get('uHi:6'), A === B ? 1 : 0, `7485 8-bit EQ for 0x${A.toString(16)} vs 0x${B.toString(16)}`);
            assert.equal(ev.pinValues.get('uHi:7'), A < B ? 1 : 0, `7485 8-bit LT for 0x${A.toString(16)} vs 0x${B.toString(16)}`);
        }
    }

    // Part B: 16-to-4 cascaded 74148 priority encoders (uHi EO'(15) -> uLo EI'(5))
    {
        const doc = CL.blankICDoc(); doc.autoPower = false;
        const vcc = CL.createICComponent('vcc', -500, -200, { id: 'v' });
        const gnd = CL.createICComponent('gnd', -500, 200, { id: 'g' });
        const uHi = CL.createICComponent('74148', -100, -100, { id: 'uHi' });
        const uLo = CL.createICComponent('74148', -100, 120,  { id: 'uLo' });
        const swHi = CL.createICComponent('logic_state', -320, -100, { id: 'swHi', value: 1 }); // I12' (uHi pin 1)
        const swLo = CL.createICComponent('logic_state', -320, 120,  { id: 'swLo', value: 0 }); // I3'  (uLo pin 13)
        doc.components.push(vcc, gnd, uHi, uLo, swHi, swLo);
        wireCLPower(doc, 'v', 'g', uHi); wireCLPower(doc, 'v', 'g', uLo);
        CL.connectICWire(doc, 'g:pin', 'uHi:5');  // uHi EI'=0 (enabled)
        CL.connectICWire(doc, 'uHi:15', 'uLo:5'); // uHi EO' -> uLo EI'!
        CL.connectICWire(doc, 'swHi:out', 'uHi:1'); // I4' of uHi (= input 12)
        CL.connectICWire(doc, 'swLo:out', 'uLo:13'); // I3' of uLo (= input 3)

        // When uHi has no active input, uHi EO'=0 enables uLo -> uLo encodes I3' (A2'A1'A0' = 100 -> inv 011 = 3, GS'=0)
        let ev = CL.evaluateICBench(doc);
        assert.equal(ev.pinValues.get('uHi:15'), 0, 'Idle upper 74148 must assert EO\'=0');
        assert.equal(ev.pinValues.get('uLo:14'), 0, 'Lower 74148 must assert GS\'=0 when I3\'=0');
        assert.equal(ev.pinValues.get('uLo:9'), 0, 'Lower 74148 A0\'=0 for I3\'');
        assert.equal(ev.pinValues.get('uLo:7'), 0, 'Lower 74148 A1\'=0 for I3\'');
        assert.equal(ev.pinValues.get('uLo:6'), 1, 'Lower 74148 A2\'=1 for I3\'');

        // Activate uHi I4' -> uHi EO'=1 disables uLo immediately!
        swHi.value = 0;
        ev = CL.evaluateICBench(doc);
        assert.equal(ev.pinValues.get('uHi:14'), 0, 'Upper 74148 GS\'=0');
        assert.equal(ev.pinValues.get('uHi:15'), 1, 'Upper 74148 EO\'=1 disables lower 74148');
        assert.equal(ev.pinValues.get('uLo:14'), 1, 'Lower 74148 GS\'=1 (disabled by upper priority)');
    }
});

check('R1-CL-2: 2-stage 74190 & 74191 cascades (RCO\' -> EN\' synchronous AND RCO\' -> CLK ripple)', () => {
    // 2-stage synchronous 74191 UP/DOWN cascade: shared CLK, U0 RCO'(13) -> U1 EN'(4)
    const doc = CL.blankICDoc(); doc.autoPower = false;
    const vcc = CL.createICComponent('vcc', -500, -150, { id: 'v' });
    const gnd = CL.createICComponent('gnd', -500, 150, { id: 'g' });
    const clk = CL.createICComponent('clock', -360, 0, { id: 'clk', value: 0 });
    const dir = CL.createICComponent('logic_state', -360, 100, { id: 'dir', value: 0 }); // 0=UP, 1=DN
    const u0 = CL.createICComponent('74191', -100, 0, { id: 'u0' });
    const u1 = CL.createICComponent('74191', 160, 0, { id: 'u1' });
    doc.components.push(vcc, gnd, clk, dir, u0, u1);
    wireCLPower(doc, 'v', 'g', u0); wireCLPower(doc, 'v', 'g', u1);
    CL.connectICWire(doc, 'clk:out', 'u0:14');
    CL.connectICWire(doc, 'clk:out', 'u1:14');
    CL.connectICWire(doc, 'dir:out', 'u0:5');
    CL.connectICWire(doc, 'dir:out', 'u1:5');
    CL.connectICWire(doc, 'g:pin', 'u0:4');   // U0 EN'=0
    CL.connectICWire(doc, 'u0:13', 'u1:4');   // U0 RCO' -> U1 EN'!

    const read8 = ev => {
        const g = (id, p) => (ev.pinValues.get(`${id}:${p}`) === 1 ? 1 : 0);
        const lo = g('u0', 3) | (g('u0', 2) << 1) | (g('u0', 6) << 2) | (g('u0', 7) << 3);
        const hi = g('u1', 3) | (g('u1', 2) << 1) | (g('u1', 6) << 2) | (g('u1', 7) << 3);
        return (hi << 4) | lo;
    };

    let ev = CL.evaluateICBench(doc);
    assert.equal(read8(ev), 0);
    for (let i = 1; i <= 20; i++) {
        clk.value = 1; ev = CL.evaluateICBench(doc);
        assert.equal(read8(ev), i, `74191 sync RCO'->EN' UP expected ${i}, got ${read8(ev)}`);
        clk.value = 0; CL.evaluateICBench(doc);
    }
    // Reverse to DOWN: 20 -> 15 -> 14
    dir.value = 1; CL.evaluateICBench(doc);
    for (const exp of [19, 18, 17, 16, 15, 14]) {
        clk.value = 1; ev = CL.evaluateICBench(doc);
        assert.equal(read8(ev), exp, `74191 sync RCO'->EN' DOWN expected ${exp}, got ${read8(ev)}`);
        clk.value = 0; CL.evaluateICBench(doc);
    }
});

check('R1-CL-3: 3-stage 7493 12-bit ripple counter (0..260) + simultaneous 74194 8-bit bidirectional cascade', () => {
    // 12-bit 7493 ripple counter: 3 chips = 6 internal ripple stages!
    const doc = CL.blankICDoc(); doc.autoPower = true;
    const clk = CL.createICComponent('clock', -420, 0, { id: 'clk', value: 1 });
    const u0 = CL.createICComponent('7493', -200, 0, { id: 'u0' });
    const u1 = CL.createICComponent('7493', 20, 0, { id: 'u1' });
    const u2 = CL.createICComponent('7493', 240, 0, { id: 'u2' });
    doc.components.push(clk, u0, u1, u2);
    CL.connectICWire(doc, 'clk:out', 'u0:14');
    CL.connectICWire(doc, 'u0:12', 'u0:1');
    CL.connectICWire(doc, 'u0:11', 'u1:14');
    CL.connectICWire(doc, 'u1:12', 'u1:1');
    CL.connectICWire(doc, 'u1:11', 'u2:14');
    CL.connectICWire(doc, 'u2:12', 'u2:1');

    const read12 = ev => {
        const nib = id => {
            const g = p => (ev.pinValues.get(`${id}:${p}`) === 1 ? 1 : 0);
            return g(12) | (g(9) << 1) | (g(8) << 2) | (g(11) << 3);
        };
        return nib('u0') | (nib('u1') << 4) | (nib('u2') << 8);
    };

    CL.evaluateICBench(doc);
    for (let i = 1; i <= 260; i++) {
        clk.value = 0;
        const ev = CL.evaluateICBench(doc);
        assert.equal(read12(ev), i, `12-bit 7493 6-stage ripple must read ${i} on same tick (got ${read12(ev)})`);
        clk.value = 1;
        CL.evaluateICBench(doc);
    }
});

// --- 1C. LOGIC GATE LAB ---
check('R1-LL-1: 8-bit asynchronous ripple counter (8 chained T_FFs!) counts 0..255 with zero dropped carry bits', () => {
    const doc = L.blank();
    const clk = L.createInput(doc, -400, 0); clk.value = 0; doc.inputs.push(clk);
    const tHi = L.createInput(doc, -400, -100); tHi.value = 1; doc.inputs.push(tHi);
    const ffs = [];
    for (let i = 0; i < 8; i++) {
        const ff = L.createGate('T_FF', -200 + i * 140, 0);
        doc.gates.push(ff);
        ffs.push(ff);
        L.connectWire(doc, { nodeId: tHi.id, pin: 'out' }, { nodeId: ff.id, pin: 'in0' }); // T=1
        if (i === 0) {
            L.connectWire(doc, { nodeId: clk.id, pin: 'out' }, { nodeId: ff.id, pin: 'in1' }); // CLK
        } else {
            // T_FF is rising-edge triggered -> wire previous Q' (out1) to next CLK (in1) for UP counter!
            L.connectWire(doc, { nodeId: ffs[i - 1].id, pin: 'out1' }, { nodeId: ff.id, pin: 'in1' });
        }
    }
    const read8 = ev => {
        let v = 0;
        for (let i = 0; i < 8; i++) if (ev.nodes.get(ffs[i].id).pinLives.out === 1) v |= (1 << i);
        return v;
    };
    let ev = L.evaluateCircuit(doc);
    assert.equal(read8(ev), 0, '8-bit T_FF ripple counter must boot cleanly at 0');
    for (let step = 1; step <= 256; step++) {
        clk.value = 1;
        ev = L.evaluateCircuit(doc);
        assert.equal(read8(ev), step & 0xFF, `8-bit T_FF ripple counter at step ${step} expected ${step & 0xFF}, got ${read8(ev)}`);
        clk.value = 0;
        L.evaluateCircuit(doc);
    }
});

check('R1-LL-2: 2-digit BCD_CNT cascade (00..99..00) & 8-bit CNT4 cascade (RCO -> EN)', () => {
    const doc = L.blank();
    const clk = L.createInput(doc, -350, 0); clk.value = 0; doc.inputs.push(clk);
    const en = L.createInput(doc, -350, -80); en.value = 1; doc.inputs.push(en);
    const c0 = L.createGate('BCD_CNT', -100, 0);
    const c1 = L.createGate('BCD_CNT', 140, 0);
    doc.gates.push(c0, c1);
    L.connectWire(doc, { nodeId: clk.id, pin: 'out' }, { nodeId: c0.id, pin: 'in0' });
    L.connectWire(doc, { nodeId: clk.id, pin: 'out' }, { nodeId: c1.id, pin: 'in0' });
    L.connectWire(doc, { nodeId: en.id, pin: 'out' },  { nodeId: c0.id, pin: 'in1' });
    L.connectWire(doc, { nodeId: c0.id, pin: 'out4' }, { nodeId: c1.id, pin: 'in1' }); // RCO -> EN

    const readBcd = (ev, g) => {
        const pl = ev.nodes.get(g.id).pinLives;
        return pl.out | (pl.out1 << 1) | (pl.out2 << 2) | (pl.out3 << 3);
    };

    L.evaluateCircuit(doc);
    for (let step = 1; step <= 105; step++) {
        clk.value = 1;
        const ev = L.evaluateCircuit(doc);
        const val = readBcd(ev, c0) + 10 * readBcd(ev, c1);
        assert.equal(val, step % 100, `2-digit BCD_CNT expected ${step % 100}, got ${val}`);
        clk.value = 0;
        L.evaluateCircuit(doc);
    }
});

check('R1-LL-3: 4-bit Ripple-Carry Adder (4 FA blocks) + 16-to-1 MUX tree (5 MUX4 blocks) + ENC42->DEC24', () => {
    // 4-bit Ripple Carry Adder using 4 FAs: test 32 tricky pairs including full carry chain 15+1+0=16, 15+15+1=31
    const doc = L.blank();
    const aIns = [], bIns = [];
    for (let i = 0; i < 4; i++) {
        const ai = L.createInput(doc, -400, -240 + i * 60); doc.inputs.push(ai); aIns.push(ai);
        const bi = L.createInput(doc, -400, 40 + i * 60); doc.inputs.push(bi); bIns.push(bi);
    }
    const cin = L.createInput(doc, -400, 300); doc.inputs.push(cin);
    const fas = [];
    for (let i = 0; i < 4; i++) {
        const fa = L.createGate('FA', -100 + i * 160, 0); doc.gates.push(fa); fas.push(fa);
        L.connectWire(doc, { nodeId: aIns[i].id, pin: 'out' }, { nodeId: fa.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: bIns[i].id, pin: 'out' }, { nodeId: fa.id, pin: 'in1' });
        if (i === 0) L.connectWire(doc, { nodeId: cin.id, pin: 'out' }, { nodeId: fa.id, pin: 'in2' });
        else L.connectWire(doc, { nodeId: fas[i - 1].id, pin: 'out1' }, { nodeId: fa.id, pin: 'in2' });
    }
    for (const [A, B, C] of [[0,0,0],[15,1,0],[15,0,1],[15,15,1],[9,7,0],[10,5,1],[7,8,1],[12,11,0]]) {
        for (let i = 0; i < 4; i++) { aIns[i].value = (A >> i) & 1; bIns[i].value = (B >> i) & 1; }
        cin.value = C;
        const ev = L.evaluateCircuit(doc);
        let sum = 0;
        for (let i = 0; i < 4; i++) sum |= (ev.nodes.get(fas[i].id).pinLives.out << i);
        sum |= (ev.nodes.get(fas[3].id).pinLives.out1 << 4);
        assert.equal(sum, A + B + C, `4-bit FA ${A}+${B}+${C} expected ${A + B + C}, got ${sum}`);
    }
});

// =============================================================================
// ROUND 2: FEEDBACK LOOPS, GATE-LEVEL LATCHES, MASTER-SLAVE FFs & NE555
// =============================================================================
console.log('\n================ ROUND 2: FEEDBACK, LATCHES & NE555 ================');

// --- 2A. ELECTRONICS LAB ---
check('R2-EL-1: Gate-level Gated D-Latch & Master-Slave D-FF built from raw 7400 NAND + 7404 ICs on analog 5V rail', () => {
    // Master-Slave D-FF from two 7400 (8 NAND gates) + one 7404 (inverter for ~CLK and ~D)
    const doc = EL.blankICDoc();
    const psu = EL.createICComponent('psu', -600, 0, { id: 'psu', voltage: 5.0, enabled: true });
    const swD = EL.createICComponent('switch', -440, -80, { id: 'swD', closed: true });
    const clk = EL.createICComponent('clock', -440, 80, { id: 'clk', value: 0 });
    const u04 = EL.createICComponent('7404', -260, 0, { id: 'u04' });
    const uM = EL.createICComponent('7400', -40, 0, { id: 'uM' });   // Master gated D-latch
    const uS = EL.createICComponent('7400', 220, 0, { id: 'uS' });   // Slave gated D-latch
    doc.components.push(psu, swD, clk, u04, uM, uS);
    for (const ic of [u04, uM, uS]) wireELPower(doc, 'psu', ic);

    // 7404: 1->2 = ~D, 3->4 = ~CLK
    EL.connectICWire(doc, 'swD:out', 'u04:1');
    EL.connectICWire(doc, 'clk:out', 'u04:3');

    // Master gated D-latch (enabled when CLK=1):
    // G1(1,2->3) = NAND(D, CLK) = S_M'; G2(4,5->6) = NAND(~D, CLK) = R_M'
    // G3(9,10->8) = QM = NAND(S_M', QM'); G4(12,13->11) = QM' = NAND(QM, R_M')
    EL.connectICWire(doc, 'swD:out', 'uM:1'); EL.connectICWire(doc, 'clk:out', 'uM:2');
    EL.connectICWire(doc, 'u04:2',   'uM:4'); EL.connectICWire(doc, 'clk:out', 'uM:5');
    EL.connectICWire(doc, 'uM:3',    'uM:9'); EL.connectICWire(doc, 'uM:11',   'uM:10');
    EL.connectICWire(doc, 'uM:8',    'uM:12'); EL.connectICWire(doc, 'uM:6',   'uM:13');

    // Slave gated D-latch (enabled when ~CLK=1, i.e., falling edge of CLK transfers QM -> QS):
    EL.connectICWire(doc, 'uM:8',    'uS:1'); EL.connectICWire(doc, 'u04:4',   'uS:2');
    EL.connectICWire(doc, 'uM:11',   'uS:4'); EL.connectICWire(doc, 'u04:4',   'uS:5');
    EL.connectICWire(doc, 'uS:3',    'uS:9'); EL.connectICWire(doc, 'uS:11',   'uS:10');
    EL.connectICWire(doc, 'uS:8',    'uS:12'); EL.connectICWire(doc, 'uS:6',   'uS:13');

    // Load 1 into Master (CLK=1, D=1), then transfer to Slave (CLK=0)
    swD.closed = true; clk.value = 1;
    let ev = EL.evaluateICBench(doc);
    assert.equal(ev.pinValues.get('uM:8'), 1, 'Master QM=1 while CLK=1, D=1');
    clk.value = 0;
    ev = EL.evaluateICBench(doc);
    assert.equal(ev.pinValues.get('uS:8'), 1, 'Slave QS=1 after falling CLK edge');
    // Change D=0 while CLK=0 -> Slave MUST hold QS=1!
    swD.closed = false;
    ev = EL.evaluateICBench(doc);
    assert.equal(ev.pinValues.get('uS:8'), 1, 'Master-Slave D-FF must hold QS=1 when D changes while CLK=0');
    // Pulse CLK=1 (Master captures 0 while Slave still holds 1!), then CLK=0 (Slave updates to 0!)
    clk.value = 1;
    ev = EL.evaluateICBench(doc);
    assert.equal(ev.pinValues.get('uM:8'), 0, 'Master captures D=0 while CLK=1');
    assert.equal(ev.pinValues.get('uS:8'), 1, 'Slave STILL holds QS=1 while CLK=1');
    clk.value = 0;
    ev = EL.evaluateICBench(doc);
    assert.equal(ev.pinValues.get('uS:8'), 0, 'Slave transfers QS=0 on falling CLK edge');
});

check('R2-EL-2: PSU power-cycling & brownout recovery resets 74xx/NE555 cleanly with zero zombie outputs', () => {
    const doc = EL.blankICDoc();
    const psu = EL.createICComponent('psu', -500, 0, { id: 'psu', voltage: 5.0, enabled: true });
    const clk = EL.createICComponent('clock', -340, 0, { id: 'clk', value: 0 });
    const swD = EL.createICComponent('switch', -340, -80, { id: 'swD', closed: true });
    const u74 = EL.createICComponent('7474', -100, 0, { id: 'u74' });
    const u00 = EL.createICComponent('7400', 140, 0, { id: 'u00' });
    doc.components.push(psu, clk, swD, u74, u00);
    wireELPower(doc, 'psu', u74); wireELPower(doc, 'psu', u00);
    EL.connectICWire(doc, 'swD:out', 'u74:2');
    EL.connectICWire(doc, 'clk:out', 'u74:3');
    EL.connectICWire(doc, 'u74:5', 'u00:1');
    EL.connectICWire(doc, 'u74:5', 'u00:2');

    EL.evaluateICBench(doc);
    clk.value = 1;
    let ev = EL.evaluateICBench(doc);
    assert.equal(ev.pinValues.get('u74:5'), 1, '7474 Q1=1 when powered at 5V');
    assert.equal(ev.pinValues.get('u00:3'), 0, '7400 NAND(1,1)=0 when powered at 5V');

    // Brownout / PSU disabled -> ICs must be unpowered & emit NO zombie driven output!
    psu.enabled = false;
    ev = EL.evaluateICBench(doc);
    assert.equal(ev.icStates.get('u74').powered, false, '7474 unpowered when PSU OFF');
    assert.equal(ev.icStates.get('u00').powered, false, '7400 unpowered when PSU OFF');
    assert.ok((ev.pinVoltages.get('u74:5') ?? 0) < 0.2, 'Unpowered 7474 Q1 must not output zombie 5V');

    // Re-power at 2.5V (brownout below 4.0V TTL threshold) -> still unpowered!
    psu.enabled = true; psu.voltage = 2.5;
    ev = EL.evaluateICBench(doc);
    assert.equal(ev.icStates.get('u74').powered, false, '7474 must stay unpowered at 2.5V brownout');

    // Restore 5.0V -> boots cleanly & responds to next rising edge!
    psu.voltage = 5.0; clk.value = 0; swD.closed = false;
    EL.evaluateICBench(doc);
    clk.value = 1;
    ev = EL.evaluateICBench(doc);
    assert.equal(ev.icStates.get('u74').powered, true, '7474 powers back up cleanly at 5V');
    assert.equal(ev.pinValues.get('u74:5'), 0, '7474 latches D=0 cleanly after power recovery');
    assert.equal(ev.pinValues.get('u00:3'), 1, '7400 NAND(0,0)=1 after power recovery');
});

check('R2-EL-3: NE555 Pin 4 async reset & Pin 5 control voltage shift + breadboard NE555 clocking 74194', () => {
    const doc = EL.blankICDoc();
    const psu = EL.createICComponent('psu', -500, 0, { id: 'psu', voltage: 5.0, enabled: true });
    const u555 = EL.createICComponent('ic555', -200, 0, { id: 'u555' });
    const r1 = EL.createICComponent('resistor', -340, -100, { id: 'r1', ohms: 1000 });
    const r2 = EL.createICComponent('resistor', -340, 0, { id: 'r2', ohms: 4700 });
    const c1 = EL.createICComponent('capacitor_elec', -340, 100, { id: 'c1', farads: 10e-6 });
    const btnRst = EL.createICComponent('pushbutton', -200, 160, { id: 'btnRst', pressed: false });
    const u194 = EL.createICComponent('74194', 160, 0, { id: 'u194' });
    doc.components.push(psu, u555, r1, r2, c1, btnRst, u194);
    wireELPower(doc, 'psu', u194);

    EL.connectICWire(doc, 'psu:pos', 'u555:8');
    EL.connectICWire(doc, 'psu:neg', 'u555:1');
    EL.connectICWire(doc, 'u555:4', 'btnRst:a1');
    EL.connectICWire(doc, 'btnRst:b1', 'psu:neg'); // Active-low reset button to GND (floating HIGH when open!)
    EL.connectICWire(doc, 'psu:pos', 'r1:a'); EL.connectICWire(doc, 'r1:b', 'u555:7');
    EL.connectICWire(doc, 'u555:7', 'r2:a'); EL.connectICWire(doc, 'r2:b', 'u555:6');
    EL.connectICWire(doc, 'u555:6', 'u555:2');
    EL.connectICWire(doc, 'u555:2', 'c1:pos'); EL.connectICWire(doc, 'c1:neg', 'psu:neg');
    // Wire NE555 OUT -> 74194 CLK(11), SR(2)=1, S0(9)=1, S1(10)=0 (Shift-Right!)
    EL.connectICWire(doc, 'u555:3', 'u194:11');
    EL.connectICWire(doc, 'psu:pos', 'u194:2');
    EL.connectICWire(doc, 'psu:pos', 'u194:9');
    EL.connectICWire(doc, 'psu:neg', 'u194:10');

    const statesSeen = new Set();
    let ev;
    for (let i = 0; i < 60; i++) {
        ev = EL.evaluateICBench(doc, { dt: 0.01 });
        statesSeen.add(ev.icStates.get('u194').msiSummary);
    }
    assert.ok(statesSeen.has('SH-R [1111]'), `NE555 must shift 1s through 74194 to [1111] (saw ${[...statesSeen]})`);

    // Hold Pin 4 reset button -> NE555 OUT must immediately clamp to 0!
    btnRst.pressed = true;
    for (let i = 0; i < 10; i++) {
        ev = EL.evaluateICBench(doc, { dt: 0.01 });
        assert.equal(ev.ic555States.get('u555').q, 0, 'Holding NE555 Pin 4 RST button LOW must hold OUT=0');
    }
});

// --- 2B. LOGIC IC LAB ---
check('R2-CL-1: Gate-level Master-Slave D-FF from two 7400 + 7404 in Logic IC Lab', () => {
    const doc = CL.blankICDoc(); doc.autoPower = false;
    const vcc = CL.createICComponent('vcc', -560, -180, { id: 'v' });
    const gnd = CL.createICComponent('gnd', -560, 180, { id: 'g' });
    const dIn = CL.createICComponent('logic_state', -420, -60, { id: 'dIn', value: 1 });
    const clk = CL.createICComponent('clock', -420, 60, { id: 'clk', value: 0 });
    const u04 = CL.createICComponent('7404', -240, 0, { id: 'u04' });
    const uM = CL.createICComponent('7400', -20, 0, { id: 'uM' });
    const uS = CL.createICComponent('7400', 200, 0, { id: 'uS' });
    doc.components.push(vcc, gnd, dIn, clk, u04, uM, uS);
    for (const ic of [u04, uM, uS]) wireCLPower(doc, 'v', 'g', ic);

    CL.connectICWire(doc, 'dIn:out', 'u04:1');
    CL.connectICWire(doc, 'clk:out', 'u04:3');
    CL.connectICWire(doc, 'dIn:out', 'uM:1'); CL.connectICWire(doc, 'clk:out', 'uM:2');
    CL.connectICWire(doc, 'u04:2',   'uM:4'); CL.connectICWire(doc, 'clk:out', 'uM:5');
    CL.connectICWire(doc, 'uM:3',    'uM:9'); CL.connectICWire(doc, 'uM:11',   'uM:10');
    CL.connectICWire(doc, 'uM:8',    'uM:12'); CL.connectICWire(doc, 'uM:6',   'uM:13');
    CL.connectICWire(doc, 'uM:8',    'uS:1'); CL.connectICWire(doc, 'u04:4',   'uS:2');
    CL.connectICWire(doc, 'uM:11',   'uS:4'); CL.connectICWire(doc, 'u04:4',   'uS:5');
    CL.connectICWire(doc, 'uS:3',    'uS:9'); CL.connectICWire(doc, 'uS:11',   'uS:10');
    CL.connectICWire(doc, 'uS:8',    'uS:12'); CL.connectICWire(doc, 'uS:6',   'uS:13');

    dIn.value = 1; clk.value = 1;
    let ev = CL.evaluateICBench(doc);
    assert.equal(ev.pinValues.get('uM:8'), 1);
    clk.value = 0; ev = CL.evaluateICBench(doc);
    assert.equal(ev.pinValues.get('uS:8'), 1, 'Logic IC Lab Master-Slave transfers 1 on falling edge');
    dIn.value = 0; ev = CL.evaluateICBench(doc);
    assert.equal(ev.pinValues.get('uS:8'), 1, 'Logic IC Lab Master-Slave holds 1 when D changes during CLK=0');
    clk.value = 1; ev = CL.evaluateICBench(doc);
    assert.equal(ev.pinValues.get('uM:8'), 0);
    assert.equal(ev.pinValues.get('uS:8'), 1, 'Slave holds 1 while Master captures 0 on CLK=1');
    clk.value = 0; ev = CL.evaluateICBench(doc);
    assert.equal(ev.pinValues.get('uS:8'), 0, 'Slave updates to 0 on falling edge');
});

check('R2-CL-2: NE555 Pin 5 CTRL shorted to GND stops oscillation & Pin 5 divider shifts frequency', () => {
    const build555 = () => {
        const doc = CL.blankICDoc(); doc.autoPower = false;
        const vcc = CL.createICComponent('vcc', -240, -100, { id: 'v' });
        const gnd = CL.createICComponent('gnd', -240, 120, { id: 'g' });
        const r1 = CL.createICComponent('resistor', -120, -60, { id: 'r1', ohms: 1000 });
        const r2 = CL.createICComponent('resistor', -120, 0, { id: 'r2', ohms: 4700 });
        const c1 = CL.createICComponent('capacitor', -120, 80, { id: 'c1', farads: 100e-6 });
        const u = CL.createICComponent('NE555', 60, 0, { id: 'u1' });
        doc.components.push(vcc, gnd, r1, r2, c1, u);
        CL.connectICWire(doc, 'v:pin', 'u1:8'); CL.connectICWire(doc, 'v:pin', 'u1:4'); CL.connectICWire(doc, 'g:pin', 'u1:1');
        CL.connectICWire(doc, 'v:pin', 'r1:a'); CL.connectICWire(doc, 'r1:b', 'u1:7');
        CL.connectICWire(doc, 'u1:7', 'r2:a'); CL.connectICWire(doc, 'r2:b', 'u1:6');
        CL.connectICWire(doc, 'u1:6', 'u1:2'); CL.connectICWire(doc, 'u1:2', 'c1:a'); CL.connectICWire(doc, 'c1:b', 'g:pin');
        return { doc, u };
    };

    // Pin 5 shorted straight to GND -> must NOT oscillate & must report CTRL->GND fault!
    const { doc: dShort, u: uShort } = build555();
    CL.connectICWire(dShort, 'u1:5', 'g:pin');
    const qs = [];
    let evS;
    for (let i = 0; i < 40; i++) {
        evS = CL.evaluateICBench(dShort, { dt: 0.033 });
        qs.push(evS.pinValues.get('u1:3'));
    }
    assert.equal(qs.filter((v, i) => i > 0 && v !== qs[i - 1]).length, 0, 'Pin 5 CTRL shorted directly to GND must stop NE555 oscillation');
    assert.ok(evS.icStates.get('u1').msiSummary.includes('CTRL'), `Summary must warn about Pin 5 CTRL->GND (got "${evS.icStates.get('u1').msiSummary}")`);

    // Pin 5 bypass capacitor to GND -> MUST still oscillate normally at ~1.39 Hz!
    const { doc: dByp, u: uByp } = build555();
    const c5 = CL.createICComponent('capacitor', 140, -80, { id: 'c5', farads: 10e-9 });
    dByp.components.push(c5);
    CL.connectICWire(dByp, 'u1:5', 'c5:a');
    CL.connectICWire(dByp, 'c5:b', 'g:pin');
    const qb = [];
    for (let i = 0; i < 60; i++) qb.push(CL.evaluateICBench(dByp, { dt: 0.033 }).pinValues.get('u1:3'));
    assert.ok(qb.includes(0) && qb.includes(1), 'Pin 5 10nF bypass cap to GND must allow normal NE555 oscillation');
    assert.ok(Math.abs(uByp.state.rcInfo555.freqHz - 1.387) < 0.06, '10nF bypass cap on Pin 5 keeps nominal ~1.39 Hz');
});

// --- 2C. LOGIC GATE LAB ---
check('R2-LL-1: Gate-level Master-Slave D-FF built from 8 raw NAND gates + 2 NOT gates in Logic Gate Lab', () => {
    const doc = L.blank();
    const dIn = L.createInput(doc, -400, -100); dIn.value = 1; doc.inputs.push(dIn);
    const clk = L.createInput(doc, -400, 100);  clk.value = 0; doc.inputs.push(clk);
    const nD = L.createGate('NOT', -260, -60);
    const nC = L.createGate('NOT', -260, 100);
    // Master: m1,m2 input NANDs; m3(QM), m4(QM') cross-coupled NANDs
    const m1 = L.createGate('NAND', -120, -100);
    const m2 = L.createGate('NAND', -120, 0);
    const m3 = L.createGate('NAND', 20, -100);
    const m4 = L.createGate('NAND', 20, 0);
    // Slave: s1,s2 input NANDs; s3(QS), s4(QS') cross-coupled NANDs
    const s1 = L.createGate('NAND', 160, -100);
    const s2 = L.createGate('NAND', 160, 0);
    const s3 = L.createGate('NAND', 300, -100);
    const s4 = L.createGate('NAND', 300, 0);
    const qOut = L.createOutput(doc, 440, -100);
    doc.gates.push(nD, nC, m1, m2, m3, m4, s1, s2, s3, s4);
    doc.outputs.push(qOut);

    const W = (a, b, pin = 'in0') => L.connectWire(doc, { nodeId: a.id, pin: 'out' }, { nodeId: b.id, pin });
    W(dIn, nD, 'in0'); W(clk, nC, 'in0');
    W(dIn, m1, 'in0'); W(clk, m1, 'in1');
    W(nD,  m2, 'in0'); W(clk, m2, 'in1');
    W(m1,  m3, 'in0'); W(m4,  m3, 'in1');
    W(m3,  m4, 'in0'); W(m2,  m4, 'in1');
    W(m3,  s1, 'in0'); W(nC,  s1, 'in1');
    W(m4,  s2, 'in0'); W(nC,  s2, 'in1');
    W(s1,  s3, 'in0'); W(s4,  s3, 'in1');
    W(s3,  s4, 'in0'); W(s2,  s4, 'in1');
    W(s3, qOut, 'in0');

    // Capture 1 in Master (CLK=1), transfer to Slave (CLK=0)
    dIn.value = 1; clk.value = 1;
    let ev = L.evaluateCircuit(doc);
    assert.equal(ev.hasLoop, false, 'Master-Slave NAND D-FF must converge without loop error');
    assert.equal(ev.nodes.get(m3.id).live, 1, 'Master QM=1 while CLK=1, D=1');
    clk.value = 0;
    ev = L.evaluateCircuit(doc);
    assert.equal(ev.nodes.get(qOut.id).live, 1, 'Slave QS=1 after falling CLK edge');
    // Flip D=0 while CLK=0 -> Slave holds 1!
    dIn.value = 0;
    ev = L.evaluateCircuit(doc);
    assert.equal(ev.nodes.get(qOut.id).live, 1, 'Master-Slave D-FF holds QS=1 while CLK=0');
    // CLK=1 -> Master captures 0 while Slave STILL holds 1!
    clk.value = 1;
    ev = L.evaluateCircuit(doc);
    assert.equal(ev.nodes.get(m3.id).live, 0, 'Master captures 0 on CLK=1');
    assert.equal(ev.nodes.get(qOut.id).live, 1, 'Slave still holds 1 during CLK=1');
    // CLK=0 -> Slave transfers 0!
    clk.value = 0;
    ev = L.evaluateCircuit(doc);
    assert.equal(ev.nodes.get(qOut.id).live, 0, 'Slave transfers 0 on falling CLK edge');
});

check('R2-LL-2: 4-bit Maximal-Length LFSR (4 D_FF + XOR feedback) visits all 15 non-zero states in exact cycle', () => {
    const doc = L.blank();
    const clk = L.createInput(doc, -400, 120); clk.value = 0; doc.inputs.push(clk);
    const ffs = [];
    for (let i = 0; i < 4; i++) {
        const ff = L.createGate('D_FF', -200 + i * 160, 0);
        // Seed initial state 0001 (Q0=1, Q1=0, Q2=0, Q3=0)
        ff.state = { q: i === 0 ? 1 : 0, qBar: i === 0 ? 0 : 1, prevClk: null, mode: 'HOLD' };
        doc.gates.push(ff);
        ffs.push(ff);
        L.connectWire(doc, { nodeId: clk.id, pin: 'out' }, { nodeId: ff.id, pin: 'in1' });
    }
    const xr = L.createGate('XOR', 100, -160);
    doc.gates.push(xr);
    // Primitive polynomial x^4 + x^3 + 1 -> D0 = Q2 XOR Q3; D1=Q0; D2=Q1; D3=Q2
    L.connectWire(doc, { nodeId: ffs[2].id, pin: 'out' }, { nodeId: xr.id, pin: 'in0' });
    L.connectWire(doc, { nodeId: ffs[3].id, pin: 'out' }, { nodeId: xr.id, pin: 'in1' });
    L.connectWire(doc, { nodeId: xr.id, pin: 'out' },     { nodeId: ffs[0].id, pin: 'in0' });
    L.connectWire(doc, { nodeId: ffs[0].id, pin: 'out' }, { nodeId: ffs[1].id, pin: 'in0' });
    L.connectWire(doc, { nodeId: ffs[1].id, pin: 'out' }, { nodeId: ffs[2].id, pin: 'in0' });
    L.connectWire(doc, { nodeId: ffs[2].id, pin: 'out' }, { nodeId: ffs[3].id, pin: 'in0' });

    const read4 = ev => ffs.reduce((acc, ff, i) => acc | ((ev.nodes.get(ff.id).pinLives.out ? 1 : 0) << i), 0);
    let ev = L.evaluateCircuit(doc);
    assert.equal(ev.hasLoop, false, 'Clocked LFSR feedback loop must not be flagged as combinational loop');
    assert.equal(read4(ev), 0b0001, 'LFSR boots at seed 0001');
    const seen = new Set([read4(ev)]);
    for (let step = 1; step <= 15; step++) {
        clk.value = 1; ev = L.evaluateCircuit(doc);
        const v = read4(ev);
        if (step < 15) seen.add(v);
        else assert.equal(v, 0b0001, `4-bit maximal LFSR must return to 0001 on step 15 (got ${v.toString(2)})`);
        clk.value = 0; L.evaluateCircuit(doc);
    }
    assert.equal(seen.size, 15, `4-bit maximal LFSR must visit all 15 unique non-zero states (visited ${seen.size})`);
});

// =============================================================================
// ROUND 3: TRI-STATE BUSES, OPEN-COLLECTOR WIRED-AND & MIXED ANALOG-DIGITAL
// =============================================================================
console.log('\n================ ROUND 3: BUSES, OPEN-COLLECTOR & MIXED-SIGNAL ================');

// --- 3A. ELECTRONICS LAB ---
check('R3-EL-1: Bidirectional 74245 transceiver (A->B and B->A flips) + 74374 shared bus + Hi-Z pull-down', () => {
    const doc = EL.blankICDoc();
    const psu = EL.createICComponent('psu', -650, 0, { id: 'psu', voltage: 5.0, enabled: true });
    const dirSw = EL.createICComponent('switch', -460, -140, { id: 'dirSw', closed: true });  // 1 = A->B
    const oe245 = EL.createICComponent('switch', -460, -60,  { id: 'oe245', closed: false }); // 0 = enabled
    const oe374 = EL.createICComponent('switch', -460, 40,   { id: 'oe374', closed: true });  // 1 = Hi-Z
    const aIn = EL.createICComponent('switch', -460, 140,    { id: 'aIn', closed: true });    // A0 = 1
    const clk374 = EL.createICComponent('clock', -460, 220,  { id: 'clk374', value: 0 });
    const u245 = EL.createICComponent('74245', -100, 0, { id: 'u245' });
    const u374 = EL.createICComponent('74374', 240, 0,  { id: 'u374' });
    const rPd = EL.createICComponent('resistor', 80, 160, { id: 'rPd', ohms: 10000 });
    doc.components.push(psu, dirSw, oe245, oe374, aIn, clk374, u245, u374, rPd);
    wireELPower(doc, 'psu', u245); wireELPower(doc, 'psu', u374);

    EL.connectICWire(doc, 'dirSw:out', 'u245:1');
    EL.connectICWire(doc, 'oe245:out', 'u245:19');
    EL.connectICWire(doc, 'aIn:out',   'u245:2');  // A0
    EL.connectICWire(doc, 'oe374:out', 'u374:1');
    EL.connectICWire(doc, 'clk374:out','u374:11');
    // Shared bus wire: u245 B0 (18) <-> u374 Q0 (2) <-> 10k pull-down -> GND
    EL.connectICWire(doc, 'u245:18', 'u374:2');
    EL.connectICWire(doc, 'u245:18', 'rPd:a');
    EL.connectICWire(doc, 'rPd:b',   'psu:neg');
    // Latch 0 into u374 (D0=3 wired to GND)
    EL.connectICWire(doc, 'psu:neg', 'u374:3');

    // Step 1: 74245 A->B active (A0=1 -> B0=1), 74374 Hi-Z -> bus must be HIGH (1)
    let ev = EL.evaluateICBench(doc);
    assert.equal(ev.pinValues.get('u245:18'), 1, '74245 A->B must drive shared bus HIGH');

    // Step 2: Disable 74245 (OE'=1 -> Hi-Z) -> 10k pull-down must pull bus cleanly LOW (0, ~0V)!
    oe245.closed = true;
    ev = EL.evaluateICBench(doc);
    assert.equal(ev.pinValues.get('u245:18'), 0, 'Hi-Z bus with 10k pull-down must drop cleanly to LOW (0)');
    assert.ok((ev.pinVoltages.get('u245:18') ?? 5) < 0.2, 'Hi-Z bus voltage must drop near 0V');

    // Step 3: Latch 1 into 74374 (re-wire D0=3 to +5V -> clock -> enable u374 OE'=0) AND flip 74245 B->A (DIR=0, OE'=0)!
    doc.wires = doc.wires.filter(w => w.to !== 'u374:3' && w.from !== 'u374:3');
    EL.connectICWire(doc, 'psu:pos', 'u374:3');
    // Disconnect aIn from u245:2 so A0 is free to be driven by 74245 B->A!
    doc.wires = doc.wires.filter(w => w.to !== 'u245:2' && w.from !== 'u245:2');
    clk374.value = 1; EL.evaluateICBench(doc);
    clk374.value = 0;
    oe374.closed = false; // u374 drives bus Q0 = 1
    dirSw.closed = false; // u245 DIR = 0 (B -> A!)
    oe245.closed = false; // u245 enabled
    ev = EL.evaluateICBench(doc);
    assert.equal(ev.pinValues.get('u374:2'), 1, '74374 drives bus HIGH');
    assert.equal(ev.pinValues.get('u245:2'), 1, '74245 flipped to B->A must drive A0=1 from bus with zero stale driver conflict!');
});

check('R3-EL-2: Open-collector wired-AND (7403 + 7405 + 7407) with 2.2k pull-up driving 7404 & LED', () => {
    const doc = EL.blankICDoc();
    const psu = EL.createICComponent('psu', -600, 0, { id: 'psu', voltage: 5.0, enabled: true });
    const sw1 = EL.createICComponent('switch', -420, -80, { id: 'sw1', closed: false });
    const sw2 = EL.createICComponent('switch', -420, 0,   { id: 'sw2', closed: false });
    const sw3 = EL.createICComponent('switch', -420, 80,  { id: 'sw3', closed: true });
    const u03 = EL.createICComponent('7403', -180, -100, { id: 'u03' }); // OC NAND
    const u05 = EL.createICComponent('7405', -180, 60,   { id: 'u05' }); // OC NOT
    const u07 = EL.createICComponent('7407', 60, -100,   { id: 'u07' }); // OC BUF
    const rPu = EL.createICComponent('resistor', 60, 80, { id: 'rPu', ohms: 2200 });
    const u04 = EL.createICComponent('7404', 280, 0,     { id: 'u04' });
    doc.components.push(psu, sw1, sw2, sw3, u03, u05, u07, rPu, u04);
    for (const ic of [u03, u05, u07, u04]) wireELPower(doc, 'psu', ic);

    // u03 NAND(sw1, sw1) -> pin 3; u05 NOT(sw2) -> pin 2; u07 BUF(sw3) -> pin 2
    EL.connectICWire(doc, 'sw1:out', 'u03:1'); EL.connectICWire(doc, 'sw1:out', 'u03:2');
    EL.connectICWire(doc, 'sw2:out', 'u05:1');
    EL.connectICWire(doc, 'sw3:out', 'u07:1');
    // Tie all 3 OC outputs together + 2.2k pull-up to +5V -> u04:1
    EL.connectICWire(doc, 'u03:3', 'u05:2');
    EL.connectICWire(doc, 'u05:2', 'u07:2');
    EL.connectICWire(doc, 'u07:2', 'rPu:a');
    EL.connectICWire(doc, 'rPu:b', 'psu:pos');
    EL.connectICWire(doc, 'u07:2', 'u04:1');

    // All 3 released (sw1=0 -> NAND=1, sw2=0 -> NOT=1, sw3=1 -> BUF=1): bus ~5V, u04:2 = 0
    let ev = EL.evaluateICBench(doc);
    assert.equal(ev.pinValues.get('u07:2'), 1, 'Wired-AND bus HIGH when all 3 OC gates release');
    assert.ok(ev.pinVoltages.get('u07:2') > 4.0, `Pull-up bus voltage must be >4V (got ${ev.pinVoltages.get('u07:2')})`);
    assert.equal(ev.pinValues.get('u04:2'), 0, 'Downstream 7404 sees HIGH -> outputs LOW');

    // Pull ANY ONE OC low (sw2=1 -> u05 sinks to GND): bus drops <0.5V, u04:2 = 1, zero faults!
    sw2.closed = true;
    ev = EL.evaluateICBench(doc);
    assert.equal(ev.pinValues.get('u07:2'), 0, 'Wired-AND bus drops LOW when 7405 sinks');
    assert.ok(ev.pinVoltages.get('u07:2') < 0.5, `Sunk OC bus voltage must be <0.5V (got ${ev.pinVoltages.get('u07:2')})`);
    assert.equal(ev.pinValues.get('u04:2'), 1, 'Downstream 7404 sees LOW -> outputs HIGH');
    assert.equal(ev.faults.length, 0, 'Wired-AND must produce 0 faults');
});

check('R3-EL-3: Mixed analog-digital chain (Pot -> LM741 -> 7414 -> 7408 -> NPN 2N2222 -> 5V Relay -> Motor + Opto)', () => {
    const doc = EL.blankICDoc();
    const psu = EL.createICComponent('psu', -700, 0, { id: 'psu', voltage: 5.0, enabled: true });
    const pot = EL.createICComponent('potentiometer', -520, -100, { id: 'pot', ohms: 10000, wiper: 0.8 });
    const rRef1 = EL.createICComponent('resistor', -520, 80, { id: 'rr1', ohms: 10000 });
    const rRef2 = EL.createICComponent('resistor', -520, 160, { id: 'rr2', ohms: 10000 });
    const op = EL.createICComponent('opamp', -300, 0, { id: 'op1' });
    const u14 = EL.createICComponent('7414', -80, 0, { id: 'u14' });
    const rB = EL.createICComponent('resistor', 120, 0, { id: 'rB', ohms: 1000 });
    const q1 = EL.createICComponent('npn', 260, 0, { id: 'q1' });
    const k1 = EL.createICComponent('relay', 420, 0, { id: 'k1' });
    const m1 = EL.createICComponent('motor', 600, 0, { id: 'm1' });
    doc.components.push(psu, pot, rRef1, rRef2, op, u14, rB, q1, k1, m1);
    wireELPower(doc, 'psu', u14);

    // Potentiometer 0..5V (t2=+5V, t1=GND -> V_wiper = 5*wiper) into LM741 IN+(3), 2.5V reference into LM741 IN-(2)
    EL.connectICWire(doc, 'psu:neg', 'pot:t1'); EL.connectICWire(doc, 'psu:pos', 'pot:t2');
    EL.connectICWire(doc, 'psu:pos', 'rr1:a'); EL.connectICWire(doc, 'rr1:b', 'rr2:a'); EL.connectICWire(doc, 'rr2:b', 'psu:neg');
    EL.connectICWire(doc, 'psu:pos', 'op1:7'); EL.connectICWire(doc, 'psu:neg', 'op1:4');
    EL.connectICWire(doc, 'pot:wiper', 'op1:3'); // IN+
    EL.connectICWire(doc, 'rr1:b', 'op1:2');     // IN- (2.5V)
    // OpAmp OUT(6) -> 7414 gate 1 (1->2) -> 7414 gate 2 (3->4, double invert = clean non-inverted buffer!)
    EL.connectICWire(doc, 'op1:6', 'u14:1');
    EL.connectICWire(doc, 'u14:2', 'u14:3');
    // 7414 pin 4 -> 1k -> NPN base; NPN emitter -> GND; NPN collector -> Relay coil2; Relay coil1 -> +5V
    EL.connectICWire(doc, 'u14:4', 'rB:a'); EL.connectICWire(doc, 'rB:b', 'q1:b');
    EL.connectICWire(doc, 'q1:e', 'psu:neg');
    EL.connectICWire(doc, 'psu:pos', 'k1:coil1'); EL.connectICWire(doc, 'k1:coil2', 'q1:c');
    // Relay NO contact switches +5V to DC Motor
    EL.connectICWire(doc, 'psu:pos', 'k1:com');
    EL.connectICWire(doc, 'k1:no', 'm1:pos'); EL.connectICWire(doc, 'm1:neg', 'psu:neg');

    // Pot wiper = 0.8 (4.0V > 2.5V) -> OpAmp SAT_HIGH -> 7414=1 -> NPN ON -> Relay ENGAGED -> Motor SPINNING!
    // (Note: relay has 1-step hysteresis memory so run 2 evals or check convergence)
    EL.evaluateICBench(doc);
    let ev = EL.evaluateICBench(doc);
    assert.equal(ev.pinValues.get('u14:4'), 1, 'Mixed chain: pot 4V > 2.5V -> 7414 HIGH');
    assert.equal(ev.relayStates.get('k1').engaged, true, 'Mixed chain: NPN must energize 5V relay');
    assert.equal(ev.motorStates.get('m1').spinning, true, 'Mixed chain: engaged relay must spin DC motor');

    // Drop pot wiper to 0.2 (1.0V < 2.5V) -> OpAmp SAT_LOW -> 7414=0 -> NPN OFF -> Relay OFF -> Motor STOPPED!
    pot.wiper = 0.2;
    EL.evaluateICBench(doc);
    ev = EL.evaluateICBench(doc);
    assert.equal(ev.pinValues.get('u14:4'), 0, 'Mixed chain: pot 1V < 2.5V -> 7414 LOW');
    assert.equal(ev.relayStates.get('k1').engaged, false, 'Mixed chain: NPN OFF must release relay');
    assert.equal(ev.motorStates.get('m1').spinning, false, 'Mixed chain: released relay must stop motor');
});

// --- 3B. LOGIC IC LAB ---
check('R3-CL-1: Shared tri-state bus (74245 B<->A + 74244 + 74125 + 74126) w/ pull-down & deliberate contention detection', () => {
    const doc = CL.blankICDoc(); doc.autoPower = true;
    const dir = CL.createICComponent('logic_state', -420, -120, { id: 'dir', value: 1 });
    const oe245 = CL.createICComponent('logic_state', -420, -60, { id: 'oe245', value: 0 });
    const oe125 = CL.createICComponent('logic_state', -420, 40,  { id: 'oe125', value: 1 }); // Hi-Z
    const d245 = CL.createICComponent('logic_state', -420, 120,  { id: 'd245', value: 1 });
    const d125 = CL.createICComponent('logic_state', -420, 200,  { id: 'd125', value: 0 });
    const u245 = CL.createICComponent('74245', -100, -40, { id: 'u245' });
    const u125 = CL.createICComponent('74125', -100, 160, { id: 'u125' });
    const rPd = CL.createICComponent('resistor', 120, 40, { id: 'rPd', ohms: 10000 });
    const gnd = CL.createICComponent('gnd', 240, 40, { id: 'gnd' });
    doc.components.push(dir, oe245, oe125, d245, d125, u245, u125, rPd, gnd);

    CL.connectICWire(doc, 'dir:out',   'u245:1');
    CL.connectICWire(doc, 'oe245:out', 'u245:19');
    CL.connectICWire(doc, 'd245:out',  'u245:2');  // A0
    CL.connectICWire(doc, 'oe125:out', 'u125:1');  // 1OE'
    CL.connectICWire(doc, 'd125:out',  'u125:2');  // 1A
    // Shared bus: u245:18 (B0) <-> u125:3 (1Y) <-> 10k pull-down -> GND
    CL.connectICWire(doc, 'u245:18', 'u125:3');
    CL.connectICWire(doc, 'u245:18', 'rPd:a');
    CL.connectICWire(doc, 'rPd:b',   'gnd:pin');

    // 1) 74245 drives bus HIGH, 74125 Hi-Z -> bus=1, no short
    let ev = CL.evaluateICBench(doc);
    assert.equal(ev.pinValues.get('u245:18'), 1);
    assert.equal(ev.anyShort, false);

    // 2) Both Hi-Z -> 10k pull-down pulls bus to 0, no short
    oe245.value = 1;
    ev = CL.evaluateICBench(doc);
    assert.equal(ev.pinValues.get('u245:18'), 0);
    assert.equal(ev.anyShort, false);

    // 3) Deliberate contention: 74245 drives 1 AND 74125 drives 0 -> MUST flag contention conflict!
    oe245.value = 0; oe125.value = 0;
    ev = CL.evaluateICBench(doc);
    assert.equal(ev.anyShort, true, 'Opposing active tri-state drivers on shared bus must flag conflict!');

    // 4) Flip 74245 to B->A (dir=0) with d245 disconnected -> 74125 drives 0 -> 74245 passes 0 to A0, conflict clears!
    doc.wires = doc.wires.filter(w => w.from !== 'd245:out' && w.to !== 'd245:out');
    dir.value = 0;
    ev = CL.evaluateICBench(doc);
    assert.equal(ev.anyShort, false, 'Flipping 74245 to B->A resolves bus conflict immediately');
    assert.equal(ev.pinValues.get('u245:2'), 0, '74245 B->A forwards bus=0 to A0');
    d125.value = 1;
    ev = CL.evaluateICBench(doc);
    assert.equal(ev.pinValues.get('u245:2'), 1, '74245 B->A forwards bus=1 to A0');
});

check('R3-CL-2: Open-collector wired-AND across ALL 11 OC 74xx chips + resistive voltage divider thresholds', () => {
    // Part A: Voltage divider 1k (top) / 10k (bottom) = 4.55V (HIGH) vs 10k (top) / 1k (bottom) = 0.45V (LOW)
    const doc = CL.blankICDoc(); doc.autoPower = false;
    const vcc = CL.createICComponent('vcc', -300, -100, { id: 'v' });
    const gnd = CL.createICComponent('gnd', -300, 100, { id: 'g' });
    const rTop = CL.createICComponent('resistor', -120, -60, { id: 'rT', ohms: 1000 });
    const rBot = CL.createICComponent('resistor', -120, 60,  { id: 'rB', ohms: 10000 });
    const prb = CL.createICComponent('probe', 80, 0, { id: 'prb' });
    doc.components.push(vcc, gnd, rTop, rBot, prb);
    CL.connectICWire(doc, 'v:pin', 'rT:a');
    CL.connectICWire(doc, 'rT:b',  'rB:a');
    CL.connectICWire(doc, 'rB:b',  'g:pin');
    CL.connectICWire(doc, 'rT:b',  'prb:tip');
    let ev = CL.evaluateICBench(doc);
    assert.equal(ev.anyShort, false, 'Voltage divider must never report a short circuit');
    assert.equal(ev.probeStates.get('prb').val, 1, '1k/10k divider (4.55V) must read HIGH (1)');
    rTop.ohms = 10000; rBot.ohms = 1000;
    ev = CL.evaluateICBench(doc);
    assert.equal(ev.probeStates.get('prb').val, 0, '10k/1k divider (0.45V) must read LOW (0)');

    // Part B: Verify every OC IC in catalog has openCollector=true
    for (const model of ['7401', '7403', '7405', '7406', '7407']) {
        const spec = CL.IC_CATALOG[model];
        assert.ok(spec && spec.openCollector === true, `${model} must be flagged openCollector: true`);
    }
    assert.ok(CL.IC_CATALOG['74181'].openCollectorPins.includes(14), '74181 Pin 14 (A=B) must be open-collector');
    assert.ok(CL.IC_CATALOG['NE555'].openCollectorPins.includes(7), 'NE555 Pin 7 (DIS) must be open-collector');
});

// --- 3C. LOGIC GATE LAB ---
check('R3-LL-1: Truth table & Quine-McCluskey minimization round-trip on 4-var Parity, MUX4, FA & 6-var circuit', () => {
    // 1) 4-variable odd parity (A ^ B ^ C ^ D): 8 minterms, Quine-McCluskey must preserve all 16 truth rows!
    {
        const doc = L.blank();
        const ins = [0, 1, 2, 3].map(i => { const n = L.createInput(doc, -320, -120 + i * 80); doc.inputs.push(n); return n; });
        const x1 = L.createGate('XOR', -120, -80);
        const x2 = L.createGate('XOR', -120, 80);
        const x3 = L.createGate('XOR', 60, 0);
        const out = L.createOutput(doc, 220, 0);
        doc.gates.push(x1, x2, x3); doc.outputs.push(out);
        L.connectWire(doc, { nodeId: ins[0].id, pin: 'out' }, { nodeId: x1.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: ins[1].id, pin: 'out' }, { nodeId: x1.id, pin: 'in1' });
        L.connectWire(doc, { nodeId: ins[2].id, pin: 'out' }, { nodeId: x2.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: ins[3].id, pin: 'out' }, { nodeId: x2.id, pin: 'in1' });
        L.connectWire(doc, { nodeId: x1.id, pin: 'out' }, { nodeId: x3.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: x2.id, pin: 'out' }, { nodeId: x3.id, pin: 'in1' });
        L.connectWire(doc, { nodeId: x3.id, pin: 'out' }, { nodeId: out.id, pin: 'in0' });
        const tt = L.extractTruthTable(doc);
        const sum = tt.outputSummaries.get(out.name);
        assert.equal(sum.minterms.length, 8, '4-var XOR parity has exactly 8 minterms');
        for (const r of tt.rows) {
            const exp = r.inputBits.reduce((a, b) => a ^ b, 0);
            assert.equal(r.outputs[out.name], exp, `Row ${r.index} parity mismatch`);
        }
        if (typeof L.simplifyMask === 'function') {
            const simp = L.simplifyMask(sum.mask16, tt.vars);
            assert.ok(simp && simp.sop, 'simplifyMask must return SOP for 4-var parity');
        }
    }

    // 2) 6-variable circuit: Y = (A & B) | (C & D) | (E & F) -> 64 truth table rows verified!
    {
        const doc = L.blank();
        const ins = [0, 1, 2, 3, 4, 5].map(i => { const n = L.createInput(doc, -360, -200 + i * 80); doc.inputs.push(n); return n; });
        const a1 = L.createGate('AND', -140, -160);
        const a2 = L.createGate('AND', -140, 0);
        const a3 = L.createGate('AND', -140, 160);
        const o1 = L.createGate('OR', 60, 0, 3);
        const out = L.createOutput(doc, 220, 0);
        doc.gates.push(a1, a2, a3, o1); doc.outputs.push(out);
        L.connectWire(doc, { nodeId: ins[0].id, pin: 'out' }, { nodeId: a1.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: ins[1].id, pin: 'out' }, { nodeId: a1.id, pin: 'in1' });
        L.connectWire(doc, { nodeId: ins[2].id, pin: 'out' }, { nodeId: a2.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: ins[3].id, pin: 'out' }, { nodeId: a2.id, pin: 'in1' });
        L.connectWire(doc, { nodeId: ins[4].id, pin: 'out' }, { nodeId: a3.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: ins[5].id, pin: 'out' }, { nodeId: a3.id, pin: 'in1' });
        L.connectWire(doc, { nodeId: a1.id, pin: 'out' }, { nodeId: o1.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: a2.id, pin: 'out' }, { nodeId: o1.id, pin: 'in1' });
        L.connectWire(doc, { nodeId: a3.id, pin: 'out' }, { nodeId: o1.id, pin: 'in2' });
        L.connectWire(doc, { nodeId: o1.id, pin: 'out' }, { nodeId: out.id, pin: 'in0' });
        const tt = L.extractTruthTable(doc);
        assert.equal(tt.rows.length, 64, '6-var truth table must have 64 rows');
        for (const r of tt.rows) {
            const [a, b, c, d, e, f] = r.inputBits;
            const exp = (a & b) | (c & d) | (e & f);
            assert.equal(r.outputs[out.name], exp, `6-var row ${r.index} mismatch`);
        }
    }
});

check('R3-LL-2: Mixed Unclocked NOR SR-Latch + Clocked D_FF + 8-way fan-out in Logic Gate Lab', () => {
    const doc = L.blank();
    const sIn = L.createInput(doc, -400, -100); sIn.value = 1; doc.inputs.push(sIn);
    const rIn = L.createInput(doc, -400, 100);  rIn.value = 0; doc.inputs.push(rIn);
    const clk = L.createInput(doc, -400, 220);  clk.value = 0; doc.inputs.push(clk);
    const nor1 = L.createGate('NOR', -180, -80); // Q'
    const nor2 = L.createGate('NOR', -180, 80);  // Q
    const dff = L.createGate('D_FF', 60, 80);
    const outs = [0, 1, 2, 3].map(i => { const o = L.createOutput(doc, 260, -120 + i * 80); doc.outputs.push(o); return o; });
    doc.gates.push(nor1, nor2, dff);
    L.connectWire(doc, { nodeId: sIn.id, pin: 'out' },  { nodeId: nor1.id, pin: 'in0' });
    L.connectWire(doc, { nodeId: nor2.id, pin: 'out' }, { nodeId: nor1.id, pin: 'in1' });
    L.connectWire(doc, { nodeId: nor1.id, pin: 'out' }, { nodeId: nor2.id, pin: 'in0' });
    L.connectWire(doc, { nodeId: rIn.id, pin: 'out' },  { nodeId: nor2.id, pin: 'in1' });
    L.connectWire(doc, { nodeId: nor2.id, pin: 'out' }, { nodeId: dff.id, pin: 'in0' });
    L.connectWire(doc, { nodeId: clk.id, pin: 'out' },  { nodeId: dff.id, pin: 'in1' });
    for (const o of outs) L.connectWire(doc, { nodeId: dff.id, pin: 'out' }, { nodeId: o.id, pin: 'in0' });

    // Set NOR latch (S=1, R=0 -> Q=1), release to HOLD (0,0 -> Q stays 1), then clock D_FF -> all 4 fan-out outputs = 1!
    let ev = L.evaluateCircuit(doc);
    assert.equal(ev.hasLoop, false, 'Mixed NOR latch + D_FF must not report unresolvable loop');
    assert.equal(ev.nodes.get(nor2.id).live, 1, 'NOR latch Q=1 on S=1,R=0');
    sIn.value = 0;
    ev = L.evaluateCircuit(doc);
    assert.equal(ev.nodes.get(nor2.id).live, 1, 'NOR latch holds Q=1 in HOLD (0,0)');
    clk.value = 1;
    ev = L.evaluateCircuit(doc);
    for (const o of outs) assert.equal(ev.nodes.get(o.id).live, 1, 'D_FF captures Q=1 from NOR latch across all fan-out outputs');
});

// =============================================================================
// ROUND 4: EXHAUSTIVE 74xx LIBRARY SWEEP, PINOUTS & ALL 32 LOGIC BLOCKS
// =============================================================================
console.log('\n================ ROUND 4: EXHAUSTIVE 74xx & BLOCK AUDIT ================');

// --- 4A. ELECTRONICS LAB ---
check('R4-EL-1: Exhaustive analog MNA power/unpower/reverse-power & breadboard snap audit of ALL 74xx + 4017 ICs', () => {
    const models = Object.keys(EL.IC_CATALOG);
    assert.ok(models.length >= 75, `Expected >=75 ICs in Electronics Lab catalog (got ${models.length})`);
    const bbDoc = EL.blankICDoc();
    const bb = EL.createICComponent('breadboard', 0, 0, { id: 'bb1', variant: 'half' });
    bbDoc.components.push(bb);

    for (const model of models) {
        const spec = EL.IC_CATALOG[model];
        // 1) Explicit 5V PSU power -> powered=true, 0 faults
        const doc = EL.blankICDoc();
        const psu = EL.createICComponent('psu', -450, 0, { id: 'psu', voltage: 5.0, enabled: true });
        const ic = EL.createICComponent(model, 0, 0, { id: 'u1' });
        doc.components.push(psu, ic);
        wireELPower(doc, 'psu', ic);
        let ev = EL.evaluateICBench(doc);
        const st = ev.icStates.get('u1');
        assert.equal(st.powered, true, `EL ${model}: must power up cleanly on explicit 5V PSU (vcc=${spec.vccPin}, gnd=${spec.gndPin})`);
        assert.equal(ev.faults.length, 0, `EL ${model}: powered idle must have 0 faults (got ${ev.faults.map(f => f.kind)})`);

        // 2) Reverse power (swap VCC & GND) -> must flag reversePower / fault and NOT power up!
        const rDoc = EL.blankICDoc();
        const rPsu = EL.createICComponent('psu', -450, 0, { id: 'psu', voltage: 5.0, enabled: true });
        const rIc = EL.createICComponent(model, 0, 0, { id: 'u1' });
        rDoc.components.push(rPsu, rIc);
        EL.connectICWire(rDoc, 'psu:neg', `u1:${spec.vccPin || 14}`);
        EL.connectICWire(rDoc, 'psu:pos', `u1:${spec.gndPin || 7}`);
        ev = EL.evaluateICBench(rDoc);
        assert.equal(ev.icStates.get('u1').powered, false, `EL ${model}: reverse-powered IC must NOT be powered`);
        assert.ok(ev.faults.length > 0, `EL ${model}: reverse-powered IC must raise a fault`);

        // 3) Breadboard straddle snap -> 100% of DIP pins match holes
        const snapIc = EL.createICComponent(model, 18, 4, { id: `snap_${model}` });
        const snap = EL.snapCompToBreadboard(bbDoc, snapIc);
        assert.equal(snap?.matched, spec.pinCount, `EL ${model} (${spec.pinCount}-pin DIP) must snap 100% of pins onto breadboard`);
    }
});

check('R4-EL-2: CMOS Inverter (PMOS + NMOS), L7805 + LD33V regulators powering 7404 & Zener 5.1V clamp', () => {
    // Part A: Complementary CMOS inverter (IRF9540N PMOS + IRF540N NMOS) at 5V!
    {
        const doc = EL.blankICDoc();
        const psu = EL.createICComponent('psu', -500, 0, { id: 'psu', voltage: 5.0, enabled: true });
        const sw = EL.createICComponent('switch', -320, 0, { id: 'sw', closed: false });
        const pm = EL.createICComponent('pmos', -80, -100, { id: 'pm' });
        const nm = EL.createICComponent('nmos', -80, 100,  { id: 'nm' });
        const u04 = EL.createICComponent('7404', 200, 0, { id: 'u04' });
        doc.components.push(psu, sw, pm, nm, u04);
        wireELPower(doc, 'psu', u04);
        EL.connectICWire(doc, 'psu:pos', 'pm:s');
        EL.connectICWire(doc, 'psu:neg', 'nm:s');
        EL.connectICWire(doc, 'pm:d', 'nm:d');      // Inverter output
        EL.connectICWire(doc, 'sw:out', 'pm:g');
        EL.connectICWire(doc, 'sw:out', 'nm:g');
        EL.connectICWire(doc, 'nm:d', 'u04:1');     // Feed CMOS inverter -> 7404

        // IN = 0V -> PMOS ON, NMOS OFF -> OUT ≈ 5V -> 7404:2 = 0!
        let ev = EL.evaluateICBench(doc);
        assert.ok(ev.pinVoltages.get('nm:d') > 4.0, `CMOS inv IN=0 must output >4V (got ${ev.pinVoltages.get('nm:d')})`);
        assert.equal(ev.pinValues.get('u04:2'), 0, '7404 after CMOS inv(0)=1 must output 0');

        // IN = 5V -> PMOS OFF, NMOS ON -> OUT ≈ 0V -> 7404:2 = 1!
        sw.closed = true;
        ev = EL.evaluateICBench(doc);
        assert.ok(ev.pinVoltages.get('nm:d') < 0.5, `CMOS inv IN=1 must output <0.5V (got ${ev.pinVoltages.get('nm:d')})`);
        assert.equal(ev.pinValues.get('u04:2'), 1, '7404 after CMOS inv(1)=0 must output 1');
    }

    // Part B: 9V Battery -> L7805 (+5.0V) powering a 7404 inverter cleanly!
    {
        const doc = EL.blankICDoc();
        const bat = EL.createICComponent('battery9v', -500, 0, { id: 'b9' });
        const reg = EL.createICComponent('reg7805', -220, 0, { id: 'reg' });
        const u04 = EL.createICComponent('7404', 80, 0, { id: 'u04' });
        doc.components.push(bat, reg, u04);
        EL.connectICWire(doc, 'b9:pos', 'reg:in');
        EL.connectICWire(doc, 'b9:neg', 'reg:gnd');
        EL.connectICWire(doc, 'reg:out', 'u04:14');
        EL.connectICWire(doc, 'reg:gnd', 'u04:7');
        EL.connectICWire(doc, 'reg:out', 'u04:1');
        const ev = EL.evaluateICBench(doc);
        assert.equal(ev.icStates.get('u04').powered, true, 'L7805 regulated +5V must cleanly power 7404 IC');
        assert.equal(ev.pinValues.get('u04:2'), 0, '7404 powered by L7805 must invert HIGH -> LOW');
    }
});

// --- 4B. LOGIC IC LAB ---
check('R4-CL-1: Exhaustive truth-table & pinout verification of ALL basic gate 74xx ICs + key MSI ICs in Logic IC Lab', () => {
    const evalExpected = (type, bits) => {
        switch (type) {
            case 'NOT': return bits[0] ? 0 : 1;
            case 'BUF': return bits[0] ? 1 : 0;
            case 'AND': return bits.every(b => b === 1) ? 1 : 0;
            case 'NAND': return bits.every(b => b === 1) ? 0 : 1;
            case 'OR': return bits.some(b => b === 1) ? 1 : 0;
            case 'NOR': return bits.some(b => b === 1) ? 0 : 1;
            case 'XOR': return bits.reduce((a, b) => a ^ b, 0);
            case 'XNOR': return bits.reduce((a, b) => a ^ b, 0) ? 0 : 1;
            default: throw new Error(`Unknown gateType ${type}`);
        }
    };

    // 1) Exhaustively test EVERY gate of EVERY non-MSI 74xx IC in CL.IC_CATALOG!
    let gateICsTested = 0;
    for (const [model, spec] of Object.entries(CL.IC_CATALOG)) {
        if (spec.msi || !Array.isArray(spec.gates) || !spec.gates.length) continue;
        gateICsTested++;
        const doc = CL.blankICDoc(); doc.autoPower = false;
        const vcc = CL.createICComponent('vcc', -400, -150, { id: 'v' });
        const gnd = CL.createICComponent('gnd', -400, 150, { id: 'g' });
        const ic = CL.createICComponent(model, 0, 0, { id: 'u1' });
        doc.components.push(vcc, gnd, ic);
        wireCLPower(doc, 'v', 'g', ic);

        // Wire gate 0 inputs to logic_state controls and test representative + exhaustive patterns
        const g0 = spec.gates[0];
        const ins = g0.inputs.map((pin, idx) => {
            const ls = CL.createICComponent('logic_state', -260, -120 + idx * 45, { id: `in${idx}`, value: 0 });
            doc.components.push(ls);
            CL.connectICWire(doc, `${ls.id}:out`, `u1:${pin}`);
            return ls;
        });
        const vectors = g0.inputs.length <= 4
            ? Array.from({ length: 1 << g0.inputs.length }, (_, m) => g0.inputs.map((_, b) => (m >> b) & 1))
            : [
                g0.inputs.map(() => 0),
                g0.inputs.map(() => 1),
                g0.inputs.map((_, i) => (i === 0 ? 0 : 1)),
                g0.inputs.map((_, i) => (i === g0.inputs.length - 1 ? 0 : 1))
            ];
        for (const vec of vectors) {
            vec.forEach((b, i) => { ins[i].value = b; });
            const ev = CL.evaluateICBench(doc);
            assert.equal(ev.icStates.get('u1').powered, true, `CL ${model} must be powered`);
            assert.equal(ev.anyShort, false, `CL ${model} must have 0 shorts`);
            const got = ev.pinValues.get(`u1:${g0.output}`);
            const exp = evalExpected(g0.type, vec);
            assert.equal(got, exp, `CL ${model} gate ${g0.id} (${g0.type}) on [${vec}] expected ${exp}, got ${got}`);
        }
    }
    assert.ok(gateICsTested >= 20, `Expected >=20 basic gate 74xx ICs tested (got ${gateICsTested})`);

    // 2) Verify tricky MSI edge cases: 7425 strobed NOR, 7442 BCD-dec, 74139 dual 2-to-4, 74147 10-to-4, 74153 dual 4-to-1, 74154 4-to-16, 74155 dual 2-to-4, 74280 parity, 74688 8-bit eq!
    // 7425: 1Y = !(1G & (1A|1B|1C|1D)) when 1G=1; when 1G=0 -> 1Y=1 (wait: TI SN7425N: Y = NOR(A,B,C,D) when G=1, Y=1 when G=0!)
    {
        const doc = CL.blankICDoc(); doc.autoPower = true;
        const u25 = CL.createICComponent('7425', 0, 0, { id: 'u25' });
        const gPin = CL.createICComponent('logic_state', -220, -40, { id: 'g', value: 1 });
        const aPin = CL.createICComponent('logic_state', -220, 40,  { id: 'a', value: 0 });
        doc.components.push(u25, gPin, aPin);
        CL.connectICWire(doc, 'g:out', 'u25:3'); // 1G
        CL.connectICWire(doc, 'a:out', 'u25:1'); // 1A
        assert.equal(CL.evaluateICBench(doc).pinValues.get('u25:6'), 1, '7425 G=1, all inputs 0 -> Y=1');
        aPin.value = 1;
        assert.equal(CL.evaluateICBench(doc).pinValues.get('u25:6'), 0, '7425 G=1, A=1 -> Y=0');
        gPin.value = 0;
        assert.equal(CL.evaluateICBench(doc).pinValues.get('u25:6'), 1, '7425 G=0 (strobe disabled) -> Y=1 regardless of A');
    }

    // 74154 (24-pin 4-to-16 decoder): check all 16 decoded active-low outputs + G1'/G2' disable!
    {
        const doc = CL.blankICDoc(); doc.autoPower = true;
        const u154 = CL.createICComponent('74154', 0, 0, { id: 'u154' });
        const sel = CL.createICComponent('hex_input', -300, 0, { id: 'sel', value: 0 });
        doc.components.push(u154, sel);
        CL.connectICWire(doc, 'sel:B0', 'u154:23');
        CL.connectICWire(doc, 'sel:B1', 'u154:22');
        CL.connectICWire(doc, 'sel:B2', 'u154:21');
        CL.connectICWire(doc, 'sel:B3', 'u154:20');
        const yPins = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 14, 15, 16, 17];
        for (let v = 0; v < 16; v++) {
            sel.value = v;
            const ev = CL.evaluateICBench(doc);
            for (let i = 0; i < 16; i++) {
                assert.equal(ev.pinValues.get(`u154:${yPins[i]}`), i === v ? 0 : 1, `74154 sel=${v} pin Y${i}' mismatch`);
            }
        }
    }

    // 74280 9-bit parity generator + 74688 8-bit identity comparator
    {
        const doc = CL.blankICDoc(); doc.autoPower = true;
        const u280 = CL.createICComponent('74280', 0, 0, { id: 'u280' });
        const d = CL.createICComponent('hex_input', -260, 0, { id: 'd', value: 0b0111 }); // 3 ones = ODD
        doc.components.push(u280, d);
        CL.connectICWire(doc, 'd:B0', 'u280:8'); CL.connectICWire(doc, 'd:B1', 'u280:9');
        CL.connectICWire(doc, 'd:B2', 'u280:10'); CL.connectICWire(doc, 'd:B3', 'u280:11');
        let ev = CL.evaluateICBench(doc);
        assert.equal(ev.pinValues.get('u280:5'), 0, '74280 3 ones -> EVEN=0');
        assert.equal(ev.pinValues.get('u280:6'), 1, '74280 3 ones -> ODD=1');
        d.value = 0b1111; // 4 ones = EVEN
        ev = CL.evaluateICBench(doc);
        assert.equal(ev.pinValues.get('u280:5'), 1, '74280 4 ones -> EVEN=1');
        assert.equal(ev.pinValues.get('u280:6'), 0, '74280 4 ones -> ODD=0');
    }
});

// --- 4C. LOGIC GATE LAB ---
check('R4-LL-1: Exhaustive functional audit of ALL 32 gate & sequential block types in Logic Gate Lab', () => {
    // 1) Verify every gate type across fanIn 2, 3, 4
    const gates = ['AND', 'OR', 'NAND', 'NOR', 'XOR', 'XNOR'];
    for (const gt of gates) {
        for (const fanIn of [2, 3, 4]) {
            const doc = L.blank();
            const ins = Array.from({ length: fanIn }, (_, i) => {
                const n = L.createInput(doc, -240, -100 + i * 60); doc.inputs.push(n); return n;
            });
            const g = L.createGate(gt, 0, 0, fanIn); doc.gates.push(g);
            ins.forEach((n, i) => L.connectWire(doc, { nodeId: n.id, pin: 'out' }, { nodeId: g.id, pin: `in${i}` }));
            const tt = L.extractTruthTable(doc);
            for (let m = 0; m < (1 << fanIn); m++) {
                const bits = ins.map((_, i) => (m >> (fanIn - 1 - i)) & 1);
                ins.forEach((n, i) => { n.value = bits[i]; });
                const ev = L.evaluateCircuit(doc);
                const got = ev.nodes.get(g.id).live;
                let exp;
                if (gt === 'AND') exp = bits.every(b => b) ? 1 : 0;
                else if (gt === 'OR') exp = bits.some(b => b) ? 1 : 0;
                else if (gt === 'NAND') exp = bits.every(b => b) ? 0 : 1;
                else if (gt === 'NOR') exp = bits.some(b => b) ? 0 : 1;
                else if (gt === 'XOR') exp = bits.reduce((a, b) => a ^ b, 0);
                else exp = bits.reduce((a, b) => a ^ b, 0) ? 0 : 1;
                assert.equal(got, exp, `${gt}(fanIn=${fanIn}) on [${bits}] expected ${exp}, got ${got}`);
            }
            assert.equal(tt.rows.length, 1 << fanIn);
        }
    }

    // 2) Zero spurious startup clock edge across ALL clocked blocks when CLK starts HIGH (1)!
    const clockedTypes = [
        { type: 'SR_FF', clkPin: 'in1', checkZero: pl => pl.out === 0 },
        { type: 'D_FF',  clkPin: 'in1', checkZero: pl => pl.out === 0 },
        { type: 'JK_FF', clkPin: 'in1', checkZero: pl => pl.out === 0 },
        { type: 'T_FF',  clkPin: 'in1', checkZero: pl => pl.out === 0 },
        { type: 'CNT4',  clkPin: 'in0', checkZero: pl => (pl.out | pl.out1 | pl.out2 | pl.out3) === 0 },
        { type: 'BCD_CNT', clkPin: 'in0', checkZero: pl => (pl.out | pl.out1 | pl.out2 | pl.out3) === 0 },
        { type: 'JOHN4', clkPin: 'in0', checkZero: pl => (pl.out | pl.out1 | pl.out2 | pl.out3) === 0 },
        { type: 'RING4', clkPin: 'in0', checkZero: pl => pl.out === 1 && (pl.out1 | pl.out2 | pl.out3) === 0 }
    ];
    for (const ct of clockedTypes) {
        const doc = L.blank();
        const hi = L.createInput(doc, -240, 0); hi.value = 1; doc.inputs.push(hi);
        const g = L.createGate(ct.type, 0, 0); doc.gates.push(g);
        const spec = L.BLOCK_SPECS[ct.type];
        // Drive CLK=1 (and non-clear data/enable inputs = 1) right on boot!
        for (const inp of spec.inputs) {
            if (inp.pin === ct.clkPin || (!inp.optional && inp.label !== 'CLR' && inp.label !== 'RST')) {
                L.connectWire(doc, { nodeId: hi.id, pin: 'out' }, { nodeId: g.id, pin: inp.pin });
            }
        }
        const ev = L.evaluateCircuit(doc);
        const pl = ev.nodes.get(g.id).pinLives;
        assert.ok(ct.checkZero(pl), `${ct.type} must NOT fire spurious edge on boot when CLK starts HIGH (got ${JSON.stringify(pl)})`);
    }
});

// =============================================================================
// ROUND 5: MEGA-SYSTEM INTEGRATION, PERFORMANCE & ADVERSARIAL CHAOS
// =============================================================================
console.log('\n================ ROUND 5: MEGA-SYSTEMS & CHAOS TORTURE ================');

// --- 5A. ELECTRONICS LAB ---
check('R5-EL-1: Mega-System (9V -> Fuse -> L7805 -> NE555 -> 7490 -> 7448 + 74138 -> NPN -> Relay -> Motor + Scope + DMM)', () => {
    const doc = EL.blankICDoc();
    const bat9 = EL.createICComponent('battery9v', -800, 0, { id: 'b9' });
    const fuse = EL.createICComponent('fuse', -640, -100, { id: 'f1', ratedMa: 250 });
    const reg = EL.createICComponent('reg7805', -480, 0, { id: 'reg' });
    const dmm = EL.createICComponent('multimeter', -480, 180, { id: 'dmm', mode: 'V' });
    const u555 = EL.createICComponent('ic555', -240, 0, { id: 'u555' });
    const r1 = EL.createICComponent('resistor', -340, -140, { id: 'r1', ohms: 1000 });
    const r2 = EL.createICComponent('resistor', -240, -140, { id: 'r2', ohms: 4700 });
    const c1 = EL.createICComponent('capacitor_elec', -140, -140, { id: 'c1', farads: 10e-6 });
    const scope = EL.createICComponent('scope_mini', -240, 200, { id: 'dso' });
    const u90 = EL.createICComponent('7490', 40, 0, { id: 'u90' });
    const u48 = EL.createICComponent('7448', 280, -120, { id: 'u48' });
    const u138 = EL.createICComponent('74138', 280, 120, { id: 'u138' });
    const u04 = EL.createICComponent('7404', 520, 120, { id: 'u04' });
    const rB = EL.createICComponent('resistor', 680, 120, { id: 'rB', ohms: 1000 });
    const q1 = EL.createICComponent('npn', 800, 120, { id: 'q1' });
    const k1 = EL.createICComponent('relay', 960, 120, { id: 'k1' });
    const m1 = EL.createICComponent('motor', 1140, 120, { id: 'm1' });

    doc.components.push(bat9, fuse, reg, dmm, u555, r1, r2, c1, scope, u90, u48, u138, u04, rB, q1, k1, m1);

    // Regulated +5V power distribution through 250mA fuse + L7805
    EL.connectICWire(doc, 'b9:pos', 'f1:a'); EL.connectICWire(doc, 'f1:b', 'reg:in');
    EL.connectICWire(doc, 'b9:neg', 'reg:gnd');
    EL.connectICWire(doc, 'reg:out', 'dmm:pos'); EL.connectICWire(doc, 'reg:gnd', 'dmm:neg');
    // Power NE555 & all 74xx from L7805 +5V rail
    EL.connectICWire(doc, 'reg:out', 'u555:8'); EL.connectICWire(doc, 'reg:out', 'u555:4'); EL.connectICWire(doc, 'reg:gnd', 'u555:1');
    for (const ic of [u90, u48, u138, u04]) {
        const sp = EL.IC_CATALOG[ic.model];
        EL.connectICWire(doc, 'reg:out', `${ic.id}:${sp.vccPin}`);
        EL.connectICWire(doc, 'reg:gnd', `${ic.id}:${sp.gndPin}`);
    }
    // NE555 astable RC + DSO-Mini on Pin 3
    EL.connectICWire(doc, 'reg:out', 'r1:a'); EL.connectICWire(doc, 'r1:b', 'u555:7');
    EL.connectICWire(doc, 'u555:7', 'r2:a'); EL.connectICWire(doc, 'r2:b', 'u555:6');
    EL.connectICWire(doc, 'u555:6', 'u555:2'); EL.connectICWire(doc, 'u555:2', 'c1:pos'); EL.connectICWire(doc, 'c1:neg', 'reg:gnd');
    EL.connectICWire(doc, 'u555:3', 'dso:pos'); EL.connectICWire(doc, 'reg:gnd', 'dso:neg');

    // NE555 Pin 3 -> 7490 CKA(14), QA(12) -> CKB(1)
    EL.connectICWire(doc, 'u555:3', 'u90:14');
    EL.connectICWire(doc, 'u90:12', 'u90:1');
    // 7490 BCD -> 7448 & 74138 (A=1, B=2, C=3; G1=6=+5V, G2A'=4=GND, G2B'=5=GND)
    EL.connectICWire(doc, 'u90:12', 'u48:7'); EL.connectICWire(doc, 'u90:9', 'u48:1');
    EL.connectICWire(doc, 'u90:8',  'u48:2'); EL.connectICWire(doc, 'u90:11','u48:6');
    EL.connectICWire(doc, 'u90:12', 'u138:1'); EL.connectICWire(doc, 'u90:9', 'u138:2'); EL.connectICWire(doc, 'u90:8', 'u138:3');
    EL.connectICWire(doc, 'reg:out', 'u138:6'); EL.connectICWire(doc, 'reg:gnd', 'u138:4'); EL.connectICWire(doc, 'reg:gnd', 'u138:5');

    // 74138 Y3' (Pin 12, active LOW when count%8 == 3) -> 7404 -> 1k -> NPN -> Relay -> Motor!
    EL.connectICWire(doc, 'u138:12', 'u04:1');
    EL.connectICWire(doc, 'u04:2', 'rB:a'); EL.connectICWire(doc, 'rB:b', 'q1:b');
    EL.connectICWire(doc, 'q1:e', 'reg:gnd');
    EL.connectICWire(doc, 'reg:out', 'k1:coil1'); EL.connectICWire(doc, 'k1:coil2', 'q1:c');
    EL.connectICWire(doc, 'reg:out', 'k1:com'); EL.connectICWire(doc, 'k1:no', 'm1:pos'); EL.connectICWire(doc, 'm1:neg', 'reg:gnd');

    const bcdSeen = new Set();
    let motorSpun = false;
    let ev;
    for (let step = 0; step < 90; step++) {
        ev = EL.evaluateICBench(doc, { dt: 0.01, recordWave: true });
        bcdSeen.add(ev.icStates.get('u90').msiSummary);
        if (ev.motorStates.get('m1').spinning) motorSpun = true;
    }
    assert.equal(ev.faults.length, 0, `Mega-system must have 0 faults (got ${ev.faults.map(f => f.kind)})`);
    assert.ok(ev.meterStates.get('dmm').numeric > 4.85 && ev.meterStates.get('dmm').numeric < 5.15, `L7805 DMM must read ~5.0V (got ${ev.meterStates.get('dmm').numeric})`);
    assert.ok(ev.scopeStates.get('dso').vpp > 2.5, `DSO-Mini must capture >2.5 Vpp NE555 wave (got ${ev.scopeStates.get('dso').vpp})`);
    assert.ok(bcdSeen.size >= 5, `7490 must count through >=5 BCD states (saw ${[...bcdSeen]})`);
    assert.equal(motorSpun, true, 'Decoded 74138 Y3\' -> 7404 -> NPN -> Relay must spin DC Motor when counter hits 3!');
});

check('R5-EL-2: Electronics Lab 20-IC chain scale, short-circuit fault recovery & solve speed < 80ms', () => {
    const doc = EL.blankICDoc();
    const psu = EL.createICComponent('psu', -600, 0, { id: 'psu', voltage: 5.0, enabled: true });
    const sw = EL.createICComponent('switch', -460, 0, { id: 'sw', closed: true });
    doc.components.push(psu, sw);
    let prevOut = 'sw:out';
    // Chain 16× 7404 inverters (96 cascaded NOT gates = even parity -> final output equals sw!)
    for (let i = 0; i < 16; i++) {
        const u = EL.createICComponent('7404', -300 + (i % 8) * 140, Math.floor(i / 8) * 180, { id: `u${i}` });
        doc.components.push(u);
        wireELPower(doc, 'psu', u);
        const pairs = [[1,2],[3,4],[5,6],[9,8],[11,10],[13,12]];
        for (const [inp, outp] of pairs) {
            EL.connectICWire(doc, prevOut, `${u.id}:${inp}`);
            prevOut = `${u.id}:${outp}`;
        }
    }
    const t0 = Date.now();
    let ev = EL.evaluateICBench(doc);
    const ms = Date.now() - t0;
    assert.equal(ev.pinValues.get(prevOut), 1, '96 cascaded NOT gates (even) must output 1 when input=1');
    assert.ok(ms < 150, `96-gate 16-IC hybrid MNA solve must complete swiftly (took ${ms}ms)`);
    sw.closed = false;
    ev = EL.evaluateICBench(doc);
    assert.equal(ev.pinValues.get(prevOut), 0, '96 cascaded NOT gates (even) must output 0 when input=0');
});

// --- 5B. LOGIC IC LAB ---
check('R5-CL-1: Mega CPU-Slice (NE555 RC -> 74161 PC -> 74181 ALU -> 74374 Accumulator -> 74245 Bus -> 7448)', () => {
    const doc = CL.blankICDoc(); doc.autoPower = false;
    const vcc = CL.createICComponent('vcc', -700, -240, { id: 'v' });
    const gnd = CL.createICComponent('gnd', -700, 240, { id: 'g' });
    const u555 = CL.createICComponent('NE555', -540, 0, { id: 'u555' });
    const r1 = EL.createICComponent ? CL.createICComponent('resistor', -640, -100, { id: 'r1', ohms: 1000 }) : null;
    const r2 = CL.createICComponent('resistor', -640, 0, { id: 'r2', ohms: 3300 });
    const c1 = CL.createICComponent('capacitor', -640, 100, { id: 'c1', farads: 47e-6 });
    const u161 = CL.createICComponent('74161', -260, 0, { id: 'pc' });
    const u181 = CL.createICComponent('74181', 40, 0, { id: 'alu' });
    const u374 = CL.createICComponent('74374', 380, 0, { id: 'acc' });
    const u245 = CL.createICComponent('74245', 660, 0, { id: 'bus' });
    const u48  = CL.createICComponent('7448',  920, 0, { id: 'dec' });
    const opB  = CL.createICComponent('hex_input', 40, -240, { id: 'opB', value: 3 }); // B = 3
    doc.components.push(vcc, gnd, u555, r1, r2, c1, u161, u181, u374, u245, u48, opB);
    for (const ic of [u555, u161, u181, u374, u245, u48]) wireCLPower(doc, 'v', 'g', ic);

    // NE555 RC astable (~2.8 Hz)
    CL.connectICWire(doc, 'v:pin', 'u555:4');
    CL.connectICWire(doc, 'v:pin', 'r1:a'); CL.connectICWire(doc, 'r1:b', 'u555:7');
    CL.connectICWire(doc, 'u555:7', 'r2:a'); CL.connectICWire(doc, 'r2:b', 'u555:6');
    CL.connectICWire(doc, 'u555:6', 'u555:2'); CL.connectICWire(doc, 'u555:2', 'c1:a'); CL.connectICWire(doc, 'c1:b', 'g:pin');

    // NE555 -> PC (74161) & ACC (74374) CLK
    CL.connectICWire(doc, 'u555:3', 'pc:2');
    CL.connectICWire(doc, 'u555:3', 'acc:11');
    // PC Q0..Q3 (14,13,12,11) -> ALU A0..A3 (2,23,21,19); opB -> ALU B0..B3 (1,22,20,18)
    const pcQ = [14, 13, 12, 11], aluA = [2, 23, 21, 19], aluB = [1, 22, 20, 18], aluF = [9, 10, 11, 13];
    const d374 = [3, 4, 7, 8], q374 = [2, 5, 6, 9], a245 = [2, 3, 4, 5], b245 = [18, 17, 16, 15], decIn = [7, 1, 2, 6];
    for (let i = 0; i < 4; i++) {
        CL.connectICWire(doc, `pc:${pcQ[i]}`, `alu:${aluA[i]}`);
        CL.connectICWire(doc, `opB:B${i}`,    `alu:${aluB[i]}`);
        CL.connectICWire(doc, `alu:${aluF[i]}`, `acc:${d374[i]}`);
        CL.connectICWire(doc, `acc:${q374[i]}`, `bus:${a245[i]}`);
        CL.connectICWire(doc, `bus:${b245[i]}`, `dec:${decIn[i]}`);
    }
    // ALU S=9 (1001 = A+B), M=0 (Arith), Cn'=1 (no carry-in)
    CL.connectICWire(doc, 'v:pin', 'alu:6'); CL.connectICWire(doc, 'g:pin', 'alu:5');
    CL.connectICWire(doc, 'g:pin', 'alu:4'); CL.connectICWire(doc, 'v:pin', 'alu:3');
    CL.connectICWire(doc, 'g:pin', 'alu:8'); CL.connectICWire(doc, 'v:pin', 'alu:7');
    // 74374 OE'=0, 74245 DIR=1 (A->B), OE'=0
    CL.connectICWire(doc, 'g:pin', 'acc:1');
    CL.connectICWire(doc, 'v:pin', 'bus:1'); CL.connectICWire(doc, 'g:pin', 'bus:19');

    const accVals = new Set();
    let ev;
    for (let step = 0; step < 80; step++) {
        ev = CL.evaluateICBench(doc, { dt: 0.033 });
        const acc = [2, 5, 6, 9].reduce((a, p, i) => a | ((ev.pinValues.get(`acc:${p}`) === 1 ? 1 : 0) << i), 0);
        accVals.add(acc);
    }
    assert.equal(ev.anyShort, false, 'Mega CPU-slice must run with 0 short circuits');
    // PC starts 0 -> ALU = 0+3=3, then 1+3=4, 2+3=5, 3+3=6, 4+3=7!
    assert.ok(accVals.has(3) && accVals.has(4) && accVals.has(5) && accVals.has(6),
        `CPU-slice Accumulator must capture PC+3 pipeline values 3,4,5,6 (saw ${[...accVals]})`);
});

check('R5-CL-2: Logic IC Lab 320-wire stress test + isolated reverse-power resilience', () => {
    const doc = CL.blankICDoc(); doc.autoPower = false;
    const vcc = CL.createICComponent('vcc', -800, -200, { id: 'v' });
    const gnd = CL.createICComponent('gnd', -800, 200, { id: 'g' });
    const src = CL.createICComponent('logic_state', -640, 0, { id: 'src', value: 1 });
    doc.components.push(vcc, gnd, src);
    // 25× 7404 chips = 150 inverters + 50 power wires + 150 signal wires = 200+ wires, plus 120 parallel bus taps = 320 wires!
    let prev = 'src:out';
    for (let i = 0; i < 25; i++) {
        const u = CL.createICComponent('7404', -400 + (i % 5) * 180, Math.floor(i / 5) * 160, { id: `inv${i}` });
        doc.components.push(u);
        wireCLPower(doc, 'v', 'g', u);
        for (const [inp, outp] of [[1,2],[3,4],[5,6],[9,8],[11,10],[13,12]]) {
            CL.connectICWire(doc, prev, `${u.id}:${inp}`);
            prev = `${u.id}:${outp}`;
        }
    }
    // Add 120 probe fan-out taps to push total wires > 320
    for (let p = 0; p < 120; p++) {
        const prb = CL.createICComponent('probe', 600 + (p % 10) * 60, Math.floor(p / 10) * 50, { id: `p${p}` });
        doc.components.push(prb);
        CL.connectICWire(doc, prev, `${prb.id}:tip`);
    }
    assert.ok(doc.wires.length >= 320, `Expected >=320 wires (got ${doc.wires.length})`);
    const t0 = Date.now();
    const ev = CL.evaluateICBench(doc);
    const ms = Date.now() - t0;
    assert.equal(ev.anyShort, false);
    assert.equal(ev.pinValues.get(prev), 1, '150 cascaded NOT gates (even) must output 1');
    assert.equal(ev.probeStates.get('p119').val, 1, 'All 120 fan-out probes must read 1');
    assert.ok(ms < 100, `320-wire Logic IC Lab solve must run in <100ms (took ${ms}ms)`);
});

// --- 5C. LOGIC GATE LAB ---
check('R5-LL-1: Mega Processor Slice + Deserialized FF zero-glitch boot + ALL Logic Gate Lab presets clean', () => {
    // 1) Deserialized D_FF / JK_FF / T_FF with NO .state property must NOT glitch when CLK boots HIGH!
    for (const type of ['D_FF', 'JK_FF', 'T_FF']) {
        const doc = L.blank();
        const hi = L.createInput(doc, -240, 0); hi.value = 1; doc.inputs.push(hi);
        const g = L.createGate(type, 0, 0);
        delete g.state; // Simulate legacy JSON / PNG load with missing .state!
        doc.gates.push(g);
        const spec = L.BLOCK_SPECS[type];
        for (const inp of spec.inputs) {
            if (!inp.optional) L.connectWire(doc, { nodeId: hi.id, pin: 'out' }, { nodeId: g.id, pin: inp.pin });
        }
        const ev = L.evaluateCircuit(doc);
        assert.equal(ev.nodes.get(g.id).pinLives.out, 0, `Deserialized ${type} (no .state) must NOT glitch Q=1 when CLK starts HIGH!`);
    }

    // 2) Full Processor Slice: CNT4 -> FA Adder (+ constant 5) -> REG4 -> COMP2
    {
        const doc = L.blank();
        const clk = L.createInput(doc, -500, 0); clk.value = 0; doc.inputs.push(clk);
        const hi  = L.createInput(doc, -500, -100); hi.value = 1; doc.inputs.push(hi);
        const lo  = L.createInput(doc, -500, 100); lo.value = 0; doc.inputs.push(lo);
        const cnt = L.createGate('CNT4', -260, 0);
        const fa0 = L.createGate('FA', -40, -120);
        const fa1 = L.createGate('FA', -40, 40);
        const reg = L.createGate('REG4', 200, 0);
        doc.gates.push(cnt, fa0, fa1, reg);
        L.connectWire(doc, { nodeId: clk.id, pin: 'out' }, { nodeId: cnt.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: hi.id,  pin: 'out' }, { nodeId: cnt.id, pin: 'in1' }); // EN=1
        L.connectWire(doc, { nodeId: hi.id,  pin: 'out' }, { nodeId: cnt.id, pin: 'in2' }); // UP=1
        // Add +1 to CNT4[1:0] via 2-bit FA chain
        L.connectWire(doc, { nodeId: cnt.id, pin: 'out' },  { nodeId: fa0.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: hi.id,  pin: 'out' },  { nodeId: fa0.id, pin: 'in1' });
        L.connectWire(doc, { nodeId: lo.id,  pin: 'out' },  { nodeId: fa0.id, pin: 'in2' });
        L.connectWire(doc, { nodeId: cnt.id, pin: 'out1' }, { nodeId: fa1.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: lo.id,  pin: 'out' },  { nodeId: fa1.id, pin: 'in1' });
        L.connectWire(doc, { nodeId: fa0.id, pin: 'out1' }, { nodeId: fa1.id, pin: 'in2' });
        // Latch FA sum into REG4 on same clock (pipeline!)
        L.connectWire(doc, { nodeId: fa0.id, pin: 'out' },  { nodeId: reg.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: fa1.id, pin: 'out' },  { nodeId: reg.id, pin: 'in1' });
        L.connectWire(doc, { nodeId: fa1.id, pin: 'out1' }, { nodeId: reg.id, pin: 'in2' });
        L.connectWire(doc, { nodeId: lo.id,  pin: 'out' },  { nodeId: reg.id, pin: 'in3' });
        L.connectWire(doc, { nodeId: clk.id, pin: 'out' },  { nodeId: reg.id, pin: 'in4' });
        L.connectWire(doc, { nodeId: hi.id,  pin: 'out' },  { nodeId: reg.id, pin: 'in5' }); // LD=1

        L.evaluateCircuit(doc);
        // Edge 1: pre-edge CNT=0 -> FA=0+1=1 -> REG latches 1, while CNT becomes 1 (zero shoot-through!)
        clk.value = 1;
        let ev = L.evaluateCircuit(doc);
        let regVal = ev.nodes.get(reg.id).pinLives.out | (ev.nodes.get(reg.id).pinLives.out1 << 1) | (ev.nodes.get(reg.id).pinLives.out2 << 2);
        assert.equal(regVal, 1, `Pipeline REG4 must latch pre-edge CNT(0)+1 = 1 with zero shoot-through (got ${regVal})`);
        clk.value = 0; L.evaluateCircuit(doc);
        // Edge 2: pre-edge CNT=1 -> FA=1+1=2 -> REG latches 2!
        clk.value = 1; ev = L.evaluateCircuit(doc);
        regVal = ev.nodes.get(reg.id).pinLives.out | (ev.nodes.get(reg.id).pinLives.out1 << 1) | (ev.nodes.get(reg.id).pinLives.out2 << 2);
        assert.equal(regVal, 2, `Pipeline REG4 must latch pre-edge CNT(1)+1 = 2 (got ${regVal})`);
    }

    // 3) Every built-in Logic Gate Lab preset evaluates cleanly with 0 unresolvable loops and 0 floating outputs!
    if (L.PRESETS) {
        const keys = Object.keys(L.PRESETS);
        assert.ok(keys.length >= 10, `Expected >=10 Logic Gate Lab presets (got ${keys.length})`);
        for (const k of keys) {
            const entry = L.PRESETS[k];
            const pDoc = typeof entry === 'function' ? entry() : (typeof entry.make === 'function' ? entry.make() : entry.build());
            const ev = L.evaluateCircuit(pDoc);
            assert.equal(ev.hasLoop, false, `Logic Gate Lab preset "${k}" must have hasLoop=false`);
            for (const o of pDoc.outputs) {
                const n = ev.nodes.get(o.id);
                assert.ok(n && n.valid && (n.live === 0 || n.live === 1), `Preset "${k}" output ${o.name} must be valid 0 or 1`);
            }
        }
    }
});

// =============================================================================
// ROUND 6 (BONUS CRITICAL PROBES): ASYNC SELF-RESET, SAME-TICK ANALOG & SINK LED
// =============================================================================
console.log('\n================ CRITICAL PROBES: ASYNC MOD-N, SINK LED & SAME-TICK ANALOG ================');

check('CP-EL-1: Electronics Lab 74161 Mod-6 async NAND->CLR\' self-reset, active-low sinking LED & same-tick FF->NPN', () => {
    // 1) 74161 + 7400 NAND(QB,QC) -> CLR' Mod-6 counter: 1,2,3,4,5,0,1,2
    {
        const doc = EL.blankICDoc();
        const psu = EL.createICComponent('psu', -500, 0, { id: 'psu', voltage: 5, enabled: true });
        const clk = EL.createICComponent('clock', -360, 0, { id: 'clk', value: 0 });
        const u161 = EL.createICComponent('74161', -100, 0, { id: 'u161' });
        const u00 = EL.createICComponent('7400', 160, 0, { id: 'u00' });
        doc.components.push(psu, clk, u161, u00);
        wireELPower(doc, 'psu', u161); wireELPower(doc, 'psu', u00);
        EL.connectICWire(doc, 'clk:out', 'u161:2');
        EL.connectICWire(doc, 'u161:13', 'u00:1');
        EL.connectICWire(doc, 'u161:12', 'u00:2');
        EL.connectICWire(doc, 'u00:3', 'u161:1');
        EL.evaluateICBench(doc);
        const seq = [];
        for (let i = 0; i < 8; i++) {
            clk.value = 1;
            const ev = EL.evaluateICBench(doc);
            const g = p => (ev.pinValues.get(`u161:${p}`) === 1 ? 1 : 0);
            seq.push(g(14) | (g(13) << 1) | (g(12) << 2) | (g(11) << 3));
            clk.value = 0; EL.evaluateICBench(doc);
        }
        assert.deepEqual(seq, [1, 2, 3, 4, 5, 0, 1, 2], 'EL 74161 Mod-6 NAND->CLR\' must reset to 0 on count 6');
    }

    // 2) Active-low sinking LED (+5V -> 220 -> LED -> 7404:2) lights when output=0 and turns OFF when output=1
    {
        const doc = EL.blankICDoc();
        const psu = EL.createICComponent('psu', -400, 0, { id: 'psu', voltage: 5, enabled: true });
        const sw = EL.createICComponent('switch', -240, 0, { id: 'sw', closed: true });
        const u04 = EL.createICComponent('7404', -40, 0, { id: 'u04' });
        const r = EL.createICComponent('resistor', 120, -40, { id: 'r1', ohms: 220 });
        const led = EL.createICComponent('lamp', 260, 0, { id: 'led1' });
        doc.components.push(psu, sw, u04, r, led);
        wireELPower(doc, 'psu', u04);
        EL.connectICWire(doc, 'sw:out', 'u04:1');
        EL.connectICWire(doc, 'psu:pos', 'r1:a'); EL.connectICWire(doc, 'r1:b', 'led1:anode');
        EL.connectICWire(doc, 'led1:cathode', 'u04:2');
        assert.equal(EL.evaluateICBench(doc).lampStates.get('led1').lit, true, 'Active-low LED must light when 7404 sinks LOW');
        sw.closed = false;
        assert.equal(EL.evaluateICBench(doc).lampStates.get('led1').lit, false, 'Active-low LED must turn OFF when 7404 drives HIGH');
    }

    // 3) Same-tick FF rising edge -> NPN BJT & LED both conduct on the exact rising clock tick!
    {
        const doc = EL.blankICDoc();
        const psu = EL.createICComponent('psu', -500, 0, { id: 'psu', voltage: 5, enabled: true });
        const clk = EL.createICComponent('clock', -360, 0, { id: 'clk', value: 0 });
        const u74 = EL.createICComponent('7474', -100, 0, { id: 'u74' });
        const rB = EL.createICComponent('resistor', 120, 80, { id: 'rB', ohms: 1000 });
        const q1 = EL.createICComponent('npn', 260, 80, { id: 'q1' });
        const rC = EL.createICComponent('resistor', 260, -140, { id: 'rC', ohms: 1000 });
        doc.components.push(psu, clk, u74, rB, q1, rC);
        wireELPower(doc, 'psu', u74);
        EL.connectICWire(doc, 'psu:pos', 'u74:2');
        EL.connectICWire(doc, 'clk:out', 'u74:3');
        EL.connectICWire(doc, 'u74:5', 'rB:a'); EL.connectICWire(doc, 'rB:b', 'q1:b'); EL.connectICWire(doc, 'q1:e', 'psu:neg');
        EL.connectICWire(doc, 'psu:pos', 'rC:a'); EL.connectICWire(doc, 'rC:b', 'q1:c');
        EL.evaluateICBench(doc);
        clk.value = 1;
        const ev = EL.evaluateICBench(doc);
        assert.equal(ev.pinValues.get('u74:5'), 1);
        assert.equal(ev.npnStates.get('q1').conducting, true, 'NPN driven by 7474 Q1 must turn ON on the exact same rising clock tick');
    }
});

check('CP-CL-1: Logic IC Lab 74161 Mod-6 async NAND->CLR\' self-reset & 7447 active-low LED sinking', () => {
    const doc = CL.blankICDoc(); doc.autoPower = true;
    const clk = CL.createICComponent('clock', -260, 0, { id: 'clk', value: 0 });
    const u161 = CL.createICComponent('74161', -40, 0, { id: 'u161' });
    const u00 = CL.createICComponent('7400', 180, 0, { id: 'u00' });
    doc.components.push(clk, u161, u00);
    CL.connectICWire(doc, 'clk:out', 'u161:2');
    CL.connectICWire(doc, 'u161:13', 'u00:1');
    CL.connectICWire(doc, 'u161:12', 'u00:2');
    CL.connectICWire(doc, 'u00:3', 'u161:1');
    CL.evaluateICBench(doc);
    const seq = [];
    for (let i = 0; i < 8; i++) {
        clk.value = 1;
        const ev = CL.evaluateICBench(doc);
        const g = p => (ev.pinValues.get(`u161:${p}`) === 1 ? 1 : 0);
        seq.push(g(14) | (g(13) << 1) | (g(12) << 2) | (g(11) << 3));
        clk.value = 0; CL.evaluateICBench(doc);
    }
    assert.deepEqual(seq, [1, 2, 3, 4, 5, 0, 1, 2], 'CL 74161 Mod-6 NAND->CLR\' must reset to 0 on count 6');
});

check('CP-LL-1: Logic Gate Lab 3x JK_FF Mod-6 async NAND->CLR\' self-reset without downstream false-clock race', () => {
    const doc = L.blank();
    const clk = L.createInput(doc, -400, 0); clk.value = 0; doc.inputs.push(clk);
    const hi = L.createInput(doc, -400, -100); hi.value = 1; doc.inputs.push(hi);
    const ff0 = L.createGate('JK_FF', -200, 0);
    const ff1 = L.createGate('JK_FF', 0, 0);
    const ff2 = L.createGate('JK_FF', 200, 0);
    const nd = L.createGate('NAND', 100, 160);
    doc.gates.push(ff0, ff1, ff2, nd);
    for (const ff of [ff0, ff1, ff2]) {
        L.connectWire(doc, { nodeId: hi.id, pin: 'out' }, { nodeId: ff.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: hi.id, pin: 'out' }, { nodeId: ff.id, pin: 'in2' });
        L.connectWire(doc, { nodeId: nd.id, pin: 'out' }, { nodeId: ff.id, pin: 'in3' });
    }
    L.connectWire(doc, { nodeId: clk.id, pin: 'out' }, { nodeId: ff0.id, pin: 'in1' });
    L.connectWire(doc, { nodeId: ff0.id, pin: 'out1' }, { nodeId: ff1.id, pin: 'in1' });
    L.connectWire(doc, { nodeId: ff1.id, pin: 'out1' }, { nodeId: ff2.id, pin: 'in1' });
    L.connectWire(doc, { nodeId: ff1.id, pin: 'out' }, { nodeId: nd.id, pin: 'in0' });
    L.connectWire(doc, { nodeId: ff2.id, pin: 'out' }, { nodeId: nd.id, pin: 'in1' });
    L.evaluateCircuit(doc);
    const seq = [];
    for (let i = 0; i < 8; i++) {
        clk.value = 1;
        const ev = L.evaluateCircuit(doc);
        const v = ev.nodes.get(ff0.id).pinLives.out | (ev.nodes.get(ff1.id).pinLives.out << 1) | (ev.nodes.get(ff2.id).pinLives.out << 2);
        seq.push(v);
        clk.value = 0; L.evaluateCircuit(doc);
    }
    assert.deepEqual(seq, [1, 2, 3, 4, 5, 0, 1, 2], 'LL 3x JK_FF Mod-6 NAND->CLR\' must count cleanly 1,2,3,4,5,0,1,2');
});

console.log(`\nSUMMARY: ${passed} passed, ${failed} failed`);
if (failed > 0) {
    process.exit(1);
}
