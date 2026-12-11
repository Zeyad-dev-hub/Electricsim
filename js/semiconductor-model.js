/* Shared semiconductor physics engine: Bulk Doping, PN Junction Diode, BJT (NPN/PNP) & legacy Crystal model. Zero DOM dependencies. */
(function (root) {
    'use strict';

    const Q = 1.602176634e-19;      // Elementary charge (C)
    const KB = 8.617333262e-5;      // Boltzmann constant (eV/K)
    const EPS0 = 8.854187817e-14;   // Vacuum permittivity (F/cm)

    const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

    const MATERIALS = {
        si: {
            id: 'si', name: 'Silicon', symbol: 'Si',
            eg: 1.12, ni300: 1.5e10, epsR: 11.7,
            muN0: 1350, muP0: 480,
            color: '#6ec5ff', latticeColor: '#7689a6',
            kneeApprox: 0.70
        },
        ge: {
            id: 'ge', name: 'Germanium', symbol: 'Ge',
            eg: 0.67, ni300: 2.4e13, epsR: 16.0,
            muN0: 3900, muP0: 1900,
            color: '#c9a4ff', latticeColor: '#8f7ea8',
            kneeApprox: 0.30
        },
        gaas: {
            id: 'gaas', name: 'Gallium Arsenide', symbol: 'GaAs',
            eg: 1.42, ni300: 2.1e6, epsR: 12.9,
            muN0: 8500, muP0: 400,
            color: '#6ee7b7', latticeColor: '#6f9c8c',
            kneeApprox: 1.20
        }
    };

    const getMaterial = id => MATERIALS[id] || MATERIALS.si;

    const density = value => {
        const v = clamp(Number(value) || 0, 0, 80);
        return v <= 0 ? 0 : 10 ** (12 + (v - 1) / 10);
    };

    function intrinsicDensity(T, mat) {
        if (T <= 0) return 0;
        const m = typeof mat === 'string' ? getMaterial(mat) : (mat || MATERIALS.si);
        return m.ni300 * (T / 300) ** 1.5 * Math.exp(m.eg / (2 * KB) * (1 / 300 - 1 / T));
    }

    // ─── 1. Bulk Doped Semiconductor Solver ───────────────────────────────
    function solve(config) {
        const mat = getMaterial(config.material);
        const T = config.temperature;
        const ni = intrinsicDensity(T, mat);
        // Smooth teaching approximation for dopant freeze-out
        const fraction = T <= 0 ? 0 : 1 / (1 + Math.exp((85 - T) / 16));
        const nd = density(config.donor) * fraction;
        const na = density(config.acceptor) * fraction;
        const delta = nd - na;
        const major = (Math.abs(delta) + Math.hypot(delta, 2 * ni)) / 2;
        const minor = major > 0 ? (ni * ni) / major : 0;
        const n = delta >= 0 ? major : minor;
        const p = delta >= 0 ? minor : major;
        const mobilityFactor = (300 / Math.max(80, T)) ** 1.35 / (1 + ((nd + na) / 8e17) ** 0.42);
        const muN = mat.muN0 * mobilityFactor;
        const muP = mat.muP0 * mobilityFactor;
        const lengthUm = config.length || 2;
        const areaUm2 = config.area || 0.25;
        const field = config.power ? config.voltage / (lengthUm * 1e-4) : 0; // V/cm
        const jn = Q * n * muN * field;
        const jp = Q * p * muP * field;
        const area = areaUm2 * 1e-8; // cm^2
        const sigma = Q * (n * muN + p * muP);
        const halfGap = mat.eg / 2 - 0.01;
        const fermi = ni > 0 && n > 0 ? clamp(KB * T * Math.log(n / ni), -halfGap, halfGap) : 0;
        const vdN = muN * Math.abs(field); // cm/s
        const vdP = muP * Math.abs(field); // cm/s
        return {
            material: mat.id, eg: mat.eg,
            T, ni, nd, na, n, p, fraction, field, muN, muP, jn, jp,
            in: jn * area, ip: jp * area, current: (jn + jp) * area,
            sigma, rho: sigma ? 1 / sigma : Infinity,
            fermi, vdN, vdP
        };
    }

    // ─── 2. PN Junction Diode Solver ──────────────────────────────────────
    const DIODE_DEFAULTS = {
        material: 'si',
        bias: 0.0,         // Applied voltage Va (V): -10 .. +1.5
        naExp: 16.0,       // log10(N_A in cm^-3): 14 .. 18
        ndExp: 16.0,       // log10(N_D in cm^-3): 14 .. 18
        temperature: 300,  // K: 200 .. 500
        ideality: 1.2,     // n: 1.0 .. 2.0
        rs: 8.0,           // Series resistance (Ohm): 1 .. 50
        vbr: 6.0,          // Reverse breakdown voltage magnitude (V): 2 .. 12
        areaCm2: 1e-4      // Junction cross-sectional area (cm^2)
    };

    function solveDiode(rawConfig = {}) {
        const cfg = { ...DIODE_DEFAULTS, ...rawConfig };
        const mat = getMaterial(cfg.material);
        const T = clamp(Number(cfg.temperature) || 300, 150, 600);
        const vt = KB * T; // Thermal voltage in V
        const ni = Math.max(1, intrinsicDensity(T, mat));
        const na = 10 ** clamp(Number(cfg.naExp) || 16, 13, 19);
        const nd = 10 ** clamp(Number(cfg.ndExp) || 16, 13, 19);
        const nId = clamp(Number(cfg.ideality) || 1.2, 1.0, 2.5);
        const rs = clamp(Number(cfg.rs) || 0, 0, 200);
        const vbr = clamp(Number(cfg.vbr) || 6.0, 1.5, 25);
        const va = clamp(Number(cfg.bias) || 0, -15, 3.0);
        const area = cfg.areaCm2 || 1e-4;

        // Built-in potential Vbi
        const vbiRaw = vt * Math.log((na * nd) / (ni * ni));
        const vbi = clamp(vbiRaw, 0.08, mat.eg - 0.04);

        // Mobility & doping-scaled reverse saturation current Is
        const mobScale = (300 / Math.max(100, T)) ** 1.35;
        const muN = mat.muN0 * mobScale / (1 + (na / 8e17) ** 0.42);
        const muP = mat.muP0 * mobScale / (1 + (nd / 8e17) ** 0.42);
        const refFactor = 1350 / 1e16 + 480 / 1e16;
        const dopingScale = (muN / na + muP / nd) / refFactor;
        const niRatioSq = (ni / MATERIALS.si.ni300) ** 2;
        const isat = clamp(2.0e-12 * niRatioSq * dopingScale * (area / 1e-4), 1e-24, 1e-2);

        const vzk = 0.09; // Breakdown knee sharpness (V)
        const brZero = Math.exp(-vbr / vzk);

        // Current as a strictly monotonic function of internal junction voltage vj
        function diodeCurrentAt(vj) {
            const fwdArg = clamp(vj / (nId * vt), -80, 48);
            const iShockley = isat * (Math.exp(fwdArg) - 1);
            const brArg = clamp((-vj - vbr) / vzk, -80, 42);
            const iBreakdown = -1e-3 * (Math.exp(brArg) - brZero);
            return iShockley + iBreakdown;
        }

        // Solve vj + diodeCurrentAt(vj) * rs = va via robust bisection
        let vj = va;
        if (rs > 0 && va !== 0) {
            let lo = va >= 0 ? 0 : Math.min(va, -vbr - 2.0);
            let hi = va >= 0 ? Math.min(va, mat.eg + 1.5) : 0;
            // Ensure bracket contains root
            while (lo + diodeCurrentAt(lo) * rs > va) lo -= 1.0;
            while (hi + diodeCurrentAt(hi) * rs < va) hi += 0.5;
            for (let iter = 0; iter < 55; iter++) {
                const mid = 0.5 * (lo + hi);
                const val = mid + diodeCurrentAt(mid) * rs;
                if (val < va) lo = mid;
                else hi = mid;
            }
            vj = 0.5 * (lo + hi);
        } else if (va === 0) {
            vj = 0;
        }

        const current = va === 0 ? 0 : diodeCurrentAt(vj);

        // Space-charge (depletion) layer physics
        const epsS = mat.epsR * EPS0; // F/cm
        const barrierV = Math.max(0.035, vbi - Math.min(vj, vbi - 0.035));
        const wCm = Math.sqrt((2 * epsS / Q) * (1 / na + 1 / nd) * barrierV);
        const xpCm = wCm * (nd / (na + nd));
        const xnCm = wCm * (na / (na + nd));
        const wUm = wCm * 1e4;
        const xpUm = xpCm * 1e4;
        const xnUm = xnCm * 1e4;
        const eMax = (2 * barrierV) / Math.max(wCm, 1e-9); // V/cm (points N -> P)
        const cjF = (epsS * area) / Math.max(wCm, 1e-9);   // Farads

        // Equilibrium width for comparison
        const wEqUm = Math.sqrt((2 * epsS / Q) * (1 / na + 1 / nd) * vbi) * 1e4;

        // Knee voltage (where forward current crosses 1 mA)
        const kneeV = clamp(nId * vt * Math.log(1e-3 / isat + 1), 0.15, mat.eg + 0.1);

        // Normalized drift vs diffusion flux indicators (0..1)
        const diffFlux = va >= 0
            ? clamp(Math.log10(1 + Math.max(0, current) / 1e-7) / 6, 0.08, 1)
            : clamp(0.08 * Math.exp(va / (4 * vt)), 0.005, 0.08);
        const driftFlux = va < -vbr + 0.2
            ? clamp(0.2 + Math.log10(1 + Math.abs(current) / 1e-4) / 3.5, 0.2, 1)
            : 0.08;

        // Operating regime classification
        let regime = 'Equilibrium';
        let regimeKey = 'eq';
        if (Math.abs(va) < 0.015) {
            regime = 'Thermal Equilibrium';
            regimeKey = 'eq';
        } else if (va > 0) {
            if (current >= 1e-3) {
                regime = 'Forward Conduction';
                regimeKey = 'forward';
            } else {
                regime = 'Forward · Sub-threshold';
                regimeKey = 'subthreshold';
            }
        } else {
            if (-va >= vbr * 0.96 || -current >= 5e-4) {
                regime = 'Reverse Breakdown';
                regimeKey = 'breakdown';
            } else {
                regime = 'Reverse Bias · Blocking';
                regimeKey = 'reverse';
            }
        }

        const power = Math.abs(va * current);
        const dynamicR = Math.abs(current) > 1e-9 ? (nId * vt) / Math.abs(current) + rs : Infinity;

        return {
            material: mat.id, materialName: mat.name, symbol: mat.symbol, eg: mat.eg,
            T, vt, ni, na, nd, va, vj, vbi, barrierV, vbr, kneeV,
            isat, current, power, dynamicR,
            wUm, xpUm, xnUm, wEqUm,
            eMax, cjF,
            diffFlux, driftFlux,
            regime, regimeKey,
            inBreakdown: regimeKey === 'breakdown'
        };
    }

    function sampleDiodeIV(rawConfig = {}, numPoints = 110) {
        const cfg = { ...DIODE_DEFAULTS, ...rawConfig };
        const vMin = -Math.max(cfg.vbr + 1.5, 8.0);
        const vMax = 1.5;
        const pts = [];
        for (let i = 0; i <= numPoints; i++) {
            const v = vMin + (vMax - vMin) * (i / numPoints);
            const r = solveDiode({ ...cfg, bias: v });
            pts.push({ v, i: r.current });
        }
        return pts;
    }

    // ─── 3. Bipolar Junction Transistor (BJT — NPN / PNP) Solver ──────────
    const BJT_DEFAULTS = {
        polarity: 'npn',   // 'npn' (primary) | 'pnp'
        vbe: 0.72,         // Applied |V_BE| drive (V_BE for NPN, V_EB for PNP): -1.5 .. +0.95
        vce: 5.0,          // Applied |V_CE| bias  (V_CE for NPN, V_EC for PNP):  0.0 .. 12.0
        baseWidth: 0.8,    // Metallurgical base width W_B (µm): 0.2 .. 3.0
        neExp: 19.0,       // log10(N_E): 17.0 .. 19.5
        nbExp: 16.0,       // log10(N_B): 15.0 .. 17.0
        ncExp: 15.0,       // log10(N_C): 14.0 .. 16.0
        betaNominal: 100,  // Nominal forward gain at baseline geometry/doping: 20 .. 300
        earlyVoltage: 100, // Early voltage V_A (V): 25 .. 200
        temperature: 300   // K: 220 .. 450
    };

    function solveBJT(rawConfig = {}) {
        const cfg = { ...BJT_DEFAULTS, ...rawConfig };
        const isPNP = cfg.polarity === 'pnp';
        const mat = MATERIALS.si;
        const T = clamp(Number(cfg.temperature) || 300, 180, 500);
        const vt = KB * T;
        const ni = Math.max(1, intrinsicDensity(T, mat));

        const ne = 10 ** clamp(Number(cfg.neExp) || 19, 16.5, 20);
        const nb = 10 ** clamp(Number(cfg.nbExp) || 16, 14.5, 17.5);
        const nc = 10 ** clamp(Number(cfg.ncExp) || 15, 13.5, 16.5);
        const wbUm = clamp(Number(cfg.baseWidth) || 0.8, 0.15, 4.0);
        const vaEarly = clamp(Number(cfg.earlyVoltage) || 100, 15, 300);
        const beta0 = clamp(Number(cfg.betaNominal) || 100, 10, 500);

        // Physics-coupled forward & reverse gains:
        // Wider base -> more recombination -> lower beta_F
        // Higher N_E / N_B -> higher emitter injection efficiency -> higher beta_F
        const geomLoss = 0.55 * (wbUm / 0.8) ** 1.55 + 0.45 * ((nb / ne) / 1e-3) ** 0.6;
        const betaF = clamp(beta0 / Math.max(0.15, geomLoss), 5, 600);
        const alphaF = betaF / (betaF + 1);
        const betaR = clamp(0.035 * betaF * (nc / 1e15) ** 0.25, 0.6, 15);
        const alphaR = betaR / (betaR + 1);

        // Transport saturation current I_S (calibrated to ~1e-14 A at 300 K, W_B = 0.8 µm)
        const niRatioSq = (ni / MATERIALS.si.ni300) ** 2;
        const isat = clamp(1.0e-14 * niRatioSq * (0.8 / wbUm) * (1e16 / nb) ** 0.35, 1e-22, 1e-4);

        const vbeApp = clamp(Number(cfg.vbe) || 0, -2.5, 1.2);
        const vceApp = clamp(Number(cfg.vce) || 0, -2.0, 15.0);

        // Internal terminal parasitic resistances for physically bounded currents
        const rb = 35.0; // Base spreading resistance (Ohm)
        const rc = 12.0; // Collector bulk resistance (Ohm)
        const re = 3.0;  // Emitter contact resistance (Ohm)

        function evalEM(vbe, vce) {
            const vbc = vbe - vce;
            const argF = clamp(vbe / vt, -60, 42);
            const argR = clamp(vbc / vt, -60, 42);
            const expF = Math.exp(argF);
            const expR = Math.exp(argR);
            const iF = isat * (expF - 1);
            const iR = isat * (expR - 1);
            const earlyFac = 1 + Math.max(0, vce) / vaEarly;

            const ic = iF * earlyFac - iR * (1 + 1 / betaR);
            const ib = iF / betaF + iR / betaR;
            const ie = ic + ib; // Exact KCL: I_E = I_B + I_C

            // Partial derivatives wrt vbe, vce (for Newton-Raphson)
            const diF_dvbe = (isat / vt) * expF;
            const diR_dvbe = (isat / vt) * expR;
            const diR_dvce = -diR_dvbe;
            const dEarly_dvce = vce > 0 ? 1 / vaEarly : 0;

            const dic_dvbe = diF_dvbe * earlyFac - diR_dvbe * (1 + 1 / betaR);
            const dic_dvce = iF * dEarly_dvce - diR_dvce * (1 + 1 / betaR);
            const dib_dvbe = diF_dvbe / betaF + diR_dvbe / betaR;
            const dib_dvce = diR_dvce / betaR;
            const die_dvbe = dic_dvbe + dib_dvbe;
            const die_dvce = dic_dvce + dib_dvce;

            return {
                vbe, vce, vbc, iF, iR, ic, ib, ie,
                dic_dvbe, dic_dvce, dib_dvbe, dib_dvce, die_dvbe, die_dvce
            };
        }

        // Solve coupled nonlinear terminal equations via damped 2D Newton-Raphson
        let vbeInt = clamp(vbeApp, -2.5, 0.72);
        let vceInt = clamp(vceApp, -2.0, 15.0);
        for (let iter = 0; iter < 50; iter++) {
            const em = evalEM(vbeInt, vceInt);
            const f1 = vbeInt + em.ib * rb + em.ie * re - vbeApp;
            const f2 = vceInt + em.ic * rc + em.ie * re - vceApp;
            if (Math.abs(f1) < 1e-10 && Math.abs(f2) < 1e-10) break;

            const j11 = 1 + em.dib_dvbe * rb + em.die_dvbe * re;
            const j12 = em.dib_dvce * rb + em.die_dvce * re;
            const j21 = em.dic_dvbe * rc + em.die_dvbe * re;
            const j22 = 1 + em.dic_dvce * rc + em.die_dvce * re;
            const det = j11 * j22 - j12 * j21;
            if (Math.abs(det) < 1e-18) break;

            let dVbe = -(j22 * f1 - j12 * f2) / det;
            let dVce = -(-j21 * f1 + j11 * f2) / det;
            const maxStep = 2.5 * vt;
            const stepScale = Math.min(1, maxStep / Math.max(Math.abs(dVbe), Math.abs(dVce), 1e-12));
            vbeInt += dVbe * stepScale;
            vceInt += dVce * stepScale;
        }

        const em = evalEM(vbeInt, vceInt);
        const vbcInt = em.vbc;
        const vbcApp = vbeApp - vceApp;

        // Junction built-in potentials & dynamic depletion widths
        const epsS = mat.epsR * EPS0;
        const vbiEB = clamp(vt * Math.log((ne * nb) / (ni * ni)), 0.15, mat.eg - 0.02);
        const vbiCB = clamp(vt * Math.log((nb * nc) / (ni * ni)), 0.15, mat.eg - 0.02);

        const barrierEB = Math.max(0.04, vbiEB - Math.min(vbeInt, vbiEB - 0.04));
        const barrierCB = Math.max(0.04, vbiCB - Math.min(vbcInt, vbiCB - 0.04));

        const wEBCm = Math.sqrt((2 * epsS / Q) * (1 / ne + 1 / nb) * barrierEB);
        const wCBCm = Math.sqrt((2 * epsS / Q) * (1 / nb + 1 / nc) * barrierCB);

        const wEBUm = wEBCm * 1e4;
        const wCBUm = wCBCm * 1e4;

        // Penetrations into neutral Base (Early Effect!)
        const xBaseEB = wEBUm * (ne / (ne + nb));
        const xBaseCB = wCBUm * (nc / (nb + nc));
        const wbEffUm = Math.max(0.06, wbUm - 0.45 * xBaseEB - 0.55 * xBaseCB);
        const punchThrough = wbEffUm <= 0.08;

        // Operating Region classification
        const ebForward = vbeInt > 0.48 && em.iF > 1e-6;
        const cbForward = vbcInt > 0.42 && em.iR > 1e-6;
        let region = 'Cutoff';
        let regionKey = 'cutoff';
        if (!ebForward && !cbForward) {
            region = 'Cutoff (OFF)';
            regionKey = 'cutoff';
        } else if (ebForward && !cbForward) {
            region = 'Forward-Active';
            regionKey = 'active';
        } else if (ebForward && cbForward) {
            region = 'Saturation';
            regionKey = 'saturation';
        } else {
            region = 'Reverse-Active';
            regionKey = 'reverse';
        }

        const ic = em.ic;
        const ib = em.ib;
        const ie = em.ie;
        const effectiveGain = Math.abs(ib) > 1e-11 ? ic / ib : 0;
        const gm = Math.max(0, ic) / vt; // S (A/V)
        const power = Math.abs(vceApp * ic) + Math.abs(vbeApp * ib);
        const recombFrac = 1 - alphaF;

        // Signed terminal voltages in standard E=0 reference:
        // For NPN: V_B = +vbeApp, V_C = +vceApp
        // For PNP: V_B = -vbeApp, V_C = -vceApp (so V_EB = +vbeApp, V_EC = +vceApp)
        const sign = isPNP ? -1 : 1;

        return {
            polarity: isPNP ? 'pnp' : 'npn',
            isPNP,
            T, vt, ni, ne, nb, nc, wbUm, wbEffUm, punchThrough,
            betaF, betaR, alphaF, alphaR, recombFrac, effectiveGain,
            vbeApp, vceApp, vbcApp,
            vbeSigned: sign * vbeApp,
            vceSigned: sign * vceApp,
            vbcSigned: sign * vbcApp,
            vbeInt, vceInt, vbcInt,
            vbiEB, vbiCB, barrierEB, barrierCB,
            wEBUm, wCBUm, xBaseEB, xBaseCB,
            ic, ib, ie,
            iF: em.iF, iR: em.iR,
            gm, power,
            region, regionKey
        };
    }

    function sampleBJTOutputCurves(rawConfig = {}, numPoints = 64) {
        const cfg = { ...BJT_DEFAULTS, ...rawConfig };
        const vbeLevels = [0.64, 0.68, 0.72, 0.76, 0.80];
        const vceMax = 12.0;
        return vbeLevels.map(vbeVal => {
            const points = [];
            let ibRef = 0;
            for (let i = 0; i <= numPoints; i++) {
                // Denser sampling in saturation knee (0..1 V)
                const u = i / numPoints;
                const vce = u < 0.35 ? (u / 0.35) * 1.0 : 1.0 + ((u - 0.35) / 0.65) * (vceMax - 1.0);
                const r = solveBJT({ ...cfg, vbe: vbeVal, vce });
                if (i === numPoints) ibRef = r.ib;
                points.push({ vce, ic: r.ic });
            }
            return { vbe: vbeVal, ibRef, points };
        });
    }

    // ─── Legacy Discrete Crystal Model (preserved for unit test compatibility) ─
    class Crystal {
        constructor(config) {
            this.config = { ...config };
            this.seed = 7341;
            this.serial = 0;
            this.time = 0;
            this.event = null;
            this.lastEvent = null;
            this.settleUntil = 0;
            this.free = [];
            this.pending = [];
            this.netOut = 0;
            this.contactCount = 0;
            this.followHole = null;
            this.followElectron = null;
            this.atoms = [];
            this.slots = [];
            this.bonds = [];
            this.dopants = [];
            this.message = 'Each bond holds two shared electrons. Warm the crystal, add a dopant, or apply voltage.';
            for (let row = 0; row < 4; row++) for (let col = 0; col < 7; col++) {
                this.atoms.push({ id: row * 7 + col, row, col, x: .1 + col * .8 / 6, y: .17 + row * .66 / 3, kind: 'si' });
            }
            for (const atom of this.atoms) {
                if (atom.col < 6) this.addBond(atom, this.atoms[atom.id + 1]);
                if (atom.row < 3) this.addBond(atom, this.atoms[atom.id + 7]);
            }
            this.initialElectrons = this.slots.length;
        }
        random() { this.seed = (1664525 * this.seed + 1013904223) >>> 0; return this.seed / 4294967296; }
        id() { return `e${++this.serial}`; }
        addBond(a, b) {
            const bond = { id: this.bonds.length, a: a.id, b: b.id, slots: [] };
            for (let i = 0; i < 2; i++) {
                const slot = { id: this.slots.length, bond: bond.id, x: (a.x + b.x) / 2 + (a.col === b.col ? (i ? .008 : -.008) : 0),
                    y: (a.y + b.y) / 2 + (a.row === b.row ? (i ? .012 : -.012) : 0), electron: this.id(), reserved: null };
                bond.slots.push(slot.id); this.slots.push(slot);
            }
            this.bonds.push(bond);
        }
        holes() { return this.slots.filter(s => s.electron === null && s.reserved === null); }
        occupied() { return this.slots.filter(s => s.electron !== null && s.reserved === null); }
        counts() {
            return { bound: this.slots.filter(s => s.electron !== null).length,
                free: this.free.length, holes: this.holes().length,
                donorBound: this.dopants.filter(d => d.kind === 'donor' && d.electron).length };
        }
        invariant() {
            const ids = [...this.slots.map(s => s.electron).filter(Boolean), ...this.free.map(e => e.id),
                ...this.dopants.filter(d => d.kind === 'donor' && d.electron).map(d => d.electron)];
            return { unique: new Set(ids).size === ids.length,
                conserved: ids.length + this.netOut === this.initialElectrons,
                electrons: ids.length, expected: this.initialElectrons - this.netOut };
        }
        choose(items) { return items[Math.floor(this.random() * items.length)]; }
        donorPosition(atom) { return { x: atom.x + .025, y: atom.y - .045 }; }
        neighbors(hole, occupied) {
            const target = this.bonds[hole.bond];
            return occupied.filter(s => {
                const b = this.bonds[s.bond];
                return b.id !== target.id && [b.a, b.b].some(id => id === target.a || id === target.b);
            });
        }
        makeFree(id, from) {
            this.free.push({ id, x: from.x, y: from.y, vx: (this.random() - .5) * .11, vy: (this.random() - .5) * .1, age: 0 });
        }
        addDopant(kind, atomId) {
            this.finishEvent();
            const hosts = this.atoms.filter(a => a.kind === 'si');
            const atom = hosts.find(a => a.id === atomId) || this.choose(hosts.filter(a => a.col > 0 && a.col < 6)) || hosts[0];
            if (!atom) return false;
            const d = { atom: atom.id, kind, ionized: false, electron: null, slot: null };
            if (kind === 'donor') { d.electron = this.id(); this.initialElectrons++; }
            else {
                const bond = this.bonds.find(b => (b.a === atom.id || b.b === atom.id) && b.slots.some(i => this.slots[i].electron && this.slots[i].reserved === null));
                if (!bond) return false;
                const slot = bond.slots.map(i => this.slots[i]).find(s => s.electron && s.reserved === null);
                slot.electron = null; slot.reserved = atom.id; d.slot = slot.id;
                this.initialElectrons--;
            }
            atom.kind = kind; this.dopants.push(d);
            this.message = kind === 'donor' ? 'Phosphorus replaces silicon: four electrons bond; its extra electron starts weakly bound.'
                : 'Boron replaces silicon with one fewer valence electron. Its empty acceptor state can capture a bond electron.';
            return true;
        }
        start(type, from, to, electron, extra = {}) {
            const field = Math.abs(solve(this.config).field);
            const duration = type === 'hop' ? 2.8 - .3 * clamp(field / 1000, 0, 1) : type === 'acceptor' || type === 'recombine' ? 2.5 : 1.8;
            this.event = { type, from: { x: from.x, y: from.y }, to: { x: to.x, y: to.y }, electron, progress: 0, duration, ...extra };
            const messages = {
                excite: 'Heat excites a bound electron. It enters the conduction band and leaves an empty bond state.',
                recombine: 'A conduction electron fills an empty bond. The free electron and hole disappear together.',
                hop: 'Watch the electron fill the empty slot. Its old slot becomes the next hole.',
                donor: 'The donor releases its extra electron into the conduction band. The positive donor ion stays fixed.',
                acceptor: 'A bond electron fills the acceptor state. Its old bond now contains a mobile hole; the acceptor becomes negative.',
                donorCapture: 'On cooling, a donor recaptures an electron and becomes neutral.',
                acceptorRelease: 'On cooling, the acceptor releases its captured electron and becomes neutral.',
                contactFill: 'A contact electron fills this hole. A separate electron will leave at the opposite contact.',
                contactExtract: 'This bond electron leaves through the contact, creating a new hole in the sample.'
            };
            this.message = messages[type];
            if (type === 'hop') this.followHole = extra.destination;
        }
        finishEvent() {
            const e = this.event;
            if (!e) return;
            const source = e.source === undefined ? null : this.slots[e.source];
            const destination = e.destination === undefined ? null : this.slots[e.destination];
            const dopant = e.dopant === undefined ? null : this.dopants[e.dopant];
            if (e.type === 'excite') { source.electron = null; this.makeFree(e.electron, e.to); this.followHole = source.id; this.followElectron = e.electron; }
            if (e.type === 'hop') { destination.electron = source.electron; source.electron = null; this.followHole = source.id; }
            if (e.type === 'recombine') { this.free = this.free.filter(p => p.id !== e.electron); destination.electron = e.electron; }
            if (e.type === 'donor') { dopant.electron = null; dopant.ionized = true; this.makeFree(e.electron, e.to); this.followElectron = e.electron; }
            if (e.type === 'acceptor') { source.electron = null; destination.electron = e.electron; dopant.ionized = true; this.followHole = source.id; }
            if (e.type === 'donorCapture') {
                if (source) source.electron = null; else this.free = this.free.filter(p => p.id !== e.electron);
                dopant.electron = e.electron; dopant.ionized = false;
            }
            if (e.type === 'acceptorRelease') {
                source.electron = null; dopant.ionized = false;
                if (destination) destination.electron = e.electron; else this.makeFree(e.electron, e.to);
            }
            if (e.type === 'contactFill') { destination.electron = e.electron; this.netOut--; this.pendingHoleContact = e.exitSide; this.contactCount++; }
            if (e.type === 'contactExtract') { source.electron = null; this.netOut++; this.pendingHoleContact = null; this.followHole = source.id; this.contactCount++; }
            this.followElectron = e.type === 'contactExtract' ? null : e.electron;
            this.lastEvent = { ...e, progress: 1 };
            this.event = null;
            this.settleUntil = this.time + (['hop', 'acceptor', 'recombine'].includes(e.type) ? 1.15 : .65);
        }
        nextEvent(preferHop = false) {
            if (this.event) return;
            const physics = solve(this.config);
            const holes = this.holes(), occupied = this.occupied();
            if (this.pendingHoleContact !== undefined && this.pendingHoleContact !== null) {
                const left = this.pendingHoleContact === 'left';
                const source = occupied.slice().sort((a, b) => left ? a.x - b.x : b.x - a.x)[0];
                if (source) this.start('contactExtract', source, { x: left ? 0 : 1, y: source.y }, source.electron, { source: source.id });
                return;
            }
            for (const kind of ['donor', 'acceptor']) {
                const group = this.dopants.filter(d => d.kind === kind);
                const target = Math.round(group.length * physics.fraction);
                const active = group.filter(d => d.ionized);
                if (active.length < target) {
                    const d = group.find(d => !d.ionized), atom = this.atoms[d.atom], index = this.dopants.indexOf(d);
                    if (kind === 'donor') this.start('donor', this.donorPosition(atom), { x: atom.x + .055, y: atom.y - .09 }, d.electron, { dopant: index });
                    else {
                        const dest = this.slots[d.slot];
                        const source = this.neighbors(dest, occupied).sort((a, b) => Math.hypot(a.x - dest.x, a.y - dest.y) - Math.hypot(b.x - dest.x, b.y - dest.y))[0];
                        if (source) this.start('acceptor', source, dest, source.electron, { source: source.id, destination: dest.id, dopant: index });
                    }
                    return;
                }
                if (active.length > target) {
                    const d = active[0], atom = this.atoms[d.atom], index = this.dopants.indexOf(d);
                    if (kind === 'donor') {
                        const source = this.free[0] || occupied[0];
                        if (source) this.start('donorCapture', source, this.donorPosition(atom), source.electron || source.id,
                            { dopant: index, ...(source.electron ? { source: source.id } : {}) });
                    } else {
                        const source = this.slots[d.slot], dest = holes[0];
                        this.start('acceptorRelease', source, dest || { x: atom.x + .04, y: atom.y - .07 }, source.electron,
                            { dopant: index, source: source.id, ...(dest ? { destination: dest.id } : {}) });
                    }
                    return;
                }
            }
            const donorCount = this.dopants.filter(d => d.kind === 'donor' && d.ionized).length;
            const acceptorCount = this.dopants.filter(d => d.kind === 'acceptor' && d.ionized).length;
            const thermal = clamp(Math.round((Math.log10(Math.max(physics.ni, 1)) - 7) / 1.6), 0, 7);
            const targetN = Math.max(0, donorCount - acceptorCount) + thermal;
            const targetP = Math.max(0, acceptorCount - donorCount) + thermal;
            if (this.free.length > targetN && holes.length > targetP) {
                this.recombine(holes[0]); return;
            }
            if (this.free.length + this.pending.length < targetN && holes.length < targetP) {
                const source = this.choose(occupied);
                if (source) this.start('excite', source, { x: clamp(source.x + .04, .08, .92), y: clamp(source.y - .08, .12, .9) }, source.electron, { source: source.id });
                return;
            }
            if (!preferHop && thermal > 0 && this.free.length && holes.length && this.random() < .13) {
                this.recombine(this.choose(holes)); return;
            }
            if (holes.length && occupied.length) {
                const hole = holes.find(s => s.id === this.followHole) || this.choose(holes);
                const direction = Math.sign(physics.field);
                if (direction && (direction > 0 ? hole.x > .82 : hole.x < .18)) {
                    this.start('contactFill', { x: direction > 0 ? 1 : 0, y: hole.y }, hole, this.id(),
                        { destination: hole.id, exitSide: direction > 0 ? 'left' : 'right' });
                    return;
                }
                const candidates = this.neighbors(hole, occupied);
                let source;
                if (direction) source = candidates.filter(s => (s.x - hole.x) * direction > .025).sort((a,b) =>
                    Math.abs(a.y-hole.y)-Math.abs(b.y-hole.y) || Math.hypot(a.x-hole.x,a.y-hole.y)-Math.hypot(b.x-hole.x,b.y-hole.y))[0];
                if (!source) source = this.choose(candidates);
                if (source) this.start('hop', source, hole, source.electron, { source: source.id, destination: hole.id });
            }
        }
        recombine(hole) {
            const electron = hole && this.free.slice().sort((a,b) => Math.hypot(a.x-hole.x,a.y-hole.y)-Math.hypot(b.x-hole.x,b.y-hole.y))[0];
            if (electron && hole) this.start('recombine', electron, hole, electron.id, { destination: hole.id });
        }
        tick(dt) {
            this.time += dt;
            const physics = solve(this.config);
            for (const p of this.free.slice()) {
                if (this.event?.electron === p.id) continue;
                p.age += dt;
                if (this.random() < dt * 3) { p.vx = (this.random() - .5) * .14; p.vy = (this.random() - .5) * .13; }
                p.x += (p.vx - clamp(physics.field / 1000, -1, 1) * .16) * dt;
                p.y += p.vy * dt;
                if (p.y < .1 || p.y > .9) { p.y = clamp(p.y, .1, .9); p.vy *= -1; }
                if (p.x < .035 || p.x > .965) {
                    if (physics.field) {
                        this.free = this.free.filter(e => e.id !== p.id);
                        this.netOut++; this.contactCount++;
                        this.pending.push({ delay: .25, y: p.y });
                    } else { p.x = clamp(p.x, .035, .965); p.vx *= -1; }
                }
            }
            for (const p of this.pending.slice()) {
                p.delay -= dt;
                if (p.delay <= 0) {
                    this.makeFree(this.id(), { x: physics.field >= 0 ? .96 : .04, y: p.y });
                    this.netOut--; this.contactCount++; this.pending.splice(this.pending.indexOf(p), 1);
                }
            }
            if (!this.event && this.time >= this.settleUntil) this.nextEvent();
            if (this.event) {
                this.event.progress = Math.min(1, this.event.progress + dt / this.event.duration);
                if (this.event.progress >= 1) this.finishEvent();
            }
        }
        step() { if (!this.event) this.nextEvent(true); this.finishEvent(); }
    }

    const api = {
        MATERIALS, DIODE_DEFAULTS, BJT_DEFAULTS,
        Crystal, solve, solveDiode, sampleDiodeIV, solveBJT, sampleBJTOutputCurves,
        intrinsicDensity, density, clamp
    };
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    else root.SemiconductorModel = api;
})(typeof window !== 'undefined' ? window : globalThis);
