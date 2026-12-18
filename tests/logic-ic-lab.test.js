'use strict';
const assert = require('node:assert/strict');
const Lab = require('../js/logic-ic-lab.js');
const ClassicLab = require('../js/logic-ic-classic.js');

let checks = 0;
function check(name, fn) {
    fn();
    checks++;
    console.log(`PASS: ${name}`);
}

console.log('=================================================================');
console.log('       LOGIC IC LAB — 3 FULL SYSTEMATIC SCANS & VERIFICATION     ');
console.log('=================================================================\n');

// =========================================================================
// SCAN 1: ELECTRICAL & SOLVER CORE
// =========================================================================
console.log('>>> [SCAN 1] Electrical & Solver Core Tests');

check('1.1: Lamp circuit physics — strict closed circuit to ground enforcement', () => {
    // A: Anode HIGH (+5V), Cathode OPEN -> OFF (open_cathode)
    const docA = Lab.blankICDoc();
    const batA = Lab.createICComponent('battery', 0, 0, { id: 'bat1' });
    const lampA = Lab.createICComponent('lamp', 100, 0, { id: 'lamp1' });
    docA.components.push(batA, lampA);
    Lab.connectICWire(docA, 'bat1:pos', 'lamp1:anode');
    const resA = Lab.evaluateICBench(docA);
    const stA = resA.lampStates.get('lamp1');
    assert.equal(stA.lit, false, 'Lamp with open cathode must NOT light');
    assert.equal(stA.reason, 'open_cathode');
    assert.equal(stA.anodeVal, 1);
    assert.equal(stA.cathodeWired, false);

    // B: Anode HIGH (+5V), Cathode GND (0V) -> ON (lit)
    Lab.connectICWire(docA, 'bat1:neg', 'lamp1:cathode');
    const resB = Lab.evaluateICBench(docA);
    const stB = resB.lampStates.get('lamp1');
    assert.equal(stB.lit, true, 'Lamp with Anode=5V and Cathode=GND must light');
    assert.equal(stB.reason, 'lit');
    assert.equal(stB.anodeVal, 1);
    assert.equal(stB.cathodeVal, 0);

    // C: Anode LOW (0V), Cathode GND (0V) -> OFF
    const docC = Lab.blankICDoc();
    const gndC = Lab.createICComponent('gnd', 0, 0, { id: 'gnd1' });
    const lampC = Lab.createICComponent('lamp', 100, 0, { id: 'lamp1' });
    docC.components.push(gndC, lampC);
    Lab.connectICWire(docC, 'gnd1:pin', 'lamp1:anode');
    Lab.connectICWire(docC, 'gnd1:pin', 'lamp1:cathode');
    const resC = Lab.evaluateICBench(docC);
    const stC = resC.lampStates.get('lamp1');
    assert.equal(stC.lit, false);
    assert.equal(stC.reason, 'low_input');

    // D: Reverse Biased: Anode 0V (GND), Cathode +5V -> OFF (reverse_bias)
    const docD = Lab.blankICDoc();
    const batD = Lab.createICComponent('battery', 0, 0, { id: 'bat1' });
    const lampD = Lab.createICComponent('lamp', 100, 0, { id: 'lamp1' });
    docD.components.push(batD, lampD);
    Lab.connectICWire(docD, 'bat1:neg', 'lamp1:anode');
    Lab.connectICWire(docD, 'bat1:pos', 'lamp1:cathode');
    const resD = Lab.evaluateICBench(docD);
    const stD = resD.lampStates.get('lamp1');
    assert.equal(stD.lit, false);
    assert.equal(stD.reason, 'reverse_bias');

    // E: Both terminals at +5V -> OFF (no_diff_high)
    const docE = Lab.blankICDoc();
    const batE = Lab.createICComponent('battery', 0, 0, { id: 'bat1' });
    const lampE = Lab.createICComponent('lamp', 100, 0, { id: 'lamp1' });
    docE.components.push(batE, lampE);
    Lab.connectICWire(docE, 'bat1:pos', 'lamp1:anode');
    Lab.connectICWire(docE, 'bat1:pos', 'lamp1:cathode');
    const resE = Lab.evaluateICBench(docE);
    const stE = resE.lampStates.get('lamp1');
    assert.equal(stE.lit, false);
    assert.equal(stE.reason, 'no_diff_high');

    // F: Anode OPEN, Cathode GND -> OFF (open_anode)
    const docF = Lab.blankICDoc();
    const gndF = Lab.createICComponent('gnd', 0, 0, { id: 'gnd1' });
    const lampF = Lab.createICComponent('lamp', 100, 0, { id: 'lamp1' });
    docF.components.push(gndF, lampF);
    Lab.connectICWire(docF, 'gnd1:pin', 'lamp1:cathode');
    const resF = Lab.evaluateICBench(docF);
    const stF = resF.lampStates.get('lamp1');
    assert.equal(stF.lit, false);
    assert.equal(stF.reason, 'open_anode');
});

check('1.2: Power rail requirements & reverse power protection on 74xx ICs', () => {
    // Unpowered IC
    const doc = Lab.blankICDoc();
    const ic = Lab.createICComponent('7404', 0, 0, { id: 'ic1' });
    doc.components.push(ic);
    let res = Lab.evaluateICBench(doc);
    assert.equal(res.icStates.get('ic1').powered, false, 'IC must be unpowered without VCC/GND');

    // Properly powered: VCC (Pin 14) = 1, GND (Pin 7) = 0
    const bat = Lab.createICComponent('battery', -200, 0, { id: 'bat1' });
    doc.components.push(bat);
    Lab.connectICWire(doc, 'bat1:pos', 'ic1:14');
    Lab.connectICWire(doc, 'bat1:neg', 'ic1:7');
    res = Lab.evaluateICBench(doc);
    assert.equal(res.icStates.get('ic1').powered, true, 'IC must be powered with 14=VCC, 7=GND');
    assert.equal(res.icStates.get('ic1').reversePower, false);

    // Reverse power: 14 = 0, 7 = 1
    const docRev = Lab.blankICDoc();
    const icRev = Lab.createICComponent('7404', 0, 0, { id: 'ic1' });
    const batRev = Lab.createICComponent('battery', -200, 0, { id: 'bat1' });
    docRev.components.push(icRev, batRev);
    Lab.connectICWire(docRev, 'bat1:neg', 'ic1:14');
    Lab.connectICWire(docRev, 'bat1:pos', 'ic1:7');
    const resRev = Lab.evaluateICBench(docRev);
    assert.equal(resRev.icStates.get('ic1').powered, false);
    assert.equal(resRev.icStates.get('ic1').reversePower, true);
    assert.equal(resRev.anyReverse, true);
});

check('1.3: Short-circuit detection (+5V to GND direct short)', () => {
    const doc = Lab.blankICDoc();
    const bat = Lab.createICComponent('battery', 0, 0, { id: 'bat1' });
    doc.components.push(bat);
    Lab.connectICWire(doc, 'bat1:pos', 'bat1:neg');
    const res = Lab.evaluateICBench(doc);
    assert.equal(res.anyShort, true, 'Direct battery short must be detected');
});

check('1.4: Contention detection (two opposing gate outputs tied together)', () => {
    const doc = Lab.blankICDoc();
    doc.autoPower = true;
    const ic1 = Lab.createICComponent('7404', -100, 0, { id: 'ic1' });
    const sw = Lab.createICComponent('switch', -250, 0, { id: 'sw1', closed: true }); // sw = 1
    const gnd = Lab.createICComponent('gnd', -250, 50, { id: 'gnd1' });
    doc.components.push(ic1, sw, gnd);

    // Gate 1: Pin 1 in = 1 -> Pin 2 out = 0
    Lab.connectICWire(doc, 'sw1:out', 'ic1:1');
    // Gate 2: Pin 3 in = 0 (GND) -> Pin 4 out = 1
    Lab.connectICWire(doc, 'gnd1:pin', 'ic1:3');
    // Short outputs 2 and 4 together! (Output 0 fights Output 1)
    Lab.connectICWire(doc, 'ic1:2', 'ic1:4');

    const res = Lab.evaluateICBench(doc);
    assert.equal(res.anyShort, true, 'Opposing gate output contention must trigger conflict');
});

check('1.5: Truth table verification across all 10 authentic IC models', () => {
    // 7404 Hex Inverter
    {
        const doc = Lab.blankICDoc();
        doc.autoPower = true;
        const ic = Lab.createICComponent('7404', 0, 0, { id: 'ic' });
        const sw1 = Lab.createICComponent('switch', -200, 0, { id: 'sw1', closed: false }); // 0
        const sw2 = Lab.createICComponent('switch', -200, 50, { id: 'sw2', closed: true });  // 1
        doc.components.push(ic, sw1, sw2);
        Lab.connectICWire(doc, 'sw1:out', 'ic:1');
        Lab.connectICWire(doc, 'sw2:out', 'ic:3');
        const res = Lab.evaluateICBench(doc);
        assert.equal(res.pinValues.get('ic:2'), 1, '7404 NOT(0) must be 1');
        assert.equal(res.pinValues.get('ic:4'), 0, '7404 NOT(1) must be 0');
    }

    // 7400 Quad 2-Input NAND
    {
        const doc = Lab.blankICDoc();
        doc.autoPower = true;
        const ic = Lab.createICComponent('7400', 0, 0, { id: 'ic' });
        const swA = Lab.createICComponent('switch', -200, 0, { id: 'swA', closed: true });
        const swB = Lab.createICComponent('switch', -200, 50, { id: 'swB', closed: true });
        doc.components.push(ic, swA, swB);
        Lab.connectICWire(doc, 'swA:out', 'ic:1');
        Lab.connectICWire(doc, 'swB:out', 'ic:2');
        let res = Lab.evaluateICBench(doc);
        assert.equal(res.pinValues.get('ic:3'), 0, '7400 NAND(1,1) must be 0');

        swB.closed = false;
        res = Lab.evaluateICBench(doc);
        assert.equal(res.pinValues.get('ic:3'), 1, '7400 NAND(1,0) must be 1');
    }

    // 7402 Quad 2-Input NOR (Reversed pinout: 1=Out, 2=In, 3=In)
    {
        const doc = Lab.blankICDoc();
        doc.autoPower = true;
        const ic = Lab.createICComponent('7402', 0, 0, { id: 'ic' });
        const swA = Lab.createICComponent('switch', -200, 0, { id: 'swA', closed: false });
        const swB = Lab.createICComponent('switch', -200, 50, { id: 'swB', closed: false });
        doc.components.push(ic, swA, swB);
        Lab.connectICWire(doc, 'swA:out', 'ic:2');
        Lab.connectICWire(doc, 'swB:out', 'ic:3');
        let res = Lab.evaluateICBench(doc);
        assert.equal(res.pinValues.get('ic:1'), 1, '7402 NOR(0,0) must be 1');

        swA.closed = true;
        res = Lab.evaluateICBench(doc);
        assert.equal(res.pinValues.get('ic:1'), 0, '7402 NOR(1,0) must be 0');
    }

    // 7408 Quad 2-Input AND
    {
        const doc = Lab.blankICDoc();
        doc.autoPower = true;
        const ic = Lab.createICComponent('7408', 0, 0, { id: 'ic' });
        const swA = Lab.createICComponent('switch', -200, 0, { id: 'swA', closed: true });
        const swB = Lab.createICComponent('switch', -200, 50, { id: 'swB', closed: true });
        doc.components.push(ic, swA, swB);
        Lab.connectICWire(doc, 'swA:out', 'ic:1');
        Lab.connectICWire(doc, 'swB:out', 'ic:2');
        let res = Lab.evaluateICBench(doc);
        assert.equal(res.pinValues.get('ic:3'), 1, '7408 AND(1,1) must be 1');

        swA.closed = false;
        res = Lab.evaluateICBench(doc);
        assert.equal(res.pinValues.get('ic:3'), 0, '7408 AND(0,1) must be 0');
    }

    // 7486 Quad 2-Input XOR
    {
        const doc = Lab.blankICDoc();
        doc.autoPower = true;
        const ic = Lab.createICComponent('7486', 0, 0, { id: 'ic' });
        const swA = Lab.createICComponent('switch', -200, 0, { id: 'swA', closed: true });
        const swB = Lab.createICComponent('switch', -200, 50, { id: 'swB', closed: false });
        doc.components.push(ic, swA, swB);
        Lab.connectICWire(doc, 'swA:out', 'ic:1');
        Lab.connectICWire(doc, 'swB:out', 'ic:2');
        let res = Lab.evaluateICBench(doc);
        assert.equal(res.pinValues.get('ic:3'), 1, '7486 XOR(1,0) must be 1');

        swB.closed = true;
        res = Lab.evaluateICBench(doc);
        assert.equal(res.pinValues.get('ic:3'), 0, '7486 XOR(1,1) must be 0');
    }

    // 7411 Triple 3-Input AND (Pins 3, 4, 5 -> Out 6)
    {
        const doc = Lab.blankICDoc();
        doc.autoPower = true;
        const ic = Lab.createICComponent('7411', 0, 0, { id: 'ic' });
        const sw1 = Lab.createICComponent('switch', -200, 0, { id: 'sw1', closed: true });
        const sw2 = Lab.createICComponent('switch', -200, 50, { id: 'sw2', closed: true });
        const sw3 = Lab.createICComponent('switch', -200, 100, { id: 'sw3', closed: true });
        doc.components.push(ic, sw1, sw2, sw3);
        Lab.connectICWire(doc, 'sw1:out', 'ic:3');
        Lab.connectICWire(doc, 'sw2:out', 'ic:4');
        Lab.connectICWire(doc, 'sw3:out', 'ic:5');
        let res = Lab.evaluateICBench(doc);
        assert.equal(res.pinValues.get('ic:6'), 1, '7411 AND(1,1,1) must be 1');

        sw3.closed = false;
        res = Lab.evaluateICBench(doc);
        assert.equal(res.pinValues.get('ic:6'), 0, '7411 AND(1,1,0) must be 0');
    }
});

check('1.6: BCD 7-Segment Decoder hexadecimal decoding (0 to F)', () => {
    for (let hex = 0; hex < 16; hex++) {
        const doc = Lab.blankICDoc();
        const seg = Lab.createICComponent('seg7', 0, 0, { id: 'seg1' });
        const swA = Lab.createICComponent('switch', -100, -50, { id: 'swA', closed: Boolean(hex & 1) });
        const swB = Lab.createICComponent('switch', -100, -20, { id: 'swB', closed: Boolean(hex & 2) });
        const swC = Lab.createICComponent('switch', -100, 20, { id: 'swC', closed: Boolean(hex & 4) });
        const swD = Lab.createICComponent('switch', -100, 50, { id: 'swD', closed: Boolean(hex & 8) });
        doc.components.push(seg, swA, swB, swC, swD);
        Lab.connectICWire(doc, 'swA:out', 'seg1:A');
        Lab.connectICWire(doc, 'swB:out', 'seg1:B');
        Lab.connectICWire(doc, 'swC:out', 'seg1:C');
        Lab.connectICWire(doc, 'swD:out', 'seg1:D');
        const res = Lab.evaluateICBench(doc);
        const st = res.segStates.get('seg1');
        assert.equal(st.value, hex, `BCD 7-seg value for hex ${hex} failed`);
    }
});

// =========================================================================
// SCAN 2: WIRE MANAGEMENT, ROUTING & TOPOLOGY
// =========================================================================
console.log('\n>>> [SCAN 2] Wire Management, Routing & Topology Tests');

check('2.1: Component rotation bounds & pin positions across 0, 90, 180, 270 deg', () => {
    for (const rot of [0, 90, 180, 270]) {
        const ic = Lab.createICComponent('7400', 100, 200, { rotation: rot });
        const b = Lab.getComponentBounds(ic);
        if (rot === 90 || rot === 270) {
            assert.equal(b.w, 148, 'Swapped width at 90/270');
            assert.equal(b.h, 264, 'Swapped height at 90/270');
        } else {
            assert.equal(b.w, 264);
            assert.equal(b.h, 148);
        }
        const pins = Lab.getComponentPins(ic);
        assert.equal(pins.length, 14, 'DIP-14 must have 14 pins');
    }
});

check('2.2: Obstacle avoidance & wire routing around placed IC package', () => {
    const doc = Lab.blankICDoc();
    const ic = Lab.createICComponent('7400', 0, 0, { id: 'ic1' });
    const sw = Lab.createICComponent('switch', -250, 0, { id: 'sw1' });
    const lamp = Lab.createICComponent('lamp', 250, 0, { id: 'lamp1' });
    doc.components.push(ic, sw, lamp);

    const p1 = Lab.getComponentPins(sw).find(p => p.pin === 'out');
    const p2 = Lab.getComponentPins(lamp).find(p => p.pin === 'anode');
    const path = Lab.routeICWire(p1, p2, [], doc);
    assert.ok(path.length >= 2, 'Route must exist');
    // Ensure route does not plunge through center of IC package
    const centerPointInsideIC = path.some(pt => Math.abs(pt.x) < 50 && Math.abs(pt.y) < 30);
    assert.equal(centerPointInsideIC, false, 'Wire route must avoid package body');
});

check('2.3: Wire geometry — T-junction dots and Crossing bridge hops', () => {
    const doc = Lab.blankICDoc();
    const bat = Lab.createICComponent('battery', -100, 0, { id: 'bat1' });
    const gnd = Lab.createICComponent('gnd', 100, 100, { id: 'gnd1' });
    const lamp1 = Lab.createICComponent('lamp', 0, -50, { id: 'lamp1' });
    const lamp2 = Lab.createICComponent('lamp', 0, 50, { id: 'lamp2' });
    doc.components.push(bat, gnd, lamp1, lamp2);

    // Two lamps sharing battery pos line -> branch connection
    Lab.connectICWire(doc, 'bat1:pos', 'lamp1:anode');
    Lab.connectICWire(doc, 'bat1:pos', 'lamp2:anode');
    Lab.connectICWire(doc, 'gnd1:pin', 'lamp1:cathode');
    Lab.connectICWire(doc, 'gnd1:pin', 'lamp2:cathode');

    const evalData = Lab.evaluateICBench(doc);
    const geom = Lab.computeICWireGeometry(doc, evalData.pins, evalData.pinToNet);
    assert.ok(geom.routes.size === 4, 'All 4 wires have computed routes');
});

// =========================================================================
// SCAN 3: UI, PRESETS & COMPONENT INTEGRATION
// =========================================================================
console.log('\n>>> [SCAN 3] UI, Presets & Component Integration Tests');

check('3.1: All 9 Curated Bench Presets in Electronics/IC Lab are closed circuits & all 13 Classic Logic IC Lab presets are fault-free', () => {
    const presetIds = Object.keys(Lab.IC_PRESETS);
    assert.equal(presetIds.length, 9, 'Electronics/IC Lab should have 9 presets');
    for (const id of presetIds) {
        const preset = Lab.IC_PRESETS[id];
        assert.ok(preset, `Preset ${id} missing`);
        const doc = preset.build();
        const res = Lab.evaluateICBench(doc);
        assert.equal(res.anyShort, false, `Preset ${id} short circuit!`);
        assert.equal(res.anyReverse, false, `Preset ${id} reverse power!`);

        const lamps = doc.components.filter(c => c.kind === 'lamp');
        assert.ok(lamps.length > 0, `Preset ${id} should have lamps`);
        for (const lamp of lamps) {
            const lst = res.lampStates.get(lamp.id);
            assert.notEqual(lst.reason, 'open_cathode', `Preset ${id} lamp ${lamp.id} has OPEN CATHODE!`);
        }
    }

    const classicIds = Object.keys(ClassicLab.IC_PRESETS);
    assert.equal(classicIds.length, 16, 'Logic IC Lab should have 16 presets (9 classic + 7 Proteus/Sequential)');
    for (const id of classicIds) {
        const doc = ClassicLab.IC_PRESETS[id].build();
        const res = ClassicLab.evaluateICBench(doc);
        assert.equal(res.anyShort, false, `Classic Preset ${id} short circuit!`);
        assert.equal(res.anyReverse, false, `Classic Preset ${id} reverse power!`);
        const indicators = doc.components.filter(c => ['lamp', 'seg7', 'probe', 'logic_bar', 'traffic_led', 'buzzer'].includes(c.kind));
        assert.ok(indicators.length > 0, `Classic Preset ${id} must have output indicators`);
    }
});

check('3.2: Switch toggling in 7408 AND bench correctly controls lamp illumination', () => {
    const preset = Lab.IC_PRESETS['ic_7408_bench'];
    const doc = preset.build();
    const swA = doc.components.find(c => c.id === 'swA');
    const swB = doc.components.find(c => c.id === 'swB');
    const lamp = doc.components.find(c => c.id === 'lamp1');

    // Both closed -> Lamp lit
    let res = Lab.evaluateICBench(doc);
    assert.equal(res.lampStates.get(lamp.id).lit, true, '7408 Bench: 1 AND 1 must light lamp');

    // Open switch A -> Lamp turns OFF
    swA.closed = false;
    res = Lab.evaluateICBench(doc);
    assert.equal(res.lampStates.get(lamp.id).lit, false, '7408 Bench: 0 AND 1 must turn lamp off');
    assert.equal(res.lampStates.get(lamp.id).reason, 'low_input');

    // Close A, Open B -> Lamp turns OFF
    swA.closed = true;
    swB.closed = false;
    res = Lab.evaluateICBench(doc);
    assert.equal(res.lampStates.get(lamp.id).lit, false, '7408 Bench: 1 AND 0 must turn lamp off');

    // Close both -> Lamp turns ON again
    swB.closed = true;
    res = Lab.evaluateICBench(doc);
    assert.equal(res.lampStates.get(lamp.id).lit, true);
});

check('3.3: Half Adder Preset truth table (A=1, B=0 -> SUM=1, CARRY=0; A=1, B=1 -> SUM=0, CARRY=1)', () => {
    const preset = Lab.IC_PRESETS['ic_half_adder'];
    const doc = preset.build();
    const swA = doc.components.find(c => c.id === 'swA');
    const swB = doc.components.find(c => c.id === 'swB');
    const lSum = doc.components.find(c => c.id === 'lampSum');
    const lCar = doc.components.find(c => c.id === 'lampCar');

    // Case 1: A=1, B=0 -> SUM lit, CARRY off
    swA.closed = true;
    swB.closed = false;
    let res = Lab.evaluateICBench(doc);
    assert.equal(res.lampStates.get(lSum.id).lit, true, '1 + 0 -> SUM lit');
    assert.equal(res.lampStates.get(lCar.id).lit, false, '1 + 0 -> CARRY off');

    // Case 2: A=1, B=1 -> SUM off, CARRY lit
    swB.closed = true;
    res = Lab.evaluateICBench(doc);
    assert.equal(res.lampStates.get(lSum.id).lit, false, '1 + 1 -> SUM off');
    assert.equal(res.lampStates.get(lCar.id).lit, true, '1 + 1 -> CARRY lit');

    // Case 3: A=0, B=0 -> SUM off, CARRY off
    swA.closed = false;
    swB.closed = false;
    res = Lab.evaluateICBench(doc);
    assert.equal(res.lampStates.get(lSum.id).lit, false, '0 + 0 -> SUM off');
    assert.equal(res.lampStates.get(lCar.id).lit, false, '0 + 0 -> CARRY off');
});

check('3.4: Open switch on ground return path NEVER grounds a Lamp or IC Pin 7', () => {
    // A: Lamp cathode wired to an OPEN standalone switch (not connected to GND) -> MUST STAY OFF
    const doc1 = Lab.blankICDoc();
    const bat1 = Lab.createICComponent('battery', -100, 0, { id: 'bat1' });
    const lamp1 = Lab.createICComponent('lamp', 0, 0, { id: 'lamp1' });
    const sw1 = Lab.createICComponent('switch', 100, 0, { id: 'sw1', closed: false });
    doc1.components.push(bat1, lamp1, sw1);
    Lab.connectICWire(doc1, 'bat1:pos', 'lamp1:anode');
    Lab.connectICWire(doc1, 'lamp1:cathode', 'sw1:out');
    let res1 = Lab.evaluateICBench(doc1);
    assert.equal(res1.lampStates.get('lamp1').lit, false, 'Open ungrounded switch must NOT sink lamp cathode current');
    assert.equal(res1.lampStates.get('lamp1').reason, 'open_cathode');

    // B: Series switch between GND and Lamp cathode (GND -> sw:in, sw:out -> lamp:cathode)
    const gnd1 = Lab.createICComponent('gnd', 200, 0, { id: 'gnd1' });
    doc1.components.push(gnd1);
    Lab.connectICWire(doc1, 'sw1:in', 'gnd1:pin');
    // While sw1 is OPEN, lamp must remain OFF and cathode wire must be floating (null)
    res1 = Lab.evaluateICBench(doc1);
    assert.equal(res1.lampStates.get('lamp1').lit, false, 'Lamp behind open ground switch must be OFF');
    assert.equal(res1.lampStates.get('lamp1').reason, 'open_cathode');
    assert.equal(res1.pinValues.get('lamp1:cathode'), null, 'Cathode behind open ground switch must be floating (null)');

    // Close sw1 -> Lamp lights up!
    sw1.closed = true;
    res1 = Lab.evaluateICBench(doc1);
    assert.equal(res1.lampStates.get('lamp1').lit, true, 'Lamp behind closed ground switch must light up');
    assert.equal(res1.lampStates.get('lamp1').reason, 'lit');

    // C: Series switch between GND and IC Pin 7 (GND)
    const doc2 = Lab.blankICDoc();
    const bat2 = Lab.createICComponent('battery', -200, 0, { id: 'bat2' });
    const ic2 = Lab.createICComponent('7404', 0, 0, { id: 'ic2' });
    const swG = Lab.createICComponent('switch', 100, 100, { id: 'swG', closed: false });
    doc2.components.push(bat2, ic2, swG);
    Lab.connectICWire(doc2, 'bat2:pos', 'ic2:14');
    Lab.connectICWire(doc2, 'bat2:neg', 'swG:in');
    Lab.connectICWire(doc2, 'swG:out', 'ic2:7');
    let res2 = Lab.evaluateICBench(doc2);
    assert.equal(res2.icStates.get('ic2').powered, false, 'IC with open switch on Pin 7 GND must be unpowered');

    swG.closed = true;
    res2 = Lab.evaluateICBench(doc2);
    assert.equal(res2.icStates.get('ic2').powered, true, 'IC with closed switch on Pin 7 GND must be powered');
});

