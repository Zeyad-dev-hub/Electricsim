'use strict';
const assert = require('node:assert/strict');
const LogicValue = require('../js/logic-value.js');
const { ChronoRecorder, ChronoViewer } = require('../js/logic-chrono.js');
const TestVector = require('../js/logic-testvector.js');
const HexMemory = require('../js/logic-hex.js');
const L = require('../js/logic-presets.js');
require('../js/logic-evaluator.js');
require('../js/logic-expression.js');
require('../js/logic-simplify.js');
require('../js/logic-synthesis.js');

let checks = 0;
function check(name, fn) {
    fn();
    checks++;
    console.log(`PASS: ${name}`);
}

console.log('=================================================================');
console.log('      LOGIC ANALYSIS TOOLS — BLACK-BOX VERIFICATION SUITE        ');
console.log('=================================================================\n');

// Helper: verify AST equivalence over all 2^n assignments
function evalTruthTableFromAst(ast, vars) {
    const n = vars.length;
    const rows = 1 << n;
    const out = [];
    for (let i = 0; i < rows; i++) {
        const env = {};
        for (let j = 0; j < n; j++) {
            env[vars[j]] = (i >> (n - 1 - j)) & 1;
        }
        out.push(L.evaluateAst(ast, env));
    }
    return out;
}

// =========================================================================
// SECTION 1: parseExpression (Parser.java parity)
// =========================================================================
console.log('>>> [SECTION 1] Boolean Expression Parser (4 Notations & Errors)');

check('1.1: Engineering, Overbar, Symbolic, and Code notations produce equivalent ASTs', () => {
    const vars = ['A', 'B', 'C'];
    const pEng = L.parseExpression("A·B + A'·C");
    const pBar = L.parseExpression('A·B + A\u0305·C');
    const pSym = L.parseExpression('(A ∧ B) ∨ (¬A ∧ C)');
    const pCode = L.parseExpression('(A && B) || (!A && C)');
    const pTilde = L.parseExpression('~A * C + A * B');

    for (const p of [pEng, pBar, pSym, pCode, pTilde]) {
        assert.equal(p.ok, true, `Expected parse ok: ${JSON.stringify(p.error)}`);
        assert.deepEqual(evalTruthTableFromAst(p.ast, vars), evalTruthTableFromAst(pEng.ast, vars));
    }
});

check('1.2: Implicit AND, postfix prime, OUT = expr assignment, A[2] subscripts, multi-char IDs, constants 0/1', () => {
    const pAssign = L.parseExpression("OUT1 = SEL_0' A[2] + (B + C) D");
    assert.equal(pAssign.ok, true);
    assert.equal(pAssign.targetName, 'OUT1');
    assert.deepEqual(pAssign.vars, ['SEL_0', 'A[2]', 'B', 'C', 'D']);

    // Evaluate with SEL_0=0, A[2]=1, B=0, C=0, D=0 -> 1
    assert.equal(L.evaluateAst(pAssign.ast, { SEL_0: 0, 'A[2]': 1, B: 0, C: 0, D: 0 }), 1);
    assert.equal(L.evaluateAst(pAssign.ast, { SEL_0: 1, 'A[2]': 1, B: 0, C: 1, D: 1 }), 1);
    assert.equal(L.evaluateAst(pAssign.ast, { SEL_0: 1, 'A[2]': 1, B: 0, C: 1, D: 0 }), 0);

    // knownVars juxtaposition split: AB -> A AND B
    const pJux = L.parseExpression("AB' + 1", { knownVars: ['A', 'B'] });
    assert.equal(pJux.ok, true);
    assert.deepEqual(pJux.vars, ['A', 'B']);
    assert.equal(L.evaluateAst(pJux.ast, { A: 0, B: 0 }), 1);

    // Constants 0 and 1
    const pConst = L.parseExpression('A * 1 + B * 0');
    assert.equal(pConst.ok, true);
    assert.equal(L.evaluateAst(pConst.ast, { A: 1, B: 1 }), 1);
    assert.equal(L.evaluateAst(pConst.ast, { A: 0, B: 1 }), 0);
});

check('1.3: Exact { message, offset, length } syntax error diagnostics', () => {
    const cases = [
        { expr: '', desc: 'empty' },
        { expr: 'A + (B * C', desc: 'unclosed paren' },
        { expr: 'A + B)', desc: 'unmatched closing paren' },
        { expr: 'A + * B', desc: 'missing operand' },
        { expr: 'A[2 + B', desc: 'unclosed subscript' },
        { expr: 'A[]', desc: 'empty subscript' },
        { expr: 'A @ B', desc: 'unexpected character' },
        { expr: 'F =', desc: 'missing rhs after assignment' }
    ];
    for (const c of cases) {
        const res = L.parseExpression(c.expr);
        assert.equal(res.ok, false, `Should fail for ${c.desc}`);
        assert.ok(res.error && typeof res.error.message === 'string' && res.error.message.length > 0, `Missing message for ${c.desc}`);
        assert.equal(typeof res.error.offset, 'number', `Missing numeric offset for ${c.desc}`);
        assert.equal(typeof res.error.length, 'number', `Missing numeric length for ${c.desc}`);
        assert.ok(res.error.offset >= 0 && res.error.offset <= c.expr.length, `Offset out of range for ${c.desc}`);
    }

    const badChar = L.parseExpression('A + @B');
    assert.equal(badChar.error.offset, 4);
    assert.equal(badChar.error.length, 1);
});

