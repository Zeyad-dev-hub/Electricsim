/* ElectricSim Shared Simulation Core (Clean-Room Vanilla ES6)
 * Unifies island-partitioned equilibrated LU solving with 3-tier dirty caching,
 * reactive companion integration, mixed-signal TTL/CMOS/Schmitt bridging,
 * native nodal NE555 physics, and triggered scope capture across all labs.
 */
(function (root) {
    'use strict';

    const GMIN = 1e-12;
    const PIVOT_EPS = 1e-15;

    // ─── 1. Equilibrated Float64Array LU Factorization & Solve ──────────────
    // Supports optional column equilibration (for mixed KCL/KVL MNA matrices)
    // and optional reusable typed-array workspace to avoid per-iteration GC.
    function factorLU(A, n, opts) {
        const useColScale = Boolean(opts && opts.colScale);
        const reuse = opts && opts.reuse;
        let lu, piv, rowScale, colScale;
        if (reuse && reuse.n === n && reuse.lu && reuse.lu.length === n * n) {
            lu = reuse.lu;
            lu.set(A);
            piv = reuse.piv;
            rowScale = reuse.rowScale;
            colScale = useColScale ? (reuse.colScale || (reuse.colScale = new Float64Array(n))) : null;
        } else {
            lu = new Float64Array(A);
            piv = new Int32Array(n);
            rowScale = new Float64Array(n);
            colScale = useColScale ? new Float64Array(n) : null;
        }

        // Row equilibration (prevents poor conditioning across kΩ/MΩ & mΩ branches)
        for (let i = 0; i < n; i++) {
            piv[i] = i;
            let maxAbs = 0;
            const rowOff = i * n;
            for (let j = 0; j < n; j++) {
                const v = Math.abs(lu[rowOff + j]);
                if (v > maxAbs) maxAbs = v;
            }
            if (maxAbs > PIVOT_EPS) {
                const inv = 1 / maxAbs;
                rowScale[i] = inv;
                for (let j = 0; j < n; j++) lu[rowOff + j] *= inv;
            } else {
                rowScale[i] = 1;
            }
        }

        // Optional column equilibration (bridges conductance rows vs ±1 KVL rows in MNA)
        if (useColScale) {
            for (let j = 0; j < n; j++) {
                let maxAbs = 0;
                for (let i = 0; i < n; i++) {
                    const v = Math.abs(lu[i * n + j]);
                    if (v > maxAbs) maxAbs = v;
                }
                if (maxAbs > PIVOT_EPS) {
                    const inv = 1 / maxAbs;
                    colScale[j] = inv;
                    for (let i = 0; i < n; i++) lu[i * n + j] *= inv;
                } else {
                    colScale[j] = 1;
                }
            }
        }

        let singularCount = 0;
        for (let k = 0; k < n; k++) {
            // Partial pivoting
            let maxRow = k;
            let maxVal = Math.abs(lu[k * n + k]);
            for (let i = k + 1; i < n; i++) {
                const v = Math.abs(lu[i * n + k]);
                if (v > maxVal) {
                    maxVal = v;
                    maxRow = i;
                }
            }

            if (maxRow !== k) {
                const offK = k * n;
                const offM = maxRow * n;
                for (let j = 0; j < n; j++) {
                    const tmp = lu[offK + j];
                    lu[offK + j] = lu[offM + j];
                    lu[offM + j] = tmp;
                }
                const tp = piv[k];
                piv[k] = piv[maxRow];
                piv[maxRow] = tp;
            }

            const diag = lu[k * n + k];
            if (Math.abs(diag) <= PIVOT_EPS) {
                singularCount++;
                lu[k * n + k] = 0;
                continue;
            }

            const invDiag = 1 / diag;
            const offK = k * n;
            for (let i = k + 1; i < n; i++) {
                const offI = i * n;
                const factor = lu[offI + k] * invDiag;
                lu[offI + k] = factor; // Store L factor in-place
                if (factor === 0) continue;
                for (let j = k + 1; j < n; j++) {
                    lu[offI + j] -= factor * lu[offK + j];
                }
            }
        }

        if (reuse && reuse.n === n) {
            reuse.singularCount = singularCount;
            reuse.colScale = colScale;
            return reuse;
        }
        return { lu, piv, rowScale, colScale, n, singularCount };
    }

    function solveFactoredLU(fact, b, out) {
        const { lu, piv, rowScale, colScale, n } = fact;
        const x = out && out.length === n ? out : new Float64Array(n);

        // Permuted & row-scaled forward substitution (L * y = P * S_r * b)
        for (let i = 0; i < n; i++) {
            const origRow = piv[i];
            let sum = b[origRow] * rowScale[origRow];
            const offI = i * n;
            for (let j = 0; j < i; j++) {
                sum -= lu[offI + j] * x[j];
            }
            x[i] = sum;
        }

        // Back substitution (U * z = y)
        for (let i = n - 1; i >= 0; i--) {
            const offI = i * n;
            const diag = lu[offI + i];
            let sum = x[i];
            for (let j = i + 1; j < n; j++) {
                sum -= lu[offI + j] * x[j];
            }
            x[i] = Math.abs(diag) > PIVOT_EPS ? (sum / diag) : 0;
        }

        // Undo column scaling (x = S_c * z)
        if (colScale) {
            for (let i = 0; i < n; i++) x[i] *= colScale[i];
        }
        return x;
    }

    function solveDenseEquilibrated(A, b, n, out, opts) {
        if (n === 0) return new Float64Array(0);
        if (n === 1) {
            const res = out && out.length === 1 ? out : new Float64Array(1);
            res[0] = Math.abs(A[0]) > PIVOT_EPS ? (b[0] / A[0]) : 0;
            return res;
        }
        const fact = factorLU(A, n, opts);
        return solveFactoredLU(fact, b, out);
    }

    // ─── 1b. Static/Nonlinear MNA Matrix Workspace (origMatrix + LU Reuse) ─
    // Separates static linear stamps (origA/origB) from dynamic/nonlinear
    // Newton-Raphson stamps (workA/workB). Purely linear systems factor once
    // and solve subsequent timesteps in O(n²) via RHS-only updates.
    class MNASystem {
        constructor(size = 0, { colScale = true } = {}) {
            this.colScale = Boolean(colScale);
            this.reset(size);
        }

        reset(size) {
            const n = Math.max(0, size | 0);
            this.n = n;
            this.origA = new Float64Array(n * n);
            this.origB = new Float64Array(n);
            this.workA = new Float64Array(n * n);
            this.workB = new Float64Array(n);
            this.x = new Float64Array(n);
            this._scratch = {
                n,
                lu: new Float64Array(n * n),
                piv: new Int32Array(n),
                rowScale: new Float64Array(n),
                colScale: this.colScale ? new Float64Array(n) : null,
                singularCount: 0
            };
            this.staticFact = null;
            this.factorCount = 0;
            this.solveCount = 0;
        }

        clearStatic() {
            this.origA.fill(0);
            this.origB.fill(0);
            this.staticFact = null;
        }

        // Snapshot origA/origB into workA/workB for a nonlinear Newton-Raphson iteration
        beginNonlinearIter() {
            this.workA.set(this.origA);
            this.workB.set(this.origB);
        }

        // Reset only workB from origB for a linear RHS-only timestep
        beginLinearStep() {
            this.workB.set(this.origB);
        }

        // Low-level matrix/RHS stampers (pass isWork=true during nonlinear/dynamic stamps)
        stampMatrix(r, c, val, isWork = false) {
            if (r < 0 || c < 0 || !Number.isFinite(val) || val === 0) return;
            const mat = isWork ? this.workA : this.origA;
            mat[r * this.n + c] += val;
            if (!isWork) this.staticFact = null;
        }

        stampRhs(r, val, isWork = false) {
            if (r < 0 || !Number.isFinite(val) || val === 0) return;
            const vec = isWork ? this.workB : this.origB;
            vec[r] += val;
        }

        // Two-terminal conductance G between nodes a and b (-1 = ground)
        stampG(a, b, g, isWork = false) {
            if (!Number.isFinite(g) || g === 0) return;
            const mat = isWork ? this.workA : this.origA;
            const n = this.n;
            if (a >= 0) mat[a * n + a] += g;
            if (b >= 0) mat[b * n + b] += g;
            if (a >= 0 && b >= 0) {
                mat[a * n + b] -= g;
                mat[b * n + a] -= g;
            }
            if (!isWork) this.staticFact = null;
        }

        // Current source I directed from node src -> node dest (adds +I to dest, -I to src)
        stampI(dest, src, current, isWork = false) {
            if (!Number.isFinite(current) || current === 0) return;
            const vec = isWork ? this.workB : this.origB;
            if (dest >= 0) vec[dest] += current;
            if (src >= 0) vec[src] -= current;
        }

        // VCCS: current gm*(V_cp - V_cn) leaving op and entering on
        stampVCCS(op, on, cp, cn, gm, isWork = false) {
            if (!Number.isFinite(gm) || gm === 0) return;
            const mat = isWork ? this.workA : this.origA;
            const n = this.n;
            if (op >= 0 && cp >= 0) mat[op * n + cp] += gm;
            if (op >= 0 && cn >= 0) mat[op * n + cn] -= gm;
            if (on >= 0 && cp >= 0) mat[on * n + cp] -= gm;
            if (on >= 0 && cn >= 0) mat[on * n + cn] += gm;
            if (!isWork) this.staticFact = null;
        }

        // Ideal Voltage Source row: enforces V_pos - V_neg = volts
        stampVoltageSource(vsRow, pos, neg, volts, isWork = false) {
            const mat = isWork ? this.workA : this.origA;
            const vec = isWork ? this.workB : this.origB;
            const n = this.n;
            if (pos >= 0) {
                mat[pos * n + vsRow] += 1;
                mat[vsRow * n + pos] += 1;
            }
            if (neg >= 0) {
                mat[neg * n + vsRow] -= 1;
                mat[vsRow * n + neg] -= 1;
            }
            if (Number.isFinite(volts) && volts !== 0) vec[vsRow] += volts;
            if (!isWork) this.staticFact = null;
        }

        factorStatic() {
            if (this.n === 0) return { singularCount: 0 };
            this.staticFact = factorLU(this.origA, this.n, { colScale: this.colScale });
            this.factorCount++;
            return this.staticFact;
        }

        // Solve linear step reusing cached staticFact (factors once on first call)
        solveLinear() {
            if (this.n === 0) return { x: this.x, singularCount: 0 };
            if (!this.staticFact) this.factorStatic();
            if (this.staticFact.singularCount > 0) {
                return { x: this.x, singularCount: this.staticFact.singularCount };
            }
            solveFactoredLU(this.staticFact, this.workB, this.x);
            this.solveCount++;
            return { x: this.x, singularCount: 0 };
        }

        // Factor & solve workA * x = workB using zero-allocation scratch workspace
        solveNonlinear() {
            if (this.n === 0) return { x: this.x, singularCount: 0 };
            const fact = factorLU(this.workA, this.n, { colScale: this.colScale, reuse: this._scratch });
            this.factorCount++;
            if (fact.singularCount > 0) {
                return { x: this.x, singularCount: fact.singularCount };
            }
            solveFactoredLU(fact, this.workB, this.x);
            this.solveCount++;
            return { x: this.x, singularCount: 0 };
        }
    }

    // ─── 2. Island-Partitioned Nodal Solver with 3-Tier Dirty Caching ─────
    // Nodes are 0-based (0..nodeCount-1); reference/ground nodes use index -1.
    class IslandNodalSolver {
        constructor(nodeCount = 0) {
            this.reset(nodeCount);
        }

        reset(nodeCount) {
            this.n = Math.max(0, nodeCount | 0);
            this.diag = new Float64Array(this.n);
            this.rhs = new Float64Array(this.n);
            this.x = new Float64Array(this.n);
            this.offMap = new Map(); // key = i * n + j -> conductance off-diag value (negative)
            this.topoDirty = true;
            this.matrixDirty = true;
            this.rhsDirty = true;
            this.islands = [];       // [{ nodes: Int32Array, fact, subA, subB, subX, dirtyMatrix }]
            this.nodeToIsland = new Int32Array(this.n).fill(-1);
            this.lastSingularCount = 0;
            this.factorCount = 0;
            this.solveCount = 0;
        }

        clearAllStamps() {
            this.diag.fill(0);
            this.rhs.fill(0);
            this.offMap.clear();
            this.topoDirty = true;
            this.matrixDirty = true;
            this.rhsDirty = true;
        }

        clearRHSOnly() {
            this.rhs.fill(0);
            this.rhsDirty = true;
        }

        // Snapshot current static conductance matrix & RHS so subsequent digital/RHS
        // passes can reuse factored island LU without rebuilding/refactoring!
        snapshotStatic() {
            this._origDiag = new Float64Array(this.diag);
            this._origRhs = new Float64Array(this.rhs);
            this._origOffEntries = [];
            for (const [k, v] of this.offMap) this._origOffEntries.push(k, v);
        }

        restoreStaticRHSOnly() {
            if (this._origRhs && this._origRhs.length === this.n) {
                this.rhs.set(this._origRhs);
            } else {
                this.rhs.fill(0);
            }
            this.rhsDirty = true;
        }

        restoreStaticFull() {
            if (!this._origDiag || this._origDiag.length !== this.n) {
                this.clearAllStamps();
                return;
            }
            this.diag.set(this._origDiag);
            this.rhs.set(this._origRhs);
            this.offMap.clear();
            const entries = this._origOffEntries;
            for (let i = 0; i < entries.length; i += 2) {
                this.offMap.set(entries[i], entries[i + 1]);
            }
            this.matrixDirty = true;
            this.rhsDirty = true;
        }

        // Stamp two-terminal conductance G between nodes a and b (-1 = ground)
        stampG(a, b, g) {
            if (!Number.isFinite(g) || g === 0) return;
            if (a >= 0) this.diag[a] += g;
            if (b >= 0) this.diag[b] += g;
            if (a >= 0 && b >= 0 && a !== b) {
                const k1 = a * this.n + b;
                const k2 = b * this.n + a;
                const prev1 = this.offMap.get(k1) || 0;
                const next1 = prev1 - g;
                if (prev1 === 0 && next1 !== 0) this.topoDirty = true;
                if (next1 === 0) this.offMap.delete(k1); else this.offMap.set(k1, next1);
                const prev2 = this.offMap.get(k2) || 0;
                const next2 = prev2 - g;
                if (next2 === 0) this.offMap.delete(k2); else this.offMap.set(k2, next2);
            }
            this.matrixDirty = true;
            this.rhsDirty = true;
        }

        // Stamp asymmetric transconductance (e.g. VCCS / BJT gm / OpAmp)
        // Adds +gm * (V_cp - V_cn) leaving node op and entering node on
        stampVCCS(op, on, cp, cn, gm) {
            if (!Number.isFinite(gm) || gm === 0) return;
            const addEntry = (r, c, val) => {
                if (r < 0 || c < 0 || val === 0) return;
                if (r === c) {
                    this.diag[r] += val;
                } else {
                    const k = r * this.n + c;
                    const prev = this.offMap.get(k) || 0;
                    const next = prev + val;
                    if (prev === 0 && next !== 0) this.topoDirty = true;
                    if (next === 0) this.offMap.delete(k); else this.offMap.set(k, next);
                }
            };
            addEntry(op, cp, gm);
            addEntry(op, cn, -gm);
            addEntry(on, cp, -gm);
            addEntry(on, cn, gm);
            this.matrixDirty = true;
            this.rhsDirty = true;
        }

        // Stamp independent current source I entering node a and leaving node b
        stampI(a, b, current) {
            if (!Number.isFinite(current) || current === 0) return;
            if (a >= 0) this.rhs[a] += current;
            if (b >= 0) this.rhs[b] -= current;
            this.rhsDirty = true;
        }

        // Norton-equivalent voltage source V_pos - V_neg = volts with series resistance rSer
        stampNortonSource(pos, neg, volts, rSer = 1e-3) {
            const g = 1 / Math.max(1e-6, rSer);
            this.stampG(pos, neg, g);
            this.stampI(pos, neg, volts * g);
        }

        // Partition active nodes into electrically independent connected components
        _partitionIslands() {
            const n = this.n;
            const parent = new Int32Array(n);
            for (let i = 0; i < n; i++) parent[i] = i;
            const find = x => {
                while (parent[x] !== x) {
                    parent[x] = parent[parent[x]];
                    x = parent[x];
                }
                return x;
            };
            const unite = (a, b) => {
                const ra = find(a), rb = find(b);
                if (ra !== rb) parent[ra] = rb;
            };

            for (const [k, val] of this.offMap) {
                if (val === 0) continue;
                const r = Math.floor(k / n);
                const c = k - r * n;
                if (r !== c) unite(r, c);
            }

            const groups = new Map();
            for (let i = 0; i < n; i++) {
                const root = find(i);
                let arr = groups.get(root);
                if (!arr) { arr = []; groups.set(root, arr); }
                arr.push(i);
            }

            this.islands = [];
            this.nodeToIsland.fill(-1);
            let idx = 0;
            for (const arr of groups.values()) {
                const sz = arr.length;
                const nodes = Int32Array.from(arr);
                const localIdx = new Map();
                for (let k = 0; k < sz; k++) {
                    localIdx.set(nodes[k], k);
                    this.nodeToIsland[nodes[k]] = idx;
                }
                this.islands.push({
                    nodes,
                    localIdx,
                    subA: sz > 1 ? new Float64Array(sz * sz) : null,
                    subB: sz > 1 ? new Float64Array(sz) : null,
                    subX: sz > 1 ? new Float64Array(sz) : null,
                    fact: null
                });
                idx++;
            }
            this.topoDirty = false;
            this.matrixDirty = true;
        }

        solve(gmin = GMIN) {
            if (this.n === 0) return this.x;
            if (!this.topoDirty && !this.matrixDirty && !this.rhsDirty) return this.x;

            if (this.topoDirty) this._partitionIslands();

            const n = this.n;
            const needFactor = this.matrixDirty;
            let singularTotal = 0;

            // Pre-bucket off-diagonal entries by island only when refactoring
            let islandOffs = null;
            if (needFactor) {
                islandOffs = this.islands.map(() => []);
                for (const [k, val] of this.offMap) {
                    if (val === 0) continue;
                    const r = Math.floor(k / n);
                    const c = k - r * n;
                    const isl = this.nodeToIsland[r];
                    if (isl >= 0 && isl === this.nodeToIsland[c]) {
                        islandOffs[isl].push(r, c, val);
                    }
                }
            }

            for (let idx = 0; idx < this.islands.length; idx++) {
                const isl = this.islands[idx];
                const nodes = isl.nodes;
                const m = nodes.length;

                // 1-Node Island O(1) Fast Path! (Bypasses LU completely)
                if (m === 1) {
                    const gIdx = nodes[0];
                    const gDiag = this.diag[gIdx] + gmin;
                    this.x[gIdx] = Math.abs(gDiag) > PIVOT_EPS ? (this.rhs[gIdx] / gDiag) : 0;
                    continue;
                }

                if (needFactor || !isl.fact) {
                    const subA = isl.subA;
                    subA.fill(0);
                    for (let i = 0; i < m; i++) {
                        subA[i * m + i] = this.diag[nodes[i]] + gmin;
                    }
                    const offs = islandOffs[idx];
                    for (let p = 0; p < offs.length; p += 3) {
                        const lr = isl.localIdx.get(offs[p]);
                        const lc = isl.localIdx.get(offs[p + 1]);
                        subA[lr * m + lc] += offs[p + 2];
                    }
                    isl.fact = factorLU(subA, m);
                    singularTotal += isl.fact.singularCount;
                    this.factorCount++;
                }

                const subB = isl.subB;
                for (let i = 0; i < m; i++) subB[i] = this.rhs[nodes[i]];
                solveFactoredLU(isl.fact, subB, isl.subX);
                for (let i = 0; i < m; i++) this.x[nodes[i]] = isl.subX[i];
            }

            this.lastSingularCount = singularTotal;
            this.matrixDirty = false;
            this.rhsDirty = false;
            this.solveCount++;
            return this.x;
        }
    }

    // ─── 3. Reactive Companion Helpers (Decoupled ESR / Trapezoidal & BE) ─
    const ReactiveCompanion = {
        // Backward Euler capacitor with separate ESR:
        // Effective Norton branch: R_eq = dt/C + esr, V_eq = vPrev
        // IMPORTANT: After solving, update stored vC via updateCapVoltage (NEVER set vC = vTerm!)
        capCompanionBE(capF, dt, vPrev, esr = 0.05) {
            const c = Math.max(1e-12, capF);
            const h = Math.max(1e-9, dt);
            const rEq = (h / c) + Math.max(0, esr);
            const gEq = 1 / rEq;
            return { gEq, iEq: gEq * vPrev, rEq };
        },

        // Trapezoidal capacitor (higher accuracy, preserves lossless LC energy)
        capCompanionTrap(capF, dt, vPrev, iPrev = 0, esr = 0) {
            const c = Math.max(1e-12, capF);
            const h = Math.max(1e-9, dt);
            const rCap = h / (2 * c);
            const rEq = rCap + Math.max(0, esr);
            const gEq = 1 / rEq;
            const vHist = vPrev + iPrev * rCap;
            return { gEq, iEq: gEq * vHist, rEq };
        },

        // Physically exact stored capacitor voltage update (decoupled from ESR drop!)
        updateCapVoltage(vPrev, vTerm, capF, dt, esr = 0.05) {
            const c = Math.max(1e-12, capF);
            const h = Math.max(1e-9, dt);
            const rEq = (h / c) + Math.max(0, esr);
            const iBranch = (vTerm - vPrev) / rEq;
            const vCapNext = vPrev + (iBranch * h) / c;
            return { vCap: vCapNext, iBranch };
        },

        // Trapezoidal stored capacitor voltage & branch current update (decoupled from ESR)
        updateCapVoltageTrap(vPrev, iPrev, vTerm, capF, dt, esr = 0) {
            const c = Math.max(1e-12, capF);
            const h = Math.max(1e-9, dt);
            const rCap = h / (2 * c);
            const rEq = rCap + Math.max(0, esr);
            const vHist = vPrev + iPrev * rCap;
            const iBranch = (vTerm - vHist) / rEq;
            const vCapNext = vPrev + (iBranch + iPrev) * rCap;
            return { vCap: vCapNext, iBranch };
        },

        // Backward Euler inductor with winding resistance rw:
        // v = rw * i + L * (i - iPrev)/dt  =>  i = (v + (L/dt)*iPrev) / (rw + L/dt)
        indCompanionBE(indH, dt, iPrev, rw = 0.2) {
            const l = Math.max(1e-9, indH);
            const h = Math.max(1e-9, dt);
            const rEq = Math.max(1e-6, rw) + (l / h);
            const gEq = 1 / rEq;
            const iEq = (l / h) * iPrev * gEq;
            return { gEq, iEq, rEq };
        },

        // Trapezoidal inductor with optional winding resistance rw:
        // v_{n+1} + v_n = rw*(i_{n+1} + i_n) + (2L/dt)*(i_{n+1} - i_n)
        indCompanionTrap(indH, dt, iPrev, vPrev = 0, rw = 0) {
            const l = Math.max(1e-9, indH);
            const h = Math.max(1e-9, dt);
            const rW = Math.max(0, rw);
            const rL = (2 * l) / h;
            const rEq = rW + rL;
            const gEq = 1 / rEq;
            const iEq = gEq * (vPrev + (rL - rW) * iPrev);
            return { gEq, iEq, rEq };
        },

        updateIndCurrent(iPrev, vTerm, indH, dt, rw = 0.2) {
            const l = Math.max(1e-9, indH);
            const h = Math.max(1e-9, dt);
            const rEq = Math.max(1e-6, rw) + (l / h);
            return (vTerm + (l / h) * iPrev) / rEq;
        },

        updateIndCurrentTrap(iPrev, vPrev, vTerm, indH, dt, rw = 0) {
            const l = Math.max(1e-9, indH);
            const h = Math.max(1e-9, dt);
            const rW = Math.max(0, rw);
            const rL = (2 * l) / h;
            const rEq = rW + rL;
            const iInd = (vTerm + vPrev + (rL - rW) * iPrev) / rEq;
            return { iInd, vInd: vTerm - rW * iInd };
        }
    };

    // ─── 3b. Clean-Room Nonlinear Semiconductor Newton-Raphson Companions ─
    const VT_ROOM = 0.025865;
    const SQRT2 = Math.SQRT2;
    const EXP_MAX = 80;

    function safeExp(x) {
        if (x > EXP_MAX) {
            const e = Math.exp(EXP_MAX);
            return e * (1 + (x - EXP_MAX));
        }
        if (x < -EXP_MAX) return 0;
        return Math.exp(x);
    }

    const Nonlinear = {
        VT_ROOM,

        // Full SPICE PN-junction voltage limiter (forward logarithmic damping + reverse-step floor).
        // Prevents exponential NR overflow on forward jumps AND deep reverse-bias stalling.
        limitPNStep(vNew, vOld, vScale, vCrit) {
            if (!Number.isFinite(vNew)) return { v: vCrit, limited: true };
            if (!Number.isFinite(vOld)) vOld = 0;
            if (vNew > vCrit && Math.abs(vNew - vOld) > 2 * vScale) {
                if (vOld > 0) {
                    const arg = (vNew - vOld) / vScale;
                    if (arg > 0) {
                        const v = vOld + vScale * (2 + Math.log(Math.max(arg - 2, 0.1353352832366127)));
                        return { v, limited: true };
                    }
                    const v = vOld - vScale * (2 + Math.log(Math.max(2 - arg, 0.1353352832366127)));
                    return { v, limited: true };
                }
                const ratio = vNew / vScale;
                const v = ratio > 1 ? (vScale * Math.log(ratio)) : vCrit;
                return { v: Math.min(v, vCrit + 2 * vScale), limited: true };
            }
            if (vNew < 0) {
                const floor = vOld > 0 ? (-vOld - 1) : (2 * vOld - 1);
                if (vNew < floor) return { v: floor, limited: true };
            }
            return { v: vNew, limited: false };
        },

        // SPICE MOSFET gate-source voltage limiter across cutoff / threshold / strong-inversion boundaries.
        limitFetVgs(vNew, vOld, vOn) {
            if (!Number.isFinite(vNew)) return { v: vOn, limited: true };
            if (!Number.isFinite(vOld)) return { v: vNew, limited: false };
            const vHi = 2 * Math.abs(vOld - vOn) + 2;
            const vLo = Math.abs(vOld - vOn) + 1;
            const vTox = vOn + 3.5;
            let v = vNew;
            if (vOld >= vTox) {
                if (vNew <= vOld) {
                    v = vNew >= vTox ? Math.max(vNew, vOld - vLo) : Math.max(vNew, vOn + 2);
                } else {
                    v = Math.min(vNew, vOld + vHi);
                }
            } else if (vOld >= vOn) {
                if (vNew <= vOld) v = Math.max(vNew, vOn - 0.5);
                else v = Math.min(vNew, vOn + 4);
            } else {
                if (vNew <= vOld) v = Math.max(vNew, vOld - vHi);
                else v = vNew <= vOn + 0.5 ? Math.min(vNew, vOld + vLo) : (vOn + 0.5);
            }
            return { v, limited: Math.abs(v - vNew) > 1e-12 };
        },

        // SPICE MOSFET drain-source voltage limiter (prevents wild swings & uncontrolled Vds=0 sign flips).
        limitFetVds(vNew, vOld) {
            if (!Number.isFinite(vNew)) return { v: 0, limited: true };
            if (!Number.isFinite(vOld)) return { v: vNew, limited: false };
            let v = vNew;
            if (vOld >= 3.5) {
                if (vNew > vOld) v = Math.min(vNew, 3 * vOld + 2);
                else if (vNew < 3.5) v = Math.max(vNew, 2);
            } else {
                if (vNew > vOld) v = Math.min(vNew, 4);
                else v = Math.max(vNew, -0.5);
            }
            return { v, limited: Math.abs(v - vNew) > 1e-12 };
        },

        // Apply step limiting to forward diode junction and optional reverse Zener knee
        limitDiodeStep(vNew, vOld, opts = {}) {
            const vScale = Math.max(1e-4, opts.vScale || 0.025865);
            const iRef = Math.max(1e-12, opts.iRef || 0.01);
            const vf = (opts.is > 0 && opts.vf === undefined)
                ? (vScale * Math.log(Math.max(2, iRef / opts.is)))
                : (opts.vf !== undefined ? opts.vf : 0.7);
            const vCrit = vf + vScale * Math.log(Math.max(1e-12, vScale / (SQRT2 * iRef)));

            if (vNew >= 0 || !(opts.vz > 0)) {
                return this.limitPNStep(vNew, vOld, vScale, vCrit);
            }

            const vScaleZ = Math.max(1e-4, opts.vScaleZ || vScale);
            const iRefZ = Math.max(1e-12, opts.iRefZ || 0.005);
            const vz = opts.vz;
            const vCritZ = vScaleZ * Math.log(Math.max(1e-12, vScaleZ / (SQRT2 * iRefZ)));
            const revNew = -vNew - vz;
            const revOld = -vOld - vz;
            const lim = this.limitPNStep(revNew, revOld, vScaleZ, vCritZ);
            return { v: -(lim.v + vz), limited: lim.limited };
        },

        // Smooth C∞ Shockley + optional reverse Zener + integrated series resistance Rs.
        // Uses centered exponentials exp((vj - vf)/vScale) so arbitrary vf/vScale ratios
        // NEVER underflow or overflow. Returns Norton companion directed anode -> cathode:
        //   I(V) ≈ geq * V + ieq  (stampG(a, c, geq); stampI(c, a, ieq))
        diodeCompanion(vTerm, opts = {}) {
            const vScale = Math.max(1e-4, opts.vScale || 0.025865);
            const iRef = Math.max(1e-12, opts.iRef || 0.01);
            const vf = (opts.is > 0 && opts.vf === undefined)
                ? (vScale * Math.log(Math.max(2, iRef / opts.is)))
                : (opts.vf !== undefined ? opts.vf : 0.7);
            const vz = Math.max(0, opts.vz || 0);
            const vScaleZ = Math.max(1e-4, opts.vScaleZ || vScale);
            const iRefZ = Math.max(1e-12, opts.iRefZ || 0.005);
            const rs = Math.max(0, opts.rs || 0);
            const subiter = opts.subiter || 0;
            let gEff = opts.gmin !== undefined ? opts.gmin : 1e-12;
            if (subiter > 40) {
                gEff = Math.max(gEff, Math.min(0.05, Math.exp(-20 * (1 - Math.min(1, subiter / 180)))));
            }
            const iZeroF = iRef * safeExp(-vf / vScale);
            const iZeroZ = vz > 0 ? (iRefZ * safeExp(-vz / vScaleZ)) : 0;

            const evalJunction = vj => {
                const ef = safeExp((vj - vf) / vScale);
                let i = iRef * ef - iZeroF + gEff * vj;
                let g = (iRef / vScale) * ef + gEff;
                if (vz > 0) {
                    const ez = safeExp((-vj - vz) / vScaleZ);
                    i -= (iRefZ * ez - iZeroZ);
                    g += (iRefZ / vScaleZ) * ez;
                }
                return { i, g };
            };

            let vj = vTerm;
            let jEval;
            if (rs > 0) {
                // Exact 1D monotonic solve for internal junction voltage: vj + rs * I_j(vj) = vTerm
                if (vTerm > vf) {
                    const iEst = Math.max(1e-9, (vTerm - vf) / rs);
                    vj = Math.min(vTerm, vf + vScale * Math.log(Math.max(1e-6, iEst / iRef)));
                } else if (vz > 0 && vTerm < -vz) {
                    const iEst = Math.max(1e-9, (-vTerm - vz) / rs);
                    vj = Math.max(vTerm, -(vz + vScaleZ * Math.log(Math.max(1e-6, iEst / iRefZ))));
                }
                for (let k = 0; k < 16; k++) {
                    jEval = evalJunction(vj);
                    const f = vj + rs * jEval.i - vTerm;
                    if (Math.abs(f) <= 1e-12 * (1 + Math.abs(vTerm))) break;
                    const df = 1 + rs * jEval.g;
                    let step = f / df;
                    const maxStep = Math.max(0.25, 4 * vScale);
                    if (step > maxStep) step = maxStep;
                    else if (step < -maxStep) step = -maxStep;
                    vj -= step;
                }
                jEval = evalJunction(vj);
                const geq = jEval.g / (1 + rs * jEval.g);
                const i = jEval.i;
                const ieq = i - geq * vTerm;
                const mode = i > 1e-6 ? 'FWD' : (vz > 0 && i < -1e-6 ? 'ZENER' : 'OFF');
                return { i, geq, ieq, vj, mode };
            }

            jEval = evalJunction(vj);
            const geq = jEval.g;
            const i = jEval.i;
            const ieq = i - geq * vTerm;
            const mode = i > 1e-6 ? 'FWD' : (vz > 0 && i < -1e-6 ? 'ZENER' : 'OFF');
            return { i, geq, ieq, vj, mode };
        },

        // Clean-room Ebers-Moll 3-terminal BJT Newton-Raphson companion (NPN p=+1, PNP p=-1).
        // Returns Y_BCE incremental conductances (gpi, gmu, gm, go) and exact KCL Norton RHS
        // offsets (rhsB, rhsC, rhsE) plus terminal currents (ib, ic, ie) entering B, C, E.
        bjtCompanion(vB, vC, vE, opts = {}) {
            const p = opts.polarity === -1 ? -1 : 1;
            const betaF = Math.max(5, opts.betaF || 100);
            const betaR = Math.max(0.5, opts.betaR || 2.0);
            const vaf = opts.vaf > 0 ? opts.vaf : 100;
            const vt = Math.max(1e-3, opts.vt || VT_ROOM);
            const is = opts.is > 0 ? opts.is : 1e-13;
            const gmin = opts.gmin !== undefined ? opts.gmin : 1e-12;
            const vCrit = vt * Math.log(Math.max(2, vt / (SQRT2 * is)));

            let vbe = p * (vB - vE);
            let vbc = p * (vB - vC);
            let limited = false;
            if (Number.isFinite(opts.vbePrev)) {
                const lbe = this.limitPNStep(vbe, opts.vbePrev, vt, vCrit);
                vbe = lbe.v;
                if (lbe.limited) limited = true;
            }
            if (Number.isFinite(opts.vbcPrev)) {
                const lbc = this.limitPNStep(vbc, opts.vbcPrev, vt, vCrit);
                vbc = lbc.v;
                if (lbc.limited) limited = true;
            }

            let ibe, gbe, ibc, gbc;
            if (vbe > -5 * vt) {
                const ebe = safeExp(vbe / vt);
                ibe = is * (ebe - 1) + gmin * vbe;
                gbe = (is / vt) * ebe + gmin;
            } else {
                gbe = -is / vbe + gmin;
                ibe = gbe * vbe;
            }
            if (vbc > -5 * vt) {
                const ebc = safeExp(vbc / vt);
                ibc = is * (ebc - 1) + gmin * vbc;
                gbc = (is / vt) * ebc + gmin;
            } else {
                gbc = -is / vbc + gmin;
                ibc = gbc * vbc;
            }

            // Early effect modulation (clamped safely away from singular pole)
            const denom = Math.max(0.2, 1 - vbc / vaf);
            const q1 = 1 / denom;
            const dq1dvbc = (denom > 0.2) ? (q1 * q1 / vaf) : 0;

            const icInt = (ibe - ibc) * q1 - ibc / betaR;
            const ibInt = ibe / betaF + ibc / betaR;
            const ieInt = -(icInt + ibInt);

            const gpi = gbe / betaF;
            const gmu = gbc / betaR;
            const goRaw = (gbc - (ibe - ibc) * dq1dvbc) * q1;
            const go = Math.max(gmin, goRaw);
            const gm = gbe * q1 - go;

            // Exact KCL Norton RHS offsets (Y_BCE * V = rhs, where rhsB + rhsC + rhsE === 0)
            const vce = vbe - vbc;
            const rhsB = p * (gpi * vbe + gmu * vbc - ibInt);
            const rhsC = p * (gm * vbe + go * vce - gmu * vbc - icInt);
            const rhsE = -(rhsB + rhsC);

            return {
                vbe, vbc, limited,
                gpi, gmu, gm, go,
                rhsB, rhsC, rhsE,
                ib: p * ibInt,
                ic: p * icInt,
                ie: p * ieInt,
                region: (vbe < 0.45 && vbc < 0.45) ? 'CUTOFF' : (vbc > 0.35 ? 'SATURATION' : 'ACTIVE')
            };
        },

        // Clean-room Level-1 Shichman-Hodges MOSFET Newton-Raphson companion (NMOS p=+1, PMOS p=-1).
        // Uses SPICE fetlim (Vgs) & limvds (Vds) step limiting and handles normal/inverse D-S symmetry.
        mosfetCompanion(vG, vD, vS, opts = {}) {
            const p = opts.polarity === -1 ? -1 : 1;
            const vth = Math.max(0.1, opts.vth || 1.8);
            const beta = Math.max(1e-6, opts.beta || 0.08);
            const lambda = Math.max(0, opts.lambda !== undefined ? opts.lambda : 0.02);
            const gmin = opts.gmin !== undefined ? opts.gmin : 1e-8;

            let vgsRaw = p * (vG - vS);
            let vgdRaw = p * (vG - vD);
            let vdsRaw = p * (vD - vS);
            let limited = false;

            if (Number.isFinite(opts.vDPrev) && Number.isFinite(opts.vSPrev)) {
                const vGPrev = Number.isFinite(opts.vGPrev) ? opts.vGPrev : vG;
                const vgsOld = p * (vGPrev - opts.vSPrev);
                const vgdOld = p * (vGPrev - opts.vDPrev);
                const vdsOld = p * (opts.vDPrev - opts.vSPrev);
                if (vdsOld >= 0) {
                    const lg = this.limitFetVgs(vgsRaw, vgsOld, vth);
                    vgsRaw = lg.v;
                    if (lg.limited) limited = true;
                    vdsRaw = vgsRaw - vgdRaw;
                    const ld = this.limitFetVds(vdsRaw, vdsOld);
                    vdsRaw = ld.v;
                    if (ld.limited) limited = true;
                    vgdRaw = vgsRaw - vdsRaw;
                } else {
                    const lg = this.limitFetVgs(vgdRaw, vgdOld, vth);
                    vgdRaw = lg.v;
                    if (lg.limited) limited = true;
                    vdsRaw = vgsRaw - vgdRaw;
                    const ld = this.limitFetVds(-vdsRaw, -vdsOld);
                    vdsRaw = -ld.v;
                    if (ld.limited) limited = true;
                    vgsRaw = vgdRaw + vdsRaw;
                }
            }

            const swapped = vdsRaw < 0;
            const vgs = swapped ? vgdRaw : vgsRaw;
            const vds = swapped ? -vdsRaw : vdsRaw;

            let id, gm, gds, region;
            if (vgs <= vth) {
                region = 'CUTOFF';
                gm = 0;
                gds = gmin;
                id = gds * vds;
            } else {
                const vov = vgs - vth;
                if (vds < vov) {
                    region = 'TRIODE';
                    const mod = 1 + lambda * vds;
                    const core = vov * vds - 0.5 * vds * vds;
                    id = beta * core * mod;
                    gm = beta * vds * mod;
                    gds = Math.max(gmin, beta * ((vov - vds) * mod + lambda * core));
                } else {
                    region = 'SATURATION';
                    const mod = 1 + lambda * vds;
                    const base = 0.5 * beta * vov * vov;
                    const gds0 = base * lambda;
                    const gdsMin = Math.max(0, gmin - gds0);
                    gds = Math.max(gmin, gds0);
                    gm = beta * vov * mod;
                    id = base * mod + (vds - vov) * gdsMin;
                }
            }

            const rhsEffD = p * (gds * vds + gm * vgs - id);
            const rhsEffS = -rhsEffD;
            return {
                swapped,
                limited,
                vgs, vds,
                id: swapped ? (-p * id) : (p * id),
                idMag: id,
                gm, gds,
                rhsEffD, rhsEffS,
                region
            };
        },

        // Smooth C∞ tanh-clamped Op-Amp VCVS companion with exact tangent slope & KCL return.
        // When vDiff crosses zero from vDiffPrev, forces linear tangent at 0 to prevent rail-to-rail 2-cycles!
        // Linearized target: V_out_target(V) ≈ vOffset + slope * (V+ - V-)
        opAmpCompanion(vPlus, vMinus, vMax, vMin, gain = 2000, rOut = 50, vDiffPrev = null) {
            const vMid = 0.5 * (vMax + vMin);
            const vSwing = Math.max(0.05, 0.5 * (vMax - vMin));
            const vDiff = vPlus - vMinus;
            const gOut = 1 / Math.max(1e-3, rOut);
            // Zero-crossing guard: if feedback overshot across 0, linearize at the linear region center
            if (Number.isFinite(vDiffPrev) && ((vDiffPrev > 0 && vDiff < 0) || (vDiffPrev < 0 && vDiff > 0))) {
                return { vTarget: vMid, slope: gain, vOffset: vMid, gOut, mode: 'LINEAR', vDiff };
            }
            const uRaw = (gain * vDiff) / vSwing;
            const u = Math.max(-25, Math.min(25, uRaw));
            const th = Math.tanh(u);
            const sech2 = 1 - th * th;
            const vTarget = vMid + vSwing * th;
            const slope = gain * sech2 + 1e-4;
            const vOffset = vTarget - slope * vDiff;
            const mode = uRaw > 2.2 ? 'SAT_HIGH' : (uRaw < -2.2 ? 'SAT_LOW' : 'LINEAR');
            return { vTarget, slope, vOffset, gOut, mode, vDiff };
        },

        // Steady-state radiative-thermal tungsten PTC filament companion.
        // R(T) = rCold * (T / T_amb)^alpha with P = V^2/R(T) = k_rad * (T^4 - T_amb^4).
        // Exact analytical tangent dI/dV guarantees strictly positive conductance & fast NR convergence.
        ptcFilamentCompanion(vTerm, opts = {}) {
            const v = Number.isFinite(vTerm) ? vTerm : 0;
            const rHot = Math.max(0.5, opts.rHot || 100);
            const rCold = Math.max(0.1, Math.min(rHot * 0.95, opts.rCold || (rHot / 8)));
            const vRated = Math.max(0.5, opts.vRated || 9);
            const alpha = opts.alpha > 0 ? opts.alpha : 1.215;
            const tAmb = 300;
            const uHot = Math.pow(rHot / rCold, 1 / alpha);
            const uHot4 = uHot * uHot * uHot * uHot;
            // Normalized radiative balance: u^alpha * (u^4 - 1) = (v / vRated)^2 * uHot^alpha * (uHot^4 - 1)
            const rhs = (v / vRated) * (v / vRated) * (rHot / rCold) * (uHot4 - 1);
            let u = 1;
            if (rhs > 1e-12) {
                u = Math.max(1.0001, Math.pow(rhs + 1, 1 / (4 + alpha)));
                for (let k = 0; k < 14; k++) {
                    const uA = Math.pow(u, alpha);
                    const u4 = u * u * u * u;
                    const f = uA * (u4 - 1) - rhs;
                    if (Math.abs(f) <= 1e-12 * (1 + rhs)) break;
                    const df = (uA / u) * ((4 + alpha) * u4 - alpha);
                    let step = f / Math.max(1e-12, df);
                    if (step > 0.5 * u) step = 0.5 * u;
                    else if (step < -0.5 * u) step = -0.5 * u;
                    u = Math.max(1, u - step);
                }
            }
            const rEff = rCold * Math.pow(u, alpha);
            const i = v / rEff;
            const u4 = u * u * u * u;
            const slopeFactor = 1 - (2 * alpha * (u4 - 1)) / Math.max(1e-12, (4 + alpha) * u4 - alpha);
            const geq = Math.max(1e-9, (1 / rEff) * slopeFactor);
            const ieq = i - geq * v;
            const tempK = tAmb * u;
            return { i, geq, ieq, rEff, tempK };
        }
    };

    // ─── 3c. Numerical Stability Safeguards & Live-Edit Continuity ────────
    class TrapezoidalRingingGuard {
        constructor({ flipsToTrigger = 3, beSteps = 4, absTol = 1e-4 } = {}) {
            this.flipsToTrigger = flipsToTrigger;
            this.beSteps = beSteps;
            this.absTol = absTol;
            this._tracks = new Map();
            this.beStepsRemaining = 0;
        }

        reset() {
            this._tracks.clear();
            this.beStepsRemaining = 0;
        }

        forceDamping(steps = this.beSteps) {
            this.beStepsRemaining = Math.max(this.beStepsRemaining, steps | 0);
        }

        shouldUseBE() {
            return this.beStepsRemaining > 0;
        }

        consumeStep() {
            if (this.beStepsRemaining > 0) this.beStepsRemaining--;
        }

        observe(key, val) {
            if (!Number.isFinite(val)) {
                this.forceDamping();
                return true;
            }
            let tr = this._tracks.get(key);
            if (!tr) {
                this._tracks.set(key, { prev: val, prevDelta: 0, flips: 0 });
                return false;
            }
            const delta = val - tr.prev;
            const absD = Math.abs(delta);
            const absPrev = Math.abs(tr.prevDelta);
            if (absD > this.absTol && absPrev > this.absTol &&
                delta * tr.prevDelta < 0 && absD <= absPrev * 1.05) {
                tr.flips++;
                if (tr.flips >= this.flipsToTrigger) {
                    this.forceDamping();
                    tr.flips = 0;
                }
            } else if (absD > this.absTol) {
                tr.flips = 0;
            }
            tr.prev = val;
            tr.prevDelta = delta;
            return this.beStepsRemaining > 0;
        }
    }

    const Stability = {
        TrapezoidalRingingGuard,

        sanitizeFinite(val, fallback = 0) {
            return Number.isFinite(val) ? val : fallback;
        },

        sanitizeVector(vec, fallback = 0) {
            if (!vec || !vec.length) return 0;
            let fixed = 0;
            for (let i = 0; i < vec.length; i++) {
                if (!Number.isFinite(vec[i])) {
                    vec[i] = fallback;
                    fixed++;
                }
            }
            return fixed;
        },

        // Detects opposing Newton 2-cycle steps and recommends 0.5x damping
        newtonDampCheck(dxCur, dxPrev) {
            if (!dxCur || !dxPrev || dxCur.length !== dxPrev.length) return 1.0;
            let dot = 0, nCur = 0, nPrev = 0;
            for (let i = 0; i < dxCur.length; i++) {
                const a = dxCur[i];
                const b = dxPrev[i];
                if (!Number.isFinite(a) || !Number.isFinite(b)) return 0.5;
                dot += a * b;
                nCur += a * a;
                nPrev += b * b;
            }
            if (nCur <= 1e-24 || nPrev <= 1e-24) return 1.0;
            const normCur = Math.sqrt(nCur);
            const normPrev = Math.sqrt(nPrev);
            if (dot < -0.5 * normCur * normPrev && normCur >= 0.45 * normPrev) {
                return 0.5;
            }
            return 1.0;
        },

        // SPICE solution-vector convergence check (RELTOL * max(|x_k|, |x_{k-1}|) + VNTOL/ABSTOL)
        checkNodeConvergence(xNew, xOld, nodeCount, { reltol = 1e-4, vntol = 1e-6, abstol = 1e-11 } = {}) {
            if (!xNew || !xOld || xNew.length !== xOld.length) return false;
            const n = xNew.length;
            const vLim = Number.isFinite(nodeCount) ? nodeCount : n;
            for (let i = 0; i < n; i++) {
                const a = xNew[i], b = xOld[i];
                if (!Number.isFinite(a) || !Number.isFinite(b)) return false;
                const tol = reltol * Math.max(Math.abs(a), Math.abs(b)) + (i < vLim ? vntol : abstol);
                if (Math.abs(a - b) > tol) return false;
            }
            return true;
        },

        // SPICE nonlinear branch-current consistency check: |i_hat - i_eval| <= RELTOL*max(|i_hat|, |i_eval|) + ABSTOL
        checkBranchCurrentConvergence(iHat, iEval, { reltol = 1e-3, abstol = 1e-10 } = {}) {
            if (!Number.isFinite(iHat) || !Number.isFinite(iEval)) return false;
            const tol = reltol * Math.max(Math.abs(iHat), Math.abs(iEval)) + abstol;
            return Math.abs(iHat - iEval) <= tol;
        },

        // Divided-difference Local Truncation Error (LTE) timestep estimator (BE order 1: C1=1/2; Trap order 2: C2=1/12)
        estimateLTEStep(qHistory, hHistory, iCur, iPrev, order = 2, { reltol = 1e-3, abstol = 1e-12, chgtol = 1e-14, trtol = 7.0 } = {}) {
            const p = order === 1 ? 1 : 2;
            if (!qHistory || qHistory.length < p + 2 || !hHistory || hHistory.length < p + 1) return Infinity;
            const h0 = Math.max(1e-15, hHistory[0]);
            const tolI = abstol + reltol * Math.max(Math.abs(iCur || 0), Math.abs(iPrev || 0));
            const tolQ = (reltol * Math.max(Math.abs(qHistory[0] || 0), Math.abs(qHistory[1] || 0), chgtol)) / h0;
            const tol = Math.max(tolI, tolQ);
            const d = qHistory.slice(0, p + 2);
            const tau = hHistory.slice(0, p + 1);
            for (let j = p; j >= 0; j--) {
                for (let m = 0; m <= j; m++) {
                    d[m] = (d[m] - d[m + 1]) / Math.max(1e-15, tau[m]);
                }
                if (j > 0) {
                    for (let m = 0; m <= j - 1; m++) tau[m] = tau[m + 1] + hHistory[m];
                }
            }
            const cp = p === 1 ? 0.5 : (1 / 12);
            const denom = Math.max(abstol, cp * Math.abs(d[0]));
            const ratio = (trtol * tol) / denom;
            return p === 1 ? ratio : Math.sqrt(Math.max(0, ratio));
        }
    };

    // ─── 3d. Waveform Generator, Phase Continuity & Rolling AC RMS ────────
    class RollingRMS {
        constructor(capacity = 256, maxWindowSec = 0.12) {
            this.capacity = capacity;
            this.maxWindowSec = maxWindowSec;
            this.dts = new Float64Array(capacity);
            this.vals = new Float64Array(capacity);
            this.head = 0;
            this.count = 0;
        }

        clear() {
            this.head = 0;
            this.count = 0;
        }

        push(dt, val) {
            const h = Number.isFinite(dt) && dt > 0 ? dt : 1e-3;
            const v = Number.isFinite(val) ? val : 0;
            this.dts[this.head] = h;
            this.vals[this.head] = v;
            this.head = (this.head + 1) % this.capacity;
            if (this.count < this.capacity) this.count++;
        }

        getStats(windowSec = this.maxWindowSec) {
            if (this.count === 0) return { rms: 0, mean: 0, vpp: 0, min: 0, max: 0, span: 0 };
            let span = 0, sumV = 0, sumV2 = 0;
            let min = Infinity, max = -Infinity;
            for (let k = 0; k < this.count; k++) {
                const idx = (this.head - 1 - k + this.capacity) % this.capacity;
                const h = this.dts[idx];
                const v = this.vals[idx];
                span += h;
                sumV += v * h;
                sumV2 += v * v * h;
                if (v < min) min = v;
                if (v > max) max = v;
                if (span >= windowSec && k >= 12) break;
            }
            if (span <= 0) return { rms: 0, mean: 0, vpp: 0, min: 0, max: 0, span: 0 };
            return {
                rms: Math.sqrt(Math.max(0, sumV2 / span)),
                mean: sumV / span,
                vpp: max - min,
                min,
                max,
                span
            };
        }

        getRMS(windowSec = this.maxWindowSec) {
            return this.getStats(windowSec).rms;
        }
    }

    const WaveGenerator = {
        RollingRMS,

        evalWave(waveform, timeSec, opts = {}) {
            const amp = opts.amplitude !== undefined
                ? opts.amplitude
                : (opts.vpp !== undefined ? opts.vpp * 0.5 : 5);
            const freq = Math.max(0, opts.frequency || 0);
            const phaseRad = Number.isFinite(opts.phaseRad) ? opts.phaseRad : 0;
            const offset = Number.isFinite(opts.offset) ? opts.offset : 0;
            const t = Number.isFinite(timeSec) ? timeSec : 0;
            const theta = 2 * Math.PI * freq * t + phaseRad;
            const kind = String(waveform || 'sine').toLowerCase();
            let norm = 0;
            if (kind === 'square') {
                norm = Math.sin(theta) >= 0 ? 1 : -1;
            } else if (kind === 'triangle') {
                // Normalized phase in [0, 1)
                let u = (theta / (2 * Math.PI)) % 1;
                if (u < 0) u += 1;
                // Starts at 0, peaks +1 at 0.25, -1 at 0.75 (in-phase with sin)
                if (u < 0.25) norm = 4 * u;
                else if (u < 0.75) norm = 2 - 4 * u;
                else norm = 4 * u - 4;
            } else {
                norm = Math.sin(theta);
            }
            return offset + amp * norm;
        },

        // Adjusts phaseRad so live frequency edits have zero instantaneous phase jump
        continuePhase(oldFreq, newFreq, timeSec, oldPhaseRad = 0) {
            const t = Number.isFinite(timeSec) ? timeSec : 0;
            const curTheta = 2 * Math.PI * (oldFreq || 0) * t + (oldPhaseRad || 0);
            let nextPhase = curTheta - 2 * Math.PI * (newFreq || 0) * t;
            const twoPi = 2 * Math.PI;
            nextPhase = ((nextPhase % twoPi) + twoPi) % twoPi;
            return nextPhase;
        },

        // Maps physical AC frequency (up to 20 kHz+) into a perceptually readable visual
        // back-and-forth oscillation rate (Hz) for 60 FPS canvas current markers:
        // - <= 1.5 Hz: 1:1 exact visual motion
        // - > 1.5 Hz: monotonic logarithmic scaling up to ~5.8 Hz at 20 kHz so higher kHz
        //   clearly animates faster without aliasing or turning into an unreadable blur.
        perceptualACVisualFreq(realFreqHz) {
            const f = Math.abs(Number(realFreqHz) || 0);
            if (f <= 1.5) return f;
            return 1.5 + 1.04 * Math.log10(f / 1.5);
        }
    };

    // ─── 4. Mixed-Signal Bridge (TTL / CMOS / Schmitt Families) ───────────
    const LOGIC_FAMILIES = Object.freeze({
        TTL: Object.freeze({
            id: 'TTL',
            vccMin: 4.0,
            vccMax: 5.75,
            burnoutV: 6.5,
            vIL: 0.8,
            vIH: 2.0,
            schmitt: false,
            rOutHi: 55,
            rOutLo: 15,
            rWeakPull: 100000
        }),
        SCHMITT: Object.freeze({
            id: 'SCHMITT',
            vccMin: 4.0,
            vccMax: 5.75,
            burnoutV: 6.5,
            vIL: 0.9,
            vIH: 1.7,
            schmitt: true,
            rOutHi: 55,
            rOutLo: 15,
            rWeakPull: 100000
        }),
        CMOS: Object.freeze({
            id: 'CMOS',
            vccMin: 2.7,
            vccMax: 15.5,
            burnoutV: 18.0,
            vILFrac: 0.30,
            vIHFrac: 0.70,
            schmitt: false,
            rOutHi: 45,
            rOutLo: 40,
            rWeakPull: 100000
        })
    });

    const SCHMITT_MODELS = new Set(['7413', '7414', '7418', '7419', '7424', '74132']);
    const CMOS_MODELS = new Set(['4017', '744060', '744094']);

    const MixedSignalBridge = {
        FAMILIES: LOGIC_FAMILIES,

        getFamily(model, spec) {
            if (spec && spec.family && LOGIC_FAMILIES[spec.family]) return LOGIC_FAMILIES[spec.family];
            if (SCHMITT_MODELS.has(model)) return LOGIC_FAMILIES.SCHMITT;
            if (CMOS_MODELS.has(model)) return LOGIC_FAMILIES.CMOS;
            return LOGIC_FAMILIES.TTL;
        },

        getThresholds(family, vSupply = 5.0) {
            const vcc = Math.max(1.5, vSupply);
            if (family.vILFrac !== undefined) {
                return { vIL: family.vILFrac * vcc, vIH: family.vIHFrac * vcc };
            }
            return { vIL: family.vIL, vIH: family.vIH };
        },

        // Dual-threshold hysteresis classifier:
        // - Above vIH => 1
        // - Below vIL => 0
        // - Inside [vIL, vIH] => preserves previous logic state when hysteresis/Schmitt is enabled,
        //   or returns null (forbidden zone) if no prior valid state exists.
        classifyVoltage(vRel, prevState, family, vSupply = 5.0, useHysteresis = true) {
            if (!Number.isFinite(vRel)) return null;
            const { vIL, vIH } = this.getThresholds(family, vSupply);
            if (vRel >= vIH) return 1;
            if (vRel <= vIL) return 0;
            if ((useHysteresis || family.schmitt) && (prevState === 0 || prevState === 1)) {
                return prevState;
            }
            return null;
        },

        isPowerValid(vSupply, family) {
            return {
                powered: vSupply >= family.vccMin && vSupply <= family.burnoutV,
                burnedOut: vSupply > family.burnoutV,
                brownout: vSupply > 0.3 && vSupply < family.vccMin
            };
        }
    };

    // ─── 5. Native Mixed-Signal NE555 Core ────────────────────────────────
    // Models the physical internal 5k-5k-5k resistor ladder, active-low Reset,
    // Trigger (< vCtrl/2) & Threshold (> vCtrl) comparators, SR flip-flop,
    // rail-referenced Pin 3 output, and open-collector Pin 7 discharge transistor.
    const NE555Core = {
        R_DIVIDER: 5000,
        R_OUT_HI: 25,
        R_OUT_LO: 15,
        R_DISCH_ON: 10,
        V_OUT_DROP: 1.2, // Bipolar Darlington output drop below VCC

        // Evaluate NE555 SR latch state from live nodal voltages (convergent within step!)
        // Supports triggerSuppressed when Reset (Pin 4) and Trigger (Pin 2) are active together.
        evaluateLatch(prevQ, { vVcc, vGnd, vCtrl, vThrs, vTrig, vRst, rstConnected = false, prevTriggerSuppressed = false }) {
            const vSup = vVcc - vGnd;
            if (!Number.isFinite(vSup) || vSup < 2.5) {
                return { q: 0, vHi: 0, vLo: 0, resetActive: true, triggerSuppressed: false };
            }
            const ctrlRel = Number.isFinite(vCtrl) ? (vCtrl - vGnd) : (vSup * 2 / 3);
            const vHi = Math.max(0.05, Math.min(vSup, ctrlRel));
            const vLo = vHi * 0.5;

            const trigRel = Number.isFinite(vTrig) ? (vTrig - vGnd) : vSup;
            const thrsRel = Number.isFinite(vThrs) ? (vThrs - vGnd) : 0;
            const triggered = trigRel < vLo;

            const rstRel = rstConnected && Number.isFinite(vRst) ? (vRst - vGnd) : vSup;
            if (rstRel < 0.7) {
                return { q: 0, vHi, vLo, resetActive: true, triggerSuppressed: triggered };
            }

            // Real NE555 comparator priority: Reset > Trigger (< vCtrl/2) > Threshold (> vCtrl)
            let q = prevQ ? 1 : 0;
            if (thrsRel > vHi) q = 0;
            if (triggered || prevTriggerSuppressed) q = 1;

            return { q, vHi, vLo, resetActive: false, triggerSuppressed: false };
        },

        // Compute adaptive substep count so RC transitions never overshoot 1/3 or 2/3 Vcc
        recommendedSubsteps(dt, rMinOhms, capF, maxSteps = 48) {
            if (!Number.isFinite(dt) || dt <= 0 || !Number.isFinite(capF) || capF <= 0) return 1;
            const tau = Math.max(1e-6, Math.max(100, rMinOhms) * capF);
            // Target <= 1/8th of tau per substep for crisp threshold crossing accuracy
            const desired = Math.ceil(dt / (tau * 0.125));
            return Math.max(1, Math.min(maxSteps, desired));
        }
    };

    // ─── 6. Time-Stamped Triggered Scope Ring Buffer ──────────────────────
    class ScopeRingBuffer {
        constructor(capacity = 512) {
            this.capacity = capacity;
            this.times = new Float64Array(capacity);
            this.values = new Float64Array(capacity);
            this.head = 0;
            this.count = 0;
            this.simTime = 0;
        }

        clear() {
            this.head = 0;
            this.count = 0;
            this.simTime = 0;
        }

        push(dt, voltage) {
            this.simTime += Math.max(0, dt || 0);
            this.times[this.head] = this.simTime;
            this.values[this.head] = Number.isFinite(voltage) ? voltage : 0;
            this.head = (this.head + 1) % this.capacity;
            if (this.count < this.capacity) this.count++;
        }

        // Extract a rising-edge trigger-stabilized array of length `outLen` for crisp rendering
        getTriggeredTrace(outLen = 120) {
            if (this.count === 0) return { samples: [], vMin: 0, vMax: 0, vpp: 0, freqHz: 0 };
            const ordered = new Float64Array(this.count);
            const orderedT = new Float64Array(this.count);
            const start = (this.head - this.count + this.capacity) % this.capacity;
            let vMin = Infinity, vMax = -Infinity;
            for (let i = 0; i < this.count; i++) {
                const idx = (start + i) % this.capacity;
                const v = this.values[idx];
                ordered[i] = v;
                orderedT[i] = this.times[idx];
                if (v < vMin) vMin = v;
                if (v > vMax) vMax = v;
            }
            const vpp = vMax - vMin;
            const mid = (vMin + vMax) * 0.5;
            const hyst = Math.max(0.05, vpp * 0.08);

            // Detect rising mid-crossings for frequency estimate & trigger alignment
            const crossings = [];
            let armed = ordered[0] < mid - hyst;
            for (let i = 1; i < this.count; i++) {
                if (!armed && ordered[i] < mid - hyst) armed = true;
                else if (armed && ordered[i] >= mid + hyst) {
                    crossings.push(i);
                    armed = false;
                }
            }

            let freqHz = 0;
            if (crossings.length >= 2) {
                const tFirst = orderedT[crossings[0]];
                const tLast = orderedT[crossings[crossings.length - 1]];
                if (tLast > tFirst) freqHz = (crossings.length - 1) / (tLast - tFirst);
            }

            // Pick a stable rising trigger index with at least `outLen` samples remaining
            let trigIdx = Math.max(0, this.count - outLen);
            if (vpp > 0.15 && crossings.length >= 1) {
                for (let k = crossings.length - 1; k >= 0; k--) {
                    if (this.count - crossings[k] >= Math.min(outLen, this.count)) {
                        trigIdx = crossings[k];
                        break;
                    }
                }
            }

            const avail = Math.min(outLen, this.count - trigIdx);
            const samples = new Array(avail);
            for (let i = 0; i < avail; i++) samples[i] = ordered[trigIdx + i];
            return { samples, vMin, vMax, vpp, freqHz };
        }
    }

    const api = {
        GMIN,
        factorLU,
        solveFactoredLU,
        solveDenseEquilibrated,
        MNASystem,
        IslandNodalSolver,
        ReactiveCompanion,
        Nonlinear,
        Stability,
        WaveGenerator,
        MixedSignalBridge,
        NE555Core,
        ScopeRingBuffer
    };

    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    else root.SimCore = api;
})(typeof window !== 'undefined' ? window : globalThis);
