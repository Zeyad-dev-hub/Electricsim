'use strict';
const assert = require('node:assert/strict');
const { Crystal, solve, solveDiode, sampleDiodeIV, solveBJT, sampleBJTOutputCurves, density } = require('../js/semiconductor-model.js');
const defaults = { temperature: 300, donor: 0, acceptor: 0, voltage: .1, power: false, length: 2, area: .25 };
let checks = 0;
function check(name, fn) { fn(); checks++; console.log(`PASS ${name}`); }
function conserved(model) { assert.deepEqual(model.invariant(), { unique: true, conserved: true, electrons: model.initialElectrons - model.netOut, expected: model.initialElectrons - model.netOut }); }
function advance(model, seconds) { for (let i = 0; i < seconds * 60; i++) { model.tick(1/60); conserved(model); } }

check('density slider has a true off and immediate nonzero first step', () => {
    assert.equal(density(0), 0); assert.equal(density(1), 1e12); assert.equal(density(31), 1e15); assert.equal(density(61), 1e18);
});
check('intrinsic equilibrium and signed drift match equations', () => {
    const r = solve(defaults); assert.equal(r.ni, 1.5e10); assert.equal(r.n, r.p); assert.equal(r.current, 0);
    const a = solve({ ...defaults, donor:41, power:true }), b = solve({ ...defaults, donor:41, power:true, voltage:-.1 });
    assert.equal(a.field, 500); assert.equal(a.current, -b.current);
    assert.ok(Math.abs(a.n * a.p - a.ni ** 2) / a.ni ** 2 < 1e-12);
});
check('0 K intrinsic crystal remains completely bonded', () => {
    const m = new Crystal({ ...defaults, temperature:0 }); advance(m, 10);
    assert.deepEqual(m.counts(), { bound:90, free:0, holes:0, donorBound:0 });
});
check('one excitation creates exactly one free electron and one vacancy', () => {
    const m = new Crystal(defaults); m.nextEvent(); assert.equal(m.event.type, 'excite');
    const id = m.event.electron, source = m.event.source; m.finishEvent();
    assert.equal(m.free[0].id, id); assert.equal(m.slots[source].electron, null);
    assert.equal(m.holes().length, 1); conserved(m);
});
check('recombination fills the vacancy with the same free electron', () => {
    const m = new Crystal(defaults); m.step(); const id = m.free[0].id, hole = m.holes()[0];
    m.recombine(hole); m.finishEvent(); assert.equal(m.free.length, 0); assert.equal(m.slots[hole.id].electron, id); conserved(m);
});
check('donor release creates no valence vacancy', () => {
    const m = new Crystal(defaults); m.addDopant('donor', 9); m.nextEvent(); assert.equal(m.event.type, 'donor');
    m.finishEvent(); assert.equal(m.free.length, 1); assert.equal(m.holes().length, 0); assert.equal(m.dopants[0].ionized, true); conserved(m);
});
check('acceptor capture leaves a mobile vacancy and fixed negative ion', () => {
    const m = new Crystal(defaults); m.addDopant('acceptor', 9); assert.equal(m.holes().length, 0);
    m.nextEvent(); assert.equal(m.event.type, 'acceptor'); const id = m.event.electron; m.finishEvent();
    assert.equal(m.free.length, 0); assert.equal(m.holes().length, 1);
    assert.equal(m.slots[m.dopants[0].slot].electron, id); assert.equal(m.dopants[0].ionized, true); conserved(m);
});
check('a hop moves an electron into a vacancy; the source becomes the next hole', () => {
    const m = new Crystal({ ...defaults, temperature:150, power:true }); m.addDopant('acceptor', 9); m.step(); m.nextEvent(true);
    assert.equal(m.event.type, 'hop'); const { source, destination, electron } = m.event;
    assert.ok(m.slots[source].x > m.slots[destination].x, 'electron must hop left with rightward field');
    m.finishEvent(); assert.equal(m.slots[source].electron, null); assert.equal(m.slots[destination].electron, electron); conserved(m);
});
check('negative field reverses the directed hole-transfer bias', () => {
    const m = new Crystal({ ...defaults, temperature:150, power:true, voltage:-.1 }); m.addDopant('acceptor', 10); m.step();
    m.nextEvent(true); assert.equal(m.event.type, 'hop');
    assert.ok(m.slots[m.event.source].x < m.slots[m.event.destination].x); m.finishEvent(); conserved(m);
});
check('cooling and compensation conserve electrons through all transitions', () => {
    const m = new Crystal({ ...defaults, donor:31, acceptor:41 });
    for (const id of [8,10,12]) m.addDopant('donor', id);
    for (const id of [15,17,19,23]) m.addDopant('acceptor', id);
    advance(m, 45); m.config.temperature = 0; advance(m, 50);
    assert.equal(m.free.length, 0); assert.equal(m.holes().length, 0); assert.ok(m.dopants.every(d => !d.ionized));
});
check('sustained contact flow and polarity reversal preserve electron accounting', () => {
    const m = new Crystal({ ...defaults, power:true, voltage:.2 });
    m.addDopant('donor', 9); m.addDopant('acceptor', 18);
    advance(m, 90); assert.ok(m.contactCount > 0);
    m.config.voltage = -.2; advance(m, 90);
    m.config.power = false; advance(m, 10); conserved(m);
});
check('each step completes at most one event without advancing thermal motion', () => {
    const m = new Crystal(defaults); const time = m.time; m.step();
    assert.equal(m.time, time); assert.equal(m.event, null); assert.equal(m.free.length, 1); conserved(m);
});
check('valence transfers stay on neighboring bonds and preserve occupancy during animation', () => {
    const m = new Crystal({ ...defaults, temperature:150, power:true }); m.addDopant('acceptor', 9); m.step();
    for (let i = 0; i < 15; i++) {
        m.nextEvent(true); const e = m.event;
        if (e?.type === 'hop') {
            const a = m.bonds[m.slots[e.source].bond], b = m.bonds[m.slots[e.destination].bond];
            assert.ok([a.a,a.b].some(id => id === b.a || id === b.b));
            const before = m.counts(); m.tick(e.duration * .5);
            assert.deepEqual(m.counts(), before); conserved(m);
        }
        m.finishEvent(); conserved(m);
    }
});
check('donor release begins at the displayed weakly bound state', () => {
    const m = new Crystal(defaults); m.addDopant('donor', 9); m.nextEvent();
    assert.deepEqual(m.event.from, m.donorPosition(m.atoms[9]));
});