// =========================================================================
// SECTION 2: QMC + Petrick & 1-6 Var K-Map (Implicant.java parity)
// =========================================================================
console.log('\n>>> [SECTION 2] QMC + Petrick Minimization & 1..6-Var K-Map');

function verifyCoverSoundness(terms, vars, minterms, dontCares, mode = 'sop') {
    const k = vars.length;
    const numRows = 1 << k;
    const minSet = new Set(minterms);
    const dcSet = new Set(dontCares || []);

    for (let r = 0; r < numRows; r++) {
        const env = {};
        for (let j = 0; j < k; j++) {
            env[vars[j]] = (r >> (k - 1 - j)) & 1;
        }
        let val;
        if (mode === 'sop') {
            val = terms.some(t => t.literals.every(l => (l.negated ? !env[l.var] : !!env[l.var]))) ? 1 : 0;
            if (minSet.has(r)) assert.equal(val, 1, `SOP failed to cover minterm ${r}`);
            else if (!dcSet.has(r)) assert.equal(val, 0, `SOP illegally covered 0-row ${r}`);
        } else {
            // POS: product of sum clauses; 0-rows are in minSet (maxterms passed as minSet here)
            val = terms.every(c => c.literals.some(l => (l.negated ? !env[l.var] : !!env[l.var]))) ? 1 : 0;
            if (minSet.has(r)) assert.equal(val, 0, `POS failed to cover maxterm ${r}`);
            else if (!dcSet.has(r)) assert.equal(val, 1, `POS illegally zeroed 1-row ${r}`);
        }
    }
}

check('2.1: 4-var BCD-to-7-seg with don\'t-cares 10..15 (SOP & POS)', () => {
    // Segment 'a' of 7-segment display (active high for digits 0,2,3,5,6,7,8,9; 0 for 1,4; don't-care 10..15)
    const vars = ['A', 'B', 'C', 'D'];
    const segAMinterms = [0, 2, 3, 5, 6, 7, 8, 9];
    const bcdDontCares = [10, 11, 12, 13, 14, 15];
    const segAMaxterms = [1, 4];

    const sopRes = L.minimizeQmcPetrick({
        vars,
        minterms: segAMinterms,
        dontCares: bcdDontCares,
        mode: 'sop'
    });
    verifyCoverSoundness(sopRes.terms, vars, segAMinterms, bcdDontCares, 'sop');
    // Known minimal SOP for BCD seg a: A + C + B·D + B'·D' (4 terms, 6 literals)
    assert.equal(sopRes.terms.length, 4);
    assert.equal(sopRes.cost.literals, 6);

    const posRes = L.minimizeQmcPetrick({
        vars,
        maxterms: segAMaxterms,
        dontCares: bcdDontCares,
        mode: 'pos'
    });
    verifyCoverSoundness(posRes.clauses, vars, segAMaxterms, bcdDontCares, 'pos');
    // Minimal POS for seg a with DCs 10..15: (A+B+C+D')·(B'+C+D) = 2 clauses, 7 literals
    assert.equal(posRes.clauses.length, 2);
    assert.equal(posRes.cost.literals, 7);
});

check('2.2: Cyclic core solved via Petrick\'s Method & 5-var / 6-var minimization with DCs', () => {
    // Classic 3-var cyclic core: f(A,B,C) = sum(0, 1, 2, 5, 6, 7) -> 3 prime implicants needed out of 6
    const cyclic = L.minimizeQmcPetrick({
        vars: ['A', 'B', 'C'],
        minterms: [0, 1, 2, 5, 6, 7],
        mode: 'sop'
    });
    verifyCoverSoundness(cyclic.terms, ['A', 'B', 'C'], [0, 1, 2, 5, 6, 7], [], 'sop');
    assert.equal(cyclic.terms.length, 3);
    assert.equal(cyclic.essentialKeys.length, 0);

    // 5-var minimization: F(A,B,C,D,E) = A·E' + B'·C·D with don't-cares
    const v5 = ['A', 'B', 'C', 'D', 'E'];
    const m5 = [];
    const dc5 = [0, 3, 31];
    for (let r = 0; r < 32; r++) {
        if (dc5.includes(r)) continue;
        const A = (r >> 4) & 1, B = (r >> 3) & 1, C = (r >> 2) & 1, D = (r >> 1) & 1, E = r & 1;
        if ((A && !E) || (!B && C && D)) m5.push(r);
    }
    const res5 = L.simplify({ vars: v5, minterms: m5, dontCares: dc5 });
    verifyCoverSoundness(res5.sop.terms, v5, m5, dc5, 'sop');
    verifyCoverSoundness(res5.pos.clauses, v5, res5.maxterms, dc5, 'pos');
    assert.ok(res5.sop.terms.length <= 2);

    // 6-var minimization: F(V0..V5) = V0·V5 + V1'·V2·V4'
    const v6 = ['V0', 'V1', 'V2', 'V3', 'V4', 'V5'];
    const m6 = [];
    const dc6 = [5, 19, 42, 60];
    for (let r = 0; r < 64; r++) {
        if (dc6.includes(r)) continue;
        const V0 = (r >> 5) & 1, V1 = (r >> 4) & 1, V2 = (r >> 3) & 1, V4 = (r >> 1) & 1, V5 = r & 1;
        if ((V0 && V5) || (!V1 && V2 && !V4)) m6.push(r);
    }
    const res6 = L.simplify({ vars: v6, minterms: m6, dontCares: dc6 });
    verifyCoverSoundness(res6.sop.terms, v6, m6, dc6, 'sop');
    assert.ok(res6.sop.terms.length <= 2);
});

