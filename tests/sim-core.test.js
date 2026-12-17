'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const SimCore = require('../js/sim-core.js');
const DC = require('../js/dc-circuit-solver.js');
require('../js/dc-circuit-presets.js');
const EL = require('../js/logic-ic-lab.js');
const CL = require('../js/logic-ic-classic.js');

let passed = 0;
function check(name, fn) {
    fn();
    passed++;
    console.log(`PASS ${name}`);
}

// ─── 1. SimCore Unit Checks ───────────────────────────────────────────────
check('IslandNodalSolver 1-node fast path & multi-island partitioning with dirty LU cache', () => {
    const s = new SimCore.IslandNodalSolver(4);
    s.stampNortonSource(0, -1, 5.0, 1000);
    s.stampG(0, -1, 1 / 1000);

    s.stampNortonSource(1, -1, 10.0, 1e-3);
    s.stampG(1, 2, 1 / 1000);
    s.stampG(2, 3, 1 / 1000);
    s.stampG(3, -1, 1 / 2000);

    const v1 = s.solve();
    assert.equal(s.islands.length, 2, 'must partition into 2 independent islands');
    assert.equal(s.factorCount, 1, '1-node island skips LU; only 3-node island factors');
    assert.ok(Math.abs(v1[0] - 2.5) < 1e-6);
    assert.ok(Math.abs(v1[2] - 7.5) < 1e-3);
    assert.ok(Math.abs(v1[3] - 5.0) < 1e-3);

    const prevFactors = s.factorCount;
    s.clearRHSOnly();
    s.stampI(0, -1, 5.0 / 1000);
    s.stampI(1, -1, 20.0 / 1e-3);
    const v2 = s.solve();
    assert.equal(s.factorCount, prevFactors, 'RHS-only change must reuse cached LU factorization');
    assert.ok(Math.abs(v2[3] - 10.0) < 1e-2);
});

check('ReactiveCompanion decouples ESR from stored capacitor voltage', () => {
    const { vCap, iBranch } = SimCore.ReactiveCompanion.updateCapVoltage(0, 5.0, 1e-3, 1e-3, 0.5);
    assert.ok(Math.abs(iBranch - 10 / 3) < 1e-6);
    assert.ok(Math.abs(vCap - 10 / 3) < 1e-6, `Stored vCap must be 3.333V (not 5.0V), got ${vCap}`);
});

check('MixedSignalBridge enforces TTL, CMOS (3-15V), and Schmitt hysteresis', () => {
    const ttl = SimCore.MixedSignalBridge.getFamily('7400');
    const cmos = SimCore.MixedSignalBridge.getFamily('4017');
    const schmitt = SimCore.MixedSignalBridge.getFamily('7414');

    assert.equal(SimCore.MixedSignalBridge.isPowerValid(9.0, cmos).powered, true, 'CD4017 must operate at 9V');
    assert.equal(SimCore.MixedSignalBridge.isPowerValid(9.0, ttl).burnedOut, true, 'TTL 7400 must burn out at 9V');

    assert.equal(SimCore.MixedSignalBridge.classifyVoltage(0.5, null, schmitt, 5.0), 0);
    assert.equal(SimCore.MixedSignalBridge.classifyVoltage(1.3, 0, schmitt, 5.0), 0);
    assert.equal(SimCore.MixedSignalBridge.classifyVoltage(1.8, 0, schmitt, 5.0), 1);
    assert.equal(SimCore.MixedSignalBridge.classifyVoltage(1.3, 1, schmitt, 5.0), 1);
    assert.equal(SimCore.MixedSignalBridge.classifyVoltage(0.8, 1, schmitt, 5.0), 0);
});

check('NE555Core astable RC oscillator matches f = 1.44 / ((R1 + 2*R2) * C) analytically', () => {
    const R1 = 10000, R2 = 10000, C = 10e-6, VCC = 5.0;
    const solver = new SimCore.IslandNodalSolver(3);
    let vCap = 0, q = 1, highTime = 0, lowTime = 0, risingEdges = 0, prevQ = q;
    const dt = 0.0005, totalTime = 2.0;

    for (let t = 0; t < totalTime; t += dt) {
        solver.clearAllStamps();
        solver.stampNortonSource(0, -1, VCC, 1e-3);
        solver.stampG(0, 1, 1 / R1);
        solver.stampG(1, 2, 1 / R2);
        const cap = SimCore.ReactiveCompanion.capCompanionBE(C, dt, vCap, 0.01);
        solver.stampG(2, -1, cap.gEq);
        solver.stampI(2, -1, cap.iEq);
        if (q === 0) solver.stampG(1, -1, 1 / SimCore.NE555Core.R_DISCH_ON);

        const x = solver.solve();
        vCap = SimCore.ReactiveCompanion.updateCapVoltage(vCap, x[2], C, dt, 0.01).vCap;
        q = SimCore.NE555Core.evaluateLatch(q, {
            vVcc: x[0], vGnd: 0, vCtrl: VCC * 2 / 3, vThrs: x[2], vTrig: x[2], vRst: VCC, rstConnected: true
        }).q;

        if (t > 0.35) {
            if (q === 1) highTime += dt; else lowTime += dt;
            if (prevQ === 0 && q === 1) risingEdges++;
        }
        prevQ = q;
    }

    const measFreq = risingEdges / (totalTime - 0.35);
    const measDuty = highTime / (highTime + lowTime);
    assert.ok(Math.abs(measFreq - 4.81) < 0.35, `Expected ~4.81 Hz, got ${measFreq.toFixed(2)} Hz`);
    assert.ok(Math.abs(measDuty - 0.667) < 0.03, `Expected ~66.7% duty, got ${(measDuty * 100).toFixed(1)}%`);
});

check('ScopeRingBuffer stabilizes periodic waveform and measures frequency accurately', () => {
    const buf = new SimCore.ScopeRingBuffer(400);
    const dt = 0.001;
    for (let i = 0; i < 400; i++) {
        buf.push(dt, Math.sin(2 * Math.PI * 50 * i * dt) >= 0 ? 5.0 : 0.0);
    }
    const tr = buf.getTriggeredTrace(100);
    assert.equal(tr.samples.length, 100);
    assert.ok(Math.abs(tr.vpp - 5.0) < 1e-6);
    assert.ok(Math.abs(tr.freqHz - 50) < 2.5, `Expected ~50 Hz, got ${tr.freqHz.toFixed(1)} Hz`);
});