// ─── Multi-Material Bulk Semiconductor Checks ─────────────────────────────
check('multi-material bulk solver distinguishes Si, Ge, and GaAs bandgaps and intrinsic densities', () => {
    const si = solve({ ...defaults, material: 'si' });
    const ge = solve({ ...defaults, material: 'ge' });
    const gaas = solve({ ...defaults, material: 'gaas' });
    assert.ok(ge.eg < si.eg && si.eg < gaas.eg, 'Ge < Si < GaAs bandgap');
    assert.ok(ge.ni > si.ni && si.ni > gaas.ni, 'smaller bandgap -> higher room-temp ni');
    assert.ok(gaas.muN > ge.muN && ge.muN > si.muN, 'electron mobility ordering GaAs > Ge > Si');
});

// ─── PN Junction Diode Checks ─────────────────────────────────────────────
check('PN junction at equilibrium has zero current, exact charge neutrality NA*xp = ND*xn, and textbook Vbi', () => {
    const eq = solveDiode({ material: 'si', bias: 0, naExp: 16, ndExp: 16, temperature: 300 });
    assert.equal(eq.current, 0);
    assert.equal(eq.regimeKey, 'eq');
    assert.ok(eq.vbi > 0.65 && eq.vbi < 0.74, `expected Si Vbi ~0.69V, got ${eq.vbi}`);
    assert.ok(Math.abs(eq.xpUm - eq.xnUm) < 1e-9, 'symmetric doping -> xp === xn');
    assert.ok(eq.wUm > 0.35 && eq.wUm < 0.55, `expected W ~0.42 um, got ${eq.wUm}`);

    // Asymmetric doping: heavy P+ (10^18) vs light N (10^15) -> depletion extends ~1000x deeper into N-side
    const asym = solveDiode({ material: 'si', bias: 0, naExp: 18, ndExp: 15, temperature: 300 });
    const lhs = asym.na * asym.xpUm;
    const rhs = asym.nd * asym.xnUm;
    assert.ok(Math.abs(lhs - rhs) / lhs < 1e-12, 'charge neutrality NA*xp == ND*xn must hold');
    assert.ok(asym.xnUm > asym.xpUm * 500, 'depletion extends predominantly into lightly doped side');
});

check('PN junction narrows under forward bias, widens under reverse bias, and conducts exponentially above knee', () => {
    const rev = solveDiode({ material: 'si', bias: -3.0 });
    const eq  = solveDiode({ material: 'si', bias: 0.0 });
    const fwd = solveDiode({ material: 'si', bias: 0.85 });
    const brk = solveDiode({ material: 'si', bias: -7.0, vbr: 6.0 });

    assert.ok(rev.wUm > eq.wUm && eq.wUm > fwd.wUm, 'W_rev > W_eq > W_fwd');
    assert.ok(rev.eMax > eq.eMax && eq.eMax > fwd.eMax, 'Emax_rev > Emax_eq > Emax_fwd');
    assert.ok(rev.cjF < eq.cjF && eq.cjF < fwd.cjF, 'Cj increases as depletion narrows');
    assert.equal(rev.regimeKey, 'reverse');
    assert.ok(rev.current <= 0 && Math.abs(rev.current) < 1e-6, 'tiny reverse leakage before breakdown');
    assert.equal(fwd.regimeKey, 'forward');
    assert.ok(fwd.current > 5e-3 && fwd.current < 0.25, `realistic forward current, got ${fwd.current}`);
    assert.equal(brk.regimeKey, 'breakdown');
    assert.ok(brk.current < -1e-2, `reverse breakdown conducts heavily, got ${brk.current}`);
});