check('2.3: Legacy 4-var L.simplify(mask16, vars) projection invariant', () => {
    // 6-var list passed with mask16 only -> MUST project onto vars.slice(0, 4)
    const sim = L.simplify(0xFF00, ['A', 'B', 'C', 'D', 'E', 'I']);
    assert.equal(sim.vars.length, 4);
    assert.deepEqual(sim.vars, ['A', 'B', 'C', 'D']);
    assert.equal(sim.sop.expression, 'A');
});

check('2.4: buildKMap 1..6 vars (5-var 4x8 & 6-var 8x8 Gray code + wrap-around loopBoxes)', () => {
    // 4-var wrap-around corners: minterms 0, 2, 8, 10 -> B'·D'
    const s4 = L.simplify({ vars: ['A', 'B', 'C', 'D'], minterms: [0, 2, 8, 10] });
    assert.equal(s4.kmap.cells.length, 4);
    assert.equal(s4.kmap.cells[0].length, 4);
    assert.ok(s4.kmap.loopBoxes.some(b => b.wrapsH && b.wrapsV), 'Corner loop must wrap both H and V');

    // 5-var 4x8 Gray code
    const v5 = ['A', 'B', 'C', 'D', 'E'];
    const m5 = [0, 1, 2, 3, 4, 5, 6, 7]; // A'=0, B'=0 -> row 0 across all 8 cols
    const s5 = L.simplify({ vars: v5, minterms: m5 });
    assert.equal(s5.kmap.cells.length, 4);
    assert.equal(s5.kmap.cells[0].length, 8);
    assert.deepEqual(s5.kmap.colLabels, ['000', '001', '011', '010', '110', '111', '101', '100']);
    assert.ok(s5.kmap.loopBoxes.length >= 1);

    // 6-var 8x8 Gray code
    const v6 = ['A', 'B', 'C', 'D', 'E', 'F'];
    const km6 = L.buildKMap(v6, (1n << 64n) - 1n, []);
    assert.equal(km6.cells.length, 8);
    assert.equal(km6.cells[0].length, 8);
    assert.deepEqual(km6.rowLabels, ['000', '001', '011', '010', '110', '111', '101', '100']);
});

// =========================================================================
// SECTION 3: Multi-Level & 2-Input Synthesis (CircuitDetermination.java parity)
// =========================================================================
console.log('\n>>> [SECTION 3] Multi-Level & 2-Input Synthesis + DEMUX4 Symbolic AST');

check('3.1: synthesizeFromAst factored expression (A + B) * (C ^ D) across mixed/nand/nor & twoInputOnly', () => {
    const parsed = L.parseExpression('(A + B) * (C ^ D)');
    assert.equal(parsed.ok, true);
    const vars = ['A', 'B', 'C', 'D'];
    const expectedTT = evalTruthTableFromAst(parsed.ast, vars);

    for (const mode of ['mixed', 'nand', 'nor']) {
        const doc = L.synthesizeFromAst('F', parsed.ast, { mode, twoInputOnly: true });
        assert.equal(L.validateDocument(doc).length, 0);

        // Verify twoInputOnly constraint
        for (const g of doc.gates) {
            assert.ok(g.fanIn <= 2, `Gate ${g.type} exceeded fanIn 2 in twoInputOnly mode`);
            if (mode === 'nand') assert.equal(g.type, 'NAND');
            if (mode === 'nor') assert.equal(g.type, 'NOR');
        }

        // Verify functional equivalence on every input row
        const evalRes = L.evaluateCircuit(doc);
        const tt = L.extractTruthTable(doc, evalRes);
        const summary = tt.outputSummaries.get('F');
        assert.deepEqual(summary.truthBits, expectedTT, `Truth table mismatch in mode=${mode}`);
    }
});

check('3.2: Balanced 2-input tree decomposition for wide >4-input expression', () => {
    const parsed = L.parseExpression('A * B * C * D * E * I');
    assert.equal(parsed.ok, true);
    const doc = L.synthesizeFromAst('F', parsed.ast, { mode: 'mixed', twoInputOnly: true });
    assert.equal(doc.gates.length, 5); // 6 inputs -> 5 two-input AND gates
    assert.ok(doc.gates.every(g => g.type === 'AND' && g.fanIn === 2));

    const tt = L.extractTruthTable(doc, L.evaluateCircuit(doc), { maxAutoVars: 6 });
    const bits = tt.outputSummaries.get('F').truthBits;
    assert.equal(bits.length, 64);
    assert.equal(bits.filter(b => b === 1).length, 1);
    assert.equal(bits[63], 1);
});