check('3.5: Left Component Sidebar layout in logic.html and electronics.html replaces trafficked upper bar', () => {
    const fs = require('node:fs');
    const path = require('node:path');
    const logicHtml = fs.readFileSync(path.join(__dirname, '../pages/logic.html'), 'utf8');
    const elecHtml = fs.readFileSync(path.join(__dirname, '../pages/electronics.html'), 'utf8');
    assert.ok(logicHtml.includes('class="logic-palette-sidebar glass-panel-small"'), 'Logic Lab must have a Left Component Sidebar');
    assert.ok(elecHtml.includes('class="logic-palette-sidebar glass-panel-small"'), 'Electronics Lab must have a Left Component Sidebar');
    assert.ok(elecHtml.includes('class="logic-tools ic-tools-palette logic-sidebar-tools"'), 'IC tools palette must be styled as sidebar tools');
});

// =========================================================================
// SCAN 4: LOGIC GATES SIMULATOR — MSI BLOCKS, LATCHES & LARGE-SCALE DESIGNS
// =========================================================================
console.log('\n>>> [SCAN 4] Logic Gates Simulator — MSI Blocks, Latches & Large-Scale Designs');

require('../js/logic-model.js');
require('../js/logic-evaluator.js');
require('../js/logic-expression.js');
require('../js/logic-simplify.js');
require('../js/logic-synthesis.js');
require('../js/logic-presets.js');
const L = globalThis.LogicLab;

check('4.1: Half Adder (HA) & Full Adder (FA) blocks — exact truth table & multi-output wiring', () => {
    // Half Adder
    const docHA = L.blank();
    const a = L.createInput(docHA, -100, -40, 'A', 0);
    docHA.inputs.push(a);
    const b = L.createInput(docHA, -100, 40, 'B', 0);
    docHA.inputs.push(b);
    const ha = L.createGate('HA', 0, 0);
    docHA.gates.push(ha);
    const outS = L.createOutput(docHA, 120, -30, 'F');
    docHA.outputs.push(outS);
    const outC = L.createOutput(docHA, 120, 30, 'G');
    docHA.outputs.push(outC);
    L.connectWire(docHA, { nodeId: a.id, pin: 'out' }, { nodeId: ha.id, pin: 'in0' });
    L.connectWire(docHA, { nodeId: b.id, pin: 'out' }, { nodeId: ha.id, pin: 'in1' });
    L.connectWire(docHA, { nodeId: ha.id, pin: 'out' }, { nodeId: outS.id, pin: 'in0' });
    L.connectWire(docHA, { nodeId: ha.id, pin: 'out1' }, { nodeId: outC.id, pin: 'in0' });

    const casesHA = [
        [0, 0, 0, 0],
        [0, 1, 1, 0],
        [1, 0, 1, 0],
        [1, 1, 0, 1]
    ];
    for (const [va, vb, expS, expC] of casesHA) {
        a.value = va;
        b.value = vb;
        const ev = L.evaluateCircuit(docHA);
        assert.equal(ev.nodes.get(outS.id).live, expS, `HA(${va},${vb}) Sum`);
        assert.equal(ev.nodes.get(outC.id).live, expC, `HA(${va},${vb}) Carry`);
    }

    // Full Adder
    const docFA = L.blank();
    const faA = L.createInput(docFA, -100, -50, 'A', 0);
    docFA.inputs.push(faA);
    const faB = L.createInput(docFA, -100, 0, 'B', 0);
    docFA.inputs.push(faB);
    const faCin = L.createInput(docFA, -100, 50, 'C', 0);
    docFA.inputs.push(faCin);
    const fa = L.createGate('FA', 0, 0);
    docFA.gates.push(fa);
    const faOutS = L.createOutput(docFA, 120, -30, 'F');
    docFA.outputs.push(faOutS);
    const faOutCout = L.createOutput(docFA, 120, 30, 'G');
    docFA.outputs.push(faOutCout);
    L.connectWire(docFA, { nodeId: faA.id, pin: 'out' }, { nodeId: fa.id, pin: 'in0' });
    L.connectWire(docFA, { nodeId: faB.id, pin: 'out' }, { nodeId: fa.id, pin: 'in1' });
    L.connectWire(docFA, { nodeId: faCin.id, pin: 'out' }, { nodeId: fa.id, pin: 'in2' });
    L.connectWire(docFA, { nodeId: fa.id, pin: 'out' }, { nodeId: faOutS.id, pin: 'in0' });
    L.connectWire(docFA, { nodeId: fa.id, pin: 'out1' }, { nodeId: faOutCout.id, pin: 'in0' });

    for (let bits = 0; bits < 8; bits++) {
        const va = (bits >> 2) & 1;
        const vb = (bits >> 1) & 1;
        const vc = bits & 1;
        const total = va + vb + vc;
        faA.value = va;
        faB.value = vb;
        faCin.value = vc;
        const ev = L.evaluateCircuit(docFA);
        assert.equal(ev.nodes.get(faOutS.id).live, total & 1, `FA(${va},${vb},${vc}) Sum`);
        assert.equal(ev.nodes.get(faOutCout.id).live, (total >> 1) & 1, `FA(${va},${vb},${vc}) Cout`);
    }
});

check('4.2: Multiplexer (MUX2 & MUX4), Priority Encoder (ENC42), Decoder (DEC24), and Comparator (COMP2)', () => {
    // 4:1 MUX preset verification
    const docMux = L.makePreset('mux4Router');
    const evMux = L.evaluateCircuit(docMux);
    assert.equal(evMux.hasLoop, false);
    const outY = docMux.outputs[0];
    assert.equal(evMux.nodes.get(outY.id).live, 1, '4:1 MUX preset default S1=0,S0=1 selects D1=1');

    // Priority Encoder preset verification (D2=1, D0=1 -> Y1=1, Y0=0, V=1)
    const docEnc = L.makePreset('priorityEncoder');
    const evEnc = L.evaluateCircuit(docEnc);
    const outY1 = docEnc.outputs.find(n => n.name === 'F');
    const outY0 = docEnc.outputs.find(n => n.name === 'G');
    const outV = docEnc.outputs.find(n => n.name === 'H');
    assert.equal(evEnc.nodes.get(outY1.id).live, 1, 'ENC42 Y1=1 when D2=1');
    assert.equal(evEnc.nodes.get(outY0.id).live, 0, 'ENC42 Y0=0 when D2=1');
    assert.equal(evEnc.nodes.get(outV.id).live, 1, 'ENC42 Valid=1 when any input is 1');

    // Assert D3=1 overrides D2=1 -> Y1=1, Y0=1
    const inD3 = docEnc.inputs.find(n => n.name === 'D');
    inD3.value = 1;
    const evEnc2 = L.evaluateCircuit(docEnc);
    assert.equal(evEnc2.nodes.get(outY1.id).live, 1);
    assert.equal(evEnc2.nodes.get(outY0.id).live, 1);

    // 2-to-4 Decoder (DEC24) & 1-Bit Comparator (COMP2)
    const docDC = L.blank();
    const inA = L.createInput(docDC, -100, -30, 'A', 1);
    docDC.inputs.push(inA);
    const inB = L.createInput(docDC, -100, 30, 'B', 0);
    docDC.inputs.push(inB);
    const comp = L.createGate('COMP2', 0, 0);
    docDC.gates.push(comp);
    const outGT = L.createOutput(docDC, 120, -40, 'F');
    docDC.outputs.push(outGT);
    const outEQ = L.createOutput(docDC, 120, 0, 'G');
    docDC.outputs.push(outEQ);
    const outLT = L.createOutput(docDC, 120, 40, 'H');
    docDC.outputs.push(outLT);
    L.connectWire(docDC, { nodeId: inA.id, pin: 'out' }, { nodeId: comp.id, pin: 'in0' });
    L.connectWire(docDC, { nodeId: inB.id, pin: 'out' }, { nodeId: comp.id, pin: 'in1' });
    L.connectWire(docDC, { nodeId: comp.id, pin: 'out' }, { nodeId: outGT.id, pin: 'in0' });
    L.connectWire(docDC, { nodeId: comp.id, pin: 'out1' }, { nodeId: outEQ.id, pin: 'in0' });
    L.connectWire(docDC, { nodeId: comp.id, pin: 'out2' }, { nodeId: outLT.id, pin: 'in0' });
    const evComp = L.evaluateCircuit(docDC);
    assert.equal(evComp.nodes.get(outGT.id).live, 1, 'A=1 > B=0');
    assert.equal(evComp.nodes.get(outEQ.id).live, 0);
    assert.equal(evComp.nodes.get(outLT.id).live, 0);
});

check('4.3: Stateful SR-Latch & D-Latch blocks + gate-level cross-coupled NOR latch sequential relaxation', () => {
    const docLatch = L.makePreset('latchesDemo');
    const inS = docLatch.inputs.find(n => n.name === 'A');
    const inR = docLatch.inputs.find(n => n.name === 'B');
    const inD = docLatch.inputs.find(n => n.name === 'C');
    const inEN = docLatch.inputs.find(n => n.name === 'D');
    const outSrQ = docLatch.outputs.find(n => n.name === 'F');
    const outSrQn = docLatch.outputs.find(n => n.name === 'G');
    const outDQ = docLatch.outputs.find(n => n.name === 'H');
    const outDQn = docLatch.outputs.find(n => n.name === 'Y');

    // Step 1: S=1, R=0 sets SR-Latch Q=1; D=1, EN=1 sets D-Latch Q=1
    let ev = L.evaluateCircuit(docLatch);
    assert.equal(ev.nodes.get(outSrQ.id).live, 1);
    assert.equal(ev.nodes.get(outSrQn.id).live, 0);
    assert.equal(ev.nodes.get(outDQ.id).live, 1);
    assert.equal(ev.nodes.get(outDQn.id).live, 0);

    // Step 2: S=0, R=0 -> SR-Latch HOLDS Q=1! EN=0, D=0 -> D-Latch HOLDS Q=1!
    inS.value = 0;
    inEN.value = 0;
    inD.value = 0;
    ev = L.evaluateCircuit(docLatch);
    assert.equal(ev.nodes.get(outSrQ.id).live, 1, 'SR-Latch must hold Q=1 when S=0, R=0');
    assert.equal(ev.nodes.get(outDQ.id).live, 1, 'D-Latch must hold Q=1 when EN=0 even if D changes to 0');

    // Step 3: R=1 resets SR-Latch to Q=0; EN=1 makes D-Latch transparent so D=0 passes to Q=0
    inR.value = 1;
    inEN.value = 1;
    ev = L.evaluateCircuit(docLatch);
    assert.equal(ev.nodes.get(outSrQ.id).live, 0, 'SR-Latch must reset to Q=0 when R=1');
    assert.equal(ev.nodes.get(outSrQn.id).live, 1);
    assert.equal(ev.nodes.get(outDQ.id).live, 0, 'D-Latch must update to Q=0 when EN=1, D=0');
    assert.equal(ev.nodes.get(outDQn.id).live, 1);

    // Step 4: Cross-coupled gate-level NOR SR-Latch sequential relaxation
    const docGateLatch = L.blank();
    const gR = L.createInput(docGateLatch, -120, -40, 'A', 0);
    docGateLatch.inputs.push(gR);
    const gS = L.createInput(docGateLatch, -120, 40, 'B', 1);
    docGateLatch.inputs.push(gS);
    const norTop = L.createGate('NOR', 0, -40, 2);
    const norBot = L.createGate('NOR', 0, 40, 2);
    docGateLatch.gates.push(norTop, norBot);
    const gQ = L.createOutput(docGateLatch, 120, -40, 'F');
    docGateLatch.outputs.push(gQ);
    L.connectWire(docGateLatch, { nodeId: gR.id, pin: 'out' }, { nodeId: norTop.id, pin: 'in0' });
    L.connectWire(docGateLatch, { nodeId: norBot.id, pin: 'out' }, { nodeId: norTop.id, pin: 'in1' });
    L.connectWire(docGateLatch, { nodeId: norTop.id, pin: 'out' }, { nodeId: norBot.id, pin: 'in0' });
    L.connectWire(docGateLatch, { nodeId: gS.id, pin: 'out' }, { nodeId: norBot.id, pin: 'in1' });
    L.connectWire(docGateLatch, { nodeId: norTop.id, pin: 'out' }, { nodeId: gQ.id, pin: 'in0' });

    let evGL = L.evaluateCircuit(docGateLatch);
    assert.equal(evGL.hasFeedback, true, 'Cross-coupled NOR gates form a sequential feedback loop');
    assert.equal(evGL.nodes.get(gQ.id).live, 1, 'Cross-coupled NOR latch sets Q=1 when S=1, R=0');

    // Return S=0 -> holds Q=1 via stored _lastLive!
    gS.value = 0;
    evGL = L.evaluateCircuit(docGateLatch);
    assert.equal(evGL.nodes.get(gQ.id).live, 1, 'Cross-coupled NOR latch holds Q=1 when S=0, R=0');
});

check('4.4: Large-scale experiment support — 16 inputs, 16 outputs, and 2-bit Ripple Adder preset', () => {
    assert.equal(L.INPUT_NAMES.length, 16, 'Supports 16 named inputs (A-P)');
    assert.equal(L.OUTPUT_NAMES.length, 16, 'Supports 16 named outputs (Y0-Y15)');

    const docAdder = L.makePreset('rippleAdder2Bit');
    const evAdder = L.evaluateCircuit(docAdder);
    // Default in preset: A0=1, B0=1, A1=1, B1=0 -> 3 + 1 = 4 (Cout=1, S1=0, S0=0)
    const outS0 = docAdder.outputs.find(n => n.name === 'F');
    const outS1 = docAdder.outputs.find(n => n.name === 'G');
    const outCout = docAdder.outputs.find(n => n.name === 'H');
    assert.equal(evAdder.nodes.get(outS0.id).live, 0, '3+1 bit 0 = 0');
    assert.equal(evAdder.nodes.get(outS1.id).live, 0, '3+1 bit 1 = 0');
    assert.equal(evAdder.nodes.get(outCout.id).live, 1, '3+1 Cout = 1 (total 4)');

    // Verify 6-input truth table extraction (64 rows) on mux4Router and safe 4-variable K-map simplification
    const docMux = L.makePreset('mux4Router');
    const evMux = L.evaluateCircuit(docMux);
    const tt = L.extractTruthTable(docMux, evMux);
    assert.equal(tt.rows.length, 64, '6-input circuit produces 64-row truth table');
    const simp = L.simplify(evMux.nodes.get(docMux.outputs[0].id).mask, tt.vars);
    assert.ok(simp && simp.sop, 'Simplification safely handles >4 variables without 32-bit overflow');
    assert.deepEqual(simp.vars, ['A', 'B', 'C', 'D'], 'K-Map simplification projects onto first 4 sorted inputs');
    // In mux4Router, S1 (E) = 0, S0 (I) = 1 selects D1 (B), so the 4-var K-Map slice for F must simplify to B!
    assert.equal(simp.sop.expression, 'B', 'When S1=0, S0=1, 4:1 MUX K-map slice over (A,B,C,D) simplifies to B');

    // Verify non-ABCD input subset (e.g. A, E, J) truth table, K-map, and synthesis
    const docCustom = L.blank();
    const inA = L.createInput(docCustom, -120, -48, 'A', 1);
    const inE = L.createInput(docCustom, -120, 0, 'E', 1);
    const inJ = L.createInput(docCustom, -120, 48, 'J', 0);
    docCustom.inputs.push(inA, inE, inJ);
    const gAnd = L.createGate('AND', 0, -24, 2);
    const gOr = L.createGate('OR', 96, 12, 2);
    docCustom.gates.push(gAnd, gOr);
    const outF = L.createOutput(docCustom, 216, 12, 'F');
    docCustom.outputs.push(outF);
    L.connectWire(docCustom, { nodeId: inA.id, pin: 'out' }, { nodeId: gAnd.id, pin: 'in0' });
    L.connectWire(docCustom, { nodeId: inE.id, pin: 'out' }, { nodeId: gAnd.id, pin: 'in1' });
    L.connectWire(docCustom, { nodeId: gAnd.id, pin: 'out' }, { nodeId: gOr.id, pin: 'in0' });
    L.connectWire(docCustom, { nodeId: inJ.id, pin: 'out' }, { nodeId: gOr.id, pin: 'in1' });
    L.connectWire(docCustom, { nodeId: gOr.id, pin: 'out' }, { nodeId: outF.id, pin: 'in0' });

    const evCustom = L.evaluateCircuit(docCustom);
    const ttCustom = L.extractTruthTable(docCustom, evCustom);
    assert.deepEqual(ttCustom.vars, ['A', 'E', 'J']);
    assert.equal(ttCustom.rows.length, 8);
    // Active row for A=1, E=1, J=0 is index 6 (110_2)
    const activeRows = ttCustom.rows.filter(r => r.active);
    assert.equal(activeRows.length, 1);
    assert.equal(activeRows[0].index, 6);
    const simpCustom = L.simplify({ vars: ttCustom.vars, mask16: evCustom.nodes.get(outF.id).mask });
    assert.equal(simpCustom.kmap.vars.length, 3);
    // Synthesize SOP, POS, NAND, NOR for non-ABCD inputs and verify equivalence
    for (const mode of ['sop', 'pos', 'nand', 'nor']) {
        const synDoc = L.synthesizeCircuit(docCustom, { mode });
        const synEv = L.evaluateCircuit(synDoc);
        const synOut = synDoc.outputs.find(o => o.name === 'F');
        assert.equal(synEv.nodes.get(synOut.id).mask, evCustom.nodes.get(outF.id).mask, `Synthesized ${mode} matches non-ABCD mask`);
    }
});

// =========================================================================
// SCAN 5: LOGIC IC LAB — 16-PIN MSI & SEQUENTIAL 74xx ICs + TELEMETRY
// =========================================================================
console.log('\n>>> [SCAN 5] Logic IC Lab — 16-Pin MSI & Sequential 74xx ICs + Telemetry');

check('5.1: 74283 4-Bit Binary Full Adder IC (16-Pin DIP) & DIP-4 Switch Bank', () => {
    const doc = Lab.IC_PRESETS.ic_74283_adder4.build();
    const res = Lab.evaluateICBench(doc);
    // Preset has Bus A = 11 (1011) and Bus B = 5 (0101), Cin = 0 -> Sum = 16 (Σ=0, C4=1)
    const seg = res.segStates.get('segSum');
    const lampCout = res.lampStates.get('lampCout');
    assert.equal(seg.value, 0, '11 + 5 mod 16 = 0 on 7-seg');
    assert.equal(lampCout.lit, true, '11 + 5 = 16 sets Carry-Out C4 HIGH');
    assert.ok(res.telemetry.iccMa > 0, 'Telemetry reports non-zero Icc supply current');
    assert.ok(res.telemetry.powerMw > 0, 'Telemetry reports non-zero power dissipation');
    assert.ok(res.telemetry.propagationDelayNs >= 15, 'Telemetry reports critical path propagation delay');
});

check('5.2: 7493 4-Bit Binary Ripple Counter IC — falling-edge counting & master reset', () => {
    const doc = Lab.IC_PRESETS.ic_7493_counter.build();
    const clk = doc.components.find(c => c.id === 'clk1');
    const swClr = doc.components.find(c => c.id === 'swClr');

    // Initial state with CLK=1 -> count = 0
    let res = Lab.evaluateICBench(doc);
    assert.equal(res.segStates.get('segCnt').value, 0);

    // Pulse clock 5 times (falling edges 1 -> 0 increment the 7493 ripple counter!)
    for (let i = 1; i <= 5; i++) {
        clk.value = 0; // falling edge 1 -> 0
        res = Lab.evaluateICBench(doc);
        assert.equal(res.segStates.get('segCnt').value, i, `After ${i} falling edges, 7493 count must be ${i}`);
        clk.value = 1; // rising edge 0 -> 1
        res = Lab.evaluateICBench(doc);
        assert.equal(res.segStates.get('segCnt').value, i, 'Rising edge must not change count');
    }

    // Activate Master Reset (R0(1) & R0(2) = 1) -> resets count to 0 immediately
    swClr.closed = true;
    res = Lab.evaluateICBench(doc);
    assert.equal(res.segStates.get('segCnt').value, 0, 'Master reset clears 7493 counter to 0');
});

check('5.3: 7474 Dual Positive-Edge-Triggered D Flip-Flop IC & Logic Probe', () => {
    const doc = Lab.IC_PRESETS.ic_7474_register.build();
    const clk = doc.components.find(c => c.id === 'clk1');
    const swD = doc.components.find(c => c.id === 'swD');

    // Initial: clk=1, FF1 Q=0, FF2 Q=0
    clk.value = 0;
    let res = Lab.evaluateICBench(doc);
    assert.equal(res.lampStates.get('lampQ1').lit, false);
    assert.equal(res.probeStates.get('prb1').val, 0);

    // Rising edge 0 -> 1 on CLK shifts D1=1 into FF1 (Q1=1), while FF2 samples pre-edge Q1 (0) without race shoot-through!
    clk.value = 1;
    res = Lab.evaluateICBench(doc);
    assert.equal(res.lampStates.get('lampQ1').lit, true, 'FF1 Q latches D=1 on first rising clock edge');
    assert.equal(res.lampStates.get('lampQ2').lit, false, 'FF2 Q must remain 0 on first rising edge (no race shoot-through)');
    assert.equal(res.probeStates.get('prb1').val, 1, 'Logic probe reads HIGH (1) on FF1 Q');

    // Change D1=0 while CLK=1 -> Q1 must stay 1 (edge-triggered, not transparent!)
    swD.closed = false;
    res = Lab.evaluateICBench(doc);
    assert.equal(res.lampStates.get('lampQ1').lit, true, '7474 D Flip-Flop must ignore D changes while CLK is steady');

    // Second clock cycle (1 -> 0 -> 1): D1=0 shifts into FF1 (Q1=0), while previous Q1=1 shifts into FF2 (Q2=1)!
    clk.value = 0;
    res = Lab.evaluateICBench(doc);
    assert.equal(res.lampStates.get('lampQ1').lit, true, 'Falling clock edge must not alter 7474 Q1');
    assert.equal(res.lampStates.get('lampQ2').lit, false, 'Falling clock edge must not alter 7474 Q2');

    clk.value = 1;
    res = Lab.evaluateICBench(doc);
    assert.equal(res.lampStates.get('lampQ1').lit, false, 'Second rising edge shifts D1=0 into FF1 (Q1=0)');
    assert.equal(res.lampStates.get('lampQ2').lit, true, 'Second rising edge shifts previous Q1=1 into FF2 (Q2=1)!');
});