// ─── 2. Circuits Lab Regression & Upgrade Checks ──────────────────────────
check('Circuits Lab: ideal transformer blocks steady DC (Vs = 0 V in DC mode)', () => {
    const doc = DC.blank();
    const vdc = DC.component('voltage', 0, 0, 'V1'); vdc.value = 10;
    const rSer = DC.component('resistor', 72, 0, 'Rser'); rSer.value = 10;
    const tr = DC.component('transformer', 144, 0, 'T1'); tr.turnsPrimary = 1; tr.turnsSecondary = 5;
    const rLoad = DC.component('resistor', 288, 0, 'Rload'); rLoad.value = 1000;
    doc.components.push(vdc, rSer, tr, rLoad);
    DC.wire(doc, vdc.terminals[0], rSer.terminals[0]);
    DC.wire(doc, rSer.terminals[1], tr.terminals[0]);
    DC.wire(doc, tr.terminals[1], vdc.terminals[1]);
    DC.wire(doc, tr.terminals[2], rLoad.terminals[0]);
    DC.wire(doc, tr.terminals[3], rLoad.terminals[1]);
    doc.referenceEndpoints.push(vdc.terminals[1]);
    const compiled = DC.compileCircuit(doc);
    const sol = DC.solveDC(compiled);
    assert.ok(Math.abs(sol.componentResults[rLoad.id].voltage) < 1e-6, `DC must not pass through ideal transformer, got ${sol.componentResults[rLoad.id].voltage}`);
});

// ─── 3. Electronics Lab Upgrade Checks ────────────────────────────────────
check('Electronics Lab: series LEDs light cleanly (9V -> 220Ω -> LED1 -> LED2 -> GND)', () => {
    const doc = EL.blankICDoc();
    const bat = EL.createICComponent('battery9v', -300, 0, { id: 'b9' });
    const res = EL.createICComponent('resistor', -120, 0, { id: 'r1', ohms: 220 });
    const led1 = EL.createICComponent('lamp', 40, 0, { id: 'l1', color: 'red' });
    const led2 = EL.createICComponent('lamp', 180, 0, { id: 'l2', color: 'red' });
    doc.components.push(bat, res, led1, led2);
    EL.connectICWire(doc, 'b9:pos', 'r1:a');
    EL.connectICWire(doc, 'r1:b', 'l1:anode');
    EL.connectICWire(doc, 'l1:cathode', 'l2:anode');
    EL.connectICWire(doc, 'l2:cathode', 'b9:neg');
    const ev = EL.evaluateICBench(doc);
    assert.equal(ev.lampStates.get('l1').lit, true, 'Series LED1 must light');
    assert.equal(ev.lampStates.get('l2').lit, true, 'Series LED2 must light');
    assert.ok(ev.lampStates.get('l1').currentMa > 15 && ev.lampStates.get('l1').currentMa < 25, `Expected ~20 mA series current, got ${ev.lampStates.get('l1').currentMa}`);
});

check('Electronics Lab: seg7_10 participates in MNA (220Ω lights, 100kΩ stays OFF, com1/com2 tied)', () => {
    const doc = EL.blankICDoc();
    const psu = EL.createICComponent('psu', -300, 0, { id: 'psu', voltage: 5.0, enabled: true });
    const rGood = EL.createICComponent('resistor', -100, -60, { id: 'rGood', ohms: 220 });
    const rHuge = EL.createICComponent('resistor', -100, 60, { id: 'rHuge', ohms: 100000 });
    const seg = EL.createICComponent('seg7_10', 120, 0, { id: 'seg1' });
    doc.components.push(psu, rGood, rHuge, seg);
    EL.connectICWire(doc, 'psu:pos', 'rGood:a'); EL.connectICWire(doc, 'rGood:b', 'seg1:a');
    EL.connectICWire(doc, 'psu:pos', 'rHuge:a'); EL.connectICWire(doc, 'rHuge:b', 'seg1:b');
    EL.connectICWire(doc, 'seg1:com2', 'psu:neg'); // Wire ONLY com2 -> must work via internal com1/com2 tie!
    const ev = EL.evaluateICBench(doc);
    const st = ev.seg7TenStates.get('seg1');
    assert.equal(st.segs.a.lit, true, '220Ω segment a must light');
    assert.equal(st.segs.b.lit, false, '100kΩ segment b must NOT light (true MNA current limiting)');
});

check('Electronics Lab: series batteries add voltages without shorting intermediate neg terminal', () => {
    const doc = EL.blankICDoc();
    const b1 = EL.createICComponent('battery', -300, 0, { id: 'b1', cells: 3 }); // 4.5V
    const rMid = EL.createICComponent('resistor', -160, 0, { id: 'rM', ohms: 10 });
    const b2 = EL.createICComponent('battery', -20, 0, { id: 'b2', cells: 3 }); // 4.5V
    const rLoad = EL.createICComponent('resistor', 160, 0, { id: 'rL', ohms: 1000 });
    doc.components.push(b1, rMid, b2, rLoad);
    EL.connectICWire(doc, 'b1:pos', 'rM:a');
    EL.connectICWire(doc, 'rM:b', 'b2:neg');
    EL.connectICWire(doc, 'b2:pos', 'rL:a');
    EL.connectICWire(doc, 'rL:b', 'b1:neg');
    const ev = EL.evaluateICBench(doc);
    const vTop = ev.pinVoltages.get('b2:pos');
    assert.ok(vTop > 8.5 && vTop < 9.1, `Two 4.5V batteries in series must deliver ~8.9V (got ${vTop})`);
});

check('Electronics Lab: CD4017 CMOS runs cleanly at 9V & open-collector 7405 supports 12V pull-up', () => {
    const doc = EL.blankICDoc();
    const bat9 = EL.createICComponent('battery9v', -300, 0, { id: 'b9' });
    const u4017 = EL.createICComponent('4017', 0, 0, { id: 'u4017' });
    doc.components.push(bat9, u4017);
    EL.connectICWire(doc, 'b9:pos', 'u4017:16');
    EL.connectICWire(doc, 'b9:neg', 'u4017:8');
    const ev4017 = EL.evaluateICBench(doc);
    assert.equal(ev4017.icStates.get('u4017').powered, true, 'CD4017 must be cleanly powered at 9V');
    assert.equal(ev4017.icStates.get('u4017').corrupted, false, 'CD4017 must NOT be corrupted at 9V');

    // Open-collector 7405 with 12V pull-up resistor
    const doc2 = EL.blankICDoc();
    const psu5 = EL.createICComponent('psu', -400, -80, { id: 'p5', voltage: 5.0, enabled: true });
    const psu12 = EL.createICComponent('psu', -400, 80, { id: 'p12', voltage: 12.0, enabled: true });
    const u05 = EL.createICComponent('7405', -80, 0, { id: 'u05' });
    const rPu = EL.createICComponent('resistor', 140, 0, { id: 'rPu', ohms: 2200 });
    doc2.components.push(psu5, psu12, u05, rPu);
    EL.connectICWire(doc2, 'p5:neg', 'p12:neg');
    EL.connectICWire(doc2, 'p5:pos', 'u05:14'); EL.connectICWire(doc2, 'p5:neg', 'u05:7');
    EL.connectICWire(doc2, 'p5:neg', 'u05:1'); // IN=0 -> OC released Hi-Z!
    EL.connectICWire(doc2, 'p12:pos', 'rPu:a'); EL.connectICWire(doc2, 'rPu:b', 'u05:2');
    const ev05 = EL.evaluateICBench(doc2);
    const vOut = ev05.pinVoltages.get('u05:2');
    assert.ok(vOut > 11.5, `Released OC 7405 with 12V pull-up must reach ~12V (got ${vOut})`);
});