check('3.3: buildOutputAst symbolic DEMUX4 expansion', () => {
    const doc = L.makePreset('demux4Router');
    const outF = doc.outputs.find(o => o.name === 'F');
    const outG = doc.outputs.find(o => o.name === 'G');
    const outH = doc.outputs.find(o => o.name === 'H');
    const outY = doc.outputs.find(o => o.name === 'Y');

    const astF = L.buildOutputAst(doc, outF.id);
    const astG = L.buildOutputAst(doc, outG.id);
    const astH = L.buildOutputAst(doc, outH.id);
    const astY = L.buildOutputAst(doc, outY.id);

    assert.equal(L.formatAst(astF, 'compact'), "A · B' · C'");
    assert.equal(L.formatAst(astG, 'compact'), "A · B' · C");
    assert.equal(L.formatAst(astH, 'compact'), "A · B · C'");
    assert.equal(L.formatAst(astY, 'compact'), 'A · B · C');
});

// =========================================================================
// SECTION 4: ChronoRecorder & ChronoViewer (gui/chrono/ parity)
// =========================================================================
console.log('\n>>> [SECTION 4] ChronoRecorder & Headless ChronoViewer');

check('4.1: Step/clock capture, RLE transition compression, and circular maxTransitions cap', () => {
    const rec = new ChronoRecorder({
        mode: 'step',
        maxTransitions: 12,
        signals: [
            { id: 'clk', name: 'CLK', width: 1, radix: 'bin' },
            { id: 'bus', name: 'DATA', width: 4, radix: 'hex' }
        ]
    });

    // Record repeated identical bus values -> RLE merges into 1 transition with duration=3
    rec.recordSample(0, { clk: 0, bus: 0x5 });
    rec.recordSample(1, { clk: 1, bus: 0x5 });
    rec.recordSample(2, { clk: 0, bus: 0x5 });
    assert.equal(rec.getRuns('bus').length, 1);
    assert.equal(rec.getRuns('bus')[0].duration, 3);

    // Exceed maxTransitions=12 (push 14 more distinct transitions -> total 15 -> capped at 12)
    for (let i = 0; i < 14; i++) {
        rec.recordSample(3 + i, { clk: (i + 1) & 1, bus: (6 + i) & 0xF });
    }
    assert.equal(rec.getRuns('bus').length, 12);
    assert.equal(rec.getRuns('bus')[0].value.toInt(), 8);
    assert.equal(rec._minTime, 5);
    assert.equal(rec.getStartTime(), 5);
    assert.equal(rec.getEndTime(), 17);
    assert.equal(rec.getDuration(), 12);

    // Clock-edge capture mode (rising only)
    const clkRec = new ChronoRecorder({
        mode: 'clock',
        clockEdge: 'rising',
        clockSignalId: 'clk',
        signals: [
            { id: 'clk', name: 'CLK', width: 1 },
            { id: 'q', name: 'Q', width: 1 }
        ]
    });
    assert.equal(clkRec.recordSample(0, { clk: 0, q: 0 }), false); // initial level, not an edge
    assert.equal(clkRec.recordSample(1, { clk: 1, q: 1 }), true);  // rising 0->1
    assert.equal(clkRec.recordSample(2, { clk: 0, q: 1 }), false); // falling 1->0 ignored
    assert.equal(clkRec.recordSample(3, { clk: 1, q: 0 }), true);  // rising 0->1
    assert.equal(clkRec.getRuns('q').length, 2);
});

check('4.2: exportWaveDrom(), exportCsv(), and headless ChronoViewer safety', () => {
    const rec = new ChronoRecorder({
        title: 'Test Chrono',
        signals: [
            { id: 's1', name: 'S1', width: 1, radix: 'bin' },
            { id: 'b1', name: 'BUS', width: 4, radix: 'hex' }
        ]
    });
    rec.recordSample(0, { s1: 0, b1: LogicValue.createUnknown(4) });
    rec.recordSample(1, { s1: 1, b1: 0xA });
    rec.recordSample(2, { s1: 1, b1: 0xA });
    rec.recordSample(3, { s1: 'E', b1: 0xF });

    const wd = rec.exportWaveDrom();
    assert.equal(wd.head.text, 'Test Chrono');
    assert.equal(wd.signal.length, 2);
    assert.equal(wd.signal[0].wave, '01.x');
    assert.equal(wd.signal[1].wave, 'z=.=');
    assert.deepEqual(wd.signal[1].data, ['a', 'f']);

    const csv = rec.exportCsv();
    assert.ok(csv.startsWith('Time,S1,BUS\n'));
    assert.ok(csv.includes('1,1,a'));

    // Headless ChronoViewer in Node (no DOM/canvas) must not throw
    const viewer = new ChronoViewer(null, rec);
    assert.equal(viewer.render(), false);
    assert.equal(viewer.exportPngDataUrl(), null);
    viewer.setZoom(2);
    assert.equal(viewer.zoom, 2);
});