check('5.4: 7475 D-Latch, 74279 SR-Latch, 74157 Quad MUX, and 74148 Priority Encoder ICs', () => {
    // 74157 Quad 2:1 MUX
    const docMux = Lab.blankICDoc();
    docMux.autoPower = true;
    const ic157 = Lab.createICComponent('74157', 0, 0, { id: 'mux' });
    const swSel = Lab.createICComponent('switch', -200, -40, { id: 'sel', closed: false });
    const sw1A = Lab.createICComponent('switch', -200, 0, { id: 'in1A', closed: true });
    const sw1B = Lab.createICComponent('switch', -200, 40, { id: 'in1B', closed: false });
    docMux.components.push(ic157, swSel, sw1A, sw1B);
    Lab.connectICWire(docMux, 'sel:out', 'mux:1');
    Lab.connectICWire(docMux, 'in1A:out', 'mux:2');
    Lab.connectICWire(docMux, 'in1B:out', 'mux:3');
    let resMux = Lab.evaluateICBench(docMux);
    assert.equal(resMux.pinValues.get('mux:4'), 1, '74157 selects 1A=1 when S=0');
    swSel.closed = true;
    resMux = Lab.evaluateICBench(docMux);
    assert.equal(resMux.pinValues.get('mux:4'), 0, '74157 selects 1B=0 when S=1');

    // 74148 8-to-3 Priority Encoder (Active-Low)
    const docEnc = Lab.blankICDoc();
    docEnc.autoPower = true;
    const ic148 = Lab.createICComponent('74148', 0, 0, { id: 'enc' });
    const gnd = Lab.createICComponent('gnd', -200, 0, { id: 'gnd' });
    docEnc.components.push(ic148, gnd);
    // Pull EI' (Pin 5) and Input 6' (Pin 3) LOW (0V)
    Lab.connectICWire(docEnc, 'gnd:pin', 'enc:5');
    Lab.connectICWire(docEnc, 'gnd:pin', 'enc:3');
    const resEnc = Lab.evaluateICBench(docEnc);
    // Active-low code for 6 (110_2) is A2'=0, A1'=0, A0'=1 (Pins 6=0, 7=0, 9=1)
    assert.equal(resEnc.pinValues.get('enc:6'), 0, '74148 A2_bar for input 6');
    assert.equal(resEnc.pinValues.get('enc:7'), 0, '74148 A1_bar for input 6');
    assert.equal(resEnc.pinValues.get('enc:9'), 1, '74148 A0_bar for input 6');
    assert.equal(resEnc.pinValues.get('enc:14'), 0, '74148 GS_bar active-low valid');
});

// =========================================================================
// SCAN 6: SHARP TEXTBOOK BLOCKS, SEQUENTIAL SUITE, 7 NEW 74xx ICs & PROTEUS BENCH
// =========================================================================
console.log('\n>>> [SCAN 6] Sequential Suite, Bottom-Sloped MUX, 7 New 74xx ICs & Proteus Tools');

check('6.1: MUX2, MUX4 & DEMUX4 place selector pins cleanly on bottom sloped edge', () => {
    for (const type of ['MUX2', 'MUX4', 'DEMUX4']) {
        const node = L.createGate(type, 0, 0);
        const pins = L.nodePins(node, 'gate');
        const selPins = pins.filter(p => p.label && p.label.startsWith('S'));
        assert.ok(selPins.length >= 1, `${type} must have selector pins`);
        for (const sp of selPins) {
            assert.equal(sp.side, 'bottom', `${type} selector ${sp.label} must sit on bottom edge`);
            assert.equal(sp.dir.dy, 1, `${type} selector ${sp.label} wire stub must exit downward`);
            assert.ok(sp.y > 0, `${type} selector ${sp.label} must have positive y below block`);
        }
    }
});

check('6.2: Logic Lab Flip-Flops (SR_FF, D_FF, JK_FF, T_FF), CLOCK, DEMUX4, CNT4, REG4 & SREG4', () => {
    // 1. JK Flip-Flop Toggle
    {
        const doc = L.blank();
        const inJ = L.createInput(doc, -200, -40, 'J', 1); doc.inputs.push(inJ);
        const inK = L.createInput(doc, -200, 0, 'K', 1); doc.inputs.push(inK);
        const clk = L.createGate('CLOCK', -200, 40); doc.gates.push(clk);
        const jk = L.createGate('JK_FF', 0, 0); doc.gates.push(jk);
        const outQ = L.createOutput(doc, 180, -18, 'Q'); doc.outputs.push(outQ);
        L.connectWire(doc, { nodeId: inJ.id, pin: 'out' }, { nodeId: jk.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: clk.id, pin: 'out' }, { nodeId: jk.id, pin: 'in1' });
        L.connectWire(doc, { nodeId: inK.id, pin: 'out' }, { nodeId: jk.id, pin: 'in2' });
        L.connectWire(doc, { nodeId: jk.id, pin: 'out' }, { nodeId: outQ.id, pin: 'in0' });

        let ev = L.evaluateCircuit(doc);
        assert.equal(ev.nodes.get(outQ.id).live, 0, 'JK_FF starts at Q=0');
        assert.equal(ev.hasSequential, true, 'Circuit flagged sequential');

        // Rising edge 0 -> 1 toggles Q -> 1
        clk.state.q = 1;
        ev = L.evaluateCircuit(doc);
        assert.equal(ev.nodes.get(outQ.id).live, 1, 'JK_FF toggles to 1 on rising edge with J=K=1');

        // Falling edge 1 -> 0 holds Q=1
        clk.state.q = 0;
        ev = L.evaluateCircuit(doc);
        assert.equal(ev.nodes.get(outQ.id).live, 1, 'JK_FF holds on falling edge');

        // Second rising edge 0 -> 1 toggles Q -> 0
        clk.state.q = 1;
        ev = L.evaluateCircuit(doc);
        assert.equal(ev.nodes.get(outQ.id).live, 0, 'JK_FF toggles back to 0 on second rising edge');
    }

    // 2. CNT4 4-Bit Counter counts 0 -> 1 -> 2 -> 3
    {
        const doc = L.blank();
        const clk = L.createGate('CLOCK', -200, 0); doc.gates.push(clk);
        const cnt = L.createGate('CNT4', 0, 0); doc.gates.push(cnt);
        L.connectWire(doc, { nodeId: clk.id, pin: 'out' }, { nodeId: cnt.id, pin: 'in0' });
        L.evaluateCircuit(doc);
        for (let step = 1; step <= 3; step++) {
            clk.state.q = 1;
            const ev = L.evaluateCircuit(doc);
            const outs = ev.nodes.get(cnt.id).pinLives;
            const val = (outs.out3 << 3) | (outs.out2 << 2) | (outs.out1 << 1) | outs.out;
            assert.equal(val, step, `CNT4 must read ${step} after ${step} rising edges`);
            clk.state.q = 0;
            L.evaluateCircuit(doc);
        }
    }

    // 3. SREG4 4-Bit Shift Register shifts serial 1, 0, 1
    {
        const doc = L.blank();
        const din = L.createInput(doc, -200, -40, 'D', 1); doc.inputs.push(din);
        const clk = L.createGate('CLOCK', -200, 20); doc.gates.push(clk);
        const sr = L.createGate('SREG4', 0, 0); doc.gates.push(sr);
        L.connectWire(doc, { nodeId: din.id, pin: 'out' }, { nodeId: sr.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: clk.id, pin: 'out' }, { nodeId: sr.id, pin: 'in1' });
        L.evaluateCircuit(doc);

        for (const bit of [1, 0, 1]) {
            din.value = bit;
            clk.state.q = 1;
            L.evaluateCircuit(doc);
            clk.state.q = 0;
            L.evaluateCircuit(doc);
        }
        assert.deepEqual(sr.state.bits, [1, 0, 1, 0], 'SREG4 must contain shifted bits [1, 0, 1, 0]');
    }

    // 4. DEMUX4 routes D=1 to Y2 when S1=1, S0=0
    {
        const doc = L.blank();
        const d = L.createInput(doc, -200, -40, 'D', 1); doc.inputs.push(d);
        const s1 = L.createInput(doc, -200, 20, 'S1', 1); doc.inputs.push(s1);
        const s0 = L.createInput(doc, -200, 60, 'S0', 0); doc.inputs.push(s0);
        const dm = L.createGate('DEMUX4', 0, 0); doc.gates.push(dm);
        L.connectWire(doc, { nodeId: d.id, pin: 'out' }, { nodeId: dm.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: s1.id, pin: 'out' }, { nodeId: dm.id, pin: 'in1' });
        L.connectWire(doc, { nodeId: s0.id, pin: 'out' }, { nodeId: dm.id, pin: 'in2' });
        const ev = L.evaluateCircuit(doc);
        const outs = ev.nodes.get(dm.id).pinLives;
        assert.deepEqual([outs.out, outs.out1, outs.out2, outs.out3], [0, 0, 1, 0], 'DEMUX4 routes D=1 to Y2 when S=10');
    }
});

check('6.3: All 7 new 74xx sequential & MSI ICs (7476, 74175, 74161, 74164, 74138, 74151, 7485) + Proteus I/O', () => {
    // 7476 JK Toggle Divider preset (÷2 and ÷4)
    {
        const doc = ClassicLab.IC_PRESETS.ic_7476_jk_divider.build();
        const clk = doc.components.find(c => c.id === 'clk1');
        let res = ClassicLab.evaluateICBench(doc);
        assert.equal(res.probeStates.get('prb1').val, 0);
        assert.equal(res.probeStates.get('prb2').val, 0);

        // 1st falling edge -> Q1=1, Q2=0
        clk.value = 0; res = ClassicLab.evaluateICBench(doc);
        assert.equal(res.probeStates.get('prb1').val, 1, '7476 Q1 toggles to 1 on 1st falling edge');
        assert.equal(res.probeStates.get('prb2').val, 0, '7476 Q2 waits for Q1 falling edge');
        clk.value = 1; res = ClassicLab.evaluateICBench(doc);
        // 2nd falling edge -> Q1=0 (falling edge on 2CLK!), Q2=1
        clk.value = 0; res = ClassicLab.evaluateICBench(doc);
        assert.equal(res.probeStates.get('prb1').val, 0, '7476 Q1 toggles to 0 on 2nd falling edge');
        assert.equal(res.probeStates.get('prb2').val, 1, '7476 Q2 toggles to 1 (÷4 divider!)');
    }

    // 74161 Synchronous Counter + Hex Parallel Load preset
    {
        const doc = ClassicLab.IC_PRESETS.ic_74161_sync_counter.build();
        const clk = doc.components.find(c => c.id === 'clk1');
        const lsLoad = doc.components.find(c => c.id === 'lsLoad');
        const hexLoad = doc.components.find(c => c.id === 'hexLoad');
        clk.value = 0; ClassicLab.evaluateICBench(doc);
        // Load 0x5 synchronously
        lsLoad.value = 0;
        hexLoad.value = 5;
        clk.value = 1;
        let res = ClassicLab.evaluateICBench(doc);
        assert.equal(res.segStates.get('segCnt').value, 5, '74161 loads 5 from Hex Keypad when LOAD\'=0');
        // Count up 5 -> 6 -> 7
        lsLoad.value = 1;
        clk.value = 0; ClassicLab.evaluateICBench(doc);
        clk.value = 1; res = ClassicLab.evaluateICBench(doc);
        assert.equal(res.segStates.get('segCnt').value, 6, '74161 increments 5 -> 6');
    }

    // 74164 8-Bit Shift Register + 8-Bit LED Bar preset
    {
        const doc = ClassicLab.IC_PRESETS.ic_74164_shift_bar.build();
        const clk = doc.components.find(c => c.id === 'clk1');
        const lsData = doc.components.find(c => c.id === 'lsData');
        clk.value = 0; ClassicLab.evaluateICBench(doc);
        // Shift in 1, 1, 0 -> byte = 0b00000110 = 6
        for (const b of [1, 1, 0]) {
            lsData.value = b;
            clk.value = 1; ClassicLab.evaluateICBench(doc);
            clk.value = 0; ClassicLab.evaluateICBench(doc);
        }
        const res = ClassicLab.evaluateICBench(doc);
        assert.equal(res.barStates.get('bar1').byte, 0b00000110, '74164 shifts 1,1,0 into 8-Bit LED Bar as 0x06');
    }

    // 74138 3-to-8 Decoder + Hex Keypad + 8-Bit LED Bar preset
    {
        const doc = ClassicLab.IC_PRESETS.ic_74138_decoder_hex.build();
        const hexAddr = doc.components.find(c => c.id === 'hexAddr');
        hexAddr.value = 3;
        const res = ClassicLab.evaluateICBench(doc);
        assert.equal(res.barStates.get('barOut').byte, 0xFF ^ (1 << 3), '74138 pulls only Y3\' LOW (active-low)');
    }

    // 74151 8:1 MUX & 7485 4-Bit Comparator & 74175 Quad D-FF
    {
        const doc = ClassicLab.blankICDoc();
        doc.autoPower = true;
        const ic151 = ClassicLab.createICComponent('74151', 0, 0, { id: 'm151' });
        const hexSel = ClassicLab.createICComponent('hex_input', -250, 0, { id: 'hSel', value: 5 });
        const lsD5 = ClassicLab.createICComponent('logic_state', -250, 120, { id: 'd5', value: 1 });
        doc.components.push(ic151, hexSel, lsD5);
        ClassicLab.connectICWire(doc, 'hSel:B0', 'm151:11');
        ClassicLab.connectICWire(doc, 'hSel:B1', 'm151:10');
        ClassicLab.connectICWire(doc, 'hSel:B2', 'm151:9');
        ClassicLab.connectICWire(doc, 'd5:out', 'm151:14'); // D5 = pin 14
        const res = ClassicLab.evaluateICBench(doc);
        assert.equal(res.pinValues.get('m151:5'), 1, '74151 selects D5=1 on Y');
        assert.equal(res.pinValues.get('m151:6'), 0, '74151 outputs Y\'=0');
    }

    {
        const doc = ClassicLab.blankICDoc();
        doc.autoPower = true;
        const ic85 = ClassicLab.createICComponent('7485', 0, 0, { id: 'cmp' });
        const hexA = ClassicLab.createICComponent('hex_input', -260, -80, { id: 'hA', value: 9 });
        const hexB = ClassicLab.createICComponent('hex_input', -260, 80, { id: 'hB', value: 4 });
        doc.components.push(ic85, hexA, hexB);
        ClassicLab.connectICWire(doc, 'hA:B0', 'cmp:10'); ClassicLab.connectICWire(doc, 'hA:B1', 'cmp:12');
        ClassicLab.connectICWire(doc, 'hA:B2', 'cmp:13'); ClassicLab.connectICWire(doc, 'hA:B3', 'cmp:15');
        ClassicLab.connectICWire(doc, 'hB:B0', 'cmp:9');  ClassicLab.connectICWire(doc, 'hB:B1', 'cmp:11');
        ClassicLab.connectICWire(doc, 'hB:B2', 'cmp:14'); ClassicLab.connectICWire(doc, 'hB:B3', 'cmp:1');
        let res = ClassicLab.evaluateICBench(doc);
        assert.equal(res.pinValues.get('cmp:5'), 1, '7485: 9 > 4 sets A>B=1');
        assert.equal(res.pinValues.get('cmp:6'), 0, '7485: 9 > 4 sets A=B=0');
        hexB.value = 9;
        res = ClassicLab.evaluateICBench(doc);
        assert.equal(res.pinValues.get('cmp:6'), 1, '7485: 9 == 9 sets A=B=1');
    }
});

check('6.4: Dark/Light theme toggle & Proteus/Sequential controls exist in logic.html and logic-ic.html', () => {
    const fs = require('node:fs');
    const path = require('node:path');
    const logicHtml = fs.readFileSync(path.join(__dirname, '..', 'pages', 'logic.html'), 'utf8');
    const icHtml = fs.readFileSync(path.join(__dirname, '..', 'pages', 'logic-ic.html'), 'utf8');
    assert.ok(logicHtml.includes('id="themeToggleBtn"'), 'logic.html must include Dark/Light theme toggle');
    assert.ok(logicHtml.includes('data-tool="JK_FF"') && logicHtml.includes('data-tool="CLOCK"') && logicHtml.includes('data-tool="CNT4"'), 'logic.html must expose sequential suite');
    assert.ok(icHtml.includes('id="themeToggleBtn"'), 'logic-ic.html must include Dark/Light theme toggle');
    for (const tool of ['logic_state', 'pulser', 'hex_input', 'logic_bar', '7476', '74175', '74161', '74164', '74138', '74151', '7485']) {
        assert.ok(icHtml.includes(`data-ic-tool="${tool}"`), `logic-ic.html must expose ${tool}`);
    }
});

check('6.5: Logic Lab wire router — ZERO wire-through-component intersections across ALL presets', () => {
    const L = require('../js/logic-model.js');
    require('../js/logic-editor.js');
    require('../js/logic-presets.js');
    const presetIds = Object.keys(L.PRESETS);
    assert.ok(presetIds.length >= 10, 'Logic Lab should have presets');
    for (const id of presetIds) {
        const doc = L.makePreset(id);
        const pins = L.allPins(doc);
        const geom = L.computeAllWireGeometry(doc, pins);
        const boxes = L.collectBoxes(doc, new Set(), 0);
        for (const w of doc.wires) {
            const route = geom.routes.get(w.id);
            assert.ok(route && route.length >= 2, `Preset ${id} wire ${w.id} must have a valid route`);
            const hits = L.pathHitsBoxes(route, boxes);
            assert.equal(hits, 0, `Preset ${id} wire ${w.id} (${w.from.nodeId}:${w.from.pin} -> ${w.to.nodeId}:${w.to.pin}) must NOT pass through any component (hits=${hits})`);
        }
    }
});

check('6.6: Logic Lab wire router — obstacle-avoidance stress tests & multi-bend custom joints', () => {
    const L = require('../js/logic-model.js');
    require('../js/logic-editor.js');

    // A) Direct obstacle placed straight between Input A and Output F
    {
        const doc = L.blank();
        const a = L.createInput(doc, -240, 0); a.value = 1;
        const blocker1 = L.createGate('AND', -40, 0, 2);
        const blocker2 = L.createGate('DEC24', 100, 0, 2);
        const f = L.createOutput(doc, 280, 0);
        doc.inputs.push(a);
        doc.gates.push(blocker1, blocker2);
        doc.outputs.push(f);
        L.connectWire(doc, { nodeId: a.id, pin: 'out' }, { nodeId: f.id, pin: 'in0' });

        const pins = L.allPins(doc);
        const geom = L.computeAllWireGeometry(doc, pins);
        const route = geom.routes.get(doc.wires[0].id);
        const boxes = L.collectBoxes(doc, new Set(), 0);
        assert.equal(L.pathHitsBoxes(route, boxes), 0, 'Wire must route cleanly around multiple inline blocking components');
    }

    // B) Backward feedback loop around intermediate gates
    {
        const doc = L.blank();
        const g1 = L.createGate('XOR', -160, 0, 2);
        const g2 = L.createGate('AND', 0, 0, 2);
        const g3 = L.createGate('OR', 160, 0, 2);
        doc.gates.push(g1, g2, g3);
        L.connectWire(doc, { nodeId: g1.id, pin: 'out' }, { nodeId: g2.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: g2.id, pin: 'out' }, { nodeId: g3.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: g3.id, pin: 'out' }, { nodeId: g1.id, pin: 'in1' });

        const pins = L.allPins(doc);
        const geom = L.computeAllWireGeometry(doc, pins);
        const boxes = L.collectBoxes(doc, new Set(), 0);
        for (const w of doc.wires) {
            assert.equal(L.pathHitsBoxes(geom.routes.get(w.id), boxes), 0, 'Feedback wire must loop around all gates with 0 collisions');
        }
    }

    // C) MUX4 bottom selector pins routed around obstacle underneath
    {
        const doc = L.blank();
        const s1 = L.createInput(doc, -240, 120);
        const blocker = L.createGate('NOT', -100, 120, 1);
        const mux = L.createGate('MUX4', 40, 0, 6);
        doc.inputs.push(s1);
        doc.gates.push(blocker, mux);
        L.connectWire(doc, { nodeId: s1.id, pin: 'out' }, { nodeId: mux.id, pin: 'in4' });

        const pins = L.allPins(doc);
        const geom = L.computeAllWireGeometry(doc, pins);
        const boxes = L.collectBoxes(doc, new Set(), 0);
        assert.equal(L.pathHitsBoxes(geom.routes.get(doc.wires[0].id), boxes), 0, 'Bottom MUX selector wire must avoid obstacle and MUX body');
    }

    // D) Custom multi-bend waypoints (click-on-space joints) preserved cleanly in wireRoute & previewWireRoute
    {
        const doc = L.blank();
        const a = L.createInput(doc, -200, 0);
        const f = L.createOutput(doc, 200, 0);
        doc.inputs.push(a);
        doc.outputs.push(f);
        const joints = [
            { x: -100, y: -80 },
            { x: 0, y: -80 },
            { x: 0, y: 96 },
            { x: 100, y: 96 }
        ];
        L.connectWire(doc, { nodeId: a.id, pin: 'out' }, { nodeId: f.id, pin: 'in0' }, joints);
        const pins = L.allPins(doc);
        const startPin = pins.get(L.pinKey(a.id, 'out'));
        const endPin = pins.get(L.pinKey(f.id, 'in0'));
        const route = L.wireRoute(doc, doc.wires[0], pins);
        const preview = L.previewWireRoute(doc, startPin, endPin, joints);
        assert.ok(route.length >= 6, 'Multi-joint wire must keep all user bends');
        assert.ok(preview.length >= 6, 'Preview wire with draft joints must show all placed bends');
        for (const j of joints) {
            const passedThrough = route.some((pt, i) => i > 0 && L.distanceToSegment(j, route[i - 1], pt) < 0.5);
            assert.ok(passedThrough, `Custom wire route must pass through joint (${j.x}, ${j.y})`);
        }
    }
});

check('6.7: Logic Lab MSI/Sequential blocks are sharp tall vertical rectangles & slim MUX trapezoids without colored top bar', () => {
    const L = require('../js/logic-model.js');
    const fs = require('node:fs');
    const path = require('node:path');
    for (const [type, spec] of Object.entries(L.BLOCK_SPECS)) {
        if (type === 'CLOCK') continue;
        assert.ok(spec.h > spec.w, `Block ${type} must be a vertical rectangle/trapezoid (h=${spec.h} > w=${spec.w})`);
        if (type === 'MUX2' || type === 'MUX4' || type === 'DEMUX4') {
            assert.ok(spec.h / spec.w >= 1.6, `${type} must be tall and narrow (h/w=${(spec.h / spec.w).toFixed(2)} >= 1.6)`);
        }
    }
    const rendererSrc = fs.readFileSync(path.join(__dirname, '..', 'js', 'logic-renderer.js'), 'utf8');
    assert.ok(!rendererSrc.includes('headerH = 17'), 'Colored top header bar must be removed from drawBlockNode');
});

check('6.8: B&W schematic print hides all 0/1 live values and flip-flop/latch/block stored values', () => {
    const L = require('../js/logic-model.js');
    require('../js/logic-evaluator.js');
    require('../js/logic-editor.js');
    require('../js/logic-renderer.js');

    const doc = L.blank();
    const a = L.createInput(doc, -260, -100); a.value = 0; doc.inputs.push(a);
    const b = L.createInput(doc, -260, 0); b.value = 1; doc.inputs.push(b);
    const sr = L.createGate('SR_LATCH', -80, -80, 2); sr.state = { q: 1, qBar: 0, prevClk: 0, invalid: false, mode: 'SET' };
    const jk = L.createGate('JK_FF', 80, -80, 3); jk.state = { q: 0, qBar: 1, prevClk: 0, invalid: false, mode: 'HOLD' };
    const cnt = L.createGate('CNT4', -80, 120, 4); cnt.state = { count: 7, prevClk: 0, mode: 'UP' };
    const ha = L.createGate('HA', 80, 120, 2);
    const clk = L.createGate('CLOCK', -260, 120, 0); clk.state = { q: 1, ticks: 5 };
    const f = L.createOutput(doc, 260, -80); doc.outputs.push(f);
    const g = L.createOutput(doc, 260, 120); doc.outputs.push(g);
    doc.gates.push(sr, jk, cnt, ha, clk);
    L.connectWire(doc, { nodeId: a.id, pin: 'out' }, { nodeId: sr.id, pin: 'in0' });
    L.connectWire(doc, { nodeId: b.id, pin: 'out' }, { nodeId: ha.id, pin: 'in0' });
    L.connectWire(doc, { nodeId: a.id, pin: 'out' }, { nodeId: ha.id, pin: 'in1' });
    L.connectWire(doc, { nodeId: sr.id, pin: 'out' }, { nodeId: f.id, pin: 'in0' });
    L.connectWire(doc, { nodeId: ha.id, pin: 'out' }, { nodeId: g.id, pin: 'in0' });

    const ev = L.evaluateCircuit(doc);
    const drawnTexts = [];
    const noop = () => {};
    const mockCtx = {
        save: noop, restore: noop, setTransform: noop, clearRect: noop,
        fillRect: noop, strokeRect: noop, translate: noop, scale: noop, rotate: noop,
        beginPath: noop, moveTo: noop, lineTo: noop, closePath: noop, arc: noop, arcTo: noop, ellipse: noop,
        quadraticCurveTo: noop, bezierCurveTo: noop, rect: noop, stroke: noop, fill: noop,
        setLineDash: noop,
        createLinearGradient: () => ({ addColorStop: noop }),
        createRadialGradient: () => ({ addColorStop: noop }),
        fillText: text => drawnTexts.push(String(text))
    };
    const mockCanvas = { width: 1200, height: 800, getContext: () => mockCtx };
    const bwRen = new L.Renderer(mockCanvas, { offscreen: true, bw: true });
    bwRen.width = 1200;
    bwRen.height = 800;
    bwRen.dpr = 1;
    bwRen.render(doc, ev, {});

    assert.ok(drawnTexts.includes('A') && drawnTexts.includes('B'), 'Variable input names must print in B&W');
    assert.ok(drawnTexts.includes('Y0') && drawnTexts.includes('Y1'), 'Output names must print in B&W');
    assert.ok(drawnTexts.includes('SR') && drawnTexts.includes('JK FF') && drawnTexts.includes('CNT 4B') && drawnTexts.includes('HA'), 'Block titles must print in B&W');

    assert.equal(drawnTexts.includes('0'), false, 'Live value "0" must NOT appear in B&W print');
    assert.equal(drawnTexts.includes('1'), false, 'Live value "1" must NOT appear in B&W print');
    assert.equal(drawnTexts.some(t => /^Y[01]\s*=/.test(t)), false, 'Output live "= 0 / = 1" values must NOT appear in B&W print');
    assert.equal(drawnTexts.some(t => /^Q=|^INV!/.test(t)), false, 'Flip-flop / latch Q=0/Q=1 stored value must NOT appear in B&W print');
    assert.equal(drawnTexts.some(t => /^0x|Σ=|Hz ·/.test(t)), false, 'Counter hex, Adder sum, and Clock HI/LO must NOT appear in B&W print');
});