check('Electronics Lab: 7414 Schmitt Trigger RC relaxation oscillator toggles HIGH <-> LOW', () => {
    const doc = EL.blankICDoc();
    const psu = EL.createICComponent('psu', -400, 0, { id: 'psu', voltage: 5.0, enabled: true });
    const u14 = EL.createICComponent('7414', 0, 0, { id: 'u14' });
    const rFb = EL.createICComponent('resistor', 0, -140, { id: 'rFb', ohms: 4700 });
    const c1 = EL.createICComponent('capacitor_elec', -180, 80, { id: 'c1', farads: 10e-6 });
    doc.components.push(psu, u14, rFb, c1);
    EL.connectICWire(doc, 'psu:pos', 'u14:14'); EL.connectICWire(doc, 'psu:neg', 'u14:7');
    EL.connectICWire(doc, 'u14:2', 'rFb:a'); EL.connectICWire(doc, 'rFb:b', 'u14:1');
    EL.connectICWire(doc, 'u14:1', 'c1:pos'); EL.connectICWire(doc, 'c1:neg', 'psu:neg');
    const seen = new Set();
    for (let i = 0; i < 60; i++) {
        const ev = EL.evaluateICBench(doc, { dt: 0.005 });
        seen.add(ev.pinValues.get('u14:2'));
    }
    assert.ok(seen.has(0) && seen.has(1), `7414 Schmitt RC oscillator must oscillate 0 <-> 1 (saw ${[...seen]})`);
});

// ─── 4. Logic IC Lab Upgrade Checks ───────────────────────────────────────
check('Logic IC Lab: 7414 Schmitt Trigger RC relaxation oscillator toggles via SimCore capacitor nodal solver', () => {
    const doc = CL.blankICDoc(); doc.autoPower = true;
    const u14 = CL.createICComponent('7414', 0, 0, { id: 'u14' });
    const rFb = CL.createICComponent('resistor', 0, -140, { id: 'rFb', ohms: 4700 });
    const c1 = CL.createICComponent('capacitor', -180, 80, { id: 'c1', farads: 10e-6 });
    const gnd = CL.createICComponent('gnd', -180, 180, { id: 'g' });
    doc.components.push(u14, rFb, c1, gnd);
    CL.connectICWire(doc, 'u14:2', 'rFb:a'); CL.connectICWire(doc, 'rFb:b', 'u14:1');
    CL.connectICWire(doc, 'u14:1', 'c1:a'); CL.connectICWire(doc, 'c1:b', 'g:pin');
    const seen = new Set();
    for (let i = 0; i < 60; i++) {
        const ev = CL.evaluateICBench(doc, { dt: 0.005 });
        seen.add(ev.pinValues.get('u14:2'));
    }
    assert.ok(seen.has(0) && seen.has(1), `Logic IC Lab 7414 Schmitt RC oscillator must toggle 0 <-> 1 (saw ${[...seen]})`);
});

check('Logic IC Lab: unpowered 7474 clears stale prevClk (zero spurious clock edge on power restore)', () => {
    const doc = CL.blankICDoc(); doc.autoPower = false;
    const swPwr = CL.createICComponent('logic_state', -300, -100, { id: 'pwr', value: 1 });
    const gnd = CL.createICComponent('gnd', -300, 100, { id: 'g' });
    const clk = CL.createICComponent('logic_state', -300, 0, { id: 'clk', value: 0 });
    const dIn = CL.createICComponent('logic_state', -300, 50, { id: 'd', value: 1 });
    const u74 = CL.createICComponent('7474', 0, 0, { id: 'u74' });
    doc.components.push(swPwr, gnd, clk, dIn, u74);
    CL.connectICWire(doc, 'pwr:out', 'u74:14');
    CL.connectICWire(doc, 'g:pin', 'u74:7');
    CL.connectICWire(doc, 'clk:out', 'u74:3');
    CL.connectICWire(doc, 'd:out', 'u74:2');

    CL.evaluateICBench(doc); // Powered with CLK=0, Q1=0
    swPwr.value = 0; CL.evaluateICBench(doc); // Power OFF
    clk.value = 1; CL.evaluateICBench(doc);   // Raise CLK while UNPOWERED
    swPwr.value = 1;
    const ev = CL.evaluateICBench(doc);       // Restore power with CLK already HIGH -> must NOT fire spurious edge!
    assert.equal(ev.pinValues.get('u74:5'), 0, 'Power-restoring 7474 with CLK=1 must NOT latch stale edge');
});

check('Logic IC Lab: contended net does NOT leak fake +5V through a resistor & 7448 supports RBO\' Pin 4', () => {
    const doc = CL.blankICDoc(); doc.autoPower = false;
    const vcc = CL.createICComponent('vcc', -300, -60, { id: 'v' });
    const gnd = CL.createICComponent('gnd', -300, 60, { id: 'g' });
    const res = CL.createICComponent('resistor', -100, 0, { id: 'r1', ohms: 1000 });
    const prb = CL.createICComponent('probe', 100, 0, { id: 'p1' });
    doc.components.push(vcc, gnd, res, prb);
    CL.connectICWire(doc, 'v:pin', 'g:pin'); // Shorted/contended net!
    CL.connectICWire(doc, 'v:pin', 'r1:a');
    CL.connectICWire(doc, 'r1:b', 'p1:tip');
    const ev = CL.evaluateICBench(doc);
    assert.equal(ev.anyShort, true);
    assert.notEqual(ev.probeStates.get('p1').val, 1, 'Contended net must NOT leak clean Logic 1 (+5V) across resistor');

    // 7448 RBO' Pin 4 ripple blanking check + 74245 pinRoles check
    assert.equal(CL.IC_CATALOG['74245'].pinRoles[2], 'io', '74245 data pins must have pinRoles=io');
    assert.equal(CL.IC_CATALOG['7448'].pinRoles[4], 'io', '7448 Pin 4 BI\'/RBO\' must have pinRoles=io');
});

check('SimCore.MNASystem: static LU factorization reuse on linear timesteps & smooth NR on nonlinear diode', () => {
    const mna = new SimCore.MNASystem(3, { colScale: true });
    mna.stampVoltageSource(2, 0, -1, 0, false);
    mna.stampG(0, 1, 1 / 1000, false);
    mna.stampG(1, -1, 1 / 1000, false);
    for (let step = 1; step <= 10; step++) {
        mna.beginLinearStep();
        mna.stampRhs(2, step * 2, true);
        const r = mna.solveLinear();
        assert.equal(r.singularCount, 0);
        assert.ok(Math.abs(r.x[1] - step) < 1e-10, `Expected divider output ${step}V, got ${r.x[1]}`);
    }
    assert.equal(mna.factorCount, 1, `Expected 1 cached LU factorization across 10 linear steps, got ${mna.factorCount}`);
    assert.equal(mna.solveCount, 10);
});