// =========================================================================
// SECTION 5: TestVector (TestVector.java parity)
// =========================================================================
console.log('\n>>> [SECTION 5] TestVector Parser & Runner Against Real Circuits');

check('5.1: Parse # comments, [width] headers, <set>/<seq>, <DC>, <FLOAT>, <clk>, 0x/0o/0b & error checks', () => {
    const vecText = [
        '# Sequential + multi-radix test vector',
        '<set> <seq> CLK D[4] OUT[4] TRI',
        '1 1 <clk> 0xA <DC> <FLOAT>',
        '1 2 <clk> 0o7 0b0111 1',
        '2 1 0 15 0 0'
    ].join('\n');

    const parsed = TestVector.parse(vecText);
    assert.equal(parsed.errors.length, 0);
    assert.equal(parsed.hasSet, true);
    assert.equal(parsed.hasSeq, true);
    assert.equal(parsed.headers.length, 4);
    assert.equal(parsed.headers[1].width, 4);
    assert.equal(parsed.rows.length, 3);
    assert.equal(parsed.rows[0].valuesByName['D'].toInt(), 0xA);
    assert.equal(parsed.rows[0].dontCare[2], true);
    assert.equal(parsed.rows[0].floating[3], true);
    assert.equal(parsed.rows[1].valuesByName['D'].toInt(), 7);
    assert.equal(parsed.rows[1].valuesByName['OUT'].toInt(), 7);

    // Invalid ordering errors
    const bad = TestVector.parse('<set> <seq> A\n2 1 0\n1 1 1\n');
    assert.ok(bad.errors.length > 0);
});

check('5.2: Run TestVector against real LogicLab circuits (pass/fail diffs, <FLOAT>, sequential D_FF)', () => {
    // 1. Combinational 4-bit ADDER_N + tri-state buffer (<FLOAT>)
    const doc = L.blank();
    const inA = L.createInput(doc, -150, -48, 'A', 0, { width: 4 });
    const inB = L.createInput(doc, -150, 0, 'B', 0, { width: 4 });
    const inD = L.createInput(doc, -150, 48, 'D', 0);
    const inEn = L.createInput(doc, -150, 96, 'E', 0);
    const adder = L.createGate('ADDER_N', 0, -24, 3, null, { width: 4 });
    const tri = L.createGate('CONTROLLED_BUF', 0, 72);
    const outSum = L.createOutput(doc, 150, -24, 'F', { width: 4 });
    const outTri = L.createOutput(doc, 150, 72, 'G');
    doc.inputs.push(inA, inB, inD, inEn);
    doc.gates.push(adder, tri);
    doc.outputs.push(outSum, outTri);

    L.connectWire(doc, { nodeId: inA.id, pin: 'out' }, { nodeId: adder.id, pin: 'in0' });
    L.connectWire(doc, { nodeId: inB.id, pin: 'out' }, { nodeId: adder.id, pin: 'in1' });
    L.connectWire(doc, { nodeId: adder.id, pin: 'out' }, { nodeId: outSum.id, pin: 'in0' });
    L.connectWire(doc, { nodeId: inD.id, pin: 'out' }, { nodeId: tri.id, pin: 'in0' });
    L.connectWire(doc, { nodeId: inEn.id, pin: 'out' }, { nodeId: tri.id, pin: 'in1' });
    L.connectWire(doc, { nodeId: tri.id, pin: 'out' }, { nodeId: outTri.id, pin: 'in0' });

    let lastEval = null;
    const adapter = {
        reset() {
            inA._logicValue = LogicValue.createKnown(4, 0);
            inB._logicValue = LogicValue.createKnown(4, 0);
            inD._logicValue = LogicValue.FALSE;
            inEn._logicValue = LogicValue.FALSE;
        },
        setInputs(vals) {
            if (vals.A) inA._logicValue = vals.A;
            if (vals.B) inB._logicValue = vals.B;
            if (vals.D) inD._logicValue = vals.D;
            if (vals.E) inEn._logicValue = vals.E;
        },
        propagate() {
            lastEval = L.evaluateCircuit(doc);
            return { isOscillating: lastEval.isOscillating };
        },
        readOutputs() {
            return {
                F: lastEval.nodes.get(outSum.id).logicValue,
                G: lastEval.nodes.get(outTri.id).logicValue
            };
        }
    };

    const vecPass = [
        'A[4] B[4] D E F[4] G',
        '0x3  0x4  1 0 0x7  <FLOAT>',
        '0b1001 0b0011 1 1 0xC 1',
        '0xF  0x1  0 0 <DC> <FLOAT>'
    ].join('\n');
    const runPass = TestVector.run(vecPass, adapter);
    assert.equal(runPass.total, 3);
    assert.equal(runPass.passed, 3);
    assert.equal(runPass.failed, 0);

    // Intentional mismatch should produce structured diff
    const vecFail = 'A[4] B[4] D E F[4] G\n0x3 0x4 1 0 0x8 <FLOAT>\n';
    const runFail = TestVector.run(vecFail, adapter);
    assert.equal(runFail.failed, 1);
    assert.equal(runFail.results[0].diffs[0].name, 'F');
    assert.equal(runFail.results[0].diffs[0].expected, '8');
    assert.equal(runFail.results[0].diffs[0].actual, '7');

    // 2. Sequential <set>/<seq> + <clk> against a real D_FF circuit
    const seqDoc = L.blank();
    const sD = L.createInput(seqDoc, -120, -24, 'A', 0);
    const sClk = L.createInput(seqDoc, -120, 24, 'B', 0);
    const dff = L.createGate('D_FF', 0, 0);
    const sQ = L.createOutput(seqDoc, 120, 0, 'F');
    seqDoc.inputs.push(sD, sClk);
    seqDoc.gates.push(dff);
    seqDoc.outputs.push(sQ);
    L.connectWire(seqDoc, { nodeId: sD.id, pin: 'out' }, { nodeId: dff.id, pin: 'in0' });
    L.connectWire(seqDoc, { nodeId: sClk.id, pin: 'out' }, { nodeId: dff.id, pin: 'in1' });
    L.connectWire(seqDoc, { nodeId: dff.id, pin: 'out' }, { nodeId: sQ.id, pin: 'in0' });

    let seqEval = null;
    let stepClockCalls = 0;
    const seqAdapter = {
        reset() {
            sD.value = 0; sClk.value = 0;
            dff.state = { q: 0, qBar: 1, prevClk: 0, invalid: false, mode: 'HOLD' };
        },
        setInputs(valuesByName, row) {
            if (!valuesByName) return;
            const keys = Object.keys(valuesByName);
            for (let i = 0; i < keys.length; i++) {
                const name = keys[i];
                if (name.toUpperCase() === '<CLK>') continue;
                if (row && Array.isArray(row.clockFlags) && row.clockFlags[i]) continue;
                if (name === 'D' && valuesByName[name]) {
                    sD.value = valuesByName[name].toInt() & 1;
                }
            }
        },
        stepClock(_row) {
            stepClockCalls++;
            sClk.value = 0;
            L.evaluateCircuit(seqDoc);
            sClk.value = 1;
        },
        propagate() {
            seqEval = L.evaluateCircuit(seqDoc);
            return { isOscillating: Boolean(seqEval && seqEval.isOscillating) };
        },
        readOutputs() {
            return { Q: seqEval.nodes.get(sQ.id).live };
        }
    };

    const seqVec = [
        '<set> <seq> <clk> D Q',
        '1 1 <clk> 1 1',
        '1 2 <clk> 0 0',
        '2 1 <clk> 1 1'
    ].join('\n');
    const seqRun = TestVector.run(seqVec, seqAdapter);
    assert.equal(stepClockCalls, 3);
    assert.equal(seqRun.passed, 3);
    assert.equal(seqRun.failed, 0);
});