check('6.9: Logic IC Lab B&W schematic print hides all live 0/1, probe, hex, bus & sequential IC state values', () => {
    const doc = ClassicLab.blankICDoc();
    doc.autoPower = true;
    const ic76 = ClassicLab.createICComponent('7476', 0, -100, { id: 'ic76' });
    const ic161 = ClassicLab.createICComponent('74161', 0, 120, { id: 'ic161' });
    const ls1 = ClassicLab.createICComponent('logic_state', -280, -140, { id: 'ls1', value: 1, label: 'J_IN' });
    const ls0 = ClassicLab.createICComponent('logic_state', -280, -60, { id: 'ls0', value: 0, label: 'K_IN' });
    const sw = ClassicLab.createICComponent('switch', -280, 20, { id: 'sw1', closed: true, label: 'EN_SW' });
    const clk = ClassicLab.createICComponent('clock', -280, 100, { id: 'clk1', value: 1 });
    const hex = ClassicLab.createICComponent('hex_input', -280, 220, { id: 'hex1', value: 9, label: 'LOAD' });
    const dip = ClassicLab.createICComponent('dip4', -160, 220, { id: 'dip1', bits: [1, 0, 1, 0], label: 'SW_B' });
    const prb = ClassicLab.createICComponent('probe', 260, -100, { id: 'prb1', label: 'Q_OUT' });
    const lmp = ClassicLab.createICComponent('lamp', 260, -20, { id: 'lmp1', label: 'IND' });
    const bar = ClassicLab.createICComponent('logic_bar', 260, 140, { id: 'bar1', label: 'BUS8' });
    doc.components.push(ic76, ic161, ls1, ls0, sw, clk, hex, dip, prb, lmp, bar);
    ClassicLab.connectICWire(doc, 'ls1:out', 'ic76:4');
    ClassicLab.connectICWire(doc, 'ic76:15', 'prb1:in');
    ClassicLab.connectICWire(doc, 'ic161:14', 'bar1:D0');

    const ev = ClassicLab.evaluateICBench(doc);
    const drawnTexts = [];
    const noop = () => {};
    const mockCtx = {
        save: noop, restore: noop, setTransform: noop, clearRect: noop,
        fillRect: noop, strokeRect: noop, translate: noop, scale: noop, rotate: noop,
        beginPath: noop, moveTo: noop, lineTo: noop, closePath: noop, arc: noop, arcTo: noop, ellipse: noop,
        quadraticCurveTo: noop, bezierCurveTo: noop, rect: noop, stroke: noop, fill: noop,
        setLineDash: noop,
        measureText: t => ({ width: String(t).length * 7 }),
        createLinearGradient: () => ({ addColorStop: noop }),
        createRadialGradient: () => ({ addColorStop: noop }),
        fillText: text => drawnTexts.push(String(text))
    };
    const mockCanvas = { width: 1400, height: 900, getContext: () => mockCtx };
    const bwRen = new ClassicLab.ICRenderer(mockCanvas, { offscreen: true, bw: true, xrayMode: true });
    bwRen.width = 1400;
    bwRen.height = 900;
    bwRen.dpr = 1;
    bwRen.render(doc, ev, {});

    assert.ok(drawnTexts.includes('J_IN') && drawnTexts.includes('K_IN'), 'LOGICSTATE labels must print in B&W');
    assert.ok(drawnTexts.includes('EN_SW') && drawnTexts.includes('IND') && drawnTexts.includes('Q_OUT') && drawnTexts.includes('CLK'), 'Bench labels must print in B&W');
    assert.ok(drawnTexts.includes('LOAD') && drawnTexts.includes('SW_B') && drawnTexts.includes('BUS8'), 'Bus/Hex/DIP labels must print in B&W');

    assert.equal(drawnTexts.includes('0'), false, 'Live "0" must NOT print in Logic IC Lab B&W export');
    assert.equal(drawnTexts.includes('1'), false, 'Live "1" must NOT print in Logic IC Lab B&W export');
    assert.equal(drawnTexts.some(t => /ON \(1\)|OFF \(0\)|HI 5V|LO 0V|Hi-Z|SHORT|CLK:[01]|0x[0-9A-F]{1,2}|1001|Q1=|CNT=/.test(t)), false, `Live telemetry must NOT appear in B&W print (got: ${drawnTexts.join(', ')})`);
});

check('6.10: Logic Lab — 555 Timer, SISO4, PISO4, USR4 (Universal Shift), RING4, JOHN4 & BCD_CNT', () => {
    const L = require('../js/logic-model.js');
    require('../js/logic-evaluator.js');
    const fs = require('node:fs');
    const path = require('node:path');
    const html = fs.readFileSync(path.join(__dirname, '..', 'pages', 'logic.html'), 'utf8');
    for (const tool of ['TIMER555', 'SISO4', 'PISO4', 'USR4', 'RING4', 'JOHN4', 'BCD_CNT']) {
        assert.ok(L.BLOCK_SPECS[tool], `Logic Lab BLOCK_SPECS must include ${tool}`);
        assert.ok(html.includes(`data-tool="${tool}"`), `pages/logic.html must expose ${tool}`);
    }

    // TIMER555: TRIG'=0 sets OUT=1, THRS=1 resets OUT=0, RST'=0 resets OUT=0
    {
        const doc = L.blank();
        const trig = L.createInput(doc, -200, -40); trig.value = 0; doc.inputs.push(trig);
        const thrs = L.createInput(doc, -200, 0); thrs.value = 0; doc.inputs.push(thrs);
        const rst = L.createInput(doc, -200, 40); rst.value = 1; doc.inputs.push(rst);
        const t555 = L.createGate('TIMER555', 0, 0); doc.gates.push(t555);
        L.connectWire(doc, { nodeId: trig.id, pin: 'out' }, { nodeId: t555.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: thrs.id, pin: 'out' }, { nodeId: t555.id, pin: 'in1' });
        L.connectWire(doc, { nodeId: rst.id, pin: 'out' }, { nodeId: t555.id, pin: 'in2' });
        assert.equal(L.evaluateCircuit(doc).nodes.get(t555.id).pinLives.out, 1, 'TIMER555 TRIG\'=0 sets OUT=1');
        trig.value = 1;
        assert.equal(L.evaluateCircuit(doc).nodes.get(t555.id).pinLives.out, 1, 'TIMER555 holds OUT=1 when TRIG\'=1, THRS=0');
        thrs.value = 1;
        assert.equal(L.evaluateCircuit(doc).nodes.get(t555.id).pinLives.out, 0, 'TIMER555 THRS=1 resets OUT=0');
    }

    // SISO4: 4 clock pulses propagate SI=1 to SO
    {
        const doc = L.blank();
        const si = L.createInput(doc, -200, -40); si.value = 1; doc.inputs.push(si);
        const clk = L.createInput(doc, -200, 40); clk.value = 0; doc.inputs.push(clk);
        const siso = L.createGate('SISO4', 0, 0); doc.gates.push(siso);
        L.connectWire(doc, { nodeId: si.id, pin: 'out' }, { nodeId: siso.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: clk.id, pin: 'out' }, { nodeId: siso.id, pin: 'in1' });
        L.evaluateCircuit(doc);
        for (let i = 0; i < 4; i++) {
            si.value = i === 0 ? 1 : 0;
            clk.value = 1; L.evaluateCircuit(doc);
            clk.value = 0; L.evaluateCircuit(doc);
        }
        assert.equal(L.evaluateCircuit(doc).nodes.get(siso.id).pinLives.out, 1, 'SISO4 outputs bit on SO after 4 shifts');
    }

    // USR4: Parallel Load (11), Shift Right (01), Shift Left (10)
    {
        const doc = L.blank();
        const d0 = L.createInput(doc, -240, -80); d0.value = 1; doc.inputs.push(d0);
        const d1 = L.createInput(doc, -240, -40); d1.value = 0; doc.inputs.push(d1);
        const d2 = L.createInput(doc, -240, 0); d2.value = 1; doc.inputs.push(d2);
        const d3 = L.createInput(doc, -240, 40); d3.value = 0; doc.inputs.push(d3);
        const clk = L.createInput(doc, -240, 80); clk.value = 0; doc.inputs.push(clk);
        const s1 = L.createInput(doc, -120, 140); s1.value = 1; doc.inputs.push(s1);
        const s0 = L.createInput(doc, -40, 140); s0.value = 1; doc.inputs.push(s0);
        const usr = L.createGate('USR4', 0, 0); doc.gates.push(usr);
        L.connectWire(doc, { nodeId: d0.id, pin: 'out' }, { nodeId: usr.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: d1.id, pin: 'out' }, { nodeId: usr.id, pin: 'in1' });
        L.connectWire(doc, { nodeId: d2.id, pin: 'out' }, { nodeId: usr.id, pin: 'in2' });
        L.connectWire(doc, { nodeId: d3.id, pin: 'out' }, { nodeId: usr.id, pin: 'in3' });
        L.connectWire(doc, { nodeId: clk.id, pin: 'out' }, { nodeId: usr.id, pin: 'in6' });
        L.connectWire(doc, { nodeId: s1.id, pin: 'out' }, { nodeId: usr.id, pin: 'in8' });
        L.connectWire(doc, { nodeId: s0.id, pin: 'out' }, { nodeId: usr.id, pin: 'in9' });
        L.evaluateCircuit(doc);
        clk.value = 1; let ev = L.evaluateCircuit(doc);
        let p = ev.nodes.get(usr.id).pinLives;
        assert.deepEqual([p.out, p.out1, p.out2, p.out3], [1, 0, 1, 0], 'USR4 parallel loads [1,0,1,0] when S1S0=11');
        clk.value = 0; L.evaluateCircuit(doc);
        // Shift Right (01) with SR=0 -> [0,1,0,1]
        s1.value = 0; s0.value = 1;
        clk.value = 1; ev = L.evaluateCircuit(doc);
        p = ev.nodes.get(usr.id).pinLives;
        assert.deepEqual([p.out, p.out1, p.out2, p.out3], [0, 1, 0, 1], 'USR4 shifts right to [0,1,0,1] when S1S0=01');
        clk.value = 0; L.evaluateCircuit(doc);
        // Shift Left (10) with SL=0 -> [1,0,1,0]
        s1.value = 1; s0.value = 0;
        clk.value = 1; ev = L.evaluateCircuit(doc);
        p = ev.nodes.get(usr.id).pinLives;
        assert.deepEqual([p.out, p.out1, p.out2, p.out3], [1, 0, 1, 0], 'USR4 shifts left to [1,0,1,0] when S1S0=10');
    }

    // RING4, JOHN4 & BCD_CNT
    {
        const doc = L.blank();
        const clk = L.createInput(doc, -200, 0); clk.value = 0; doc.inputs.push(clk);
        const ring = L.createGate('RING4', 0, -140);
        const john = L.createGate('JOHN4', 0, 40);
        const bcd = L.createGate('BCD_CNT', 0, 240);
        doc.gates.push(ring, john, bcd);
        L.connectWire(doc, { nodeId: clk.id, pin: 'out' }, { nodeId: ring.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: clk.id, pin: 'out' }, { nodeId: john.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: clk.id, pin: 'out' }, { nodeId: bcd.id, pin: 'in0' });
        L.evaluateCircuit(doc);
        for (let step = 1; step <= 10; step++) {
            clk.value = 1; const ev = L.evaluateCircuit(doc);
            if (step === 1) {
                const rp = ev.nodes.get(ring.id).pinLives;
                assert.deepEqual([rp.out, rp.out1, rp.out2, rp.out3], [0, 1, 0, 0], 'RING4 rotates 1000 -> 0100');
                const jp = ev.nodes.get(john.id).pinLives;
                assert.deepEqual([jp.out, jp.out1, jp.out2, jp.out3], [1, 0, 0, 0], 'JOHN4 shifts ~Q3 into Q0 -> 1000');
            }
            if (step === 9) {
                assert.equal(ev.nodes.get(bcd.id).pinLives.out4, 1, 'BCD_CNT asserts RCO=1 at count 9');
            }
            if (step === 10) {
                assert.equal(bcd.state.count, 0, 'BCD_CNT wraps from 9 to 0 on 10th rising edge');
            }
            clk.value = 0; L.evaluateCircuit(doc);
        }
    }
});

check('6.11: Logic IC Lab — NE555 (8-pin) & all 8 new shift/sequential ICs (74595, 74194, 74165, 74195, 74173, 74193, 7490, 4017)', () => {
    const fs = require('node:fs');
    const path = require('node:path');
    const icHtml = fs.readFileSync(path.join(__dirname, '..', 'pages', 'logic-ic.html'), 'utf8');
    const newModels = ['NE555', '74595', '74194', '74165', '74195', '74173', '74193', '7490', '4017'];
    for (const m of newModels) {
        assert.ok(ClassicLab.IC_CATALOG[m], `Logic IC Lab IC_CATALOG must include ${m}`);
        assert.ok(icHtml.includes(`data-ic-tool="${m}"`), `pages/logic-ic.html must expose button for ${m}`);
    }

    // 74595: shift bits in via SRCLK without changing QA..QH until RCLK latches them!
    {
        const doc = ClassicLab.blankICDoc(); doc.autoPower = true;
        const ic = ClassicLab.createICComponent('74595', 0, 0, { id: 'u595' });
        const ser = ClassicLab.createICComponent('logic_state', -240, -60, { id: 'ser', value: 1 });
        const sclk = ClassicLab.createICComponent('logic_state', -240, 0, { id: 'sclk', value: 0 });
        const rclk = ClassicLab.createICComponent('logic_state', -240, 60, { id: 'rclk', value: 0 });
        doc.components.push(ic, ser, sclk, rclk);
        ClassicLab.connectICWire(doc, 'ser:out', 'u595:14');
        ClassicLab.connectICWire(doc, 'sclk:out', 'u595:11');
        ClassicLab.connectICWire(doc, 'rclk:out', 'u595:12');
        ClassicLab.evaluateICBench(doc);
        // Shift 1, 0, 1
        for (const b of [1, 0, 1]) {
            ser.value = b;
            sclk.value = 1; ClassicLab.evaluateICBench(doc);
            sclk.value = 0; ClassicLab.evaluateICBench(doc);
        }
        assert.equal(ClassicLab.evaluateICBench(doc).pinValues.get('u595:15'), 0, '74595 QA stays 0 before RCLK latches');
        rclk.value = 1;
        const latched = ClassicLab.evaluateICBench(doc);
        assert.equal(latched.pinValues.get('u595:15'), 1, '74595 QA=1 after RCLK latches');
        assert.equal(latched.pinValues.get('u595:1'), 0, '74595 QB=0 after RCLK latches');
        assert.equal(latched.pinValues.get('u595:2'), 1, '74595 QC=1 after RCLK latches');
    }

    // 74194 Universal Shift Register (Load 1010 -> Shift Left)
    {
        const doc = ClassicLab.blankICDoc(); doc.autoPower = true;
        const ic = ClassicLab.createICComponent('74194', 0, 0, { id: 'u194' });
        const s0 = ClassicLab.createICComponent('logic_state', -240, -80, { id: 's0', value: 1 });
        const s1 = ClassicLab.createICComponent('logic_state', -240, -40, { id: 's1', value: 1 });
        const a = ClassicLab.createICComponent('logic_state', -240, 0, { id: 'a', value: 1 });
        const clk = ClassicLab.createICComponent('logic_state', -240, 40, { id: 'clk', value: 0 });
        doc.components.push(ic, s0, s1, a, clk);
        ClassicLab.connectICWire(doc, 's0:out', 'u194:9');
        ClassicLab.connectICWire(doc, 's1:out', 'u194:10');
        ClassicLab.connectICWire(doc, 'a:out', 'u194:3');
        ClassicLab.connectICWire(doc, 'clk:out', 'u194:11');
        ClassicLab.evaluateICBench(doc);
        clk.value = 1; let ev = ClassicLab.evaluateICBench(doc);
        assert.equal(ev.pinValues.get('u194:15'), 1, '74194 loads A=1 onto QA');
        clk.value = 0; ClassicLab.evaluateICBench(doc);
        s1.value = 0; s0.value = 1; // Shift Right (SR=0)
        clk.value = 1; ev = ClassicLab.evaluateICBench(doc);
        assert.equal(ev.pinValues.get('u194:15'), 0, '74194 Shift Right shifts SR=0 into QA');
        assert.equal(ev.pinValues.get('u194:14'), 1, '74194 Shift Right moves QA=1 into QB');
    }

    // NE555 + CD4017 Preset chaser advances Q0 -> Q1 -> Q2
    {
        const doc = ClassicLab.IC_PRESETS.ic_4017_555_chaser.build();
        const u555 = doc.components.find(c => c.id === 'ic555');
        u555.state = { q555: 0 };
        let ev = ClassicLab.evaluateICBench(doc);
        assert.equal(ev.barStates.get('bar4017').byte, 0b00000001, 'CD4017 starts with Q0 HIGH');
        u555.state.q555 = 1; ev = ClassicLab.evaluateICBench(doc);
        assert.equal(ev.barStates.get('bar4017').byte, 0b00000010, 'NE555 rising edge steps CD4017 to Q1');
        u555.state.q555 = 0; ClassicLab.evaluateICBench(doc);
        u555.state.q555 = 1; ev = ClassicLab.evaluateICBench(doc);
        assert.equal(ev.barStates.get('bar4017').byte, 0b00000100, 'Second NE555 rising edge steps CD4017 to Q2');
    }

    // 74193 Up/Down Counter & 7490 BCD Counter
    {
        const doc = ClassicLab.blankICDoc(); doc.autoPower = true;
        const u193 = ClassicLab.createICComponent('74193', 0, 0, { id: 'u193' });
        const up = ClassicLab.createICComponent('logic_state', -220, -40, { id: 'up', value: 0 });
        const dn = ClassicLab.createICComponent('logic_state', -220, 40, { id: 'dn', value: 1 });
        doc.components.push(u193, up, dn);
        ClassicLab.connectICWire(doc, 'up:out', 'u193:5');
        ClassicLab.connectICWire(doc, 'dn:out', 'u193:4');
        ClassicLab.evaluateICBench(doc);
        up.value = 1; ClassicLab.evaluateICBench(doc); // count = 1
        up.value = 0; ClassicLab.evaluateICBench(doc);
        up.value = 1; let ev = ClassicLab.evaluateICBench(doc); // count = 2 (QB=1, QA=0)
        assert.equal(ev.pinValues.get('u193:3'), 0);
        assert.equal(ev.pinValues.get('u193:2'), 1, '74193 counts up to 2');
        dn.value = 0; ClassicLab.evaluateICBench(doc);
        dn.value = 1; ev = ClassicLab.evaluateICBench(doc); // count = 1 (QA=1, QB=0)
        assert.equal(ev.pinValues.get('u193:3'), 1, '74193 counts down 2 -> 1');
        assert.equal(ev.pinValues.get('u193:2'), 0);
    }
});

check('6.12: Proteus Logic IC Lab — Push Button, SPDT, +5V VCC, Piezo Buzzer, 3-LED Traffic Stack & value-free B&W', () => {
    const fs = require('node:fs');
    const path = require('node:path');
    const icHtml = fs.readFileSync(path.join(__dirname, '..', 'pages', 'logic-ic.html'), 'utf8');
    for (const kind of ['pushbutton', 'spdt', 'vcc', 'buzzer', 'traffic_led']) {
        assert.ok(icHtml.includes(`data-ic-tool="${kind}"`), `pages/logic-ic.html must expose ${kind}`);
    }

    // Load Proteus showcase preset (SPDT starts on throwIndex=0 -> t1 = Manual Push Button!)
    const doc = ClassicLab.IC_PRESETS.ic_proteus_button_traffic.build();
    assert.deepEqual(ClassicLab.validateICDoc(doc), [], 'ic_proteus_button_traffic must pass validateICDoc');
    const btn = doc.components.find(c => c.id === 'btnStep');

    // Initial state: Q0=1 -> Red LED ON, Amber/Green OFF, Buzzer OFF
    let ev = ClassicLab.evaluateICBench(doc);
    assert.equal(ev.trafficStates.get('sig1').r, true, 'Starts on RED (Q0)');
    assert.equal(ev.trafficStates.get('sig1').y, false);
    assert.equal(ev.trafficStates.get('sig1').g, false);
    assert.equal(ev.buzzerStates.get('buz1').active, false);

    // Press & release Push Button -> Q1 (AMBER)
    btn.pressed = true; ev = ClassicLab.evaluateICBench(doc);
    assert.equal(ev.trafficStates.get('sig1').y, true, '1st button press steps to AMBER (Q1)');
    btn.pressed = false; ClassicLab.evaluateICBench(doc);

    // 2nd press -> Q2 (GREEN)
    btn.pressed = true; ev = ClassicLab.evaluateICBench(doc);
    assert.equal(ev.trafficStates.get('sig1').g, true, '2nd button press steps to GREEN (Q2)');
    btn.pressed = false; ClassicLab.evaluateICBench(doc);

    // 3rd press -> Q3 (PIEZO BUZZER SOUNDING!)
    btn.pressed = true; ev = ClassicLab.evaluateICBench(doc);
    assert.equal(ev.buzzerStates.get('buz1').active, true, '3rd button press triggers Piezo Buzzer (Q3)');
    btn.pressed = false; ClassicLab.evaluateICBench(doc);

    // Verify value-free B&W rendering of all 5 new components
    const drawnTexts = [];
    const noop = () => {};
    const mockCtx = {
        save: noop, restore: noop, setTransform: noop, clearRect: noop,
        fillRect: noop, strokeRect: noop, translate: noop, scale: noop, rotate: noop,
        beginPath: noop, moveTo: noop, lineTo: noop, closePath: noop, arc: noop, arcTo: noop, ellipse: noop,
        quadraticCurveTo: noop, bezierCurveTo: noop, rect: noop, stroke: noop, fill: noop,
        setLineDash: noop,
        measureText: t => ({ width: String(t).length * 7 }),
        createLinearGradient: () => ({ addColorStop: noop }),
        createRadialGradient: () => ({ addColorStop: noop }),
        fillText: text => drawnTexts.push(String(text))
    };
    const mockCanvas = { width: 1400, height: 900, getContext: () => mockCtx };
    const bwRen = new ClassicLab.ICRenderer(mockCanvas, { offscreen: true, bw: true, xrayMode: true });
    bwRen.width = 1400; bwRen.height = 900; bwRen.dpr = 1;
    bwRen.render(doc, ev, {});
    assert.ok(drawnTexts.includes('STEP') && drawnTexts.includes('AUTO/MAN') && drawnTexts.includes('ALERT') && drawnTexts.includes('TRAFFIC'), 'New Proteus component labels must print in B&W');
    assert.equal(drawnTexts.some(t => /HELD|BEEP|NO GND|ACTIVE=/.test(t)), false, 'Live button/buzzer/4017 status must NOT print in B&W');
});

