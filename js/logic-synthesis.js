(function (root) {
    'use strict';
    const L = typeof module !== 'undefined' && module.exports
        ? require('./logic-simplify.js')
        : (root.LogicLab || (root.LogicLab = {}));

    // Deterministic column X positions (multiples of 24px grid)
    const COL_X = {
        input: -312,
        inverter: -144,
        term: 48,
        chunk: 216,
        chunkInv: 336,
        combine: 240,
        combineDeep: 456,
        output: 408,
        outputDeep: 600
    };

    function createInverterGate(doc, mode, x, y, srcNodeId) {
        if (mode === 'nand') {
            const g = L.createGate('NAND', x, y, 2);
            doc.gates.push(g);
            L.connectWire(doc, { nodeId: srcNodeId, pin: 'out' }, { nodeId: g.id, pin: 'in0' });
            L.connectWire(doc, { nodeId: srcNodeId, pin: 'out' }, { nodeId: g.id, pin: 'in1' });
            return g.id;
        }
        if (mode === 'nor') {
            const g = L.createGate('NOR', x, y, 2);
            doc.gates.push(g);
            L.connectWire(doc, { nodeId: srcNodeId, pin: 'out' }, { nodeId: g.id, pin: 'in0' });
            L.connectWire(doc, { nodeId: srcNodeId, pin: 'out' }, { nodeId: g.id, pin: 'in1' });
            return g.id;
        }
        const g = L.createGate('NOT', x, y, 1);
        doc.gates.push(g);
        L.connectWire(doc, { nodeId: srcNodeId, pin: 'out' }, { nodeId: g.id, pin: 'in0' });
        return g.id;
    }

    function synthesizeCircuit(sourceDoc, { mode = 'sop', targetOutputName = null } = {}) {
        if (!L.simplify || !L.evaluateCircuit) {
            throw new Error('Simplifier and evaluator are required for circuit synthesis.');
        }

        const evaluation = L.evaluateCircuit(sourceDoc);
        const compareByOrder = (orderList) => (a, b) => {
            const ia = orderList.indexOf(a.name);
            const ib = orderList.indexOf(b.name);
            if (ia >= 0 && ib >= 0) return ia - ib;
            if (ia >= 0) return -1;
            if (ib >= 0) return 1;
            return String(a.name).localeCompare(String(b.name));
        };
        const sortedInputs = [...sourceDoc.inputs].sort(compareByOrder(L.INPUT_NAMES));
        const allOutputs = [...sourceDoc.outputs].sort(compareByOrder(L.OUTPUT_NAMES));
        const outputsToBuild = targetOutputName
            ? allOutputs.filter(o => o.name === targetOutputName)
            : allOutputs;

        const validOutputs = outputsToBuild.filter(o => {
            const n = evaluation.nodes.get(o.id);
            return Boolean(n && n.valid && !n.loop);
        });

        if (!validOutputs.length) {
            throw new Error('Connect at least one valid, loop-free output before converting.');
        }

        const vars = sortedInputs.map(i => i.name);
        const nextDoc = L.blank();
        nextDoc.view = L.clone(sourceDoc.view || { panX: 0, panY: 0, zoom: 1 });

        const inputMap = new Map();
        const inCount = sortedInputs.length;
        sortedInputs.forEach((inp, idx) => {
            const y = L.snapValue((idx - (inCount - 1) / 2) * 96);
            const created = L.createInput(nextDoc, COL_X.input, y, inp.name, inp.value, { allowCustomName: true });
            nextDoc.inputs.push(created);
            inputMap.set(inp.name, created.id);
        });

        const inverterMap = new Map();
        let invIndex = 0;
        function getLiteralSignal(varName, negated) {
            const rawId = inputMap.get(varName);
            if (!negated) return rawId;
            if (inverterMap.has(varName)) return inverterMap.get(varName);
            const varIdx = vars.indexOf(varName);
            const baseY = varIdx >= 0
                ? L.snapValue((varIdx - (inCount - 1) / 2) * 96 + 24)
                : L.snapValue((invIndex++) * 72);
            const invId = createInverterGate(nextDoc, mode, COL_X.inverter, baseY, rawId);
            inverterMap.set(varName, invId);
            return invId;
        }

        const plans = validOutputs.map(out => {
            const mask16 = evaluation.nodes.get(out.id).mask;
            const simp = L.simplify({ vars, mask16 });
            return { out, mask16, simp };
        });

        const needsDeepStage = plans.some(p => {
            const list = mode === 'pos' || mode === 'nor' ? p.simp.pos.clauses : p.simp.sop.terms;
            return list.length > 4;
        });

        const combineX = needsDeepStage ? COL_X.combineDeep : COL_X.combine;
        const outputX = needsDeepStage ? COL_X.outputDeep : COL_X.output;

        let termRowCursor = 0;
        const totalTermsEstimate = plans.reduce((acc, p) => {
            const list = mode === 'pos' || mode === 'nor' ? p.simp.pos.clauses : p.simp.sop.terms;
            return acc + Math.max(1, list.length);
        }, 0);

        const nextTermY = () => {
            const y = L.snapValue((termRowCursor - (totalTermsEstimate - 1) / 2) * 72);
            termRowCursor++;
            return y;
        };

        const sharedTermGateMap = new Map();

        plans.forEach((plan, outIdx) => {
            const { out, simp } = plan;
            const outY = L.snapValue((outIdx - (plans.length - 1) / 2) * 120);
            const outNode = L.createOutput(nextDoc, outputX, outY, out.name, { allowCustomName: true });
            nextDoc.outputs.push(outNode);

            const form = (mode === 'pos' || mode === 'nor') ? simp.pos : simp.sop;
            const items = (mode === 'pos' || mode === 'nor') ? form.clauses : form.terms;

            if (form.constant === 0 || form.constant === 1) {
                const cY = nextTermY();
                const cNode = L.createConst(form.constant, COL_X.term, cY);
                nextDoc.consts.push(cNode);
                L.connectWire(nextDoc, { nodeId: cNode.id, pin: 'out' }, { nodeId: outNode.id, pin: 'in0' });
                return;
            }

            if (mode === 'sop' || mode === 'pos') {
                const termGateType = mode === 'sop' ? 'AND' : 'OR';
                const combineGateType = mode === 'sop' ? 'OR' : 'AND';

                const termSignals = items.map(item => {
                    if (item.literals.length === 1) {
                        const lit = item.literals[0];
                        return getLiteralSignal(lit.var, lit.negated);
                    }
                    const cacheKey = `${mode}:${termGateType}:${item.literals.map(l => (l.negated ? '!' : '') + l.var).join(',')}`;
                    if (sharedTermGateMap.has(cacheKey)) return sharedTermGateMap.get(cacheKey);

                    const g = L.createGate(termGateType, COL_X.term, nextTermY(), item.literals.length);
                    nextDoc.gates.push(g);
                    item.literals.forEach((lit, idx) => {
                        const sigId = getLiteralSignal(lit.var, lit.negated);
                        L.connectWire(nextDoc, { nodeId: sigId, pin: 'out' }, { nodeId: g.id, pin: `in${idx}` });
                    });
                    sharedTermGateMap.set(cacheKey, g.id);
                    return g.id;
                });

                if (termSignals.length === 1) {
                    L.connectWire(nextDoc, { nodeId: termSignals[0], pin: 'out' }, { nodeId: outNode.id, pin: 'in0' });
                } else if (termSignals.length <= 4) {
                    const comb = L.createGate(combineGateType, combineX, outY, termSignals.length);
                    nextDoc.gates.push(comb);
                    termSignals.forEach((sigId, idx) => {
                        L.connectWire(nextDoc, { nodeId: sigId, pin: 'out' }, { nodeId: comb.id, pin: `in${idx}` });
                    });
                    L.connectWire(nextDoc, { nodeId: comb.id, pin: 'out' }, { nodeId: outNode.id, pin: 'in0' });
                } else {
                    const chunkSignals = [];
                    for (let i = 0; i < termSignals.length; i += 4) {
                        const slice = termSignals.slice(i, i + 4);
                        if (slice.length === 1) {
                            chunkSignals.push(slice[0]);
                        } else {
                            const cg = L.createGate(combineGateType, COL_X.chunk, outY + (i === 0 ? -48 : 48), slice.length);
                            nextDoc.gates.push(cg);
                            slice.forEach((sigId, idx) => {
                                L.connectWire(nextDoc, { nodeId: sigId, pin: 'out' }, { nodeId: cg.id, pin: `in${idx}` });
                            });
                            chunkSignals.push(cg.id);
                        }
                    }
                    const finalGate = L.createGate(combineGateType, combineX, outY, chunkSignals.length);
                    nextDoc.gates.push(finalGate);
                    chunkSignals.forEach((sigId, idx) => {
                        L.connectWire(nextDoc, { nodeId: sigId, pin: 'out' }, { nodeId: finalGate.id, pin: `in${idx}` });
                    });
                    L.connectWire(nextDoc, { nodeId: finalGate.id, pin: 'out' }, { nodeId: outNode.id, pin: 'in0' });
                }
                return;
            }

            const uType = mode === 'nand' ? 'NAND' : 'NOR';

            if (items.length === 1) {
                const only = items[0];
                if (only.literals.length === 1) {
                    const lit = only.literals[0];
                    const sigId = getLiteralSignal(lit.var, lit.negated);
                    L.connectWire(nextDoc, { nodeId: sigId, pin: 'out' }, { nodeId: outNode.id, pin: 'in0' });
                } else {
                    const first = L.createGate(uType, COL_X.term, nextTermY(), only.literals.length);
                    nextDoc.gates.push(first);
                    only.literals.forEach((lit, idx) => {
                        const sigId = getLiteralSignal(lit.var, lit.negated);
                        L.connectWire(nextDoc, { nodeId: sigId, pin: 'out' }, { nodeId: first.id, pin: `in${idx}` });
                    });
                    const secondId = createInverterGate(nextDoc, mode, combineX, outY, first.id);
                    L.connectWire(nextDoc, { nodeId: secondId, pin: 'out' }, { nodeId: outNode.id, pin: 'in0' });
                }
                return;
            }

            const barItemSignals = items.map(item => {
                if (item.literals.length === 1) {
                    const lit = item.literals[0];
                    return getLiteralSignal(lit.var, !lit.negated);
                }
                const cacheKey = `${mode}:${uType}:${item.literals.map(l => (l.negated ? '!' : '') + l.var).join(',')}`;
                if (sharedTermGateMap.has(cacheKey)) return sharedTermGateMap.get(cacheKey);

                const g = L.createGate(uType, COL_X.term, nextTermY(), item.literals.length);
                nextDoc.gates.push(g);
                item.literals.forEach((lit, idx) => {
                    const sigId = getLiteralSignal(lit.var, lit.negated);
                    L.connectWire(nextDoc, { nodeId: sigId, pin: 'out' }, { nodeId: g.id, pin: `in${idx}` });
                });
                sharedTermGateMap.set(cacheKey, g.id);
                return g.id;
            });

            if (barItemSignals.length <= 4) {
                const comb = L.createGate(uType, combineX, outY, barItemSignals.length);
                nextDoc.gates.push(comb);
                barItemSignals.forEach((sigId, idx) => {
                    L.connectWire(nextDoc, { nodeId: sigId, pin: 'out' }, { nodeId: comb.id, pin: `in${idx}` });
                });
                L.connectWire(nextDoc, { nodeId: comb.id, pin: 'out' }, { nodeId: outNode.id, pin: 'in0' });
            } else {
                const chunkBarSignals = [];
                for (let i = 0; i < barItemSignals.length; i += 4) {
                    const slice = barItemSignals.slice(i, i + 4);
                    if (slice.length === 1) {
                        chunkBarSignals.push(slice[0]);
                    } else {
                        const rowOffset = i === 0 ? -48 : 48;
                        const cg = L.createGate(uType, COL_X.chunk, outY + rowOffset, slice.length);
                        nextDoc.gates.push(cg);
                        slice.forEach((sigId, idx) => {
                            L.connectWire(nextDoc, { nodeId: sigId, pin: 'out' }, { nodeId: cg.id, pin: `in${idx}` });
                        });
                        const invCgId = createInverterGate(nextDoc, mode, COL_X.chunkInv, outY + rowOffset, cg.id);
                        chunkBarSignals.push(invCgId);
                    }
                }
                const finalGate = L.createGate(uType, combineX, outY, chunkBarSignals.length);
                nextDoc.gates.push(finalGate);
                chunkBarSignals.forEach((sigId, idx) => {
                    L.connectWire(nextDoc, { nodeId: sigId, pin: 'out' }, { nodeId: finalGate.id, pin: `in${idx}` });
                });
                L.connectWire(nextDoc, { nodeId: finalGate.id, pin: 'out' }, { nodeId: outNode.id, pin: 'in0' });
            }
        });

        const unconnectedOutputs = outputsToBuild.filter(o => !validOutputs.includes(o));
        unconnectedOutputs.forEach((out, idx) => {
            const outY = L.snapValue(((plans.length + idx) - (outputsToBuild.length - 1) / 2) * 120);
            const outNode = L.createOutput(nextDoc, outputX, outY, out.name, { allowCustomName: true });
            nextDoc.outputs.push(outNode);
        });

        const verifyEval = L.evaluateCircuit(nextDoc);
        for (const plan of plans) {
            const newOut = nextDoc.outputs.find(o => o.name === plan.out.name);
            const newRes = newOut ? verifyEval.nodes.get(newOut.id) : null;
            if (!newRes || !newRes.valid || newRes.mask !== plan.mask16) {
                throw new Error(`Synthesis verification failed for output ${plan.out.name}.`);
            }
        }

        return nextDoc;
    }

    // -------------------------------------------------------------------------
    // Multi-Level Factored AST Synthesis & Balanced 2-Input Decomposition
    // -------------------------------------------------------------------------

    function collectVarsInOrder(ast, out = [], seen = new Set()) {
        if (!ast) return out;
        if (ast.kind === 'var' && !seen.has(ast.name)) {
            seen.add(ast.name);
            out.push(ast.name);
        } else if (ast.kind === 'gate' && Array.isArray(ast.args)) {
            for (const c of ast.args) collectVarsInOrder(c, out, seen);
        }
        return out;
    }

    function synthesizeFromAst(targetName = 'F', ast, opts = {}) {
        if (!ast) throw new Error('AST is required for synthesis');
        const twoInputOnly = Boolean(opts.twoInputOnly);
        const mode = opts.mode === 'nand' ? 'nand' : (opts.mode === 'nor' ? 'nor' : 'mixed');
        const doc = opts.existingDoc ? opts.existingDoc : L.blank();
        const outName = targetName || opts.targetOutputName || 'F';

        const vars = Array.isArray(opts.vars) && opts.vars.length ? opts.vars : collectVarsInOrder(ast);
        const inputByName = new Map();
        for (const inp of doc.inputs) inputByName.set(inp.name, inp);

        const missingVars = vars.filter(v => !inputByName.has(v));
        const startInIdx = doc.inputs.length;
        missingVars.forEach((vName, i) => {
            const y = L.snapValue((startInIdx + i - (vars.length - 1) / 2) * 72);
            const inp = L.createInput(doc, COL_X.input, y, vName, 0, { allowCustomName: true });
            if (inp) {
                doc.inputs.push(inp);
                inputByName.set(vName, inp);
            }
        });

        let outNode = doc.outputs.find(o => o.name === outName);
        if (!outNode) {
            outNode = L.createOutput(doc, COL_X.output, 0, outName, { allowCustomName: true });
            doc.outputs.push(outNode);
        } else {
            // Disconnect existing wire feeding this output
            doc.wires = doc.wires.filter(w => !(w.to?.nodeId === outNode.id && w.to?.pin === 'in0'));
        }

        const newGates = [];
        const newConsts = [];
        const depthMemo = new Map();

        function spawnGate(type, inputsList) {
            const fanIn = type === 'NOT' || type === 'BUF' ? 1 : Math.max(2, inputsList.length);
            const maxDepth = inputsList.reduce((m, s) => Math.max(m, s.depth), 0);
            const depth = maxDepth + 1;
            const g = L.createGate(type, 0, 0, fanIn);
            doc.gates.push(g);
            newGates.push({ gate: g, depth });
            inputsList.forEach((sig, idx) => {
                L.connectWire(doc, { nodeId: sig.nodeId, pin: 'out' }, { nodeId: g.id, pin: `in${idx}` });
            });
            return { nodeId: g.id, depth };
        }

        function spawnNot(sig) {
            if (mode === 'nand') return spawnGate('NAND', [sig, sig]);
            if (mode === 'nor') return spawnGate('NOR', [sig, sig]);
            return spawnGate('NOT', [sig]);
        }

        function spawnBalanced(op, signals) {
            if (signals.length === 1) return signals[0];
            const limit = twoInputOnly ? 2 : 16;
            if (signals.length <= limit) {
                return spawnGate(op, signals);
            }
            // Balanced tree of 2-input (or 16-input) gates
            let cur = signals.slice();
            while (cur.length > 1) {
                const next = [];
                for (let i = 0; i < cur.length; i += limit) {
                    const chunk = cur.slice(i, i + limit);
                    if (chunk.length === 1) next.push(chunk[0]);
                    else next.push(spawnGate(op, chunk));
                }
                cur = next;
            }
            return cur[0];
        }

        function lowerNode(node) {
            if (!node || node.kind === 'const') {
                const val = node ? (node.value ? 1 : 0) : 0;
                const c = L.createConst(val, COL_X.input, L.snapValue(newConsts.length * 72));
                doc.consts.push(c);
                newConsts.push(c);
                return { nodeId: c.id, depth: 0 };
            }
            if (node.kind === 'var') {
                let inp = inputByName.get(node.name);
                if (!inp) {
                    inp = L.createInput(doc, COL_X.input, 0, node.name, 0, { allowCustomName: true });
                    doc.inputs.push(inp);
                    inputByName.set(node.name, inp);
                }
                return { nodeId: inp.id, depth: 0 };
            }
            if (node.kind === 'gate') {
                const op = node.op;
                const args = (node.args || []).map(lowerNode);
                if (op === 'BUF') return args[0];
                if (op === 'NOT') return spawnNot(args[0]);

                if (mode === 'mixed') {
                    if (op === 'AND' || op === 'OR' || op === 'XOR') {
                        return spawnBalanced(op, args);
                    }
                    if (op === 'NAND' || op === 'NOR' || op === 'XNOR') {
                        if (!twoInputOnly || args.length === 2) {
                            return spawnGate(op, args);
                        }
                        const baseOp = op === 'NAND' ? 'AND' : (op === 'NOR' ? 'OR' : 'XOR');
                        const inner = spawnBalanced(baseOp, args);
                        return spawnNot(inner);
                    }
                    return spawnGate(op, args);
                }

                if (mode === 'nand') {
                    const makeNandAnd = list => {
                        if (list.length === 1) return list[0];
                        if (!twoInputOnly || list.length === 2) {
                            return spawnNot(spawnGate('NAND', list));
                        }
                        let cur = list.slice();
                        while (cur.length > 1) {
                            const next = [];
                            for (let i = 0; i < cur.length; i += 2) {
                                const ch = cur.slice(i, i + 2);
                                next.push(ch.length === 1 ? ch[0] : spawnNot(spawnGate('NAND', ch)));
                            }
                            cur = next;
                        }
                        return cur[0];
                    };
                    const makeNandOr = list => {
                        if (list.length === 1) return list[0];
                        if (!twoInputOnly || list.length === 2) {
                            return spawnGate('NAND', list.map(spawnNot));
                        }
                        let cur = list.slice();
                        while (cur.length > 1) {
                            const next = [];
                            for (let i = 0; i < cur.length; i += 2) {
                                const ch = cur.slice(i, i + 2);
                                next.push(ch.length === 1 ? ch[0] : spawnGate('NAND', ch.map(spawnNot)));
                            }
                            cur = next;
                        }
                        return cur[0];
                    };
                    const makeNandXor2 = (a, b) => {
                        const n1 = spawnGate('NAND', [a, b]);
                        const n2 = spawnGate('NAND', [a, n1]);
                        const n3 = spawnGate('NAND', [n1, b]);
                        return spawnGate('NAND', [n2, n3]);
                    };

                    if (op === 'AND') return makeNandAnd(args);
                    if (op === 'NAND') return twoInputOnly && args.length > 2 ? spawnNot(makeNandAnd(args)) : spawnGate('NAND', args);
                    if (op === 'OR') return makeNandOr(args);
                    if (op === 'NOR') return spawnNot(makeNandOr(args));
                    if (op === 'XOR' || op === 'XNOR') {
                        let acc = args[0];
                        for (let i = 1; i < args.length; i++) acc = makeNandXor2(acc, args[i]);
                        return op === 'XNOR' ? spawnNot(acc) : acc;
                    }
                }

                if (mode === 'nor') {
                    const makeNorOr = list => {
                        if (list.length === 1) return list[0];
                        if (!twoInputOnly || list.length === 2) {
                            return spawnNot(spawnGate('NOR', list));
                        }
                        let cur = list.slice();
                        while (cur.length > 1) {
                            const next = [];
                            for (let i = 0; i < cur.length; i += 2) {
                                const ch = cur.slice(i, i + 2);
                                next.push(ch.length === 1 ? ch[0] : spawnNot(spawnGate('NOR', ch)));
                            }
                            cur = next;
                        }
                        return cur[0];
                    };
                    const makeNorAnd = list => {
                        if (list.length === 1) return list[0];
                        if (!twoInputOnly || list.length === 2) {
                            return spawnGate('NOR', list.map(spawnNot));
                        }
                        let cur = list.slice();
                        while (cur.length > 1) {
                            const next = [];
                            for (let i = 0; i < cur.length; i += 2) {
                                const ch = cur.slice(i, i + 2);
                                next.push(ch.length === 1 ? ch[0] : spawnGate('NOR', ch.map(spawnNot)));
                            }
                            cur = next;
                        }
                        return cur[0];
                    };
                    const makeNorXnor2 = (a, b) => {
                        const n1 = spawnGate('NOR', [a, b]);
                        const n2 = spawnGate('NOR', [a, n1]);
                        const n3 = spawnGate('NOR', [n1, b]);
                        return spawnGate('NOR', [n2, n3]);
                    };

                    if (op === 'OR') return makeNorOr(args);
                    if (op === 'NOR') return twoInputOnly && args.length > 2 ? spawnNot(makeNorOr(args)) : spawnGate('NOR', args);
                    if (op === 'AND') return makeNorAnd(args);
                    if (op === 'NAND') return spawnNot(makeNorAnd(args));
                    if (op === 'XOR' || op === 'XNOR') {
                        let acc = args[0];
                        for (let i = 1; i < args.length; i++) acc = spawnNot(makeNorXnor2(acc, args[i]));
                        return op === 'XNOR' ? spawnNot(acc) : acc;
                    }
                }
            }
            return lowerNode({ kind: 'const', value: 0 });
        }

        const rootSig = lowerNode(ast);
        L.connectWire(doc, { nodeId: rootSig.nodeId, pin: 'out' }, { nodeId: outNode.id, pin: 'in0' });

        // Arrange newly added gates cleanly in depth columns
        if (!opts.existingDoc) {
            const byDepth = new Map();
            let maxD = 0;
            for (const entry of newGates) {
                if (entry.depth > maxD) maxD = entry.depth;
                if (!byDepth.has(entry.depth)) byDepth.set(entry.depth, []);
                byDepth.get(entry.depth).push(entry.gate);
            }
            for (const [d, list] of byDepth.entries()) {
                const x = L.snapValue(COL_X.input + d * 168);
                list.forEach((g, idx) => {
                    g.position = {
                        x,
                        y: L.snapValue((idx - (list.length - 1) / 2) * 84)
                    };
                });
            }
            outNode.position = {
                x: L.snapValue(COL_X.input + Math.max(1, maxD + 1) * 168),
                y: 0
            };
        } else {
            // Offset new gates neatly near target output
            const byDepth = new Map();
            for (const entry of newGates) {
                if (!byDepth.has(entry.depth)) byDepth.set(entry.depth, []);
                byDepth.get(entry.depth).push(entry.gate);
            }
            for (const [d, list] of byDepth.entries()) {
                const x = L.snapValue(COL_X.input + d * 168);
                list.forEach((g, idx) => {
                    g.position = {
                        x,
                        y: L.snapValue(outNode.position.y + (idx - (list.length - 1) / 2) * 84)
                    };
                });
            }
        }

        return doc;
    }

    function termsToAst(form, isPos) {
        if (form.constant === 0 || form.constant === 1) {
            return { kind: 'const', value: form.constant };
        }
        const items = isPos ? (form.clauses || []) : (form.terms || []);
        if (items.length === 0) {
            return { kind: 'const', value: isPos ? 1 : 0 };
        }
        const itemAsts = items.map(item => {
            const litAsts = item.literals.map(l => {
                const v = { kind: 'var', name: l.var };
                return l.negated ? { kind: 'gate', op: 'NOT', args: [v] } : v;
            });
            if (litAsts.length === 1) return litAsts[0];
            return { kind: 'gate', op: isPos ? 'OR' : 'AND', args: litAsts };
        });
        if (itemAsts.length === 1) return itemAsts[0];
        return { kind: 'gate', op: isPos ? 'AND' : 'OR', args: itemAsts };
    }

    function synthesizeFromTruthTable(table, opts = {}) {
        if (!table) throw new Error('Truth table is required');
        const mode = opts.mode || 'sop';
        const twoInputOnly = Boolean(opts.twoInputOnly);
        const isPos = mode === 'pos' || mode === 'nor';
        const synMode = mode === 'nand' ? 'nand' : (mode === 'nor' ? 'nor' : 'mixed');

        // Direct single-output descriptor { vars, targetName, minterms, dontCares, maxterms, truthBits }
        if (!table.outputSummaries) {
            const vars = table.vars || [];
            const targetName = opts.targetOutputName || table.targetName || 'F';
            const minRes = L.minimizeQmcPetrick({
                vars,
                minterms: table.minterms,
                dontCares: table.dontCares,
                maxterms: table.maxterms,
                truthBits: table.truthBits,
                truthMask: table.truthMask,
                dontCareMask: table.dontCareMask,
                mode: isPos ? 'pos' : 'sop'
            });
            const ast = termsToAst(minRes, isPos);
            return synthesizeFromAst(targetName, ast, {
                twoInputOnly,
                mode: synMode,
                existingDoc: opts.existingDoc || null,
                vars
            });
        }

        // Multi-output truth table from extractTruthTable
        const vars = table.vars || [];
        let doc = opts.existingDoc || L.blank();
        const targetOutName = opts.targetOutputName || null;

        // Pre-populate inputs so ordering matches table.vars
        vars.forEach((vName, idx) => {
            if (!doc.inputs.some(i => i.name === vName)) {
                const y = L.snapValue((idx - (vars.length - 1) / 2) * 72);
                const inp = L.createInput(doc, COL_X.input, y, vName, 0, { allowCustomName: true });
                if (inp) doc.inputs.push(inp);
            }
        });

        let builtAny = false;
        for (const [outName, summary] of table.outputSummaries.entries()) {
            if (targetOutName && outName !== targetOutName) continue;
            if (!summary.valid) continue;
            const minRes = L.minimizeQmcPetrick({
                vars,
                minterms: summary.minterms,
                dontCares: summary.dontCares || [],
                truthBits: summary.truthBits && summary.truthBits.length ? summary.truthBits : null,
                mode: isPos ? 'pos' : 'sop'
            });
            const ast = termsToAst(minRes, isPos);
            doc = synthesizeFromAst(outName, ast, {
                twoInputOnly,
                mode: synMode,
                existingDoc: doc,
                vars
            });
            builtAny = true;
        }

        if (!builtAny) {
            throw new Error('No valid outputs found in truth table for synthesis.');
        }

        // Re-space outputs nicely if created fresh
        if (!opts.existingDoc && doc.outputs.length > 1) {
            const maxX = doc.outputs.reduce((m, o) => Math.max(m, o.position.x), COL_X.output);
            doc.outputs.forEach((o, idx) => {
                o.position = {
                    x: maxX,
                    y: L.snapValue((idx - (doc.outputs.length - 1) / 2) * 120)
                };
            });
        }

        return doc;
    }

    Object.assign(L, {
        synthesizeCircuit,
        synthesizeFromAst,
        synthesizeFromTruthTable
    });

    if (typeof module !== 'undefined' && module.exports) {
        module.exports = L;
    }
})(typeof window !== 'undefined' ? window : globalThis);