check('SimCore.Nonlinear: Shockley diode (100V step safety), Ebers-Moll BJT, Shichman-Hodges MOSFET, and tanh OpAmp', () => {
    // 1. Shockley diode limitDiodeStep survives 100V initial jump with zero NaN/Infinity
    const dOpts = { vf: 0.7, vScale: 0.0032, iRef: 0.0083, rs: 1e-3 };
    const lim = SimCore.Nonlinear.limitDiodeStep(100, 0, dOpts);
    assert.ok(Number.isFinite(lim.v) && lim.v < 1.0 && lim.limited === true);

    // 2. Ebers-Moll BJT KCL conservation (ib + ic + ie === 0) & symmetric NPN/PNP
    const bN = SimCore.Nonlinear.bjtCompanion(0.72, 0.15, 0, { polarity: 1, betaF: 100 });
    assert.ok(Math.abs(bN.ib + bN.ic + bN.ie) < 1e-12, 'BJT KCL ib+ic+ie must sum to 0');
    assert.ok(Math.abs(bN.rhsB + bN.rhsC + bN.rhsE) < 1e-12, 'BJT Norton RHS must sum to 0');
    assert.ok(bN.ic > 0 && bN.ib > 0, 'Saturated NPN must report positive ib and ic');

    // 3. Shichman-Hodges MOSFET symmetric D/S swap + saturation pinch-off
    const mSat1 = SimCore.Nonlinear.mosfetCompanion(4.0, 5.0, 0, { polarity: 1, vth: 2.0, beta: 0.5, lambda: 0.02 });
    const mSat2 = SimCore.Nonlinear.mosfetCompanion(4.0, 8.0, 0, { polarity: 1, vth: 2.0, beta: 0.5, lambda: 0.02 });
    assert.equal(mSat1.region, 'SATURATION');
    assert.equal(mSat2.region, 'SATURATION');
    assert.ok(mSat2.id / mSat1.id < 1.15, 'Saturation current must stay pinched off as Vds rises');
    const mSwap = SimCore.Nonlinear.mosfetCompanion(4.0, 0, 5.0, { polarity: 1, vth: 2.0, beta: 0.5, lambda: 0.02 });
    assert.equal(mSwap.swapped, true);
    assert.ok(mSwap.id < 0, 'Reversed Vds must reverse drain current cleanly');

    // 4. Op-Amp tanh companion zero-crossing guard converges unity follower in <= 3 iterations
    let vOut = 0, vDiffPrev = null, iters = 0;
    for (let it = 0; it < 10; it++) {
        iters++;
        const c = SimCore.Nonlinear.opAmpCompanion(3.0, vOut, 4.5, 0.5, 2000, 50, vDiffPrev);
        vDiffPrev = c.vDiff;
        const nextV = (c.vOffset + 3.0 * c.slope) / (1 + c.slope);
        if (Math.abs(nextV - vOut) < 1e-7) { vOut = nextV; break; }
        vOut = nextV;
    }
    assert.ok(iters <= 4 && Math.abs(vOut - 3.0) < 0.002, `Expected fast OpAmp convergence to 3.0V, got ${vOut} in ${iters} iters`);
});

check('SimCore.ReactiveCompanion: Trapezoidal LC tank conserves >99% energy over 100 steps', () => {
    const L = 10e-3, C = 100e-6, dt = 1e-4;
    let vc = 5.0, ic = 0.0, il = 0.0, vl = 5.0;
    const e0 = 0.5 * C * vc * vc + 0.5 * L * il * il;
    for (let k = 0; k < 100; k++) {
        const cc = SimCore.ReactiveCompanion.capCompanionTrap(C, dt, vc, ic, 0);
        const lc = SimCore.ReactiveCompanion.indCompanionTrap(L, dt, il, vl, 0);
        // Parallel LC: (gC + gL) * V = iEqC - iEqL
        const vNode = (cc.iEq - lc.iEq) / (cc.gEq + lc.gEq);
        const cUpd = SimCore.ReactiveCompanion.updateCapVoltageTrap(vc, ic, vNode, C, dt, 0);
        const lUpd = SimCore.ReactiveCompanion.updateIndCurrentTrap(il, vl, vNode, L, dt, 0);
        vc = cUpd.vCap; ic = cUpd.iBranch; il = lUpd.iInd; vl = vNode;
    }
    const eEnd = 0.5 * C * vc * vc + 0.5 * L * il * il;
    assert.ok(Math.abs(eEnd - e0) / e0 < 1e-6, `Lossless Trapezoidal LC tank must conserve energy (ratio=${(eEnd / e0).toFixed(8)})`);
});

check('Circuits Lab: linear AC transient caches static LU (factorCount=1) & Shockley rectifier keeps KCL < 1e-9', () => {
    const doc = DC.fixture([['AC1', 'ac', 'a', '0', 10], ['R1', 'resistor', 'a', 'b', 1000], ['R2', 'resistor', 'b', '0', 1000]]);
    doc.components[0].frequency = 50;
    const comp = DC.compileCircuit(doc);
    let st = DC.initializeTransient(comp);
    st = DC.advanceTransient(comp, st, 0.02);
    assert.equal(comp._solverStats.factorCount, 1, `Linear AC transient must factor LU only once (got ${comp._solverStats.factorCount})`);
    assert.ok(comp._solverStats.cacheHits >= 10, `Expected repeated LU cache hits (got ${comp._solverStats.cacheHits})`);

    const bridge = DC.compileCircuit(DC.makePreset('fullWaveBridge'));
    const sol = DC.solve(bridge, { mode: 'dc', time: 0.5 });
    assert.ok(sol.residuals.kcl < 1e-9, `Shockley bridge rectifier KCL residual must be <1e-9 (got ${sol.residuals.kcl})`);
});

check('Electronics Lab: saturated NPN reports real collector current (>15 mA) & NE555 Reset+Trigger precedence', () => {
    // Saturated 2N2222: 5V Vcc -> 220Ω -> C, 5V -> 1kΩ -> B, E -> GND (Vce < 0.2V, Ic ≈ 22 mA!)
    const doc = EL.blankICDoc(); doc.autoPower = false;
    const psu = EL.createICComponent('psu', -400, 0, { id: 'p', voltage: 5.0, enabled: true });
    const rC = EL.createICComponent('resistor', -100, -100, { id: 'rC', ohms: 220 });
    const rB = EL.createICComponent('resistor', -100, 60, { id: 'rB', ohms: 1000 });
    const q1 = EL.createICComponent('npn', 120, 0, { id: 'q1' });
    doc.components.push(psu, rC, rB, q1);
    EL.connectICWire(doc, 'p:pos', 'rC:a'); EL.connectICWire(doc, 'rC:b', 'q1:c');
    EL.connectICWire(doc, 'p:pos', 'rB:a'); EL.connectICWire(doc, 'rB:b', 'q1:b');
    EL.connectICWire(doc, 'q1:e', 'p:neg');
    const ev = EL.evaluateICBench(doc);
    const qst = ev.npnStates.get('q1');
    assert.equal(qst.region, 'SATURATED', `Expected SATURATED, got ${qst.region} (Vce=${qst.vce.toFixed(3)}V)`);
    assert.ok(qst.icMa > 18 && qst.icMa < 24, `Saturated NPN must report true collector current ~22 mA, got ${qst.icMa.toFixed(2)} mA`);

    // NE555 Reset + Trigger simultaneously low -> Reset wins (q=0, triggerSuppressed=true); releasing Reset raises q=1!
    const r1 = SimCore.NE555Core.evaluateLatch(0, { vVcc: 5, vGnd: 0, vCtrl: 3.33, vThrs: 0, vTrig: 0.5, vRst: 0, rstConnected: true });
    assert.equal(r1.q, 0);
    assert.equal(r1.triggerSuppressed, true);
    const r2 = SimCore.NE555Core.evaluateLatch(r1.q, { vVcc: 5, vGnd: 0, vCtrl: 3.33, vThrs: 2.0, vTrig: 2.0, vRst: 5, rstConnected: true, prevTriggerSuppressed: r1.triggerSuppressed });
    assert.equal(r2.q, 1);
});