// =========================================================================
// SECTION 6: HexMemory (HexFile.java parity)
// =========================================================================
console.log('\n>>> [SECTION 6] HexMemory Formats & Roundtrips');

check('6.1: v2.0 raw RLE roundtrip', () => {
    const words = new Uint32Array([0xAA, 0xAA, 0xAA, 0xAA, 0xAA, 0x12, 0x34, 0x00]);
    const text = HexMemory.serialize(words, 'v2.0 raw', { dataBits: 8 });
    assert.ok(text.includes('5*aa'));
    const parsed = HexMemory.detectAndParse(text, { addrBits: 3, dataBits: 8 });
    assert.equal(parsed.format, 'v2.0 raw');
    assert.deepEqual(Array.from(parsed.words), Array.from(words));
});

check('6.2: v3.0 hex words plain & addressed', () => {
    const words = new Uint32Array([0x1234, 0xABCD, 0x000F, 0xFFFF]);
    for (const fmt of ['v3.0 hex words plain', 'v3.0 hex words addressed']) {
        const text = HexMemory.serialize(words, fmt, { dataBits: 16 });
        const parsed = HexMemory.detectAndParse(text, { addrBits: 2, dataBits: 16 });
        assert.equal(parsed.format, fmt);
        assert.deepEqual(Array.from(parsed.words), Array.from(words));
    }

    // Sparse addressed words
    const sparse = HexMemory.detectAndParse('v3.0 hex words addressed\n04: 00ff 0011\n', { addrBits: 3, dataBits: 8 });
    assert.equal(sparse.words[4], 0xff);
    assert.equal(sparse.words[5], 0x11);
    assert.equal(sparse.words[0], 0);
});