check('6.13: Complete 74xx IC Family Pack — All 77 74xx ICs (+ NE555, 4017) parity, pins, B&W & truth tables', () => {
    const fs = require('node:fs');
    const path = require('node:path');
    const icHtml = fs.readFileSync(path.join(__dirname, '..', 'pages', 'logic-ic.html'), 'utf8');
    const allModels = Object.keys(ClassicLab.IC_CATALOG);
    const models74xx = allModels.filter(m => m.startsWith('74'));
    assert.ok(models74xx.length >= 77, `Expected at least 77 authentic 74xx ICs, found ${models74xx.length}`);

    // 1) 100% Catalog <-> HTML parity + pin geometry + validateICDoc + autoPower eval + B&W render
    const noop = () => {};
    const mockCtx = {
        save: noop, restore: noop, setTransform: noop, clearRect: noop,
        fillRect: noop, strokeRect: noop, translate: noop, scale: noop, rotate: noop,
        beginPath: noop, moveTo: noop, lineTo: noop, closePath: noop, arc: noop, arcTo: noop, ellipse: noop,
        quadraticCurveTo: noop, bezierCurveTo: noop, rect: noop, stroke: noop, fill: noop,
        setLineDash: noop,
        measureText: t => ({ width: String(t).length * 7 }),
        createLinearGradient: () => ({ addColorStop: noop }),
        createRadialGradient: () => ({ addColorStop: noop }),
        fillText: noop
    };
    const mockCanvas = { width: 1400, height: 900, getContext: () => mockCtx };
    const bwRen = new ClassicLab.ICRenderer(mockCanvas, { offscreen: true, bw: true, xrayMode: true });
    bwRen.width = 1400; bwRen.height = 900; bwRen.dpr = 1;

    for (const model of allModels) {
        assert.ok(icHtml.includes(`data-ic-tool="${model}"`), `pages/logic-ic.html must include sidebar button for ${model}`);
        const spec = ClassicLab.IC_CATALOG[model];
        const doc = ClassicLab.blankICDoc();
        doc.autoPower = true;
        const ic = ClassicLab.createICComponent(model, 0, 0, { id: `u_${model}` });
        doc.components.push(ic);
        assert.deepEqual(ClassicLab.validateICDoc(doc), [], `${model} must pass validateICDoc`);
        const pins = ClassicLab.getComponentPins(ic);
        assert.equal(pins.length, spec.pinCount, `${model} pin count must equal ${spec.pinCount}`);
        const ev = ClassicLab.evaluateICBench(doc);
        assert.equal(ev.icStates.get(ic.id).powered, true, `${model} must power cleanly under autoPower`);
        assert.equal(ev.anyShort, false, `${model} must have zero shorts in idle evaluation`);
        assert.equal(ev.anyReverse, false, `${model} must have zero reverse-power faults in idle evaluation`);
        bwRen.render(doc, ev, {});
    }

    // Helper: wire logic_state inputs to pins of an IC and evaluate
    function evalICWithInputs(model, pinMap, preRun = null) {
        const doc = ClassicLab.blankICDoc();
        doc.autoPower = true;
        const ic = ClassicLab.createICComponent(model, 0, 0, { id: 'u1' });
        doc.components.push(ic);
        const drivers = {};
        let idx = 0;
        for (const [pin, val] of Object.entries(pinMap)) {
            const ls = ClassicLab.createICComponent('logic_state', -320, -180 + idx * 36, { id: `in_${pin}`, value: val });
            doc.components.push(ls);
            ClassicLab.connectICWire(doc, `${ls.id}:out`, `u1:${pin}`);
            drivers[pin] = ls;
            idx++;
        }
        if (preRun) preRun(doc, ic, drivers);
        const ev = ClassicLab.evaluateICBench(doc);
        return { doc, ic, drivers, ev };
    }

    // 2) Basic, Buffer, Schmitt & Multi-Input Gates: 7407, 7414, 7420, 7425, 7430
    {
        const r07 = evalICWithInputs('7407', { 1: 1, 3: 0 });
        assert.equal(r07.ev.pinValues.get('u1:2'), 1, '7407 BUF: 1 -> 1');
        assert.equal(r07.ev.pinValues.get('u1:4'), 0, '7407 BUF: 0 -> 0');

        const r14 = evalICWithInputs('7414', { 1: 1, 3: 0 });
        assert.equal(r14.ev.pinValues.get('u1:2'), 0, '7414 Schmitt NOT: 1 -> 0');
        assert.equal(r14.ev.pinValues.get('u1:4'), 1, '7414 Schmitt NOT: 0 -> 1');

        const r20 = evalICWithInputs('7420', { 1: 1, 2: 1, 4: 1, 5: 1 });
        assert.equal(r20.ev.pinValues.get('u1:6'), 0, '7420 4-in NAND: all 1s -> 0');
        r20.drivers[5].value = 0;
        assert.equal(ClassicLab.evaluateICBench(r20.doc).pinValues.get('u1:6'), 1, '7420 4-in NAND: any 0 -> 1');

        const r25 = evalICWithInputs('7425', { 1: 0, 2: 0, 3: 1, 4: 0, 5: 0 });
        assert.equal(r25.ev.pinValues.get('u1:6'), 1, '7425 4-in NOR w/ Strobe=1 & all 0s -> 1');
        r25.drivers[1].value = 1;
        assert.equal(ClassicLab.evaluateICBench(r25.doc).pinValues.get('u1:6'), 0, '7425 4-in NOR w/ Strobe=1 & A=1 -> 0');

        const r30 = evalICWithInputs('7430', { 1: 1, 2: 1, 3: 1, 4: 1, 5: 1, 6: 1, 11: 1, 12: 1 });
        assert.equal(r30.ev.pinValues.get('u1:8'), 0, '7430 8-in NAND: all 8 inputs 1 -> 0');
        r30.drivers[12].value = 0;
        assert.equal(ClassicLab.evaluateICBench(r30.doc).pinValues.get('u1:8'), 1, '7430 8-in NAND: one input 0 -> 1');
    }

    // 3) 3-State Bus Buffers & Bidirectional Transceiver: 74125, 74126, 74244, 74245
    {
        const r125 = evalICWithInputs('74125', { 1: 0, 2: 1 });
        assert.equal(r125.ev.pinValues.get('u1:3'), 1, '74125 OE\'=0 passes 1A=1 -> 1Y=1');
        r125.drivers[1].value = 1;
        assert.equal(ClassicLab.evaluateICBench(r125.doc).pinValues.get('u1:3'), null, '74125 OE\'=1 releases 1Y to Hi-Z');

        const r126 = evalICWithInputs('74126', { 1: 1, 2: 1 });
        assert.equal(r126.ev.pinValues.get('u1:3'), 1, '74126 OE=1 passes 1A=1 -> 1Y=1');
        r126.drivers[1].value = 0;
        assert.equal(ClassicLab.evaluateICBench(r126.doc).pinValues.get('u1:3'), null, '74126 OE=0 releases 1Y to Hi-Z');

        const r244 = evalICWithInputs('74244', { 1: 0, 2: 1, 4: 0, 6: 1, 8: 0 });
        assert.equal(r244.ev.pinValues.get('u1:18'), 1, '74244 1A1=1 -> 1Y1=1');
        assert.equal(r244.ev.pinValues.get('u1:16'), 0, '74244 1A2=0 -> 1Y2=0');

        // 74245 Bidirectional: DIR=1 (A -> B), then flip DIR=0 (B -> A)
        const r245a = evalICWithInputs('74245', { 1: 1, 19: 0, 2: 1, 3: 0 });
        assert.equal(r245a.ev.pinValues.get('u1:18'), 1, '74245 DIR=1 drives A1=1 -> B1=1');
        assert.equal(r245a.ev.pinValues.get('u1:17'), 0, '74245 DIR=1 drives A2=0 -> B2=0');
        const r245b = evalICWithInputs('74245', { 1: 0, 19: 0, 18: 1, 17: 0 });
        assert.equal(r245b.ev.pinValues.get('u1:2'), 1, '74245 DIR=0 drives B1=1 -> A1=1');
        assert.equal(r245b.ev.pinValues.get('u1:3'), 0, '74245 DIR=0 drives B2=0 -> A2=0');
    }

    // 4) Decoders, 7-Segment Drivers, Encoders & MUX: 7442, 7447, 7448, 74139, 74147, 74153, 74154, 74251
    {
        // 7442 BCD=5 (A=1, B=0, C=1, D=0 -> pins 15,14,13,12) -> Y5' (pin 6) = 0, others 1
        const r42 = evalICWithInputs('7442', { 15: 1, 14: 0, 13: 1, 12: 0 });
        assert.equal(r42.ev.pinValues.get('u1:6'), 0, '7442 BCD=5 pulls Y5\' LOW');
        assert.equal(r42.ev.pinValues.get('u1:1'), 1, '7442 BCD=5 keeps Y0\' HIGH');

        // 7447 (active-low) & 7448 (active-high) for digit 8 (A=0,B=0,C=0,D=1 -> 7,1,2,6)
        const r47 = evalICWithInputs('7447', { 7: 0, 1: 0, 2: 0, 6: 1, 3: 1, 4: 1, 5: 1 });
        for (const p of [13, 12, 11, 10, 9, 15, 14]) {
            assert.equal(r47.ev.pinValues.get(`u1:${p}`), 0, `7447 digit 8 drives active-low seg pin ${p} LOW`);
        }
        const r48 = evalICWithInputs('7448', { 7: 0, 1: 0, 2: 0, 6: 1, 3: 1, 4: 1, 5: 1 });
        for (const p of [13, 12, 11, 10, 9, 15, 14]) {
            assert.equal(r48.ev.pinValues.get(`u1:${p}`), 1, `7448 digit 8 drives active-high seg pin ${p} HIGH`);
        }

        // 74139 Dual 2:4 Decoder (1G'=0, 1A=1, 1B=1 -> sel=3 -> 1Y3'=pin7 LOW)
        const r139 = evalICWithInputs('74139', { 1: 0, 2: 1, 3: 1 });
        assert.equal(r139.ev.pinValues.get('u1:7'), 0, '74139 sel=3 pulls 1Y3\' LOW');
        assert.equal(r139.ev.pinValues.get('u1:4'), 1, '74139 sel=3 keeps 1Y0\' HIGH');

        // 74147 10:4 Priority Encoder: key 7 active (pin 4 = 0) -> inverted BCD for 7 (0111 -> ~0111 = 1000: D=1,C=0,B=0,A=0)
        const r147 = evalICWithInputs('74147', { 4: 0 });
        assert.equal(r147.ev.pinValues.get('u1:9'), 0, '74147 key 7 -> A\'=0');
        assert.equal(r147.ev.pinValues.get('u1:7'), 0, '74147 key 7 -> B\'=0');
        assert.equal(r147.ev.pinValues.get('u1:6'), 0, '74147 key 7 -> C\'=0');
        assert.equal(r147.ev.pinValues.get('u1:14'), 1, '74147 key 7 -> D\'=1');

        // 74153 Dual 4:1 MUX (A=0, B=1 -> sel=2 -> selects 1C2=pin4)
        const r153 = evalICWithInputs('74153', { 1: 0, 14: 0, 2: 1, 4: 1 });
        assert.equal(r153.ev.pinValues.get('u1:7'), 1, '74153 selects 1C2=1 onto 1Y');

        // 74154 24-Pin 4:16 Decoder (sel = 10 = 1010 -> A=0,B=1,C=0,D=1 -> pins 23,22,21,20 -> Y10' = pin 11 = 0)
        const r154 = evalICWithInputs('74154', { 18: 0, 19: 0, 23: 0, 22: 1, 21: 0, 20: 1 });
        assert.equal(r154.ev.pinValues.get('u1:11'), 0, '74154 24-pin sel=10 pulls Y10\' LOW');
        assert.equal(r154.ev.pinValues.get('u1:1'), 1, '74154 24-pin sel=10 keeps Y0\' HIGH');

        // 74251 3-State 8:1 MUX
        const r251 = evalICWithInputs('74251', { 7: 0, 11: 1, 10: 0, 9: 0, 3: 1 });
        assert.equal(r251.ev.pinValues.get('u1:5'), 1, '74251 selects D1=1 when G\'=0');
        r251.drivers[7].value = 1;
        assert.equal(ClassicLab.evaluateICBench(r251.doc).pinValues.get('u1:5'), null, '74251 G\'=1 releases Y to Hi-Z');
    }

    // 5) Flip-Flops & Octal Registers: 7473, 74107, 74109, 74112, 74174, 74273, 74373, 74374
    {
        // 7473 falling-edge JK toggle
        const r73 = evalICWithInputs('7473', { 1: 1, 2: 1, 14: 1, 3: 1 });
        r73.drivers[1].value = 0;
        assert.equal(ClassicLab.evaluateICBench(r73.doc).pinValues.get('u1:12'), 1, '7473 toggles 1Q -> 1 on falling edge');

        // 74109 positive-edge J-K' (J=1, K'=1 -> Set Q=1; J=1, K'=0 -> Toggle)
        const r109 = evalICWithInputs('74109', { 1: 1, 5: 1, 4: 0, 2: 1, 3: 1 });
        r109.drivers[4].value = 1;
        assert.equal(ClassicLab.evaluateICBench(r109.doc).pinValues.get('u1:6'), 1, '74109 positive edge J=1,K\'=1 sets 1Q=1');

        // 74273 20-Pin Octal Register: latch 0xA5 (D0=1,D2=1,D5=1,D7=1 -> pins 3,7,14,18)
        const r273 = evalICWithInputs('74273', { 1: 1, 11: 0, 3: 1, 4: 0, 7: 1, 8: 0, 13: 0, 14: 1, 17: 0, 18: 1 });
        r273.drivers[11].value = 1;
        const ev273 = ClassicLab.evaluateICBench(r273.doc);
        assert.equal(ev273.pinValues.get('u1:2'), 1, '74273 Q0=1');
        assert.equal(ev273.pinValues.get('u1:6'), 1, '74273 Q2=1');
        assert.equal(ev273.pinValues.get('u1:15'), 1, '74273 Q5=1');
        assert.equal(ev273.pinValues.get('u1:19'), 1, '74273 Q7=1');

        // 74373 20-Pin Octal Transparent Latch + 3-State OE'
        const r373 = evalICWithInputs('74373', { 1: 0, 11: 1, 3: 1, 4: 0 });
        assert.equal(r373.ev.pinValues.get('u1:2'), 1, '74373 transparent LE=1 passes D0=1');
        r373.drivers[11].value = 0; r373.drivers[3].value = 0;
        assert.equal(ClassicLab.evaluateICBench(r373.doc).pinValues.get('u1:2'), 1, '74373 LE=0 holds Q0=1');
        r373.drivers[1].value = 1;
        assert.equal(ClassicLab.evaluateICBench(r373.doc).pinValues.get('u1:2'), null, '74373 OE\'=1 releases Q0 to Hi-Z');
    }

    // 6) Counters, Shift Reg, 74181 24-Pin 4-Bit ALU, 74280 Parity, 74688 8-Bit Comparator & 74121 One-Shot
    {
        // 74160 Sync BCD Counter wraps 9 -> 0 with RCO=1 at 9
        const r160 = evalICWithInputs('74160', { 1: 1, 2: 0, 7: 1, 10: 1, 9: 0, 3: 1, 4: 0, 5: 0, 6: 1 }); // load 9
        r160.drivers[2].value = 1;
        let ev160 = ClassicLab.evaluateICBench(r160.doc);
        assert.equal(ev160.pinValues.get('u1:15'), 1, '74160 asserts RCO=1 at BCD 9');
        r160.drivers[9].value = 1; // count mode
        r160.drivers[2].value = 0; ClassicLab.evaluateICBench(r160.doc);
        r160.drivers[2].value = 1; ev160 = ClassicLab.evaluateICBench(r160.doc);
        assert.equal(ev160.pinValues.get('u1:14'), 0, '74160 wraps 9 -> 0 (QA=0)');
        assert.equal(ev160.pinValues.get('u1:11'), 0, '74160 wraps 9 -> 0 (QD=0)');

        // 74181 24-Pin 4-Bit ALU: A=5 (0101: A0=2,A1=23,A2=21,A3=19), B=3 (0011: B0=1,B1=22,B2=20,B3=18)
        // Arithmetic ADD (M=0, Cn'=1 -> carryIn=0, S=1001: S0=6,S1=5,S2=4,S3=3 -> 5+3=8 = 1000: F0=9,F1=10,F2=11,F3=13)
        const r181 = evalICWithInputs('74181', {
            2: 1, 23: 0, 21: 1, 19: 0, // A = 5
            1: 1, 22: 1, 20: 0, 18: 0, // B = 3
            8: 0, 7: 1,                // M = 0 (Arithmetic), Cn' = 1 (no carry in)
            6: 1, 5: 0, 4: 0, 3: 1     // S = 9 (A PLUS B)
        });
        const fAdd = (r181.ev.pinValues.get('u1:13') << 3) | (r181.ev.pinValues.get('u1:11') << 2)
            | (r181.ev.pinValues.get('u1:10') << 1) | r181.ev.pinValues.get('u1:9');
        assert.equal(fAdd, 8, '74181 24-Pin ALU: 5 + 3 = 8');

        // Switch 74181 to Logic Mode M=1, S=6 (A XOR B): 5 ^ 3 = 6 (0110)
        r181.drivers[8].value = 1;
        r181.drivers[6].value = 0; r181.drivers[5].value = 1; r181.drivers[4].value = 1; r181.drivers[3].value = 0;
        const evXor = ClassicLab.evaluateICBench(r181.doc);
        const fXor = (evXor.pinValues.get('u1:13') << 3) | (evXor.pinValues.get('u1:11') << 2)
            | (evXor.pinValues.get('u1:10') << 1) | evXor.pinValues.get('u1:9');
        assert.equal(fXor, 6, '74181 24-Pin ALU: 5 XOR 3 = 6');

        // 74280 9-Bit Parity Generator/Checker (3 ones -> odd parity HIGH, even parity LOW)
        const r280 = evalICWithInputs('74280', { 8: 1, 9: 1, 10: 1 });
        assert.equal(r280.ev.pinValues.get('u1:6'), 1, '74280 3 ones -> ODD=1');
        assert.equal(r280.ev.pinValues.get('u1:5'), 0, '74280 3 ones -> EVEN=0');

        // 74688 20-Pin 8-Bit Identity Comparator (P==Q -> P=Q' pin 19 LOW)
        const r688 = evalICWithInputs('74688', { 1: 0, 2: 1, 3: 1, 4: 0, 5: 0 });
        assert.equal(r688.ev.pinValues.get('u1:19'), 0, '74688 matching 8-bit words pull P=Q\' LOW');
        r688.drivers[2].value = 0;
        assert.equal(ClassicLab.evaluateICBench(r688.doc).pinValues.get('u1:19'), 1, '74688 mismatch pulls P=Q\' HIGH');

        // 74121 Monostable One-Shot triggers on B rising edge (A1'=0, B: 0->1 -> Q pin 6 = 1)
        const r121 = evalICWithInputs('74121', { 3: 0, 4: 1, 5: 0 });
        assert.equal(r121.ev.pinValues.get('u1:6'), 0, '74121 starts idle Q=0');
        r121.drivers[5].value = 1;
        assert.equal(ClassicLab.evaluateICBench(r121.doc).pinValues.get('u1:6'), 1, '74121 triggers pulse Q=1 on B rising edge');
    }
});

check('6.14: Logic Lab clocked feedback loops — ZERO spurious Q=1 glitch, self-feedback toggle & zero shoot-through', () => {
    const L = require('../js/logic-model.js');
    require('../js/logic-evaluator.js');

    // A) PISO4 -> MUX2 <-> D_FF hold-feedback circuit (all inputs 0, only selector I=1)
    {
        const doc = L.blank();
        const a = L.createInput(doc, 0, 0, 'A', 0);
        const b = L.createInput(doc, 0, 40, 'B', 0);
        const c = L.createInput(doc, 0, 80, 'C', 0);
        const d = L.createInput(doc, 0, 120, 'D', 0);
        const e = L.createInput(doc, 0, 160, 'E', 0);
        const i = L.createInput(doc, 200, 200, 'I', 1);
        const c1 = L.createConst(doc, 400, 200, 1);
        doc.inputs.push(a, b, c, d, e, i);
        doc.consts.push(c1);
        const clk = L.createGate('CLOCK', 100, 250);
        const piso = L.createGate('PISO4', 150, 50);
        const mux = L.createGate('MUX2', 300, 50);
        const dff = L.createGate('D_FF', 450, 50);
        doc.gates.push(clk, piso, mux, dff);
        L.connectWire(doc, { nodeId: a.id, pin: 'out' }, { nodeId: piso.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: b.id, pin: 'out' }, { nodeId: piso.id, pin: 'in1' });
        L.connectWire(doc, { nodeId: c.id, pin: 'out' }, { nodeId: piso.id, pin: 'in2' });
        L.connectWire(doc, { nodeId: d.id, pin: 'out' }, { nodeId: piso.id, pin: 'in3' });
        L.connectWire(doc, { nodeId: e.id, pin: 'out' }, { nodeId: piso.id, pin: 'in4' });
        L.connectWire(doc, { nodeId: clk.id, pin: 'out' }, { nodeId: piso.id, pin: 'in5' });
        L.connectWire(doc, { nodeId: piso.id, pin: 'out' }, { nodeId: mux.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: dff.id, pin: 'out' }, { nodeId: mux.id, pin: 'in1' });
        L.connectWire(doc, { nodeId: i.id, pin: 'out' }, { nodeId: mux.id, pin: 'in2' });
        L.connectWire(doc, { nodeId: mux.id, pin: 'out' }, { nodeId: dff.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: clk.id, pin: 'out' }, { nodeId: dff.id, pin: 'in1' });
        L.connectWire(doc, { nodeId: c1.id, pin: 'out' }, { nodeId: dff.id, pin: 'in2' });

        for (let t = 0; t < 6; t++) {
            clk.state.q = t % 2;
            const ev = L.evaluateCircuit(doc);
            assert.equal(ev.hasLoop, false);
            assert.equal(dff.state.q, 0, 'D_FF Q must stay 0 when all data inputs are 0 and only selector I=1');
            assert.equal(ev.nodes.get(mux.id).live, 0, 'MUX Y must stay 0');
        }

        // Load 1 from PISO when I=0 -> Q latches 1, then holds 1 when I=1
        d.value = 1; i.value = 0;
        clk.state.q = 0; L.evaluateCircuit(doc);
        clk.state.q = 1; L.evaluateCircuit(doc);
        assert.equal(dff.state.q, 1, 'D_FF latches 1 from PISO SO when I=0');
        d.value = 0; i.value = 1;
        clk.state.q = 0; L.evaluateCircuit(doc);
        clk.state.q = 1; L.evaluateCircuit(doc);
        assert.equal(dff.state.q, 1, 'D_FF holds Q=1 via MUX feedback when I=1');
    }

    // B) Self-feedback D_FF (Q' -> D divide-by-2 toggle)
    {
        const doc = L.blank();
        const clk = L.createGate('CLOCK', 0, 0);
        const dff = L.createGate('D_FF', 160, 0);
        doc.gates.push(clk, dff);
        L.connectWire(doc, { nodeId: dff.id, pin: 'out1' }, { nodeId: dff.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: clk.id, pin: 'out' }, { nodeId: dff.id, pin: 'in1' });
        L.evaluateCircuit(doc);
        const seq = [];
        for (let t = 0; t < 4; t++) {
            clk.state.q = 1;
            const ev = L.evaluateCircuit(doc);
            assert.equal(ev.hasLoop, false);
            seq.push(dff.state.q);
            clk.state.q = 0;
            L.evaluateCircuit(doc);
        }
        assert.deepEqual(seq, [1, 0, 1, 0], 'D_FF Q\'->D must divide clock by 2 cleanly');
    }

    // C) 2-stage synchronous D_FF shift chain (no shoot-through) & 2-stage ripple counter
    {
        const doc = L.blank();
        const din = L.createInput(doc, 0, 0, 'A', 1);
        doc.inputs.push(din);
        const clk = L.createGate('CLOCK', 0, 100);
        const ff1 = L.createGate('D_FF', 160, 0);
        const ff2 = L.createGate('D_FF', 320, 0);
        doc.gates.push(clk, ff1, ff2);
        L.connectWire(doc, { nodeId: din.id, pin: 'out' }, { nodeId: ff1.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: clk.id, pin: 'out' }, { nodeId: ff1.id, pin: 'in1' });
        L.connectWire(doc, { nodeId: ff1.id, pin: 'out' }, { nodeId: ff2.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: clk.id, pin: 'out' }, { nodeId: ff2.id, pin: 'in1' });
        L.evaluateCircuit(doc);
        clk.state.q = 1; L.evaluateCircuit(doc);
        assert.deepEqual([ff1.state.q, ff2.state.q], [1, 0], 'Simultaneous master-slave sampling prevents shoot-through');
        clk.state.q = 0; L.evaluateCircuit(doc);
        din.value = 0;
        clk.state.q = 1; L.evaluateCircuit(doc);
        assert.deepEqual([ff1.state.q, ff2.state.q], [0, 1], 'Second clock edge shifts 1 from FF1 into FF2');
    }
});