check('Logic IC Lab: persistent IslandNodalSolver reuses LU factors across combinational passes', () => {
    const doc = CL.blankICDoc(); doc.autoPower = true;
    const u04 = CL.createICComponent('7404', 0, 0, { id: 'u04' });
    const sw = CL.createICComponent('logic_state', -300, 0, { id: 'sw', value: 1 });
    const r1 = CL.createICComponent('resistor', 200, -40, { id: 'r1', ohms: 1000 });
    const r2 = CL.createICComponent('resistor', 200, 40, { id: 'r2', ohms: 1000 });
    const gnd = CL.createICComponent('gnd', 360, 40, { id: 'g' });
    doc.components.push(u04, sw, r1, r2, gnd);
    CL.connectICWire(doc, 'sw:out', 'u04:1');
    CL.connectICWire(doc, 'u04:2', 'u04:3');
    CL.connectICWire(doc, 'u04:4', 'r1:a');
    CL.connectICWire(doc, 'r1:b', 'r2:a');
    CL.connectICWire(doc, 'r2:b', 'g:pin');
    const ev = CL.evaluateICBench(doc);
    assert.ok(ev.passiveSolverStats.solveCount >= 2, `Expected >=2 passive solves, got ${ev.passiveSolverStats.solveCount}`);
    assert.ok(ev.passiveSolverStats.factorCount <= 1, `Expected LU factor reuse (<=1 factors), got ${ev.passiveSolverStats.factorCount}`);
});

check('Circuits Lab discrete components: NPN/PNP BJT, NMOS/PMOS MOSFET, Potentiometer, Fuse & strictly zero ICs', () => {
    // Strictly discrete: zero IC types in Circuits Lab
    for (const forbidden of ['ic', 'ic555', 'opamp', '7400', '7404', '7408', '4017']) {
        assert.ok(!DC.TYPES.includes(forbidden), `Circuits Lab must NOT contain IC type "${forbidden}"`);
    }
    for (const req of ['npn', 'pnp', 'nmos', 'pmos', 'potentiometer', 'fuse']) {
        assert.ok(DC.TYPES.includes(req), `Circuits Lab must include discrete type "${req}"`);
    }

    // 1. npnSwitch preset: S1 closed -> Q1 Saturation & LED1 lit (~21 mA); S1 open -> Cutoff & LED1 off
    const swDoc = DC.makePreset('npnSwitch');
    let sol = DC.solveDC(DC.compileCircuit(swDoc));
    assert.ok(sol.residuals.kcl < 1e-9, `npnSwitch KCL=${sol.residuals.kcl}`);
    assert.equal(sol.componentResults.Q1.region, 'Saturation');
    assert.equal(sol.componentResults.LED1.conducting, true);
    assert.ok(sol.componentResults.LED1.current > 0.018 && sol.componentResults.LED1.current < 0.025);
    swDoc.components.find(c => c.id === 'S1').closed = false;
    sol = DC.solveDC(DC.compileCircuit(swDoc));
    assert.equal(sol.componentResults.Q1.region, 'Cutoff');
    assert.equal(sol.componentResults.LED1.conducting, false);

    // 2. npnAmplifier preset: Active-region voltage-divider bias + AC amplification
    const ampDoc = DC.makePreset('npnAmplifier');
    const ampComp = DC.compileCircuit(ampDoc);
    let ampState = DC.initializeTransient(ampComp);
    ampState = DC.advanceTransient(ampComp, ampState, 0.25);
    const qAmp = ampState.acceptedSolution.componentResults.Q1;
    assert.equal(qAmp.region, 'Active', `Expected Active region in CE amplifier, got ${qAmp.region}`);
    assert.ok(ampState.acceptedSolution.residuals.kcl < 1e-8);

    // 3. mosfetDimmer preset: sweeping POT1 wiper sweeps M1 Cutoff -> Saturation/Triode and dims/brightens lamp
    const dimDoc = DC.makePreset('mosfetDimmer');
    require('../js/dc-circuit-simulation.js');
    const sim = new DC.Simulation(dimDoc);
    const nextLow = DC.clone(sim.doc);
    nextLow.components.find(c => c.id === 'POT1').wiper = 0.05; // Vg = 0.6V < 2V -> Cutoff!
    assert.equal(sim.commit(nextLow), true, 'Changing potentiometer wiper must trigger live Simulation rebuild');
    assert.equal(sim.state.acceptedSolution.componentResults.M1.region, 'Cutoff');
    assert.ok(sim.state.acceptedSolution.componentResults.L1.power < 1e-4);
    const nextHi = DC.clone(sim.doc);
    nextHi.components.find(c => c.id === 'POT1').wiper = 0.7; // Vg = 8.4V -> Triode!
    assert.equal(sim.commit(nextHi), true);
    assert.equal(sim.state.acceptedSolution.componentResults.M1.region, 'Triode');
    assert.ok(sim.state.acceptedSolution.componentResults.L1.power > 1.0 && sim.state.acceptedSolution.residuals.kcl < 1e-9);

    // 4. PNP high-side switch + PMOS high-side switch + Fuse overcurrent trip
    const pnpDoc = DC.blank();
    const vp = DC.component('voltage', -200, 0, 'V1'); vp.value = 9;
    const qp = DC.component('pnp', 0, 0, 'Q1'); qp.value = 100;
    const rbp = DC.component('resistor', -100, 80, 'RB'); rbp.value = 10000;
    const rcp = DC.component('resistor', 120, 80, 'RC'); rcp.value = 330;
    pnpDoc.components.push(vp, qp, rbp, rcp);
    DC.wire(pnpDoc, vp.terminals[0], qp.terminals[2]); // E -> +9V
    DC.wire(pnpDoc, qp.terminals[0], rbp.terminals[0]); DC.wire(pnpDoc, rbp.terminals[1], vp.terminals[1]); // B -> 10k -> GND
    DC.wire(pnpDoc, qp.terminals[1], rcp.terminals[0]); DC.wire(pnpDoc, rcp.terminals[1], vp.terminals[1]); // C -> 330 -> GND
    pnpDoc.referenceEndpoints.push(vp.terminals[1]);
    const sPnp = DC.solveDC(DC.compileCircuit(pnpDoc));
    assert.equal(sPnp.componentResults[qp.id].region, 'Saturation');
    assert.ok(Math.abs(sPnp.componentResults[qp.id].iCollector) > 0.020 && sPnp.residuals.kcl < 1e-9);

    const pmosDoc = DC.blank();
    const vm = DC.component('voltage', -200, 0, 'V1'); vm.value = 9;
    const pm = DC.component('pmos', 0, 0, 'M1'); pm.value = 2.0;
    const rload = DC.component('resistor', 120, 80, 'RL'); rload.value = 200;
    pmosDoc.components.push(vm, pm, rload);
    DC.wire(pmosDoc, vm.terminals[0], pm.terminals[2]); // S -> +9V
    DC.wire(pmosDoc, pm.terminals[0], vm.terminals[1]); // G -> 0V (Vsg = 9V >> 2V)
    DC.wire(pmosDoc, pm.terminals[1], rload.terminals[0]); DC.wire(pmosDoc, rload.terminals[1], vm.terminals[1]);
    pmosDoc.referenceEndpoints.push(vm.terminals[1]);
    const sPmos = DC.solveDC(DC.compileCircuit(pmosDoc));
    assert.equal(sPmos.componentResults[pm.id].region, 'Triode');
    assert.ok(Math.abs(sPmos.componentResults[pm.id].iDrain) > 0.040 && sPmos.residuals.kcl < 1e-9);

    const fuseDoc = DC.blank();
    const vf = DC.component('voltage', -120, 0, 'V1'); vf.value = 12;
    const f1 = DC.component('fuse', 0, -40, 'F1'); f1.value = 0.5;
    const rf = DC.component('resistor', 120, 0, 'R1'); rf.value = 10;
    fuseDoc.components.push(vf, f1, rf);
    DC.wire(fuseDoc, vf.terminals[0], f1.terminals[0]);
    DC.wire(fuseDoc, f1.terminals[1], rf.terminals[0]);
    DC.wire(fuseDoc, rf.terminals[1], vf.terminals[1]);
    fuseDoc.referenceEndpoints.push(vf.terminals[1]);
    const sFuse = DC.solveDC(DC.compileCircuit(fuseDoc));
    assert.equal(sFuse.componentResults[f1.id].blown, true);
    assert.equal(sFuse.componentResults[f1.id].tripped, true);
    assert.ok(Math.abs(sFuse.componentResults[f1.id].current) < 1e-9);
});

