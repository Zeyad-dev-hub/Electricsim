(function (root) {
    'use strict';
    const L = typeof module !== 'undefined' && module.exports
        ? require('./logic-model.js')
        : (root.LogicLab || (root.LogicLab = {}));

    function makeBasicAndOr() {
        // Simple 2-gate circuit: Y0 = (A · B) + C
        const doc = L.blank();
        const inA = L.createInput(doc, -240, -72, 'A', 1);
        const inB = L.createInput(doc, -240, 0, 'B', 1);
        const inC = L.createInput(doc, -240, 72, 'C', 0);
        doc.inputs.push(inA, inB, inC);

        const and1 = L.createGate('AND', -48, -48, 2);
        const or1 = L.createGate('OR', 120, 24, 2);
        doc.gates.push(and1, or1);

        const outF = L.createOutput(doc, 288, 24, 'Y0');
        doc.outputs.push(outF);

        L.connectWire(doc, { nodeId: inA.id, pin: 'out' }, { nodeId: and1.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: inB.id, pin: 'out' }, { nodeId: and1.id, pin: 'in1' });
        L.connectWire(doc, { nodeId: and1.id, pin: 'out' }, { nodeId: or1.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: inC.id, pin: 'out' }, { nodeId: or1.id, pin: 'in1' });
        L.connectWire(doc, { nodeId: or1.id, pin: 'out' }, { nodeId: outF.id, pin: 'in0' });
        return doc;
    }

    function makeSimplifyDemo() {
        // F = (A · B) + (A · B') + (A · C)  ==> simplifies to F = A
        const doc = L.blank();
        const inA = L.createInput(doc, -288, -96, 'A', 1);
        const inB = L.createInput(doc, -288, 0, 'B', 0);
        const inC = L.createInput(doc, -288, 96, 'C', 1);
        doc.inputs.push(inA, inB, inC);

        const notB = L.createGate('NOT', -144, 24, 1);
        const and1 = L.createGate('AND', 24, -96, 2);
        const and2 = L.createGate('AND', 24, 0, 2);
        const and3 = L.createGate('AND', 24, 96, 2);
        const orOut = L.createGate('OR', 192, 0, 3);
        doc.gates.push(notB, and1, and2, and3, orOut);

        const outF = L.createOutput(doc, 336, 0, 'F');
        doc.outputs.push(outF);

        L.connectWire(doc, { nodeId: inB.id, pin: 'out' }, { nodeId: notB.id, pin: 'in0' });

        L.connectWire(doc, { nodeId: inA.id, pin: 'out' }, { nodeId: and1.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: inB.id, pin: 'out' }, { nodeId: and1.id, pin: 'in1' });

        L.connectWire(doc, { nodeId: inA.id, pin: 'out' }, { nodeId: and2.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: notB.id, pin: 'out' }, { nodeId: and2.id, pin: 'in1' });

        L.connectWire(doc, { nodeId: inA.id, pin: 'out' }, { nodeId: and3.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: inC.id, pin: 'out' }, { nodeId: and3.id, pin: 'in1' });

        L.connectWire(doc, { nodeId: and1.id, pin: 'out' }, { nodeId: orOut.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: and2.id, pin: 'out' }, { nodeId: orOut.id, pin: 'in1' });
        L.connectWire(doc, { nodeId: and3.id, pin: 'out' }, { nodeId: orOut.id, pin: 'in2' });

        L.connectWire(doc, { nodeId: orOut.id, pin: 'out' }, { nodeId: outF.id, pin: 'in0' });
        return doc;
    }

    function makeDeMorgan() {
        // F = (A · B)' via NAND,  G = A' + B' via NOT + NOT + OR
        const doc = L.blank();
        const inA = L.createInput(doc, -264, -72, 'A', 1);
        const inB = L.createInput(doc, -264, 72, 'B', 0);
        doc.inputs.push(inA, inB);

        const nand1 = L.createGate('NAND', 24, -96, 2);
        const notA = L.createGate('NOT', -96, 24, 1);
        const notB = L.createGate('NOT', -96, 120, 1);
        const or1 = L.createGate('OR', 96, 72, 2);
        doc.gates.push(nand1, notA, notB, or1);

        const outF = L.createOutput(doc, 264, -96, 'F');
        const outG = L.createOutput(doc, 264, 72, 'G');
        doc.outputs.push(outF, outG);

        L.connectWire(doc, { nodeId: inA.id, pin: 'out' }, { nodeId: nand1.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: inB.id, pin: 'out' }, { nodeId: nand1.id, pin: 'in1' });
        L.connectWire(doc, { nodeId: nand1.id, pin: 'out' }, { nodeId: outF.id, pin: 'in0' });

        L.connectWire(doc, { nodeId: inA.id, pin: 'out' }, { nodeId: notA.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: inB.id, pin: 'out' }, { nodeId: notB.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: notA.id, pin: 'out' }, { nodeId: or1.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: notB.id, pin: 'out' }, { nodeId: or1.id, pin: 'in1' });
        L.connectWire(doc, { nodeId: or1.id, pin: 'out' }, { nodeId: outG.id, pin: 'in0' });
        return doc;
    }

    function makeXorFromNand() {
        // Classic 4-NAND XOR: F = A ⊕ B
        const doc = L.blank();
        const inA = L.createInput(doc, -288, -72, 'A', 1);
        const inB = L.createInput(doc, -288, 72, 'B', 0);
        doc.inputs.push(inA, inB);

        const n1 = L.createGate('NAND', -120, 0, 2);
        const n2 = L.createGate('NAND', 48, -72, 2);
        const n3 = L.createGate('NAND', 48, 72, 2);
        const n4 = L.createGate('NAND', 216, 0, 2);
        doc.gates.push(n1, n2, n3, n4);

        const outF = L.createOutput(doc, 360, 0, 'F');
        doc.outputs.push(outF);

        L.connectWire(doc, { nodeId: inA.id, pin: 'out' }, { nodeId: n1.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: inB.id, pin: 'out' }, { nodeId: n1.id, pin: 'in1' });

        L.connectWire(doc, { nodeId: inA.id, pin: 'out' }, { nodeId: n2.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: n1.id, pin: 'out' }, { nodeId: n2.id, pin: 'in1' });

        L.connectWire(doc, { nodeId: n1.id, pin: 'out' }, { nodeId: n3.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: inB.id, pin: 'out' }, { nodeId: n3.id, pin: 'in1' });

        L.connectWire(doc, { nodeId: n2.id, pin: 'out' }, { nodeId: n4.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: n3.id, pin: 'out' }, { nodeId: n4.id, pin: 'in1' });

        L.connectWire(doc, { nodeId: n4.id, pin: 'out' }, { nodeId: outF.id, pin: 'in0' });
        return doc;
    }

    function makeHalfAdder() {
        // F = Carry (A · B, MSB), G = Sum (A ⊕ B, LSB) -> Truth table F G reads 00, 01, 01, 10
        const doc = L.blank();
        const inA = L.createInput(doc, -216, -72, 'A', 1);
        const inB = L.createInput(doc, -216, 72, 'B', 1);
        doc.inputs.push(inA, inB);

        const andCarry = L.createGate('AND', 24, -72, 2);
        const xorSum = L.createGate('XOR', 24, 72, 2);
        doc.gates.push(andCarry, xorSum);

        const outCarry = L.createOutput(doc, 216, -72, 'F');
        const outSum = L.createOutput(doc, 216, 72, 'G');
        doc.outputs.push(outCarry, outSum);

        L.connectWire(doc, { nodeId: inA.id, pin: 'out' }, { nodeId: andCarry.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: inB.id, pin: 'out' }, { nodeId: andCarry.id, pin: 'in1' });
        L.connectWire(doc, { nodeId: andCarry.id, pin: 'out' }, { nodeId: outCarry.id, pin: 'in0' });

        L.connectWire(doc, { nodeId: inA.id, pin: 'out' }, { nodeId: xorSum.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: inB.id, pin: 'out' }, { nodeId: xorSum.id, pin: 'in1' });
        L.connectWire(doc, { nodeId: xorSum.id, pin: 'out' }, { nodeId: outSum.id, pin: 'in0' });
        return doc;
    }

    function makeFullAdder() {
        // Inputs A, B, C (Carry-In). Outputs F = Carry-Out (MSB), G = Sum (LSB)
        const doc = L.blank();
        const inA = L.createInput(doc, -312, -96, 'A', 1);
        const inB = L.createInput(doc, -312, 0, 'B', 1);
        const inC = L.createInput(doc, -312, 96, 'C', 0);
        doc.inputs.push(inA, inB, inC);

        const xor1 = L.createGate('XOR', -120, -72, 2);
        const xor2 = L.createGate('XOR', 96, 72, 2);
        const and1 = L.createGate('AND', 96, -24, 2);
        const and2 = L.createGate('AND', -72, 96, 2);
        const orCarry = L.createGate('OR', 240, -72, 2);
        doc.gates.push(xor1, xor2, and1, and2, orCarry);

        const outCarry = L.createOutput(doc, 384, -72, 'F');
        const outSum = L.createOutput(doc, 384, 72, 'G');
        doc.outputs.push(outCarry, outSum);

        L.connectWire(doc, { nodeId: inA.id, pin: 'out' }, { nodeId: xor1.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: inB.id, pin: 'out' }, { nodeId: xor1.id, pin: 'in1' });

        L.connectWire(doc, { nodeId: xor1.id, pin: 'out' }, { nodeId: xor2.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: inC.id, pin: 'out' }, { nodeId: xor2.id, pin: 'in1' });
        L.connectWire(doc, { nodeId: xor2.id, pin: 'out' }, { nodeId: outSum.id, pin: 'in0' });

        L.connectWire(doc, { nodeId: xor1.id, pin: 'out' }, { nodeId: and1.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: inC.id, pin: 'out' }, { nodeId: and1.id, pin: 'in1' });

        L.connectWire(doc, { nodeId: inA.id, pin: 'out' }, { nodeId: and2.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: inB.id, pin: 'out' }, { nodeId: and2.id, pin: 'in1' });

        L.connectWire(doc, { nodeId: and1.id, pin: 'out' }, { nodeId: orCarry.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: and2.id, pin: 'out' }, { nodeId: orCarry.id, pin: 'in1' });
        L.connectWire(doc, { nodeId: orCarry.id, pin: 'out' }, { nodeId: outCarry.id, pin: 'in0' });
        return doc;
    }

    function makeMux2to1() {
        // 2:1 Multiplexer: A = D0, B = D1, C = Select => F = A·C' + B·C
        const doc = L.blank();
        const inA = L.createInput(doc, -288, -96, 'A', 1);
        const inB = L.createInput(doc, -288, 0, 'B', 0);
        const inC = L.createInput(doc, -288, 96, 'C', 0);
        doc.inputs.push(inA, inB, inC);

        const notS = L.createGate('NOT', -120, 48, 1);
        const and0 = L.createGate('AND', 48, -48, 2);
        const and1 = L.createGate('AND', 48, 72, 2);
        const orOut = L.createGate('OR', 216, 0, 2);
        doc.gates.push(notS, and0, and1, orOut);

        const outF = L.createOutput(doc, 360, 0, 'F');
        doc.outputs.push(outF);

        L.connectWire(doc, { nodeId: inC.id, pin: 'out' }, { nodeId: notS.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: inA.id, pin: 'out' }, { nodeId: and0.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: notS.id, pin: 'out' }, { nodeId: and0.id, pin: 'in1' });

        L.connectWire(doc, { nodeId: inB.id, pin: 'out' }, { nodeId: and1.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: inC.id, pin: 'out' }, { nodeId: and1.id, pin: 'in1' });

        L.connectWire(doc, { nodeId: and0.id, pin: 'out' }, { nodeId: orOut.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: and1.id, pin: 'out' }, { nodeId: orOut.id, pin: 'in1' });
        L.connectWire(doc, { nodeId: orOut.id, pin: 'out' }, { nodeId: outF.id, pin: 'in0' });
        return doc;
    }

    function makeMajorityVoter() {
        // 3-input majority voter built in canonical 4-minterm form (simplifies to A·B + A·C + B·C)
        const doc = L.blank();
        const inA = L.createInput(doc, -312, -96, 'A', 1);
        const inB = L.createInput(doc, -312, 0, 'B', 1);
        const inC = L.createInput(doc, -312, 96, 'C', 0);
        doc.inputs.push(inA, inB, inC);

        const notA = L.createGate('NOT', -168, -96, 1);
        const notB = L.createGate('NOT', -168, 0, 1);
        const notC = L.createGate('NOT', -168, 96, 1);

        const m3 = L.createGate('AND', 24, -120, 3); // A'·B·C
        const m5 = L.createGate('AND', 24, -40, 3);  // A·B'·C
        const m6 = L.createGate('AND', 24, 40, 3);   // A·B·C'
        const m7 = L.createGate('AND', 24, 120, 3);  // A·B·C
        const orOut = L.createGate('OR', 216, 0, 4);
        doc.gates.push(notA, notB, notC, m3, m5, m6, m7, orOut);

        const outF = L.createOutput(doc, 360, 0, 'F');
        doc.outputs.push(outF);

        L.connectWire(doc, { nodeId: inA.id, pin: 'out' }, { nodeId: notA.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: inB.id, pin: 'out' }, { nodeId: notB.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: inC.id, pin: 'out' }, { nodeId: notC.id, pin: 'in0' });

        L.connectWire(doc, { nodeId: notA.id, pin: 'out' }, { nodeId: m3.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: inB.id, pin: 'out' }, { nodeId: m3.id, pin: 'in1' });
        L.connectWire(doc, { nodeId: inC.id, pin: 'out' }, { nodeId: m3.id, pin: 'in2' });

        L.connectWire(doc, { nodeId: inA.id, pin: 'out' }, { nodeId: m5.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: notB.id, pin: 'out' }, { nodeId: m5.id, pin: 'in1' });
        L.connectWire(doc, { nodeId: inC.id, pin: 'out' }, { nodeId: m5.id, pin: 'in2' });

        L.connectWire(doc, { nodeId: inA.id, pin: 'out' }, { nodeId: m6.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: inB.id, pin: 'out' }, { nodeId: m6.id, pin: 'in1' });
        L.connectWire(doc, { nodeId: notC.id, pin: 'out' }, { nodeId: m6.id, pin: 'in2' });

        L.connectWire(doc, { nodeId: inA.id, pin: 'out' }, { nodeId: m7.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: inB.id, pin: 'out' }, { nodeId: m7.id, pin: 'in1' });
        L.connectWire(doc, { nodeId: inC.id, pin: 'out' }, { nodeId: m7.id, pin: 'in2' });

        L.connectWire(doc, { nodeId: m3.id, pin: 'out' }, { nodeId: orOut.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: m5.id, pin: 'out' }, { nodeId: orOut.id, pin: 'in1' });
        L.connectWire(doc, { nodeId: m6.id, pin: 'out' }, { nodeId: orOut.id, pin: 'in2' });
        L.connectWire(doc, { nodeId: m7.id, pin: 'out' }, { nodeId: orOut.id, pin: 'in3' });
        L.connectWire(doc, { nodeId: orOut.id, pin: 'out' }, { nodeId: outF.id, pin: 'in0' });
        return doc;
    }

    function makeRippleAdder2Bit() {
        const doc = L.blank();
        const inA0 = L.createInput(doc, -264, -120, 'A', 1);
        doc.inputs.push(inA0);
        const inB0 = L.createInput(doc, -264, -48, 'B', 1);
        doc.inputs.push(inB0);
        const inA1 = L.createInput(doc, -264, 48, 'C', 1);
        doc.inputs.push(inA1);
        const inB1 = L.createInput(doc, -264, 120, 'D', 0);
        doc.inputs.push(inB1);

        const ha = L.createGate('HA', -48, -84);
        const fa = L.createGate('FA', 96, 72);
        doc.gates.push(ha, fa);

        const outS0 = L.createOutput(doc, 264, -96, 'F');
        doc.outputs.push(outS0);
        const outS1 = L.createOutput(doc, 264, 48, 'G');
        doc.outputs.push(outS1);
        const outCout = L.createOutput(doc, 264, 120, 'H');
        doc.outputs.push(outCout);

        L.connectWire(doc, { nodeId: inA0.id, pin: 'out' }, { nodeId: ha.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: inB0.id, pin: 'out' }, { nodeId: ha.id, pin: 'in1' });
        L.connectWire(doc, { nodeId: ha.id, pin: 'out' }, { nodeId: outS0.id, pin: 'in0' });

        L.connectWire(doc, { nodeId: inA1.id, pin: 'out' }, { nodeId: fa.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: inB1.id, pin: 'out' }, { nodeId: fa.id, pin: 'in1' });
        L.connectWire(doc, { nodeId: ha.id, pin: 'out1' }, { nodeId: fa.id, pin: 'in2' });

        L.connectWire(doc, { nodeId: fa.id, pin: 'out' }, { nodeId: outS1.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: fa.id, pin: 'out1' }, { nodeId: outCout.id, pin: 'in0' });
        return doc;
    }

    function makePriorityEncoder() {
        const doc = L.blank();
        const d0 = L.createInput(doc, -240, -108, 'A', 1);
        doc.inputs.push(d0);
        const d1 = L.createInput(doc, -240, -36, 'B', 0);
        doc.inputs.push(d1);
        const d2 = L.createInput(doc, -240, 36, 'C', 1);
        doc.inputs.push(d2);
        const d3 = L.createInput(doc, -240, 108, 'D', 0);
        doc.inputs.push(d3);

        const enc = L.createGate('ENC42', 0, 0);
        doc.gates.push(enc);

        const y1 = L.createOutput(doc, 240, -72, 'F');
        doc.outputs.push(y1);
        const y0 = L.createOutput(doc, 240, 0, 'G');
        doc.outputs.push(y0);
        const valid = L.createOutput(doc, 240, 72, 'H');
        doc.outputs.push(valid);

        L.connectWire(doc, { nodeId: d0.id, pin: 'out' }, { nodeId: enc.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: d1.id, pin: 'out' }, { nodeId: enc.id, pin: 'in1' });
        L.connectWire(doc, { nodeId: d2.id, pin: 'out' }, { nodeId: enc.id, pin: 'in2' });
        L.connectWire(doc, { nodeId: d3.id, pin: 'out' }, { nodeId: enc.id, pin: 'in3' });

        L.connectWire(doc, { nodeId: enc.id, pin: 'out' }, { nodeId: y1.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: enc.id, pin: 'out1' }, { nodeId: y0.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: enc.id, pin: 'out2' }, { nodeId: valid.id, pin: 'in0' });
        return doc;
    }

    function makeMux4Router() {
        const doc = L.blank();
        const d0 = L.createInput(doc, -264, -144, 'A', 0);
        doc.inputs.push(d0);
        const d1 = L.createInput(doc, -264, -96, 'B', 1);
        doc.inputs.push(d1);
        const d2 = L.createInput(doc, -264, -48, 'C', 0);
        doc.inputs.push(d2);
        const d3 = L.createInput(doc, -264, 0, 'D', 1);
        doc.inputs.push(d3);
        const s1 = L.createInput(doc, -264, 72, 'E', 0);
        doc.inputs.push(s1);
        const s0 = L.createInput(doc, -264, 120, 'F', 1);
        doc.inputs.push(s0);

        const mux = L.createGate('MUX4', 0, 0);
        doc.gates.push(mux);
        const outY = L.createOutput(doc, 240, 0, 'Y0');
        doc.outputs.push(outY);

        L.connectWire(doc, { nodeId: d0.id, pin: 'out' }, { nodeId: mux.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: d1.id, pin: 'out' }, { nodeId: mux.id, pin: 'in1' });
        L.connectWire(doc, { nodeId: d2.id, pin: 'out' }, { nodeId: mux.id, pin: 'in2' });
        L.connectWire(doc, { nodeId: d3.id, pin: 'out' }, { nodeId: mux.id, pin: 'in3' });
        L.connectWire(doc, { nodeId: s1.id, pin: 'out' }, { nodeId: mux.id, pin: 'in4' });
        L.connectWire(doc, { nodeId: s0.id, pin: 'out' }, { nodeId: mux.id, pin: 'in5' });
        L.connectWire(doc, { nodeId: mux.id, pin: 'out' }, { nodeId: outY.id, pin: 'in0' });
        return doc;
    }

    function makeLatchesDemo() {
        const doc = L.blank();
        const inS = L.createInput(doc, -240, -108, 'A', 1);
        doc.inputs.push(inS);
        const inR = L.createInput(doc, -240, -48, 'B', 0);
        doc.inputs.push(inR);
        const inD = L.createInput(doc, -240, 48, 'C', 1);
        doc.inputs.push(inD);
        const inEN = L.createInput(doc, -240, 108, 'D', 1);
        doc.inputs.push(inEN);

        const sr = L.createGate('SR_LATCH', 0, -78);
        const dl = L.createGate('D_LATCH', 0, 78);
        doc.gates.push(sr, dl);

        const outQ1 = L.createOutput(doc, 240, -108, 'F');
        doc.outputs.push(outQ1);
        const outQB1 = L.createOutput(doc, 240, -48, 'G');
        doc.outputs.push(outQB1);
        const outQ2 = L.createOutput(doc, 240, 48, 'H');
        doc.outputs.push(outQ2);
        const outQB2 = L.createOutput(doc, 240, 108, 'Y');
        doc.outputs.push(outQB2);

        L.connectWire(doc, { nodeId: inS.id, pin: 'out' }, { nodeId: sr.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: inR.id, pin: 'out' }, { nodeId: sr.id, pin: 'in1' });
        L.connectWire(doc, { nodeId: sr.id, pin: 'out' }, { nodeId: outQ1.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: sr.id, pin: 'out1' }, { nodeId: outQB1.id, pin: 'in0' });

        L.connectWire(doc, { nodeId: inD.id, pin: 'out' }, { nodeId: dl.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: inEN.id, pin: 'out' }, { nodeId: dl.id, pin: 'in1' });
        L.connectWire(doc, { nodeId: dl.id, pin: 'out' }, { nodeId: outQ2.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: dl.id, pin: 'out1' }, { nodeId: outQB2.id, pin: 'in0' });
        return doc;
    }

    function makeJkToggleDivider() {
        const doc = L.blank();
        const clk = L.createGate('CLOCK', -264, 0);
        const hi = L.createConst(1, -264, -96);
        const jk = L.createGate('JK_FF', -72, 0);
        const tff = L.createGate('T_FF', 120, 0);
        const out1 = L.createOutput(doc, 288, -72, 'F');
        const out2 = L.createOutput(doc, 288, 24, 'G');
        doc.gates.push(clk, jk, tff);
        doc.consts.push(hi);
        doc.outputs.push(out1, out2);

        L.connectWire(doc, { nodeId: hi.id, pin: 'out' },  { nodeId: jk.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: clk.id, pin: 'out' }, { nodeId: jk.id, pin: 'in1' });
        L.connectWire(doc, { nodeId: hi.id, pin: 'out' },  { nodeId: jk.id, pin: 'in2' });
        L.connectWire(doc, { nodeId: hi.id, pin: 'out' },  { nodeId: tff.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: jk.id, pin: 'out' },  { nodeId: tff.id, pin: 'in1' });
        L.connectWire(doc, { nodeId: jk.id, pin: 'out' },  { nodeId: out1.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: tff.id, pin: 'out' }, { nodeId: out2.id, pin: 'in0' });
        return doc;
    }

    function makeCounter4Bit() {
        const doc = L.blank();
        const clk = L.createGate('CLOCK', -216, -48);
        const inpEn = L.createInput(doc, -216, 24, 'A', 1);
        const inpUp = L.createInput(doc, -216, 84, 'B', 1);
        const cnt = L.createGate('CNT4', 0, 0);
        const o0 = L.createOutput(doc, 216, -72, 'F');
        const o1 = L.createOutput(doc, 216, -24, 'G');
        const o2 = L.createOutput(doc, 216, 24, 'H');
        const o3 = L.createOutput(doc, 216, 72, 'Y');
        doc.inputs.push(inpEn, inpUp);
        doc.gates.push(clk, cnt);
        doc.outputs.push(o0, o1, o2, o3);

        L.connectWire(doc, { nodeId: clk.id, pin: 'out' },   { nodeId: cnt.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: inpEn.id, pin: 'out' }, { nodeId: cnt.id, pin: 'in1' });
        L.connectWire(doc, { nodeId: inpUp.id, pin: 'out' }, { nodeId: cnt.id, pin: 'in2' });
        L.connectWire(doc, { nodeId: cnt.id, pin: 'out' },   { nodeId: o0.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: cnt.id, pin: 'out1' },  { nodeId: o1.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: cnt.id, pin: 'out2' },  { nodeId: o2.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: cnt.id, pin: 'out3' },  { nodeId: o3.id, pin: 'in0' });
        return doc;
    }

    function makeShiftRegister4() {
        const doc = L.blank();
        const si = L.createInput(doc, -216, -48, 'A', 1);
        const clk = L.createGate('CLOCK', -216, 24);
        const sreg = L.createGate('SREG4', 0, 0);
        const o0 = L.createOutput(doc, 216, -72, 'F');
        const o1 = L.createOutput(doc, 216, -24, 'G');
        const o2 = L.createOutput(doc, 216, 24, 'H');
        const o3 = L.createOutput(doc, 216, 72, 'Y');
        doc.inputs.push(si);
        doc.gates.push(clk, sreg);
        doc.outputs.push(o0, o1, o2, o3);

        L.connectWire(doc, { nodeId: si.id, pin: 'out' },    { nodeId: sreg.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: clk.id, pin: 'out' },   { nodeId: sreg.id, pin: 'in1' });
        L.connectWire(doc, { nodeId: sreg.id, pin: 'out' },  { nodeId: o0.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: sreg.id, pin: 'out1' }, { nodeId: o1.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: sreg.id, pin: 'out2' }, { nodeId: o2.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: sreg.id, pin: 'out3' }, { nodeId: o3.id, pin: 'in0' });
        return doc;
    }

    function makeDemux4Router() {
        const doc = L.blank();
        const dIn = L.createInput(doc, -216, 0, 'A', 1);
        const s1 = L.createInput(doc, -144, 144, 'B', 0);
        const s0 = L.createInput(doc, -48, 144, 'C', 1);
        const demux = L.createGate('DEMUX4', 0, 0);
        const o0 = L.createOutput(doc, 216, -72, 'F');
        const o1 = L.createOutput(doc, 216, -24, 'G');
        const o2 = L.createOutput(doc, 216, 24, 'H');
        const o3 = L.createOutput(doc, 216, 72, 'Y');
        doc.inputs.push(dIn, s1, s0);
        doc.gates.push(demux);
        doc.outputs.push(o0, o1, o2, o3);

        L.connectWire(doc, { nodeId: dIn.id, pin: 'out' },   { nodeId: demux.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: s1.id, pin: 'out' },    { nodeId: demux.id, pin: 'in1' });
        L.connectWire(doc, { nodeId: s0.id, pin: 'out' },    { nodeId: demux.id, pin: 'in2' });
        L.connectWire(doc, { nodeId: demux.id, pin: 'out' },  { nodeId: o0.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: demux.id, pin: 'out1' }, { nodeId: o1.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: demux.id, pin: 'out2' }, { nodeId: o2.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: demux.id, pin: 'out3' }, { nodeId: o3.id, pin: 'in0' });
        return doc;
    }

    function makeUniversalShiftReg() {
        const doc = L.blank();
        const sr = L.createInput(doc, -240, -24, 'A', 1);
        const sl = L.createInput(doc, -240, 24, 'B', 0);
        const clk = L.createGate('CLOCK', -240, 84);
        const s1 = L.createInput(doc, -144, 168, 'C', 0);
        const s0 = L.createInput(doc, -48, 168, 'D', 1);
        const usr = L.createGate('USR4', 0, 0);
        const o0 = L.createOutput(doc, 216, -72, 'F');
        const o1 = L.createOutput(doc, 216, -24, 'G');
        const o2 = L.createOutput(doc, 216, 24, 'H');
        const o3 = L.createOutput(doc, 216, 72, 'Y');
        doc.inputs.push(sr, sl, s1, s0);
        doc.gates.push(clk, usr);
        doc.outputs.push(o0, o1, o2, o3);

        L.connectWire(doc, { nodeId: sr.id, pin: 'out' },   { nodeId: usr.id, pin: 'in4' });
        L.connectWire(doc, { nodeId: sl.id, pin: 'out' },   { nodeId: usr.id, pin: 'in5' });
        L.connectWire(doc, { nodeId: clk.id, pin: 'out' },  { nodeId: usr.id, pin: 'in6' });
        L.connectWire(doc, { nodeId: s1.id, pin: 'out' },   { nodeId: usr.id, pin: 'in8' });
        L.connectWire(doc, { nodeId: s0.id, pin: 'out' },   { nodeId: usr.id, pin: 'in9' });
        L.connectWire(doc, { nodeId: usr.id, pin: 'out' },  { nodeId: o0.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: usr.id, pin: 'out1' }, { nodeId: o1.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: usr.id, pin: 'out2' }, { nodeId: o2.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: usr.id, pin: 'out3' }, { nodeId: o3.id, pin: 'in0' });
        return doc;
    }

    function makeTimer555Johnson() {
        const doc = L.blank();
        const t555 = L.createGate('TIMER555', -192, -24);
        const john = L.createGate('JOHN4', 24, 0);
        const o0 = L.createOutput(doc, 240, -72, 'F');
        const o1 = L.createOutput(doc, 240, -24, 'G');
        const o2 = L.createOutput(doc, 240, 24, 'H');
        const o3 = L.createOutput(doc, 240, 72, 'Y');
        doc.gates.push(t555, john);
        doc.outputs.push(o0, o1, o2, o3);

        L.connectWire(doc, { nodeId: t555.id, pin: 'out' },  { nodeId: john.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: john.id, pin: 'out' },  { nodeId: o0.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: john.id, pin: 'out1' }, { nodeId: o1.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: john.id, pin: 'out2' }, { nodeId: o2.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: john.id, pin: 'out3' }, { nodeId: o3.id, pin: 'in0' });
        return doc;
    }

    function makeBusAdder4Bit() {
        const doc = L.blank();
        const inA = L.createInput(doc, -240, -48, 'A', 5, { width: 4 });
        const inB = L.createInput(doc, -240, 48, 'B', 7, { width: 4 });
        const adder = L.createGate('ADDER_N', 0, 0, 3, 'ADD4', { width: 4 });
        const hex = L.createGate('HEX_DIGIT', 216, -24);
        const outS = L.createOutput(doc, 216, 72, 'F', { width: 4 });
        doc.inputs.push(inA, inB);
        doc.gates.push(adder, hex);
        doc.outputs.push(outS);

        L.connectWire(doc, { nodeId: inA.id, pin: 'out' }, { nodeId: adder.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: inB.id, pin: 'out' }, { nodeId: adder.id, pin: 'in1' });
        L.connectWire(doc, { nodeId: adder.id, pin: 'out' }, { nodeId: hex.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: adder.id, pin: 'out' }, { nodeId: outS.id, pin: 'in0' });
        return doc;
    }

    function makeSubcircuitDemo() {
        const doc = L.blank();
        const subDoc = makeHalfAdder();
        const subDef = L.createSubcircuitDef('HALF_ADD', subDoc);
        const inA = L.createInput(doc, -216, -48, 'A', 1);
        const inB = L.createInput(doc, -216, 48, 'B', 1);
        doc.inputs.push(inA, inB);
        const sub = L.addSubcircuitInstance(doc, subDef, 0, 0);
        doc.gates.push(sub);
        const outC = L.createOutput(doc, 216, -48, 'F');
        const outS = L.createOutput(doc, 216, 48, 'G');
        doc.outputs.push(outC, outS);

        L.connectWire(doc, { nodeId: inA.id, pin: 'out' }, { nodeId: sub.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: inB.id, pin: 'out' }, { nodeId: sub.id, pin: 'in1' });
        L.connectWire(doc, { nodeId: sub.id, pin: 'out' }, { nodeId: outC.id, pin: 'in0' });
        L.connectWire(doc, { nodeId: sub.id, pin: 'out1' }, { nodeId: outS.id, pin: 'in0' });
        return doc;
    }

    const PRESETS = {
        basicAndOr: {
            name: 'Basic AND / OR circuit · F = A·B + C',
            description: 'Simple 2-gate circuit: F is 1 when both A and B are 1, or when C is 1.',
            make: makeBasicAndOr
        },
        halfAdder: {
            name: 'Half adder · Carry (F) & Sum (G)',
            description: 'Adds two 1-bit inputs A and B to produce Carry F = A·B (MSB) and Sum G = A ⊕ B (LSB).',
            make: makeHalfAdder
        },
        fullAdder: {
            name: '1-Bit Full Adder · Carry-Out (F) & Sum (G)',
            description: 'Adds A, B, and Carry-In (C) using two XOR gates, two AND gates, and an OR gate.',
            make: makeFullAdder
        },
        rippleAdder2Bit: {
            name: '2-Bit Ripple Adder · HA + FA Blocks',
            description: 'Cascades a Half Adder block (HA) into a Full Adder block (FA) to add two 2-bit numbers.',
            make: makeRippleAdder2Bit
        },
        mux2to1: {
            name: '2-to-1 Multiplexer · F = A·C\' + B·C',
            description: 'Select input C routes either data input A (when C=0) or data input B (when C=1) to output F.',
            make: makeMux2to1
        },
        mux4Router: {
            name: '4:1 Multiplexer Router · MUX4 Block',
            description: 'Routes 4 data inputs (A..D) to output F using 2-bit select lines E (S1) and I (S0).',
            make: makeMux4Router
        },
        demux4Router: {
            name: '1:4 Demultiplexer · DEMUX4 Trapezoid',
            description: 'Routes single data input A to one of four outputs (F, G, H, Y) via bottom select lines S1, S0.',
            make: makeDemux4Router
        },
        priorityEncoder: {
            name: '4-to-2 Priority Encoder · ENC42 Block',
            description: 'Encodes highest-priority active input D3..D0 into 2-bit binary index (F, G) plus Valid flag (H).',
            make: makePriorityEncoder
        },
        latchesDemo: {
            name: 'SR-Latch & D-Latch Memory Bench',
            description: 'Interactive SR Bistable Latch (top) and Gated D Transparent Latch (bottom) with live memory retention.',
            make: makeLatchesDemo
        },
        jkToggleDivider: {
            name: 'JK & T Flip-Flop Frequency Divider (CLK → ÷2 → ÷4)',
            description: 'Cascades a Clock Generator into a JK Flip-Flop (J=K=1) and T Flip-Flop (T=1) to divide clock frequency by 2 and 4.',
            make: makeJkToggleDivider
        },
        counter4Bit: {
            name: '4-Bit Up/Down Binary Counter · CLOCK + CNT4',
            description: 'Synchronous 4-bit counter stepped automatically by a Clock Generator with Enable (A) and Up/Down (B) controls.',
            make: makeCounter4Bit
        },
        shiftRegister4: {
            name: '4-Bit SIPO Shift Register · CLOCK + SREG4',
            description: 'Toggle Serial Input A (0/1) and watch each bit shift across Q0 → Q1 → Q2 → Q3 on every rising clock edge.',
            make: makeShiftRegister4
        },
        deMorgan: {
            name: 'De Morgan\'s Law · (A·B)\' = A\' + B\'',
            description: 'Compare F = (A·B)\' and G = A\' + B\' in the truth table: both outputs match in every row.',
            make: makeDeMorgan
        },
        simplifyDemo: {
            name: 'Simplification demo · F = A·B + A·B\' + A·C',
            description: 'Redundant 5-gate circuit that simplifies directly to F = A. Click Apply Minimal to test.',
            make: makeSimplifyDemo
        },
        universalShiftReg: {
            name: '4-Bit Universal Bidirectional Shift Register · USR4',
            description: 'Shift Right (S1S0=01), Shift Left (10), Parallel Load (11), or Hold (00) with live 4-bit register display.',
            make: makeUniversalShiftReg
        },
        timer555Johnson: {
            name: 'NE555 Timer → 4-Bit Johnson Twisted-Ring Counter',
            description: 'Astable 555 Timer clocks a 4-bit Johnson counter cycling through all 8 twisted-ring states.',
            make: makeTimer555Johnson
        }
    };

    const EXTENDED_PRESETS = {
        busAdder4Bit: {
            name: '4-Bit Bus Adder & Hex Digit Display',
            description: 'Multi-bit 4-wire buses A[4] + B[4] feeding ADDER_N and live HEX_DIGIT display.',
            make: makeBusAdder4Bit
        },
        subcircuitHalfAdder: {
            name: 'Hierarchical Subcircuit · Half Adder IC',
            description: 'Packages the Half Adder schematic inside a reusable SUBCIRCUIT instance.',
            make: makeSubcircuitDemo
        }
    };

    const EXTRA_PRESETS = {
        xorNand: makeXorFromNand,
        fullAdder: makeFullAdder,
        mux2to1: makeMux2to1,
        majority3: makeMajorityVoter,
        blank: () => L.blank()
    };

    function makePreset(id) {
        if (PRESETS[id]) return PRESETS[id].make();
        if (EXTENDED_PRESETS[id]) return EXTENDED_PRESETS[id].make();
        if (EXTRA_PRESETS[id]) return EXTRA_PRESETS[id]();
        return L.blank();
    }

    Object.assign(L, {
        PRESETS,
        EXTENDED_PRESETS,
        makePreset
    });

    if (typeof module !== 'undefined' && module.exports) {
        module.exports = L;
    }
})(typeof window !== 'undefined' ? window : globalThis);
