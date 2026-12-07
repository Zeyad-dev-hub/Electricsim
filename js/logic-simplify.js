/* Isolated & optional Boolean algebra simplification and K-map engine.
 * Pure data in, pure data out. Zero DOM, Canvas, or schematic dependencies. */
(function (root) {
    'use strict';
    const L = root.LogicLab || (root.LogicLab = {});

    const VAR_SHIFTS = { A: 3, B: 2, C: 1, D: 0 };

    function popcount32(x) {
        let v = x >>> 0;
        let c = 0;
        while (v) {
            v &= (v - 1);
            c++;
        }
        return c;
    }

    function projectMaskToVars(vars, mask16) {
        const clean = vars.slice(0, 4);
        const k = clean.length;
        const allInABCD = clean.every(v => v in VAR_SHIFTS);
        const numRows = 1 << k;
        let truth = 0;
        for (let idx = 0; idx < numRows; idx++) {
            let r16 = 0;
            for (let j = 0; j < k; j++) {
                const bit = (idx >> (k - 1 - j)) & 1;
                const shift = allInABCD ? VAR_SHIFTS[clean[j]] : (3 - j);
                if (bit) r16 |= (1 << shift);
            }
            if ((mask16 >> r16) & 1) {
                truth |= (1 << idx);
            }
        }
        return truth;
    }

    // Cache the 3^k cube structures per variable count k (k = 0..4)
    const CUBE_CACHE = new Map();

    function getCubesForCount(k) {
        if (CUBE_CACHE.has(k)) return CUBE_CACHE.get(k);
        const numRows = 1 << k;
        const total = Math.pow(3, k);
        const cubes = [];

        for (let code = 0; code < total; code++) {
            const digits = [];
            let temp = code;
            for (let j = k - 1; j >= 0; j--) {
                digits[j] = temp % 3;
                temp = Math.floor(temp / 3);
            }

            let cMask = 0;
            const minterms = [];
            for (let idx = 0; idx < numRows; idx++) {
                let match = true;
                for (let j = 0; j < k; j++) {
                    if (digits[j] === 2) continue;
                    const bit = (idx >> (k - 1 - j)) & 1;
                    if (bit !== digits[j]) {
                        match = false;
                        break;
                    }
                }
                if (match) {
                    cMask |= (1 << idx);
                    minterms.push(idx);
                }
            }

            let literalCount = 0;
            let key = '';
            for (let j = 0; j < k; j++) {
                key += digits[j] === 2 ? '-' : String(digits[j]);
                if (digits[j] !== 2) literalCount++;
            }

            cubes.push({
                digits,
                key,
                cMask,
                minterms,
                literalCount
            });
        }

        CUBE_CACHE.set(k, cubes);
        return cubes;
    }

    function materializeCube(cube, vars) {
        const literals = [];
        for (let j = 0; j < vars.length; j++) {
            if (cube.digits[j] === 1) {
                literals.push({ var: vars[j], negated: false });
            } else if (cube.digits[j] === 0) {
                literals.push({ var: vars[j], negated: true });
            }
        }
        return {
            key: cube.key,
            cMask: cube.cMask,
            cMaskBig: cube.cMaskBig !== undefined ? cube.cMaskBig : BigInt(cube.cMask >>> 0),
            minterms: [...cube.minterms],
            literalCount: cube.literalCount,
            literals
        };
    }

    function computeTwoLevelCost(terms) {
        if (!terms || !terms.length) {
            return { terms: 0, literals: 0, gates: 0, transistors: 0 };
        }
        if (terms.length === 1 && terms[0].literals.length === 1) {
            const neg = terms[0].literals[0].negated;
            return {
                terms: 1,
                literals: 1,
                gates: neg ? 1 : 0,
                transistors: neg ? 2 : 0
            };
        }

        const negVars = new Set();
        let literals = 0;
        let termGates = 0;
        let transistors = 0;

        for (const t of terms) {
            literals += t.literals.length;
            for (const l of t.literals) {
                if (l.negated) negVars.add(l.var);
            }
            if (t.literals.length >= 2) {
                termGates++;
                transistors += 2 * t.literals.length + 2;
            }
        }

        const notGates = negVars.size;
        transistors += notGates * 2;

        let combineGates = 0;
        if (terms.length >= 2 && terms.length <= 4) {
            combineGates = 1;
            transistors += 2 * terms.length + 2;
        } else if (terms.length > 4) {
            const chunks = Math.ceil(terms.length / 4);
            combineGates = chunks + 1;
            transistors += chunks * 10 + (2 * chunks + 2);
        }

        return {
            terms: terms.length,
            literals,
            gates: notGates + termGates + combineGates,
            transistors
        };
    }

    // -------------------------------------------------------------------------
    // Bitmask Quine-McCluskey + Column/Row Dominance + Petrick's Method (1..12+ vars)
    // -------------------------------------------------------------------------

    function cubeKeyFromValUnk(val, unk, k) {
        let key = '';
        for (let j = 0; j < k; j++) {
            const shift = k - 1 - j;
            if ((unk >>> shift) & 1) key += '-';
            else key += String((val >>> shift) & 1);
        }
        return key;
    }

    function buildQmcInputs(opts) {
        const vars = [...(opts.vars || [])];
        const k = vars.length;
        const numRows = 1 << k;
        const mode = opts.mode === 'pos' ? 'pos' : 'sop';

        const reqSet = new Set();
        const dcSet = new Set();

        if (opts.truthBits != null) {
            const tb = opts.truthBits;
            for (let idx = 0; idx < numRows; idx++) {
                const raw = typeof tb === 'string' ? tb[idx] : tb[idx];
                if (raw === '-' || raw === 'x' || raw === 'X') {
                    dcSet.add(idx);
                } else {
                    const bit = Number(raw) ? 1 : 0;
                    if ((mode === 'sop' && bit === 1) || (mode === 'pos' && bit === 0)) {
                        reqSet.add(idx);
                    }
                }
            }
        } else {
            if (Array.isArray(opts.dontCares) || opts.dontCares instanceof Set) {
                for (const d of opts.dontCares) {
                    if (d >= 0 && d < numRows) dcSet.add(d | 0);
                }
            } else if (opts.dontCareMask != null) {
                const dcBig = BigInt(opts.dontCareMask);
                for (let idx = 0; idx < numRows; idx++) {
                    if ((dcBig >> BigInt(idx)) & 1n) dcSet.add(idx);
                }
            }

            if (mode === 'pos' && (Array.isArray(opts.maxterms) || opts.maxterms instanceof Set)) {
                for (const m of opts.maxterms) {
                    if (m >= 0 && m < numRows && !dcSet.has(m | 0)) reqSet.add(m | 0);
                }
            } else if (mode === 'sop' && (Array.isArray(opts.minterms) || opts.minterms instanceof Set)) {
                for (const m of opts.minterms) {
                    if (m >= 0 && m < numRows && !dcSet.has(m | 0)) reqSet.add(m | 0);
                }
            } else if (mode === 'pos' && (Array.isArray(opts.minterms) || opts.minterms instanceof Set)) {
                const mSet = new Set(opts.minterms);
                for (let idx = 0; idx < numRows; idx++) {
                    if (!mSet.has(idx) && !dcSet.has(idx)) reqSet.add(idx);
                }
            } else if (mode === 'sop' && (Array.isArray(opts.maxterms) || opts.maxterms instanceof Set)) {
                const zSet = new Set(opts.maxterms);
                for (let idx = 0; idx < numRows; idx++) {
                    if (!zSet.has(idx) && !dcSet.has(idx)) reqSet.add(idx);
                }
            } else if (opts.truthMask != null) {
                const tBig = BigInt(opts.truthMask);
                for (let idx = 0; idx < numRows; idx++) {
                    if (dcSet.has(idx)) continue;
                    const bit = Number((tBig >> BigInt(idx)) & 1n);
                    if ((mode === 'sop' && bit === 1) || (mode === 'pos' && bit === 0)) {
                        reqSet.add(idx);
                    }
                }
            }
        }

        return { vars, k, numRows, mode, reqSet, dcSet };
    }

    function materializeQmcCube(val, unk, vars, numRows, mode) {
        const k = vars.length;
        const digits = new Array(k);
        const literals = [];
        let literalCount = 0;
        for (let j = 0; j < k; j++) {
            const shift = k - 1 - j;
            if ((unk >>> shift) & 1) {
                digits[j] = 2;
            } else {
                const b = (val >>> shift) & 1;
                digits[j] = b;
                literalCount++;
                // In SOP: 1 -> positive, 0 -> negated. In POS: 0 -> positive, 1 -> negated.
                const negated = mode === 'pos' ? (b === 1) : (b === 0);
                literals.push({ var: vars[j], negated });
            }
        }
        const key = cubeKeyFromValUnk(val, unk, k);
        let cMaskBig = 0n;
        const covered = [];
        if (numRows <= 4096) {
            // Enumerate covered rows by iterating over dash positions
            const dashShifts = [];
            for (let s = 0; s < k; s++) {
                if ((unk >>> s) & 1) dashShifts.push(s);
            }
            const totalComb = 1 << dashShifts.length;
            for (let c = 0; c < totalComb; c++) {
                let row = val;
                for (let b = 0; b < dashShifts.length; b++) {
                    if ((c >> b) & 1) row |= (1 << dashShifts[b]);
                }
                covered.push(row);
                cMaskBig |= (1n << BigInt(row));
            }
            covered.sort((a, b) => a - b);
        }
        const cMask = numRows <= 30 ? Number(cMaskBig) : 0;
        const item = {
            key,
            val,
            unk,
            digits,
            cMask,
            cMaskBig,
            literalCount,
            literals
        };
        if (mode === 'pos') {
            item.maxterms = covered;
        } else {
            item.minterms = covered;
        }
        return item;
    }

    function solvePetrickOrBranchAndBound(activeIndices, piList, colLists, k) {
        // Build BigInt masks over active PIs for Petrick expansion
        if (colLists.length === 0) return [];

        // Check if Petrick's Method stays bounded; fallback to branch-and-bound if cyclic core is huge
        let products = [{ pis: [], mask: 0n, literals: 0 }];
        let petrickAborted = false;

        for (let ci = 0; ci < colLists.length; ci++) {
            const choices = colLists[ci];
            const nextMap = new Map();

            for (let pi = 0; pi < products.length; pi++) {
                const prod = products[pi];
                // Fast check if prod already covers this column
                let already = false;
                for (let j = 0; j < choices.length; j++) {
                    if ((prod.mask >> BigInt(choices[j])) & 1n) {
                        already = true;
                        break;
                    }
                }
                if (already) {
                    if (!nextMap.has(prod.mask)) nextMap.set(prod.mask, prod);
                    continue;
                }
                for (let j = 0; j < choices.length; j++) {
                    const pIdx = choices[j];
                    const nMask = prod.mask | (1n << BigInt(pIdx));
                    if (!nextMap.has(nMask)) {
                        nextMap.set(nMask, {
                            pis: [...prod.pis, pIdx],
                            mask: nMask,
                            literals: prod.literals + piList[pIdx].literalCount
                        });
                    }
                }
                if (nextMap.size > 1024) {
                    petrickAborted = true;
                    break;
                }
            }
            if (petrickAborted) break;

            // Absorption: remove supersets (X + X*Y = X)
            const arr = Array.from(nextMap.values());
            arr.sort((a, b) => (a.pis.length - b.pis.length) || (a.literals - b.literals));
            const kept = [];
            for (let i = 0; i < arr.length; i++) {
                const cand = arr[i];
                let absorbed = false;
                for (let j = 0; j < kept.length; j++) {
                    if ((cand.mask & kept[j].mask) === kept[j].mask) {
                        absorbed = true;
                        break;
                    }
                }
                if (!absorbed) kept.push(cand);
                if (kept.length >= 256) break;
            }
            products = kept;
        }

        if (!petrickAborted && products.length > 0) {
            products.sort((a, b) =>
                (a.pis.length - b.pis.length) ||
                (a.literals - b.literals)
            );
            return products[0].pis;
        }

        // Branch-and-bound fallback over remaining columns
        const cands = activeIndices.slice().sort((a, b) =>
            (piList[a].literalCount - piList[b].literalCount) ||
            piList[a].key.localeCompare(piList[b].key)
        );
        const n = cands.length;
        let neededMask = 0n;
        for (let ci = 0; ci < colLists.length; ci++) neededMask |= (1n << BigInt(ci));

        const candColMasks = new Array(n).fill(0n);
        for (let ci = 0; ci < colLists.length; ci++) {
            const cBit = 1n << BigInt(ci);
            for (const pIdx of colLists[ci]) {
                const pos = cands.indexOf(pIdx);
                if (pos >= 0) candColMasks[pos] |= cBit;
            }
        }
        const suffixUnion = new Array(n + 1).fill(0n);
        for (let i = n - 1; i >= 0; i--) {
            suffixUnion[i] = suffixUnion[i + 1] | candColMasks[i];
        }

        let bestPick = cands;
        let bestTerms = n + 1;
        let bestLiterals = Infinity;

        function search(idx, needed, pick, lits) {
            if (needed === 0n) {
                if (pick.length < bestTerms || (pick.length === bestTerms && lits < bestLiterals)) {
                    bestTerms = pick.length;
                    bestLiterals = lits;
                    bestPick = pick.slice();
                }
                return;
            }
            if (idx >= n) return;
            if (pick.length >= bestTerms && (pick.length > bestTerms || lits >= bestLiterals)) return;
            if ((needed & suffixUnion[idx]) !== needed) return;

            const pIdx = cands[idx];
            const cm = candColMasks[idx];
            if ((cm & needed) !== 0n) {
                pick.push(pIdx);
                search(idx + 1, needed & ~cm, pick, lits + piList[pIdx].literalCount);
                pick.pop();
            }
            search(idx + 1, needed, pick, lits);
        }

        search(0, neededMask, [], 0);
        return bestPick;
    }

    function runQmcCover(vars, k, numRows, mode, reqSet, dcSet, primeRawList) {
        const reqList = Array.from(reqSet).sort((a, b) => a - b);
        const piList = [];
        for (const p of primeRawList) {
            const mat = materializeQmcCube(p.val, p.unk, vars, numRows, mode);
            let coverMask = 0n;
            let coverCount = 0;
            for (let ci = 0; ci < reqList.length; ci++) {
                const r = reqList[ci];
                if (((r ^ p.val) & ~p.unk) === 0) {
                    coverMask |= (1n << BigInt(ci));
                    coverCount++;
                }
            }
            if (coverCount > 0) {
                piList.push({ ...mat, coverMask, coverCount });
            }
        }

        piList.sort((a, b) => (a.literalCount - b.literalCount) || a.key.localeCompare(b.key));

        let uncoveredMask = 0n;
        for (let ci = 0; ci < reqList.length; ci++) {
            uncoveredMask |= (1n << BigInt(ci));
        }

        let activePis = piList.map((_, idx) => idx);
        let activeCols = reqList.map((_, ci) => ci);
        const essentialIdxSet = new Set();
        const chosenIndices = [];

        let changed = true;
        let firstPass = true;
        while (uncoveredMask !== 0n && changed) {
            changed = false;

            // 1. Essential Prime Implicants (columns covered by exactly 1 active PI)
            const colsToKeep = [];
            for (let i = 0; i < activeCols.length; i++) {
                const ci = activeCols[i];
                if (!((uncoveredMask >> BigInt(ci)) & 1n)) continue;
                const covering = [];
                for (let j = 0; j < activePis.length; j++) {
                    const pIdx = activePis[j];
                    if ((piList[pIdx].coverMask >> BigInt(ci)) & 1n) {
                        covering.push(pIdx);
                        if (covering.length > 1) break;
                    }
                }
                if (covering.length === 1) {
                    const epIdx = covering[0];
                    if (firstPass) essentialIdxSet.add(epIdx);
                    chosenIndices.push(epIdx);
                    uncoveredMask &= ~piList[epIdx].coverMask;
                    activePis = activePis.filter(idx => idx !== epIdx);
                    changed = true;
                } else {
                    colsToKeep.push(ci);
                }
            }
            firstPass = false;

            if (uncoveredMask === 0n) break;

            // Refresh remaining coverage masks
            const nextPis = [];
            for (let j = 0; j < activePis.length; j++) {
                const pIdx = activePis[j];
                piList[pIdx].remMask = piList[pIdx].coverMask & uncoveredMask;
                if (piList[pIdx].remMask !== 0n) nextPis.push(pIdx);
            }
            activePis = nextPis;

            // 2. Row Dominance: remove PI B if A covers >= B with <= literals
            const keptPis = [];
            const droppedPis = new Set();
            for (let a = 0; a < activePis.length; a++) {
                const idxA = activePis[a];
                if (droppedPis.has(idxA)) continue;
                for (let b = 0; b < activePis.length; b++) {
                    if (a === b) continue;
                    const idxB = activePis[b];
                    if (droppedPis.has(idxB)) continue;
                    const mA = piList[idxA].remMask;
                    const mB = piList[idxB].remMask;
                    if ((mB & mA) === mB && piList[idxA].literalCount <= piList[idxB].literalCount) {
                        if (mA !== mB || piList[idxA].literalCount < piList[idxB].literalCount || idxA < idxB) {
                            droppedPis.add(idxB);
                            changed = true;
                        }
                    }
                }
            }
            for (const pIdx of activePis) {
                if (!droppedPis.has(pIdx)) keptPis.push(pIdx);
            }
            activePis = keptPis;

            // 3. Column Dominance: if col c2's covering PI set is subset of col c1's covering PI set, drop c1
            const colPiMasks = new Map();
            const remainingCols = [];
            for (let i = 0; i < colsToKeep.length; i++) {
                const ci = colsToKeep[i];
                if (!((uncoveredMask >> BigInt(ci)) & 1n)) continue;
                let pm = 0n;
                for (let j = 0; j < activePis.length; j++) {
                    const pIdx = activePis[j];
                    if ((piList[pIdx].remMask >> BigInt(ci)) & 1n) {
                        pm |= (1n << BigInt(pIdx));
                    }
                }
                colPiMasks.set(ci, pm);
                remainingCols.push(ci);
            }

            const droppedCols = new Set();
            for (let i = 0; i < remainingCols.length; i++) {
                const c1 = remainingCols[i];
                if (droppedCols.has(c1)) continue;
                const s1 = colPiMasks.get(c1);
                for (let j = 0; j < remainingCols.length; j++) {
                    if (i === j) continue;
                    const c2 = remainingCols[j];
                    if (droppedCols.has(c2)) continue;
                    const s2 = colPiMasks.get(c2);
                    if ((s2 & s1) === s2 && (s1 !== s2 || c2 < c1)) {
                        droppedCols.add(c1);
                        uncoveredMask &= ~(1n << BigInt(c1));
                        changed = true;
                        break;
                    }
                }
            }
            activeCols = remainingCols.filter(c => !droppedCols.has(c));
        }

        // 4. Cyclic core: Petrick's Method
        if (uncoveredMask !== 0n && activeCols.length > 0) {
            const colLists = [];
            for (let i = 0; i < activeCols.length; i++) {
                const ci = activeCols[i];
                if (!((uncoveredMask >> BigInt(ci)) & 1n)) continue;
                const list = [];
                for (let j = 0; j < activePis.length; j++) {
                    const pIdx = activePis[j];
                    if ((piList[pIdx].coverMask >> BigInt(ci)) & 1n) list.push(pIdx);
                }
                if (list.length > 0) colLists.push(list);
            }
            const petrickPicks = solvePetrickOrBranchAndBound(activePis, piList, colLists, k);
            for (const pIdx of petrickPicks) chosenIndices.push(pIdx);
        }

        const uniqueChosen = Array.from(new Set(chosenIndices)).map(idx => piList[idx]);
        uniqueChosen.sort((a, b) => (a.literalCount - b.literalCount) || a.key.localeCompare(b.key));

        const terms = uniqueChosen.map(p => ({
            key: p.key,
            cMask: p.cMask,
            cMaskBig: p.cMaskBig,
            ...(mode === 'pos' ? { maxterms: p.maxterms || [] } : { minterms: p.minterms || [] }),
            literalCount: p.literalCount,
            literals: p.literals
        }));

        const primeImplicants = piList.map((p, idx) => ({
            key: p.key,
            cMask: p.cMask,
            cMaskBig: p.cMaskBig,
            ...(mode === 'pos' ? { maxterms: p.maxterms || [] } : { minterms: p.minterms || [] }),
            literalCount: p.literalCount,
            literals: p.literals,
            essential: essentialIdxSet.has(idx)
        }));

        const resultObj = {
            constant: null,
            primeImplicants,
            essentialKeys: Array.from(essentialIdxSet).map(idx => piList[idx].key),
            cost: computeTwoLevelCost(terms)
        };
        if (mode === 'pos') {
            resultObj.clauses = terms;
        } else {
            resultObj.terms = terms;
        }
        return resultObj;
    }

    function minimizeQmcPetrick(opts = {}) {
        const { vars, k, numRows, mode, reqSet, dcSet } = buildQmcInputs(opts);

        if (reqSet.size === 0) {
            const constant = mode === 'pos' ? 1 : 0;
            return {
                constant,
                ...(mode === 'pos' ? { clauses: [] } : { terms: [] }),
                primeImplicants: [],
                essentialKeys: [],
                cost: { terms: 0, literals: 0, gates: 0, transistors: 0 }
            };
        }
        if (reqSet.size + dcSet.size === numRows) {
            const constant = mode === 'pos' ? 0 : 1;
            return {
                constant,
                ...(mode === 'pos' ? { clauses: [] } : { terms: [] }),
                primeImplicants: [],
                essentialKeys: [],
                cost: { terms: 0, literals: 0, gates: 0, transistors: 0 }
            };
        }

        // Group initial minterms/don't-cares by number of 1s
        let buckets = new Map();
        const addBucket = (map, ones, item) => {
            let b = map.get(ones);
            if (!b) {
                b = new Map();
                map.set(ones, b);
            }
            const key = `${item.val}:${item.unk}`;
            const existing = b.get(key);
            if (existing) {
                existing.isDc = existing.isDc && item.isDc;
            } else {
                b.set(key, item);
            }
        };

        for (const r of reqSet) {
            addBucket(buckets, popcount32(r), { val: r, unk: 0, isDc: false, merged: false });
        }
        for (const r of dcSet) {
            addBucket(buckets, popcount32(r), { val: r, unk: 0, isDc: true, merged: false });
        }

        const primeRawList = [];
        while (buckets.size > 0) {
            const nextBuckets = new Map();
            const keys = Array.from(buckets.keys()).sort((a, b) => a - b);

            for (let i = 0; i < keys.length; i++) {
                const ones = keys[i];
                const b1 = buckets.get(ones);
                const b2 = buckets.get(ones + 1);
                if (!b2) continue;

                for (const c1 of b1.values()) {
                    for (const c2 of b2.values()) {
                        if (c1.unk !== c2.unk) continue;
                        const diff = (c1.val ^ c2.val) >>> 0;
                        if (diff !== 0 && (diff & (diff - 1)) === 0) {
                            c1.merged = true;
                            c2.merged = true;
                            addBucket(nextBuckets, ones, {
                                val: c1.val & ~diff,
                                unk: c1.unk | diff,
                                isDc: c1.isDc && c2.isDc,
                                merged: false
                            });
                        }
                    }
                }
            }

            for (const b of buckets.values()) {
                for (const c of b.values()) {
                    if (!c.merged && !c.isDc) {
                        primeRawList.push(c);
                    }
                }
            }
            buckets = nextBuckets;
        }

        return runQmcCover(vars, k, numRows, mode, reqSet, dcSet, primeRawList);
    }

    async function minimizeQmcPetrickAsync(opts = {}) {
        const { vars, k, numRows, mode, reqSet, dcSet } = buildQmcInputs(opts);
        if (reqSet.size === 0 || reqSet.size + dcSet.size === numRows) {
            return minimizeQmcPetrick(opts);
        }

        let buckets = new Map();
        const addBucket = (map, ones, item) => {
            let b = map.get(ones);
            if (!b) { b = new Map(); map.set(ones, b); }
            const key = `${item.val}:${item.unk}`;
            const existing = b.get(key);
            if (existing) existing.isDc = existing.isDc && item.isDc;
            else b.set(key, item);
        };
        for (const r of reqSet) addBucket(buckets, popcount32(r), { val: r, unk: 0, isDc: false, merged: false });
        for (const r of dcSet) addBucket(buckets, popcount32(r), { val: r, unk: 0, isDc: true, merged: false });

        const primeRawList = [];
        while (buckets.size > 0) {
            const nextBuckets = new Map();
            const keys = Array.from(buckets.keys()).sort((a, b) => a - b);
            for (let i = 0; i < keys.length; i++) {
                const ones = keys[i];
                const b1 = buckets.get(ones);
                const b2 = buckets.get(ones + 1);
                if (!b2) continue;
                for (const c1 of b1.values()) {
                    for (const c2 of b2.values()) {
                        if (c1.unk !== c2.unk) continue;
                        const diff = (c1.val ^ c2.val) >>> 0;
                        if (diff !== 0 && (diff & (diff - 1)) === 0) {
                            c1.merged = true;
                            c2.merged = true;
                            addBucket(nextBuckets, ones, {
                                val: c1.val & ~diff,
                                unk: c1.unk | diff,
                                isDc: c1.isDc && c2.isDc,
                                merged: false
                            });
                        }
                    }
                }
            }
            for (const b of buckets.values()) {
                for (const c of b.values()) {
                    if (!c.merged && !c.isDc) primeRawList.push(c);
                }
            }
            buckets = nextBuckets;
            if (k > 6) {
                await new Promise(resolve => setTimeout(resolve, 0));
            }
        }
        return runQmcCover(vars, k, numRows, mode, reqSet, dcSet, primeRawList);
    }

    function solveExactSop(vars, truth, dontCareMask = 0) {
        const k = vars.length;
        if (k > 4 || dontCareMask !== 0 && dontCareMask !== 0n) {
            return minimizeQmcPetrick({
                vars,
                truthMask: truth,
                dontCareMask,
                mode: 'sop'
            });
        }
        const numRows = 1 << k;
        const fullMask = (1 << numRows) - 1;
        const cleanTruth = Number(truth) & fullMask;

        if (cleanTruth === 0) {
            return {
                constant: 0,
                terms: [],
                primeImplicants: [],
                essentialKeys: [],
                cost: { terms: 0, literals: 0, gates: 0, transistors: 0 }
            };
        }
        if (cleanTruth === fullMask) {
            return {
                constant: 1,
                terms: [],
                primeImplicants: [],
                essentialKeys: [],
                cost: { terms: 0, literals: 0, gates: 0, transistors: 0 }
            };
        }

        const baseCubes = getCubesForCount(k);
        const notTruth = (~cleanTruth) & fullMask;

        const implicants = baseCubes.filter(c => c.cMask !== 0 && (c.cMask & notTruth) === 0);
        const primeCubes = implicants.filter(c => !implicants.some(
            other => other !== c && other.literalCount < c.literalCount && (c.cMask & ~other.cMask) === 0
        ));
        primeCubes.sort((a, b) => (a.literalCount - b.literalCount) || a.key.localeCompare(b.key));

        const essentialSet = new Set();
        let coveredMask = 0;

        for (let m = 0; m < numRows; m++) {
            if (!((cleanTruth >> m) & 1)) continue;
            const covering = primeCubes.filter(pi => (pi.cMask >> m) & 1);
            if (covering.length === 1) {
                essentialSet.add(covering[0]);
            }
        }

        const chosen = [...essentialSet];
        for (const pi of chosen) coveredMask |= pi.cMask;

        const remainingTruth = cleanTruth & ~coveredMask;

        if (remainingTruth !== 0) {
            const candidates = primeCubes.filter(
                pi => !essentialSet.has(pi) && (pi.cMask & remainingTruth) !== 0
            );
            const n = candidates.length;
            const suffixUnion = new Array(n + 1).fill(0);
            for (let i = n - 1; i >= 0; i--) {
                suffixUnion[i] = suffixUnion[i + 1] | candidates[i].cMask;
            }

            let bestPick = candidates;
            let bestTerms = n + 1;
            let bestLiterals = Infinity;

            function search(idx, needed, currentPick, currentLiterals) {
                if (needed === 0) {
                    if (
                        currentPick.length < bestTerms ||
                        (currentPick.length === bestTerms && currentLiterals < bestLiterals)
                    ) {
                        bestTerms = currentPick.length;
                        bestLiterals = currentLiterals;
                        bestPick = [...currentPick];
                    }
                    return;
                }
                if (idx >= n) return;
                if (currentPick.length > bestTerms) return;
                if (currentPick.length === bestTerms && currentLiterals >= bestLiterals) return;
                if ((needed & suffixUnion[idx]) !== needed) return;

                const cand = candidates[idx];
                if ((cand.cMask & needed) !== 0) {
                    currentPick.push(cand);
                    search(idx + 1, needed & ~cand.cMask, currentPick, currentLiterals + cand.literalCount);
                    currentPick.pop();
                }
                search(idx + 1, needed, currentPick, currentLiterals);
            }

            search(0, remainingTruth, [], 0);
            chosen.push(...bestPick);
        }

        chosen.sort((a, b) => (a.literalCount - b.literalCount) || a.key.localeCompare(b.key));

        const terms = chosen.map(c => materializeCube(c, vars));
        const primeImplicants = primeCubes.map(c => ({
            ...materializeCube(c, vars),
            essential: essentialSet.has(c)
        }));

        return {
            constant: null,
            terms,
            primeImplicants,
            essentialKeys: [...essentialSet].map(c => c.key),
            cost: computeTwoLevelCost(terms)
        };
    }

    function solveExactPos(vars, truth, dontCareMask = 0) {
        const k = vars.length;
        if (k > 4 || (dontCareMask !== 0 && dontCareMask !== 0n)) {
            return minimizeQmcPetrick({
                vars,
                truthMask: truth,
                dontCareMask,
                mode: 'pos'
            });
        }
        const numRows = 1 << k;
        const fullMask = (1 << numRows) - 1;
        const cleanTruth = Number(truth) & fullMask;

        if (cleanTruth === 0) {
            return {
                constant: 0,
                clauses: [],
                cost: { terms: 0, literals: 0, gates: 0, transistors: 0 }
            };
        }
        if (cleanTruth === fullMask) {
            return {
                constant: 1,
                clauses: [],
                cost: { terms: 0, literals: 0, gates: 0, transistors: 0 }
            };
        }

        const invTruth = (~cleanTruth) & fullMask;
        const invSop = solveExactSop(vars, invTruth);
        const clauses = invSop.terms.map(t => ({
            key: t.key,
            cMask: t.cMask,
            cMaskBig: t.cMaskBig,
            maxterms: [...t.minterms],
            literalCount: t.literalCount,
            literals: t.literals.map(l => ({
                var: l.var,
                negated: !l.negated
            }))
        }));

        return {
            constant: null,
            clauses,
            cost: computeTwoLevelCost(clauses)
        };
    }

    function readTruthBit(source, index) {
        if (source == null) return 0;
        if (typeof source === 'bigint') {
            return Number((source >> BigInt(index)) & 1n);
        }
        if (typeof source === 'number') {
            if (index < 31) return (source >> index) & 1;
            return Number((BigInt(source >>> 0) >> BigInt(index)) & 1n);
        }
        if (typeof source === 'string' || Array.isArray(source)) {
            const v = source[index];
            if (v === '-' || v === 'x' || v === 'X') return '-';
            return Number(v) ? 1 : 0;
        }
        return 0;
    }

    function isDontCareIndex(dontCareMask, index) {
        if (!dontCareMask) return false;
        if (dontCareMask instanceof Set) return dontCareMask.has(index);
        if (Array.isArray(dontCareMask)) return dontCareMask.includes(index);
        if (typeof dontCareMask === 'bigint') return ((dontCareMask >> BigInt(index)) & 1n) === 1n;
        if (typeof dontCareMask === 'number') {
            if (index < 31) return Boolean((dontCareMask >> index) & 1);
            return ((BigInt(dontCareMask >>> 0) >> BigInt(index)) & 1n) === 1n;
        }
        return false;
    }

    function circularRuns(indices, totalLen) {
        if (!indices.length) return [];
        if (indices.length === totalLen) {
            return [{ start: 0, span: totalLen, wraps: false }];
        }
        const has = new Array(totalLen).fill(false);
        for (const idx of indices) has[idx] = true;
        const runs = [];
        let i = 0;
        while (i < totalLen) {
            if (!has[i]) { i++; continue; }
            const start = i;
            while (i < totalLen && has[i]) i++;
            runs.push({ start, span: i - start, wraps: false });
        }
        if (runs.length > 1 && has[0] && has[totalLen - 1]) {
            const first = runs.shift();
            const last = runs[runs.length - 1];
            last.span += first.span;
            last.wraps = true;
        }
        return runs;
    }

    function termMatchesMinterm(term, minterm) {
        if (term.cMaskBig !== undefined) {
            return ((term.cMaskBig >> BigInt(minterm)) & 1n) === 1n;
        }
        if (term.cMask !== undefined && minterm < 31) {
            return Boolean((term.cMask >> minterm) & 1);
        }
        if (Array.isArray(term.minterms)) {
            return term.minterms.includes(minterm);
        }
        return false;
    }

    function buildKMap(vars, truth, sopTerms = [], dontCareMask = 0) {
        const k = vars.length;
        const GRAY_2 = [0, 1, 3, 2];
        const GRAY_3 = [0, 1, 3, 2, 6, 7, 5, 4];
        const LABELS_2 = ['00', '01', '11', '10'];
        const LABELS_3 = ['000', '001', '011', '010', '110', '111', '101', '100'];

        let rowVars = [];
        let colVars = [];
        let rowCodes = [0];
        let colCodes = [0];
        let rowLabels = [''];
        let colLabels = [''];

        if (k === 1) {
            rowVars = [];
            colVars = [vars[0]];
            rowCodes = [0];
            colCodes = [0, 1];
            rowLabels = [''];
            colLabels = ['0', '1'];
        } else if (k === 2) {
            rowVars = [vars[0]];
            colVars = [vars[1]];
            rowCodes = [0, 1];
            colCodes = [0, 1];
            rowLabels = ['0', '1'];
            colLabels = ['0', '1'];
        } else if (k === 3) {
            rowVars = [vars[0]];
            colVars = [vars[1], vars[2]];
            rowCodes = [0, 1];
            colCodes = GRAY_2;
            rowLabels = ['0', '1'];
            colLabels = LABELS_2;
        } else if (k === 4) {
            rowVars = [vars[0], vars[1]];
            colVars = [vars[2], vars[3]];
            rowCodes = GRAY_2;
            colCodes = GRAY_2;
            rowLabels = LABELS_2;
            colLabels = LABELS_2;
        } else if (k === 5) {
            rowVars = [vars[0], vars[1]];
            colVars = [vars[2], vars[3], vars[4]];
            rowCodes = GRAY_2;
            colCodes = GRAY_3;
            rowLabels = LABELS_2;
            colLabels = LABELS_3;
        } else if (k >= 6) {
            const useVars = vars.slice(0, 6);
            rowVars = [useVars[0], useVars[1], useVars[2]];
            colVars = [useVars[3], useVars[4], useVars[5]];
            rowCodes = GRAY_3;
            colCodes = GRAY_3;
            rowLabels = LABELS_3;
            colLabels = LABELS_3;
        }

        const colShift = colVars.length;
        const cells = [];

        for (let r = 0; r < rowCodes.length; r++) {
            const row = [];
            for (let c = 0; c < colCodes.length; c++) {
                const minterm = (rowCodes[r] << colShift) | colCodes[c];
                const rawVal = readTruthBit(truth, minterm);
                const value = isDontCareIndex(dontCareMask, minterm) ? '-' : rawVal;
                const groups = [];
                sopTerms.forEach((term, gIdx) => {
                    if (termMatchesMinterm(term, minterm)) groups.push(gIdx);
                });
                row.push({
                    row: r,
                    col: c,
                    minterm,
                    value,
                    groups
                });
            }
            cells.push(row);
        }

        // Compute wrap-around loop bounding boxes for graphical K-Map overlays
        const R = rowCodes.length;
        const C = colCodes.length;
        const loopBoxes = [];
        sopTerms.forEach((term, gIdx) => {
            const matchingRows = new Set();
            const matchingCols = new Set();
            const matchedCells = [];
            for (let r = 0; r < R; r++) {
                for (let c = 0; c < C; c++) {
                    if (cells[r][c].groups.includes(gIdx)) {
                        matchingRows.add(r);
                        matchingCols.add(c);
                        matchedCells.push({ row: r, col: c });
                    }
                }
            }
            const rRuns = circularRuns(Array.from(matchingRows).sort((a, b) => a - b), R);
            const cRuns = circularRuns(Array.from(matchingCols).sort((a, b) => a - b), C);
            for (const rr of rRuns) {
                for (const cr of cRuns) {
                    loopBoxes.push({
                        termIndex: gIdx,
                        key: term.key || '',
                        rowStart: rr.start,
                        rowSpan: rr.span,
                        colStart: cr.start,
                        colSpan: cr.span,
                        wrapsV: rr.wraps,
                        wrapsH: cr.wraps,
                        cells: matchedCells
                    });
                }
            }
        });

        return {
            vars: vars.slice(0, 6),
            rowVars,
            colVars,
            rowLabels,
            colLabels,
            cells,
            loopBoxes
        };
    }

    function simplify(arg1 = {}, arg2 = [], arg3 = 'compact') {
        const opts = (typeof arg1 === 'number')
            ? { mask16: arg1, vars: Array.isArray(arg2) ? arg2 : [], style: arg3 }
            : (arg1 || {});
        const {
            vars = [],
            mask16 = 0,
            truthMask = null,
            truthBits = null,
            minterms: optMinterms = null,
            maxterms: optMaxterms = null,
            dontCares: optDontCares = null,
            dontCareMask = 0,
            style = 'compact'
        } = opts;

        const hasFullData = truthBits != null || optMinterms != null || optDontCares != null || optMaxterms != null || (dontCareMask !== 0 && dontCareMask !== 0n) || truthMask != null;

        // Backward-compatibility invariant (test 4.4):
        // When simplify(mask16, vars) or simplify({ vars, mask16 }) is called WITHOUT truthBits/minterms/dontCares/truthMask,
        // project onto vars.slice(0, 4).
        if (!hasFullData) {
            const cleanVars = [...vars].slice(0, 4);
            const k = cleanVars.length;
            const numRows = 1 << k;
            const fullMask = (1 << numRows) - 1;
            const truth = projectMaskToVars(cleanVars, mask16);

            const minterms = [];
            const maxterms = [];
            for (let idx = 0; idx < numRows; idx++) {
                if ((truth >> idx) & 1) minterms.push(idx);
                else maxterms.push(idx);
            }

            const sop = solveExactSop(cleanVars, truth);
            const pos = solveExactPos(cleanVars, truth);
            const kmap = buildKMap(cleanVars, truth, sop.terms);

            const formatSop = L.formatSopTerms
                ? s => L.formatSopTerms(sop.terms, sop.constant, s || style)
                : () => '';
            const formatPos = L.formatPosClauses
                ? s => L.formatPosClauses(pos.clauses, pos.constant, s || style)
                : () => '';

            return {
                vars: cleanVars,
                truth,
                mask16,
                minterms,
                maxterms,
                sop: {
                    ...sop,
                    expression: formatSop(style),
                    format: formatSop
                },
                pos: {
                    ...pos,
                    expression: formatPos(style),
                    format: formatPos
                },
                kmap
            };
        }

        // Extended path: 1..12 variables with QMC + Petrick + Don't-Cares
        const cleanVars = truthMask != null && !truthBits && !optMinterms && !optDontCares && vars.length > 4 && typeof truthMask === 'number' && truthMask <= 0xFFFF && opts.allowExtendedVars !== true
            ? [...vars].slice(0, 4)
            : [...vars];

        const qmcInput = buildQmcInputs({
            vars: cleanVars,
            truthMask,
            truthBits,
            minterms: optMinterms,
            maxterms: optMaxterms,
            dontCares: optDontCares,
            dontCareMask,
            mode: 'sop'
        });

        const k = cleanVars.length;
        const numRows = 1 << k;
        const sop = minimizeQmcPetrick({ ...opts, vars: cleanVars, mode: 'sop' });
        const pos = minimizeQmcPetrick({ ...opts, vars: cleanVars, mode: 'pos' });

        const minterms = Array.from(qmcInput.reqSet).sort((a, b) => a - b);
        const dontCares = Array.from(qmcInput.dcSet).sort((a, b) => a - b);
        const maxterms = [];
        let truthForMap = 0n;
        let dcForMap = 0n;
        for (let idx = 0; idx < numRows; idx++) {
            if (qmcInput.dcSet.has(idx)) {
                dcForMap |= (1n << BigInt(idx));
            } else if (qmcInput.reqSet.has(idx)) {
                truthForMap |= (1n << BigInt(idx));
            } else {
                maxterms.push(idx);
            }
        }

        const kmap = k <= 6 ? buildKMap(cleanVars, truthForMap, sop.terms, dcForMap) : null;
        const formatSop = L.formatSopTerms
            ? s => L.formatSopTerms(sop.terms, sop.constant, s || style)
            : () => '';
        const formatPos = L.formatPosClauses
            ? s => L.formatPosClauses(pos.clauses, pos.constant, s || style)
            : () => '';

        return {
            vars: cleanVars,
            truth: k <= 4 ? Number(truthForMap) : truthForMap,
            mask16,
            minterms,
            maxterms,
            dontCares,
            sop: {
                ...sop,
                expression: formatSop(style),
                format: formatSop
            },
            pos: {
                ...pos,
                expression: formatPos(style),
                format: formatPos
            },
            kmap
        };
    }

    Object.assign(L, {
        hasSimplifier: true,
        projectMaskToVars,
        solveExactSop,
        solveExactPos,
        minimizeQmcPetrick,
        minimizeQmcPetrickAsync,
        buildKMap,
        simplify
    });

    if (typeof module !== 'undefined' && module.exports) {
        module.exports = L;
    }
})(typeof window !== 'undefined' ? window : globalThis);