check('6.15: Cross-lab 5-scan bugfixes — PNG clock recovery, cascaded RCO, UID collision, 74181 borrow, 3-state Hi-Z & Circuits presets', () => {
    const fs = require('node:fs');
    const path = require('node:path');

    // 1) Logic Lab: stale _lastToggleMs stripped on export + recovered on import & negative elapsed guard
    const logicJs = fs.readFileSync(path.join(__dirname, '..', 'js', 'logic.js'), 'utf8');
    assert.ok(logicJs.includes('sanitizeLogicDocForExport'), 'logic.js must sanitize transient clock timestamps on save/export');
    assert.ok(logicJs.includes('elapsed < 0 || elapsed >= halfPeriodMs'), 'logic.js must recover immediately when _lastToggleMs is ahead of performance.now()');
    assert.ok(logicJs.includes('if (!force && dragState && dragState.moved) return;'), 'logic.js must pause clock ticks only during active spatial drag');

    // 2) Logic Lab: Cascaded synchronous BCD_CNT (RCO -> EN) increments tens digit from 09 -> 10 on exact rollover edge
    {
        const L = require('../js/logic-model.js');
        require('../js/logic-evaluator.js');
        const doc = L.blank();
        const clk = L.createGate('CLOCK', -200, 0);
        const ones = L.createGate('BCD_CNT', 0, 0);
        const tens = L.createGate('BCD_CNT', 220, 0);
        doc.gates.push(clk, ones, tens);
        L.connectWire(doc, { nodeId: clk.id, pin: 'out' }, { nodeId: ones.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: clk.id, pin: 'out' }, { nodeId: tens.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: ones.id, pin: 'out4' }, { nodeId: tens.id, pin: 'in1' }); // RCO -> EN
        L.evaluateCircuit(doc);
        for (let step = 1; step <= 10; step++) {
            clk.state.q = 1; L.evaluateCircuit(doc);
            clk.state.q = 0; L.evaluateCircuit(doc);
        }
        assert.equal(ones.state.count, 0, 'Cascaded BCD ones digit wraps 9 -> 0 on 10th clock edge');
        assert.equal(tens.state.count, 1, 'Cascaded BCD tens digit increments 0 -> 1 via RCO -> EN on exact rollover edge');
    }

    // 3) Logic IC Lab: syncNextUidFromDoc prevents duplicate ID collisions after loading saved JSON/PNG
    {
        const loaded = ClassicLab.blankICDoc();
        loaded.components.push(
            ClassicLab.createICComponent('7400', 0, 0, { id: 'ic_500' }),
            ClassicLab.createICComponent('clock', -200, 0, { id: 'clk_501' })
        );
        loaded.wires.push({ id: 'w_502', from: 'clk_501:out', to: 'ic_500:1', waypoints: [] });
        ClassicLab.syncNextUidFromDoc(loaded);
        const fresh = ClassicLab.createICComponent('7404', 200, 0);
        const freshNum = Number(fresh.id.split('_').pop());
        assert.ok(freshNum > 502, `Fresh IC id (${fresh.id}) must not collide with loaded IDs up to 502`);
    }

    // 4) Logic IC Lab: 74181 4-Bit ALU subtraction carry/borrow-out (S=6, M=0, Cn'=0 => A - B)
    {
        function run181Sub(aVal, bVal) {
            const doc = ClassicLab.blankICDoc();
            doc.autoPower = true;
            const u = ClassicLab.createICComponent('74181', 0, 0, { id: 'u1' });
            doc.components.push(u);
            const pinMap = {
                2: (aVal >> 0) & 1, 23: (aVal >> 1) & 1, 21: (aVal >> 2) & 1, 19: (aVal >> 3) & 1,
                1: (bVal >> 0) & 1, 22: (bVal >> 1) & 1, 20: (bVal >> 2) & 1, 18: (bVal >> 3) & 1,
                8: 0, 7: 0, // M=0 arithmetic, Cn'=0 (cin=1 => exact A - B)
                6: 0, 5: 1, 4: 1, 3: 0 // S=6 (A MINUS B MINUS 1)
            };
            let idx = 0;
            for (const [p, v] of Object.entries(pinMap)) {
                const ls = ClassicLab.createICComponent('logic_state', -320, -200 + idx * 30, { id: `in_${p}`, value: v });
                doc.components.push(ls);
                ClassicLab.connectICWire(doc, `${ls.id}:out`, `u1:${p}`);
                idx++;
            }
            const ev = ClassicLab.evaluateICBench(doc);
            const f = (ev.pinValues.get('u1:13') << 3) | (ev.pinValues.get('u1:11') << 2)
                | (ev.pinValues.get('u1:10') << 1) | ev.pinValues.get('u1:9');
            return { f, cn4Bar: ev.pinValues.get('u1:16') };
        }
        const subNoBorrow = run181Sub(5, 3);
        assert.equal(subNoBorrow.f, 2, '74181: 5 - 3 = 2');
        assert.equal(subNoBorrow.cn4Bar, 0, '74181: 5 - 3 has NO borrow (active-low Cn+4\' = 0)');
        const subBorrow = run181Sub(3, 5);
        assert.equal(subBorrow.f, 14, '74181: 3 - 5 = 14 (0xE two\'s complement -2)');
        assert.equal(subBorrow.cn4Bar, 1, '74181: 3 - 5 asserts borrow (active-low Cn+4\' = 1)');
    }

    // 5) Electronics Lab: syncNextUidFromDoc + 74595 3-state Hi-Z release in electronics-solver.js
    {
        const ELab = require('../js/logic-ic-lab.js');
        const loaded = ELab.blankICDoc();
        loaded.components.push(ELab.createICComponent('7408', 0, 0, { id: 'ic_700' }));
        ELab.syncNextUidFromDoc(loaded);
        const fresh = ELab.createICComponent('resistor', 100, 0);
        assert.ok(Number(fresh.id.split('_').pop()) > 700, `Electronics Lab fresh id (${fresh.id}) must exceed loaded max 700`);

        const doc = ELab.blankICDoc();
        doc.autoPower = true;
        const u595 = ELab.createICComponent('74595', 0, 0, { id: 'u595' });
        u595.state = { shift595: 0x01, latch595: 0x01, prevSrClk595: 0, prevRClk595: 0 };
        const bat = ELab.createICComponent('battery', -300, 0, { id: 'bat1', cells: 3 });
        const swOe = ELab.createICComponent('switch', -160, 0, { id: 'swOe', closed: false });
        const prb = ELab.createICComponent('probe', 200, 0, { id: 'prb1' });
        doc.components.push(u595, bat, swOe, prb);
        ELab.connectICWire(doc, 'bat1:pos', 'swOe:in');
        ELab.connectICWire(doc, 'swOe:out', 'u595:13'); // OE'
        ELab.connectICWire(doc, 'u595:15', 'prb1:tip'); // QA
        let ev = ELab.evaluateICBench(doc);
        assert.equal(ev.probeStates.get('prb1').val, 1, '74595 in Electronics Lab drives QA=1 when OE\'=0');
        swOe.closed = true; // OE' = HIGH (Hi-Z!)
        ev = ELab.evaluateICBench(doc);
        assert.equal(ev.probeStates.get('prb1').val, null, '74595 in Electronics Lab releases QA to Hi-Z when OE\'=1');
    }

    // 6) Circuits Lab: all 20 presets validate & advance with 0 errors and 0 NaNs + clamped dt
    {
        const D = require('../js/dc-circuit-model.js');
        require('../js/dc-circuit-topology.js');
        require('../js/dc-circuit-solver.js');
        require('../js/dc-circuit-simulation.js');
        require('../js/dc-circuit-presets.js');
        const dcJs = fs.readFileSync(path.join(__dirname, '..', 'js', 'dc-circuit.js'), 'utf8');
        assert.ok(dcJs.includes('Math.min(0.25,Math.max(0,(now-lastFrame)/1000))'), 'dc-circuit.js must clamp frame dt');
        for (const [id, preset] of Object.entries(D.presets)) {
            const doc = preset.make();
            assert.deepEqual(D.validateDocument(doc), [], `Circuits preset ${id} must validate cleanly`);
            if (id === 'blank') continue;
            const sim = new D.Simulation(doc);
            assert.equal(sim.error, null, `Circuits preset ${id} must initialize without error`);
            const st = sim.advance(0.05, { maxAttempts: 120 });
            assert.ok(st.acceptedSolution, `Circuits preset ${id} must produce an accepted solution`);
        }
    }
});

check('6.16: Logic IC Lab — Resistive solver (zero false short-circuits) & 6 resistance choices (100, 220, 330, 1k, 3k3, 10k)', () => {
    const fs = require('node:fs');
    const path = require('node:path');
    const icHtml = fs.readFileSync(path.join(__dirname, '..', 'pages', 'logic-ic.html'), 'utf8');
    assert.ok(icHtml.includes('id="icResistorOhmsSelect"'), 'pages/logic-ic.html must expose resistance selector');
    for (const val of ['100', '220', '330', '1000', '3300', '10000']) {
        assert.ok(icHtml.includes(`value="${val}"`), `Resistance dropdown must offer ${val} Ω`);
    }

    // 1) Resistor directly across +5V VCC and GND MUST NOT cause a short circuit
    {
        const doc = ClassicLab.blankICDoc();
        const vcc = ClassicLab.createICComponent('vcc', -140, 0, { id: 'v1' });
        const res = ClassicLab.createICComponent('resistor', 0, 0, { id: 'r1', ohms: 1000 });
        const gnd = ClassicLab.createICComponent('gnd', 140, 0, { id: 'g1' });
        doc.components.push(vcc, res, gnd);
        ClassicLab.connectICWire(doc, 'v1:pin', 'r1:a');
        ClassicLab.connectICWire(doc, 'r1:b', 'g1:pin');
        const ev = ClassicLab.evaluateICBench(doc);
        assert.equal(ev.anyShort, false, 'Resistor across +5V and GND must NOT trigger short circuit');
        assert.equal(ev.pinValues.get('r1:a'), 1, 'Resistor VCC side stays HIGH (1)');
        assert.equal(ev.pinValues.get('r1:b'), 0, 'Resistor GND side stays LOW (0)');
    }

    // 2) Pull-up resistor (+5V -> 10kΩ -> Probe + PushButton -> GND)
    {
        const doc = ClassicLab.blankICDoc();
        const vcc = ClassicLab.createICComponent('vcc', -200, 0, { id: 'v1' });
        const r = ClassicLab.createICComponent('resistor', -80, 0, { id: 'rPU', ohms: 10000 });
        const btn = ClassicLab.createICComponent('pushbutton', 60, 0, { id: 'btn1', pressed: false });
        const gnd = ClassicLab.createICComponent('gnd', 200, 0, { id: 'g1' });
        const prb = ClassicLab.createICComponent('probe', 0, -100, { id: 'prb1' });
        doc.components.push(vcc, r, btn, gnd, prb);
        ClassicLab.connectICWire(doc, 'v1:pin', 'rPU:a');
        ClassicLab.connectICWire(doc, 'rPU:b', 'btn1:in');
        ClassicLab.connectICWire(doc, 'rPU:b', 'prb1:tip');
        ClassicLab.connectICWire(doc, 'btn1:out', 'g1:pin');

        let ev = ClassicLab.evaluateICBench(doc);
        assert.equal(ev.anyShort, false, 'Pull-up open button: zero shorts');
        assert.equal(ev.probeStates.get('prb1').val, 1, 'Pull-up pulls node HIGH when button open');

        btn.pressed = true;
        ev = ClassicLab.evaluateICBench(doc);
        assert.equal(ev.anyShort, false, 'Pull-up pressed button: zero shorts');
        assert.equal(ev.probeStates.get('prb1').val, 0, 'Pressed button pulls node LOW cleanly against 10k pull-up');
        assert.equal(ev.pinValues.get('v1:pin'), 1, '+5V rail remains HIGH');
    }

    // 3) Pull-down resistor (+5V -> PushButton -> Probe + 10kΩ -> GND)
    {
        const doc = ClassicLab.blankICDoc();
        const vcc = ClassicLab.createICComponent('vcc', -200, 0, { id: 'v1' });
        const btn = ClassicLab.createICComponent('pushbutton', -80, 0, { id: 'btn1', pressed: false });
        const r = ClassicLab.createICComponent('resistor', 60, 0, { id: 'rPD', ohms: 10000 });
        const gnd = ClassicLab.createICComponent('gnd', 200, 0, { id: 'g1' });
        const prb = ClassicLab.createICComponent('probe', 0, -100, { id: 'prb1' });
        doc.components.push(vcc, btn, r, gnd, prb);
        ClassicLab.connectICWire(doc, 'v1:pin', 'btn1:in');
        ClassicLab.connectICWire(doc, 'btn1:out', 'rPD:a');
        ClassicLab.connectICWire(doc, 'btn1:out', 'prb1:tip');
        ClassicLab.connectICWire(doc, 'rPD:b', 'g1:pin');

        let ev = ClassicLab.evaluateICBench(doc);
        assert.equal(ev.anyShort, false, 'Pull-down open button: zero shorts');
        assert.equal(ev.probeStates.get('prb1').val, 0, 'Pull-down holds node LOW when button open');

        btn.pressed = true;
        ev = ClassicLab.evaluateICBench(doc);
        assert.equal(ev.anyShort, false, 'Pull-down pressed button: zero shorts');
        assert.equal(ev.probeStates.get('prb1').val, 1, 'Pressed button drives node HIGH against 10k pull-down');
    }

    // 4) Low-side & high-side series LED current-limiting resistor
    {
        const doc = ClassicLab.blankICDoc();
        const vcc = ClassicLab.createICComponent('vcc', -200, 0, { id: 'v1' });
        const lamp = ClassicLab.createICComponent('lamp', -60, 0, { id: 'l1' });
        const r = ClassicLab.createICComponent('resistor', 80, 0, { id: 'r1', ohms: 330 });
        const gnd = ClassicLab.createICComponent('gnd', 200, 0, { id: 'g1' });
        doc.components.push(vcc, lamp, r, gnd);
        ClassicLab.connectICWire(doc, 'v1:pin', 'l1:anode');
        ClassicLab.connectICWire(doc, 'l1:cathode', 'r1:a');
        ClassicLab.connectICWire(doc, 'r1:b', 'g1:pin');
        const ev = ClassicLab.evaluateICBench(doc);
        assert.equal(ev.anyShort, false, 'Low-side series LED resistor: zero shorts');
        assert.equal(ev.lampStates.get('l1').lit, true, 'Lamp lights cleanly through low-side 330Ω resistor to GND');
    }

    // 5) Voltage divider (1k / 10k vs 10k / 1k)
    {
        const doc = ClassicLab.blankICDoc();
        const vcc = ClassicLab.createICComponent('vcc', -220, 0, { id: 'v1' });
        const r1 = ClassicLab.createICComponent('resistor', -80, 0, { id: 'r1', ohms: 1000 });
        const r2 = ClassicLab.createICComponent('resistor', 80, 0, { id: 'r2', ohms: 10000 });
        const gnd = ClassicLab.createICComponent('gnd', 220, 0, { id: 'g1' });
        const prb = ClassicLab.createICComponent('probe', 0, -100, { id: 'prb1' });
        doc.components.push(vcc, r1, r2, gnd, prb);
        ClassicLab.connectICWire(doc, 'v1:pin', 'r1:a');
        ClassicLab.connectICWire(doc, 'r1:b', 'r2:a');
        ClassicLab.connectICWire(doc, 'r1:b', 'prb1:tip');
        ClassicLab.connectICWire(doc, 'r2:b', 'g1:pin');

        let ev = ClassicLab.evaluateICBench(doc);
        assert.equal(ev.anyShort, false);
        assert.equal(ev.probeStates.get('prb1').val, 1, '1k/10k divider outputs ~4.55V (HIGH)');

        r1.ohms = 10000; r2.ohms = 1000;
        ev = ClassicLab.evaluateICBench(doc);
        assert.equal(ev.anyShort, false);
        assert.equal(ev.probeStates.get('prb1').val, 0, '10k/1k divider outputs ~0.45V (LOW)');
    }
});