check('SimCore.Stability & WaveGenerator: RingingGuard, Newton 2-cycle damp, PTC tungsten curve, perceptual AC freq', () => {
    // 1. Ringing guard triggers BE damping on 3 non-growing alternating zig-zags, NOT on growing oscillators
    const guard = new SimCore.Stability.TrapezoidalRingingGuard();
    for (const v of [1.0, 2.0, 1.01, 1.99, 1.02, 1.98]) guard.observe('n1', v);
    assert.equal(guard.shouldUseBE(), true, 'Must detect non-growing trapezoidal zig-zag ringing');
    guard.consumeStep();
    assert.equal(guard.shouldUseBE(), true, 'Should hold BE damping for multiple steps');

    const oscGuard = new SimCore.Stability.TrapezoidalRingingGuard();
    for (const v of [0.1, -0.2, 0.4, -0.8, 1.6, -3.2]) oscGuard.observe('osc', v);
    assert.equal(oscGuard.shouldUseBE(), false, 'Must NOT damp a growing physical oscillator');

    // 2. Newton 2-cycle damping
    assert.equal(SimCore.Stability.newtonDampCheck([1, -1], [-1, 1]), 0.5);
    assert.equal(SimCore.Stability.newtonDampCheck([1, 1], [1, 1]), 1.0);

    // 3. Tungsten PTC filament companion: low V has lower R(T) near rCold; rated V hits rHot; strictly positive geq
    const cLow = SimCore.Nonlinear.ptcFilamentCompanion(0.5, { rHot: 100, rCold: 12.5, vRated: 9 });
    const cHigh = SimCore.Nonlinear.ptcFilamentCompanion(9.0, { rHot: 100, rCold: 12.5, vRated: 9 });
    assert.ok(cLow.rEff < 45 && cLow.rEff > 12, `Cold/low-V R expected < 45Ω, got ${cLow.rEff}`);
    assert.ok(Math.abs(cHigh.rEff - 100) < 0.5, `Rated-V R expected ~100Ω, got ${cHigh.rEff}`);
    assert.ok(cHigh.tempK > 1400 && cHigh.geq > 0);

    // 4. Perceptual AC visual frequency scales monotonically with kHz while staying readable (< 6 Hz at 20 kHz)
    const f1 = SimCore.WaveGenerator.perceptualACVisualFreq(1);
    const f50 = SimCore.WaveGenerator.perceptualACVisualFreq(50);
    const f1k = SimCore.WaveGenerator.perceptualACVisualFreq(1000);
    const f17k = SimCore.WaveGenerator.perceptualACVisualFreq(17000);
    const f20k = SimCore.WaveGenerator.perceptualACVisualFreq(20000);
    assert.equal(f1, 1);
    assert.ok(f50 > f1 && f1k > f50 && f17k > f1k && f20k > f17k, 'Perceptual visual speed must increase monotonically with kHz');
    assert.ok(f20k < 6.5, `20 kHz visual frequency must remain readable on 60 Hz screens, got ${f20k}`);
});