check('6.3: v3.0 hex bytes big-endian & little-endian (plain & addressed)', () => {
    const words = new Uint32Array([0x1234, 0xABCD]);
    const beText = HexMemory.serialize(words, 'v3.0 hex bytes plain big-endian', { dataBits: 16 });
    assert.ok(beText.includes('1234abcd'));
    const beParsed = HexMemory.detectAndParse(beText, { addrBits: 1, dataBits: 16 });
    assert.deepEqual(Array.from(beParsed.words), Array.from(words));

    const leText = HexMemory.serialize(words, 'v3.0 hex bytes addressed little-endian', { dataBits: 16 });
    assert.ok(leText.includes('3412cdab'));
    const leParsed = HexMemory.detectAndParse(leText, { addrBits: 1, dataBits: 16 });
    assert.deepEqual(Array.from(leParsed.words), Array.from(words));

    // Multi-line / unaligned v3.0 hex bytes addressed with dataBits: 16 (BE & LE + lane-preserving merge)
    const multiBe = HexMemory.detectAndParse('v3.0 hex bytes addressed big-endian\n0000: 12\n0001: 34\n0003: ef\n', { addrBits: 2, dataBits: 16 });
    assert.equal(multiBe.words[0], 0x1234);
    assert.equal(multiBe.words[1], 0x00ef);

    const multiLe = HexMemory.detectAndParse('v3.0 hex bytes addressed little-endian\n0000: 12\n0001: 34\n0003: ef\n', { addrBits: 2, dataBits: 16 });
    assert.equal(multiLe.words[0], 0x3412);
    assert.equal(multiLe.words[1], 0xef00);

    // Writing a single byte lane must not clobber the adjacent byte lane in the same 16-bit word
    const mergeBe = HexMemory.detectAndParse('v3.0 hex bytes addressed big-endian\n0000: abcd\n0001: 34\n', { addrBits: 1, dataBits: 16 });
    assert.equal(mergeBe.words[0], 0xab34);
    const mergeLe = HexMemory.detectAndParse('v3.0 hex bytes addressed little-endian\n0000: cdab\n0001: 34\n', { addrBits: 1, dataBits: 16 });
    assert.equal(mergeLe.words[0], 0x34cd);
});

check('6.4: Binary Uint8Array, ASCII C-escapes, and auto-detection', () => {
    const words = new Uint32Array([0x48, 0x69, 0x0A, 0x09, 0x5C, 0xFF]); // "Hi\n\t\\\xff"
    const bin = HexMemory.serialize(words, 'binary big-endian', { dataBits: 8 });
    assert.ok(bin instanceof Uint8Array);
    const binParsed = HexMemory.detectAndParse(bin, { addrBits: 3, dataBits: 8 });
    assert.deepEqual(Array.from(binParsed.words.slice(0, 6)), Array.from(words));

    const asc = HexMemory.serialize(words, 'ascii big-endian', { dataBits: 8 });
    assert.equal(asc, 'Hi\\n\\t\\\\\\xff');
    const ascParsed = HexMemory.detectAndParse(asc, { addrBits: 3, dataBits: 8 });
    assert.deepEqual(Array.from(ascParsed.words.slice(0, 6)), Array.from(words));

    // Auto-detect addressed hex without explicit v3.0 header
    const autoAddr = HexMemory.detectAndParse('02: a1 b2\n', { addrBits: 2, dataBits: 8 });
    assert.equal(autoAddr.format, 'v3.0 hex words addressed');
    assert.equal(autoAddr.words[2], 0xa1);
    assert.equal(autoAddr.words[3], 0xb2);
});

// =========================================================================
// SECTION 7: Challenger Boundary & Regression Probes
// =========================================================================
console.log('\n>>> [SECTION 7] Challenger Boundary & Regression Probes');

check('7.1: QMC all-0/all-1/all-DC, 6-var cyclic core, 8-var SOP, and 6-var AST synthesis roundtrip', () => {
    const v4 = ['A', 'B', 'C', 'D'];
    assert.equal(L.minimizeQmcPetrick({ vars: v4, minterms: [], mode: 'sop' }).constant, 0);
    assert.equal(L.minimizeQmcPetrick({ vars: v4, minterms: Array.from({ length: 16 }, (_, i) => i), mode: 'sop' }).constant, 1);
    assert.equal(L.minimizeQmcPetrick({ vars: v4, minterms: [], dontCares: Array.from({ length: 16 }, (_, i) => i), mode: 'sop' }).constant, 0);
    assert.equal(L.minimizeQmcPetrick({ vars: v4, minterms: [], dontCares: Array.from({ length: 16 }, (_, i) => i), mode: 'pos' }).constant, 1);

    const parsed6 = L.parseExpression("!(A * B) + (C != D) * (E | !I)");
    assert.equal(parsed6.ok, true);
    const doc6 = L.synthesizeFromAst('F', parsed6.ast, { mode: 'nand', twoInputOnly: true });
    const tt6 = L.extractTruthTable(doc6, L.evaluateCircuit(doc6), { maxAutoVars: 6 });
    const bits6 = tt6.outputSummaries.get('F').truthBits;
    for (let r = 0; r < 64; r++) {
        const env = {};
        for (let j = 0; j < 6; j++) env[tt6.vars[j]] = (r >> (5 - j)) & 1;
        assert.equal(bits6[r], L.evaluateAst(parsed6.ast, env));
    }
});

check('7.2: REGRESSION - HexMemory unaligned byte-addressed merge & large address gap guard', () => {
    // 1. Sequential byte-addressed writes into the same 16-bit word must merge (Logisim HexFile.deliver parity)
    const unaligned = HexMemory.detectAndParse('v3.0 hex bytes addressed big-endian\n00: 12\n01: 34\n', { addrBits: 2, dataBits: 16 });
    assert.equal(unaligned.words[0], 0x1234, 'Unaligned byte writes at 00 and 01 must merge into 0x1234');

    // 2. Large address gap without addrBits must not crash with RangeError / OOM
    const hugeGap = HexMemory.detectAndParse('v3.0 hex words addressed\nFFFFFFFF: 1234\n', { dataBits: 16 });
    assert.ok(Array.isArray(hugeGap.warnings) && hugeGap.warnings.length > 0, 'Oversized address gap without addrBits should warn safely instead of crashing');
});