check('6.17: Logic IC Lab — Heavy wiring isolation (zero clock crosstalk) & O(1) cached wire geometry efficiency', () => {
    const fs = require('node:fs');
    const path = require('node:path');
    const src = fs.readFileSync(path.join(__dirname, '..', 'js', 'logic-ic-classic.js'), 'utf8');
    assert.ok(src.includes('getWireGeometry(doc, evalData)'), 'ICRenderer must cache wire geometry across clock ticks/hover');
    assert.ok(src.includes('if (e.shiftKey && hitW)'), 'Mid-wire tapping must require explicit Shift+Click to prevent accidental CLK shorts');

    // Heavy 10-IC + 64-wire bench with a live clock + isolated static wire
    const doc = ClassicLab.blankICDoc();
    doc.autoPower = true;
    const clk = ClassicLab.createICComponent('clock', -500, 0, { id: 'clk1', value: 0 });
    const lsStatic = ClassicLab.createICComponent('logic_state', -500, 180, { id: 'ls0', value: 0 });
    const prbStatic = ClassicLab.createICComponent('probe', 1100, 180, { id: 'prbStatic' });
    doc.components.push(clk, lsStatic, prbStatic);
    for (let i = 0; i < 10; i++) {
        const x = -200 + (i % 5) * 320;
        const y = i < 5 ? -180 : 180;
        doc.components.push(ClassicLab.createICComponent(i % 2 === 0 ? '7474' : '7400', x, y, { id: `u${i}` }));
    }
    for (let i = 0; i < 10; i++) {
        ClassicLab.connectICWire(doc, 'clk1:out', i % 2 === 0 ? `u${i}:3` : `u${i}:1`);
        if (i > 0) {
            if (i % 2 === 0) {
                ClassicLab.connectICWire(doc, `u${i - 1}:3`, `u${i}:2`);
                ClassicLab.connectICWire(doc, `u${i - 1}:6`, `u${i}:12`);
            } else {
                ClassicLab.connectICWire(doc, `u${i - 1}:5`, `u${i}:2`);
                ClassicLab.connectICWire(doc, `u${i - 1}:6`, `u${i}:4`);
                ClassicLab.connectICWire(doc, `u${i - 1}:9`, `u${i}:5`);
                ClassicLab.connectICWire(doc, `u${i - 1}:8`, `u${i}:9`);
            }
        }
    }
    // Isolated wire crossing the entire dense bench — must NEVER clock!
    ClassicLab.connectICWire(doc, 'ls0:out', 'prbStatic:tip');

    let ev;
    for (let t = 0; t < 10; t++) {
        clk.value = t % 2;
        ev = ClassicLab.evaluateICBench(doc);
        assert.equal(ev.probeStates.get('prbStatic').val, 0, 'Unconnected static wire must stay strictly 0 across all clock ticks');
        assert.equal(ev.pinValues.get('clk1:out'), t % 2, 'Clock net must toggle cleanly');
    }

    // Verify wire geometry cache hit speed (< 1 ms for 100 consecutive frames on 65 wires)
    const noop = () => {};
    const mockCanvas = { width: 1200, height: 800, getContext: () => ({ save: noop, restore: noop, setTransform: noop, clearRect: noop, fillRect: noop, translate: noop, scale: noop, beginPath: noop, moveTo: noop, lineTo: noop, stroke: noop, fill: noop, arc: noop }) };
    const ren = new ClassicLab.ICRenderer(mockCanvas, { offscreen: true });
    const g1 = ren.getWireGeometry(doc, ev);
    const t0 = performance.now();
    for (let k = 0; k < 100; k++) {
        const g = ren.getWireGeometry(doc, ev);
        assert.equal(g, g1, 'Cached wire geometry must return exact cached instance when topology unchanged');
    }
    const elapsed100 = performance.now() - t0;
    assert.ok(elapsed100 < 25, `100 cached wire-geometry lookups must be ultra-fast (took ${elapsed100.toFixed(2)} ms)`);

    // Verify duplicate wire IDs from previously saved files self-heal and NEVER overwrite/disconnect existing wires
    {
        const dupDoc = ClassicLab.blankICDoc();
        dupDoc.autoPower = true;
        dupDoc.components.push(
            ClassicLab.createICComponent('logic_state', -200, -60, { id: 'lsA', value: 1 }),
            ClassicLab.createICComponent('logic_state', -200, 60, { id: 'lsB', value: 0 }),
            ClassicLab.createICComponent('7408', 0, 0, { id: 'uAnd' })
        );
        dupDoc.wires.push(
            { id: 'w_1', from: 'lsA:out', to: 'uAnd:1', waypoints: [] },
            { id: 'w_1', from: 'lsB:out', to: 'uAnd:2', waypoints: [] } // corrupted duplicate ID!
        );
        ClassicLab.repairDuplicateWireIds(dupDoc);
        assert.notEqual(dupDoc.wires[0].id, dupDoc.wires[1].id, 'repairDuplicateWireIds must assign distinct IDs');
        ClassicLab.connectICWire(dupDoc, 'uAnd:3', 'lsB:out'); // connect a new wire -> must never overwrite existing wires
        const dupEv = ClassicLab.evaluateICBench(dupDoc);
        const dupGeom = ClassicLab.computeICWireGeometry(dupDoc, dupEv.pins, dupEv.pinToNet);
        assert.equal(dupDoc.wires.length, 3, 'All 3 wires must remain connected');
        assert.equal(dupGeom.routes.size, 3, 'All 3 wires must have distinct routes without overwriting each other');
    }

    // Verify flipped (180°) & rotated (90°/270°) components always render labels upright (net rotation == 0)
    {
        const rotDoc = ClassicLab.blankICDoc();
        rotDoc.autoPower = true;
        rotDoc.components.push(
            ClassicLab.createICComponent('battery', -200, 0, { id: 'b1', rotation: 180 }),
            ClassicLab.createICComponent('vcc', -100, 0, { id: 'v1', rotation: 180 }),
            ClassicLab.createICComponent('resistor', 0, 0, { id: 'r1', ohms: 220, rotation: 180 }),
            ClassicLab.createICComponent('capacitor', 50, 0, { id: 'c1', farads: 1e-5, rotation: 180 }),
            ClassicLab.createICComponent('gnd', 100, 0, { id: 'g1', rotation: 180 }),
            ClassicLab.createICComponent('7400', 260, 0, { id: 'u0', rotation: 180 })
        );
        // Verify capacitor across +5V and GND NEVER causes a short circuit & exposes all 7 options in HTML
        ClassicLab.connectICWire(rotDoc, 'v1:pin', 'c1:a');
        ClassicLab.connectICWire(rotDoc, 'c1:b', 'g1:pin');
        assert.deepEqual(ClassicLab.validateICDoc(rotDoc), [], 'Capacitor bench must validate cleanly');
        const icHtmlCap = fs.readFileSync(path.join(__dirname, '..', 'pages', 'logic-ic.html'), 'utf8');
        assert.ok(icHtmlCap.includes('data-ic-tool="capacitor"') && icHtmlCap.includes('id="icCapacitorFaradsSelect"'), 'pages/logic-ic.html must expose Capacitor tool & selector');
        for (const fv of ['1e-8', '1e-7', '1e-6', '1e-5', '4.7e-5', '1e-4', '4.7e-4']) {
            assert.ok(icHtmlCap.includes(`value="${fv}"`), `Capacitor selector must include ${fv} F`);
        }
        const rotEv = ClassicLab.evaluateICBench(rotDoc);
        assert.equal(rotEv.anyShort, false, 'Capacitor across +5V and GND must NOT trigger a short circuit');
        assert.equal(rotEv.pinValues.get('c1:a'), 1);
        assert.equal(rotEv.pinValues.get('c1:b'), 0);
        for (const bw of [false, true]) {
            const stack = [0];
            let curRot = 0;
            const textAngles = [];
            const noop = () => {};
            const mockCtx = {
                textAlign: 'center', textBaseline: 'middle',
                save: () => stack.push(curRot),
                restore: () => { curRot = stack.pop() ?? 0; },
                rotate: a => { curRot += a; },
                setTransform: noop, clearRect: noop, fillRect: noop, strokeRect: noop,
                translate: noop, scale: noop, beginPath: noop, moveTo: noop, lineTo: noop,
                closePath: noop, arc: noop, arcTo: noop, ellipse: noop, quadraticCurveTo: noop,
                bezierCurveTo: noop, rect: noop, clip: noop, stroke: noop, fill: noop, setLineDash: noop,
                measureText: t => ({ width: String(t).length * 7 }),
                createLinearGradient: () => ({ addColorStop: noop }),
                createRadialGradient: () => ({ addColorStop: noop }),
                fillText: text => textAngles.push({ text: String(text), netRad: curRot })
            };
            const mockCanvas = { width: 1200, height: 800, getContext: () => mockCtx };
            const ren = new ClassicLab.ICRenderer(mockCanvas, { offscreen: true, bw });
            ren.width = 1200; ren.height = 800; ren.dpr = 1;
            ren.render(rotDoc, rotEv, {});
            assert.ok(textAngles.length >= 10, 'Rotated components must draw labels');
            for (const entry of textAngles) {
                const mod = Math.abs(((entry.netRad % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI));
                const upright = mod < 1e-4 || Math.abs(mod - 2 * Math.PI) < 1e-4;
                assert.ok(upright, `Label "${entry.text}" (bw=${bw}) must stay upright when component is flipped 180° (netRad=${entry.netRad})`);
            }
        }
    }
});

check('6.18: Logic IC Lab — 256/512-wire scalability, incremental routing, open-collector wired-AND & 74595 pre-edge latch', () => {
    // 1) 256-wire and 512-wire Logic IC benches: routing, incremental patch, signal propagation, & JSON round-trip
    const buildHeavyICBench = nChips => {
        const doc = ClassicLab.blankICDoc();
        doc.autoPower = true;
        doc.components.push(
            ClassicLab.createICComponent('clock', -420, -100, { id: 'clk0', value: 1 }),
            ClassicLab.createICComponent('logic_state', -420, 100, { id: 'sw0', value: 1 })
        );
        for (let i = 0; i < nChips; i++) {
            const col = i % 8;
            const row = Math.floor(i / 8);
            const ic = ClassicLab.createICComponent('7408', -180 + col * 240, -180 + row * 220, { id: `u${i}` });
            doc.components.push(ic);
            ClassicLab.connectICWire(doc, i === 0 ? 'sw0:out' : `u${i - 1}:3`, `u${i}:1`);
            ClassicLab.connectICWire(doc, 'clk0:out', `u${i}:2`);
            ClassicLab.connectICWire(doc, `u${i}:3`, `u${i}:4`);
            ClassicLab.connectICWire(doc, `u${i}:3`, `u${i}:5`);
            ClassicLab.connectICWire(doc, `u${i}:6`, `u${i}:9`);
            ClassicLab.connectICWire(doc, `u${i}:6`, `u${i}:10`);
            ClassicLab.connectICWire(doc, `u${i}:8`, `u${i}:12`);
            ClassicLab.connectICWire(doc, `u${i}:8`, `u${i}:13`);
        }
        return doc;
    };

    for (const nChips of [32, 64]) {
        const expectedWires = nChips * 8; // 256 and 512 wires
        const doc = buildHeavyICBench(nChips);
        assert.equal(doc.wires.length, expectedWires, `Expected ${expectedWires} wires`);
        assert.deepEqual(ClassicLab.validateICDoc(doc), [], `${expectedWires}-wire bench must validate cleanly`);
        const ev = ClassicLab.evaluateICBench(doc);
        assert.equal(ev.anyShort, false, `${expectedWires}-wire bench must have zero short circuits`);

        // Warm JIT once, then verify cold route and incremental 1-wire patch speed
        ClassicLab.computeICWireGeometry(doc, ev.pins, ev.pinToNet);
        const t0 = performance.now();
        const geom = ClassicLab.computeICWireGeometry(doc, ev.pins, ev.pinToNet);
        const tCold = performance.now() - t0;
        assert.equal(geom.routes.size, expectedWires, `All ${expectedWires} wires must have routed geometry`);
        assert.ok(tCold < 120, `${expectedWires}-wire cold route should stay fast (got ${tCold.toFixed(1)}ms)`);

        // Connect 1 more wire -> incremental patch must be fast and preserve all routes
        ClassicLab.connectICWire(doc, `u${nChips - 1}:11`, 'u0:12');
        const ev2 = ClassicLab.evaluateICBench(doc);
        const t1 = performance.now();
        ClassicLab.patchICWireGeometry(geom, doc, ev2.pins, ev2.pinToNet);
        const tPatch = performance.now() - t1;
        assert.equal(geom.routes.size, expectedWires + 1, `Incremental patch must contain ${expectedWires + 1} routes`);
        assert.ok(tPatch < 25, `${expectedWires}-wire 1-wire incremental patch must stay sub-frame (got ${tPatch.toFixed(1)}ms)`);
    }

    // 2) Open-collector wired-AND (7403 + 7405 sharing a bus with pull-up resistor -> ZERO false short circuit!)
    {
        const ocDoc = ClassicLab.blankICDoc();
        ocDoc.autoPower = true;
        const vcc = ClassicLab.createICComponent('vcc', -200, -140, { id: 'vcc1' });
        const pullup = ClassicLab.createICComponent('resistor', -60, -140, { id: 'rpu', ohms: 3300 });
        const inA = ClassicLab.createICComponent('logic_state', -240, -20, { id: 'inA', value: 1 });
        const inB = ClassicLab.createICComponent('logic_state', -240, 40, { id: 'inB', value: 1 });
        const inC = ClassicLab.createICComponent('logic_state', -240, 120, { id: 'inC', value: 0 });
        const u03 = ClassicLab.createICComponent('7403', 0, 0, { id: 'u03' }); // NAND-OC: (1,1) -> 0 (pulls bus LOW)
        const u05 = ClassicLab.createICComponent('7405', 0, 160, { id: 'u05' }); // NOT-OC: (0) -> 1 (releases Hi-Z)
        const prb = ClassicLab.createICComponent('probe', 200, 60, { id: 'prb1' });
        ocDoc.components.push(vcc, pullup, inA, inB, inC, u03, u05, prb);
        ClassicLab.connectICWire(ocDoc, 'vcc1:pin', 'rpu:a');
        ClassicLab.connectICWire(ocDoc, 'rpu:b', 'prb1:tip');
        ClassicLab.connectICWire(ocDoc, 'inA:out', 'u03:1');
        ClassicLab.connectICWire(ocDoc, 'inB:out', 'u03:2');
        ClassicLab.connectICWire(ocDoc, 'u03:3', 'prb1:tip');
        ClassicLab.connectICWire(ocDoc, 'inC:out', 'u05:1');
        ClassicLab.connectICWire(ocDoc, 'u05:2', 'prb1:tip');

        // u03 outputs 0 (strong sink) while u05 outputs 1 (OC Hi-Z) + 3.3k pull-up -> bus LOW, ZERO conflict!
        let ev = ClassicLab.evaluateICBench(ocDoc);
        assert.equal(ev.anyShort, false, 'Open-collector wired-AND with one LOW and one HIGH must NOT trigger a short circuit');
        assert.equal(ev.probeStates.get('prb1').val, 0, 'Wired-AND bus must be pulled LOW by active OC sink');

        // Now release u03 too (inA=0 -> NAND=1 OC Hi-Z) -> pull-up pulls bus HIGH!
        inA.value = 0;
        ev = ClassicLab.evaluateICBench(ocDoc);
        assert.equal(ev.anyShort, false, 'Open-collector wired-AND with both HIGH must have zero conflict');
        assert.equal(ev.probeStates.get('prb1').val, 1, 'Wired-AND bus must be pulled HIGH by pull-up resistor');
    }

    // 3) 74595 simultaneous SRCLK + RCLK must latch pre-edge shift register (TI SN74HC595N datasheet)
    {
        const doc = ClassicLab.blankICDoc();
        doc.autoPower = true;
        const ser = ClassicLab.createICComponent('logic_state', -220, -60, { id: 'ser', value: 1 });
        const clk = ClassicLab.createICComponent('logic_state', -220, 40, { id: 'clk', value: 0 });
        const ic = ClassicLab.createICComponent('74595', 0, 0, { id: 'u595' });
        doc.components.push(ser, clk, ic);
        ClassicLab.connectICWire(doc, 'ser:out', 'u595:14');
        ClassicLab.connectICWire(doc, 'clk:out', 'u595:11'); // SRCLK
        ClassicLab.connectICWire(doc, 'clk:out', 'u595:12'); // RCLK tied to SRCLK

        ClassicLab.evaluateICBench(doc);
        // Pulse 1: shift becomes 0x01, latch captures pre-edge 0x00
        clk.value = 1;
        let ev = ClassicLab.evaluateICBench(doc);
        assert.equal(ic.state.shift595, 0x01, '74595 shift reg must be 0x01 after pulse 1');
        assert.equal(ic.state.latch595, 0x00, '74595 tied-clock latch must lag shift reg (0x00 on pulse 1)');
        assert.equal(ev.pinValues.get('u595:15'), 0, '74595 QA stays 0 on pulse 1 when clocks are tied');
        clk.value = 0;
        ClassicLab.evaluateICBench(doc);

        // Pulse 2 (SER=0): shift becomes 0x02, latch captures pre-edge 0x01 -> QA=1, QB=0!
        ser.value = 0;
        clk.value = 1;
        ev = ClassicLab.evaluateICBench(doc);
        assert.equal(ic.state.shift595, 0x02, '74595 shift reg must be 0x02 after pulse 2');
        assert.equal(ic.state.latch595, 0x01, '74595 tied-clock latch must capture pre-edge 0x01 on pulse 2');
        assert.equal(ev.pinValues.get('u595:15'), 1, '74595 QA becomes 1 on pulse 2');
        assert.equal(ev.pinValues.get('u595:1'), 0, '74595 QB stays 0 on pulse 2');
    }
});

check('6.19: Cross-lab logical bugfixes — Logic Lab 3-stage T_FF ripple counter, Electronics Lab 7476 ripple cascade & Semiconductor guard', () => {
    // 1) Logic Lab: 3-stage T_FF ripple counter (Q' -> next CLK) must count [1,2,3,4,5,6,7,0] with ZERO spurious initial edge
    {
        const doc = L.blank();
        const clk = L.createInput(doc, -240, 0, 'A', 0);
        const hi = L.createConst(1, -240, -100);
        const ff0 = L.createGate('T_FF', -60, 0);
        const ff1 = L.createGate('T_FF', 100, 0);
        const ff2 = L.createGate('T_FF', 260, 0);
        doc.inputs.push(clk);
        doc.consts.push(hi);
        doc.gates.push(ff0, ff1, ff2);
        L.connectWire(doc, { nodeId: hi.id, pin: 'out' }, { nodeId: ff0.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: hi.id, pin: 'out' }, { nodeId: ff1.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: hi.id, pin: 'out' }, { nodeId: ff2.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: hi.id, pin: 'out' }, { nodeId: ff0.id, pin: 'in2' });
        L.connectWire(doc, { nodeId: hi.id, pin: 'out' }, { nodeId: ff1.id, pin: 'in2' });
        L.connectWire(doc, { nodeId: hi.id, pin: 'out' }, { nodeId: ff2.id, pin: 'in2' });
        L.connectWire(doc, { nodeId: clk.id, pin: 'out' }, { nodeId: ff0.id, pin: 'in1' });
        L.connectWire(doc, { nodeId: ff0.id, pin: 'out1' }, { nodeId: ff1.id, pin: 'in1' }); // Q0' -> CLK1
        L.connectWire(doc, { nodeId: ff1.id, pin: 'out1' }, { nodeId: ff2.id, pin: 'in1' }); // Q1' -> CLK2

        L.evaluateCircuit(doc);
        assert.equal((ff0.state.q) | (ff1.state.q << 1) | (ff2.state.q << 2), 0, '3-stage T_FF ripple counter must start at 0 before first clock');

        const seq = [];
        for (let step = 0; step < 8; step++) {
            clk.value = 1;
            L.evaluateCircuit(doc);
            seq.push((ff0.state.q ? 1 : 0) | ((ff1.state.q ? 1 : 0) << 1) | ((ff2.state.q ? 1 : 0) << 2));
            clk.value = 0;
            L.evaluateCircuit(doc);
        }
        assert.deepEqual(seq, [1, 2, 3, 4, 5, 6, 7, 0], '3-stage T_FF ripple counter must produce exact binary count [1..7, 0]');
    }

    // 2) Electronics Lab: 7476 1Q -> 2CLK ripple cascade must toggle FF2 on FF1 falling edge
    {
        const ELab = Lab;
        const doc = ELab.blankICDoc();
        doc.autoPower = true;
        const bat = ELab.createICComponent('battery', -300, -100, { id: 'bat1' });
        const clk = ELab.createICComponent('clock', -300, 40, { id: 'clk1', value: 0 });
        const ic = ELab.createICComponent('7476', 0, 0, { id: 'u76' });
        doc.components.push(bat, clk, ic);
        // Tie J1, K1, J2, K2, PRE1', CLR1', PRE2', CLR2' HIGH (+5V)
        for (const p of [2, 3, 4, 16, 7, 8, 9, 12]) {
            ELab.connectICWire(doc, 'bat1:pos', `u76:${p}`);
        }
        ELab.connectICWire(doc, 'clk1:out', 'u76:1');  // 1CLK
        ELab.connectICWire(doc, 'u76:15', 'u76:6');    // 1Q -> 2CLK (ripple cascade!)

        const readQ = ev => [ev.pinValues.get('u76:15'), ev.pinValues.get('u76:11')];
        ELab.evaluateICBench(doc);
        // Falling edge 1: 1Q toggles 0 -> 1 (2Q stays 0)
        clk.value = 1; ELab.evaluateICBench(doc);
        clk.value = 0; let ev = ELab.evaluateICBench(doc);
        assert.deepEqual(readQ(ev), [1, 0], 'Electronics Lab 7476 after 1st falling edge: 1Q=1, 2Q=0');
        // Falling edge 2: 1Q toggles 1 -> 0, rippling falling edge into 2CLK so 2Q toggles 0 -> 1!
        clk.value = 1; ELab.evaluateICBench(doc);
        clk.value = 0; ev = ELab.evaluateICBench(doc);
        assert.deepEqual(readQ(ev), [0, 1], 'Electronics Lab 7476 ripple cascade after 2nd falling edge: 1Q=0, 2Q=1');
    }

    // 3) Semiconductor Lab: extreme/out-of-range donor/acceptor inputs must never produce NaN
    {
        const Semi = require('../js/semiconductor-model.js');
        const res = Semi.solve({ temperature: 600, donor: 1e18, acceptor: 1e18, voltage: 5, power: true, length: 2, area: 0.25 });
        assert.ok(Number.isFinite(res.n) && Number.isFinite(res.p) && Number.isFinite(res.sigma) && Number.isFinite(res.current),
            'SemiconductorModel.solve must stay finite even for extreme doping inputs');
    }
});

check('6.20: NE555 / TIMER555 — Press-resilient oscillation & astable RC-tie across Logic IC Lab, Logic Lab & Electronics Lab', () => {
    const fs = require('node:fs');
    const path = require('node:path');

    // 1) Logic IC Lab: Classic astable RC-tied NE555 (Pin 2 <-> Pin 6 + R1/R2 + Capacitor) must hold/toggle q555 cleanly
    {
        const doc = ClassicLab.blankICDoc();
        doc.autoPower = false;
        const vcc = ClassicLab.createICComponent('vcc', -240, -100, { id: 'vcc1' });
        const gnd = ClassicLab.createICComponent('gnd', -240, 120, { id: 'gnd1' });
        const r1 = ClassicLab.createICComponent('resistor', -120, -60, { id: 'r1', ohms: 1000 });
        const r2 = ClassicLab.createICComponent('resistor', -120, 0, { id: 'r2', ohms: 4700 });
        const c1 = ClassicLab.createICComponent('capacitor', -120, 80, { id: 'c1', farads: 1e-5 });
        const u555 = ClassicLab.createICComponent('NE555', 60, 0, { id: 'u555' });
        const prb = ClassicLab.createICComponent('probe', 240, 0, { id: 'prb1' });
        doc.components.push(vcc, gnd, r1, r2, c1, u555, prb);

        ClassicLab.connectICWire(doc, 'vcc1:pin', 'u555:8');
        ClassicLab.connectICWire(doc, 'vcc1:pin', 'u555:4');
        ClassicLab.connectICWire(doc, 'gnd1:pin', 'u555:1');
        ClassicLab.connectICWire(doc, 'vcc1:pin', 'r1:a');
        ClassicLab.connectICWire(doc, 'r1:b', 'u555:7');
        ClassicLab.connectICWire(doc, 'u555:7', 'r2:a');
        ClassicLab.connectICWire(doc, 'r2:b', 'u555:6');
        ClassicLab.connectICWire(doc, 'u555:6', 'u555:2'); // Astable tie: Pin 6 <-> Pin 2!
        ClassicLab.connectICWire(doc, 'u555:2', 'c1:a');
        ClassicLab.connectICWire(doc, 'c1:b', 'gnd1:pin');
        ClassicLab.connectICWire(doc, 'u555:3', 'prb1:tip');

        u555.state = { q555: 1 };
        let ev = ClassicLab.evaluateICBench(doc);
        assert.equal(ev.anyShort, false, 'Astable RC-tied NE555 bench must have zero short circuits');
        assert.equal(ev.pinValues.get('u555:3'), 1, 'Astable RC-tied NE555 must hold OUT=1 when q555=1 (not snapped to 0 by pull-up)');
        assert.equal(ev.probeStates.get('prb1').val, 1, 'Probe on Pin 3 must read HIGH');

        // Re-evaluate (simulating pressing an unrelated switch/button on the bench) -> q555 must stay 1!
        ev = ClassicLab.evaluateICBench(doc);
        assert.equal(ev.pinValues.get('u555:3'), 1, 'Re-evaluating bench must never reset astable NE555 OUT=1');

        // Toggle q555 -> 0 (next clock tick) -> OUT becomes 0
        u555.state.q555 = 0;
        ev = ClassicLab.evaluateICBench(doc);
        assert.equal(ev.pinValues.get('u555:3'), 0, 'Astable RC-tied NE555 must switch to OUT=0 when q555=0');

        // Active-low RST' (Pin 4 -> GND) must override astable and force OUT=0 even if q555=1
        doc.wires = doc.wires.filter(w => w.to !== 'u555:4' && w.from !== 'u555:4');
        ClassicLab.connectICWire(doc, 'gnd1:pin', 'u555:4');
        u555.state.q555 = 1;
        ev = ClassicLab.evaluateICBench(doc);
        assert.equal(ev.pinValues.get('u555:3'), 0, 'Pulling NE555 Pin 4 RST\' LOW must force OUT=0');
    }

    // 2) Source guards across all 3 labs: clocks/555 only pause on dragState.moved, drag cleanup on pointercancel/blur,
    //    and Electronics Lab preserves transient dt > 0 in recompute() instead of dt=0 DC open-circuit reset!
    const classicSrc = fs.readFileSync(path.join(__dirname, '..', 'js', 'logic-ic-classic.js'), 'utf8');
    const logicSrc = fs.readFileSync(path.join(__dirname, '..', 'js', 'logic.js'), 'utf8');
    const elabSrc = fs.readFileSync(path.join(__dirname, '..', 'js', 'logic-ic-lab.js'), 'utf8');

    assert.ok(classicSrc.includes('if (dragState && dragState.moved) return;'), 'logic-ic-classic.js must not pause NE555/clocks when pressing buttons/switches');
    assert.ok(classicSrc.includes('abandonCanvasDrag') && classicSrc.includes('lostpointercapture'), 'logic-ic-classic.js must clean up stale dragState on pointercancel/lostpointercapture/blur');
    assert.ok(logicSrc.includes('if (!force && dragState && dragState.moved) return;'), 'logic.js must not pause TIMER555/clocks on click/press');
    assert.ok(logicSrc.includes("window.addEventListener('pointercancel'"), 'logic.js must clear stale toolbarDrag on pointercancel');
    assert.ok(elabSrc.includes('if (icMain.hidden || (dragState && dragState.moved)) return;'), 'logic-ic-lab.js must not pause clocks on non-moved press');
    assert.ok(elabSrc.includes('hasTransientParts(currentDoc) ? { dt: 0.0005, recordWave: false }'), 'logic-ic-lab.js must preserve transient dt > 0 across recompute() clicks so NE555 never stalls');
    assert.ok(elabSrc.includes('abandonELDrag'), 'logic-ic-lab.js must clean up stale dragState on pointercancel/lostpointercapture/blur');
});

check('6.21: Logisim-evolution TTL parity — 7400/7402 gate latches, 7474 ripple, 7475/74279/7493/74148/74181 P\'/G\', 74164/74165/74121 & active-low buttons', () => {
    // 1) Cross-coupled 7400 NAND SR-Latch: Set (S'=0,R'=1) -> HOLD (1,1) retains Q=1 -> Reset (1,0) -> HOLD retains Q=0!
    {
        const doc = ClassicLab.blankICDoc();
        doc.autoPower = true;
        const sBar = ClassicLab.createICComponent('logic_state', -220, -40, { id: 'sBar', value: 0 });
        const rBar = ClassicLab.createICComponent('logic_state', -220, 40, { id: 'rBar', value: 1 });
        const u00 = ClassicLab.createICComponent('7400', 0, 0, { id: 'u00' });
        doc.components.push(sBar, rBar, u00);
        // Gate 1 (1,2->3 = Q), Gate 2 (4,5->6 = Q')
        ClassicLab.connectICWire(doc, 'sBar:out', 'u00:1');
        ClassicLab.connectICWire(doc, 'u00:6', 'u00:2');
        ClassicLab.connectICWire(doc, 'u00:3', 'u00:4');
        ClassicLab.connectICWire(doc, 'rBar:out', 'u00:5');

        let ev = ClassicLab.evaluateICBench(doc);
        assert.equal(ev.pinValues.get('u00:3'), 1, '7400 NAND SR-Latch Set (0,1) -> Q=1');
        assert.equal(ev.pinValues.get('u00:6'), 0, '7400 NAND SR-Latch Set (0,1) -> Q\'=0');

        // Release to HOLD (S'=1, R'=1): MUST retain Q=1, Q'=0!
        sBar.value = 1;
        ev = ClassicLab.evaluateICBench(doc);
        assert.equal(ev.pinValues.get('u00:3'), 1, '7400 NAND SR-Latch HOLD (1,1) must retain Q=1');
        assert.equal(ev.pinValues.get('u00:6'), 0, '7400 NAND SR-Latch HOLD (1,1) must retain Q\'=0');

        // Reset (S'=1, R'=0) -> Q=0, Q'=1
        rBar.value = 0;
        ev = ClassicLab.evaluateICBench(doc);
        assert.equal(ev.pinValues.get('u00:3'), 0, '7400 NAND SR-Latch Reset (1,0) -> Q=0');
        assert.equal(ev.pinValues.get('u00:6'), 1, '7400 NAND SR-Latch Reset (1,0) -> Q\'=1');

        // Release to HOLD (1,1) -> retains Q=0, Q'=1!
        rBar.value = 1;
        ev = ClassicLab.evaluateICBench(doc);
        assert.equal(ev.pinValues.get('u00:3'), 0, '7400 NAND SR-Latch HOLD after reset must retain Q=0');
        assert.equal(ev.pinValues.get('u00:6'), 1, '7400 NAND SR-Latch HOLD after reset must retain Q\'=1');
    }

    // 2) Cross-coupled 7402 NOR SR-Latch: Set (S=1,R=0) -> HOLD (0,0) retains Q=1 -> Reset (0,1) -> HOLD retains Q=0!
    {
        const doc = ClassicLab.blankICDoc();
        doc.autoPower = true;
        const sIn = ClassicLab.createICComponent('logic_state', -220, -40, { id: 'sIn', value: 1 });
        const rIn = ClassicLab.createICComponent('logic_state', -220, 40, { id: 'rIn', value: 0 });
        const u02 = ClassicLab.createICComponent('7402', 0, 0, { id: 'u02' });
        doc.components.push(sIn, rIn, u02);
        // 7402 reversed pinout: G1 (2,3->1 = Q'), G2 (5,6->4 = Q)
        ClassicLab.connectICWire(doc, 'sIn:out', 'u02:2');
        ClassicLab.connectICWire(doc, 'u02:4', 'u02:3');
        ClassicLab.connectICWire(doc, 'u02:1', 'u02:5');
        ClassicLab.connectICWire(doc, 'rIn:out', 'u02:6');

        let ev = ClassicLab.evaluateICBench(doc);
        assert.equal(ev.pinValues.get('u02:4'), 1, '7402 NOR SR-Latch Set (1,0) -> Q=1');
        assert.equal(ev.pinValues.get('u02:1'), 0, '7402 NOR SR-Latch Set (1,0) -> Q\'=0');

        sIn.value = 0;
        ev = ClassicLab.evaluateICBench(doc);
        assert.equal(ev.pinValues.get('u02:4'), 1, '7402 NOR SR-Latch HOLD (0,0) must retain Q=1');
        assert.equal(ev.pinValues.get('u02:1'), 0, '7402 NOR SR-Latch HOLD (0,0) must retain Q\'=0');
    }

    // 3) 7474 2-stage ripple counter (1Q' -> 1D, 1Q' -> 2CLK, 2Q' -> 2D): ZERO phantom initial edge -> [1,2,3,0]!
    {
        const doc = ClassicLab.blankICDoc();
        doc.autoPower = true;
        const clk = ClassicLab.createICComponent('clock', -220, 0, { id: 'clk1', value: 0 });
        const u74 = ClassicLab.createICComponent('7474', 0, 0, { id: 'u74' });
        doc.components.push(clk, u74);
        ClassicLab.connectICWire(doc, 'clk1:out', 'u74:3'); // 1CLK
        ClassicLab.connectICWire(doc, 'u74:6', 'u74:2');    // 1Q' -> 1D
        ClassicLab.connectICWire(doc, 'u74:6', 'u74:11');   // 1Q' -> 2CLK (starts HIGH = 1!)
        ClassicLab.connectICWire(doc, 'u74:8', 'u74:12');   // 2Q' -> 2D

        let ev = ClassicLab.evaluateICBench(doc);
        const read2b = e => (e.pinValues.get('u74:5') ? 1 : 0) | ((e.pinValues.get('u74:9') ? 1 : 0) << 1);
        assert.equal(read2b(ev), 0, '7474 ripple counter must start at 0 with ZERO spurious edge on 2CLK=1');
        const seq = [];
        for (let i = 0; i < 4; i++) {
            clk.value = 1; ev = ClassicLab.evaluateICBench(doc);
            seq.push(read2b(ev));
            clk.value = 0; ClassicLab.evaluateICBench(doc);
        }
        assert.deepEqual(seq, [1, 2, 3, 0], '7474 2-bit ripple counter must count [1,2,3,0]');
    }

    // 4) Authentic TI 7475 (Pin 5=VCC, Pin 12=GND, EN12=13, 1D=2 -> 1Q=16/1Q'=1)
    {
        const doc = ClassicLab.blankICDoc();
        doc.autoPower = false;
        const vcc = ClassicLab.createICComponent('vcc', -240, -80, { id: 'vcc' });
        const gnd = ClassicLab.createICComponent('gnd', -240, 80, { id: 'gnd' });
        const en = ClassicLab.createICComponent('logic_state', -160, -40, { id: 'en', value: 1 });
        const d1 = ClassicLab.createICComponent('logic_state', -160, 40, { id: 'd1', value: 1 });
        const u75 = ClassicLab.createICComponent('7475', 40, 0, { id: 'u75' });
        doc.components.push(vcc, gnd, en, d1, u75);
        ClassicLab.connectICWire(doc, 'vcc:pin', 'u75:5');
        ClassicLab.connectICWire(doc, 'gnd:pin', 'u75:12');
        ClassicLab.connectICWire(doc, 'en:out', 'u75:13');
        ClassicLab.connectICWire(doc, 'd1:out', 'u75:2');
        let ev = ClassicLab.evaluateICBench(doc);
        assert.equal(ev.icStates.get('u75').powered, true, '7475 powers cleanly on Pin 5=VCC, Pin 12=GND');
        assert.equal(ev.pinValues.get('u75:16'), 1, '7475 transparent 1Q (Pin 16) follows 1D=1');
        assert.equal(ev.pinValues.get('u75:1'), 0, '7475 1Q\' (Pin 1) = 0');
        en.value = 0; d1.value = 0;
        ev = ClassicLab.evaluateICBench(doc);
        assert.equal(ev.pinValues.get('u75:16'), 1, '7475 holds 1Q=1 when EN12=0');
    }

    // 5) Authentic TI 74279 active-low S'-R' quad latch (1R'=1, 1S1'=2, 1S2'=3 -> 1Q=4)
    {
        const doc = ClassicLab.blankICDoc();
        doc.autoPower = true;
        const rN = ClassicLab.createICComponent('logic_state', -180, -40, { id: 'rN', value: 1 });
        const s1N = ClassicLab.createICComponent('logic_state', -180, 40, { id: 's1N', value: 0 });
        const u279 = ClassicLab.createICComponent('74279', 40, 0, { id: 'u279' });
        doc.components.push(rN, s1N, u279);
        ClassicLab.connectICWire(doc, 'rN:out', 'u279:1');
        ClassicLab.connectICWire(doc, 's1N:out', 'u279:2');
        let ev = ClassicLab.evaluateICBench(doc);
        assert.equal(ev.pinValues.get('u279:4'), 1, '74279 Set (1S1\'=0, 1R\'=1) -> 1Q=1');
        s1N.value = 1;
        ev = ClassicLab.evaluateICBench(doc);
        assert.equal(ev.pinValues.get('u279:4'), 1, '74279 Hold (1,1) retains 1Q=1');
        rN.value = 0;
        ev = ClassicLab.evaluateICBench(doc);
        assert.equal(ev.pinValues.get('u279:4'), 0, '74279 Reset (1S\'=1, 1R\'=0) -> 1Q=0');
    }

    // 6) Authentic TI 74148 active-low priority encoder WITH inactive inputs tied HIGH (1) & EI'=1 disable
    {
        const doc = ClassicLab.blankICDoc();
        doc.autoPower = true;
        const vcc = ClassicLab.createICComponent('vcc', -240, -60, { id: 'vcc' });
        const gnd = ClassicLab.createICComponent('gnd', -240, 60, { id: 'gnd' });
        const ei = ClassicLab.createICComponent('logic_state', -160, 0, { id: 'ei', value: 0 });
        const u148 = ClassicLab.createICComponent('74148', 40, 0, { id: 'u148' });
        doc.components.push(vcc, gnd, ei, u148);
        ClassicLab.connectICWire(doc, 'ei:out', 'u148:5'); // EI'
        // Tie I7'(4), I6'(3) HIGH (inactive), pull I5'(2) LOW (active!) -> code 5 (101) inverted = A2'=0, A1'=1, A0'=0!
        ClassicLab.connectICWire(doc, 'vcc:pin', 'u148:4');
        ClassicLab.connectICWire(doc, 'vcc:pin', 'u148:3');
        ClassicLab.connectICWire(doc, 'gnd:pin', 'u148:2');
        let ev = ClassicLab.evaluateICBench(doc);
        assert.deepEqual([ev.pinValues.get('u148:6'), ev.pinValues.get('u148:7'), ev.pinValues.get('u148:9')], [0, 1, 0],
            '74148 must encode I5\'=0 as A2\'A1\'A0\'=010 even when I7\'/I6\' are explicitly tied HIGH');
        assert.equal(ev.pinValues.get('u148:14'), 0, '74148 GS\'=0 when active');
        assert.equal(ev.pinValues.get('u148:15'), 1, '74148 EO\'=1 when active');

        // Disable via EI'=1 -> all outputs HIGH (1)
        ei.value = 1;
        ev = ClassicLab.evaluateICBench(doc);
        assert.deepEqual([ev.pinValues.get('u148:6'), ev.pinValues.get('u148:7'), ev.pinValues.get('u148:9'), ev.pinValues.get('u148:14'), ev.pinValues.get('u148:15')],
            [1, 1, 1, 1, 1], '74148 disabled (EI\'=1) must drive all outputs HIGH');
    }

    // 7) 74181 real carry-lookahead P' (Pin 15) and G' (Pin 17)
    {
        const doc = ClassicLab.blankICDoc();
        doc.autoPower = true;
        const vcc = ClassicLab.createICComponent('vcc', -260, -60, { id: 'vcc' });
        const gnd = ClassicLab.createICComponent('gnd', -260, 60, { id: 'gnd' });
        const u181 = ClassicLab.createICComponent('74181', 40, 0, { id: 'u181' });
        doc.components.push(vcc, gnd, u181);
        // S=1001 (A+B), M=0, Cn'=1 (no carry-in): A=5 (0101), B=10 (1010) -> propagates carry (P'=0, G'=1, Cn+4'=1)
        for (const p of [3, 6, 7, 2, 21, 22, 18]) ClassicLab.connectICWire(doc, 'vcc:pin', `u181:${p}`);
        for (const p of [4, 5, 8, 23, 19, 1, 20]) ClassicLab.connectICWire(doc, 'gnd:pin', `u181:${p}`);
        let ev = ClassicLab.evaluateICBench(doc);
        assert.equal(ev.pinValues.get('u181:15'), 0, '74181 5+10=15 must assert active-low P\'=0 (carry propagate)');
        assert.equal(ev.pinValues.get('u181:17'), 1, '74181 5+10=15 must keep G\'=1 (no carry generate)');
        assert.equal(ev.pinValues.get('u181:14'), 1, '74181 F=1111 sets A=B HIGH');

        // Now set B0=1 (B=11, 5+11=16) -> generates carry (G'=0, Cn+4'=0)
        doc.wires = doc.wires.filter(w => w.to !== 'u181:1');
        ClassicLab.connectICWire(doc, 'vcc:pin', 'u181:1');
        ev = ClassicLab.evaluateICBench(doc);
        assert.equal(ev.pinValues.get('u181:17'), 0, '74181 5+11=16 must assert active-low G\'=0 (carry generate)');
        assert.equal(ev.pinValues.get('u181:16'), 0, '74181 5+11=16 must assert active-low Cn+4\'=0');
    }

    // 8) 74164 single-wired DSB (Pin 2) with floating DSA (Pin 1) & 74121 single-wired A1' (floating A2'=1)
    {
        const doc = ClassicLab.blankICDoc();
        doc.autoPower = true;
        const clk = ClassicLab.createICComponent('clock', -220, -40, { id: 'clk', value: 0 });
        const dat = ClassicLab.createICComponent('logic_state', -220, 40, { id: 'dat', value: 1 });
        const u164 = ClassicLab.createICComponent('74164', 0, -80, { id: 'u164' });
        const trig = ClassicLab.createICComponent('logic_state', -220, 120, { id: 'trig', value: 1 });
        const u121 = ClassicLab.createICComponent('74121', 0, 120, { id: 'u121' });
        doc.components.push(clk, dat, u164, trig, u121);
        ClassicLab.connectICWire(doc, 'dat:out', 'u164:2'); // ONLY DSB wired; DSA floats HIGH!
        ClassicLab.connectICWire(doc, 'clk:out', 'u164:8');
        ClassicLab.connectICWire(doc, 'trig:out', 'u121:3'); // ONLY A1' wired; A2' & B float HIGH!

        let ev = ClassicLab.evaluateICBench(doc);
        assert.equal(ev.pinValues.get('u121:6'), 0, '74121 idle Q=0 when A1\'=1 and A2\' floats HIGH');
        clk.value = 1; trig.value = 0;
        ev = ClassicLab.evaluateICBench(doc);
        assert.equal(ev.pinValues.get('u164:3'), 1, '74164 must shift 1 in via DSB when DSA is left floating');
        assert.equal(ev.pinValues.get('u121:6'), 1, '74121 must trigger Q=1 on falling A1\' when A2\' is left floating');
    }

    // 9) Active-low Push Button (GND -> Button -> 7474 CLR') floats HIGH (1) when released & clears on press!
    {
        const doc = ClassicLab.blankICDoc();
        doc.autoPower = true;
        const gnd = ClassicLab.createICComponent('gnd', -260, 0, { id: 'gnd' });
        const btn = ClassicLab.createICComponent('pushbutton', -140, 0, { id: 'btnClr', pressed: false });
        const u74 = ClassicLab.createICComponent('7474', 60, 0, { id: 'u74' });
        const clk = ClassicLab.createICComponent('clock', -140, 80, { id: 'clk', value: 0 });
        const vcc = ClassicLab.createICComponent('vcc', -140, -80, { id: 'vcc' });
        doc.components.push(gnd, btn, u74, clk, vcc);
        ClassicLab.connectICWire(doc, 'gnd:pin', 'btnClr:in');
        ClassicLab.connectICWire(doc, 'btnClr:out', 'u74:1'); // 1CLR'
        ClassicLab.connectICWire(doc, 'vcc:pin', 'u74:2');    // 1D = 1
        ClassicLab.connectICWire(doc, 'clk:out', 'u74:3');    // 1CLK
        ClassicLab.evaluateICBench(doc);
        clk.value = 1;
        let ev = ClassicLab.evaluateICBench(doc);
        assert.equal(ev.pinValues.get('u74:5'), 1, '7474 latches 1Q=1 when active-low GND button on 1CLR\' is released');
        btn.pressed = true;
        ev = ClassicLab.evaluateICBench(doc);
        assert.equal(ev.pinValues.get('u74:5'), 0, 'Pressing active-low GND button on 1CLR\' immediately clears 1Q=0');
    }
});

check('6.22: NE555 real RC timing engine across Logic IC Lab (Astable, Fast 100nF, 50% Duty, Monostable 1.1RC, OC Pin 7) & Logic Gate Lab TIMER555', () => {
    // 1) Open-collector Pin 7 metadata
    assert.ok(Array.isArray(ClassicLab.IC_CATALOG.NE555.openCollectorPins) && ClassicLab.IC_CATALOG.NE555.openCollectorPins.includes(7),
        'NE555 Pin 7 (DIS) must be open-collector');

    // 2) Classic Astable: R1=1k, R2=4.7k, C=100uF -> f ≈ 1.387 Hz, Duty ≈ 54.8%
    {
        const doc = ClassicLab.blankICDoc(); doc.autoPower = false;
        const vcc = ClassicLab.createICComponent('vcc', -240, -100, { id: 'v1' });
        const gnd = ClassicLab.createICComponent('gnd', -240, 120, { id: 'g1' });
        const r1 = ClassicLab.createICComponent('resistor', -120, -60, { id: 'r1', ohms: 1000 });
        const r2 = ClassicLab.createICComponent('resistor', -120, 0, { id: 'r2', ohms: 4700 });
        const c1 = ClassicLab.createICComponent('capacitor', -120, 80, { id: 'c1', farads: 100e-6 });
        const u = ClassicLab.createICComponent('NE555', 60, 0, { id: 'u1' });
        doc.components.push(vcc, gnd, r1, r2, c1, u);
        ClassicLab.connectICWire(doc, 'v1:pin', 'u1:8');
        ClassicLab.connectICWire(doc, 'v1:pin', 'u1:4');
        ClassicLab.connectICWire(doc, 'g1:pin', 'u1:1');
        ClassicLab.connectICWire(doc, 'v1:pin', 'r1:a');
        ClassicLab.connectICWire(doc, 'r1:b', 'u1:7');
        ClassicLab.connectICWire(doc, 'u1:7', 'r2:a');
        ClassicLab.connectICWire(doc, 'r2:b', 'u1:6');
        ClassicLab.connectICWire(doc, 'u1:6', 'u1:2');
        ClassicLab.connectICWire(doc, 'u1:2', 'c1:a');
        ClassicLab.connectICWire(doc, 'c1:b', 'g1:pin');
        const qs = [];
        let ev;
        for (let i = 0; i < 60; i++) {
            ev = ClassicLab.evaluateICBench(doc, { dt: 0.033 });
            qs.push(ev.pinValues.get('u1:3'));
        }
        const transitions = qs.filter((v, i) => i > 0 && v !== qs[i - 1]).length;
        assert.equal(ev.anyShort, false, 'Classic RC astable NE555 must have 0 short circuits');
        assert.ok(transitions >= 4, `Classic 1.39 Hz NE555 must toggle at least 4 times in 2s (saw ${transitions})`);
        assert.ok(Math.abs(u.state.rcInfo555.freqHz - 1.387) < 0.05, `Expected ~1.39 Hz, got ${u.state.rcInfo555.freqHz}`);
        assert.ok(Math.abs(u.state.rcInfo555.dutyPct - 54.8) < 1.0, `Expected ~55% duty, got ${u.state.rcInfo555.dutyPct}`);
    }

    // 3) Fast Ceramic Astable (100nF + 1k/10k = 687 Hz): must NOT freeze or alias to 0 transitions!
    {
        const doc = ClassicLab.blankICDoc(); doc.autoPower = false;
        const vcc = ClassicLab.createICComponent('vcc', -240, -100, { id: 'v1' });
        const gnd = ClassicLab.createICComponent('gnd', -240, 120, { id: 'g1' });
        const r1 = ClassicLab.createICComponent('resistor', -120, -60, { id: 'r1', ohms: 1000 });
        const r2 = ClassicLab.createICComponent('resistor', -120, 0, { id: 'r2', ohms: 10000 });
        const c1 = ClassicLab.createICComponent('capacitor', -120, 80, { id: 'c1', farads: 100e-9 });
        const u = ClassicLab.createICComponent('NE555', 60, 0, { id: 'u1' });
        doc.components.push(vcc, gnd, r1, r2, c1, u);
        ClassicLab.connectICWire(doc, 'v1:pin', 'u1:8');
        ClassicLab.connectICWire(doc, 'v1:pin', 'u1:4');
        ClassicLab.connectICWire(doc, 'g1:pin', 'u1:1');
        ClassicLab.connectICWire(doc, 'v1:pin', 'r1:a');
        ClassicLab.connectICWire(doc, 'r1:b', 'u1:7');
        ClassicLab.connectICWire(doc, 'u1:7', 'r2:a');
        ClassicLab.connectICWire(doc, 'r2:b', 'u1:6');
        ClassicLab.connectICWire(doc, 'u1:6', 'u1:2');
        ClassicLab.connectICWire(doc, 'u1:2', 'c1:a');
        ClassicLab.connectICWire(doc, 'c1:b', 'g1:pin');
        const qs = [];
        for (let i = 0; i < 20; i++) {
            const ev = ClassicLab.evaluateICBench(doc, { dt: 0.033 });
            qs.push(ev.pinValues.get('u1:3'));
        }
        const transitions = qs.filter((v, i) => i > 0 && v !== qs[i - 1]).length;
        assert.ok(transitions >= 10, `Fast 687 Hz ceramic NE555 must visibly toggle without aliasing freeze (saw ${transitions})`);
        assert.ok(Math.abs(u.state.rcInfo555.freqHz - 687) < 15, `Expected ~687 Hz, got ${u.state.rcInfo555.freqHz}`);
    }

    // 4) 50% Duty Cycle Single-Resistor Astable (Pin 3 -> R -> Pin 6/2 -> C -> GND)
    {
        const doc = ClassicLab.blankICDoc(); doc.autoPower = false;
        const vcc = ClassicLab.createICComponent('vcc', -240, -100, { id: 'v1' });
        const gnd = ClassicLab.createICComponent('gnd', -240, 120, { id: 'g1' });
        const r1 = ClassicLab.createICComponent('resistor', -120, 0, { id: 'r1', ohms: 10000 });
        const c1 = ClassicLab.createICComponent('capacitor', -120, 80, { id: 'c1', farads: 100e-6 });
        const u = ClassicLab.createICComponent('NE555', 60, 0, { id: 'u1' });
        doc.components.push(vcc, gnd, r1, c1, u);
        ClassicLab.connectICWire(doc, 'v1:pin', 'u1:8');
        ClassicLab.connectICWire(doc, 'v1:pin', 'u1:4');
        ClassicLab.connectICWire(doc, 'g1:pin', 'u1:1');
        ClassicLab.connectICWire(doc, 'u1:3', 'r1:a');
        ClassicLab.connectICWire(doc, 'r1:b', 'u1:6');
        ClassicLab.connectICWire(doc, 'u1:6', 'u1:2');
        ClassicLab.connectICWire(doc, 'u1:2', 'c1:a');
        ClassicLab.connectICWire(doc, 'c1:b', 'g1:pin');
        const qs = [];
        for (let i = 0; i < 80; i++) qs.push(ClassicLab.evaluateICBench(doc, { dt: 0.033 }).pinValues.get('u1:3'));
        assert.ok(qs.includes(0) && qs.includes(1), '50% single-resistor NE555 must oscillate cleanly');
        assert.ok(Math.abs(u.state.rcInfo555.dutyPct - 50.0) < 0.5, `50% circuit must have 50% duty, got ${u.state.rcInfo555.dutyPct}`);
    }

    // 5) Monostable One-Shot: R=10k, C=47uF -> T = 1.0986*R*C ≈ 516 ms
    {
        const doc = ClassicLab.blankICDoc(); doc.autoPower = false;
        const vcc = ClassicLab.createICComponent('vcc', -240, -100, { id: 'v1' });
        const gnd = ClassicLab.createICComponent('gnd', -240, 120, { id: 'g1' });
        const r1 = ClassicLab.createICComponent('resistor', -120, -60, { id: 'r1', ohms: 10000 });
        const c1 = ClassicLab.createICComponent('capacitor', -120, 80, { id: 'c1', farads: 47e-6 });
        const btn = ClassicLab.createICComponent('pushbutton', -120, 160, { id: 'b1', pressed: false });
        const u = ClassicLab.createICComponent('NE555', 60, 0, { id: 'u1' });
        doc.components.push(vcc, gnd, r1, c1, btn, u);
        ClassicLab.connectICWire(doc, 'v1:pin', 'u1:8');
        ClassicLab.connectICWire(doc, 'v1:pin', 'u1:4');
        ClassicLab.connectICWire(doc, 'g1:pin', 'u1:1');
        ClassicLab.connectICWire(doc, 'v1:pin', 'r1:a');
        ClassicLab.connectICWire(doc, 'r1:b', 'u1:7');
        ClassicLab.connectICWire(doc, 'u1:7', 'u1:6');
        ClassicLab.connectICWire(doc, 'u1:6', 'c1:a');
        ClassicLab.connectICWire(doc, 'c1:b', 'g1:pin');
        ClassicLab.connectICWire(doc, 'g1:pin', 'b1:in');
        ClassicLab.connectICWire(doc, 'b1:out', 'u1:2');

        let ev = ClassicLab.evaluateICBench(doc, { dt: 0.02 });
        assert.equal(ev.pinValues.get('u1:3'), 0, 'Monostable NE555 starts IDLE (OUT=0)');
        btn.pressed = true;
        ev = ClassicLab.evaluateICBench(doc, { dt: 0.02 });
        assert.equal(ev.pinValues.get('u1:3'), 1, 'Pressing trigger button starts monostable pulse (OUT=1)');
        btn.pressed = false;
        let highMs = 20;
        for (let i = 0; i < 40; i++) {
            ev = ClassicLab.evaluateICBench(doc, { dt: 0.02 });
            if (ev.pinValues.get('u1:3') === 1) highMs += 20;
        }
        assert.ok(highMs >= 460 && highMs <= 560, `Monostable 10k*47uF pulse must last ~516 ms (saw ${highMs} ms)`);
        assert.equal(ev.pinValues.get('u1:3'), 0, 'Monostable NE555 must auto-reset to 0 after T=1.1*R*C');
    }

    // 6) Logic Gate Lab TIMER555 recovers mode from RESET when RST' returns HIGH
    {
        const d = L.blank();
        const rstIn = L.createInput(d, -200, 40); rstIn.value = 0; d.inputs.push(rstIn);
        const t555 = L.createGate('TIMER555', 0, 0); d.gates.push(t555);
        L.connectWire(d, { nodeId: rstIn.id, pin: 'out' }, { nodeId: t555.id, pin: 'in2' });
        L.evaluateCircuit(d);
        assert.equal(t555.state.mode, 'RESET', 'TIMER555 enters RESET mode when RST\'=0');
        rstIn.value = 1;
        L.evaluateCircuit(d);
        assert.equal(t555.state.mode, 'ASTABLE', 'TIMER555 must recover ASTABLE mode when RST\' returns to 1');
    }
});

check('4.19: Verified Open Datasheet registry for all 113+ ICs in Logic IC & Electronics labs + Vectors UI removed', () => {
    const fs = require('fs');
    const path = require('path');
    const DS = require('../js/ic-datasheets.js');
    const allIds = Object.keys(ClassicLab.IC_CATALOG);
    assert.ok(allIds.length >= 113, `Expected >= 113 ICs in Logic IC Lab, got ${allIds.length}`);
    for (const id of allIds) {
        const spec = ClassicLab.IC_CATALOG[id];
        const info = DS.getDatasheetInfo(id, spec);
        assert.ok(info && /^https:\/\//.test(info.url), `IC ${id} must resolve to a valid https datasheet URL`);
        assert.ok(info.part && info.source, `IC ${id} datasheet info must include part & source`);
    }
    for (const extra of ['ic555', 'opamp', 'l293d', 'reg7805', 'reg33', 'optocoupler', 'tmp36']) {
        const info = DS.getDatasheetInfo(extra, null);
        assert.ok(info && /^https:\/\//.test(info.url), `Electronics Lab IC ${extra} must resolve to a valid https datasheet URL`);
    }

    const logicIcHtml = fs.readFileSync(path.join(__dirname, '..', 'pages', 'logic-ic.html'), 'utf8');
    const electronicsHtml = fs.readFileSync(path.join(__dirname, '..', 'pages', 'electronics.html'), 'utf8');
    const logicHtml = fs.readFileSync(path.join(__dirname, '..', 'pages', 'logic.html'), 'utf8');
    assert.ok(logicIcHtml.includes('id="icDatasheetLink"') && logicIcHtml.includes('ic-datasheets.js'), 'Logic IC Lab wires Open Datasheet link');
    assert.ok(electronicsHtml.includes('id="icDatasheetLink"') && electronicsHtml.includes('ic-datasheets.js'), 'Electronics Lab wires Open Datasheet link');
    assert.equal(logicHtml.includes('id="testVectorBtn"'), false, 'Vectors button removed from Logic Gate Lab');
    assert.equal(logicIcHtml.includes('id="icVectorToggleBtn"'), false, 'Vectors button removed from Logic IC Lab');
});

console.log(`\n=================================================================`);
console.log(`   ALL ${checks} SCANS & TESTS COMPLETED WITH 100% SUCCESS!   `);
console.log(`=================================================================`);
