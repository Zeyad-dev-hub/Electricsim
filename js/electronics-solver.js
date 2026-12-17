(function (root) {
    'use strict';

    const PropagatorMod = (typeof module !== 'undefined' && module.exports && typeof require === 'function')
        ? require('./logic-propagator.js')
        : (root.LogicPropagator || null);
    const SimCore = (typeof module !== 'undefined' && module.exports && typeof require === 'function')
        ? require('./sim-core.js')
        : (root.SimCore || null);
    const _hybridTopoCache = new WeakMap();
    const _scopeBufferCache = new Map();
    const _meterRmsCache = new Map();

    // =========================================================================
    // ELECTRONSIM — UNIFIED HYBRID ANALOG + DIGITAL ELECTRONICS BENCH SOLVER
    // =========================================================================
    // Computes real DC node voltages (V), branch currents (mA), LED/RGB brightness,
    // DC Motor RPM & polarity, Potentiometer voltage dividers, NPN 2N2222 BJT
    // switching, Digital Multimeter (V/mA/Ohm), Breadboard internal strip ties &
    // automatic component plug-in snapping, 17x 74xx DIP IC logic (4.0V-5.5V safe
    // window), and authentic component overload/corruption diagnostics.

    const LED_VF = {
        red: 2.0,
        amber: 2.1,
        emerald: 2.2,
        cyan: 3.0
    };

    const RGB_VF = {
        r: 2.0,
        g: 2.2,
        b: 3.0
    };

    // -------------------------------------------------------------------------
    // 1. BREADBOARD GEOMETRY & INTERNAL STRIP MAPPING (TRUE 0.1" = 36px DIP SCALE!)
    // -------------------------------------------------------------------------
    // Unified physical scale: 0.1" (2.54 mm) hole pitch = 36 px (~14.17 px/mm).
    // Half-size breadboard: 30 columns (x = -540..+504, step 36px; col 16 = 0!)
    //   Top rails: + at y=-324, - at y=-288  (EXACT 2U = 72px gap to Row a so vertical resistors plug directly from rail to 5-point strip!)
    //   Top strips a..e: y = -216, -180, -144, -108, -72  (Row e = -72 matches DIP-14/16 top pins!)
    //   Center DIP trough: y = -72..+72 (EXACT width of every 74xx DIP-14/16 IC!)
    //   Bottom strips f..j: y = +72, +108, +144, +180, +216 (Row f = +72 matches DIP-14/16 bottom pins!)
    //   Bottom rails: + at y=+288, - at y=+324 (EXACT 2U = 72px gap from Row j!)
    // Mini breadboard: 17 columns (x = -288..+288, step 36px), a..e and f..j strips only.

    function getBreadboardSpec(variant = 'half') {
        if (variant === 'mini') {
            return {
                variant: 'mini',
                cols: 17,
                startX: -288,
                pitch: 36,
                hasRails: false,
                width: 684,
                height: 516,
                topRows: [-216, -180, -144, -108, -72],
                botRows: [72, 108, 144, 180, 216]
            };
        }
        return {
            variant: 'half',
            cols: 30,
            startX: -540,
            pitch: 36,
            hasRails: true,
            width: 1188,
            height: 740,
            topRailPosY: -324,
            topRailNegY: -288,
            topRows: [-216, -180, -144, -108, -72],
            botRows: [72, 108, 144, 180, 216],
            botRailPosY: 288,
            botRailNegY: 324
        };
    }

    function rotateLocalPt(lx, ly, deg = 0) {
        const r = ((deg || 0) % 360 + 360) % 360;
        if (r === 90) return { x: -ly, y: lx };
        if (r === 180) return { x: -lx, y: -ly };
        if (r === 270) return { x: ly, y: -lx };
        return { x: lx, y: ly };
    }

    const _breadboardHolesCache = new Map();

    function getBreadboardHoles(comp) {
        const variant = comp.variant || 'half';
        const rot = comp.rotation || 0;
        const cx = comp.position.x;
        const cy = comp.position.y;
        const cacheKey = `${comp.id}|${variant}|${cx}|${cy}|${rot}`;
        const cached = _breadboardHolesCache.get(cacheKey);
        if (cached) return cached;

        const spec = getBreadboardSpec(variant);
        const holes = [];
        const rowNamesTop = ['a', 'b', 'c', 'd', 'e'];
        const rowNamesBot = ['f', 'g', 'h', 'i', 'j'];

        const addHole = (pinId, lx, ly, stripId, role, title) => {
            const p = rotateLocalPt(lx, ly, rot);
            holes.push({
                key: `${comp.id}:${pinId}`,
                compId: comp.id,
                pin: pinId,
                lx,
                ly,
                x: cx + p.x,
                y: cy + p.y,
                dir: { dx: 0, dy: 0 },
                role,
                stripId: `${comp.id}:${stripId}`,
                title,
                isBreadboardHole: true
            });
        };

        for (let c = 0; c < spec.cols; c++) {
            const lx = spec.startX + c * spec.pitch;
            const colNum = c + 1;
            for (let r = 0; r < 5; r++) {
                const rn = rowNamesTop[r];
                addHole(`${rn}${colNum}`, lx, spec.topRows[r], `top_${colNum}`, 'io', `Breadboard ${rn.toUpperCase()}${colNum} (Top Strip ${colNum})`);
            }
            for (let r = 0; r < 5; r++) {
                const rn = rowNamesBot[r];
                addHole(`${rn}${colNum}`, lx, spec.botRows[r], `bot_${colNum}`, 'io', `Breadboard ${rn.toUpperCase()}${colNum} (Bottom Strip ${colNum})`);
            }
        }

        if (spec.hasRails) {
            // 25 rail holes arranged in 5 complete groups of 5 (matching real 400-point breadboards & Half_Breadboard.svg!)
            let railIdx = 1;
            for (let c = 0; c < spec.cols; c++) {
                // Skip divider gaps between the 5 five-hole rail groups (cols 0, 6, 12, 18, 24 -> keeps 5×5 = 25 holes on cols 2..6, 8..12, 14..18, 20..24, 26..30!)
                if (c === 0 || c === 6 || c === 12 || c === 18 || c === 24) continue;
                const lx = spec.startX + c * spec.pitch;
                addHole(`tp${railIdx}`, lx, spec.topRailPosY, 'rail_top_pos', 'vcc', `Breadboard Top + Rail #${railIdx}`);
                addHole(`tn${railIdx}`, lx, spec.topRailNegY, 'rail_top_neg', 'gnd', `Breadboard Top − Rail #${railIdx}`);
                addHole(`bp${railIdx}`, lx, spec.botRailPosY, 'rail_bot_pos', 'vcc', `Breadboard Bottom + Rail #${railIdx}`);
                addHole(`bn${railIdx}`, lx, spec.botRailNegY, 'rail_bot_neg', 'gnd', `Breadboard Bottom − Rail #${railIdx}`);
                railIdx++;
            }
        }
        if (_breadboardHolesCache.size > 32) _breadboardHolesCache.clear();
        _breadboardHolesCache.set(cacheKey, holes);
        return holes;
    }

    // -------------------------------------------------------------------------
    // 2. RESISTOR 4-BAND EIA COLOR CODE CALCULATOR
    // -------------------------------------------------------------------------
    const BAND_COLORS = [
        '#111111', // 0 Black
        '#7c3f1d', // 1 Brown
        '#dc2626', // 2 Red
        '#f97316', // 3 Orange
        '#eab308', // 4 Yellow
        '#16a34a', // 5 Green
        '#2563eb', // 6 Blue
        '#9333ea', // 7 Violet
        '#6b7280', // 8 Grey
        '#f8fafc'  // 9 White
    ];
    const MULT_COLORS = {
        '-2': '#cbd5e1', // Silver (0.01)
        '-1': '#d4af37', // Gold (0.1)
        0: '#111111',
        1: '#7c3f1d',
        2: '#dc2626',
        3: '#f97316',
        4: '#eab308',
        5: '#16a34a',
        6: '#2563eb',
        7: '#9333ea'
    };

    function getResistorBands(ohms) {
        const val = Math.max(1, Math.min(99e6, Number(ohms) || 220));
        let exp = Math.floor(Math.log10(val)) - 1;
        let sig = Math.round(val / Math.pow(10, exp));
        if (sig >= 100) {
            sig = Math.round(sig / 10);
            exp += 1;
        }
        if (sig < 10) {
            sig = sig * 10;
            exp -= 1;
        }
        const d1 = Math.max(0, Math.min(9, Math.floor(sig / 10)));
        const d2 = Math.max(0, Math.min(9, sig % 10));
        const multKey = Math.max(-2, Math.min(7, exp));
        return [
            BAND_COLORS[d1],
            BAND_COLORS[d2],
            MULT_COLORS[multKey] || '#111111',
            '#d4af37' // Gold ±5% tolerance band
        ];
    }

    function formatOhms(ohms) {
        const v = Number(ohms);
        if (!Number.isFinite(v)) return '—';
        if (v >= 1e6) return `${+(v / 1e6).toPrecision(3)} MΩ`;
        if (v >= 1e3) return `${+(v / 1e3).toPrecision(3)} kΩ`;
        return `${+v.toPrecision(3)} Ω`;
    }

    function formatCurrentMa(ma) {
        const a = Math.abs(ma);
        if (!Number.isFinite(a)) return '—';
        if (a >= 1000) return `${(ma / 1000).toFixed(2)} A`;
        if (a < 0.05 && a > 1e-4) return `${(ma * 1000).toFixed(0)} µA`;
        return `${ma.toFixed(1)} mA`;
    }

    function formatFarads(farads) {
        const v = Math.abs(Number(farads));
        if (!Number.isFinite(v) || v <= 0) return '—';
        if (v >= 1e-3) return `${+(v * 1e3).toPrecision(3)} mF`;
        if (v >= 1e-6) return `${+(v * 1e6).toPrecision(3)} µF`;
        if (v >= 1e-9) return `${+(v * 1e9).toPrecision(3)} nF`;
        return `${+(v * 1e12).toPrecision(3)} pF`;
    }

    function formatHenrys(henrys) {
        const v = Math.abs(Number(henrys));
        if (!Number.isFinite(v) || v <= 0) return '—';
        if (v >= 1) return `${+v.toPrecision(3)} H`;
        if (v >= 1e-3) return `${+(v * 1e3).toPrecision(3)} mH`;
        return `${+(v * 1e6).toPrecision(3)} µH`;
    }

    function getCapacitorEIA(farads) {
        const pf = Math.max(10, Math.round((Number(farads) || 100e-9) * 1e12));
        let exp = Math.floor(Math.log10(pf)) - 1;
        let sig = Math.round(pf / Math.pow(10, exp));
        if (sig >= 100) { sig = Math.round(sig / 10); exp += 1; }
        if (sig < 10) { sig *= 10; exp -= 1; }
        return `${String(sig).padStart(2, '0')}${Math.max(0, Math.min(9, exp))}`;
    }

    function computeLdrOhms(lightPct) {
        const pct = Math.max(0, Math.min(100, Number(lightPct ?? 50)));
        return 100000 * Math.pow(200 / 100000, pct / 100);
    }

    function computeThermistorOhms(tempC, r25 = 10000, beta = 3950) {
        const c = Math.max(-40, Math.min(150, Number(tempC ?? 25)));
        const tK = c + 273.15;
        return r25 * Math.exp(beta * (1 / tK - 1 / 298.15));
    }

    function computeTmp36Volts(tempC) {
        const c = Math.max(-40, Math.min(125, Number(tempC ?? 25)));
        return Math.max(0.1, Math.min(1.75, 0.5 + 0.01 * c));
    }

    // -------------------------------------------------------------------------
    // 3. LINEAR SOLVER (Row-Equilibrated Float64Array LU via SimCore)
    // -------------------------------------------------------------------------
    function solveLinearSystem(A, b) {
        const n = b.length;
        if (n === 0) return [];
        if (SimCore && typeof SimCore.solveDenseEquilibrated === 'function') {
            const flat = new Float64Array(n * n);
            for (let i = 0; i < n; i++) {
                const row = A[i];
                const off = i * n;
                for (let j = 0; j < n; j++) flat[off + j] = row[j];
            }
            return SimCore.solveDenseEquilibrated(flat, b, n);
        }
        const M = new Array(n);
        for (let i = 0; i < n; i++) {
            const row = new Float64Array(n + 1);
            for (let j = 0; j < n; j++) row[j] = A[i][j];
            row[n] = b[i];
            M[i] = row;
        }
        for (let col = 0; col < n; col++) {
            let pivotRow = col;
            let maxAbs = Math.abs(M[col][col]);
            for (let r = col + 1; r < n; r++) {
                const v = Math.abs(M[r][col]);
                if (v > maxAbs) { maxAbs = v; pivotRow = r; }
            }
            if (maxAbs < 1e-15) continue;
            if (pivotRow !== col) { const tmp = M[col]; M[col] = M[pivotRow]; M[pivotRow] = tmp; }
            const piv = M[col][col];
            const rowC = M[col];
            for (let r = col + 1; r < n; r++) {
                const rowR = M[r];
                const factor = rowR[col] / piv;
                if (Math.abs(factor) < 1e-18) continue;
                rowR[col] = 0;
                for (let j = col + 1; j <= n; j++) rowR[j] -= factor * rowC[j];
            }
        }
        const x = new Float64Array(n);
        for (let i = n - 1; i >= 0; i--) {
            const piv = M[i][i];
            if (Math.abs(piv) < 1e-15) { x[i] = 0; continue; }
            let sum = M[i][n];
            for (let j = i + 1; j < n; j++) sum -= M[i][j] * x[j];
            x[i] = sum / piv;
        }
        return x;
    }

    // -------------------------------------------------------------------------
    // 4. HYBRID ANALOG + DIGITAL SOLVER
    // -------------------------------------------------------------------------
    /**
     * Evaluates a full Electronics Lab document with real analog voltages/currents,
     * breadboard plug-in connectivity, 17x 74xx DIP ICs, and component overload checks.
     *
     * @param {object} doc - Electronics bench document
     * @param {object} helpers - { IC_CATALOG, evalSingleGate, allICPins, getComponentPins, evalMsiIC }
     */
    function evaluateHybridBench(doc, helpers, simOpts = {}) {
        const { IC_CATALOG, evalSingleGate, allICPins } = helpers;
        const dt = Math.max(0, Number(simOpts?.dt) || 0);
        const pins = allICPins(doc);

        // 4.1 Build or reuse cached static topology (wires, breadboard strips, snapped pins, islandParent, MNA indices & analogPinNetSet)
        const compsList = doc.components || [];
        const wiresList = doc.wires || [];
        let topoSig = `${doc.autoPower ? 1 : 0}|${pins.size}|${compsList.length}|${wiresList.length}|`;
        for (let i = 0; i < compsList.length; i++) {
            const c = compsList[i];
            const bitsStr = Array.isArray(c.bits) ? c.bits.join(',') : '';
            topoSig += `${c.id}:${c.kind}:${c.model || ''}:${c.position?.x},${c.position?.y},${c.rotation || 0}:${c.closed ? 1 : 0}:${c.pressed ? 1 : 0}:${c.positionThrow || c.throwPos || ''}:${bitsStr}:${c.tilted ? 1 : 0}:${c.enabled === false ? 0 : 1}:${c.blown ? 1 : 0};`;
        }
        for (let i = 0; i < wiresList.length; i++) {
            const w = wiresList[i];
            topoSig += `${w.from}>${w.to};`;
        }

        let topo = _hybridTopoCache.get(doc);
        const topoChanged = !topo || topo.sig !== topoSig;
        if (topoChanged) {
            for (const c of compsList) {
                if (c.kind === 'capacitor' || c.kind === 'capacitor_elec' || c.kind === 'inductor') {
                    c._trapReady = false;
                }
            }
        }
        if (topoChanged) {
            const parent = new Map();
            const find = k => {
                let r = k;
                while (parent.get(r) !== r) r = parent.get(r);
                let cur = k;
                while (cur !== r) {
                    const nxt = parent.get(cur);
                    parent.set(cur, r);
                    cur = nxt;
                }
                return r;
            };
            const union = (a, b) => {
                if (!parent.has(a) || !parent.has(b)) return;
                const ra = find(a);
                const rb = find(b);
                if (ra !== rb) parent.set(rb, ra);
            };

            for (const k of pins.keys()) parent.set(k, k);

            const wireConnectedPins = new Set();
            const pluggedPinMap = new Map();
            const breadboardHoleSpatial = new Map();
            const breadboardStripReps = new Map();
            const breadboardNets = new Map();

            for (const p of pins.values()) {
                if (p.isBreadboardHole) {
                    const coordKey = `${Math.round(p.x)},${Math.round(p.y)}`;
                    breadboardHoleSpatial.set(coordKey, p);
                    if (!breadboardStripReps.has(p.stripId)) {
                        breadboardStripReps.set(p.stripId, p.key);
                        breadboardNets.set(p.stripId, new Set([p.key]));
                    } else {
                        union(breadboardStripReps.get(p.stripId), p.key);
                        breadboardNets.get(p.stripId).add(p.key);
                    }
                }
            }

            if (breadboardHoleSpatial.size > 0) {
                for (const p of pins.values()) {
                    if (p.isBreadboardHole) continue;
                    const coordKey = `${Math.round(p.x)},${Math.round(p.y)}`;
                    let hole = breadboardHoleSpatial.get(coordKey);
                    if (!hole) {
                        for (let dx = -4; dx <= 4 && !hole; dx++) {
                            for (let dy = -4; dy <= 4 && !hole; dy++) {
                                if (dx === 0 && dy === 0) continue;
                                hole = breadboardHoleSpatial.get(`${Math.round(p.x) + dx},${Math.round(p.y) + dy}`);
                            }
                        }
                    }
                    if (hole) {
                        union(p.key, hole.key);
                        pluggedPinMap.set(p.key, hole.key);
                    }
                }
            }

            for (const w of wiresList) {
                if (pins.has(w.from) && pins.has(w.to)) {
                    union(w.from, w.to);
                    wireConnectedPins.add(w.from);
                    wireConnectedPins.add(w.to);
                }
            }

            const stripOccupancy = new Map();
            for (const holeKey of pluggedPinMap.values()) {
                const hole = pins.get(holeKey);
                if (hole) stripOccupancy.set(hole.stripId, (stripOccupancy.get(hole.stripId) || 0) + 1);
            }
            for (const wk of wireConnectedPins) {
                const p = pins.get(wk);
                if (p && p.isBreadboardHole) {
                    stripOccupancy.set(p.stripId, (stripOccupancy.get(p.stripId) || 0) + 1);
                }
            }
            for (const [compKey, holeKey] of pluggedPinMap.entries()) {
                const hole = pins.get(holeKey);
                if (hole && (stripOccupancy.get(hole.stripId) || 0) >= 2) {
                    wireConnectedPins.add(compKey);
                }
            }

            const standaloneSwitches = [];
            const openSeriesSwitches = [];
            const openSwitchPairs = [];
            for (const comp of compsList) {
                if (comp.kind === 'switch') {
                    const inKey = `${comp.id}:in`;
                    const outKey = `${comp.id}:out`;
                    const inW = wireConnectedPins.has(inKey);
                    const outW = wireConnectedPins.has(outKey);
                    if (inW && outW) {
                        if (comp.closed) union(inKey, outKey);
                        else {
                            openSeriesSwitches.push({ inKey, outKey });
                            openSwitchPairs.push({ aKey: inKey, bKey: outKey });
                        }
                    } else {
                        standaloneSwitches.push({ comp, activeKey: (inW && !outW) ? inKey : outKey });
                    }
                } else if (comp.kind === 'pushbutton') {
                    union(`${comp.id}:a1`, `${comp.id}:a2`);
                    union(`${comp.id}:b1`, `${comp.id}:b2`);
                    if (comp.pressed) {
                        union(`${comp.id}:a1`, `${comp.id}:b1`);
                    } else {
                        openSwitchPairs.push({ aKey: `${comp.id}:a1`, bKey: `${comp.id}:b1` });
                    }
                } else if (comp.kind === 'spdt') {
                    const comKey = `${comp.id}:com`;
                    const isRight = (comp.positionThrow || comp.throwPos) === 'right';
                    union(comKey, isRight ? `${comp.id}:t2` : `${comp.id}:t1`);
                } else if (comp.kind === 'dip4_bb') {
                    const bits = Array.isArray(comp.bits) ? comp.bits : [0, 0, 0, 0];
                    for (let bi = 0; bi < 4; bi++) {
                        if (bits[bi]) union(`${comp.id}:a${bi}`, `${comp.id}:b${bi}`);
                        else openSwitchPairs.push({ aKey: `${comp.id}:a${bi}`, bKey: `${comp.id}:b${bi}` });
                    }
                } else if (comp.kind === 'tilt') {
                    if (!comp.tilted) union(`${comp.id}:a`, `${comp.id}:b`);
                    else openSwitchPairs.push({ aKey: `${comp.id}:a`, bKey: `${comp.id}:b` });
                } else if (comp.kind === 'l293d') {
                    union(`${comp.id}:4`, `${comp.id}:5`);
                    union(`${comp.id}:4`, `${comp.id}:12`);
                    union(`${comp.id}:4`, `${comp.id}:13`);
                } else if (comp.kind === 'seg7_10') {
                    // Internal common tie between Pins 3 & 8 (com1 & com2) on real 10-pin 7-segment displays
                    union(`${comp.id}:com1`, `${comp.id}:com2`);
                }
            }

            const rootToNode = new Map();
            const pinToNet = new Map();
            const netsTemplate = [];
            for (const k of pins.keys()) {
                const r = find(k);
                if (!rootToNode.has(r)) {
                    const idx = netsTemplate.length;
                    rootToNode.set(r, idx);
                    netsTemplate.push({ id: idx, pins: [] });
                }
                const nid = rootToNode.get(r);
                pinToNet.set(k, nid);
                netsTemplate[nid].pins.push(k);
            }
            const netOfC = pinKey => pinToNet.get(pinKey);

            const islandParent = new Int32Array(netsTemplate.length);
            for (let i = 0; i < netsTemplate.length; i++) islandParent[i] = i;
            const iFind = x => {
                while (islandParent[x] !== x) { islandParent[x] = islandParent[islandParent[x]]; x = islandParent[x]; }
                return x;
            };
            const iUnion = (a, b) => {
                if (a === undefined || b === undefined) return;
                const ra = iFind(a), rb = iFind(b);
                if (ra !== rb) islandParent[rb] = ra;
            };

            for (const comp of compsList) {
                if (comp.kind === 'battery' || comp.kind === 'battery9v' || comp.kind === 'psu' || comp.kind === 'coin3v' || comp.kind === 'func_gen' || comp.kind === 'curr_src') {
                    iUnion(netOfC(`${comp.id}:pos`), netOfC(`${comp.id}:neg`));
                } else if (comp.kind === 'resistor' || comp.kind === 'fuse' || comp.kind === 'capacitor' || comp.kind === 'inductor' || comp.kind === 'ldr' || comp.kind === 'thermistor' || comp.kind === 'bulb') {
                    iUnion(netOfC(`${comp.id}:a`), netOfC(`${comp.id}:b`));
                } else if (comp.kind === 'capacitor_elec') {
                    iUnion(netOfC(`${comp.id}:pos`), netOfC(`${comp.id}:neg`));
                } else if (comp.kind === 'diode' || comp.kind === 'zener' || comp.kind === 'schottky') {
                    iUnion(netOfC(`${comp.id}:anode`), netOfC(`${comp.id}:cathode`));
                } else if (comp.kind === 'potentiometer') {
                    iUnion(netOfC(`${comp.id}:t1`), netOfC(`${comp.id}:wiper`));
                    iUnion(netOfC(`${comp.id}:wiper`), netOfC(`${comp.id}:t2`));
                } else if (comp.kind === 'lamp') {
                    iUnion(netOfC(`${comp.id}:anode`), netOfC(`${comp.id}:cathode`));
                } else if (comp.kind === 'led_bar') {
                    for (let bi = 0; bi < 8; bi++) iUnion(netOfC(`${comp.id}:a${bi}`), netOfC(`${comp.id}:k${bi}`));
                } else if (comp.kind === 'rgb_led') {
                    iUnion(netOfC(`${comp.id}:r`), netOfC(`${comp.id}:gnd`));
                    iUnion(netOfC(`${comp.id}:g`), netOfC(`${comp.id}:gnd`));
                    iUnion(netOfC(`${comp.id}:b`), netOfC(`${comp.id}:gnd`));
                } else if (comp.kind === 'motor' || comp.kind === 'buzzer' || comp.kind === 'multimeter' || comp.kind === 'vib_motor' || comp.kind === 'scope_mini') {
                    iUnion(netOfC(`${comp.id}:pos`), netOfC(`${comp.id}:neg`));
                } else if (comp.kind === 'npn' || comp.kind === 'pnp') {
                    iUnion(netOfC(`${comp.id}:e`), netOfC(`${comp.id}:b`));
                    iUnion(netOfC(`${comp.id}:c`), netOfC(`${comp.id}:e`));
                } else if (comp.kind === 'nmos' || comp.kind === 'pmos') {
                    iUnion(netOfC(`${comp.id}:g`), netOfC(`${comp.id}:s`));
                    iUnion(netOfC(`${comp.id}:d`), netOfC(`${comp.id}:s`));
                } else if (comp.kind === 'reg7805' || comp.kind === 'reg33') {
                    iUnion(netOfC(`${comp.id}:in`), netOfC(`${comp.id}:gnd`));
                    iUnion(netOfC(`${comp.id}:out`), netOfC(`${comp.id}:gnd`));
                } else if (comp.kind === 'relay') {
                    iUnion(netOfC(`${comp.id}:coil1`), netOfC(`${comp.id}:coil2`));
                    iUnion(netOfC(`${comp.id}:com`), netOfC(`${comp.id}:nc`));
                    iUnion(netOfC(`${comp.id}:com`), netOfC(`${comp.id}:no`));
                } else if (comp.kind === 'optocoupler') {
                    iUnion(netOfC(`${comp.id}:anode`), netOfC(`${comp.id}:cathode`));
                    iUnion(netOfC(`${comp.id}:col`), netOfC(`${comp.id}:emit`));
                } else if (comp.kind === 'pir') {
                    iUnion(netOfC(`${comp.id}:vcc`), netOfC(`${comp.id}:gnd`));
                    iUnion(netOfC(`${comp.id}:out`), netOfC(`${comp.id}:gnd`));
                } else if (comp.kind === 'tmp36') {
                    iUnion(netOfC(`${comp.id}:vcc`), netOfC(`${comp.id}:gnd`));
                    iUnion(netOfC(`${comp.id}:vout`), netOfC(`${comp.id}:gnd`));
                } else if (comp.kind === 'servo') {
                    iUnion(netOfC(`${comp.id}:vcc`), netOfC(`${comp.id}:gnd`));
                    iUnion(netOfC(`${comp.id}:sig`), netOfC(`${comp.id}:gnd`));
                } else if (comp.kind === 'l293d') {
                    const ng = netOfC(`${comp.id}:4`);
                    for (const p of ['16', '8', '3', '6', '11', '14']) iUnion(netOfC(`${comp.id}:${p}`), ng);
                } else if (comp.kind === 'ic555') {
                    iUnion(netOfC(`${comp.id}:8`), netOfC(`${comp.id}:1`));
                    iUnion(netOfC(`${comp.id}:3`), netOfC(`${comp.id}:1`));
                    iUnion(netOfC(`${comp.id}:7`), netOfC(`${comp.id}:1`));
                    iUnion(netOfC(`${comp.id}:5`), netOfC(`${comp.id}:1`));
                } else if (comp.kind === 'opamp') {
                    iUnion(netOfC(`${comp.id}:7`), netOfC(`${comp.id}:4`));
                    iUnion(netOfC(`${comp.id}:6`), netOfC(`${comp.id}:4`));
                } else if (comp.kind === 'ic') {
                    const spec = IC_CATALOG[comp.model];
                    if (spec) iUnion(netOfC(`${comp.id}:${spec.vccPin || 14}`), netOfC(`${comp.id}:${spec.gndPin || 7}`));
                }
            }

            const sourcePosNets = new Set();
            const explicitGndNets = new Set();
            const islandsWithExplicitGnd = new Set();
            for (const comp of compsList) {
                if (comp.kind === 'gnd') {
                    const n = netOfC(`${comp.id}:pin`);
                    if (n !== undefined) {
                        explicitGndNets.add(n);
                        islandsWithExplicitGnd.add(iFind(n));
                    }
                } else if (comp.kind === 'battery' || comp.kind === 'battery9v' || comp.kind === 'psu' || comp.kind === 'coin3v' || comp.kind === 'func_gen' || comp.kind === 'curr_src') {
                    if ((comp.kind === 'psu' || comp.kind === 'func_gen' || comp.kind === 'curr_src') && comp.enabled === false) continue;
                    const np = netOfC(`${comp.id}:pos`);
                    if (np !== undefined) sourcePosNets.add(np);
                } else if (comp.kind === 'ic' && doc.autoPower) {
                    const spec = IC_CATALOG[comp.model];
                    const ng = netOfC(`${comp.id}:${spec?.gndPin || 7}`);
                    if (ng !== undefined) {
                        explicitGndNets.add(ng);
                        islandsWithExplicitGnd.add(iFind(ng));
                    }
                }
            }

            const gndRefNets = new Set(explicitGndNets);
            const groundedIslands = new Set(islandsWithExplicitGnd);
            // Per-island auto-grounding:
            // - If a source's neg pin is wired into an already-grounded island (e.g. two batteries in series via R/wire),
            //   do NOT short it to 0V!
            // - If a source's neg pin is unwired (implicit ground convention) or its island has no ground yet, ground it.
            for (const comp of compsList) {
                if (comp.kind === 'battery' || comp.kind === 'battery9v' || comp.kind === 'psu' || comp.kind === 'coin3v' || comp.kind === 'func_gen' || comp.kind === 'curr_src') {
                    if ((comp.kind === 'psu' || comp.kind === 'func_gen' || comp.kind === 'curr_src') && comp.enabled === false) continue;
                    const negKey = `${comp.id}:neg`;
                    const nn = netOfC(negKey);
                    const np = netOfC(`${comp.id}:pos`);
                    if (nn === undefined) continue;
                    if (sourcePosNets.has(nn) || explicitGndNets.has(np)) continue;
                    const isl = iFind(nn);
                    if (wireConnectedPins.has(negKey) && groundedIslands.has(isl)) continue;
                    gndRefNets.add(nn);
                    groundedIslands.add(isl);
                }
            }
            const trueGroundNets = new Set(gndRefNets);

            const activeNetSet = new Set();
            const touchNet = nid => { if (nid !== undefined) activeNetSet.add(nid); };
            for (const comp of compsList) {
                if (comp.kind === 'breadboard') continue;
                for (const p of helpers.getComponentPins(comp)) touchNet(netOfC(p.key));
            }
            for (const n of gndRefNets) touchNet(n);

            const activeNets = [...activeNetSet];
            const netToMatIdx = new Map();
            const matIdxToNet = [];
            for (const nid of activeNets) {
                if (!gndRefNets.has(nid)) {
                    netToMatIdx.set(nid, matIdxToNet.length);
                    matIdxToNet.push(nid);
                }
            }

            const analogPinNetSet = new Set();
            for (const c of compsList) {
                if (c.kind === 'resistor' || c.kind === 'potentiometer' || c.kind === 'ldr' || c.kind === 'thermistor'
                    || c.kind === 'diode' || c.kind === 'zener' || c.kind === 'schottky' || c.kind === 'npn' || c.kind === 'pnp'
                    || c.kind === 'nmos' || c.kind === 'pmos' || c.kind === 'opamp' || c.kind === 'ic555'
                    || c.kind === 'lamp' || c.kind === 'rgb_led' || c.kind === 'led_bar' || c.kind === 'seg7_10'
                    || c.kind === 'capacitor' || c.kind === 'capacitor_elec' || c.kind === 'inductor'
                    || c.kind === 'motor' || c.kind === 'buzzer' || c.kind === 'vib_motor' || c.kind === 'bulb'
                    || c.kind === 'relay' || c.kind === 'fuse' || c.kind === 'reg7805' || c.kind === 'reg33'
                    || c.kind === 'l293d' || c.kind === 'pir' || c.kind === 'tmp36' || c.kind === 'optocoupler'
                    || c.kind === 'battery' || c.kind === 'battery9v' || c.kind === 'psu' || c.kind === 'coin3v') {
                    for (const p of helpers.getComponentPins(c)) {
                        const nid = netOfC(p.key);
                        if (nid !== undefined) analogPinNetSet.add(nid);
                    }
                }
            }

            topo = {
                sig: topoSig,
                wireConnectedPins,
                pluggedPinMap,
                breadboardNets,
                standaloneSwitches,
                openSeriesSwitches,
                openSwitchPairs,
                pinToNet,
                netsTemplate,
                islandParent,
                sourcePosNets,
                explicitGndNets,
                gndRefNets,
                groundedIslands,
                trueGroundNets,
                netToMatIdx,
                matIdxToNet,
                M: matIdxToNet.length,
                analogPinNetSet
            };
            _hybridTopoCache.set(doc, topo);
        }

        const {
            wireConnectedPins,
            pluggedPinMap,
            breadboardNets,
            standaloneSwitches,
            openSeriesSwitches,
            openSwitchPairs,
            pinToNet,
            netsTemplate,
            islandParent: cachedIslandParent,
            sourcePosNets,
            gndRefNets,
            groundedIslands,
            trueGroundNets,
            netToMatIdx,
            matIdxToNet,
            M,
            analogPinNetSet
        } = topo;
        const nets = netsTemplate.map(n => ({ id: n.id, pins: n.pins, hasTrueGround: false, value: null, conflict: false, voltage: null }));
        const netOf = pinKey => pinToNet.get(pinKey);
        const islandParent = new Int32Array(cachedIslandParent);
        const iFind = x => {
            while (islandParent[x] !== x) { islandParent[x] = islandParent[islandParent[x]]; x = islandParent[x]; }
            return x;
        };

        // Track IC output drivers across digital-analog relaxation passes
        const icOutputDrivers = new Map(); // pinKey -> { val: 0|1, vHigh, vLow, openCollector }
        const isOpenCollectorPin = (spec, pNum) => Boolean(
            spec && (spec.openCollector || (Array.isArray(spec.openCollectorPins) && spec.openCollectorPins.includes(pNum)))
        );
        const icStates = new Map();
        const lampStates = new Map();
        const rgbStates = new Map();
        const motorStates = new Map();
        const resistorStates = new Map();
        const potStates = new Map();
        const buzzerStates = new Map();
        const npnStates = new Map();
        const meterStates = new Map();
        const segStates = new Map();
        const probeStates = new Map();
        const sourceStates = new Map();
        const diodeStates = new Map();
        const zenerStates = new Map();
        const fuseStates = new Map();
        const capStates = new Map();
        const indStates = new Map();
        const pnpStates = new Map();
        const nmosStates = new Map();
        const regStates = new Map();
        const relayStates = new Map();
        const ldrStates = new Map();
        const thermistorStates = new Map();
        const bulbStates = new Map();
        const ic555States = new Map();
        const opampStates = new Map();
        const pmosStates = new Map();
        const optocouplerStates = new Map();
        const pirStates = new Map();
        const tmp36States = new Map();
        const ledBarStates = new Map();
        const vibMotorStates = new Map();
        const servoStates = new Map();
        const l293dStates = new Map();
        const scopeStates = new Map();
        const funcGenStates = new Map();
        const currSrcStates = new Map();
        const bulbPtcNr = new Map(); // compId -> { v, comp }

        // PWL & smooth NR state variables
        const ledOn = new Map();          // compId -> bool
        const rgbOn = new Map();          // "compId:ch" -> bool
        const npnState = new Map();       // compId -> { beOn, gCe, nr, vbePrev, vbcPrev }
        const pnpState = new Map();       // compId -> { ebOn, gEc, nr, vebPrev, vcbPrev }
        const diodeOn = new Map();        // compId -> bool
        const diodeNr = new Map();        // compId -> { vd, comp, mode }
        const zenerMode = new Map();      // compId -> 'OFF' | 'FWD' | 'ZENER'
        const zenerNr = new Map();        // compId -> { vd, comp, mode }
        const nmosState = new Map();      // compId -> { gDs, on, nr, vDPrev, vSPrev }
        const pmosState = new Map();      // compId -> { gSd, on, nr, vDPrev, vSPrev }
        const regOutState = new Map();    // compId -> { active: bool, vOut: number }
        const relayEngaged = new Map();   // compId -> bool
        const ic555State = new Map();     // compId -> { powered: bool, q: 0|1, vVcc: number, vGnd: number, triggerSuppressed: bool }
        const opampMode = new Map();      // compId -> { powered: bool, mode: 'LINEAR'|'SAT_HIGH'|'SAT_LOW', vPlus: number, vMinus: number, nr, vDiffPrev }
        const optoState = new Map();      // compId -> { ledOn: bool, gCe: number }
        const ledBarOn = new Map();       // "compId:idx" -> bool
        const seg7TenOn = new Map();      // "compId:seg" -> bool (MNA PWL segment LEDs for seg7_10!)
        const pirState = new Map();       // compId -> { powered: bool, vOut: number }
        const tmp36State = new Map();     // compId -> { powered: bool, vOut: number }
        const l293dState = new Map();     // compId -> { powered: bool, en12: bool, en34: bool, vVcc2: number, outs: [null|0|1 x4] }

        // Initialize stateful memory from components (hysteresis & transient)
        const ic555StaticFlipped = new Set();
        for (const comp of (doc.components || [])) {
            if (comp.kind === 'relay') {
                relayEngaged.set(comp.id, Boolean(comp._relayOn));
            } else if (comp.kind === 'ic555') {
                // Start RESET (q=0) so monostable circuits power up cleanly IDLE (OUT=0);
                // astable circuits have Pin 2 tied to C=0V < 1/3 VCC so they auto-start HIGH on tick 1!
                const initQ = comp._q555 === undefined ? 0 : (comp._q555 ? 1 : 0);
                ic555State.set(comp.id, { powered: false, q: initQ, vVcc: 5, vGnd: 0, triggerSuppressed: Boolean(comp._trigSupp555) });
            } else if (comp.kind === 'opamp') {
                opampMode.set(comp.id, { powered: false, mode: 'LINEAR', vPlus: 9, vMinus: 0, nr: null, vDiffPrev: null });
            } else if (comp.kind === 'l293d') {
                l293dState.set(comp.id, { powered: false, en12: false, en34: false, vVcc2: 0, outs: [null, null, null, null] });
            } else if (comp.kind === 'ic' && comp._gateOut) {
                // Seed previous settled basic-gate outputs (Logisim-evolution CircuitState persistence)
                // so cross-coupled 7400/7402 SR latches hold state cleanly across clicks!
                const spec = IC_CATALOG[comp.model];
                if (spec && !spec.msi && Array.isArray(spec.gates)) {
                    const vccKey = `${comp.id}:${spec.vccPin || 14}`;
                    const gndKey = `${comp.id}:${spec.gndPin || 7}`;
                    if (doc.autoPower || (wireConnectedPins.has(vccKey) && wireConnectedPins.has(gndKey))) {
                        for (const g of spec.gates) {
                            const pv = comp._gateOut[g.id];
                            if (pv === 0 || pv === 1) {
                                icOutputDrivers.set(`${comp.id}:${g.output}`, {
                                    val: pv,
                                    vHigh: 5.0,
                                    vLow: 0.1,
                                    openCollector: isOpenCollectorPin(spec, g.output)
                                });
                            }
                        }
                    }
                }
            }
        }

        // Zero-leakage IC logic-input bias for open breadboard switches, pushbuttons & DIP-4 banks:
        // If one side is tied to +V rail -> open load side reads logic 0; if tied to GND -> open load side reads logic 1
        // without injecting any parasitic current into analog LEDs/motors!
        const openSwitchLogicBias = new Map(); // netId -> 0 | 1
        for (const sw of openSwitchPairs) {
            const na = netOf(sw.aKey);
            const nb = netOf(sw.bKey);
            if (na === undefined || nb === undefined || na === nb) continue;
            if (sourcePosNets.has(na) && !sourcePosNets.has(nb) && !trueGroundNets.has(nb)) {
                openSwitchLogicBias.set(nb, 0);
            } else if (sourcePosNets.has(nb) && !sourcePosNets.has(na) && !trueGroundNets.has(na)) {
                openSwitchLogicBias.set(na, 0);
            } else if (trueGroundNets.has(na) && !sourcePosNets.has(nb) && !trueGroundNets.has(nb)) {
                openSwitchLogicBias.set(nb, 1);
            } else if (trueGroundNets.has(nb) && !sourcePosNets.has(na) && !trueGroundNets.has(na)) {
                openSwitchLogicBias.set(na, 1);
            }
        }

        // Partition static linear/reactive stamps from dynamic nonlinear/digital stamps ONCE per evaluation!
        // Static stamps populate staticDiag/staticB/staticOffEntries; purely linear islands cache their
        // equilibrated LU factorization and solution across inner relaxation passes!
        const DYNAMIC_KINDS = new Set([
            'diode', 'schottky', 'zener', 'lamp', 'rgb_led', 'led_bar', 'seg7_10',
            'npn', 'pnp', 'nmos', 'pmos', 'opamp', 'optocoupler', 'reg7805', 'reg33',
            'relay', 'ic555', 'pir', 'tmp36', 'l293d'
        ]);
        const dynamicComps = (doc.components || []).filter(c => DYNAMIC_KINDS.has(c.kind) || (c.kind === 'bulb' && c.ptc === true));
        const staticDiag = new Float64Array(M);
        const staticB = new Float64Array(M);
        const staticOffEntries = [];
        const linearIslandCache = new Map(); // islandSig -> { sol: Float64Array }

        function buildStaticStamps() {
            staticDiag.fill(0);
            staticB.fill(0);
            staticOffEntries.length = 0;
            linearIslandCache.clear();

            const sG = (nA, nB, g) => {
                const ia = netToMatIdx.get(nA);
                const ib = netToMatIdx.get(nB);
                if (ia !== undefined) staticDiag[ia] += g;
                if (ib !== undefined) staticDiag[ib] += g;
                if (ia !== undefined && ib !== undefined && ia !== ib) {
                    staticOffEntries.push(ia, ib, -g, ib, ia, -g);
                }
            };
            const sI = (nFrom, nTo, current) => {
                const ia = netToMatIdx.get(nFrom);
                const ib = netToMatIdx.get(nTo);
                if (ia !== undefined) staticB[ia] -= current;
                if (ib !== undefined) staticB[ib] += current;
            };
            const sVsrc = (nPos, nNeg, v, rSeries) => {
                const g = 1 / Math.max(1e-4, rSeries);
                sG(nPos, nNeg, g);
                sI(nNeg, nPos, v * g);
            };

            // Tiny gmin to ground on every active node so floating nodes stay numerically finite (1e-11 S = 100 GOhm)
            for (let i = 0; i < M; i++) staticDiag[i] += 1e-11;

            for (const comp of (doc.components || [])) {
                if (comp.kind === 'battery') {
                    const cells = Math.max(1, Math.min(4, Number(comp.cells) || (comp.voltage ? Math.round(comp.voltage / 1.5) : 3)));
                    const v = comp.voltage && !comp.cells ? Number(comp.voltage) : cells * 1.5;
                    sVsrc(netOf(`${comp.id}:pos`), netOf(`${comp.id}:neg`), v, 0.2 * cells);
                } else if (comp.kind === 'battery9v') {
                    sVsrc(netOf(`${comp.id}:pos`), netOf(`${comp.id}:neg`), 9.0, 1.5);
                } else if (comp.kind === 'psu') {
                    const enabled = comp.enabled !== false;
                    const v = enabled ? Math.max(0, Math.min(24, Number(comp.voltage ?? 5.0))) : 0;
                    if (enabled) sVsrc(netOf(`${comp.id}:pos`), netOf(`${comp.id}:neg`), v, 0.05);
                    else sG(netOf(`${comp.id}:pos`), netOf(`${comp.id}:neg`), 1e-6);
                } else if (comp.kind === 'func_gen') {
                    const enabled = comp.enabled !== false;
                    const vpp = Math.max(0.2, Math.min(24, Number(comp.vpp ?? 10)));
                    const freq = Math.max(0.5, Math.min(20000, Number(comp.frequency ?? 50)));
                    const offset = Math.max(-12, Math.min(12, Number(comp.offset ?? 0)));
                    if (enabled && dt > 0) {
                        const prevPh = Number.isFinite(comp._phaseRad) ? comp._phaseRad : 0;
                        comp._phaseRad = (prevPh + 2 * Math.PI * freq * dt) % (2 * Math.PI);
                    }
                    const ph = Number.isFinite(comp._phaseRad) ? comp._phaseRad : 0;
                    const vInst = enabled
                        ? (SimCore?.WaveGenerator
                            ? SimCore.WaveGenerator.evalWave(comp.waveform || 'sine', 0, { vpp, frequency: 0, phaseRad: ph, offset })
                            : (offset + 0.5 * vpp * Math.sin(ph)))
                        : 0;
                    comp._vInst = vInst;
                    if (enabled) sVsrc(netOf(`${comp.id}:pos`), netOf(`${comp.id}:neg`), vInst, 50);
                    else sG(netOf(`${comp.id}:pos`), netOf(`${comp.id}:neg`), 1 / 50);
                } else if (comp.kind === 'curr_src') {
                    const enabled = comp.enabled !== false;
                    const iMa = Math.max(0.5, Math.min(500, Number(comp.currentMa ?? 10)));
                    const np = netOf(`${comp.id}:pos`), nn = netOf(`${comp.id}:neg`);
                    sG(np, nn, 1e-6); // 1 MOhm compliance shunt keeps open-circuited source finite
                    if (enabled) sI(nn, np, iMa / 1000);
                } else if (comp.kind === 'coin3v') {
                    sVsrc(netOf(`${comp.id}:pos`), netOf(`${comp.id}:neg`), 3.0, 15.0);
                } else if (comp.kind === 'resistor') {
                    const ohms = Math.max(0.5, Number(comp.ohms) || 220);
                    sG(netOf(`${comp.id}:a`), netOf(`${comp.id}:b`), 1 / ohms);
                } else if (comp.kind === 'ldr') {
                    sG(netOf(`${comp.id}:a`), netOf(`${comp.id}:b`), 1 / computeLdrOhms(comp.lightPct ?? 50));
                } else if (comp.kind === 'thermistor') {
                    sG(netOf(`${comp.id}:a`), netOf(`${comp.id}:b`), 1 / computeThermistorOhms(comp.tempC ?? 25, Number(comp.r25) || 10000, Number(comp.beta) || 3950));
                } else if (comp.kind === 'bulb') {
                    if (!comp.ptc) sG(netOf(`${comp.id}:a`), netOf(`${comp.id}:b`), 1 / Math.max(4, Number(comp.ohms) || 24));
                } else if (comp.kind === 'fuse') {
                    sG(netOf(`${comp.id}:a`), netOf(`${comp.id}:b`), comp.blown ? 1e-9 : (1 / 0.2));
                } else if (comp.kind === 'capacitor' || comp.kind === 'capacitor_elec') {
                    const isElec = comp.kind === 'capacitor_elec';
                    const n1 = netOf(isElec ? `${comp.id}:pos` : `${comp.id}:a`);
                    const n2 = netOf(isElec ? `${comp.id}:neg` : `${comp.id}:b`);
                    const capF = Math.max(1e-12, Number(comp.farads) || (isElec ? 100e-6 : 100e-9));
                    const vPrev = Number.isFinite(comp._vc) ? comp._vc : 0;
                    if (dt > 0) {
                        const dtJumped = Number.isFinite(comp._lastDt) && comp._lastDt > 0 && Math.abs(dt - comp._lastDt) / Math.max(dt, 1e-6) > 0.25;
                        const useTrap = Boolean(comp._trapReady && !dtJumped && SimCore && Number.isFinite(comp._iCap));
                        if (useTrap) {
                            const cT = SimCore.ReactiveCompanion.capCompanionTrap(capF, dt, vPrev, comp._iCap, 0.5);
                            sG(n1, n2, cT.gEq);
                            sI(n2, n1, cT.iEq);
                        } else {
                            const rEff = dt / capF + 0.5; // Backward-Euler companion + 0.5 Ohm ESR
                            sVsrc(n1, n2, vPrev, rEff);
                        }
                    } else {
                        comp._trapReady = false;
                        sG(n1, n2, 1e-8);
                    }
                } else if (comp.kind === 'inductor') {
                    const na = netOf(`${comp.id}:a`);
                    const nb = netOf(`${comp.id}:b`);
                    const indH = Math.max(1e-6, Number(comp.henrys) || 0.1);
                    const rW = Math.max(0.5, Number(comp.rw) || 2.0);
                    const iPrev = Number.isFinite(comp._il) ? comp._il : 0;
                    const bothConn = wireConnectedPins.has(`${comp.id}:a`) && wireConnectedPins.has(`${comp.id}:b`);
                    if (dt > 0 && bothConn) {
                        const dtJumped = Number.isFinite(comp._lastDt) && comp._lastDt > 0 && Math.abs(dt - comp._lastDt) / Math.max(dt, 1e-6) > 0.25;
                        const useTrap = Boolean(comp._trapReady && !dtJumped && SimCore && Number.isFinite(comp._vInd));
                        if (useTrap) {
                            const lT = SimCore.ReactiveCompanion.indCompanionTrap(indH, dt, iPrev, comp._vInd, rW);
                            sG(na, nb, lT.gEq);
                            sI(na, nb, lT.iEq);
                        } else {
                            const lOverDt = indH / dt;
                            const rEff = rW + lOverDt;
                            const gEff = 1 / rEff;
                            sG(na, nb, gEff);
                            sI(na, nb, (lOverDt / rEff) * iPrev);
                        }
                    } else {
                        comp._trapReady = false;
                        sG(na, nb, 1 / rW);
                    }
                } else if (comp.kind === 'nmos' || comp.kind === 'pmos') {
                    sG(netOf(`${comp.id}:g`), netOf(`${comp.id}:s`), 1e-7); // 10 MOhm insulated MOSFET gate
                } else if (comp.kind === 'reg7805' || comp.kind === 'reg33') {
                    sG(netOf(`${comp.id}:in`), netOf(`${comp.id}:gnd`), 1 / 1800); // ~5 mA quiescent bias
                } else if (comp.kind === 'relay') {
                    sG(netOf(`${comp.id}:coil1`), netOf(`${comp.id}:coil2`), 1 / 70); // 70 Ohm 5V coil
                } else if (comp.kind === 'ic555') {
                    if (wireConnectedPins.has(`${comp.id}:8`) && wireConnectedPins.has(`${comp.id}:1`)) {
                        sG(netOf(`${comp.id}:8`), netOf(`${comp.id}:5`), 1 / 5000);
                        sG(netOf(`${comp.id}:5`), netOf(`${comp.id}:1`), 1 / 10000);
                    }
                } else if (comp.kind === 'opamp') {
                    sG(netOf(`${comp.id}:3`), netOf(`${comp.id}:2`), 1e-7); // High-Z differential input
                    if (wireConnectedPins.has(`${comp.id}:7`) && wireConnectedPins.has(`${comp.id}:4`)) {
                        sG(netOf(`${comp.id}:7`), netOf(`${comp.id}:4`), 1 / 3000);
                    }
                } else if (comp.kind === 'pir') {
                    if (wireConnectedPins.has(`${comp.id}:vcc`) && wireConnectedPins.has(`${comp.id}:gnd`)) {
                        sG(netOf(`${comp.id}:vcc`), netOf(`${comp.id}:gnd`), 1 / 10000);
                    }
                } else if (comp.kind === 'tmp36') {
                    if (wireConnectedPins.has(`${comp.id}:vcc`) && wireConnectedPins.has(`${comp.id}:gnd`)) {
                        sG(netOf(`${comp.id}:vcc`), netOf(`${comp.id}:gnd`), 1 / 50000);
                    }
                } else if (comp.kind === 'vib_motor') {
                    sG(netOf(`${comp.id}:pos`), netOf(`${comp.id}:neg`), 1 / 30);
                } else if (comp.kind === 'servo') {
                    sG(netOf(`${comp.id}:sig`), netOf(`${comp.id}:gnd`), 1e-7);
                    if (wireConnectedPins.has(`${comp.id}:vcc`) && wireConnectedPins.has(`${comp.id}:gnd`)) {
                        sG(netOf(`${comp.id}:vcc`), netOf(`${comp.id}:gnd`), 1 / 120);
                    }
                } else if (comp.kind === 'l293d') {
                    const nGnd = netOf(`${comp.id}:4`);
                    if (wireConnectedPins.has(`${comp.id}:16`)) sG(netOf(`${comp.id}:16`), nGnd, 1 / 400);
                    if (wireConnectedPins.has(`${comp.id}:8`)) sG(netOf(`${comp.id}:8`), nGnd, 1 / 2000);
                    for (const inp of ['1', '2', '7', '9', '10', '15']) sG(netOf(`${comp.id}:${inp}`), nGnd, 1e-7);
                } else if (comp.kind === 'scope_mini') {
                    sG(netOf(`${comp.id}:pos`), netOf(`${comp.id}:neg`), 1e-7);
                } else if (comp.kind === 'potentiometer') {
                    const total = Math.max(10, Number(comp.ohms) || 10000);
                    const pos = Math.max(0, Math.min(1, comp.wiper ?? comp.knob ?? 0.5));
                    sG(netOf(`${comp.id}:t1`), netOf(`${comp.id}:wiper`), 1 / Math.max(1, total * pos));
                    sG(netOf(`${comp.id}:wiper`), netOf(`${comp.id}:t2`), 1 / Math.max(1, total * (1 - pos)));
                } else if (comp.kind === 'motor') {
                    sG(netOf(`${comp.id}:pos`), netOf(`${comp.id}:neg`), 1 / 12);
                } else if (comp.kind === 'buzzer') {
                    sG(netOf(`${comp.id}:pos`), netOf(`${comp.id}:neg`), 1 / 1000);
                } else if (comp.kind === 'multimeter') {
                    const np = netOf(`${comp.id}:pos`), nn = netOf(`${comp.id}:neg`);
                    const mode = comp.mode || 'V';
                    if (mode === 'V' || mode === 'V_ac') sG(np, nn, 1e-7);
                    else if (mode === 'mA' || mode === 'mA_ac') sG(np, nn, 10);
                    else if (mode === 'ohm') sVsrc(np, nn, 1.0, 1000);
                } else if (comp.kind === 'clock') {
                    sVsrc(netOf(`${comp.id}:out`), -1, comp.value ? 5.0 : 0.0, 40);
                } else if (comp.kind === 'dip4') {
                    const bits = Array.isArray(comp.bits) ? comp.bits : [0, 0, 0, 0];
                    for (let bi = 0; bi < 4; bi++) {
                        const nk = netOf(`${comp.id}:B${bi}`);
                        if (bits[bi]) sVsrc(nk, -1, 5.0, 40);
                        else sG(nk, -1, 1 / 100000);
                    }
                } else if (comp.kind === 'ic') {
                    const spec = IC_CATALOG[comp.model];
                    if (spec) {
                        const nVcc = netOf(`${comp.id}:${spec.vccPin || 14}`);
                        const nGnd = netOf(`${comp.id}:${spec.gndPin || 7}`);
                        if (doc.autoPower) {
                            sVsrc(nVcc, -1, 5.0, 0.05);
                            sG(nGnd, -1, 1000);
                        }
                        if (wireConnectedPins.has(`${comp.id}:${spec.vccPin || 14}`) && wireConnectedPins.has(`${comp.id}:${spec.gndPin || 7}`)) {
                            sG(nVcc, nGnd, 1 / 625);
                        }
                    }
                }
            }

            // Standalone logic switches (1-terminal wired mode matching legacy Electronics Lab switches)
            for (const { comp, activeKey } of standaloneSwitches) {
                const nk = netOf(activeKey);
                if (comp.closed) sVsrc(nk, -1, 5.0, 40);
                else sG(nk, -1, 1 / 100000);
            }

            // Open series switches with a positive supply on one side provide a weak 100k pull-down on the load side
            for (const sw of openSeriesSwitches) {
                const nIn = netOf(sw.inKey), nOut = netOf(sw.outKey);
                if (sourcePosNets.has(nIn) && !sourcePosNets.has(nOut)) sG(nOut, -1, 1 / 100000);
                else if (sourcePosNets.has(nOut) && !sourcePosNets.has(nIn)) sG(nIn, -1, 1 / 100000);
            }
        }
        buildStaticStamps();

        // Helper to solve one MNA pass given current smooth NR / PWL states & IC output drivers (island-partitioned!)
        const _passDiag = new Float64Array(M);
        const _passB = new Float64Array(M);
        const _mnaParent = new Int32Array(M);
        const _localIdx = new Int32Array(M);
        const _dynMask = new Uint8Array(M);

        function runAnalogPass() {
            _passDiag.set(staticDiag);
            _passB.set(staticB);
            _dynMask.fill(0);
            const diag = _passDiag;
            const b = _passB;
            const mnaOffEntries = staticOffEntries.slice();
            for (let i = 0; i < M; i++) _mnaParent[i] = i;
            const mFind = x => {
                while (_mnaParent[x] !== x) { _mnaParent[x] = _mnaParent[_mnaParent[x]]; x = _mnaParent[x]; }
                return x;
            };
            const mUnion = (x, y) => {
                const rx = mFind(x), ry = mFind(y);
                if (rx !== ry) _mnaParent[ry] = rx;
            };
            for (let ei = 0; ei < staticOffEntries.length; ei += 3) {
                mUnion(staticOffEntries[ei], staticOffEntries[ei + 1]);
            }

            const markDyn = idx => { if (idx !== undefined) _dynMask[idx] = 1; };

            const stampMat = (nR, nC, val) => {
                if (!val) return;
                const ir = netToMatIdx.get(nR);
                const ic = netToMatIdx.get(nC);
                if (ir === undefined || ic === undefined) return;
                markDyn(ir); markDyn(ic);
                if (ir === ic) diag[ir] += val;
                else {
                    mnaOffEntries.push(ir, ic, val);
                    mUnion(ir, ic);
                }
            };

            const stampG = (nA, nB, g) => {
                const ia = netToMatIdx.get(nA);
                const ib = netToMatIdx.get(nB);
                if (ia !== undefined) { diag[ia] += g; markDyn(ia); }
                if (ib !== undefined) { diag[ib] += g; markDyn(ib); }
                if (ia !== undefined && ib !== undefined && ia !== ib) {
                    mnaOffEntries.push(ia, ib, -g, ib, ia, -g);
                    mUnion(ia, ib);
                }
            };

            const stampI = (nFrom, nTo, current) => {
                // Conventional current flowing from nFrom -> nTo (adds +current to nTo, -current to nFrom)
                const ia = netToMatIdx.get(nFrom);
                const ib = netToMatIdx.get(nTo);
                if (ia !== undefined) { b[ia] -= current; markDyn(ia); }
                if (ib !== undefined) { b[ib] += current; markDyn(ib); }
            };

            const stampVsrc = (nPos, nNeg, v, rSeries) => {
                const g = 1 / Math.max(1e-4, rSeries);
                stampG(nPos, nNeg, g);
                stampI(nNeg, nPos, v * g);
            };

            // Stamp ONLY dynamic / nonlinear components
            for (const comp of dynamicComps) {
                if (comp.kind === 'bulb' && comp.ptc) {
                    const na = netOf(`${comp.id}:a`);
                    const nb = netOf(`${comp.id}:b`);
                    const nr = bulbPtcNr.get(comp.id);
                    if (nr && nr.comp) {
                        stampG(na, nb, nr.comp.geq);
                        stampI(na, nb, nr.comp.ieq);
                    } else {
                        const rHot = Math.max(4, Number(comp.ohms) || 24);
                        stampG(na, nb, 1 / Math.max(1, rHot / 8));
                    }
                } else if (comp.kind === 'diode' || comp.kind === 'schottky') {
                    const na = netOf(`${comp.id}:anode`);
                    const nc = netOf(`${comp.id}:cathode`);
                    const nr = diodeNr.get(comp.id);
                    if (nr && nr.comp) {
                        stampG(na, nc, nr.comp.geq);
                        stampI(na, nc, nr.comp.ieq);
                    } else if (diodeOn.get(comp.id)) {
                        const vf = comp.kind === 'schottky' ? 0.3 : 0.7;
                        const ron = comp.kind === 'schottky' ? 1.2 : 2.0;
                        stampVsrc(na, nc, vf, ron);
                    } else {
                        stampG(na, nc, 1e-8);
                    }
                } else if (comp.kind === 'zener') {
                    const na = netOf(`${comp.id}:anode`);
                    const nc = netOf(`${comp.id}:cathode`);
                    const nr = zenerNr.get(comp.id);
                    if (nr && nr.comp) {
                        stampG(na, nc, nr.comp.geq);
                        stampI(na, nc, nr.comp.ieq);
                    } else {
                        stampG(na, nc, 1e-8);
                    }
                } else if (comp.kind === 'npn' || comp.kind === 'pnp') {
                    const ne = netOf(`${comp.id}:e`);
                    const nb = netOf(`${comp.id}:b`);
                    const nc = netOf(`${comp.id}:c`);
                    const st = (comp.kind === 'npn' ? npnState : pnpState).get(comp.id);
                    if (st && st.nr) {
                        const c = st.nr;
                        // Smooth Ebers-Moll 3-terminal Newton-Raphson Jacobian Y_BCE + exact KCL Norton RHS
                        stampMat(nb, nb, c.gpi + c.gmu);
                        stampMat(nb, nc, -c.gmu);
                        stampMat(nb, ne, -c.gpi);
                        stampMat(nc, nb, c.gm - c.gmu);
                        stampMat(nc, nc, c.gmu + c.go);
                        stampMat(nc, ne, -(c.gm + c.go));
                        stampMat(ne, nb, -(c.gpi + c.gm));
                        stampMat(ne, nc, -c.go);
                        stampMat(ne, ne, c.gpi + c.gm + c.go);
                        const ib = netToMatIdx.get(nb), ic = netToMatIdx.get(nc), ie = netToMatIdx.get(ne);
                        if (ib !== undefined) { b[ib] += c.rhsB; markDyn(ib); }
                        if (ic !== undefined) { b[ic] += c.rhsC; markDyn(ic); }
                        if (ie !== undefined) { b[ie] += c.rhsE; markDyn(ie); }
                    } else {
                        stampG(nb, ne, 1e-8);
                        stampG(nc, ne, 1e-8);
                    }
                } else if (comp.kind === 'nmos' || comp.kind === 'pmos') {
                    const ng = netOf(`${comp.id}:g`);
                    const nd = netOf(`${comp.id}:d`);
                    const ns = netOf(`${comp.id}:s`);
                    const st = (comp.kind === 'nmos' ? nmosState : pmosState).get(comp.id);
                    if (st && st.nr) {
                        const c = st.nr;
                        const nD = c.swapped ? ns : nd;
                        const nS = c.swapped ? nd : ns;
                        // Smooth Shichman-Hodges Newton-Raphson Jacobian (gds + gm VCCS + Norton offset)
                        stampG(nD, nS, c.gds);
                        if (c.gm !== 0) {
                            stampMat(nD, ng, c.gm);
                            stampMat(nD, nS, -c.gm);
                            stampMat(nS, ng, -c.gm);
                            stampMat(nS, nS, c.gm);
                        }
                        stampI(nS, nD, c.rhsEffD);
                    } else {
                        stampG(nd, ns, 1e-8);
                    }
                } else if (comp.kind === 'reg7805' || comp.kind === 'reg33') {
                    const nGnd = netOf(`${comp.id}:gnd`);
                    const nOut = netOf(`${comp.id}:out`);
                    const st = regOutState.get(comp.id);
                    if (st && st.active) stampVsrc(nOut, nGnd, st.vOut, 0.08);
                    else stampG(nOut, nGnd, 1e-7);
                } else if (comp.kind === 'relay') {
                    const nCom = netOf(`${comp.id}:com`);
                    const nNc = netOf(`${comp.id}:nc`);
                    const nNo = netOf(`${comp.id}:no`);
                    if (relayEngaged.get(comp.id)) {
                        stampG(nCom, nNo, 1 / 0.05);
                        stampG(nCom, nNc, 1e-9);
                    } else {
                        stampG(nCom, nNc, 1 / 0.05);
                        stampG(nCom, nNo, 1e-9);
                    }
                } else if (comp.kind === 'ic555') {
                    const nGnd = netOf(`${comp.id}:1`);
                    const nOut = netOf(`${comp.id}:3`);
                    const nDisch = netOf(`${comp.id}:7`);
                    const nVcc = netOf(`${comp.id}:8`);
                    const st = ic555State.get(comp.id);
                    if (st && st.powered) {
                        if (st.q === 1) {
                            const supV = st.vVcc - st.vGnd;
                            const dropV = supV >= 4.2 ? 0.8 : 0.35;
                            stampVsrc(nVcc, nOut, dropV, 25);
                            stampG(nDisch, nGnd, 1e-8);
                        } else {
                            stampVsrc(nOut, nGnd, 0.1, 15);
                            stampG(nDisch, nGnd, 1 / 10);
                        }
                    } else {
                        stampG(nOut, nGnd, 1e-7);
                        stampG(nDisch, nGnd, 1e-8);
                    }
                } else if (comp.kind === 'opamp') {
                    const nInN = netOf(`${comp.id}:2`);
                    const nInP = netOf(`${comp.id}:3`);
                    const nVneg = netOf(`${comp.id}:4`);
                    const nOut = netOf(`${comp.id}:6`);
                    const st = opampMode.get(comp.id);
                    if (st && st.powered && st.nr) {
                        // Smooth C∞ tanh-clamped VCVS with exact KCL return to nVneg
                        const gOut = st.nr.gOut;
                        const gSlope = gOut * st.nr.slope;
                        const iOff = gOut * st.nr.vOffset;
                        stampMat(nOut, nOut, gOut);
                        stampMat(nOut, nInP, -gSlope);
                        stampMat(nOut, nInN, gSlope);
                        stampMat(nVneg, nOut, -gOut);
                        stampMat(nVneg, nInP, gSlope);
                        stampMat(nVneg, nInN, -gSlope);
                        stampI(nVneg, nOut, iOff);
                    } else if (st && st.powered) {
                        const vMid = (st.vPlus + st.vMinus) * 0.5;
                        stampVsrc(nOut, nVneg, Math.max(0.1, vMid - st.vMinus), 50);
                    } else {
                        stampG(nOut, nVneg, 1e-7);
                    }
                } else if (comp.kind === 'optocoupler') {
                    const na = netOf(`${comp.id}:anode`);
                    const nk = netOf(`${comp.id}:cathode`);
                    const nc = netOf(`${comp.id}:col`);
                    const ne = netOf(`${comp.id}:emit`);
                    const st = optoState.get(comp.id) || { ledOn: false, gCe: 1e-8 };
                    if (st.ledOn) stampVsrc(na, nk, 1.2, 20.0);
                    else stampG(na, nk, 1e-8);
                    if (st.gCe > 1e-6) stampVsrc(nc, ne, 0.2, 1 / st.gCe);
                    else stampG(nc, ne, 1e-8);
                } else if (comp.kind === 'pir') {
                    const nOut = netOf(`${comp.id}:out`), nGnd = netOf(`${comp.id}:gnd`);
                    const st = pirState.get(comp.id);
                    if (st && st.powered) stampVsrc(nOut, nGnd, st.vOut, 100);
                    else stampG(nOut, nGnd, 1e-7);
                } else if (comp.kind === 'tmp36') {
                    const nOut = netOf(`${comp.id}:vout`), nGnd = netOf(`${comp.id}:gnd`);
                    const st = tmp36State.get(comp.id);
                    if (st && st.powered) stampVsrc(nOut, nGnd, st.vOut, 50);
                    else stampG(nOut, nGnd, 1e-7);
                } else if (comp.kind === 'led_bar') {
                    const BAR_VF = [2.2, 2.2, 2.2, 2.2, 2.1, 2.1, 2.0, 2.0];
                    for (let bi = 0; bi < 8; bi++) {
                        const na = netOf(`${comp.id}:a${bi}`), nk = netOf(`${comp.id}:k${bi}`);
                        if (ledBarOn.get(`${comp.id}:${bi}`)) stampVsrc(na, nk, BAR_VF[bi], 15);
                        else stampG(na, nk, 1e-8);
                    }
                } else if (comp.kind === 'l293d') {
                    const nGnd = netOf(`${comp.id}:4`);
                    const st = l293dState.get(comp.id);
                    const outPins = ['3', '6', '11', '14'];
                    for (let oi = 0; oi < 4; oi++) {
                        const nOut = netOf(`${comp.id}:${outPins[oi]}`);
                        const drv = st?.powered ? st.outs[oi] : null;
                        if (drv === 1) stampVsrc(nOut, nGnd, Math.max(0.2, (st.vVcc2 || 0) - 1.2), 2.5);
                        else if (drv === 0) stampVsrc(nOut, nGnd, 0.2, 2.5);
                        else stampG(nOut, nGnd, 1e-7);
                    }
                } else if (comp.kind === 'lamp') {
                    const na = netOf(`${comp.id}:anode`), nc = netOf(`${comp.id}:cathode`);
                    const vf = LED_VF[comp.color || 'emerald'] || 2.2;
                    if (ledOn.get(comp.id)) stampVsrc(na, nc, vf, 15);
                    else stampG(na, nc, 1e-8);
                } else if (comp.kind === 'rgb_led') {
                    const ng = netOf(`${comp.id}:gnd`);
                    for (const ch of ['r', 'g', 'b']) {
                        const na = netOf(`${comp.id}:${ch}`);
                        if (rgbOn.get(`${comp.id}:${ch}`)) stampVsrc(na, ng, RGB_VF[ch], 15);
                        else stampG(na, ng, 1e-8);
                    }
                } else if (comp.kind === 'seg7_10') {
                    const nCom = netOf(`${comp.id}:com1`);
                    for (const sn of ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'dp']) {
                        const nSeg = netOf(`${comp.id}:${sn}`);
                        if (seg7TenOn.get(`${comp.id}:${sn}`)) stampVsrc(nSeg, nCom, 2.0, 25);
                        else stampG(nSeg, nCom, 1e-8);
                    }
                }
            }

            // Stamp active 74xx IC output drivers
            for (const [pinKey, drv] of icOutputDrivers.entries()) {
                const nOut = netOf(pinKey);
                if (drv.val === 1) {
                    if (drv.openCollector) {
                        if (analogPinNetSet.has(nOut)) stampG(nOut, -1, 1e-12);
                        else stampVsrc(nOut, -1, drv.vHigh, 100000);
                    } else {
                        stampVsrc(nOut, -1, drv.vHigh, drv.rOutHi || 55);
                    }
                } else if (drv.val === 0) {
                    stampVsrc(nOut, -1, drv.vLow, drv.rOutLo || 15);
                }
            }

            const sol = new Float64Array(M);
            if (M > 0) {
                const islands = new Map();
                for (let i = 0; i < M; i++) {
                    const r = mFind(i);
                    let list = islands.get(r);
                    if (!list) { list = []; islands.set(r, list); }
                    list.push(i);
                }
                const subMats = new Map();
                for (const [rootId, nodes] of islands.entries()) {
                    const k = nodes.length;
                    if (k === 1) {
                        const idx = nodes[0];
                        sol[idx] = Math.abs(diag[idx]) > 1e-15 ? (b[idx] / diag[idx]) : 0;
                        continue;
                    }
                    let hasDyn = false;
                    for (let li = 0; li < k; li++) {
                        if (_dynMask[nodes[li]]) { hasDyn = true; break; }
                    }
                    if (!hasDyn) {
                        const cached = linearIslandCache.get(rootId);
                        if (cached && cached.nodes.length === k) {
                            for (let li = 0; li < k; li++) sol[nodes[li]] = cached.sol[li];
                            continue;
                        }
                    }
                    const flatA = new Float64Array(k * k);
                    const subB = new Float64Array(k);
                    for (let li = 0; li < k; li++) {
                        const gi = nodes[li];
                        _localIdx[gi] = li;
                        flatA[li * k + li] = diag[gi];
                        subB[li] = b[gi];
                    }
                    subMats.set(rootId, { nodes, k, flatA, subB, hasDyn });
                }
                for (let ei = 0; ei < mnaOffEntries.length; ei += 3) {
                    const r = mnaOffEntries[ei];
                    const entry = subMats.get(mFind(r));
                    if (entry) {
                        const c = mnaOffEntries[ei + 1];
                        entry.flatA[_localIdx[r] * entry.k + _localIdx[c]] += mnaOffEntries[ei + 2];
                    }
                }
                for (const [rootId, { nodes, k, flatA, subB, hasDyn }] of subMats.entries()) {
                    const subSol = SimCore
                        ? SimCore.solveDenseEquilibrated(flatA, subB, k)
                        : solveLinearSystem(Array.from({ length: k }, (_, r) => flatA.subarray(r * k, (r + 1) * k)), subB);
                    for (let li = 0; li < k; li++) sol[nodes[li]] = Number.isFinite(subSol[li]) ? subSol[li] : 0;
                    if (!hasDyn) {
                        linearIslandCache.set(rootId, { nodes, sol: Float64Array.from(subSol, v => Number.isFinite(v) ? v : 0) });
                    }
                }
            }
            const nodeV = new Float64Array(nets.length);
            for (let i = 0; i < M; i++) nodeV[matIdxToNet[i]] = Number.isFinite(sol[i]) ? sol[i] : 0;
            return nodeV;
        }

        // Determine which nets have a real electrical driver (not completely floating at 1e-11 gmin)
        function computeDrivenNets() {
            const driven = new Set(gndRefNets);
            for (const comp of (doc.components || [])) {
                if (comp.kind === 'battery' || comp.kind === 'battery9v' || comp.kind === 'coin3v' || ((comp.kind === 'psu' || comp.kind === 'func_gen' || comp.kind === 'curr_src') && comp.enabled !== false)) {
                    driven.add(netOf(`${comp.id}:pos`));
                    driven.add(netOf(`${comp.id}:neg`));
                } else if (comp.kind === 'clock') {
                    driven.add(netOf(`${comp.id}:out`));
                } else if (comp.kind === 'dip4') {
                    for (let i = 0; i < 4; i++) driven.add(netOf(`${comp.id}:B${i}`));
                } else if (comp.kind === 'ic' && doc.autoPower) {
                    const spec = IC_CATALOG[comp.model];
                    driven.add(netOf(`${comp.id}:${spec?.vccPin || 14}`));
                    driven.add(netOf(`${comp.id}:${spec?.gndPin || 7}`));
                }
            }
            for (const { activeKey } of standaloneSwitches) driven.add(netOf(activeKey));
            for (const sw of openSeriesSwitches) {
                const nIn = netOf(sw.inKey);
                const nOut = netOf(sw.outKey);
                if (sourcePosNets.has(nIn) && !sourcePosNets.has(nOut)) driven.add(nOut);
                else if (sourcePosNets.has(nOut) && !sourcePosNets.has(nIn)) driven.add(nIn);
            }
            for (const pinKey of icOutputDrivers.keys()) driven.add(netOf(pinKey));

            // Propagate driven status across resistive/conducting components
            let changed = true;
            while (changed) {
                changed = false;
                const prop = (a, b) => {
                    if (a === undefined || b === undefined) return;
                    if (driven.has(a) && !driven.has(b)) { driven.add(b); changed = true; }
                    if (driven.has(b) && !driven.has(a)) { driven.add(a); changed = true; }
                };
                for (const comp of (doc.components || [])) {
                    if (comp.kind === 'resistor' || comp.kind === 'ldr' || comp.kind === 'thermistor' || comp.kind === 'bulb' || comp.kind === 'inductor') {
                        prop(netOf(`${comp.id}:a`), netOf(`${comp.id}:b`));
                    } else if (comp.kind === 'fuse' && !comp.blown) {
                        prop(netOf(`${comp.id}:a`), netOf(`${comp.id}:b`));
                    } else if ((comp.kind === 'capacitor' || comp.kind === 'capacitor_elec') && dt > 0) {
                        const isElec = comp.kind === 'capacitor_elec';
                        prop(netOf(isElec ? `${comp.id}:pos` : `${comp.id}:a`), netOf(isElec ? `${comp.id}:neg` : `${comp.id}:b`));
                    } else if (comp.kind === 'diode' || comp.kind === 'schottky') {
                        if (diodeOn.get(comp.id)) prop(netOf(`${comp.id}:anode`), netOf(`${comp.id}:cathode`));
                    } else if (comp.kind === 'lamp') {
                        // Propagate driven backward from cathode -> anode (for series LEDs!) without falsely driving an open floating cathode
                        const na = netOf(`${comp.id}:anode`), nc = netOf(`${comp.id}:cathode`);
                        if (wireConnectedPins.has(`${comp.id}:anode`) && wireConnectedPins.has(`${comp.id}:cathode`)) {
                            if (ledOn.get(comp.id)) prop(na, nc);
                            else if (nc !== undefined && driven.has(nc) && na !== undefined && !driven.has(na)) { driven.add(na); changed = true; }
                        }
                    } else if (comp.kind === 'rgb_led') {
                        const ng = netOf(`${comp.id}:gnd`);
                        for (const ch of ['r', 'g', 'b']) {
                            const na = netOf(`${comp.id}:${ch}`);
                            if (wireConnectedPins.has(`${comp.id}:${ch}`)) {
                                if (rgbOn.get(`${comp.id}:${ch}`)) prop(na, ng);
                                else if (ng !== undefined && driven.has(ng) && na !== undefined && !driven.has(na)) { driven.add(na); changed = true; }
                            }
                        }
                    } else if (comp.kind === 'led_bar') {
                        for (let bi = 0; bi < 8; bi++) {
                            const na = netOf(`${comp.id}:a${bi}`), nk = netOf(`${comp.id}:k${bi}`);
                            if (wireConnectedPins.has(`${comp.id}:a${bi}`) && wireConnectedPins.has(`${comp.id}:k${bi}`)) {
                                if (ledBarOn.get(`${comp.id}:${bi}`)) prop(na, nk);
                                else if (nk !== undefined && driven.has(nk) && na !== undefined && !driven.has(na)) { driven.add(na); changed = true; }
                            }
                        }
                    } else if (comp.kind === 'seg7_10') {
                        const nCom = netOf(`${comp.id}:com1`);
                        for (const sn of ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'dp']) {
                            const nSeg = netOf(`${comp.id}:${sn}`);
                            if (wireConnectedPins.has(`${comp.id}:${sn}`)) {
                                if (seg7TenOn.get(`${comp.id}:${sn}`)) prop(nSeg, nCom);
                                else if (nCom !== undefined && driven.has(nCom) && nSeg !== undefined && !driven.has(nSeg)) { driven.add(nSeg); changed = true; }
                            }
                        }
                    } else if (comp.kind === 'zener' && (zenerMode.get(comp.id) === 'FWD' || zenerMode.get(comp.id) === 'ZENER')) {
                        prop(netOf(`${comp.id}:anode`), netOf(`${comp.id}:cathode`));
                    } else if (comp.kind === 'potentiometer') {
                        prop(netOf(`${comp.id}:t1`), netOf(`${comp.id}:wiper`));
                        prop(netOf(`${comp.id}:wiper`), netOf(`${comp.id}:t2`));
                    } else if (comp.kind === 'motor' || comp.kind === 'buzzer' || comp.kind === 'vib_motor') {
                        prop(netOf(`${comp.id}:pos`), netOf(`${comp.id}:neg`));
                    } else if (comp.kind === 'multimeter' && (comp.mode === 'mA' || comp.mode === 'mA_ac' || comp.mode === 'ohm')) {
                        prop(netOf(`${comp.id}:pos`), netOf(`${comp.id}:neg`));
                    } else if (comp.kind === 'npn') {
                        const st = npnState.get(comp.id);
                        if (st?.beOn) prop(netOf(`${comp.id}:b`), netOf(`${comp.id}:e`));
                        if (st?.gCe > 1e-6) prop(netOf(`${comp.id}:c`), netOf(`${comp.id}:e`));
                    } else if (comp.kind === 'pnp') {
                        const st = pnpState.get(comp.id);
                        if (st?.ebOn) prop(netOf(`${comp.id}:e`), netOf(`${comp.id}:b`));
                        if (st?.gEc > 1e-6) prop(netOf(`${comp.id}:e`), netOf(`${comp.id}:c`));
                    } else if (comp.kind === 'nmos') {
                        const st = nmosState.get(comp.id);
                        if (st?.gDs > 1e-5) prop(netOf(`${comp.id}:d`), netOf(`${comp.id}:s`));
                    } else if (comp.kind === 'pmos') {
                        const st = pmosState.get(comp.id);
                        if (st?.gSd > 1e-5) prop(netOf(`${comp.id}:s`), netOf(`${comp.id}:d`));
                    } else if (comp.kind === 'reg7805' || comp.kind === 'reg33') {
                        const st = regOutState.get(comp.id);
                        prop(netOf(`${comp.id}:in`), netOf(`${comp.id}:gnd`));
                        if (st?.active) prop(netOf(`${comp.id}:out`), netOf(`${comp.id}:gnd`));
                    } else if (comp.kind === 'relay') {
                        prop(netOf(`${comp.id}:coil1`), netOf(`${comp.id}:coil2`));
                        const eng = Boolean(relayEngaged.get(comp.id));
                        prop(netOf(`${comp.id}:com`), netOf(eng ? `${comp.id}:no` : `${comp.id}:nc`));
                    } else if (comp.kind === 'optocoupler') {
                        const st = optoState.get(comp.id);
                        if (st?.ledOn) prop(netOf(`${comp.id}:anode`), netOf(`${comp.id}:cathode`));
                        if (st?.gCe > 1e-6) prop(netOf(`${comp.id}:col`), netOf(`${comp.id}:emit`));
                    } else if (comp.kind === 'pir') {
                        const st = pirState.get(comp.id);
                        if (st?.powered) prop(netOf(`${comp.id}:out`), netOf(`${comp.id}:gnd`));
                    } else if (comp.kind === 'tmp36') {
                        const st = tmp36State.get(comp.id);
                        if (st?.powered) prop(netOf(`${comp.id}:vout`), netOf(`${comp.id}:gnd`));
                    } else if (comp.kind === 'l293d') {
                        const st = l293dState.get(comp.id);
                        if (st?.powered) {
                            const nGnd = netOf(`${comp.id}:4`);
                            const outPins = ['3', '6', '11', '14'];
                            for (let oi = 0; oi < 4; oi++) {
                                if (st.outs[oi] !== null) prop(netOf(`${comp.id}:${outPins[oi]}`), nGnd);
                            }
                        }
                    } else if (comp.kind === 'ic555') {
                        const st = ic555State.get(comp.id);
                        if (wireConnectedPins.has(`${comp.id}:8`) && wireConnectedPins.has(`${comp.id}:1`)) {
                            prop(netOf(`${comp.id}:8`), netOf(`${comp.id}:5`));
                            prop(netOf(`${comp.id}:5`), netOf(`${comp.id}:1`));
                        }
                        if (st?.powered) {
                            prop(netOf(`${comp.id}:3`), netOf(`${comp.id}:1`));
                            if (st.q === 0) prop(netOf(`${comp.id}:7`), netOf(`${comp.id}:1`));
                        }
                    } else if (comp.kind === 'opamp') {
                        const st = opampMode.get(comp.id);
                        if (st?.powered) prop(netOf(`${comp.id}:6`), netOf(`${comp.id}:4`));
                    }
                }
            }
            return driven;
        }

        // Propagate true ground return paths through passive resistances/motors/closed paths for accurate open-cathode checks
        function computeGroundReturnNets() {
            const ret = new Set(trueGroundNets);
            // Any powered 74xx IC output actively driving LOW (0) provides a true ground sink path
            // (enables authentic active-low sinking LEDs on 7447, 74138, 74154, 7403, 7405, 7404, etc.!)
            for (const [pinKey, drv] of icOutputDrivers.entries()) {
                if (drv && drv.val === 0) {
                    const nOut = netOf(pinKey);
                    if (nOut !== undefined) ret.add(nOut);
                }
            }
            let changed = true;
            while (changed) {
                changed = false;
                const prop = (a, b) => {
                    if (a === undefined || b === undefined) return;
                    if (ret.has(a) && !ret.has(b)) { ret.add(b); changed = true; }
                    if (ret.has(b) && !ret.has(a)) { ret.add(a); changed = true; }
                };
                for (const comp of (doc.components || [])) {
                    if (comp.kind === 'resistor' || comp.kind === 'ldr' || comp.kind === 'thermistor' || comp.kind === 'bulb' || comp.kind === 'inductor') {
                        prop(netOf(`${comp.id}:a`), netOf(`${comp.id}:b`));
                    } else if (comp.kind === 'fuse' && !comp.blown) {
                        prop(netOf(`${comp.id}:a`), netOf(`${comp.id}:b`));
                    } else if ((comp.kind === 'capacitor' || comp.kind === 'capacitor_elec') && dt > 0) {
                        const isElec = comp.kind === 'capacitor_elec';
                        prop(netOf(isElec ? `${comp.id}:pos` : `${comp.id}:a`), netOf(isElec ? `${comp.id}:neg` : `${comp.id}:b`));
                    } else if (comp.kind === 'diode' || comp.kind === 'schottky') {
                        if (diodeOn.get(comp.id)) prop(netOf(`${comp.id}:anode`), netOf(`${comp.id}:cathode`));
                    } else if (comp.kind === 'lamp') {
                        // Allow series LEDs (V -> R -> LED1 -> LED2 -> GND) to propagate ground return path!
                        const na = netOf(`${comp.id}:anode`), nc = netOf(`${comp.id}:cathode`);
                        if (wireConnectedPins.has(`${comp.id}:anode`) && wireConnectedPins.has(`${comp.id}:cathode`) && ret.has(nc) && !ret.has(na)) {
                            ret.add(na); changed = true;
                        }
                    } else if (comp.kind === 'rgb_led') {
                        const ng = netOf(`${comp.id}:gnd`);
                        if (ng !== undefined && ret.has(ng)) {
                            for (const ch of ['r', 'g', 'b']) {
                                const na = netOf(`${comp.id}:${ch}`);
                                if (wireConnectedPins.has(`${comp.id}:${ch}`) && na !== undefined && !ret.has(na)) { ret.add(na); changed = true; }
                            }
                        }
                    } else if (comp.kind === 'led_bar') {
                        for (let bi = 0; bi < 8; bi++) {
                            const na = netOf(`${comp.id}:a${bi}`), nk = netOf(`${comp.id}:k${bi}`);
                            if (wireConnectedPins.has(`${comp.id}:a${bi}`) && wireConnectedPins.has(`${comp.id}:k${bi}`) && ret.has(nk) && !ret.has(na)) {
                                ret.add(na); changed = true;
                            }
                        }
                    } else if (comp.kind === 'seg7_10') {
                        const nCom = netOf(`${comp.id}:com1`);
                        if (nCom !== undefined && ret.has(nCom)) {
                            for (const sn of ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'dp']) {
                                const nSeg = netOf(`${comp.id}:${sn}`);
                                if (wireConnectedPins.has(`${comp.id}:${sn}`) && nSeg !== undefined && !ret.has(nSeg)) { ret.add(nSeg); changed = true; }
                            }
                        }
                    } else if (comp.kind === 'zener' && (zenerMode.get(comp.id) === 'FWD' || zenerMode.get(comp.id) === 'ZENER')) {
                        prop(netOf(`${comp.id}:anode`), netOf(`${comp.id}:cathode`));
                    } else if (comp.kind === 'potentiometer') {
                        prop(netOf(`${comp.id}:t1`), netOf(`${comp.id}:wiper`));
                        prop(netOf(`${comp.id}:wiper`), netOf(`${comp.id}:t2`));
                    } else if (comp.kind === 'motor' || comp.kind === 'buzzer' || comp.kind === 'vib_motor') {
                        prop(netOf(`${comp.id}:pos`), netOf(`${comp.id}:neg`));
                    } else if (comp.kind === 'multimeter' && (comp.mode === 'mA' || comp.mode === 'mA_ac')) {
                        prop(netOf(`${comp.id}:pos`), netOf(`${comp.id}:neg`));
                    } else if (comp.kind === 'npn') {
                        const st = npnState.get(comp.id);
                        if (st?.gCe > 1e-6) prop(netOf(`${comp.id}:c`), netOf(`${comp.id}:e`));
                    } else if (comp.kind === 'pnp') {
                        const st = pnpState.get(comp.id);
                        if (st?.gEc > 1e-6) prop(netOf(`${comp.id}:e`), netOf(`${comp.id}:c`));
                    } else if (comp.kind === 'nmos') {
                        const st = nmosState.get(comp.id);
                        if (st?.gDs > 1e-5) prop(netOf(`${comp.id}:d`), netOf(`${comp.id}:s`));
                    } else if (comp.kind === 'pmos') {
                        const st = pmosState.get(comp.id);
                        if (st?.gSd > 1e-5) prop(netOf(`${comp.id}:s`), netOf(`${comp.id}:d`));
                    } else if (comp.kind === 'reg7805' || comp.kind === 'reg33') {
                        const st = regOutState.get(comp.id);
                        if (st?.active) prop(netOf(`${comp.id}:out`), netOf(`${comp.id}:gnd`));
                    } else if (comp.kind === 'relay') {
                        const eng = Boolean(relayEngaged.get(comp.id));
                        prop(netOf(`${comp.id}:com`), netOf(eng ? `${comp.id}:no` : `${comp.id}:nc`));
                    } else if (comp.kind === 'optocoupler') {
                        const st = optoState.get(comp.id);
                        if (st?.gCe > 1e-6) prop(netOf(`${comp.id}:col`), netOf(`${comp.id}:emit`));
                    } else if (comp.kind === 'pir') {
                        const st = pirState.get(comp.id);
                        if (st?.powered) prop(netOf(`${comp.id}:out`), netOf(`${comp.id}:gnd`));
                    } else if (comp.kind === 'tmp36') {
                        const st = tmp36State.get(comp.id);
                        if (st?.powered) prop(netOf(`${comp.id}:vout`), netOf(`${comp.id}:gnd`));
                    } else if (comp.kind === 'l293d') {
                        const st = l293dState.get(comp.id);
                        if (st?.powered) {
                            const nGnd = netOf(`${comp.id}:4`);
                            const outPins = ['3', '6', '11', '14'];
                            for (let oi = 0; oi < 4; oi++) {
                                if (st.outs[oi] !== null) prop(netOf(`${comp.id}:${outPins[oi]}`), nGnd);
                            }
                        }
                    } else if (comp.kind === 'ic555') {
                        const st = ic555State.get(comp.id);
                        if (st?.powered) {
                            prop(netOf(`${comp.id}:3`), netOf(`${comp.id}:1`));
                            if (st.q === 0) prop(netOf(`${comp.id}:7`), netOf(`${comp.id}:1`));
                        }
                    } else if (comp.kind === 'opamp') {
                        const st = opampMode.get(comp.id);
                        if (st?.powered) prop(netOf(`${comp.id}:6`), netOf(`${comp.id}:4`));
                    }
                }
            }
            return ret;
        }

        // Reusable PWL nonlinear device state update (LEDs, RGB, LED-Bar, Diodes, Zeners, BJTs, MOSFETs, LDOs, Relays, Optos, NE555, Op-Amps)
        // Used in BOTH the main convergence loop AND post-edge analog settle so FF/counter edges drive NPN/MOSFET/Relay/LED on the EXACT same tick!
        function updatePwlDevices(curGndRet, skip555 = false) {
            let stateChanged = false;
            // 1. Update LED PWL diode states
            for (const comp of (doc.components || [])) {
                if (comp.kind === 'bulb' && comp.ptc && SimCore?.Nonlinear) {
                    const na = netOf(`${comp.id}:a`);
                    const nb = netOf(`${comp.id}:b`);
                    const bothDriven = drivenNets.has(na) && drivenNets.has(nb);
                    const vNew = bothDriven ? (nodeV[na] - nodeV[nb]) : 0;
                    const prev = bulbPtcNr.get(comp.id);
                    const rHot = Math.max(4, Number(comp.ohms) || 24);
                    const compPtc = SimCore.Nonlinear.ptcFilamentCompanion(vNew, { rHot, rCold: rHot / 8, vRated: 9 });
                    if (!prev || Math.abs(vNew - prev.v) > 1e-3) {
                        bulbPtcNr.set(comp.id, { v: vNew, comp: compPtc });
                        stateChanged = true;
                    } else {
                        bulbPtcNr.set(comp.id, { v: vNew, comp: compPtc });
                    }
                } else if (comp.kind === 'lamp') {
                    const na = netOf(`${comp.id}:anode`);
                    const nc = netOf(`${comp.id}:cathode`);
                    const bothDriven = drivenNets.has(na) && drivenNets.has(nc) && curGndRet.has(nc);
                    const vf = LED_VF[comp.color || 'emerald'] || 2.2;
                    const vd = nodeV[na] - nodeV[nc];
                    const wasOn = Boolean(ledOn.get(comp.id));
                    const nextOn = bothDriven && (wasOn ? vd > vf - 0.005 : vd >= vf);
                    if (nextOn !== wasOn) {
                        ledOn.set(comp.id, nextOn);
                        stateChanged = true;
                    }
                } else if (comp.kind === 'rgb_led') {
                    const ng = netOf(`${comp.id}:gnd`);
                    for (const ch of ['r', 'g', 'b']) {
                        const na = netOf(`${comp.id}:${ch}`);
                        const key = `${comp.id}:${ch}`;
                        const bothDriven = drivenNets.has(na) && drivenNets.has(ng) && curGndRet.has(ng);
                        const vf = RGB_VF[ch];
                        const vd = nodeV[na] - nodeV[ng];
                        const wasOn = Boolean(rgbOn.get(key));
                        const nextOn = bothDriven && (wasOn ? vd > vf - 0.005 : vd >= vf);
                        if (nextOn !== wasOn) {
                            rgbOn.set(key, nextOn);
                            stateChanged = true;
                        }
                    }
                } else if (comp.kind === 'seg7_10') {
                    const nCom = netOf(`${comp.id}:com1`);
                    for (const sn of ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'dp']) {
                        const nSeg = netOf(`${comp.id}:${sn}`);
                        const key = `${comp.id}:${sn}`;
                        const bothDriven = drivenNets.has(nSeg) && drivenNets.has(nCom) && curGndRet.has(nCom);
                        const vd = nodeV[nSeg] - nodeV[nCom];
                        const wasOn = Boolean(seg7TenOn.get(key));
                        const nextOn = bothDriven && (wasOn ? vd > 1.995 : vd >= 2.0);
                        if (nextOn !== wasOn) {
                            seg7TenOn.set(key, nextOn);
                            stateChanged = true;
                        }
                    }
                } else if (comp.kind === 'npn') {
                    const ne = netOf(`${comp.id}:e`);
                    const nb = netOf(`${comp.id}:b`);
                    const nc = netOf(`${comp.id}:c`);
                    const prev = npnState.get(comp.id) || { beOn: false, gCe: 1e-8, nr: null, vbePrev: 0, vbcPrev: 0 };
                    const beDriven = drivenNets.has(nb) && drivenNets.has(ne);
                    if (beDriven && SimCore && SimCore.Nonlinear) {
                        const vB = nodeV[nb], vC = drivenNets.has(nc) ? nodeV[nc] : nodeV[ne], vE = nodeV[ne];
                        const nr = SimCore.Nonlinear.bjtCompanion(vB, vC, vE, {
                            polarity: 1, betaF: 100, betaR: 2.0, vaf: 100, is: 1e-13, gmin: 1e-8,
                            vbePrev: prev.vbePrev, vbcPrev: prev.vbcPrev
                        });
                        const nextBeOn = nr.vbe > 0.45;
                        const nextGCe = Math.max(1e-8, nr.gm + nr.go);
                        const dV = Math.max(Math.abs(nr.vbe - prev.vbePrev), Math.abs(nr.vbc - prev.vbcPrev));
                        if (!prev.nr || nr.limited || dV > 1e-3 || nextBeOn !== prev.beOn) {
                            npnState.set(comp.id, { beOn: nextBeOn, gCe: nextGCe, nr, vbePrev: nr.vbe, vbcPrev: nr.vbc });
                            stateChanged = true;
                        } else {
                            npnState.set(comp.id, { beOn: nextBeOn, gCe: nextGCe, nr, vbePrev: nr.vbe, vbcPrev: nr.vbc });
                        }
                    } else if (prev.nr || prev.beOn) {
                        npnState.set(comp.id, { beOn: false, gCe: 1e-8, nr: null, vbePrev: 0, vbcPrev: 0 });
                        stateChanged = true;
                    }
                } else if (comp.kind === 'diode' || comp.kind === 'schottky') {
                    const na = netOf(`${comp.id}:anode`);
                    const nc = netOf(`${comp.id}:cathode`);
                    const isSch = comp.kind === 'schottky';
                    const vf = isSch ? 0.3 : 0.7;
                    const rs = isSch ? 1.2 : 2.0;
                    const bothDriven = drivenNets.has(na) && drivenNets.has(nc);
                    const vdRaw = bothDriven ? (nodeV[na] - nodeV[nc]) : 0;
                    if (bothDriven && SimCore && SimCore.Nonlinear) {
                        const prevNr = diodeNr.get(comp.id);
                        const vOld = prevNr ? prevNr.vd : 0;
                        const dOpts = { vf, vScale: 0.012, iRef: 0.01, rs, gmin: 1e-8 };
                        const lim = SimCore.Nonlinear.limitDiodeStep(vdRaw, vOld, dOpts);
                        const c = SimCore.Nonlinear.diodeCompanion(lim.v, dOpts);
                        const nextOn = c.i > 1e-5;
                        if (!prevNr || lim.limited || Math.abs(lim.v - vOld) > 1e-3 || nextOn !== Boolean(diodeOn.get(comp.id))) {
                            diodeNr.set(comp.id, { vd: lim.v, comp: c, mode: c.mode });
                            diodeOn.set(comp.id, nextOn);
                            stateChanged = true;
                        } else {
                            diodeNr.set(comp.id, { vd: lim.v, comp: c, mode: c.mode });
                        }
                    } else if (diodeNr.has(comp.id) || diodeOn.get(comp.id)) {
                        diodeNr.delete(comp.id);
                        diodeOn.set(comp.id, false);
                        stateChanged = true;
                    }
                } else if (comp.kind === 'zener') {
                    const na = netOf(`${comp.id}:anode`);
                    const nc = netOf(`${comp.id}:cathode`);
                    const vz = Math.max(2.0, Number(comp.vz) || 5.1);
                    const bothDriven = drivenNets.has(na) && drivenNets.has(nc);
                    const vdRaw = bothDriven ? (nodeV[na] - nodeV[nc]) : 0;
                    if (bothDriven && SimCore && SimCore.Nonlinear) {
                        const prevNr = zenerNr.get(comp.id);
                        const vOld = prevNr ? prevNr.vd : 0;
                        const zOpts = { vf: 0.7, vz, vScale: 0.012, vScaleZ: 0.012, iRef: 0.01, iRefZ: 0.005, rs: vdRaw < 0 ? 8.0 : 2.0, gmin: 1e-8 };
                        const lim = SimCore.Nonlinear.limitDiodeStep(vdRaw, vOld, zOpts);
                        const c = SimCore.Nonlinear.diodeCompanion(lim.v, zOpts);
                        const nextM = c.i > 1e-5 ? 'FWD' : (c.i < -1e-5 ? 'ZENER' : 'OFF');
                        if (!prevNr || lim.limited || Math.abs(lim.v - vOld) > 1e-3 || nextM !== (zenerMode.get(comp.id) || 'OFF')) {
                            zenerNr.set(comp.id, { vd: lim.v, comp: c, mode: nextM });
                            zenerMode.set(comp.id, nextM);
                            stateChanged = true;
                        } else {
                            zenerNr.set(comp.id, { vd: lim.v, comp: c, mode: nextM });
                        }
                    } else if (zenerNr.has(comp.id) || (zenerMode.get(comp.id) || 'OFF') !== 'OFF') {
                        zenerNr.delete(comp.id);
                        zenerMode.set(comp.id, 'OFF');
                        stateChanged = true;
                    }
                } else if (comp.kind === 'pnp') {
                    const ne = netOf(`${comp.id}:e`);
                    const nb = netOf(`${comp.id}:b`);
                    const nc = netOf(`${comp.id}:c`);
                    const prev = pnpState.get(comp.id) || { ebOn: false, gEc: 1e-8, nr: null, vbePrev: 0, vbcPrev: 0 };
                    const ebDriven = drivenNets.has(ne) && drivenNets.has(nb);
                    if (ebDriven && SimCore && SimCore.Nonlinear) {
                        const vB = nodeV[nb], vC = drivenNets.has(nc) ? nodeV[nc] : nodeV[ne], vE = nodeV[ne];
                        const nr = SimCore.Nonlinear.bjtCompanion(vB, vC, vE, {
                            polarity: -1, betaF: 100, betaR: 2.0, vaf: 100, is: 1e-13, gmin: 1e-8,
                            vbePrev: prev.vbePrev, vbcPrev: prev.vbcPrev
                        });
                        const nextEbOn = nr.vbe > 0.45;
                        const nextGEc = Math.max(1e-8, nr.gm + nr.go);
                        const dV = Math.max(Math.abs(nr.vbe - prev.vbePrev), Math.abs(nr.vbc - prev.vbcPrev));
                        if (!prev.nr || nr.limited || dV > 1e-3 || nextEbOn !== prev.ebOn) {
                            pnpState.set(comp.id, { ebOn: nextEbOn, gEc: nextGEc, nr, vbePrev: nr.vbe, vbcPrev: nr.vbc });
                            stateChanged = true;
                        } else {
                            pnpState.set(comp.id, { ebOn: nextEbOn, gEc: nextGEc, nr, vbePrev: nr.vbe, vbcPrev: nr.vbc });
                        }
                    } else if (prev.nr || prev.ebOn) {
                        pnpState.set(comp.id, { ebOn: false, gEc: 1e-8, nr: null, vbePrev: 0, vbcPrev: 0 });
                        stateChanged = true;
                    }
                } else if (comp.kind === 'nmos') {
                    const ng = netOf(`${comp.id}:g`);
                    const nd = netOf(`${comp.id}:d`);
                    const ns = netOf(`${comp.id}:s`);
                    const vth = Math.max(0.8, Math.min(5.0, Number(comp.vth) || 2.0));
                    const prev = nmosState.get(comp.id) || { gDs: 1e-8, on: false, nr: null, vDPrev: 0, vSPrev: 0, vGPrev: 0 };
                    const gsDriven = drivenNets.has(ng) && drivenNets.has(ns);
                    if (gsDriven && SimCore && SimCore.Nonlinear) {
                        const vG = nodeV[ng], vS = nodeV[ns], vD = drivenNets.has(nd) ? nodeV[nd] : vS;
                        const nr = SimCore.Nonlinear.mosfetCompanion(vG, vD, vS, {
                            polarity: 1, vth, beta: 0.5, lambda: 0.02, gmin: 1e-8,
                            vGPrev: prev.nr ? prev.vGPrev : undefined,
                            vDPrev: prev.nr ? prev.vDPrev : undefined,
                            vSPrev: prev.nr ? prev.vSPrev : undefined
                        });
                        const nextOn = nr.region !== 'CUTOFF';
                        const nextG = Math.max(1e-8, nr.gds + nr.gm);
                        const dV = Math.max(Math.abs(vG - prev.vGPrev), Math.abs(vD - prev.vDPrev), Math.abs(vS - prev.vSPrev));
                        if (!prev.nr || nr.limited || nextOn !== prev.on || dV > 2e-3) {
                            nmosState.set(comp.id, { gDs: nextG, on: nextOn, nr, vDPrev: vD, vSPrev: vS, vGPrev: vG });
                            stateChanged = true;
                        } else {
                            nmosState.set(comp.id, { gDs: nextG, on: nextOn, nr, vDPrev: vD, vSPrev: vS, vGPrev: vG });
                        }
                    } else if (prev.nr || prev.on) {
                        nmosState.set(comp.id, { gDs: 1e-8, on: false, nr: null, vDPrev: 0, vSPrev: 0, vGPrev: 0 });
                        stateChanged = true;
                    }
                } else if (comp.kind === 'reg7805' || comp.kind === 'reg33') {
                    const is33 = comp.kind === 'reg33';
                    const nIn = netOf(`${comp.id}:in`);
                    const nGnd = netOf(`${comp.id}:gnd`);
                    const inWired = wireConnectedPins.has(`${comp.id}:in`) && drivenNets.has(nIn);
                    const gndWired = wireConnectedPins.has(`${comp.id}:gnd`) && curGndRet.has(nGnd);
                    const vIn = (inWired && gndWired) ? (nodeV[nIn] - nodeV[nGnd]) : 0;
                    const minIn = is33 ? 1.8 : 2.2;
                    const dropout = is33 ? 1.1 : 1.8;
                    const vTarget = is33 ? 3.3 : 5.0;
                    const active = inWired && gndWired && vIn >= minIn;
                    const vOut = active ? Math.min(vTarget, Math.max(0, vIn - dropout)) : 0;
                    const prev = regOutState.get(comp.id) || { active: false, vOut: 0 };
                    if (active !== prev.active || Math.abs(vOut - prev.vOut) > 0.02) {
                        regOutState.set(comp.id, { active, vOut });
                        stateChanged = true;
                    }
                } else if (comp.kind === 'pmos') {
                    const ng = netOf(`${comp.id}:g`);
                    const nd = netOf(`${comp.id}:d`);
                    const ns = netOf(`${comp.id}:s`);
                    const vth = Math.max(0.8, Math.min(5.0, Number(comp.vth) || 2.0));
                    const prev = pmosState.get(comp.id) || { gSd: 1e-8, on: false, nr: null, vDPrev: 0, vSPrev: 0, vGPrev: 0 };
                    const gsDriven = drivenNets.has(ng) && drivenNets.has(ns);
                    if (gsDriven && SimCore && SimCore.Nonlinear) {
                        const vG = nodeV[ng], vS = nodeV[ns], vD = drivenNets.has(nd) ? nodeV[nd] : vS;
                        const nr = SimCore.Nonlinear.mosfetCompanion(vG, vD, vS, {
                            polarity: -1, vth, beta: 0.5, lambda: 0.02, gmin: 1e-8,
                            vGPrev: prev.nr ? prev.vGPrev : undefined,
                            vDPrev: prev.nr ? prev.vDPrev : undefined,
                            vSPrev: prev.nr ? prev.vSPrev : undefined
                        });
                        const nextOn = nr.region !== 'CUTOFF';
                        const nextG = Math.max(1e-8, nr.gds + nr.gm);
                        const dV = Math.max(Math.abs(vG - prev.vGPrev), Math.abs(vD - prev.vDPrev), Math.abs(vS - prev.vSPrev));
                        if (!prev.nr || nr.limited || nextOn !== prev.on || dV > 2e-3) {
                            pmosState.set(comp.id, { gSd: nextG, on: nextOn, nr, vDPrev: vD, vSPrev: vS, vGPrev: vG });
                            stateChanged = true;
                        } else {
                            pmosState.set(comp.id, { gSd: nextG, on: nextOn, nr, vDPrev: vD, vSPrev: vS, vGPrev: vG });
                        }
                    } else if (prev.nr || prev.on) {
                        pmosState.set(comp.id, { gSd: 1e-8, on: false, nr: null, vDPrev: 0, vSPrev: 0, vGPrev: 0 });
                        stateChanged = true;
                    }
                } else if (comp.kind === 'optocoupler') {
                    const na = netOf(`${comp.id}:anode`);
                    const nk = netOf(`${comp.id}:cathode`);
                    const nc = netOf(`${comp.id}:col`);
                    const ne = netOf(`${comp.id}:emit`);
                    const prev = optoState.get(comp.id) || { ledOn: false, gCe: 1e-8 };
                    const ledDriven = drivenNets.has(na) && drivenNets.has(nk);
                    const vLed = ledDriven ? (nodeV[na] - nodeV[nk]) : 0;
                    const nextLedOn = ledDriven && (prev.ledOn ? vLed > 1.15 : vLed >= 1.2);
                    const iLedMa = nextLedOn ? Math.max(0, ((vLed - 1.2) / 20.0) * 1000) : 0;
                    const vce = (drivenNets.has(nc) && drivenNets.has(ne)) ? (nodeV[nc] - nodeV[ne]) : 0;
                    let nextGCe = 1e-8;
                    if (nextLedOn && iLedMa >= 1.0 && vce > 0.15) {
                        const targetG = Math.min(0.35, 0.02 * iLedMa);
                        nextGCe = prev.gCe > 1e-5 ? (0.5 * prev.gCe + 0.5 * targetG) : targetG;
                    }
                    if (nextLedOn !== prev.ledOn || Math.abs(nextGCe - prev.gCe) > Math.max(1e-5, prev.gCe * 0.08)) {
                        optoState.set(comp.id, { ledOn: nextLedOn, gCe: nextGCe });
                        stateChanged = true;
                    }
                } else if (comp.kind === 'led_bar') {
                    const BAR_VF = [2.2, 2.2, 2.2, 2.2, 2.1, 2.1, 2.0, 2.0];
                    for (let bi = 0; bi < 8; bi++) {
                        const na = netOf(`${comp.id}:a${bi}`);
                        const nk = netOf(`${comp.id}:k${bi}`);
                        const key = `${comp.id}:${bi}`;
                        const bothDriven = drivenNets.has(na) && drivenNets.has(nk) && curGndRet.has(nk);
                        const vf = BAR_VF[bi];
                        const vd = nodeV[na] - nodeV[nk];
                        const wasOn = Boolean(ledBarOn.get(key));
                        const nextOn = bothDriven && (wasOn ? vd > vf - 0.05 : vd >= vf);
                        if (nextOn !== wasOn) {
                            ledBarOn.set(key, nextOn);
                            stateChanged = true;
                        }
                    }
                } else if (comp.kind === 'pir') {
                    const nVcc = netOf(`${comp.id}:vcc`);
                    const nGnd = netOf(`${comp.id}:gnd`);
                    const vccConn = wireConnectedPins.has(`${comp.id}:vcc`) && drivenNets.has(nVcc);
                    const gndConn = wireConnectedPins.has(`${comp.id}:gnd`) && curGndRet.has(nGnd);
                    const sup = (vccConn && gndConn) ? (nodeV[nVcc] - nodeV[nGnd]) : 0;
                    const powered = vccConn && gndConn && sup >= 4.2 && sup <= 13.5;
                    const vOut = powered ? (comp.motion ? 3.3 : 0.0) : 0;
                    const prev = pirState.get(comp.id) || { powered: false, vOut: 0 };
                    if (powered !== prev.powered || Math.abs(vOut - prev.vOut) > 0.02) {
                        pirState.set(comp.id, { powered, vOut });
                        stateChanged = true;
                    }
                } else if (comp.kind === 'tmp36') {
                    const nVcc = netOf(`${comp.id}:vcc`);
                    const nGnd = netOf(`${comp.id}:gnd`);
                    const vccConn = wireConnectedPins.has(`${comp.id}:vcc`) && drivenNets.has(nVcc);
                    const gndConn = wireConnectedPins.has(`${comp.id}:gnd`) && curGndRet.has(nGnd);
                    const sup = (vccConn && gndConn) ? (nodeV[nVcc] - nodeV[nGnd]) : 0;
                    const powered = vccConn && gndConn && sup >= 2.6 && sup <= 6.0;
                    const vOut = powered ? Math.min(sup - 0.1, computeTmp36Volts(comp.tempC ?? 25)) : 0;
                    const prev = tmp36State.get(comp.id) || { powered: false, vOut: 0 };
                    if (powered !== prev.powered || Math.abs(vOut - prev.vOut) > 0.005) {
                        tmp36State.set(comp.id, { powered, vOut });
                        stateChanged = true;
                    }
                } else if (comp.kind === 'l293d') {
                    const nGnd = netOf(`${comp.id}:4`);
                    const nVcc1 = netOf(`${comp.id}:16`);
                    const nVcc2 = netOf(`${comp.id}:8`);
                    const gndConn = (wireConnectedPins.has(`${comp.id}:4`) || wireConnectedPins.has(`${comp.id}:5`) || wireConnectedPins.has(`${comp.id}:12`) || wireConnectedPins.has(`${comp.id}:13`)) && curGndRet.has(nGnd);
                    const vcc1Conn = wireConnectedPins.has(`${comp.id}:16`) && drivenNets.has(nVcc1);
                    const vcc2Conn = wireConnectedPins.has(`${comp.id}:8`) && drivenNets.has(nVcc2);
                    const vGnd = gndConn ? nodeV[nGnd] : 0;
                    const vVcc1 = (vcc1Conn && gndConn) ? (nodeV[nVcc1] - vGnd) : 0;
                    const vVcc2 = (vcc2Conn && gndConn) ? (nodeV[nVcc2] - vGnd) : 0;
                    const powered = vcc1Conn && gndConn && vVcc1 >= 4.2 && vVcc1 <= 7.0;
                    const readHi = pin => {
                        const n = netOf(`${comp.id}:${pin}`);
                        return wireConnectedPins.has(`${comp.id}:${pin}`) && drivenNets.has(n) && (nodeV[n] - vGnd) >= 2.0;
                    };
                    const en12 = powered && readHi('1');
                    const en34 = powered && readHi('9');
                    const outs = [
                        en12 ? (readHi('2') ? 1 : 0) : null,
                        en12 ? (readHi('7') ? 1 : 0) : null,
                        en34 ? (readHi('10') ? 1 : 0) : null,
                        en34 ? (readHi('15') ? 1 : 0) : null
                    ];
                    const prev = l293dState.get(comp.id) || { powered: false, en12: false, en34: false, vVcc2: 0, outs: [null, null, null, null] };
                    const outsDiff = outs.some((v, idx) => v !== prev.outs[idx]);
                    if (powered !== prev.powered || en12 !== prev.en12 || en34 !== prev.en34 || Math.abs(vVcc2 - prev.vVcc2) > 0.05 || outsDiff) {
                        l293dState.set(comp.id, { powered, en12, en34, vVcc2, outs });
                        stateChanged = true;
                    }
                } else if (comp.kind === 'relay') {
                    const nc1 = netOf(`${comp.id}:coil1`);
                    const nc2 = netOf(`${comp.id}:coil2`);
                    const coilConn = wireConnectedPins.has(`${comp.id}:coil1`) && wireConnectedPins.has(`${comp.id}:coil2`) && drivenNets.has(nc1) && drivenNets.has(nc2);
                    const vCoil = coilConn ? Math.abs(nodeV[nc1] - nodeV[nc2]) : 0;
                    const wasEng = Boolean(relayEngaged.get(comp.id));
                    const nextEng = wasEng ? vCoil >= 2.0 : vCoil >= 3.5;
                    if (nextEng !== wasEng) {
                        relayEngaged.set(comp.id, nextEng);
                        stateChanged = true;
                    }
                } else if (comp.kind === 'ic555' && !skip555) {
                    const nGnd = netOf(`${comp.id}:1`);
                    const nTrig = netOf(`${comp.id}:2`);
                    const nRst = netOf(`${comp.id}:4`);
                    const nCtrl = netOf(`${comp.id}:5`);
                    const nThres = netOf(`${comp.id}:6`);
                    const nVcc = netOf(`${comp.id}:8`);
                    const vccConn = wireConnectedPins.has(`${comp.id}:8`) && drivenNets.has(nVcc);
                    const gndConn = wireConnectedPins.has(`${comp.id}:1`) && curGndRet.has(nGnd);
                    const vVcc = vccConn ? nodeV[nVcc] : 0;
                    const vGnd = gndConn ? nodeV[nGnd] : 0;
                    const sup = (vccConn && gndConn) ? (vVcc - vGnd) : 0;
                    const powered = vccConn && gndConn && sup >= 2.8 && sup <= 16.0;
                    const prev = ic555State.get(comp.id) || { powered: false, q: 0, vVcc: 5, vGnd: 0 };
                    let nextQ = prev.q;
                    if (powered) {
                        const ctrlShortGnd = wireConnectedPins.has(`${comp.id}:5`) && nCtrl === nGnd;
                        const vCtrl = drivenNets.has(nCtrl) ? (nodeV[nCtrl] - vGnd) : (sup * 2 / 3);
                        const vHi = Math.max(0.4, vCtrl);
                        const vLo = vHi * 0.5;
                        const rstWired = wireConnectedPins.has(`${comp.id}:4`) && drivenNets.has(nRst);
                        const rstLow = rstWired && ((nodeV[nRst] - vGnd) < 0.7);
                        const trigWired = wireConnectedPins.has(`${comp.id}:2`) && drivenNets.has(nTrig);
                        const thresWired = wireConnectedPins.has(`${comp.id}:6`) && drivenNets.has(nThres);
                        const vTrig = trigWired ? (nodeV[nTrig] - vGnd) : vHi;
                        const vThres = thresWired ? (nodeV[nThres] - vGnd) : vLo;
                        if (rstLow || ctrlShortGnd) {
                            nextQ = 0;
                        } else if (dt === 0 && !ic555StaticFlipped.has(comp.id)) {
                            // Static DC (dt=0): evaluate comparator once without thrashing against itself
                            if (trigWired && vTrig < vLo) nextQ = 1;
                            else if (thresWired && vThres > vHi) nextQ = 0;
                            if (nextQ !== prev.q) ic555StaticFlipped.add(comp.id);
                        }
                        // Transient (dt > 0): keep q stable within this Backward-Euler substep so fast RC
                        // values (e.g. 100nF + 1kΩ) never thrash 1->0->1 against the stale start-of-step vPrev!
                        // The comparator latches nextQ once at the end of the substep after comp._vc updates.
                    }
                    if (powered !== prev.powered || nextQ !== prev.q || Math.abs(vVcc - prev.vVcc) > 0.05) {
                        ic555State.set(comp.id, { powered, q: nextQ, vVcc, vGnd });
                        stateChanged = true;
                    }
                } else if (comp.kind === 'opamp') {
                    const nInN = netOf(`${comp.id}:2`);
                    const nInP = netOf(`${comp.id}:3`);
                    const nVneg = netOf(`${comp.id}:4`);
                    const nVpos = netOf(`${comp.id}:7`);
                    const vpConn = wireConnectedPins.has(`${comp.id}:7`) && drivenNets.has(nVpos);
                    const vnConn = wireConnectedPins.has(`${comp.id}:4`) && drivenNets.has(nVneg);
                    const vPlus = vpConn ? nodeV[nVpos] : 0;
                    const vMinus = vnConn ? nodeV[nVneg] : 0;
                    const sup = (vpConn && vnConn) ? (vPlus - vMinus) : 0;
                    const powered = vpConn && vnConn && sup >= 3.0 && sup <= 36.0;
                    const prev = opampMode.get(comp.id) || { powered: false, mode: 'LINEAR', vPlus: 9, vMinus: 0, nr: null, vDiffPrev: null };
                    if (!powered) {
                        if (prev.powered || prev.nr) {
                            opampMode.set(comp.id, { powered: false, mode: 'LINEAR', vPlus, vMinus, nr: null, vDiffPrev: null });
                            stateChanged = true;
                        }
                    } else if (SimCore && SimCore.Nonlinear) {
                        const vMax = vPlus - 0.5;
                        const vMin = vMinus + 0.5;
                        const vInP = drivenNets.has(nInP) ? nodeV[nInP] : 0;
                        const vInN = drivenNets.has(nInN) ? nodeV[nInN] : 0;
                        const nr = SimCore.Nonlinear.opAmpCompanion(vInP, vInN, vMax, vMin, 2000, 50, prev.vDiffPrev);
                        const dDiff = prev.vDiffPrev === null ? 1 : Math.abs(nr.vDiff - prev.vDiffPrev);
                        if (!prev.powered || !prev.nr || nr.mode !== prev.mode || dDiff > 5e-4 || Math.abs(vPlus - prev.vPlus) > 0.05 || Math.abs(vMinus - prev.vMinus) > 0.05) {
                            opampMode.set(comp.id, { powered: true, mode: nr.mode, vPlus, vMinus, nr, vDiffPrev: nr.vDiff });
                            stateChanged = true;
                        } else {
                            opampMode.set(comp.id, { powered: true, mode: nr.mode, vPlus, vMinus, nr, vDiffPrev: nr.vDiff });
                        }
                    }
                }
            }
            return stateChanged;
        }

        // Iterative Digital-Analog + Nonlinear Relaxation Loop (up to 28 passes; linear/simple circuits exit in 1-2)
        let nodeV = new Float64Array(nets.length);
        let drivenNets = new Set();
        let lastPassOscillating = false;

        for (let pass = 0; pass < 28; pass++) {
            nodeV = runAnalogPass();
            drivenNets = computeDrivenNets();
            const curGndRet = computeGroundReturnNets();
            let stateChanged = updatePwlDevices(curGndRet, false);

            // 2. Evaluate all 74xx DIP ICs (Safe operating window: 4.0V - 5.5V, Warning: 5.5V - 6.5V, Corrupted: >6.5V or Reverse)
            // Fast inner digital combinational propagation (up to 128 levels) settles deep multi-IC gate chains
            // in 1-2 MNA passes instead of hitting the 16-pass analog loop cap!
            const gndReturnNets = curGndRet;
            const fastNetDrivers = new Map();        // netId -> Map<driverId, 0 | 1>
            const fastDigitalNetVal = new Map();     // netId -> 0 | 1 (updated strong IC drivers within this pass)
            const fastDigitalConflicted = new Set(); // nets with opposing strong drivers -> defer to MNA
            const recomputeFastNet = nid => {
                const drvMap = fastNetDrivers.get(nid);
                if (!drvMap || drvMap.size === 0) {
                    fastDigitalNetVal.delete(nid);
                    fastDigitalConflicted.delete(nid);
                    return;
                }
                let seen0 = false;
                let seen1 = false;
                for (const v of drvMap.values()) {
                    if (v === 0) seen0 = true;
                    else if (v === 1) seen1 = true;
                    if (seen0 && seen1) break;
                }
                if (seen0 && seen1) {
                    fastDigitalConflicted.add(nid);
                    fastDigitalNetVal.delete(nid);
                } else {
                    fastDigitalConflicted.delete(nid);
                    fastDigitalNetVal.set(nid, seen1 ? 1 : 0);
                }
            };
            const recordFastDriver = (outKey, val, isOC, driverId = outKey) => {
                const nOut = netOf(outKey);
                if (nOut === undefined || analogPinNetSet.has(nOut)) return;
                if (val === 0 || (val === 1 && !isOC)) {
                    let drvMap = fastNetDrivers.get(nOut);
                    if (!drvMap) {
                        drvMap = new Map();
                        fastNetDrivers.set(nOut, drvMap);
                    }
                    if (drvMap.get(driverId) !== val) {
                        drvMap.set(driverId, val);
                        recomputeFastNet(nOut);
                    }
                } else {
                    const drvMap = fastNetDrivers.get(nOut);
                    if (drvMap && drvMap.delete(driverId)) {
                        recomputeFastNet(nOut);
                    }
                }
            };
            for (const comp of (doc.components || [])) {
                if (comp.kind === 'clock') {
                    recordFastDriver(`${comp.id}:out`, comp.value ? 1 : 0, false, `clk:${comp.id}:out`);
                } else if (comp.kind === 'dip4') {
                    const bits = Array.isArray(comp.bits) ? comp.bits : [0, 0, 0, 0];
                    for (let b = 0; b < 4; b++) {
                        if (bits[b]) recordFastDriver(`${comp.id}:B${b}`, 1, false, `dip4:${comp.id}:B${b}`);
                    }
                }
            }
            for (const { comp, activeKey } of standaloneSwitches) {
                if (comp.closed) recordFastDriver(activeKey, 1, false, `sw:${activeKey}`);
            }
            for (const nid of gndRefNets) {
                if (!analogPinNetSet.has(nid)) {
                    let drvMap = fastNetDrivers.get(nid);
                    if (!drvMap) {
                        drvMap = new Map();
                        fastNetDrivers.set(nid, drvMap);
                    }
                    drvMap.set(`gnd:${nid}`, 0);
                    recomputeFastNet(nid);
                }
            }
            for (const [outKey, drv] of icOutputDrivers.entries()) {
                recordFastDriver(outKey, drv.val, drv.openCollector);
            }
            let dConverged = false;

            for (let dIter = 0; dIter < 128; dIter++) {
                let dChanged = false;
                for (const comp of (doc.components || [])) {
                    if (comp.kind !== 'ic') continue;
                    const spec = IC_CATALOG[comp.model];
                    if (!spec) continue;
                    const vccKey = `${comp.id}:${spec.vccPin || 14}`;
                    const gndKey = `${comp.id}:${spec.gndPin || 7}`;
                    const nVcc = netOf(vccKey);
                    const nGnd = netOf(gndKey);
                    const vccConn = doc.autoPower || (wireConnectedPins.has(vccKey) && drivenNets.has(nVcc));
                    const gndConn = doc.autoPower || (wireConnectedPins.has(gndKey) && drivenNets.has(nGnd));
                    const vVcc = doc.autoPower ? 5.0 : (vccConn ? nodeV[nVcc] : null);
                    const vGnd = doc.autoPower ? 0.0 : (gndConn ? nodeV[nGnd] : null);
                    const hasGndReturn = doc.autoPower || gndReturnNets.has(nGnd);

                    const family = SimCore ? SimCore.MixedSignalBridge.getFamily(comp.model, spec) : { vccMin: 4.0, vccMax: 5.5, burnoutV: 6.5, vIL: 0.8, vIH: 2.0, schmitt: false };
                    const supplyV = (vVcc !== null && vGnd !== null) ? (vVcc - vGnd) : null;
                    const reversePower = Boolean(supplyV !== null && supplyV < -0.3);
                    const overVoltageCorrupted = Boolean(supplyV !== null && supplyV > family.burnoutV);
                    const overVoltageWarn = Boolean(supplyV !== null && supplyV > family.vccMax && supplyV <= family.burnoutV);
                    const underVoltage = Boolean(supplyV !== null && supplyV >= 0.3 && supplyV < family.vccMin);
                    const corrupted = reversePower || overVoltageCorrupted;
                    const powered = Boolean(supplyV !== null && hasGndReturn && supplyV >= family.vccMin && !corrupted);

                    const getLogicPinByKey = pk => {
                        const np = netOf(pk);
                        if (!wireConnectedPins.has(pk)) return null;
                        if (fastDigitalNetVal.has(np) && !fastDigitalConflicted.has(np) && !analogPinNetSet.has(np)) {
                            return fastDigitalNetVal.get(np);
                        }
                        if (!drivenNets.has(np)) {
                            return openSwitchLogicBias.has(np) ? openSwitchLogicBias.get(np) : null;
                        }
                        const vRel = nodeV[np] - (vGnd || 0);
                        if (SimCore) {
                            const prevBit = comp._schmittIn ? comp._schmittIn[pk] : null;
                            const bit = SimCore.MixedSignalBridge.classifyVoltage(vRel, prevBit, family, supplyV || 5.0, family.schmitt);
                            if (family.schmitt && (bit === 0 || bit === 1)) {
                                if (!comp._schmittIn) comp._schmittIn = {};
                                comp._schmittIn[pk] = bit;
                            }
                            return bit;
                        }
                        if (vRel >= 2.0) return 1;
                        if (vRel <= 0.8) return 0;
                        return null;
                    };
                    const getLogicPin = pNum => getLogicPinByKey(`${comp.id}:${pNum}`);

                    const gatesMap = new Map();
                    let msiSummary = null;

                    if (powered) {
                        if (spec.msi && typeof helpers.evalMsiIC === 'function') {
                            const msiRes = helpers.evalMsiIC(comp, spec, getLogicPinByKey, 'settle', 0, null);
                            msiSummary = msiRes.summary;
                            const outMap = msiRes.outPins instanceof Map
                                ? msiRes.outPins
                                : new Map(Object.entries(msiRes.outputs || {}).map(([k, v]) => [Number(k), v]));
                            for (const pNum of (spec.outputs || [])) {
                                if (!outMap.has(pNum)) {
                                    const outKey = `${comp.id}:${pNum}`;
                                    if (icOutputDrivers.has(outKey)) {
                                        icOutputDrivers.delete(outKey);
                                        stateChanged = true;
                                        dChanged = true;
                                    }
                                    recordFastDriver(outKey, null, false);
                                }
                            }
                            for (const [pNum, val] of outMap.entries()) {
                                const outKey = `${comp.id}:${pNum}`;
                                if (val === 0 || val === 1) {
                                    const prev = icOutputDrivers.get(outKey);
                                    const isOC = isOpenCollectorPin(spec, pNum);
                                    if (!prev || prev.val !== val || prev.openCollector !== isOC) {
                                        icOutputDrivers.set(outKey, { val, vHigh: vVcc, vLow: (vGnd || 0) + 0.1, openCollector: isOC });
                                        stateChanged = true;
                                        dChanged = true;
                                    }
                                    recordFastDriver(outKey, val, isOC);
                                } else {
                                    if (icOutputDrivers.has(outKey)) {
                                        icOutputDrivers.delete(outKey);
                                        stateChanged = true;
                                        dChanged = true;
                                    }
                                    recordFastDriver(outKey, null, false);
                                }
                            }
                        } else {
                            for (const g of (spec.gates || [])) {
                                const inVals = g.inputs.map(pNum => getLogicPin(pNum));
                                const outVal = evalSingleGate(g.type, inVals);
                                gatesMap.set(g.id, { outVal, inVals });
                                const outKey = `${comp.id}:${g.output}`;
                                if (outVal === 0 || outVal === 1) {
                                    const prev = icOutputDrivers.get(outKey);
                                    const isOC = isOpenCollectorPin(spec, g.output);
                                    if (!prev || prev.val !== outVal || prev.openCollector !== isOC) {
                                        icOutputDrivers.set(outKey, { val: outVal, vHigh: vVcc, vLow: (vGnd || 0) + 0.1, openCollector: isOC });
                                        stateChanged = true;
                                        dChanged = true;
                                    }
                                    recordFastDriver(outKey, outVal, isOC);
                                } else {
                                    if (icOutputDrivers.has(outKey)) {
                                        icOutputDrivers.delete(outKey);
                                        stateChanged = true;
                                        dChanged = true;
                                    }
                                    recordFastDriver(outKey, null, false);
                                }
                            }
                        }
                    } else {
                        // Remove any stale output drivers if IC lost power or became corrupted
                        const outPins = spec.msi ? (spec.outputs || []) : (spec.gates || []).map(g => g.output);
                        for (const pNum of outPins) {
                            const outKey = `${comp.id}:${pNum}`;
                            if (icOutputDrivers.has(outKey)) {
                                icOutputDrivers.delete(outKey);
                                stateChanged = true;
                                dChanged = true;
                            }
                            recordFastDriver(outKey, null, false);
                        }
                    }

                    icStates.set(comp.id, {
                        powered,
                        reversePower,
                        overVoltageWarn,
                        overVoltageCorrupted,
                        underVoltage,
                        corrupted,
                        supplyV,
                        vccVal: vVcc !== null ? (vVcc >= 2.0 ? 1 : vVcc <= 0.8 ? 0 : null) : null,
                        gndVal: (vGnd !== null && hasGndReturn) ? (vGnd <= 0.8 ? 0 : vGnd >= 2.0 ? 1 : null) : null,
                        gates: gatesMap,
                        msiSummary
                    });
                }
                if (!dChanged) {
                    dConverged = true;
                    break;
                }
            }
            lastPassOscillating = !dConverged;

            if (!stateChanged) break;
        }
        const isOscillating = lastPassOscillating;

        // Sequential MSI edge-commit phase with up to 16 ripple-clock cascade passes + full combinational settle
        // (Pre-edge snapshot prevents synchronous shoot-through while propagating ripple clocks like 7476 1Q->2CLK,
        // 7493 QA->CKB, cascaded 7490s, and downstream combinational MSIs like 7447/7448/74138/74181 in one tick!)
        if (typeof helpers.evalMsiIC === 'function') {
            let anyMsiCommitted = false;
            const monostableStepped = new Set();
            for (let ripplePass = 0; ripplePass < 16; ripplePass++) {
                const preEdgeNodeV = Float64Array.from(nodeV);
                const preEdgeDriven = new Set(drivenNets);
                let passChanged = false;

                for (const comp of (doc.components || [])) {
                    if (comp.kind !== 'ic') continue;
                    const spec = IC_CATALOG[comp.model];
                    const st = icStates.get(comp.id);
                    if (!spec) continue;
                    if (!st || !st.powered) {
                        // Reset sequential/Schmitt state only AFTER MNA has settled as truly unpowered
                        if (ripplePass === 0) {
                            if (comp.state) comp.state = null;
                            if (comp._schmittIn) comp._schmittIn = null;
                        }
                        continue;
                    }
                    if (!spec.msi) continue;
                    const vccKey = `${comp.id}:${spec.vccPin || 14}`;
                    const gndKey = `${comp.id}:${spec.gndPin || 7}`;
                    const family = SimCore ? SimCore.MixedSignalBridge.getFamily(comp.model, spec) : { vIL: 0.8, vIH: 2.0, schmitt: false };
                    const vVcc = doc.autoPower ? 5.0 : preEdgeNodeV[netOf(vccKey)];
                    const vGnd = doc.autoPower ? 0.0 : preEdgeNodeV[netOf(gndKey)];
                    const supV = Math.max(1.5, (vVcc || 5.0) - (vGnd || 0));
                    const getLogicPinByKey = pk => {
                        const np = netOf(pk);
                        if (!wireConnectedPins.has(pk)) return null;
                        if (!preEdgeDriven.has(np)) {
                            return openSwitchLogicBias.has(np) ? openSwitchLogicBias.get(np) : null;
                        }
                        const vRel = preEdgeNodeV[np] - (vGnd || 0);
                        if (SimCore) {
                            const prevBit = comp._schmittIn ? comp._schmittIn[pk] : null;
                            return SimCore.MixedSignalBridge.classifyVoltage(vRel, prevBit, family, supV, family.schmitt);
                        }
                        if (vRel >= 2.0) return 1;
                        if (vRel <= 0.8) return 0;
                        return null;
                    };
                    const msiRes = helpers.evalMsiIC(comp, spec, getLogicPinByKey, 'commit', dt, monostableStepped);
                    st.msiSummary = msiRes.summary;
                    const outMap = msiRes.outPins instanceof Map
                        ? msiRes.outPins
                        : new Map(Object.entries(msiRes.outputs || {}).map(([k, v]) => [Number(k), v]));
                    for (const pNum of (spec.outputs || [])) {
                        if (!outMap.has(pNum)) {
                            const outKey = `${comp.id}:${pNum}`;
                            if (icOutputDrivers.has(outKey)) {
                                icOutputDrivers.delete(outKey);
                                passChanged = true;
                            }
                        }
                    }
                    for (const [pNum, val] of outMap.entries()) {
                        const outKey = `${comp.id}:${pNum}`;
                        if (val === 0 || val === 1) {
                            const prev = icOutputDrivers.get(outKey);
                            const isOC = isOpenCollectorPin(spec, pNum);
                            if (!prev || prev.val !== val || prev.openCollector !== isOC) {
                                icOutputDrivers.set(outKey, { val, vHigh: vVcc, vLow: (vGnd || 0) + 0.1, openCollector: isOC });
                                passChanged = true;
                            }
                        } else if (icOutputDrivers.has(outKey)) {
                            icOutputDrivers.delete(outKey);
                            passChanged = true;
                        }
                    }
                }

                if (!passChanged) break;
                anyMsiCommitted = true;

                // Fixed-point combinational settle over basic gate ICs AND combinational MSI outputs only
                // (Skip sequential MSIs here so async CLR'/PRE' feedback like 74161 + 7400 NAND->CLR' does not oscillate 6->0->6
                // before ripplePass+1 permanently commits the async clear!)
                const SEQ_MSI_MODELS = new Set([
                    '7473', '7474', '7475', '7476', '7490', '7492', '7493', '74107', '74109', '74112',
                    '74121', '74123', '74160', '74161', '74162', '74163', '74164', '74165', '74166',
                    '74173', '74174', '74175', '74190', '74191', '74192', '74193', '74194', '74195',
                    '74259', '74273', '74279', '74299', '74373', '74374', '74377', '74390', '74393',
                    '74594', '74595', '74670', '744060', '744094', '4017', 'NE555'
                ]);
                for (let combIter = 0; combIter < 12; combIter++) {
                    nodeV = runAnalogPass();
                    drivenNets = computeDrivenNets();
                    let combCh = false;
                    for (const comp of (doc.components || [])) {
                        if (comp.kind !== 'ic') continue;
                        const spec = IC_CATALOG[comp.model];
                        const st = icStates.get(comp.id);
                        if (!spec || !st || !st.powered) continue;
                        if (spec.msi && SEQ_MSI_MODELS.has(comp.model)) continue;
                        const vccKey = `${comp.id}:${spec.vccPin || 14}`;
                        const gndKey = `${comp.id}:${spec.gndPin || 7}`;
                        const vVcc = doc.autoPower ? 5.0 : nodeV[netOf(vccKey)];
                        const vGnd = doc.autoPower ? 0.0 : nodeV[netOf(gndKey)];
                        const readLivePin = pk => {
                            const np = netOf(pk);
                            if (!wireConnectedPins.has(pk)) return null;
                            if (!drivenNets.has(np)) {
                                return openSwitchLogicBias.has(np) ? openSwitchLogicBias.get(np) : null;
                            }
                            const vRel = nodeV[np] - (vGnd || 0);
                            if (vRel >= 2.0) return 1;
                            if (vRel <= 0.8) return 0;
                            return null;
                        };
                        if (spec.msi) {
                            const msiRes = helpers.evalMsiIC(comp, spec, readLivePin, 'settle', 0, null);
                            st.msiSummary = msiRes.summary;
                            const outMap = msiRes.outPins instanceof Map
                                ? msiRes.outPins
                                : new Map(Object.entries(msiRes.outputs || {}).map(([k, v]) => [Number(k), v]));
                            for (const pNum of (spec.outputs || [])) {
                                if (!outMap.has(pNum)) {
                                    const outKey = `${comp.id}:${pNum}`;
                                    if (icOutputDrivers.has(outKey)) {
                                        icOutputDrivers.delete(outKey);
                                        combCh = true;
                                    }
                                }
                            }
                            for (const [pNum, val] of outMap.entries()) {
                                const outKey = `${comp.id}:${pNum}`;
                                if (val === 0 || val === 1) {
                                    const prev = icOutputDrivers.get(outKey);
                                    const isOC = isOpenCollectorPin(spec, pNum);
                                    if (!prev || prev.val !== val || prev.openCollector !== isOC) {
                                        icOutputDrivers.set(outKey, { val, vHigh: vVcc, vLow: (vGnd || 0) + 0.1, openCollector: isOC });
                                        combCh = true;
                                    }
                                } else if (icOutputDrivers.has(outKey)) {
                                    icOutputDrivers.delete(outKey);
                                    combCh = true;
                                }
                            }
                        } else if (Array.isArray(spec.gates)) {
                            for (const g of spec.gates) {
                                const inVals = g.inputs.map(pNum => readLivePin(`${comp.id}:${pNum}`));
                                const outVal = typeof helpers.evalSingleGate === 'function' ? helpers.evalSingleGate(g.type, inVals) : null;
                                st.gates.set(g.id, { outVal, inVals });
                                const outKey = `${comp.id}:${g.output}`;
                                if (outVal === 0 || outVal === 1) {
                                    const prev = icOutputDrivers.get(outKey);
                                    const isOC = isOpenCollectorPin(spec, g.output);
                                    if (!prev || prev.val !== outVal || prev.openCollector !== isOC) {
                                        icOutputDrivers.set(outKey, { val: outVal, vHigh: vVcc, vLow: (vGnd || 0) + 0.1, openCollector: isOC });
                                        combCh = true;
                                    }
                                } else if (icOutputDrivers.has(outKey)) {
                                    icOutputDrivers.delete(outKey);
                                    combCh = true;
                                }
                            }
                        }
                    }
                    if (!combCh) break;
                }
            }
            if (anyMsiCommitted) {
                for (let extraPass = 0; extraPass < 8; extraPass++) {
                    nodeV = runAnalogPass();
                    drivenNets = computeDrivenNets();
                    const curGndRet = computeGroundReturnNets();
                    const ch = updatePwlDevices(curGndRet, true);
                    if (!ch) break;
                }
            }
        }

        // Persist settled basic-gate outputs for cross-coupled latch memory on subsequent ticks
        for (const comp of (doc.components || [])) {
            if (comp.kind !== 'ic') continue;
            const spec = IC_CATALOG[comp.model];
            const st = icStates.get(comp.id);
            if (!spec || spec.msi || !st) continue;
            if (!st.powered) {
                comp._gateOut = {};
                continue;
            }
            const nextMap = {};
            for (const [gid, gr] of st.gates.entries()) {
                if (gr.outVal === 0 || gr.outVal === 1) nextMap[gid] = gr.outVal;
            }
            comp._gateOut = nextMap;
        }

        // Final solve with settled PWL + IC states
        nodeV = runAnalogPass();
        drivenNets = computeDrivenNets();

        // Fuse overcurrent trip check: if an intact fuse exceeds its rated current, blow it immediately and re-solve!
        let fuseJustBlew = false;
        for (const comp of (doc.components || [])) {
            if (comp.kind !== 'fuse' || comp.blown) continue;
            const na = netOf(`${comp.id}:a`);
            const nb = netOf(`${comp.id}:b`);
            if (drivenNets.has(na) && drivenNets.has(nb)) {
                const iMa = Math.abs((nodeV[na] - nodeV[nb]) / 0.2) * 1000;
                const ratedMa = Math.max(10, Number(comp.ratedMa) || 250);
                if (iMa > ratedMa * 1.05) {
                    comp.blown = true;
                    fuseJustBlew = true;
                }
            }
        }
        if (fuseJustBlew) {
            buildStaticStamps();
            nodeV = runAnalogPass();
            drivenNets = computeDrivenNets();
        }
        const gndReturnNets = computeGroundReturnNets();

        // ---------------------------------------------------------------------
        // 5. EXTRACT VOLTAGES, CURRENTS, CONFLICTS, SHORTS & OVERLOAD FAULTS
        // ---------------------------------------------------------------------
        const pinValues = new Map();
        const pinVoltages = new Map();
        const pinConflicts = new Map();
        const nodeVoltages = new Map();
        const warnings = [];
        const faults = []; // { compId, kind, severity: 'error'|'warn', title, detail }

        // Detect net contention (two opposing strong drivers on the same net, e.g., two IC outputs or VCC+GND)
        const netStrongVals = new Map(); // netId -> Set(0 | 1)
        const recordDriver = (nid, bit) => {
            if (nid === undefined) return;
            if (!netStrongVals.has(nid)) netStrongVals.set(nid, new Set());
            netStrongVals.get(nid).add(bit);
        };
        for (const comp of (doc.components || [])) {
            if (comp.kind === 'battery' || comp.kind === 'battery9v' || comp.kind === 'coin3v' || (comp.kind === 'psu' && comp.enabled !== false && (comp.voltage ?? 5) >= 1.5)) {
                recordDriver(netOf(`${comp.id}:pos`), 1);
                recordDriver(netOf(`${comp.id}:neg`), 0);
            } else if (comp.kind === 'gnd') {
                recordDriver(netOf(`${comp.id}:pin`), 0);
            } else if (comp.kind === 'clock') {
                recordDriver(netOf(`${comp.id}:out`), comp.value ? 1 : 0);
            } else if (comp.kind === 'dip4') {
                const bits = Array.isArray(comp.bits) ? comp.bits : [0, 0, 0, 0];
                for (let b = 0; b < 4; b++) if (bits[b]) recordDriver(netOf(`${comp.id}:B${b}`), 1);
            } else if (comp.kind === 'ic555') {
                const st5 = ic555State.get(comp.id);
                if (st5 && st5.powered) {
                    recordDriver(netOf(`${comp.id}:3`), st5.q ? 1 : 0);
                    if (st5.q === 0) recordDriver(netOf(`${comp.id}:7`), 0);
                }
            } else if (comp.kind === 'reg7805' || comp.kind === 'reg33') {
                const stR = regOutState.get(comp.id);
                if (stR && stR.active) recordDriver(netOf(`${comp.id}:out`), 1);
            }
        }
        for (const { comp, activeKey } of standaloneSwitches) {
            if (comp.closed) recordDriver(netOf(activeKey), 1);
        }
        for (const [pk, drv] of icOutputDrivers.entries()) {
            // Open-collector high-Z release (val === 1) never creates bus contention in wired-AND circuits
            if (drv.openCollector && drv.val === 1) continue;
            recordDriver(netOf(pk), drv.val);
        }

        let anyShort = false;
        for (let nid = 0; nid < nets.length; nid++) {
            const set = netStrongVals.get(nid);
            const hasConflict = Boolean(set && set.has(0) && set.has(1));
            nets[nid].conflict = hasConflict;
            if (hasConflict) anyShort = true;
            nets[nid].hasTrueGround = gndReturnNets.has(nid);
            const isDriven = drivenNets.has(nid);
            const v = isDriven ? nodeV[nid] : null;
            nets[nid].voltage = v;
            nodeVoltages.set(nid, v);
            nets[nid].value = v === null ? null : (v >= 2.0 ? 1 : v <= 0.8 ? 0 : null);
        }

        for (const [k, nid] of pinToNet.entries()) {
            const net = nets[nid];
            pinVoltages.set(k, net.voltage);
            pinConflicts.set(k, net.conflict);
            if (!wireConnectedPins.has(k) && !pluggedPinMap.has(k) && !gndRefNets.has(nid)) {
                // Keep standalone driven component pins readable (like battery:pos, clock:out, and actively driven 'io' pins)
                const p = pins.get(k);
                if (p && (p.role === 'vcc' || p.role === 'gnd' || p.role === 'out' || icOutputDrivers.has(k))) {
                    pinValues.set(k, net.value);
                } else {
                    pinValues.set(k, null);
                }
            } else {
                pinValues.set(k, net.value);
            }
        }

        // Compute per-component telemetry, states & overload/corruption diagnostics
        let totalCurrentMa = 0;
        let totalPowerMw = 0;
        let maxDelayNs = 0;

        for (const comp of (doc.components || [])) {
            if (comp.kind === 'battery' || comp.kind === 'battery9v' || comp.kind === 'psu' || comp.kind === 'coin3v') {
                const np = netOf(`${comp.id}:pos`);
                const nn = netOf(`${comp.id}:neg`);
                const cells = comp.kind === 'battery'
                    ? Math.max(1, Math.min(4, Number(comp.cells) || (comp.voltage ? Math.round(comp.voltage / 1.5) : 3)))
                    : 0;
                const nominalV = comp.kind === 'battery9v'
                    ? 9.0
                    : comp.kind === 'coin3v'
                    ? 3.0
                    : comp.kind === 'psu'
                    ? (comp.enabled === false ? 0 : Math.max(0, Math.min(24, Number(comp.voltage ?? 5.0))))
                    : (comp.voltage && !comp.cells ? Number(comp.voltage) : cells * 1.5);
                const rInt = comp.kind === 'battery9v' ? 1.5
                    : comp.kind === 'coin3v' ? 15.0
                    : comp.kind === 'psu' ? 0.05
                    : 0.2 * cells;
                const vTerm = nodeV[np] - nodeV[nn];
                const iMa = Math.max(0, ((nominalV - vTerm) / rInt) * 1000);
                const directShort = (np === nn) && nominalV > 0.2;
                const shorted = directShort || (comp.kind !== 'coin3v' && iMa > 2500) || Boolean(nets[np]?.conflict && nets[nn]?.conflict);
                if (shorted) {
                    anyShort = true;
                    faults.push({
                        compId: comp.id,
                        kind: 'SHORT_CIRCUIT',
                        severity: 'error',
                        title: `${comp.label || 'Power Source'} Short Circuit!`,
                        detail: `Shorted directly across + and − (${formatCurrentMa(iMa)}). Remove direct + to − short!`
                    });
                }
                sourceStates.set(comp.id, { nominalV, vTerm, currentMa: iMa, shorted, cells });
            } else if (comp.kind === 'func_gen') {
                const np = netOf(`${comp.id}:pos`);
                const nn = netOf(`${comp.id}:neg`);
                const enabled = comp.enabled !== false;
                const vpp = Math.max(0.2, Math.min(24, Number(comp.vpp ?? 10)));
                const freq = Math.max(0.5, Math.min(20000, Number(comp.frequency ?? 50)));
                const offset = Math.max(-12, Math.min(12, Number(comp.offset ?? 0)));
                const waveform = comp.waveform || 'sine';
                const vInst = enabled ? (Number.isFinite(comp._vInst) ? comp._vInst : 0) : 0;
                const vTerm = (drivenNets.has(np) && drivenNets.has(nn)) ? (nodeV[np] - nodeV[nn]) : 0;
                const iMa = enabled ? ((vInst - vTerm) / 50) * 1000 : 0;
                const vRms = enabled ? (waveform === 'square' ? vpp * 0.5 : (waveform === 'triangle' ? vpp / (2 * Math.sqrt(3)) : vpp / (2 * Math.SQRT2))) : 0;
                const shorted = enabled && np === nn && vpp > 0.2;
                funcGenStates.set(comp.id, { enabled, waveform, vpp, vRms, frequency: freq, offset, vInst, vTerm, currentMa: iMa, shorted });
                sourceStates.set(comp.id, { nominalV: vInst, vTerm, currentMa: Math.abs(iMa), shorted, cells: 0 });
            } else if (comp.kind === 'curr_src') {
                const np = netOf(`${comp.id}:pos`);
                const nn = netOf(`${comp.id}:neg`);
                const enabled = comp.enabled !== false;
                const targetMa = Math.max(0.5, Math.min(500, Number(comp.currentMa ?? 10)));
                const vTerm = (drivenNets.has(np) && drivenNets.has(nn)) ? (nodeV[np] - nodeV[nn]) : 0;
                const iOutMa = enabled ? Math.max(0, targetMa - (vTerm * 1e-6) * 1000) : 0;
                currSrcStates.set(comp.id, { enabled, targetMa, currentMa: iOutMa, vTerm, powerMw: Math.abs(vTerm * iOutMa) });
                sourceStates.set(comp.id, { nominalV: vTerm, vTerm, currentMa: iOutMa, shorted: false, cells: 0 });
            } else if (comp.kind === 'lamp') {
                const aKey = `${comp.id}:anode`;
                const cKey = `${comp.id}:cathode`;
                const na = netOf(aKey);
                const nc = netOf(cKey);
                const anodeWired = wireConnectedPins.has(aKey);
                const cathodeWired = wireConnectedPins.has(cKey);
                const va = anodeWired && drivenNets.has(na) ? nodeV[na] : null;
                const vc = cathodeWired && drivenNets.has(nc) ? nodeV[nc] : null;
                const hasGndReturn = gndReturnNets.has(nc);
                const vf = LED_VF[comp.color || 'emerald'] || 2.2;
                const vd = (va !== null && vc !== null) ? (va - vc) : null;
                const iMa = (ledOn.get(comp.id) && vd !== null) ? Math.max(0, ((vd - vf) / 15) * 1000) : 0;

                const lit = Boolean(anodeWired && cathodeWired && hasGndReturn && vd !== null && vd >= vf - 0.15 && iMa >= 0.15);
                const brightness = lit ? Math.min(1, Math.max(0.12, iMa / 20)) : 0;
                const reverseBreakdown = Boolean(vd !== null && vd < -5.5);
                const overloaded = Boolean(iMa > 35 || reverseBreakdown);
                const highCurrentWarn = Boolean(!overloaded && iMa > 25);

                let reason = 'off';
                if (lit) reason = 'lit';
                else if (anodeWired && cathodeWired && va !== null && vc !== null && va >= 2.0 && vc >= 2.0) reason = 'no_diff_high';
                else if (anodeWired && cathodeWired && vd !== null && vd < -0.3) reason = 'reverse_bias';
                else if (anodeWired && va !== null && va >= 2.0 && (!cathodeWired || !hasGndReturn)) reason = 'open_cathode';
                else if (cathodeWired && hasGndReturn && (!anodeWired || va === null)) reason = 'open_anode';
                else if (va !== null && va <= 0.8) reason = 'low_input';
                else if (vd !== null && vd > 0 && vd < vf) reason = 'under_vf';

                let faultText = null;
                if (iMa > 35) {
                    faultText = `LED OVERCURRENT: ${iMa.toFixed(0)} mA > 35 mA max! Add a series resistor (e.g. 220–470 Ω).`;
                    faults.push({ compId: comp.id, label: comp.label || 'LED', kind: 'LED_OVERCURRENT', severity: 'error', title: 'LED Burn-Out / Overcurrent!', detail: faultText, message: faultText });
                } else if (reverseBreakdown) {
                    faultText = `LED REVERSE BREAKDOWN: ${Math.abs(vd).toFixed(1)} V reverse > 5 V max! Flip LED polarity.`;
                    faults.push({ compId: comp.id, label: comp.label || 'LED', kind: 'LED_REVERSE', severity: 'error', title: 'LED Reverse Breakdown!', detail: faultText, message: faultText });
                } else if (highCurrentWarn) {
                    faultText = `High LED current: ${iMa.toFixed(1)} mA (> 20 mA recommended).`;
                    warnings.push({ compId: comp.id, label: comp.label || 'LED', kind: 'LED_HIGH_CURRENT', severity: 'warn', title: 'High LED Current', detail: faultText, message: faultText });
                }

                if (iMa > 0) {
                    totalCurrentMa += iMa;
                    totalPowerMw += iMa * Math.max(0, vd || 0);
                }

                lampStates.set(comp.id, {
                    lit,
                    brightness,
                    currentMa: iMa,
                    voltage: vd,
                    voltageDrop: vd,
                    overloaded,
                    corrupted: overloaded,
                    highCurrentWarn,
                    faultText,
                    anodeVal: va !== null ? (va >= 2.0 ? 1 : va <= 0.8 ? 0 : null) : null,
                    cathodeVal: (vc !== null && hasGndReturn) ? (vc <= 0.8 ? 0 : vc >= 2.0 ? 1 : null) : null,
                    anodeWired,
                    cathodeWired,
                    reason
                });
            } else if (comp.kind === 'rgb_led') {
                const gKey = `${comp.id}:gnd`;
                const ng = netOf(gKey);
                const gWired = wireConnectedPins.has(gKey) && drivenNets.has(ng) && gndReturnNets.has(ng);
                const chState = {};
                let anyOver = false;
                let maxMa = 0;
                for (const ch of ['r', 'g', 'b']) {
                    const ak = `${comp.id}:${ch}`;
                    const na = netOf(ak);
                    const wired = wireConnectedPins.has(ak) && drivenNets.has(na);
                    const vd = (wired && gWired) ? (nodeV[na] - nodeV[ng]) : 0;
                    const iMa = rgbOn.get(`${comp.id}:${ch}`) ? Math.max(0, ((vd - RGB_VF[ch]) / 15) * 1000) : 0;
                    const bright = Math.min(1, iMa / 20);
                    const over = iMa > 35;
                    if (over) anyOver = true;
                    maxMa = Math.max(maxMa, iMa);
                    totalCurrentMa += iMa;
                    totalPowerMw += iMa * Math.max(0, vd);
                    chState[ch] = { currentMa: iMa, brightness: bright, overloaded: over, voltage: vd };
                }
                let rgbFault = null;
                if (anyOver) {
                    rgbFault = `Channel current ${maxMa.toFixed(0)} mA > 35 mA max! Add series resistors on R/G/B legs.`;
                    faults.push({
                        compId: comp.id,
                        label: comp.label || 'RGB LED',
                        kind: 'RGB_OVERCURRENT',
                        severity: 'error',
                        title: 'RGB LED Channel Overcurrent!',
                        detail: rgbFault,
                        message: rgbFault
                    });
                }
                const rgbLit = Boolean(chState.r.currentMa > 0.1 || chState.g.currentMa > 0.1 || chState.b.currentMa > 0.1);
                rgbStates.set(comp.id, { ...chState, channels: chState, lit: rgbLit, overloaded: anyOver, corrupted: anyOver, faultText: rgbFault });
            } else if (comp.kind === 'resistor') {
                const na = netOf(`${comp.id}:a`);
                const nb = netOf(`${comp.id}:b`);
                const ohms = Math.max(0.5, Number(comp.ohms) || 220);
                const v = (drivenNets.has(na) && drivenNets.has(nb)) ? (nodeV[na] - nodeV[nb]) : 0;
                const iMa = Math.abs((v / ohms) * 1000);
                const powerW = Math.abs(v * (v / ohms));
                const corrupted = powerW > 0.35;
                const warn = !corrupted && powerW > 0.20;
                let resFault = null;
                if (corrupted) {
                    resFault = `Dissipating ${(powerW * 1000).toFixed(0)} mW (${powerW.toFixed(2)} W) > 0.25 W rated limit! Increase resistance or lower voltage.`;
                    faults.push({
                        compId: comp.id,
                        label: comp.label || formatOhms(ohms),
                        kind: 'RESISTOR_OVERHEAT',
                        severity: 'error',
                        title: `Resistor Overheating (${formatOhms(ohms)})!`,
                        detail: resFault,
                        message: resFault
                    });
                } else if (warn) {
                    resFault = `Dissipating ${(powerW * 1000).toFixed(0)} mW (> 200 mW).`;
                    warnings.push({
                        compId: comp.id,
                        label: comp.label || formatOhms(ohms),
                        kind: 'RESISTOR_WARM',
                        severity: 'warn',
                        title: 'Resistor Near 0.25 W Limit',
                        detail: resFault,
                        message: resFault
                    });
                }
                resistorStates.set(comp.id, { ohms, voltage: v, voltageDrop: Math.abs(v), currentMa: iMa, powerW, powerMw: powerW * 1000, corrupted, overloaded: corrupted, warn, faultText: resFault });
            } else if (comp.kind === 'potentiometer') {
                const n1 = netOf(`${comp.id}:t1`);
                const nw = netOf(`${comp.id}:wiper`);
                const n2 = netOf(`${comp.id}:t2`);
                const total = Math.max(10, Number(comp.ohms) || 10000);
                const pos = Math.max(0, Math.min(1, comp.wiper ?? comp.knob ?? 0.5));
                const r1 = Math.max(1, total * pos);
                const r2 = Math.max(1, total * (1 - pos));
                const v1 = drivenNets.has(n1) ? nodeV[n1] : null;
                const vw = drivenNets.has(nw) ? nodeV[nw] : null;
                const v2 = drivenNets.has(n2) ? nodeV[n2] : null;
                const i1Ma = (v1 !== null && vw !== null) ? ((v1 - vw) / r1) * 1000 : 0;
                const i2Ma = (vw !== null && v2 !== null) ? ((vw - v2) / r2) * 1000 : 0;
                const pW = ((i1Ma / 1000) ** 2) * r1 + ((i2Ma / 1000) ** 2) * r2;
                const maxPotW = Number(comp.maxWatts) || 0.5;
                const corrupted = pW > maxPotW;
                let potFault = null;
                if (corrupted) {
                    potFault = `Dissipating ${pW.toFixed(2)} W > ${maxPotW.toFixed(2)} W max! Avoid driving high-current loads directly through wiper at extreme end.`;
                    faults.push({
                        compId: comp.id,
                        label: comp.label || 'POT',
                        kind: 'POT_OVERHEAT',
                        severity: 'error',
                        title: 'Potentiometer Overheating!',
                        detail: potFault,
                        message: potFault
                    });
                }
                potStates.set(comp.id, { total, knob: pos, wiper: pos, r1, r2, wiperV: vw, vWiper: vw, i1Ma, i2Ma, powerW: pW, corrupted, overloaded: corrupted, faultText: potFault });
            } else if (comp.kind === 'motor') {
                const np = netOf(`${comp.id}:pos`);
                const nn = netOf(`${comp.id}:neg`);
                const bothConn = wireConnectedPins.has(`${comp.id}:pos`) && wireConnectedPins.has(`${comp.id}:neg`) && drivenNets.has(np) && drivenNets.has(nn);
                const vm = bothConn ? (nodeV[np] - nodeV[nn]) : 0;
                const iMa = (vm / 12) * 1000;
                const absV = Math.abs(vm);
                const signedRpm = absV > 0.5 ? Math.round(Math.sign(vm) * 1100 * (absV - 0.5)) : 0;
                const absRpm = Math.abs(signedRpm);
                const direction = signedRpm > 0 ? 'CW' : signedRpm < 0 ? 'CCW' : 'IDLE';
                const corrupted = absV > 12.2;
                const warn = !corrupted && absV > 9.5;
                let motFault = null;
                if (corrupted) {
                    motFault = `Applied ${absV.toFixed(1)} V exceeds 12.0 V max rating!`;
                    faults.push({
                        compId: comp.id,
                        label: comp.label || 'DC Motor',
                        kind: 'MOTOR_OVERVOLTAGE',
                        severity: 'error',
                        title: 'DC Motor Overvoltage Fault!',
                        detail: motFault,
                        message: motFault
                    });
                } else if (warn) {
                    motFault = `Running at ${absV.toFixed(1)} V (nominal 3–9 V).`;
                    warnings.push({
                        compId: comp.id,
                        label: comp.label || 'DC Motor',
                        kind: 'MOTOR_HIGH_V',
                        severity: 'warn',
                        title: 'DC Motor High Voltage',
                        detail: motFault,
                        message: motFault
                    });
                }
                if (Math.abs(iMa) > 0) {
                    totalCurrentMa += Math.abs(iMa);
                    totalPowerMw += Math.abs(iMa * vm);
                }
                motorStates.set(comp.id, {
                    voltage: vm,
                    currentMa: Math.abs(iMa),
                    rpm: corrupted ? 0 : absRpm,
                    signedRpm: corrupted ? 0 : signedRpm,
                    absRpm: corrupted ? 0 : absRpm,
                    spinning: !corrupted && absRpm > 0,
                    powerMw: Math.abs(iMa * vm),
                    direction: corrupted ? 'FAULT' : direction,
                    corrupted,
                    overloaded: corrupted,
                    warn,
                    faultText: motFault
                });
            } else if (comp.kind === 'buzzer') {
                const np = netOf(`${comp.id}:pos`);
                const nn = netOf(`${comp.id}:neg`);
                const bothConn = wireConnectedPins.has(`${comp.id}:pos`) && wireConnectedPins.has(`${comp.id}:neg`) && drivenNets.has(np) && drivenNets.has(nn);
                const vb = bothConn ? (nodeV[np] - nodeV[nn]) : 0;
                const iMa = vb > 0 ? (vb / 1000) * 1000 : 0;
                const corrupted = vb > 12.5;
                const active = !corrupted && vb >= 2.0;
                const freqHz = active ? (comp.freqHz || Math.round(1700 + Math.min(10, vb) * 140)) : 0;
                let buzFault = null;
                if (corrupted) {
                    buzFault = `Applied ${vb.toFixed(1)} V > 12 V max!`;
                    faults.push({
                        compId: comp.id,
                        label: comp.label || 'Buzzer',
                        kind: 'BUZZER_OVERVOLTAGE',
                        severity: 'error',
                        title: 'Piezo Buzzer Overvoltage!',
                        detail: buzFault,
                        message: buzFault
                    });
                }
                buzzerStates.set(comp.id, { voltage: vb, currentMa: iMa, active, sounding: active, intensity: Math.min(1, vb / 9), freqHz, corrupted, overloaded: corrupted, faultText: buzFault });
            } else if (comp.kind === 'npn') {
                const ne = netOf(`${comp.id}:e`);
                const nb = netOf(`${comp.id}:b`);
                const nc = netOf(`${comp.id}:c`);
                const st = npnState.get(comp.id) || { beOn: false, gCe: 1e-8, nr: null };
                const beDriven = drivenNets.has(nb) && drivenNets.has(ne);
                const ceDriven = drivenNets.has(nc) && drivenNets.has(ne);
                const vbe = beDriven ? (nodeV[nb] - nodeV[ne]) : 0;
                const vce = ceDriven ? (nodeV[nc] - nodeV[ne]) : 0;
                let ibMa = 0, icMa = 0;
                if (beDriven && SimCore && SimCore.Nonlinear) {
                    const cEval = SimCore.Nonlinear.bjtCompanion(nodeV[nb], ceDriven ? nodeV[nc] : nodeV[ne], nodeV[ne], {
                        polarity: 1, betaF: 100, betaR: 2.0, vaf: 100, is: 1e-13, gmin: 1e-8
                    });
                    ibMa = Math.max(0, cEval.ib * 1000);
                    icMa = Math.max(0, cEval.ic * 1000);
                } else {
                    ibMa = st.beOn ? Math.max(0, ((vbe - 0.7) / 35) * 1000) : 0;
                    icMa = st.gCe > 1e-6 ? Math.max(0, (vce * st.gCe) * 1000) : 0;
                }
                const region = (!beDriven || ibMa < 0.005) ? 'CUTOFF' : (vce < 0.5 ? 'SATURATED' : 'ACTIVE');
                const corrupted = ibMa > 50 || icMa > 600;
                let npnFault = null;
                if (ibMa > 50) {
                    npnFault = `Base current ${ibMa.toFixed(0)} mA > 50 mA max! Add a 1 kΩ – 10 kΩ base resistor.`;
                    faults.push({
                        compId: comp.id,
                        label: comp.label || '2N2222',
                        kind: 'NPN_BASE_OVERCURRENT',
                        severity: 'error',
                        title: '2N2222 Base Overcurrent!',
                        detail: npnFault,
                        message: npnFault
                    });
                } else if (icMa > 600) {
                    npnFault = `Collector current ${icMa.toFixed(0)} mA > 600 mA max!`;
                    faults.push({
                        compId: comp.id,
                        label: comp.label || '2N2222',
                        kind: 'NPN_COLLECTOR_OVERCURRENT',
                        severity: 'error',
                        title: '2N2222 Collector Overcurrent!',
                        detail: npnFault,
                        message: npnFault
                    });
                }
                npnStates.set(comp.id, { vbe, vce, ibMa, icMa, region, mode: corrupted ? 'OVERLOAD' : region, conducting: region !== 'CUTOFF', corrupted, overloaded: corrupted, faultText: npnFault });
            } else if (comp.kind === 'multimeter') {
                const np = netOf(`${comp.id}:pos`);
                const nn = netOf(`${comp.id}:neg`);
                const bothWired = wireConnectedPins.has(`${comp.id}:pos`) && wireConnectedPins.has(`${comp.id}:neg`);
                const mode = comp.mode || 'V';
                let display = '0.00 V';
                let numeric = 0;
                if (mode === 'V') {
                    const v = (bothWired && drivenNets.has(np) && drivenNets.has(nn)) ? (nodeV[np] - nodeV[nn]) : 0;
                    numeric = v;
                    display = `${v >= 0 ? '' : '−'}${Math.abs(v).toFixed(2)} V`;
                } else if (mode === 'V_ac') {
                    const v = (bothWired && drivenNets.has(np) && drivenNets.has(nn)) ? (nodeV[np] - nodeV[nn]) : 0;
                    let rmsVal = Math.abs(v);
                    if (SimCore?.WaveGenerator?.RollingRMS) {
                        const key = `${comp.id}:V_ac`;
                        if (!bothWired) {
                            _meterRmsCache.delete(key);
                            rmsVal = 0;
                        } else {
                            if (_meterRmsCache.size > 64) _meterRmsCache.clear();
                            let rms = _meterRmsCache.get(key);
                            if (!rms) { rms = new SimCore.WaveGenerator.RollingRMS(256, 0.08); _meterRmsCache.set(key, rms); }
                            if (simOpts?.recordWave !== false) {
                                const sampleDt = (Number(simOpts?.waveDt) > 0) ? Number(simOpts.waveDt) : (dt > 0 ? dt : 0.001);
                                rms.push(sampleDt, v);
                            }
                            if (rms.count > 0) rmsVal = rms.getRMS();
                        }
                    }
                    numeric = rmsVal;
                    display = `${rmsVal.toFixed(2)} V~`;
                } else if (mode === 'mA') {
                    const v = (bothWired && drivenNets.has(np) && drivenNets.has(nn)) ? (nodeV[np] - nodeV[nn]) : 0;
                    const ma = v * 10 * 1000; // 0.1 Ohm shunt -> I = V / 0.1 = 10*V A
                    numeric = ma;
                    display = Math.abs(ma) >= 1000 ? `${(ma / 1000).toFixed(2)} A` : `${ma.toFixed(1)} mA`;
                } else if (mode === 'mA_ac') {
                    const v = (bothWired && drivenNets.has(np) && drivenNets.has(nn)) ? (nodeV[np] - nodeV[nn]) : 0;
                    const ma = v * 10 * 1000;
                    let rmsMa = Math.abs(ma);
                    if (SimCore?.WaveGenerator?.RollingRMS) {
                        const key = `${comp.id}:mA_ac`;
                        if (!bothWired) {
                            _meterRmsCache.delete(key);
                            rmsMa = 0;
                        } else {
                            if (_meterRmsCache.size > 64) _meterRmsCache.clear();
                            let rms = _meterRmsCache.get(key);
                            if (!rms) { rms = new SimCore.WaveGenerator.RollingRMS(256, 0.08); _meterRmsCache.set(key, rms); }
                            if (simOpts?.recordWave !== false) {
                                const sampleDt = (Number(simOpts?.waveDt) > 0) ? Number(simOpts.waveDt) : (dt > 0 ? dt : 0.001);
                                rms.push(sampleDt, ma);
                            }
                            if (rms.count > 0) rmsMa = rms.getRMS();
                        }
                    }
                    numeric = rmsMa;
                    display = rmsMa >= 1000 ? `${(rmsMa / 1000).toFixed(2)} A~` : `${rmsMa.toFixed(1)} mA~`;
                } else if (mode === 'ohm') {
                    const v = bothWired ? (nodeV[np] - nodeV[nn]) : 1.0;
                    if (!bothWired || v >= 0.998) {
                        display = 'OL Ω';
                        numeric = Infinity;
                    } else if (v > 1.02 || v < -0.02) {
                        display = 'LIVE!';
                        numeric = NaN;
                    } else {
                        const rx = Math.max(0, (1000 * v) / Math.max(1e-6, 1.0 - v));
                        numeric = rx;
                        display = formatOhms(rx);
                    }
                }
                meterStates.set(comp.id, { mode, display, numeric, connected: bothWired });
            } else if (comp.kind === 'ic') {
                const st = icStates.get(comp.id);
                const spec = IC_CATALOG[comp.model];
                if (st && spec) {
                    if (st.reversePower) {
                        const msg = `IC ${comp.model} Reverse Polarity (${st.supplyV.toFixed(1)} V)! Swap VCC & GND.`;
                        st.faultText = msg;
                        faults.push({
                            compId: comp.id,
                            label: comp.model,
                            kind: 'IC_REVERSE',
                            severity: 'error',
                            title: `IC ${comp.model} Reverse Polarity!`,
                            detail: msg,
                            message: msg
                        });
                    } else if (st.overVoltageCorrupted) {
                        const msg = `IC ${comp.model} Corrupted: ${st.supplyV.toFixed(1)} V > 5.5 V safe limit (max 6.5 V)! Use 3×AA (4.5V) or 5V PSU.`;
                        st.faultText = msg;
                        faults.push({
                            compId: comp.id,
                            label: comp.model,
                            kind: 'IC_OVERVOLTAGE',
                            severity: 'error',
                            title: `IC ${comp.model} Corrupted (Overvoltage)!`,
                            detail: msg,
                            message: msg
                        });
                    } else if (st.overVoltageWarn) {
                        const msg = `IC ${comp.model} Overvoltage Warning: ${st.supplyV.toFixed(1)} V > 5.5 V recommended max (4.0–5.5 V safe).`;
                        st.faultText = msg;
                        warnings.push({
                            compId: comp.id,
                            label: comp.model,
                            kind: 'IC_HIGH_VOLTAGE',
                            severity: 'warn',
                            title: `IC ${comp.model} Overvoltage Warning`,
                            detail: msg,
                            message: msg
                        });
                    } else if (st.powered) {
                        totalCurrentMa += spec.iccMa || 8;
                        totalPowerMw += (spec.iccMa || 8) * (st.supplyV || 5);
                    }
                }
            } else if (comp.kind === 'seg7') {
                const a = pinValues.get(`${comp.id}:A`);
                const b = pinValues.get(`${comp.id}:B`);
                const c = pinValues.get(`${comp.id}:C`);
                const d = pinValues.get(`${comp.id}:D`);
                const anyConn = [a, b, c, d].some(v => v === 0 || v === 1);
                const val = anyConn
                    ? ((d === 1 ? 8 : 0) | (c === 1 ? 4 : 0) | (b === 1 ? 2 : 0) | (a === 1 ? 1 : 0))
                    : null;
                segStates.set(comp.id, { value: val, bits: [a, b, c, d] });
            } else if (comp.kind === 'probe') {
                const tipKey = `${comp.id}:tip`;
                const val = pinValues.get(tipKey);
                const v = pinVoltages.get(tipKey);
                const conflict = Boolean(pinConflicts.get(tipKey));
                probeStates.set(comp.id, { value: val, val, voltage: v, conflict });
            } else if (comp.kind === 'diode' || comp.kind === 'schottky') {
                const isSch = comp.kind === 'schottky';
                const na = netOf(`${comp.id}:anode`);
                const nc = netOf(`${comp.id}:cathode`);
                const vf = isSch ? 0.3 : 0.7;
                const ron = isSch ? 1.2 : 2.0;
                const bothDriven = drivenNets.has(na) && drivenNets.has(nc);
                const vd = bothDriven ? (nodeV[na] - nodeV[nc]) : 0;
                const nr = diodeNr.get(comp.id);
                const iMa = (bothDriven && nr && nr.comp)
                    ? Math.max(0, (nr.comp.geq * vd + nr.comp.ieq) * 1000)
                    : (diodeOn.get(comp.id) ? Math.max(0, ((vd - vf) / ron) * 1000) : 0);
                const conducting = iMa > 0.01;
                const overloaded = iMa > 1000;
                let faultText = null;
                if (overloaded) {
                    faultText = `${isSch ? 'Schottky 1N5819' : 'Diode 1N4007'} forward current ${formatCurrentMa(iMa)} > 1.0 A max! Add series resistance.`;
                    faults.push({ compId: comp.id, label: comp.label || (isSch ? '1N5819' : '1N4007'), kind: 'DIODE_OVERCURRENT', severity: 'error', title: 'Diode Overcurrent!', detail: faultText, message: faultText });
                }
                diodeStates.set(comp.id, { voltage: vd, currentMa: iMa, conducting, vf, isSchottky: isSch, overloaded, corrupted: overloaded, faultText });
            } else if (comp.kind === 'zener') {
                const na = netOf(`${comp.id}:anode`);
                const nc = netOf(`${comp.id}:cathode`);
                const vz = Math.max(2.0, Number(comp.vz) || 5.1);
                const bothDriven = drivenNets.has(na) && drivenNets.has(nc);
                const vd = bothDriven ? (nodeV[na] - nodeV[nc]) : 0;
                const nr = zenerNr.get(comp.id);
                let iMa = 0;
                if (bothDriven && nr && nr.comp) {
                    iMa = (nr.comp.geq * vd + nr.comp.ieq) * 1000;
                } else {
                    const m0 = zenerMode.get(comp.id) || 'OFF';
                    if (m0 === 'FWD') iMa = Math.max(0, ((vd - 0.7) / 2.0) * 1000);
                    else if (m0 === 'ZENER') iMa = -Math.max(0, ((-vd - vz) / 8.0) * 1000);
                }
                const mode = iMa > 0.01 ? 'FWD' : (iMa < -0.01 ? 'ZENER' : 'OFF');
                const powerW = Math.abs((iMa / 1000) * vd);
                const overloaded = powerW > 0.55;
                let faultText = null;
                if (overloaded) {
                    faultText = `Zener dissipating ${(powerW * 1000).toFixed(0)} mW > 500 mW max! Increase series limiting resistor.`;
                    faults.push({ compId: comp.id, label: comp.label || `Zener ${vz}V`, kind: 'ZENER_OVERHEAT', severity: 'error', title: 'Zener Diode Overheating!', detail: faultText, message: faultText });
                }
                zenerStates.set(comp.id, { vz, mode, voltage: vd, vReverse: -vd, currentMa: iMa, powerW, powerMw: powerW * 1000, overloaded, corrupted: overloaded, faultText });
            } else if (comp.kind === 'fuse') {
                const na = netOf(`${comp.id}:a`);
                const nb = netOf(`${comp.id}:b`);
                const ratedMa = Math.max(10, Number(comp.ratedMa) || 250);
                const blown = Boolean(comp.blown);
                const v = (drivenNets.has(na) && drivenNets.has(nb)) ? (nodeV[na] - nodeV[nb]) : 0;
                const iMa = blown ? 0 : (v / 0.2) * 1000;
                let faultText = null;
                if (blown) {
                    faultText = `Fuse blown (exceeded ${formatCurrentMa(ratedMa)} rating). Fix overcurrent and click Replace Fuse.`;
                    faults.push({ compId: comp.id, label: comp.label || 'Fuse', kind: 'FUSE_BLOWN', severity: 'error', title: `Fuse Blown (${formatCurrentMa(ratedMa)})`, detail: faultText, message: faultText });
                }
                fuseStates.set(comp.id, { ratedMa, blown, currentMa: Math.abs(iMa), signedMa: iMa, voltage: v, overloaded: blown, corrupted: blown, faultText });
            } else if (comp.kind === 'capacitor' || comp.kind === 'capacitor_elec') {
                const isElec = comp.kind === 'capacitor_elec';
                const n1 = netOf(isElec ? `${comp.id}:pos` : `${comp.id}:a`);
                const n2 = netOf(isElec ? `${comp.id}:neg` : `${comp.id}:b`);
                const capF = Math.max(1e-12, Number(comp.farads) || (isElec ? 100e-6 : 100e-9));
                const ratedV = Number(comp.ratedV) || (isElec ? 16 : 50);
                const vPrev = Number.isFinite(comp._vc) ? comp._vc : 0;
                const bothConn = wireConnectedPins.has(isElec ? `${comp.id}:pos` : `${comp.id}:a`) && wireConnectedPins.has(isElec ? `${comp.id}:neg` : `${comp.id}:b`);
                const vNow = (bothConn && drivenNets.has(n1) && drivenNets.has(n2)) ? (nodeV[n1] - nodeV[n2]) : vPrev;
                let iMa = 0;
                let vStored = vNow;
                if (dt > 0 && bothConn && drivenNets.has(n1) && drivenNets.has(n2)) {
                    const usedTrap = Boolean(comp._trapReady && SimCore && Number.isFinite(comp._iCap));
                    if (usedTrap) {
                        const upd = SimCore.ReactiveCompanion.updateCapVoltageTrap(vPrev, comp._iCap, vNow, capF, dt, 0.5);
                        vStored = upd.vCap;
                        comp._iCap = upd.iBranch;
                        iMa = upd.iBranch * 1000;
                    } else if (SimCore) {
                        const upd = SimCore.ReactiveCompanion.updateCapVoltage(vPrev, vNow, capF, dt, 0.5);
                        vStored = upd.vCap;
                        comp._iCap = upd.iBranch;
                        iMa = upd.iBranch * 1000;
                    } else {
                        const iBranch = (vNow - vPrev) / (dt / capF + 0.5);
                        vStored = vPrev + (iBranch * dt) / capF;
                        comp._iCap = iBranch;
                        iMa = iBranch * 1000;
                    }
                    comp._vc = Number.isFinite(vStored) ? Math.max(-500, Math.min(500, vStored)) : 0;
                    comp._lastDt = dt;
                    comp._trapReady = true;
                } else if (dt > 0) {
                    comp._iCap = 0;
                    comp._lastDt = dt;
                    comp._trapReady = false;
                }
                const energyMj = 0.5 * capF * vNow * vNow * 1000;
                const chargePct = Math.min(1, Math.abs(vNow) / Math.max(1, Math.min(12, ratedV)));
                const reversePol = isElec && vNow < -1.0;
                const overVolt = Math.abs(vNow) > ratedV;
                const overloaded = reversePol || overVolt;
                let faultText = null;
                if (reversePol) {
                    faultText = `Electrolytic Capacitor Reverse Polarity (${vNow.toFixed(1)} V)! Connect + to higher voltage and − stripe to return.`;
                    faults.push({ compId: comp.id, label: comp.label || 'C-Elec', kind: 'CAP_REVERSE', severity: 'error', title: 'Electrolytic Reverse Polarity!', detail: faultText, message: faultText });
                } else if (overVolt) {
                    faultText = `Capacitor Overvoltage (${Math.abs(vNow).toFixed(1)} V > ${ratedV} V rated)!`;
                    faults.push({ compId: comp.id, label: comp.label || 'Cap', kind: 'CAP_OVERVOLTAGE', severity: 'error', title: 'Capacitor Overvoltage!', detail: faultText, message: faultText });
                }
                capStates.set(comp.id, { farads: capF, ratedV, voltage: vNow, currentMa: iMa, energyMj, chargePct, isElec, reversePol, overloaded, corrupted: overloaded, faultText });
            } else if (comp.kind === 'inductor') {
                const na = netOf(`${comp.id}:a`);
                const nb = netOf(`${comp.id}:b`);
                const indH = Math.max(1e-6, Number(comp.henrys) || 0.1);
                const rW = Math.max(0.5, Number(comp.rw) || 2.0);
                const iPrev = Number.isFinite(comp._il) ? comp._il : 0;
                const bothConn = wireConnectedPins.has(`${comp.id}:a`) && wireConnectedPins.has(`${comp.id}:b`);
                const vL = (bothConn && drivenNets.has(na) && drivenNets.has(nb)) ? (nodeV[na] - nodeV[nb]) : 0;
                let iA = 0;
                if (bothConn && drivenNets.has(na) && drivenNets.has(nb)) {
                    if (dt > 0) {
                        const usedTrap = Boolean(comp._trapReady && SimCore && Number.isFinite(comp._vInd));
                        if (usedTrap) {
                            const upd = SimCore.ReactiveCompanion.updateIndCurrentTrap(iPrev, comp._vInd, vL, indH, dt, rW);
                            iA = upd.iInd;
                            comp._vInd = vL;
                        } else {
                            const lOverDt = indH / dt;
                            const rEff = rW + lOverDt;
                            iA = (vL + lOverDt * iPrev) / rEff;
                            comp._vInd = vL;
                        }
                        comp._il = Number.isFinite(iA) ? Math.max(-50, Math.min(50, iA)) : 0;
                        comp._lastDt = dt;
                        comp._trapReady = true;
                    } else {
                        iA = vL / rW;
                        comp._lastDt = 0;
                        comp._trapReady = false;
                    }
                } else if (dt > 0) {
                    comp._il = Number.isFinite(iPrev) ? iPrev * Math.exp(-dt * 40) : 0; // smooth dt-scaled decay when disconnected
                    comp._vInd = 0;
                    comp._lastDt = dt;
                    comp._trapReady = false;
                }
                const iMa = iA * 1000;
                const energyMj = 0.5 * indH * iA * iA * 1000;
                const overloaded = Math.abs(iMa) > 1500;
                let faultText = null;
                if (overloaded) {
                    faultText = `Inductor winding current ${formatCurrentMa(iMa)} > 1.5 A max! Add series resistance.`;
                    faults.push({ compId: comp.id, label: comp.label || 'Inductor', kind: 'IND_OVERCURRENT', severity: 'error', title: 'Inductor Overcurrent!', detail: faultText, message: faultText });
                }
                indStates.set(comp.id, { henrys: indH, rw: rW, voltage: vL, currentMa: iMa, energyMj, overloaded, corrupted: overloaded, faultText });
            } else if (comp.kind === 'pnp') {
                const ne = netOf(`${comp.id}:e`);
                const nb = netOf(`${comp.id}:b`);
                const nc = netOf(`${comp.id}:c`);
                const st = pnpState.get(comp.id) || { ebOn: false, gEc: 1e-8, nr: null };
                const ebDriven = drivenNets.has(ne) && drivenNets.has(nb);
                const ecDriven = drivenNets.has(ne) && drivenNets.has(nc);
                const veb = ebDriven ? (nodeV[ne] - nodeV[nb]) : 0;
                const vec = ecDriven ? (nodeV[ne] - nodeV[nc]) : 0;
                let ibMa = 0, icMa = 0;
                if (ebDriven && SimCore && SimCore.Nonlinear) {
                    const cEval = SimCore.Nonlinear.bjtCompanion(nodeV[nb], ecDriven ? nodeV[nc] : nodeV[ne], nodeV[ne], {
                        polarity: -1, betaF: 100, betaR: 2.0, vaf: 100, is: 1e-13, gmin: 1e-8
                    });
                    ibMa = Math.max(0, (-cEval.ib) * 1000);
                    icMa = Math.max(0, (-cEval.ic) * 1000);
                } else {
                    ibMa = st.ebOn ? Math.max(0, ((veb - 0.7) / 35) * 1000) : 0;
                    icMa = st.gEc > 1e-6 ? Math.max(0, (vec * st.gEc) * 1000) : 0;
                }
                const region = (!ebDriven || ibMa < 0.005) ? 'CUTOFF' : (vec < 0.5 ? 'SATURATED' : 'ACTIVE');
                const corrupted = ibMa > 50 || icMa > 600;
                let pnpFault = null;
                if (ibMa > 50) {
                    pnpFault = `PNP Base current ${ibMa.toFixed(0)} mA > 50 mA max! Add a 1 kΩ – 10 kΩ base resistor.`;
                    faults.push({ compId: comp.id, label: comp.label || '2N3906', kind: 'PNP_BASE_OVERCURRENT', severity: 'error', title: '2N3906 Base Overcurrent!', detail: pnpFault, message: pnpFault });
                } else if (icMa > 600) {
                    pnpFault = `PNP Collector current ${icMa.toFixed(0)} mA > 600 mA max!`;
                    faults.push({ compId: comp.id, label: comp.label || '2N3906', kind: 'PNP_COLLECTOR_OVERCURRENT', severity: 'error', title: '2N3906 Collector Overcurrent!', detail: pnpFault, message: pnpFault });
                }
                pnpStates.set(comp.id, { veb, vec, ibMa, icMa, region, mode: corrupted ? 'OVERLOAD' : region, conducting: region !== 'CUTOFF', corrupted, overloaded: corrupted, faultText: pnpFault });
            } else if (comp.kind === 'nmos') {
                const ng = netOf(`${comp.id}:g`);
                const nd = netOf(`${comp.id}:d`);
                const ns = netOf(`${comp.id}:s`);
                const vth = Math.max(0.8, Math.min(5.0, Number(comp.vth) || 2.0));
                const st = nmosState.get(comp.id) || { gDs: 1e-8, on: false, nr: null };
                const gsDriven = drivenNets.has(ng) && drivenNets.has(ns);
                const dsDriven = drivenNets.has(nd) && drivenNets.has(ns);
                const vgs = gsDriven ? (nodeV[ng] - nodeV[ns]) : 0;
                const vds = dsDriven ? (nodeV[nd] - nodeV[ns]) : 0;
                let idMa = 0;
                let mode = 'CUTOFF';
                if (gsDriven && dsDriven && SimCore && SimCore.Nonlinear) {
                    const cEval = SimCore.Nonlinear.mosfetCompanion(nodeV[ng], nodeV[nd], nodeV[ns], {
                        polarity: 1, vth, beta: 0.5, lambda: 0.02, gmin: 1e-8
                    });
                    idMa = cEval.id * 1000;
                    mode = cEval.region === 'CUTOFF' ? 'CUTOFF' : (cEval.region === 'TRIODE' ? 'TRIODE (ON)' : 'SATURATION');
                } else {
                    idMa = st.on ? (vds * st.gDs) * 1000 : 0;
                    mode = !st.on ? 'CUTOFF' : (Math.abs(vds) < Math.max(0.5, vgs - vth) ? 'TRIODE (ON)' : 'SATURATION');
                }
                const isOn = mode !== 'CUTOFF';
                const overloaded = Math.abs(idMa) > 5000;
                let faultText = null;
                if (overloaded) {
                    faultText = `MOSFET Drain current ${formatCurrentMa(idMa)} > 5 A max!`;
                    faults.push({ compId: comp.id, label: comp.label || 'IRF540N', kind: 'MOSFET_OVERCURRENT', severity: 'error', title: 'MOSFET Overcurrent!', detail: faultText, message: faultText });
                }
                nmosStates.set(comp.id, { vth, vgs, vds, idMa: Math.abs(idMa), signedIdMa: idMa, on: isOn, mode: overloaded ? 'OVERLOAD' : mode, overloaded, corrupted: overloaded, faultText });
            } else if (comp.kind === 'reg7805' || comp.kind === 'reg33') {
                const is33 = comp.kind === 'reg33';
                const nIn = netOf(`${comp.id}:in`);
                const nGnd = netOf(`${comp.id}:gnd`);
                const nOut = netOf(`${comp.id}:out`);
                const st = regOutState.get(comp.id) || { active: false, vOut: 0 };
                const vIn = (drivenNets.has(nIn) && drivenNets.has(nGnd)) ? (nodeV[nIn] - nodeV[nGnd]) : 0;
                const vOutActual = (drivenNets.has(nOut) && drivenNets.has(nGnd)) ? (nodeV[nOut] - nodeV[nGnd]) : 0;
                const iOutMa = st.active ? Math.max(0, ((st.vOut - vOutActual) / 0.08) * 1000) : 0;
                const powerW = Math.max(0, (vIn - vOutActual) * (iOutMa / 1000));
                const reverseIn = vIn < -0.5;
                const maxMa = is33 ? 800 : 1200;
                const overVoltIn = is33 && vIn > 15.5;
                const thermalFault = powerW > 2.0 || iOutMa > maxMa;
                const overloaded = reverseIn || thermalFault || overVoltIn;
                const regName = is33 ? 'LD33V (3.3V)' : '7805';
                let faultText = null;
                if (reverseIn) {
                    faultText = `${regName} Reverse Input Polarity (${vIn.toFixed(1)} V)!`;
                    faults.push({ compId: comp.id, label: regName, kind: 'REG_REVERSE', severity: 'error', title: `${regName} Reverse Polarity!`, detail: faultText, message: faultText });
                } else if (overVoltIn) {
                    faultText = `LD33V Input Overvoltage (${vIn.toFixed(1)} V > 15 V max)!`;
                    faults.push({ compId: comp.id, label: regName, kind: 'REG_OVERVOLTAGE', severity: 'error', title: 'LD33V Input Overvoltage!', detail: faultText, message: faultText });
                } else if (thermalFault) {
                    faultText = `${regName} Thermal Overload (${powerW.toFixed(2)} W, ${formatCurrentMa(iOutMa)})! Reduce load current.`;
                    faults.push({ compId: comp.id, label: regName, kind: 'REG_THERMAL', severity: 'error', title: `${regName} Thermal Overload!`, detail: faultText, message: faultText });
                }
                const targetV = is33 ? 3.3 : 5.0;
                const regThresh = is33 ? 4.4 : 7.0;
                const status = overloaded ? 'FAULT' : (!st.active ? 'OFF' : (vIn >= regThresh ? `REGULATING ${targetV.toFixed(1)}V` : 'DROPOUT'));
                regStates.set(comp.id, { active: st.active, targetV, vIn, vOut: vOutActual, iOutMa, powerW, status, overloaded, corrupted: overloaded, faultText });
            } else if (comp.kind === 'relay') {
                const nc1 = netOf(`${comp.id}:coil1`);
                const nc2 = netOf(`${comp.id}:coil2`);
                const nCom = netOf(`${comp.id}:com`);
                const nNo = netOf(`${comp.id}:no`);
                const nNc = netOf(`${comp.id}:nc`);
                const coilConn = wireConnectedPins.has(`${comp.id}:coil1`) && wireConnectedPins.has(`${comp.id}:coil2`) && drivenNets.has(nc1) && drivenNets.has(nc2);
                const vCoil = coilConn ? (nodeV[nc1] - nodeV[nc2]) : 0;
                const iCoilMa = coilConn ? (vCoil / 70) * 1000 : 0;
                const engaged = Boolean(relayEngaged.get(comp.id));
                comp._relayOn = engaged;
                const targetNet = engaged ? nNo : nNc;
                const contactIMa = (drivenNets.has(nCom) && drivenNets.has(targetNet)) ? ((nodeV[nCom] - nodeV[targetNet]) / 0.05) * 1000 : 0;
                const overloaded = Math.abs(vCoil) > 7.5;
                let faultText = null;
                if (overloaded) {
                    faultText = `5V Relay Coil Overvoltage (${Math.abs(vCoil).toFixed(1)} V > 7.5 V max)! Power coil from 5V.`;
                    faults.push({ compId: comp.id, label: comp.label || 'Relay', kind: 'RELAY_OVERVOLTAGE', severity: 'error', title: '5V Relay Coil Overvoltage!', detail: faultText, message: faultText });
                }
                if (Math.abs(iCoilMa) > 0) {
                    totalCurrentMa += Math.abs(iCoilMa);
                    totalPowerMw += Math.abs(iCoilMa * vCoil);
                }
                relayStates.set(comp.id, { vCoil, iCoilMa, engaged, contactIMa, stateLabel: engaged ? 'NO CLOSED' : 'NC CLOSED', overloaded, corrupted: overloaded, faultText });
            } else if (comp.kind === 'ldr') {
                const na = netOf(`${comp.id}:a`);
                const nb = netOf(`${comp.id}:b`);
                const lightPct = Math.max(0, Math.min(100, Number(comp.lightPct ?? 50)));
                const ohms = computeLdrOhms(lightPct);
                const v = (drivenNets.has(na) && drivenNets.has(nb)) ? (nodeV[na] - nodeV[nb]) : 0;
                const iMa = Math.abs((v / ohms) * 1000);
                ldrStates.set(comp.id, { lightPct, ohms, voltage: v, currentMa: iMa, powerMw: Math.abs(v * iMa) });
            } else if (comp.kind === 'thermistor') {
                const na = netOf(`${comp.id}:a`);
                const nb = netOf(`${comp.id}:b`);
                const tempC = Math.max(-40, Math.min(150, Number(comp.tempC ?? 25)));
                const ohms = computeThermistorOhms(tempC, Number(comp.r25) || 10000, Number(comp.beta) || 3950);
                const v = (drivenNets.has(na) && drivenNets.has(nb)) ? (nodeV[na] - nodeV[nb]) : 0;
                const iMa = Math.abs((v / ohms) * 1000);
                thermistorStates.set(comp.id, { tempC, ohms, voltage: v, currentMa: iMa, powerMw: Math.abs(v * iMa) });
            } else if (comp.kind === 'bulb') {
                const na = netOf(`${comp.id}:a`);
                const nb = netOf(`${comp.id}:b`);
                const rHot = Math.max(4, Number(comp.ohms) || 24);
                const bothConn = wireConnectedPins.has(`${comp.id}:a`) && wireConnectedPins.has(`${comp.id}:b`);
                const v = (bothConn && drivenNets.has(na) && drivenNets.has(nb)) ? (nodeV[na] - nodeV[nb]) : 0;
                const absV = Math.abs(v);
                const overloaded = absV > 12.5;
                const ptcComp = comp.ptc ? bulbPtcNr.get(comp.id)?.comp : null;
                const rEff = ptcComp ? ptcComp.rEff : rHot;
                const tempK = ptcComp ? ptcComp.tempK : 300;
                const iMa = (absV / rEff) * 1000;
                const powerW = (absV * absV) / rEff;
                const brightness = overloaded ? 0 : Math.min(1, Math.pow(Math.max(0, (absV - 0.8) / 8.2), 0.85));
                const lit = !overloaded && brightness > 0.04;
                let faultText = null;
                if (overloaded) {
                    faultText = `Bulb Filament Burnout (${absV.toFixed(1)} V > 12 V max)! Lower supply voltage.`;
                    faults.push({ compId: comp.id, label: comp.label || 'Bulb', kind: 'BULB_BURNOUT', severity: 'error', title: 'Bulb Filament Overvoltage!', detail: faultText, message: faultText });
                }
                if (iMa > 0) {
                    totalCurrentMa += iMa;
                    totalPowerMw += powerW * 1000;
                }
                bulbStates.set(comp.id, { voltage: v, currentMa: iMa, powerW, brightness, lit, rEff, tempK, ptc: Boolean(comp.ptc), overloaded, corrupted: overloaded, faultText });
            } else if (comp.kind === 'ic555') {
                const st = ic555State.get(comp.id) || { powered: false, q: 0, vVcc: 5, vGnd: 0 };
                const nVcc = netOf(`${comp.id}:8`);
                const nGnd = netOf(`${comp.id}:1`);
                const nTrig = netOf(`${comp.id}:2`);
                const nOut = netOf(`${comp.id}:3`);
                const nRst = netOf(`${comp.id}:4`);
                const nCtrl = netOf(`${comp.id}:5`);
                const nThres = netOf(`${comp.id}:6`);
                const sup = (drivenNets.has(nVcc) && drivenNets.has(nGnd)) ? (nodeV[nVcc] - nodeV[nGnd]) : 0;
                const vOut = (drivenNets.has(nOut) && drivenNets.has(nGnd)) ? (nodeV[nOut] - nodeV[nGnd]) : 0;
                const vThres = (drivenNets.has(nThres) && drivenNets.has(nGnd)) ? (nodeV[nThres] - nodeV[nGnd]) : 0;
                const vTrig = (drivenNets.has(nTrig) && drivenNets.has(nGnd)) ? (nodeV[nTrig] - nodeV[nGnd]) : 0;
                // End-of-substep comparator transition for transient mode (dt > 0):
                // uses SimCore.NE555Core.evaluateLatch (with Reset+Trigger triggerSuppressed precedence!)
                let nextQ = st.q;
                let nextTrigSupp = Boolean(st.triggerSuppressed);
                if (dt > 0 && st.powered) {
                    const liveGnd = drivenNets.has(nGnd) ? nodeV[nGnd] : st.vGnd;
                    const liveVcc = drivenNets.has(nVcc) ? nodeV[nVcc] : st.vVcc;
                    const ctrlShortGnd = wireConnectedPins.has(`${comp.id}:5`) && nCtrl === nGnd;
                    const rstWired = wireConnectedPins.has(`${comp.id}:4`);
                    const rstLowBias = rstWired && !drivenNets.has(nRst) && openSwitchLogicBias.get(nRst) === 0;
                    const trigWired = wireConnectedPins.has(`${comp.id}:2`) && drivenNets.has(nTrig);
                    const thresWired = wireConnectedPins.has(`${comp.id}:6`) && drivenNets.has(nThres);
                    if (ctrlShortGnd || rstLowBias) {
                        nextQ = 0;
                        nextTrigSupp = false;
                    } else if (SimCore && SimCore.NE555Core) {
                        const ev5 = SimCore.NE555Core.evaluateLatch(st.q, {
                            vVcc: liveVcc,
                            vGnd: liveGnd,
                            vCtrl: drivenNets.has(nCtrl) ? nodeV[nCtrl] : (liveGnd + sup * 2 / 3),
                            vThrs: thresWired ? nodeV[nThres] : liveGnd,
                            vTrig: trigWired ? nodeV[nTrig] : liveVcc,
                            vRst: (rstWired && drivenNets.has(nRst)) ? nodeV[nRst] : liveVcc,
                            rstConnected: rstWired && drivenNets.has(nRst),
                            prevTriggerSuppressed: nextTrigSupp
                        });
                        nextQ = ev5.q;
                        nextTrigSupp = Boolean(ev5.triggerSuppressed);
                    } else {
                        const vCtrl = drivenNets.has(nCtrl) ? (nodeV[nCtrl] - liveGnd) : (sup * 2 / 3);
                        const vHi = Math.max(0.4, vCtrl);
                        const vLo = vHi * 0.5;
                        const rstLow = rstWired && drivenNets.has(nRst) && ((nodeV[nRst] - liveGnd) < 0.7);
                        if (rstLow) nextQ = 0;
                        else if (trigWired && vTrig < vLo) nextQ = 1;
                        else if (thresWired && vThres > vHi) nextQ = 0;
                    }

                    // Track live oscillation frequency & duty cycle across transitions
                    comp._555PhaseSec = (comp._555PhaseSec || 0) + dt;
                    if (nextQ !== st.q) {
                        // Trigger 1-step BE damping on timing capacitors so Pin 7 switch edge never rings!
                        for (const rc of (doc.components || [])) {
                            if (rc.kind === 'capacitor' || rc.kind === 'capacitor_elec') rc._trapReady = false;
                        }
                        if (st.q === 1) comp._555HighSec = comp._555PhaseSec;
                        else comp._555LowSec = comp._555PhaseSec;
                        comp._555PhaseSec = 0;
                        if (comp._555HighSec > 0 && comp._555LowSec > 0) {
                            const period = comp._555HighSec + comp._555LowSec;
                            comp._555FreqHz = 1 / period;
                            comp._555DutyPct = (comp._555HighSec / period) * 100;
                        }
                    } else if (comp._555PhaseSec > 4.0) {
                        comp._555FreqHz = 0;
                    }
                }
                comp._q555 = nextQ;
                comp._trigSupp555 = nextTrigSupp;
                const reversePower = sup < -0.3;
                const overVolt = sup > 16.0;
                const overloaded = reversePower || overVolt;
                let faultText = null;
                if (reversePower) {
                    faultText = `NE555 Reverse Polarity (${sup.toFixed(1)} V)! Pin 8=VCC, Pin 1=GND.`;
                    faults.push({ compId: comp.id, label: 'NE555', kind: 'IC555_REVERSE', severity: 'error', title: 'NE555 Reverse Polarity!', detail: faultText, message: faultText });
                } else if (overVolt) {
                    faultText = `NE555 Overvoltage (${sup.toFixed(1)} V > 16 V max)!`;
                    faults.push({ compId: comp.id, label: 'NE555', kind: 'IC555_OVERVOLTAGE', severity: 'error', title: 'NE555 Overvoltage!', detail: faultText, message: faultText });
                }
                if (st.powered) {
                    totalCurrentMa += 5;
                    totalPowerMw += 5 * sup;
                }
                ic555States.set(comp.id, {
                    powered: st.powered,
                    q: st.q,
                    supplyV: sup,
                    vOut,
                    vThres,
                    vTrig,
                    freqHz: comp._555FreqHz || 0,
                    dutyPct: comp._555DutyPct || 0,
                    overloaded,
                    corrupted: overloaded,
                    faultText
                });
            } else if (comp.kind === 'opamp') {
                const st = opampMode.get(comp.id) || { powered: false, mode: 'LINEAR', vPlus: 9, vMinus: 0 };
                const nInN = netOf(`${comp.id}:2`);
                const nInP = netOf(`${comp.id}:3`);
                const nVneg = netOf(`${comp.id}:4`);
                const nOut = netOf(`${comp.id}:6`);
                const nVpos = netOf(`${comp.id}:7`);
                const vInP = drivenNets.has(nInP) ? nodeV[nInP] : 0;
                const vInN = drivenNets.has(nInN) ? nodeV[nInN] : 0;
                const vOut = drivenNets.has(nOut) ? nodeV[nOut] : 0;
                const sup = (drivenNets.has(nVpos) && drivenNets.has(nVneg)) ? (nodeV[nVpos] - nodeV[nVneg]) : 0;
                if (st.powered) {
                    totalCurrentMa += 3;
                    totalPowerMw += 3 * Math.max(0, sup);
                }
                opampStates.set(comp.id, { powered: st.powered, mode: st.mode, supplyV: sup, vInP, vInN, vDiff: vInP - vInN, vOut });
            } else if (comp.kind === 'pmos') {
                const ng = netOf(`${comp.id}:g`);
                const nd = netOf(`${comp.id}:d`);
                const ns = netOf(`${comp.id}:s`);
                const vth = Math.max(0.8, Math.min(5.0, Number(comp.vth) || 2.0));
                const st = pmosState.get(comp.id) || { gSd: 1e-8, on: false, nr: null };
                const gsDriven = drivenNets.has(ng) && drivenNets.has(ns);
                const dsDriven = drivenNets.has(nd) && drivenNets.has(ns);
                const vgs = gsDriven ? (nodeV[ng] - nodeV[ns]) : 0;
                const vsg = -vgs;
                const vsd = dsDriven ? (nodeV[ns] - nodeV[nd]) : 0;
                let idMa = 0;
                let mode = 'CUTOFF';
                if (gsDriven && dsDriven && SimCore && SimCore.Nonlinear) {
                    const cEval = SimCore.Nonlinear.mosfetCompanion(nodeV[ng], nodeV[nd], nodeV[ns], {
                        polarity: -1, vth, beta: 0.5, lambda: 0.02, gmin: 1e-8
                    });
                    idMa = (-cEval.id) * 1000; // positive = S -> D
                    mode = cEval.region === 'CUTOFF' ? 'CUTOFF' : (cEval.region === 'TRIODE' ? 'TRIODE (ON)' : 'SATURATION');
                } else {
                    idMa = st.on ? (vsd * st.gSd) * 1000 : 0;
                    mode = !st.on ? 'CUTOFF' : (Math.abs(vsd) < Math.max(0.5, vsg - vth) ? 'TRIODE (ON)' : 'SATURATION');
                }
                const isOn = mode !== 'CUTOFF';
                const overloaded = Math.abs(idMa) > 5000;
                let faultText = null;
                if (overloaded) {
                    faultText = `P-MOSFET current ${formatCurrentMa(idMa)} > 5 A max!`;
                    faults.push({ compId: comp.id, label: comp.label || 'IRF9540N', kind: 'PMOS_OVERCURRENT', severity: 'error', title: 'P-MOSFET Overcurrent!', detail: faultText, message: faultText });
                }
                pmosStates.set(comp.id, { vth, vgs, vsg, vsd, idMa: Math.abs(idMa), signedIdMa: idMa, on: isOn, conducting: isOn, mode: overloaded ? 'OVERLOAD' : mode, overloaded, corrupted: overloaded, faultText });
            } else if (comp.kind === 'optocoupler') {
                const na = netOf(`${comp.id}:anode`);
                const nk = netOf(`${comp.id}:cathode`);
                const nc = netOf(`${comp.id}:col`);
                const ne = netOf(`${comp.id}:emit`);
                const st = optoState.get(comp.id) || { ledOn: false, gCe: 1e-8 };
                const vLed = (drivenNets.has(na) && drivenNets.has(nk)) ? (nodeV[na] - nodeV[nk]) : 0;
                const iLedMa = st.ledOn ? Math.max(0, ((vLed - 1.2) / 20.0) * 1000) : 0;
                const vce = (drivenNets.has(nc) && drivenNets.has(ne)) ? (nodeV[nc] - nodeV[ne]) : 0;
                const icMa = st.gCe > 1e-6 ? Math.max(0, ((vce - 0.2) * st.gCe) * 1000) : 0;
                const overloaded = iLedMa > 55;
                let faultText = null;
                if (overloaded) {
                    faultText = `PC817 IR LED overcurrent (${iLedMa.toFixed(0)} mA > 50 mA max)! Add a 220 Ω – 470 Ω input resistor.`;
                    faults.push({ compId: comp.id, label: comp.label || 'PC817', kind: 'OPTO_OVERCURRENT', severity: 'error', title: 'Optocoupler LED Overcurrent!', detail: faultText, message: faultText });
                }
                if (iLedMa > 0) {
                    totalCurrentMa += iLedMa;
                    totalPowerMw += iLedMa * Math.max(0, vLed);
                }
                optocouplerStates.set(comp.id, { ledOn: st.ledOn, iLedMa, vLed, vce, icMa, conducting: st.gCe > 1e-6, overloaded, corrupted: overloaded, faultText });
            } else if (comp.kind === 'pir') {
                const nVcc = netOf(`${comp.id}:vcc`);
                const nOut = netOf(`${comp.id}:out`);
                const nGnd = netOf(`${comp.id}:gnd`);
                const st = pirState.get(comp.id) || { powered: false, vOut: 0 };
                const sup = (drivenNets.has(nVcc) && drivenNets.has(nGnd)) ? (nodeV[nVcc] - nodeV[nGnd]) : 0;
                const vOutActual = (drivenNets.has(nOut) && drivenNets.has(nGnd)) ? (nodeV[nOut] - nodeV[nGnd]) : 0;
                const reversePower = sup < -0.3;
                const overVolt = sup > 13.5;
                const overloaded = reversePower || overVolt;
                let faultText = null;
                if (reversePower) {
                    faultText = `PIR HC-SR501 Reverse Polarity (${sup.toFixed(1)} V)!`;
                    faults.push({ compId: comp.id, label: 'PIR Sensor', kind: 'PIR_REVERSE', severity: 'error', title: 'PIR Reverse Polarity!', detail: faultText, message: faultText });
                } else if (overVolt) {
                    faultText = `PIR HC-SR501 Overvoltage (${sup.toFixed(1)} V > 12 V max)!`;
                    faults.push({ compId: comp.id, label: 'PIR Sensor', kind: 'PIR_OVERVOLTAGE', severity: 'error', title: 'PIR Overvoltage!', detail: faultText, message: faultText });
                }
                pirStates.set(comp.id, { powered: st.powered, motion: Boolean(comp.motion), supplyV: sup, vOut: vOutActual, overloaded, corrupted: overloaded, faultText });
            } else if (comp.kind === 'tmp36') {
                const nVcc = netOf(`${comp.id}:vcc`);
                const nOut = netOf(`${comp.id}:vout`);
                const nGnd = netOf(`${comp.id}:gnd`);
                const st = tmp36State.get(comp.id) || { powered: false, vOut: 0 };
                const tempC = Math.max(-40, Math.min(125, Number(comp.tempC ?? 25)));
                const sup = (drivenNets.has(nVcc) && drivenNets.has(nGnd)) ? (nodeV[nVcc] - nodeV[nGnd]) : 0;
                const vOutActual = (drivenNets.has(nOut) && drivenNets.has(nGnd)) ? (nodeV[nOut] - nodeV[nGnd]) : 0;
                const reversePower = sup < -0.3;
                const overVolt = sup > 6.0;
                const overloaded = reversePower || overVolt;
                let faultText = null;
                if (reversePower) {
                    faultText = `TMP36 Reverse Polarity (${sup.toFixed(1)} V)! Check VCC/VOUT/GND pinout.`;
                    faults.push({ compId: comp.id, label: 'TMP36', kind: 'TMP36_REVERSE', severity: 'error', title: 'TMP36 Reverse Polarity!', detail: faultText, message: faultText });
                } else if (overVolt) {
                    faultText = `TMP36 Overvoltage (${sup.toFixed(1)} V > 5.5 V max)! Power from 3.3V or 5V.`;
                    faults.push({ compId: comp.id, label: 'TMP36', kind: 'TMP36_OVERVOLTAGE', severity: 'error', title: 'TMP36 Overvoltage!', detail: faultText, message: faultText });
                }
                tmp36States.set(comp.id, { powered: st.powered, tempC, supplyV: sup, vOut: vOutActual, overloaded, corrupted: overloaded, faultText });
            } else if (comp.kind === 'led_bar') {
                const BAR_VF = [2.2, 2.2, 2.2, 2.2, 2.1, 2.1, 2.0, 2.0];
                const BAR_COLORS = ['emerald', 'emerald', 'emerald', 'emerald', 'amber', 'amber', 'red', 'red'];
                const segments = [];
                let litCount = 0;
                let anyOver = false;
                let maxMa = 0;
                for (let bi = 0; bi < 8; bi++) {
                    const ak = `${comp.id}:a${bi}`;
                    const kk = `${comp.id}:k${bi}`;
                    const na = netOf(ak);
                    const nk = netOf(kk);
                    const wired = wireConnectedPins.has(ak) && wireConnectedPins.has(kk) && drivenNets.has(na) && drivenNets.has(nk) && gndReturnNets.has(nk);
                    const vd = wired ? (nodeV[na] - nodeV[nk]) : 0;
                    const isOn = Boolean(ledBarOn.get(`${comp.id}:${bi}`));
                    const iMa = isOn ? Math.max(0, ((vd - BAR_VF[bi]) / 15) * 1000) : 0;
                    const bright = Math.min(1, iMa / 18);
                    const over = iMa > 35;
                    if (over) anyOver = true;
                    if (iMa > 0.2 && !over) litCount++;
                    maxMa = Math.max(maxMa, iMa);
                    totalCurrentMa += iMa;
                    totalPowerMw += iMa * Math.max(0, vd);
                    segments.push({ on: isOn, lit: iMa > 0.2 && !over, currentMa: iMa, brightness: over ? 0 : bright, voltage: vd, overloaded: over, color: BAR_COLORS[bi] });
                }
                let faultText = null;
                if (anyOver) {
                    faultText = `LED Bar Graph segment overcurrent (${maxMa.toFixed(0)} mA > 35 mA max)! Add 220 Ω resistors.`;
                    faults.push({ compId: comp.id, label: comp.label || 'LED Bar', kind: 'LEDBAR_OVERCURRENT', severity: 'error', title: 'LED Bar Graph Overcurrent!', detail: faultText, message: faultText });
                }
                ledBarStates.set(comp.id, { segments, litCount, anyOverloaded: anyOver, overloaded: anyOver, corrupted: anyOver, faultText });
            } else if (comp.kind === 'vib_motor') {
                const np = netOf(`${comp.id}:pos`);
                const nn = netOf(`${comp.id}:neg`);
                const bothConn = wireConnectedPins.has(`${comp.id}:pos`) && wireConnectedPins.has(`${comp.id}:neg`);
                const v = (bothConn && drivenNets.has(np) && drivenNets.has(nn)) ? (nodeV[np] - nodeV[nn]) : 0;
                const absV = Math.abs(v);
                const iMa = (absV / 30) * 1000;
                const overloaded = absV > 6.2;
                const vibrating = !overloaded && absV >= 1.5;
                const intensity = vibrating ? Math.min(1, (absV - 1.2) / 3.3) : 0;
                let faultText = null;
                if (overloaded) {
                    faultText = `Vibration Motor Overvoltage (${absV.toFixed(1)} V > 6 V max)! Use 3V–5V.`;
                    faults.push({ compId: comp.id, label: comp.label || 'Vib Motor', kind: 'VIB_OVERVOLTAGE', severity: 'error', title: 'Vibration Motor Overvoltage!', detail: faultText, message: faultText });
                }
                if (iMa > 0) {
                    totalCurrentMa += iMa;
                    totalPowerMw += absV * iMa;
                }
                vibMotorStates.set(comp.id, { voltage: v, currentMa: iMa, powerMw: absV * iMa, vibrating, intensity, overloaded, corrupted: overloaded, faultText });
            } else if (comp.kind === 'servo') {
                const nVcc = netOf(`${comp.id}:vcc`);
                const nGnd = netOf(`${comp.id}:gnd`);
                const nSig = netOf(`${comp.id}:sig`);
                const vccConn = wireConnectedPins.has(`${comp.id}:vcc`) && drivenNets.has(nVcc);
                const gndConn = wireConnectedPins.has(`${comp.id}:gnd`) && gndReturnNets.has(nGnd);
                const sigConn = wireConnectedPins.has(`${comp.id}:sig`) && drivenNets.has(nSig);
                const sup = (vccConn && gndConn) ? (nodeV[nVcc] - nodeV[nGnd]) : 0;
                const vSig = (sigConn && gndConn) ? (nodeV[nSig] - nodeV[nGnd]) : 0;
                const reversePower = sup < -0.3;
                const overVolt = sup > 7.0;
                const overloaded = reversePower || overVolt;
                const powered = !overloaded && vccConn && gndConn && sup >= 4.0 && sup <= 7.0;
                const angleDeg = powered
                    ? (sigConn ? Math.max(0, Math.min(180, (vSig / 5.0) * 180)) : Math.max(0, Math.min(180, Number(comp.angleDeg ?? 90))))
                    : Number(comp._servoAngle ?? 90);
                comp._servoAngle = angleDeg;
                const iMa = powered ? (sup / 120) * 1000 : 0;
                let faultText = null;
                if (reversePower) {
                    faultText = `Micro Servo Reverse Polarity (${sup.toFixed(1)} V)! Check GND/VCC/SIG.`;
                    faults.push({ compId: comp.id, label: 'SG90 Servo', kind: 'SERVO_REVERSE', severity: 'error', title: 'Servo Reverse Polarity!', detail: faultText, message: faultText });
                } else if (overVolt) {
                    faultText = `Micro Servo Overvoltage (${sup.toFixed(1)} V > 6.5 V max)! Power from 5V.`;
                    faults.push({ compId: comp.id, label: 'SG90 Servo', kind: 'SERVO_OVERVOLTAGE', severity: 'error', title: 'Servo Overvoltage!', detail: faultText, message: faultText });
                }
                if (iMa > 0) {
                    totalCurrentMa += iMa;
                    totalPowerMw += sup * iMa;
                }
                servoStates.set(comp.id, { powered, supplyV: sup, vSig, sigConnected: sigConn, angleDeg, currentMa: iMa, overloaded, corrupted: overloaded, faultText });
            } else if (comp.kind === 'l293d') {
                const st = l293dState.get(comp.id) || { powered: false, en12: false, en34: false, vVcc2: 0, outs: [null, null, null, null] };
                const nGnd = netOf(`${comp.id}:4`);
                const nVcc1 = netOf(`${comp.id}:16`);
                const nVcc2 = netOf(`${comp.id}:8`);
                const vGnd = drivenNets.has(nGnd) ? nodeV[nGnd] : 0;
                const vVcc1 = (drivenNets.has(nVcc1) && drivenNets.has(nGnd)) ? (nodeV[nVcc1] - vGnd) : 0;
                const vVcc2 = (drivenNets.has(nVcc2) && drivenNets.has(nGnd)) ? (nodeV[nVcc2] - vGnd) : 0;
                const reversePower = vVcc1 < -0.3 || vVcc2 < -0.3;
                const overVolt = vVcc1 > 7.0 || vVcc2 > 36.0;
                const overloaded = reversePower || overVolt;
                let faultText = null;
                if (reversePower) {
                    faultText = `L293D Reverse Supply Polarity (VCC1=${vVcc1.toFixed(1)}V, VCC2=${vVcc2.toFixed(1)}V)!`;
                    faults.push({ compId: comp.id, label: 'L293D', kind: 'L293D_REVERSE', severity: 'error', title: 'L293D Reverse Polarity!', detail: faultText, message: faultText });
                } else if (overVolt) {
                    faultText = `L293D Overvoltage (VCC1=${vVcc1.toFixed(1)}V max 7V, VCC2=${vVcc2.toFixed(1)}V max 36V)!`;
                    faults.push({ compId: comp.id, label: 'L293D', kind: 'L293D_OVERVOLTAGE', severity: 'error', title: 'L293D Overvoltage!', detail: faultText, message: faultText });
                }
                const outV = ['3', '6', '11', '14'].map(p => {
                    const n = netOf(`${comp.id}:${p}`);
                    return drivenNets.has(n) ? (nodeV[n] - vGnd) : 0;
                });
                if (st.powered) {
                    totalCurrentMa += 15;
                    totalPowerMw += 15 * Math.max(0, vVcc1);
                }
                l293dStates.set(comp.id, {
                    powered: st.powered && !overloaded,
                    vVcc1, vVcc2, en12: st.en12, en34: st.en34,
                    outs: st.outs, outV,
                    overloaded, corrupted: overloaded, faultText
                });
            } else if (comp.kind === 'scope_mini') {
                const np = netOf(`${comp.id}:pos`);
                const nn = netOf(`${comp.id}:neg`);
                const connected = wireConnectedPins.has(`${comp.id}:pos`) && wireConnectedPins.has(`${comp.id}:neg`);
                const v = (connected && drivenNets.has(np) && drivenNets.has(nn)) ? (nodeV[np] - nodeV[nn]) : 0;
                if (SimCore && typeof SimCore.ScopeRingBuffer === 'function') {
                    let ring = _scopeBufferCache.get(comp.id);
                    if (!ring) {
                        if (_scopeBufferCache.size > 64) {
                            const activeIds = new Set((doc.components || []).map(c => c.id));
                            for (const k of _scopeBufferCache.keys()) if (!activeIds.has(k)) _scopeBufferCache.delete(k);
                        }
                        ring = new SimCore.ScopeRingBuffer(360);
                        _scopeBufferCache.set(comp.id, ring);
                    }
                    if (simOpts?.recordWave !== false) {
                        const sampleDt = (Number(simOpts?.waveDt) > 0) ? Number(simOpts.waveDt) : (dt > 0 ? dt : 0.016);
                        ring.push(sampleDt, v);
                    }
                    const tr = ring.getTriggeredTrace(120);
                    scopeStates.set(comp.id, {
                        connected,
                        voltage: v,
                        vMin: tr.samples.length ? tr.vMin : v,
                        vMax: tr.samples.length ? tr.vMax : v,
                        vpp: tr.samples.length ? tr.vpp : 0,
                        freqHz: tr.freqHz || 0,
                        vDiv: Number(comp.vDiv) || 2.0,
                        samples: tr.samples
                    });
                } else {
                    if (!Array.isArray(comp._wave)) comp._wave = [];
                    if (simOpts?.recordWave !== false) {
                        comp._wave.push(v);
                        if (comp._wave.length > 120) comp._wave.shift();
                    }
                    let vMin = v, vMax = v;
                    for (const s of comp._wave) {
                        if (s < vMin) vMin = s;
                        if (s > vMax) vMax = s;
                    }
                    scopeStates.set(comp.id, {
                        connected,
                        voltage: v,
                        vMin,
                        vMax,
                        vpp: Math.max(0, vMax - vMin),
                        vDiv: Number(comp.vDiv) || 2.0,
                        samples: comp._wave
                    });
                }
            }
        }

        // ---------------------------------------------------------------------
        // 6. EXACT CLOSED-LOOP WIRE CURRENT COMPUTATION (KCL SPANNING-TREE FLOW)
        // ---------------------------------------------------------------------
        // Positive pinCurrentMa = current injected INTO the wire net from the component.
        // Negative pinCurrentMa = current drawn OUT OF the wire net into the component.
        const pinCurrentMa = new Map();
        const addPinI = (pk, ma) => {
            if (!pk || !Number.isFinite(ma) || Math.abs(ma) < 1e-6) return;
            pinCurrentMa.set(pk, (pinCurrentMa.get(pk) || 0) + ma);
        };

        const sourceRolePinsByNet = new Map();
        const markNetSourcePin = pk => {
            const nid = netOf(pk);
            if (nid === undefined) return;
            if (!sourceRolePinsByNet.has(nid)) sourceRolePinsByNet.set(nid, []);
            sourceRolePinsByNet.get(nid).push(pk);
        };

        for (const comp of (doc.components || [])) {
            if (comp.kind === 'battery' || comp.kind === 'battery9v' || comp.kind === 'coin3v' || ((comp.kind === 'psu' || comp.kind === 'func_gen' || comp.kind === 'curr_src') && comp.enabled !== false)) {
                markNetSourcePin(`${comp.id}:pos`);
                markNetSourcePin(`${comp.id}:neg`);
            } else if (comp.kind === 'gnd') {
                markNetSourcePin(`${comp.id}:pin`);
            } else if (comp.kind === 'clock') {
                markNetSourcePin(`${comp.id}:out`);
            } else if (comp.kind === 'dip4') {
                for (let bi = 0; bi < 4; bi++) markNetSourcePin(`${comp.id}:B${bi}`);
            } else if (comp.kind === 'resistor') {
                const st = resistorStates.get(comp.id);
                if (st) {
                    const iSigned = (st.voltage / st.ohms) * 1000; // a -> b
                    addPinI(`${comp.id}:a`, -iSigned);
                    addPinI(`${comp.id}:b`, +iSigned);
                }
            } else if (comp.kind === 'potentiometer') {
                const st = potStates.get(comp.id);
                if (st) {
                    // i1Ma: t1 -> wiper, i2Ma: wiper -> t2
                    addPinI(`${comp.id}:t1`, -st.i1Ma);
                    addPinI(`${comp.id}:wiper`, +st.i1Ma - st.i2Ma);
                    addPinI(`${comp.id}:t2`, +st.i2Ma);
                }
            } else if (comp.kind === 'lamp') {
                const st = lampStates.get(comp.id);
                if (st && st.currentMa > 0) {
                    addPinI(`${comp.id}:anode`, -st.currentMa);
                    addPinI(`${comp.id}:cathode`, +st.currentMa);
                }
            } else if (comp.kind === 'rgb_led') {
                const st = rgbStates.get(comp.id);
                if (st) {
                    for (const ch of ['r', 'g', 'b']) {
                        const iCh = st[ch]?.currentMa || 0;
                        if (iCh > 0) {
                            addPinI(`${comp.id}:${ch}`, -iCh);
                            addPinI(`${comp.id}:gnd`, +iCh);
                        }
                    }
                }
            } else if (comp.kind === 'motor') {
                const st = motorStates.get(comp.id);
                if (st && Math.abs(st.voltage) > 0.01) {
                    const iSigned = (st.voltage / 12) * 1000; // pos -> neg
                    addPinI(`${comp.id}:pos`, -iSigned);
                    addPinI(`${comp.id}:neg`, +iSigned);
                }
            } else if (comp.kind === 'buzzer') {
                const st = buzzerStates.get(comp.id);
                if (st && st.currentMa > 0) {
                    addPinI(`${comp.id}:pos`, -st.currentMa);
                    addPinI(`${comp.id}:neg`, +st.currentMa);
                }
            } else if (comp.kind === 'npn') {
                const st = npnStates.get(comp.id);
                if (st) {
                    if (st.ibMa > 0) {
                        addPinI(`${comp.id}:b`, -st.ibMa);
                        addPinI(`${comp.id}:e`, +st.ibMa);
                    }
                    if (st.icMa > 0) {
                        addPinI(`${comp.id}:c`, -st.icMa);
                        addPinI(`${comp.id}:e`, +st.icMa);
                    }
                }
            } else if (comp.kind === 'multimeter' && (comp.mode === 'mA' || comp.mode === 'mA_ac')) {
                const st = meterStates.get(comp.id);
                if (st && Math.abs(st.numeric) > 0) {
                    addPinI(`${comp.id}:pos`, -st.numeric);
                    addPinI(`${comp.id}:neg`, +st.numeric);
                }
            } else if (comp.kind === 'ic') {
                const spec = IC_CATALOG[comp.model];
                const st = icStates.get(comp.id);
                if (spec && st && st.powered && !doc.autoPower) {
                    const qMa = spec.iccMa || 8;
                    addPinI(`${comp.id}:${spec.vccPin || 14}`, -qMa);
                    addPinI(`${comp.id}:${spec.gndPin || 7}`, +qMa);
                }
            } else if (comp.kind === 'diode' || comp.kind === 'schottky') {
                const st = diodeStates.get(comp.id);
                if (st && st.currentMa > 0) {
                    addPinI(`${comp.id}:anode`, -st.currentMa);
                    addPinI(`${comp.id}:cathode`, +st.currentMa);
                }
            } else if (comp.kind === 'zener') {
                const st = zenerStates.get(comp.id);
                if (st && Math.abs(st.currentMa) > 0) {
                    addPinI(`${comp.id}:anode`, -st.currentMa);
                    addPinI(`${comp.id}:cathode`, +st.currentMa);
                }
            } else if (comp.kind === 'fuse') {
                const st = fuseStates.get(comp.id);
                if (st && !st.blown && Math.abs(st.signedMa) > 0) {
                    addPinI(`${comp.id}:a`, -st.signedMa);
                    addPinI(`${comp.id}:b`, +st.signedMa);
                }
            } else if (comp.kind === 'capacitor' || comp.kind === 'capacitor_elec') {
                const st = capStates.get(comp.id);
                if (st && Math.abs(st.currentMa) > 0) {
                    const p1 = comp.kind === 'capacitor_elec' ? `${comp.id}:pos` : `${comp.id}:a`;
                    const p2 = comp.kind === 'capacitor_elec' ? `${comp.id}:neg` : `${comp.id}:b`;
                    addPinI(p1, -st.currentMa);
                    addPinI(p2, +st.currentMa);
                }
            } else if (comp.kind === 'inductor') {
                const st = indStates.get(comp.id);
                if (st && Math.abs(st.currentMa) > 0) {
                    addPinI(`${comp.id}:a`, -st.currentMa);
                    addPinI(`${comp.id}:b`, +st.currentMa);
                }
            } else if (comp.kind === 'pnp') {
                const st = pnpStates.get(comp.id);
                if (st) {
                    if (st.ibMa > 0) {
                        addPinI(`${comp.id}:e`, -st.ibMa);
                        addPinI(`${comp.id}:b`, +st.ibMa);
                    }
                    if (st.icMa > 0) {
                        addPinI(`${comp.id}:e`, -st.icMa);
                        addPinI(`${comp.id}:c`, +st.icMa);
                    }
                }
            } else if (comp.kind === 'nmos') {
                const st = nmosStates.get(comp.id);
                if (st && Math.abs(st.signedIdMa) > 0) {
                    addPinI(`${comp.id}:d`, -st.signedIdMa);
                    addPinI(`${comp.id}:s`, +st.signedIdMa);
                }
            } else if (comp.kind === 'reg7805' || comp.kind === 'reg33') {
                const st = regStates.get(comp.id);
                if (st && st.active) {
                    markNetSourcePin(`${comp.id}:out`);
                    markNetSourcePin(`${comp.id}:gnd`);
                    const iInMa = st.iOutMa + 5;
                    addPinI(`${comp.id}:in`, -iInMa);
                    addPinI(`${comp.id}:gnd`, +5);
                }
            } else if (comp.kind === 'relay') {
                const st = relayStates.get(comp.id);
                if (st) {
                    if (Math.abs(st.iCoilMa) > 0) {
                        addPinI(`${comp.id}:coil1`, -st.iCoilMa);
                        addPinI(`${comp.id}:coil2`, +st.iCoilMa);
                    }
                    if (Math.abs(st.contactIMa) > 0) {
                        addPinI(`${comp.id}:com`, -st.contactIMa);
                        addPinI(st.engaged ? `${comp.id}:no` : `${comp.id}:nc`, +st.contactIMa);
                    }
                }
            } else if (comp.kind === 'ldr') {
                const st = ldrStates.get(comp.id);
                if (st && Math.abs(st.voltage) > 1e-4) {
                    const iSigned = (st.voltage / st.ohms) * 1000;
                    addPinI(`${comp.id}:a`, -iSigned);
                    addPinI(`${comp.id}:b`, +iSigned);
                }
            } else if (comp.kind === 'thermistor') {
                const st = thermistorStates.get(comp.id);
                if (st && Math.abs(st.voltage) > 1e-4) {
                    const iSigned = (st.voltage / st.ohms) * 1000;
                    addPinI(`${comp.id}:a`, -iSigned);
                    addPinI(`${comp.id}:b`, +iSigned);
                }
            } else if (comp.kind === 'bulb') {
                const st = bulbStates.get(comp.id);
                if (st && Math.abs(st.voltage) > 1e-4) {
                    const iSigned = (st.voltage / (Number(comp.ohms) || 24)) * 1000;
                    addPinI(`${comp.id}:a`, -iSigned);
                    addPinI(`${comp.id}:b`, +iSigned);
                }
            } else if (comp.kind === 'ic555') {
                const st = ic555States.get(comp.id);
                if (st && st.powered) {
                    markNetSourcePin(`${comp.id}:8`);
                    markNetSourcePin(`${comp.id}:3`);
                    markNetSourcePin(`${comp.id}:1`);
                    if (st.q === 0) markNetSourcePin(`${comp.id}:7`);
                }
            } else if (comp.kind === 'opamp') {
                const st = opampStates.get(comp.id);
                if (st && st.powered) {
                    markNetSourcePin(`${comp.id}:6`);
                    markNetSourcePin(`${comp.id}:4`);
                }
            } else if (comp.kind === 'pmos') {
                const st = pmosStates.get(comp.id);
                if (st && Math.abs(st.signedIdMa) > 0) {
                    addPinI(`${comp.id}:s`, -st.signedIdMa);
                    addPinI(`${comp.id}:d`, +st.signedIdMa);
                }
            } else if (comp.kind === 'optocoupler') {
                const st = optocouplerStates.get(comp.id);
                if (st) {
                    if (st.iLedMa > 0) {
                        addPinI(`${comp.id}:anode`, -st.iLedMa);
                        addPinI(`${comp.id}:cathode`, +st.iLedMa);
                    }
                    if (st.icMa > 0) {
                        addPinI(`${comp.id}:col`, -st.icMa);
                        addPinI(`${comp.id}:emit`, +st.icMa);
                    }
                }
            } else if (comp.kind === 'pir') {
                const st = pirStates.get(comp.id);
                if (st && st.powered) {
                    markNetSourcePin(`${comp.id}:out`);
                    markNetSourcePin(`${comp.id}:gnd`);
                }
            } else if (comp.kind === 'tmp36') {
                const st = tmp36States.get(comp.id);
                if (st && st.powered) {
                    markNetSourcePin(`${comp.id}:vout`);
                    markNetSourcePin(`${comp.id}:gnd`);
                }
            } else if (comp.kind === 'led_bar') {
                const st = ledBarStates.get(comp.id);
                if (st && Array.isArray(st.segments)) {
                    for (let bi = 0; bi < 8; bi++) {
                        const seg = st.segments[bi];
                        if (seg && seg.currentMa > 0) {
                            addPinI(`${comp.id}:a${bi}`, -seg.currentMa);
                            addPinI(`${comp.id}:k${bi}`, +seg.currentMa);
                        }
                    }
                }
            } else if (comp.kind === 'vib_motor') {
                const st = vibMotorStates.get(comp.id);
                if (st && Math.abs(st.voltage) > 0.01) {
                    const iSigned = (st.voltage / 30) * 1000;
                    addPinI(`${comp.id}:pos`, -iSigned);
                    addPinI(`${comp.id}:neg`, +iSigned);
                }
            } else if (comp.kind === 'servo') {
                const st = servoStates.get(comp.id);
                if (st && st.powered && st.currentMa > 0) {
                    addPinI(`${comp.id}:vcc`, -st.currentMa);
                    addPinI(`${comp.id}:gnd`, +st.currentMa);
                }
            } else if (comp.kind === 'l293d') {
                const st = l293dStates.get(comp.id);
                if (st && st.powered) {
                    for (const p of ['3', '6', '11', '14', '4']) markNetSourcePin(`${comp.id}:${p}`);
                }
            }
        }
        for (const { activeKey } of standaloneSwitches) markNetSourcePin(activeKey);
        for (const outKey of icOutputDrivers.keys()) markNetSourcePin(outKey);

        // Balance each net's KCL at its active source/reference pin(s) so open branches have strictly 0 mA
        for (let nid = 0; nid < nets.length; nid++) {
            const members = nets[nid].pins;
            let sumLoad = 0;
            for (const pk of members) sumLoad += (pinCurrentMa.get(pk) || 0);
            if (Math.abs(sumLoad) < 1e-6) continue;
            const srcs = sourceRolePinsByNet.get(nid);
            if (srcs && srcs.length) {
                const share = -sumLoad / srcs.length;
                for (const sk of srcs) addPinI(sk, share);
            }
        }

        // Build intra-net ideal zero-ohm graph (wires + breadboard plugs + breadboard strips + closed switches)
        const netAdj = new Map();
        const addNetEdge = (u, v, wire = null) => {
            if (!u || !v || u === v) return;
            if (!netAdj.has(u)) netAdj.set(u, []);
            if (!netAdj.has(v)) netAdj.set(v, []);
            netAdj.get(u).push({ to: v, wire, forward: true });
            netAdj.get(v).push({ to: u, wire, forward: false });
        };

        for (const w of (doc.wires || [])) {
            if (pins.has(w.from) && pins.has(w.to)) {
                addNetEdge(w.from, w.to, w);
            }
        }
        for (const [compPin, bbHole] of pluggedPinMap.entries()) {
            addNetEdge(compPin, bbHole, null);
        }
        for (const stripSet of breadboardNets.values()) {
            const stripList = [...stripSet];
            for (let i = 1; i < stripList.length; i++) {
                addNetEdge(stripList[i - 1], stripList[i], null);
            }
        }
        for (const comp of (doc.components || [])) {
            if (comp.kind === 'switch' && comp.closed) {
                const inK = `${comp.id}:in`, outK = `${comp.id}:out`;
                if (wireConnectedPins.has(inK) && wireConnectedPins.has(outK)) addNetEdge(inK, outK, null);
            } else if (comp.kind === 'pushbutton') {
                addNetEdge(`${comp.id}:a1`, `${comp.id}:a2`, null);
                addNetEdge(`${comp.id}:b1`, `${comp.id}:b2`, null);
                if (comp.pressed) addNetEdge(`${comp.id}:a1`, `${comp.id}:b1`, null);
            } else if (comp.kind === 'spdt') {
                const isRight = (comp.positionThrow || comp.throwPos) === 'right';
                addNetEdge(`${comp.id}:com`, isRight ? `${comp.id}:t2` : `${comp.id}:t1`, null);
            } else if (comp.kind === 'dip4_bb') {
                const bits = Array.isArray(comp.bits) ? comp.bits : [0, 0, 0, 0];
                for (let bi = 0; bi < 4; bi++) {
                    if (bits[bi]) addNetEdge(`${comp.id}:a${bi}`, `${comp.id}:b${bi}`, null);
                }
            } else if (comp.kind === 'tilt') {
                if (!comp.tilted) addNetEdge(`${comp.id}:a`, `${comp.id}:b`, null);
            } else if (comp.kind === 'l293d') {
                addNetEdge(`${comp.id}:4`, `${comp.id}:5`, null);
                addNetEdge(`${comp.id}:4`, `${comp.id}:12`, null);
                addNetEdge(`${comp.id}:4`, `${comp.id}:13`, null);
            }
        }

        const wireCurrents = new Map(); // wireId -> { currentMa, signedMa, dir }
        for (const w of (doc.wires || [])) {
            wireCurrents.set(w.id, { currentMa: 0, signedMa: 0, dir: 0 });
        }

        // Post-order spanning tree accumulation per connected component
        const visited = new Set();
        for (const startNode of netAdj.keys()) {
            if (visited.has(startNode)) continue;
            const order = [];
            const parent = new Map();
            const stack = [startNode];
            visited.add(startNode);
            parent.set(startNode, null);
            while (stack.length) {
                const u = stack.pop();
                order.push(u);
                for (const edge of (netAdj.get(u) || [])) {
                    if (!visited.has(edge.to)) {
                        visited.add(edge.to);
                        parent.set(edge.to, { from: u, wire: edge.wire, forward: edge.forward });
                        stack.push(edge.to);
                    }
                }
            }
            const subSum = new Map();
            for (let i = order.length - 1; i >= 0; i--) {
                const u = order[i];
                const total = (pinCurrentMa.get(u) || 0) + (subSum.get(u) || 0);
                const pInfo = parent.get(u);
                if (pInfo) {
                    // Current flowing from pInfo.from -> u equals -total (since total entered the net from u's subtree)
                    const iFromToU = -total;
                    if (pInfo.wire) {
                        const signedFromTo = pInfo.forward ? iFromToU : -iFromToU;
                        const absMa = Math.abs(signedFromTo);
                        wireCurrents.set(pInfo.wire.id, {
                            currentMa: absMa,
                            signedMa: signedFromTo,
                            dir: absMa >= 0.15 ? (signedFromTo >= 0 ? 1 : -1) : 0
                        });
                    }
                    subSum.set(pInfo.from, (subSum.get(pInfo.from) || 0) + total);
                }
            }
        }

        if (isOscillating) {
            warnings.push({
                kind: 'DIGITAL_OSCILLATION',
                severity: 'warn',
                title: 'Apparent Digital Oscillation Detected',
                detail: 'Digital combinational feedback did not stabilize within 128 propagation iterations.',
                message: 'Apparent digital oscillation detected.'
            });
        }

        const poweredIcIds = [];
        const poweredIcMap = new Map();
        for (const comp of (doc.components || [])) {
            if (comp.kind === 'ic') {
                const st = icStates.get(comp.id);
                const spec = IC_CATALOG[comp.model];
                if (st?.powered && spec && !st.corrupted) {
                    poweredIcIds.push(comp.id);
                    poweredIcMap.set(comp.id, spec);
                }
            }
        }
        if (poweredIcIds.length > 0) {
            if (PropagatorMod && typeof PropagatorMod.computeSccCriticalPath === 'function') {
                const netDrivers = new Map();
                for (const id of poweredIcIds) {
                    const spec = poweredIcMap.get(id);
                    const outs = spec.msi ? (spec.outputs || []) : (spec.gates || []).map(g => g.output);
                    for (const pNum of outs) {
                        const nid = netOf(`${id}:${pNum}`);
                        if (nid === undefined) continue;
                        if (!netDrivers.has(nid)) netDrivers.set(nid, []);
                        netDrivers.get(nid).push(id);
                    }
                }
                const edges = [];
                for (const id of poweredIcIds) {
                    const spec = poweredIcMap.get(id);
                    const vccPin = spec.vccPin || 14;
                    const gndPin = spec.gndPin || 7;
                    const outSet = new Set(spec.msi ? (spec.outputs || []) : (spec.gates || []).map(g => g.output));
                    const pinCount = spec.pinCount || 14;
                    for (let p = 1; p <= pinCount; p++) {
                        if (p === vccPin || p === gndPin) continue;
                        const role = spec.pinRoles && spec.pinRoles[p];
                        if (outSet.has(p) && role !== 'io') continue;
                        const nid = netOf(`${id}:${p}`);
                        const drivers = netDrivers.get(nid);
                        if (!drivers) continue;
                        for (const srcId of drivers) {
                            if (srcId !== id) edges.push([srcId, id]);
                        }
                    }
                }
                maxDelayNs = PropagatorMod.computeSccCriticalPath(
                    poweredIcIds,
                    edges,
                    id => poweredIcMap.get(id)?.tpdNs || 10
                ).criticalDelay;
            } else {
                for (const id of poweredIcIds) {
                    maxDelayNs = Math.max(maxDelayNs, poweredIcMap.get(id)?.tpdNs || 10);
                }
            }
        }

        const anyReverse = [...icStates.values()].some(s => s.reversePower);
        const iccMa = Math.round(totalCurrentMa * 10) / 10;
        const powerMw = Math.round(totalPowerMw * 10) / 10;

        return {
            pins,
            pinToNet,
            nets,
            pinValues,
            pinVoltages,
            pinConflicts,
            nodeVoltages,
            wireCurrents,
            pluggedPinMap,
            breadboardNets,
            icStates,
            lampStates,
            rgbStates,
            motorStates,
            resistorStates,
            potStates,
            buzzerStates,
            npnStates,
            meterStates,
            sourceStates,
            segStates,
            probeStates,
            diodeStates,
            zenerStates,
            fuseStates,
            capStates,
            indStates,
            pnpStates,
            nmosStates,
            regStates,
            relayStates,
            ldrStates,
            thermistorStates,
            bulbStates,
            ic555States,
            opampStates,
            pmosStates,
            optocouplerStates,
            pirStates,
            tmp36States,
            ledBarStates,
            vibMotorStates,
            servoStates,
            l293dStates,
            scopeStates,
            funcGenStates,
            currSrcStates,
            anyShort,
            anyReverse,
            isOscillating,
            faults,
            warnings,
            telemetry: {
                iccMa,
                powerMw,
                propagationDelayNs: maxDelayNs
            }
        };
    }

    const ElectronicsSolver = {
        LED_VF,
        RGB_VF,
        getBreadboardSpec,
        getBreadboardHoles,
        getResistorBands,
        formatOhms,
        formatCurrentMa,
        formatFarads,
        formatHenrys,
        getCapacitorEIA,
        computeLdrOhms,
        computeThermistorOhms,
        computeTmp36Volts,
        evaluateHybridBench
    };

    root.ElectronicsSolver = ElectronicsSolver;
    if (typeof module !== 'undefined' && module.exports) {
        module.exports = ElectronicsSolver;
    }
})(typeof window !== 'undefined' ? window : globalThis);