check('Circuits Lab new discrete parts: Rheostat, Schottky, PushButton, Ammeter, Voltmeter, Ohmmeter, 7-Seg LED, PTC Lamp, 20kHz AC', () => {
    const DC = require('../js/dc-circuit-presets.js');
    require('../js/dc-circuit-solver.js');
    require('../js/dc-circuit-simulation.js');

    // Still strictly zero ICs in Circuits Lab!
    for (const forbidden of ['ic', 'ic555', 'opamp', '7400', '7408', 'ne555']) {
        assert.ok(!DC.TYPES.includes(forbidden), `Circuits Lab must NEVER include IC type ${forbidden}`);
    }

    // 1. Ohmmeter bench preset: R1 + (R2 || R3) = 100 + 100 = 200 Ohm
    const ohmDoc = DC.makePreset('ohmmeterBench');
    const ohmSol = DC.solveDC(DC.compileCircuit(ohmDoc));
    const rOhm = ohmSol.componentResults.OHM1;
    assert.equal(rOhm.liveWarning, false);
    assert.equal(rOhm.openCircuit, false);
    assert.ok(Math.abs(rOhm.measuredResistance - 200) < 0.1, `Ohmmeter expected 200Ω, got ${rOhm.measuredResistance}`);

    // 2. PTC Lamp + Rheostat + Ammeter + Voltmeter preset
    const ptcDoc = DC.makePreset('ptcLampBench');
    const ptcSol = DC.solveDC(DC.compileCircuit(ptcDoc));
    const rLamp = ptcSol.componentResults.L1;
    const rAmm = ptcSol.componentResults.A1;
    const rVm = ptcSol.componentResults.VM1;
    assert.equal(rLamp.nonlinear, true);
    assert.ok(rLamp.effectiveResistance < 100 && rLamp.effectiveResistance > 25, `PTC lamp R(T) should bend below 100Ω under series rheostat, got ${rLamp.effectiveResistance}`);
    assert.ok(Math.abs(rAmm.measuredCurrent - rLamp.current) < 1e-5, 'Ammeter must match series lamp current');
    assert.ok(Math.abs(rVm.measuredVoltage - rLamp.voltage) < 1e-4, 'Voltmeter must match parallel lamp voltage');

    // 3. Schottky diode (~0.3V drop) + PushButton momentary close
    const schDoc = DC.blank();
    const v1 = DC.component('voltage', -144, 0, 'V1'); v1.value = 5;
    const pb = DC.component('pushbutton', -48, -72, 'PB1'); pb.closed = false;
    const sd = DC.component('schottky', 48, -72, 'SD1');
    const r1 = DC.component('resistor', 144, 0, 'R1'); r1.value = 470;
    schDoc.components.push(v1, pb, sd, r1);
    DC.wire(schDoc, v1.terminals[0], pb.terminals[0]);
    DC.wire(schDoc, pb.terminals[1], sd.terminals[0]);
    DC.wire(schDoc, sd.terminals[1], r1.terminals[0]);
    DC.wire(schDoc, r1.terminals[1], v1.terminals[1]);
    schDoc.referenceEndpoints.push(v1.terminals[1]);
    const sOpen = DC.solveDC(DC.compileCircuit(schDoc));
    assert.ok(Math.abs(sOpen.componentResults[r1.id].current) < 1e-8, 'Open pushbutton must block current');
    pb.closed = true;
    const sClosed = DC.solveDC(DC.compileCircuit(schDoc));
    assert.ok(sClosed.componentResults[sd.id].voltage > 0.25 && sClosed.componentResults[sd.id].voltage < 0.36, `Schottky Vf expected ~0.3V, got ${sClosed.componentResults[sd.id].voltage}`);
    assert.ok(sClosed.componentResults[r1.id].current > 0.0095 && sClosed.componentResults[r1.id].current < 0.0105);

    // 4. Discrete 7-Segment LED (common cathode, NO decoder IC): drive segments a & b -> 2/7 lit
    const segDoc = DC.blank();
    const vs = DC.component('voltage', -200, 0, 'V1'); vs.value = 5;
    const ra = DC.component('resistor', -80, -72, 'Ra'); ra.value = 220;
    const rb = DC.component('resistor', -80, -48, 'Rb'); rb.value = 220;
    const seg = DC.component('seg7_led', 100, 0, 'SEG1');
    segDoc.components.push(vs, ra, rb, seg);
    DC.wire(segDoc, vs.terminals[0], ra.terminals[0]);
    DC.wire(segDoc, vs.terminals[0], rb.terminals[0]);
    DC.wire(segDoc, ra.terminals[1], seg.terminals[0]); // a
    DC.wire(segDoc, rb.terminals[1], seg.terminals[1]); // b
    DC.wire(segDoc, seg.terminals[7], vs.terminals[1]); // COM -> GND
    segDoc.referenceEndpoints.push(vs.terminals[1]);
    const sSeg = DC.solveDC(DC.compileCircuit(segDoc));
    assert.equal(sSeg.componentResults[seg.id].litCount, 2);
    assert.equal(sSeg.componentResults[seg.id].segLit[0], true);
    assert.equal(sSeg.componentResults[seg.id].segLit[1], true);
    assert.equal(sSeg.componentResults[seg.id].segLit[2], false);

    // 5. 20 kHz AC validation & transient solving
    const acDoc = DC.blank();
    const ac = DC.component('ac', -120, 0, 'AC1'); ac.value = 10; ac.frequency = 20000;
    const rl = DC.component('resistor', 0, -60, 'R1'); rl.value = 1000;
    const c1 = DC.component('capacitor', 120, 0, 'C1'); c1.value = 10e-9;
    acDoc.components.push(ac, rl, c1);
    DC.wire(acDoc, ac.terminals[0], rl.terminals[0]);
    DC.wire(acDoc, rl.terminals[1], c1.terminals[0]);
    DC.wire(acDoc, c1.terminals[1], ac.terminals[1]);
    acDoc.referenceEndpoints.push(ac.terminals[1]);
    assert.equal(DC.validateDocument(acDoc).length, 0, '20 kHz AC source must validate cleanly');
    const cAc = DC.compileCircuit(acDoc);
    let stAc = DC.initializeTransient(cAc);
    stAc = DC.advanceTransient(cAc, stAc, 0.0001, { maxAttempts: 400 });
    assert.ok(Number.isFinite(stAc.capacitorVoltagesById[c1.id]), '20 kHz RC transient must remain finite');
});