check('PN junction material knee voltages follow Ge < Si < GaAs', () => {
    const ge = solveDiode({ material: 'ge', bias: 0 });
    const si = solveDiode({ material: 'si', bias: 0 });
    const gaas = solveDiode({ material: 'gaas', bias: 0 });
    assert.ok(ge.kneeV < si.kneeV && si.kneeV < gaas.kneeV, `knee order Ge(${ge.kneeV}) < Si(${si.kneeV}) < GaAs(${gaas.kneeV})`);
    const pts = sampleDiodeIV({ material: 'si', vbr: 6.0 });
    assert.ok(pts.length > 50 && pts.every(p => Number.isFinite(p.v) && Number.isFinite(p.i)));
});

// ─── Bipolar Junction Transistor (NPN & PNP) Checks ───────────────────────
check('BJT NPN satisfies exact KCL (IE = IB + IC) across Cutoff, Active, Saturation, and Reverse-Active', () => {
    const cases = [
        { name: 'cutoff', cfg: { polarity: 'npn', vbe: 0.1, vce: 5.0 }, expect: 'cutoff' },
        { name: 'active', cfg: { polarity: 'npn', vbe: 0.72, vce: 5.0 }, expect: 'active' },
        { name: 'saturation', cfg: { polarity: 'npn', vbe: 0.80, vce: 0.12 }, expect: 'saturation' },
        { name: 'reverse', cfg: { polarity: 'npn', vbe: -0.5, vce: -1.2 }, expect: 'reverse' }
    ];
    for (const c of cases) {
        const r = solveBJT(c.cfg);
        assert.equal(r.regionKey, c.expect, `${c.name} region mismatch: got ${r.regionKey}`);
        assert.ok(Math.abs(r.ie - (r.ib + r.ic)) < 1e-12, `KCL violated in ${c.name}`);
    }
    const active = solveBJT({ polarity: 'npn', vbe: 0.72, vce: 5.0, betaNominal: 100 });
    assert.ok(active.ic > 1e-3 && active.ib > 0, 'Active NPN conducts realistic mA collector current');
    assert.ok(active.effectiveGain > 80 && active.effectiveGain < 130, `effective gain near beta*Early, got ${active.effectiveGain}`);
});

check('BJT Early effect increases IC and narrows neutral base width W_B,eff as VCE rises', () => {
    const lowVce = solveBJT({ polarity: 'npn', vbe: 0.72, vce: 2.0, earlyVoltage: 60 });
    const highVce = solveBJT({ polarity: 'npn', vbe: 0.72, vce: 10.0, earlyVoltage: 60 });
    assert.ok(highVce.ic > lowVce.ic, 'Early effect increases collector current with VCE');
    assert.ok(highVce.wCBUm > lowVce.wCBUm, 'CBJ depletion widens with VCE');
    assert.ok(highVce.wbEffUm < lowVce.wbEffUm, 'Effective neutral base width narrows with VCE');
});

check('BJT thinner base and higher emitter doping increase forward current gain betaF', () => {
    const thinBase = solveBJT({ polarity: 'npn', baseWidth: 0.4, neExp: 19, nbExp: 16 });
    const wideBase = solveBJT({ polarity: 'npn', baseWidth: 2.0, neExp: 19, nbExp: 16 });
    assert.ok(thinBase.betaF > wideBase.betaF * 2, 'Thinner base yields substantially higher betaF');
    const highNE = solveBJT({ polarity: 'npn', baseWidth: 0.8, neExp: 19.5, nbExp: 16 });
    const lowNE = solveBJT({ polarity: 'npn', baseWidth: 0.8, neExp: 17.5, nbExp: 16 });
    assert.ok(highNE.betaF > lowNE.betaF, 'Higher emitter doping improves injection efficiency and betaF');
});

check('BJT PNP mirrors NPN magnitude physics with inverted signed terminal voltages and valid curve family', () => {
    const npn = solveBJT({ polarity: 'npn', vbe: 0.72, vce: 5.0 });
    const pnp = solveBJT({ polarity: 'pnp', vbe: 0.72, vce: 5.0 });
    assert.equal(pnp.isPNP, true);
    assert.equal(pnp.regionKey, 'active');
    assert.equal(pnp.vbeSigned, -npn.vbeSigned);
    assert.equal(pnp.vceSigned, -npn.vceSigned);
    assert.ok(Math.abs(pnp.ic - npn.ic) < 1e-12);
    const curves = sampleBJTOutputCurves({ polarity: 'npn' });
    assert.equal(curves.length, 5);
    assert.ok(curves.every(c => c.points.length > 30 && c.points.every(p => Number.isFinite(p.ic))));
});

console.log(`\n${checks} model checks passed.`);