check('7.3: Partial Z/E truth-table rows, LogicValue negative decimal parsing (-1 -> 0b11), and ChronoRecorder eviction _minTime', () => {
    // 1. extractTruthTable on CONTROLLED_BUF (A = EN, B = D) -> ['?', '?', 0, 1]
    const triDoc = L.blank();
    const inEn = L.createInput(triDoc, -120, -24, 'A', 0);
    const inD = L.createInput(triDoc, -120, 24, 'B', 0);
    const buf = L.createGate('CONTROLLED_BUF', 0, 0);
    const outY = L.createOutput(triDoc, 120, 0, 'F');
    triDoc.inputs.push(inEn, inD);
    triDoc.gates.push(buf);
    triDoc.outputs.push(outY);
    L.connectWire(triDoc, { nodeId: inD.id, pin: 'out' }, { nodeId: buf.id, pin: 'in0' });
    L.connectWire(triDoc, { nodeId: inEn.id, pin: 'out' }, { nodeId: buf.id, pin: 'in1' });
    L.connectWire(triDoc, { nodeId: buf.id, pin: 'out' }, { nodeId: outY.id, pin: 'in0' });

    const ttTri = L.extractTruthTable(triDoc, L.evaluateCircuit(triDoc));
    const triSummary = ttTri.outputSummaries.get('F');
    assert.deepEqual(triSummary.truthBits, ['?', '?', 0, 1]);
    assert.deepEqual(ttTri.rows.map(r => r.outputs.F), ['?', '?', 0, 1]);

    // 2. LogicValue.fromLogString('-1', 2) must parse as 2-bit two's-complement 0b11 (not binary Z1)
    const negOne = LogicValue.fromLogString('-1', 2);
    assert.equal(negOne.width, 2);
    assert.equal(negOne.isFullyDefined(), true);
    assert.equal(negOne.toInt(), 0b11);
    assert.equal(negOne.toSignedInt(), -1);

    // 3. ChronoRecorder circular eviction advances _minTime cleanly
    const evictRec = new ChronoRecorder({
        mode: 'step',
        maxTransitions: 10,
        signals: [{ id: 'sig', name: 'SIG', width: 4, radix: 'hex' }]
    });
    for (let t = 0; t < 15; t++) {
        evictRec.recordSample(t, { sig: t & 0xF });
    }
    assert.equal(evictRec.getRuns('sig').length, 10);
    assert.equal(evictRec._minTime, 5);
    assert.equal(evictRec.getStartTime(), 5);
    assert.equal(evictRec.getEndTime(), 15);
    assert.equal(evictRec.getDuration(), 10);
});

check('7.4: REGRESSION - ChronoRecorder setSignals preserves history, same-tick overwrite, non-monotonic reset & hasValuesChanged', () => {
    const rec = new ChronoRecorder({
        mode: 'step',
        maxSamples: 100,
        signals: [{ id: 'a', name: 'A', width: 1 }, { id: 'b', name: 'B', width: 1 }]
    });
    assert.equal(rec.maxTransitions, 100, 'maxSamples alias sets maxTransitions');
    rec.recordSample(0, { a: 0, b: 0 });
    rec.recordSample(1, { a: 1, b: 0 });
    assert.equal(rec.hasValuesChanged({ a: 1, b: 0 }), false, 'Identical values report unchanged');
    assert.equal(rec.hasValuesChanged({ a: 1, b: 1 }), true, 'Changed values report changed');

    // Re-calling setSignals with an added signal must preserve existing runs for A and B
    rec.setSignals([{ id: 'a', name: 'A', width: 1 }, { id: 'b', name: 'B', width: 1 }, { id: 'c', name: 'C', width: 1 }]);
    assert.equal(rec.getRuns('a').length, 2, 'setSignals preserves recorded runs for surviving signals');

    // Same-tick overwrite must never create duplicate runs at the same start tick
    rec.recordSample(2, { a: 0, b: 1, c: 1 });
    rec.recordSample(2, { a: 1, b: 1, c: 0 }); // reverts a back to 1 (coalesces with t=1 run!)
    const runsA = rec.getRuns('a');
    assert.equal(runsA.length, 2, 'Reverting on same tick coalesces cleanly with previous run');
    assert.equal(rec.getValueAt('a', 2).toInt(), 1);
    assert.equal(rec.getValueAt('c', 2).toInt(), 0);

    // Non-monotonic tick (e.g. reset to t=1) trims future runs cleanly without breaking binary search
    rec.recordSample(1, { a: 0, b: 0, c: 0 });
    assert.equal(rec.getValueAt('a', 1).toInt(), 0);
    assert.equal(rec.getEndTime(), 2);
});

console.log(`\nSUMMARY: ${checks}/${checks} checks passed in logic-analysis-tools.test.js`);