check('Electronics Lab upgrades: 24V PSU, AC Function Generator + V~/mA~ Multimeter, DC Current Source, PTC Bulb, Live-Edit Scope Cache', () => {
    const Lab = require('../js/logic-ic-lab.js');

    // 1. 24V PSU
    const psu1 = Lab.createICComponent('psu', 0, 0, { voltage: 20, enabled: true });
    const r24 = Lab.createICComponent('resistor', 200, 0, { ohms: 1000 });
    const doc24 = {
        components: [psu1, r24],
        wires: [
            { id: 'w1', from: `${psu1.id}:pos`, to: `${r24.id}:a` },
            { id: 'w2', from: `${r24.id}:b`, to: `${psu1.id}:neg` }
        ]
    };
    const ev24 = Lab.evaluateICBench(doc24);
    assert.ok(Math.abs(ev24.resistorStates.get(r24.id).voltage - 20) < 0.05, 'PSU must support 20V / up to 24V');

    // 2. DC Constant Current Source (20 mA into 220 Ohm -> 4.4 V)
    const is1 = Lab.createICComponent('curr_src', 0, 0, { currentMa: 20, enabled: true });
    const rIs = Lab.createICComponent('resistor', 200, 0, { ohms: 220 });
    const docIs = {
        components: [is1, rIs],
        wires: [
            { id: 'w1', from: `${is1.id}:pos`, to: `${rIs.id}:a` },
            { id: 'w2', from: `${rIs.id}:b`, to: `${is1.id}:neg` }
        ]
    };
    const evIs = Lab.evaluateICBench(docIs);
    assert.ok(Math.abs(evIs.resistorStates.get(rIs.id).voltage - 4.4) < 0.05, `20mA * 220Ω expected ~4.4V, got ${evIs.resistorStates.get(rIs.id).voltage}`);

    // 3. AC Function Generator (10 Vpp sine @ 50 Hz -> 3.37 Vrms into 1k) + AC Multimeter (V_ac) + Scope buffer survival across clone
    const fg1 = Lab.createICComponent('func_gen', 0, 0, { waveform: 'sine', vpp: 10, frequency: 50, enabled: true });
    const rAc = Lab.createICComponent('resistor', 200, 0, { ohms: 1000 });
    const mm1 = Lab.createICComponent('multimeter', 400, 0, { mode: 'V_ac' });
    const sc1 = Lab.createICComponent('scope_mini', 600, 0, {});
    const docAc = {
        components: [fg1, rAc, mm1, sc1],
        wires: [
            { id: 'w1', from: `${fg1.id}:pos`, to: `${rAc.id}:a` },
            { id: 'w2', from: `${rAc.id}:b`, to: `${fg1.id}:neg` },
            { id: 'w3', from: `${rAc.id}:a`, to: `${mm1.id}:pos` },
            { id: 'w4', from: `${rAc.id}:b`, to: `${mm1.id}:neg` },
            { id: 'w5', from: `${rAc.id}:a`, to: `${sc1.id}:pos` },
            { id: 'w6', from: `${rAc.id}:b`, to: `${sc1.id}:neg` }
        ]
    };
    let evAc;
    for (let k = 0; k < 60; k++) {
        evAc = Lab.evaluateICBench(docAc, { dt: 0.001, recordWave: true, waveDt: 0.001 });
    }
    const vRmsRead = evAc.meterStates.get(mm1.id).numeric;
    assert.ok(vRmsRead > 3.1 && vRmsRead < 3.6, `AC Multimeter V_ac expected ~3.37 Vrms, got ${vRmsRead}`);
    assert.ok(evAc.scopeStates.get(sc1.id).samples.length >= 50);
    // Clone doc (simulating live edit): scope buffer keyed by comp.id must survive!
    const clonedDoc = JSON.parse(JSON.stringify(docAc));
    const evCloned = Lab.evaluateICBench(clonedDoc, { dt: 0.001, recordWave: true, waveDt: 0.001 });
    assert.ok(evCloned.scopeStates.get(sc1.id).samples.length >= 50, 'Scope ring buffer must survive live component edits');

    // 4. Opt-in PTC Bulb bends R(T) cleanly
    const mkBulb = (v, ptc) => {
        const p = Lab.createICComponent('psu', 0, 0, { voltage: v, enabled: true });
        const b = Lab.createICComponent('bulb', 200, 0, { ohms: 24 });
        b.ptc = ptc;
        const d = {
            components: [p, b],
            wires: [
                { id: 'w1', from: `${p.id}:pos`, to: `${b.id}:a` },
                { id: 'w2', from: `${b.id}:b`, to: `${p.id}:neg` }
            ]
        };
        return Lab.evaluateICBench(d).bulbStates.get(b.id);
    };
    const bLow = mkBulb(1.5, true);
    const bHigh = mkBulb(9.0, true);
    assert.ok(bHigh.rEff > bLow.rEff * 1.8, `PTC bulb resistance should rise significantly with voltage (1.5V=${bLow.rEff.toFixed(1)}Ω vs 9V=${bHigh.rEff.toFixed(1)}Ω)`);
});

check('Logic Lab fixes: MUX2/MUX4 ignore floating unselected inputs & Extended oscillation stays scoped', () => {
    const L = require('../js/logic-model.js');
    require('../js/logic-value.js');
    require('../js/logic-propagator.js');
    require('../js/logic-evaluator.js');

    // 1. MUX2 with D0=1, S=0, and D1 LEFT FLOATING -> output must be valid 1 in BOTH Legacy and Extended modes!
    const muxDoc = L.blank();
    const inD0 = L.createInput('A', 0, 0); inD0.value = 1;
    const inS = L.createInput('B', 0, 80); inS.value = 0;
    const mux = L.createGate('MUX2', 160, 40);
    const outY = L.createOutput('Y0', 320, 40);
    muxDoc.inputs.push(inD0, inS);
    muxDoc.gates.push(mux);
    muxDoc.outputs.push(outY);
    L.connectWire(muxDoc, { nodeId: inD0.id, pin: 'out' }, { nodeId: mux.id, pin: 'in0' });
    L.connectWire(muxDoc, { nodeId: inS.id, pin: 'out' }, { nodeId: mux.id, pin: 'in2' });
    L.connectWire(muxDoc, { nodeId: mux.id, pin: 'out' }, { nodeId: outY.id, pin: 'in0' });

    const evLegacy = L.evaluateCircuit(muxDoc, { evalMode: 'legacy' });
    assert.equal(evLegacy.nodes.get(outY.id).valid, true, 'Legacy MUX2 must stay valid when unselected D1 floats');
    assert.equal(evLegacy.nodes.get(outY.id).live, 1);

    const evExt = L.evaluateCircuit(muxDoc, { evalMode: 'extended' });
    assert.equal(evExt.nodes.get(outY.id).valid, true, 'Extended MUX2 must stay valid when unselected D1 floats');
    assert.equal(evExt.nodes.get(outY.id).live, 1);

    // 2. Scoped oscillation in Extended mode: an oscillating NOT loop must NOT poison an unrelated valid NOT gate!
    const oscDoc = L.blank();
    const gLoop = L.createGate('NOT', 0, 0);
    const outLoop = L.createOutput('Y0', 140, 0);
    const inGood = L.createInput('A', 0, 160); inGood.value = 1;
    const gGood = L.createGate('NOT', 140, 160);
    const outGood = L.createOutput('Y1', 280, 160);
    oscDoc.inputs.push(inGood);
    oscDoc.gates.push(gLoop, gGood);
    oscDoc.outputs.push(outLoop, outGood);
    L.connectWire(oscDoc, { nodeId: gLoop.id, pin: 'out' }, { nodeId: gLoop.id, pin: 'in0' });
    L.connectWire(oscDoc, { nodeId: gLoop.id, pin: 'out' }, { nodeId: outLoop.id, pin: 'in0' });
    L.connectWire(oscDoc, { nodeId: inGood.id, pin: 'out' }, { nodeId: gGood.id, pin: 'in0' });
    L.connectWire(oscDoc, { nodeId: gGood.id, pin: 'out' }, { nodeId: outGood.id, pin: 'in0' });

    const evOsc = L.evaluateCircuit(oscDoc, { evalMode: 'extended', simLimit: 40 });
    assert.equal(evOsc.isOscillating, true);
    assert.equal(evOsc.nodes.get(outLoop.id).loop, true, 'Oscillating output must be marked loop');
    assert.equal(evOsc.nodes.get(outGood.id).loop, false, 'Unrelated subcircuit must NOT be poisoned by loop');
    assert.equal(evOsc.nodes.get(outGood.id).valid, true, 'Unrelated subcircuit must remain valid');
    assert.equal(evOsc.nodes.get(outGood.id).live, 0, 'NOT(1) on unrelated subcircuit must evaluate to 0');
});

check('Clean-room verification: zero references to SimulIDE, CircuitJS, Falstad, or BetterSPICE anywhere in js/ or pages/', () => {
    for (const dir of ['js', 'pages']) {
        const files = fs.readdirSync(path.join(__dirname, '..', dir));
        for (const f of files) {
            const txt = fs.readFileSync(path.join(__dirname, '..', dir, f), 'utf8');
            assert.ok(!/SimulIDE|CircuitJS|Falstad|BetterSPICE/i.test(txt), `Found forbidden reference in ${dir}/${f}`);
        }
    }
});

console.log(`\n${passed} SimCore + cross-lab architecture checks passed.`);
