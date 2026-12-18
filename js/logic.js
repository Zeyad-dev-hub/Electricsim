(function () {
    'use strict';
    const L = window.LogicLab;
    const $ = id => document.getElementById(id);
    const canvas = $('logicCanvas');
    if (!canvas || !L) return;

    const renderer = new L.Renderer(canvas);
    const history = new L.History(L.blank());
    const hasSimplifier = typeof L.simplify === 'function';

    let tool = 'select';
    let placementRotation = 0;
    let selected = null;          // { kind: 'gate'|'input'|'output'|'const'|'wire', id }
    let focusedOutputName = 'F';
    let activeDockTab = 'table';
    let activeKmapGroup = null;
    let hoverNodeId = null;
    let hoverPinKey = null;
    let wireStartPin = null;
    let wireDraftJoints = [];
    let cursorWorld = null;
    let dragState = null;
    let pinchState = null;
    let draftDoc = null;
    const activePointers = new Map();

    function clearWireDraft() {
        wireStartPin = null;
        wireDraftJoints = [];
    }

    let evaluation = null;
    let truthTable = null;
    let simplifiedByOutput = new Map();
    let frameScheduled = false;

    const simConfig = { mode: 'auto', simLimit: 1000, simRandomShift: 0 };
    const simPropagator = window.LogicPropagator
        ? new window.LogicPropagator.Propagator({ simLimit: 1000, simRandomShift: 0 })
        : null;
    let simTick = 0;

    const dontCaresByOutput = new Map();
    const editedTruthByOutput = new Map();
    let editTruthMode = false;
    let activeSubcircuitId = null;
    const subcircuitNavStack = [];
    let plaEditingGateId = null;

    const LogicValue = window.LogicValue || L.LogicValue || null;
    const Chrono = window.LogicChrono || L;
    const TestVec = window.LogicTestVector || L.TestVector || null;
    const HexMem = window.LogicHex || L.HexMemory || null;

    let chronoRecording = true;
    let chronoLastSigKey = '';
    let chronoSampleTick = 0;
    const chronoRecorder = Chrono && Chrono.ChronoRecorder
        ? new Chrono.ChronoRecorder({ mode: 'step', maxTransitions: 2048, title: 'Electricsim Logic Chronogram' })
        : null;
    const chronoViewer = chronoRecorder && Chrono.ChronoViewer && $('chronoCanvas')
        ? new Chrono.ChronoViewer($('chronoCanvas'), chronoRecorder, { theme: 'dark', autoFollow: true })
        : null;
    if (chronoViewer && typeof chronoViewer.attachInteractions === 'function') {
        chronoViewer.attachInteractions();
    }

    function resetChronogram() {
        if (!chronoRecorder) return;
        chronoRecorder.clear();
        chronoLastSigKey = '';
        chronoSampleTick = 0;
        if (chronoViewer) {
            chronoViewer.cursorTime = null;
            chronoViewer.refCursorTime = null;
            chronoViewer.autoFollow = true;
            chronoViewer.scrollX = 0;
            chronoViewer.scrollY = 0;
            if ($('chronoDrawer') && !$('chronoDrawer').hidden) chronoViewer.render();
        }
    }

    const doc = () => draftDoc || history.doc;

    function syncChronoSignalsAndRecord(forceRecord = false) {
        if (!chronoRecorder || !chronoRecording || !evaluation) return;
        const d = doc();
        const sigs = [];
        const vals = new Map();
        const lvFromInt = (v, w) => LogicValue ? LogicValue.createKnown(w, v >>> 0) : v;

        for (const inp of (d.inputs || [])) {
            const w = Math.max(1, inp.width || 1);
            sigs.push({ id: inp.id, name: inp.name, width: w, radix: inp.radix || (w > 1 ? 'hex' : 'bin') });
            vals.set(inp.id, evaluation.nodes.get(inp.id)?.logicValue || lvFromInt(Number(inp.value) || 0, w));
        }
        let swIdx = 0;
        for (const c of (d.consts || [])) {
            if (!c.isSwitch) continue;
            swIdx++;
            sigs.push({ id: c.id, name: `SW${swIdx}`, width: 1, radix: 'bin' });
            vals.set(c.id, lvFromInt(c.value ? 1 : 0, 1));
        }
        let clkIdx = 0;
        for (const g of (d.gates || [])) {
            if (g.type === 'CLOCK' || g.type === 'TIMER555' || g.type === 'PROBE') {
                const w = Math.max(1, g.width || 1);
                clkIdx++;
                const lbl = g.label || (g.type === 'CLOCK' ? `CLK${clkIdx > 1 ? clkIdx : ''}` : g.type);
                sigs.push({ id: g.id, name: lbl, width: w, radix: g.props?.radix || (w > 1 ? 'hex' : 'bin') });
                const gEval = evaluation.nodes.get(g.id);
                const lv = g.type === 'PROBE'
                    ? (evaluation.pinValues?.get(L.pinKey(g.id, 'in0')) || g.state?.value || null)
                    : (gEval?.logicValue || lvFromInt(gEval?.live ?? 0, 1));
                vals.set(g.id, lv);
            }
        }
        for (const out of (d.outputs || [])) {
            const w = Math.max(1, out.width || 1);
            sigs.push({ id: out.id, name: out.name, width: w, radix: out.radix || (w > 1 ? 'hex' : 'bin') });
            const oEval = evaluation.nodes.get(out.id);
            vals.set(out.id, oEval?.logicValue || (oEval?.valid ? lvFromInt(oEval.live ?? 0, w) : null));
        }
        if (!sigs.length) return;
        const clkNode = (d.gates || []).find(g => g.type === 'CLOCK' || g.type === 'TIMER555')
            || (d.inputs || []).find(inp => /^(clk|clock)$/i.test(String(inp.name || '').trim()))
            || null;
        chronoRecorder.clockSignalId = clkNode ? clkNode.id : null;
        if ($('chronoModeSelect')) {
            chronoRecorder.mode = $('chronoModeSelect').value || chronoRecorder.mode;
        }
        const sigKey = sigs.map(s => `${s.id}:${s.name}:${s.width}`).join('|');
        const sigsChanged = sigKey !== chronoLastSigKey;
        if (sigsChanged) {
            chronoLastSigKey = sigKey;
            chronoRecorder.setSignals(sigs);
        }
        const changed = forceRecord || sigsChanged || chronoRecorder.getDuration() === 0
            || (typeof chronoRecorder.hasValuesChanged === 'function' ? chronoRecorder.hasValuesChanged(vals) : true);
        if (!changed) return;

        const explicitClockVal = clkNode ? vals.get(clkNode.id) : undefined;
        const recorded = chronoRecorder.recordSample(chronoSampleTick, vals, explicitClockVal);
        if (recorded) chronoSampleTick++;
        if (chronoViewer && $('chronoDrawer') && !$('chronoDrawer').hidden) {
            chronoViewer.render();
        }
    }

    function scheduleRender() {
        if (frameScheduled) return;
        frameScheduled = true;
        requestAnimationFrame(() => {
            frameScheduled = false;
            drawCanvas();
        });
    }

    function setHint(text, isError = false) {
        const el = $('toolHint');
        if (!el) return;
        el.textContent = text;
        el.style.color = isError ? '#ff7a72' : '#96a5ba';
    }

    function ensureFocusedOutput() {
        const outs = doc().outputs;
        if (!outs.length) {
            focusedOutputName = 'F';
            return;
        }
        if (!outs.some(o => o.name === focusedOutputName)) {
            const sorted = [...outs].sort((a, b) => L.OUTPUT_NAMES.indexOf(a.name) - L.OUTPUT_NAMES.indexOf(b.name));
            focusedOutputName = sorted[0].name;
        }
    }

    function recomputeAll(opts = {}) {
        const topologyChanged = opts.topologyChanged !== false;
        const truthChanged = opts.truthChanged !== false;
        if (topologyChanged) {
            renderer.invalidate();
            editedTruthByOutput.clear();
            if (simPropagator) simPropagator.reset();
        }
        ensureFocusedOutput();
        const evalOpts = {
            evalMode: simConfig.mode,
            simLimit: simConfig.simLimit,
            simRandomShift: simConfig.simRandomShift,
            singleStep: Boolean(opts.singleStep),
            propagator: opts.singleStep && simPropagator ? simPropagator : undefined
        };
        evaluation = L.evaluateCircuit(doc(), evalOpts);
        simTick += 1;
        syncChronoSignalsAndRecord();

        if (truthChanged || !truthTable) {
            truthTable = L.extractTruthTable(doc(), evaluation, {
                maxAutoVars: 6,
                dontCares: dontCaresByOutput
            });
            simplifiedByOutput.clear();

            if (hasSimplifier && !truthTable.unsupportedReason) {
                const style = $('notationSelect')?.value || 'compact';
                const maxMapVars = Math.min(6, truthTable.vars.length);
                const mapVars = truthTable.vars.slice(0, maxMapVars);
                for (const out of truthTable.outputs) {
                    const summary = truthTable.outputSummaries.get(out.name);
                    if (!summary || !summary.valid) continue;
                    const edited = editedTruthByOutput.get(out.name);
                    if (edited && edited.length === (1 << maxMapVars)) {
                        simplifiedByOutput.set(
                            out.name,
                            L.simplify({ vars: mapVars, truthBits: edited, style })
                        );
                    } else if (truthTable.vars.length > 4 || (summary.dontCares && summary.dontCares.length > 0)) {
                        simplifiedByOutput.set(
                            out.name,
                            L.simplify({
                                vars: mapVars,
                                truthBits: summary.truthBits,
                                dontCares: summary.dontCares,
                                style
                            })
                        );
                    } else {
                        simplifiedByOutput.set(
                            out.name,
                            L.simplify({
                                vars: truthTable.vars,
                                mask16: summary.mask16,
                                style
                            })
                        );
                    }
                }
            }

            syncHeaderAndTools();
            syncFormulaBar();
            syncInspector();
            syncDock();
            syncFooter();
            scheduleRender();
            return;
        }

        // Signal-only fast path (clock ticks & input toggles):
        if (!opts.clockTick && truthTable && truthTable.rows && truthTable.inputs) {
            const curBits = truthTable.inputs.map(inp => (inp.value ? 1 : 0));
            const tbody = $('truthTableBody');
            for (let i = 0; i < truthTable.rows.length; i++) {
                const r = truthTable.rows[i];
                let match = true;
                for (let j = 0; j < curBits.length; j++) {
                    if (r.inputBits[j] !== curBits[j]) { match = false; break; }
                }
                r.active = match;
                if (tbody && tbody.children[i]) {
                    tbody.children[i].classList.toggle('active-row', match);
                }
            }
            const kLen = Math.min(6, truthTable.vars.length);
            let activeMinterm = 0;
            for (let j = 0; j < kLen; j++) {
                if (curBits[j]) activeMinterm |= (1 << (kLen - 1 - j));
            }
            document.querySelectorAll('#kmapContainer .logic-kmap-cell').forEach(cellEl => {
                cellEl.classList.toggle('active-minterm', Number(cellEl.dataset.minterm) === activeMinterm);
            });
        }
        // Update Live Boolean live-value pills in place without rebuilding AST DOM
        if (truthTable && truthTable.outputs) {
            const linesWrap = $('formulaLines');
            if (linesWrap) {
                const pills = linesWrap.querySelectorAll('.logic-formula-live-pill');
                for (let i = 0; i < truthTable.outputs.length && i < pills.length; i++) {
                    const out = truthTable.outputs[i];
                    const evalNode = evaluation.nodes.get(out.id);
                    const pill = pills[i];
                    const lv = evalNode?.logicValue;
                    const isErr = Boolean(lv && lv.isErrorValue && lv.isErrorValue());
                    const isUnk = Boolean(lv && lv.isUnknown && lv.isUnknown());
                    const isOne = Boolean(evalNode?.valid && !isErr && !isUnk && evalNode.live === 1);
                    pill.classList.toggle('is-one', isOne);
                    const txt = evalNode?.loop
                        ? 'Loop ↻'
                        : isErr
                        ? 'Error (E)'
                        : isUnk
                        ? 'Float (Z)'
                        : evalNode?.valid
                        ? `Now: ${(out.width || 1) > 1 && lv ? lv.formatRadix(out.radix || 'hex') : evalNode.live}`
                        : 'Unconnected ?';
                    if (pill.textContent !== txt) pill.textContent = txt;
                }
            }
        }
        if (!opts.clockTick) syncInspector();
        syncFooter();
        scheduleRender();
    }

    function recomputeInputToggle() {
        const needsSliceRefresh = Boolean(truthTable && truthTable.vars.length > 6);
        recomputeAll({ topologyChanged: false, truthChanged: needsSliceRefresh, clockTick: false });
    }

    function syncHeaderAndTools() {
        $('undoBtn').disabled = history.undoStack.length === 0;
        $('redoBtn').disabled = history.redoStack.length === 0;

        const maxInputs = L.MAX_INPUTS || L.INPUT_NAMES.length || 16;
        const maxOutputs = L.MAX_OUTPUTS || L.OUTPUT_NAMES.length || 16;
        const maxInputsReached = doc().inputs.length >= maxInputs;
        const maxOutputsReached = doc().outputs.length >= maxOutputs;
        $('toolInputBtn').disabled = maxInputsReached;
        $('toolOutputBtn').disabled = maxOutputsReached;

        if ((tool === 'input' && maxInputsReached) || (tool === 'output' && maxOutputsReached)) {
            setTool('select');
        }

        document.querySelectorAll('.logic-tools button[data-tool]').forEach(btn => {
            btn.setAttribute('aria-pressed', String(btn.dataset.tool === tool));
        });

        const isGateTool = L.isKnownGateType ? L.isKnownGateType(tool) : L.GATE_TYPES.includes(tool);
        $('rotatePlacementBtn').hidden = !isGateTool;

        syncSubcircuitBanner();
        syncPaletteSubcircuits();

        if (!hasSimplifier) {
            $('openSimplifyBtn').hidden = true;
            $('simplifyPreviewBar').hidden = true;
            $('tabBtnKmap').hidden = true;
            $('tabBtnSimplify').hidden = true;
        }
    }

    function setFormulaHoverNode(nodeId) {
        if (hoverNodeId === nodeId) return;
        hoverNodeId = nodeId;
        document.querySelectorAll('#formulaLines .logic-expr-gate').forEach(el => {
            el.classList.toggle('hovered', Boolean(nodeId && el.dataset.nodeId === nodeId));
        });
        scheduleRender();
    }

    function syncFormulaBar() {
        const style = $('notationSelect')?.value || 'compact';
        const tabsWrap = $('formulaOutputTabs');
        const linesWrap = $('formulaLines');
        tabsWrap.replaceChildren();
        linesWrap.replaceChildren();

        const outs = truthTable.outputs;
        if (!outs.length) {
            const emptyRow = document.createElement('div');
            emptyRow.className = 'logic-formula-row';
            emptyRow.textContent = 'Add an Output (F–Y) and connect gates to see the live Boolean equation.';
            linesWrap.appendChild(emptyRow);
            $('simplifyPreviewBar').hidden = true;
            return;
        }

        if (outs.length > 1) {
            for (const out of outs) {
                const pill = document.createElement('button');
                pill.type = 'button';
                pill.className = 'logic-output-pill';
                pill.textContent = `Output ${out.name}`;
                pill.setAttribute('aria-pressed', String(out.name === focusedOutputName));
                pill.addEventListener('click', () => {
                    focusedOutputName = out.name;
                    activeKmapGroup = null;
                    syncFormulaBar();
                    syncDock();
                });
                tabsWrap.appendChild(pill);
            }
        }

        for (const out of outs) {
            const row = document.createElement('div');
            row.className = 'logic-formula-row' + (out.name === focusedOutputName ? ' focused' : '');
            row.addEventListener('click', () => {
                if (focusedOutputName !== out.name) {
                    focusedOutputName = out.name;
                    activeKmapGroup = null;
                    syncFormulaBar();
                    syncDock();
                }
            });

            const lhs = document.createElement('span');
            lhs.className = 'logic-formula-lhs';
            lhs.textContent = `${out.name} =`;

            const ast = L.buildOutputAst(doc(), out.id);
            const rhs = document.createElement('span');
            rhs.className = 'logic-formula-rhs';
            const domTree = L.buildAstDom(ast, style, document);
            rhs.appendChild(domTree);

            // Attach hover listeners to gate sub-expressions
            rhs.querySelectorAll('.logic-expr-gate').forEach(gateSpan => {
                gateSpan.addEventListener('mouseover', e => {
                    e.stopPropagation();
                    setFormulaHoverNode(gateSpan.dataset.nodeId || null);
                });
                gateSpan.addEventListener('mouseout', e => {
                    e.stopPropagation();
                    setFormulaHoverNode(null);
                });
            });

            const evalNode = evaluation.nodes.get(out.id);
            const pill = document.createElement('span');
            const isOne = evalNode?.valid && evalNode.live === 1;
            pill.className = 'logic-formula-live-pill' + (isOne ? ' is-one' : '');
            pill.textContent = evalNode?.loop
                ? 'Loop ↻'
                : evalNode?.valid
                ? `Now: ${evalNode.live}`
                : 'Unconnected ?';

            row.append(lhs, rhs, pill);
            linesWrap.appendChild(row);
        }

        // Update quiet simplification preview for focused output
        const previewBar = $('simplifyPreviewBar');
        if (!hasSimplifier) {
            previewBar.hidden = true;
            return;
        }

        const focusedOut = outs.find(o => o.name === focusedOutputName) || outs[0];
        const simp = focusedOut ? simplifiedByOutput.get(focusedOut.name) : null;
        if (!simp) {
            previewBar.hidden = true;
            return;
        }

        previewBar.hidden = false;
        const ast = L.buildOutputAst(doc(), focusedOut.id);
        const drawnLiterals = L.countAstLiterals(ast);
        const drawnGates = doc().gates.length;

        const sopCost = simp.sop.cost;
        const posCost = simp.pos.cost;
        const usePos = posCost.literals > 0 && posCost.literals < sopCost.literals;
        const bestForm = usePos ? simp.pos : simp.sop;
        const bestLabel = usePos ? 'Minimal POS' : 'Minimal SOP';

        const savedGates = Math.max(0, drawnGates - sopCost.gates);
        const savedLiterals = Math.max(0, drawnLiterals - bestForm.literals);

        $('simplifyPreviewBadge').textContent = (savedGates === 0 && savedLiterals === 0)
            ? '✓ Minimal'
            : bestLabel;
        $('simplifyPreviewExpr').textContent = `${focusedOut.name} = ${bestForm.expression}`;

        if (savedGates > 0 || savedLiterals > 0) {
            const parts = [];
            if (savedGates > 0) parts.push(`saves ${savedGates} gate${savedGates > 1 ? 's' : ''}`);
            if (savedLiterals > 0) parts.push(`saves ${savedLiterals} literal${savedLiterals > 1 ? 's' : ''}`);
            $('simplifyPreviewMeta').textContent = `(${parts.join(' · ')})`;
        } else {
            $('simplifyPreviewMeta').textContent = `(${sopCost.gates} gate${sopCost.gates === 1 ? '' : 's'} · ${bestForm.literals} literal${bestForm.literals === 1 ? '' : 's'})`;
        }
    }

    function commitGateMutation(mutatorFn, topologyChanged = true) {
        if (!selected || selected.kind !== 'gate') return;
        const next = L.clone(doc());
        const g = next.gates.find(x => x.id === selected.id);
        if (!g) return;
        mutatorFn(g, next);
        history.commit(next);
        recomputeAll({ topologyChanged, truthChanged: true });
    }

    function commitNodeMutation(mutatorFn, topologyChanged = true) {
        if (!selected) return;
        const next = L.clone(doc());
        const found = L.findNode(next, selected.id);
        if (!found) return;
        mutatorFn(found.node, found.kind, next);
        history.commit(next);
        recomputeAll({ topologyChanged, truthChanged: true });
    }

    function openMemoryHexEditor(gate) {
        if (!HexMem) {
            setHint('Hex memory editor module is unavailable.', true);
            return;
        }
        const props = gate.props || {};
        const addrBits = Math.max(1, Math.min(12, (props.addrBits != null ? props.addrBits : 4) | 0));
        const dataBits = Math.max(1, Math.min(32, (props.dataBits != null ? props.dataBits : (gate.width || 8)) | 0));
        const size = 1 << addrBits;
        const words = new Uint32Array(size);
        const srcMem = gate.type === 'ROM'
            ? (Array.isArray(props.data) ? props.data : (gate.state?.mem || {}))
            : (gate.state?.mem || {});
        for (let i = 0; i < size; i++) {
            const v = Array.isArray(srcMem) ? srcMem[i] : srcMem[i];
            if (v != null) words[i] = Number(v) >>> 0;
        }
        const ctrl = HexMem.createModalController({
            addrBits,
            dataBits,
            words,
            title: `${gate.type} (${gate.label || gate.id}) — ${size} × ${dataBits}-bit`,
            onApply: nextWords => {
                const next = L.clone(doc());
                const g = next.gates.find(x => x.id === gate.id);
                if (!g) return;
                g.props = g.props || {};
                const arr = Array.from(nextWords);
                g.props.data = arr;
                if (!g.state) g.state = { prevClk: null, mem: {} };
                g.state.mem = {};
                arr.forEach((v, idx) => { if (v) g.state.mem[idx] = v >>> 0; });
                history.commit(next);
                recomputeAll({ topologyChanged: false, truthChanged: false, clockTick: true });
                setHint(`Updated ${g.type} memory (${arr.filter(Boolean).length} non-zero words).`);
            }
        });
        ctrl.open();
    }

    function openPlaEditor(gate) {
        plaEditingGateId = gate.id;
        const rows = Array.isArray(gate.props?.rows) ? gate.props.rows : [];
        $('plaRowsInput').value = rows.map(r => `${r.inPattern || r.in || ''} -> ${r.outPattern || r.out || ''}`).join('\n');
        $('plaModal').hidden = false;
    }

    function activeSubcircuitAncestorSet() {
        const set = new Set();
        for (const frame of subcircuitNavStack) {
            if (frame.subcircuitId) set.add(frame.subcircuitId);
        }
        return set;
    }

    function currentEditingSubcircuitId() {
        return subcircuitNavStack.length > 0
            ? subcircuitNavStack[subcircuitNavStack.length - 1].subcircuitId
            : null;
    }

    function isSubcircuitBlockedHere(subId) {
        if (!subId) return true;
        const curEdit = currentEditingSubcircuitId();
        if (!curEdit) return false;
        const ancestors = activeSubcircuitAncestorSet();
        if (ancestors.has(subId)) return true;
        if (typeof L.wouldCreateSubcircuitCycle === 'function') {
            for (const anc of ancestors) {
                if (L.wouldCreateSubcircuitCycle(doc().subcircuits, anc, subId)) return true;
            }
        }
        return false;
    }

    function syncSubcircuitBanner() {
        const banner = $('subcircuitBanner');
        if (!banner) return;
        if (subcircuitNavStack.length === 0) {
            banner.hidden = true;
            return;
        }
        const bc = $('subcircuitBreadcrumb');
        if (bc) {
            bc.replaceChildren();
            const rootBtn = document.createElement('button');
            rootBtn.type = 'button';
            rootBtn.className = 'logic-subckt-crumb';
            rootBtn.textContent = 'Main Circuit';
            rootBtn.title = 'Save all changes and return to Main Circuit';
            rootBtn.addEventListener('click', () => saveAndReturnSubcircuit(subcircuitNavStack.length));
            bc.appendChild(rootBtn);

            subcircuitNavStack.forEach((frame, idx) => {
                const sep = document.createElement('span');
                sep.className = 'logic-subckt-sep';
                sep.textContent = '›';
                bc.appendChild(sep);

                const subDef = frame.parentDoc?.subcircuits?.[frame.subcircuitId] || doc().subcircuits?.[frame.subcircuitId];
                const isLast = idx === subcircuitNavStack.length - 1;
                const crumb = document.createElement('button');
                crumb.type = 'button';
                crumb.className = 'logic-subckt-crumb' + (isLast ? ' current' : '');
                crumb.textContent = subDef?.name || frame.subcircuitId;
                if (!isLast) {
                    crumb.title = `Save and return to ${crumb.textContent}`;
                    const levelsUp = subcircuitNavStack.length - 1 - idx;
                    crumb.addEventListener('click', () => saveAndReturnSubcircuit(levelsUp));
                }
                bc.appendChild(crumb);
            });
        }
        const meta = $('subcircuitBannerMeta');
        if (meta) {
            const inC = doc().inputs.length;
            const outC = doc().outputs.length;
            meta.textContent = `${inC} in · ${outC} out`;
        }
        banner.hidden = false;
    }

    function syncPaletteSubcircuits() {
        const wrap = $('paletteSubcircuitsList');
        if (!wrap) return;
        wrap.replaceChildren();
        const subs = Object.values(doc().subcircuits || {});
        for (const sub of subs) {
            const blocked = isSubcircuitBlockedHere(sub.id);
            const chip = document.createElement('div');
            chip.className = 'logic-subckt-chip'
                + (tool === 'SUBCIRCUIT' && activeSubcircuitId === sub.id ? ' active' : '')
                + (blocked ? ' disabled' : '');

            const mainBtn = document.createElement('button');
            mainBtn.type = 'button';
            mainBtn.className = 'logic-subckt-chip-main';
            mainBtn.disabled = blocked;
            const inC = sub.doc?.inputs?.length || 0;
            const outC = sub.doc?.outputs?.length || 0;
            mainBtn.title = blocked
                ? `Cannot place "${sub.name}" inside itself (circular reference)`
                : `Place "${sub.name}" (${inC} in → ${outC} out) on canvas`;
            const nameSpan = document.createElement('span');
            nameSpan.textContent = sub.name;
            const pinSpan = document.createElement('span');
            pinSpan.className = 'logic-subckt-chip-pins';
            pinSpan.textContent = `${inC}→${outC}`;
            mainBtn.append(nameSpan, pinSpan);
            mainBtn.addEventListener('click', () => {
                if (blocked) return;
                activeSubcircuitId = sub.id;
                setTool('SUBCIRCUIT');
                setHint(`Click on the canvas to place "${sub.name}" (double-click any block to edit inside).`);
            });

            const editBtn = document.createElement('button');
            editBtn.type = 'button';
            editBtn.className = 'logic-subckt-chip-icon';
            editBtn.textContent = '✎';
            editBtn.title = `Open & edit "${sub.name}" internal circuit`;
            editBtn.disabled = currentEditingSubcircuitId() === sub.id;
            editBtn.addEventListener('click', () => enterSubcircuitEditor(sub.id));

            const delBtn = document.createElement('button');
            delBtn.type = 'button';
            delBtn.className = 'logic-subckt-chip-icon';
            delBtn.textContent = '×';
            delBtn.title = blocked ? 'Exit this subcircuit before deleting it' : `Delete "${sub.name}" definition`;
            delBtn.disabled = blocked;
            delBtn.addEventListener('click', () => {
                const next = L.clone(doc());
                if (next.subcircuits) delete next.subcircuits[sub.id];
                next.gates = next.gates.filter(g => !(g.type === 'SUBCIRCUIT' && (g.subcircuitId === sub.id || g.props?.subcircuitId === sub.id)));
                for (const other of Object.values(next.subcircuits || {})) {
                    if (other?.doc?.gates) {
                        other.doc.gates = other.doc.gates.filter(g => !(g.type === 'SUBCIRCUIT' && (g.subcircuitId === sub.id || g.props?.subcircuitId === sub.id)));
                    }
                }
                L.repairDocument(next);
                if (activeSubcircuitId === sub.id) {
                    activeSubcircuitId = Object.keys(next.subcircuits || {})[0] || null;
                    if (tool === 'SUBCIRCUIT') setTool('select');
                }
                history.commit(next);
                recomputeAll();
                setHint(`Deleted subcircuit "${sub.name}".`);
            });

            chip.append(mainBtn, editBtn, delBtn);
            wrap.appendChild(chip);
        }
    }

    function enterSubcircuitEditor(subId) {
        const current = history.doc;
        const subDef = current.subcircuits?.[subId];
        if (!subDef || !subDef.doc) {
            setHint('Subcircuit definition not found.', true);
            return;
        }
        if (activeSubcircuitAncestorSet().has(subId)) {
            setHint(`Already editing "${subDef.name}" in an outer level.`, true);
            return;
        }
        subcircuitNavStack.push({
            subcircuitId: subId,
            parentDoc: L.clone(current),
            parentSelected: selected ? { ...selected } : null,
            parentView: { ...renderer.view },
            undoStack: L.clone(history.undoStack),
            redoStack: L.clone(history.redoStack)
        });
        const childWorkDoc = L.clone(subDef.doc);
        // Share the full subcircuit library so nested subcircuits render, simulate, and can be created/edited at any depth!
        childWorkDoc.subcircuits = L.clone(current.subcircuits || {});
        history.undoStack = [];
        history.redoStack = [];
        history.replaceSilent(childWorkDoc);
        selected = null;
        clearWireDraft();
        setTool('select');
        renderer.fit(doc());
        recomputeAll();
        setHint(`Editing "${subDef.name}" (${doc().inputs.length} in, ${doc().outputs.length} out). Wire your circuit and click "✓ Save & Return" when done.`);
    }

    function foldSubcircuitIntoParent(childWorkDoc, topNav) {
        const updatedSubDoc = L.clone(childWorkDoc);
        const childSubs = updatedSubDoc.subcircuits ? L.clone(updatedSubDoc.subcircuits) : {};
        delete updatedSubDoc.subcircuits;
        const parentDoc = L.clone(topNav.parentDoc);
        if (!parentDoc.subcircuits) parentDoc.subcircuits = {};
        // Merge newly created or edited nested subcircuit definitions back up to the parent registry
        for (const [sid, sdef] of Object.entries(childSubs)) {
            if (sid === topNav.subcircuitId) continue;
            if (sdef && sdef.doc) {
                const cleanDef = L.clone(sdef);
                delete cleanDef.doc.subcircuits;
                parentDoc.subcircuits[sid] = cleanDef;
            }
        }
        // Remove subcircuits that were deleted while inside child (except any still needed)
        for (const sid of Object.keys(parentDoc.subcircuits)) {
            if (sid !== topNav.subcircuitId && !childSubs[sid]) {
                delete parentDoc.subcircuits[sid];
            }
        }
        const subDef = parentDoc.subcircuits[topNav.subcircuitId];
        if (subDef) {
            subDef.doc = updatedSubDoc;
            if (typeof L.syncSubcircuitPinLayout === 'function') {
                L.syncSubcircuitPinLayout(subDef);
            }
        }
        if (typeof L.repairDocument === 'function') {
            L.repairDocument(parentDoc);
        }
        return parentDoc;
    }

    function saveAndReturnSubcircuit(levels = 1) {
        const count = Math.max(1, Math.min(subcircuitNavStack.length, levels | 0));
        if (!count) return;
        let curDoc = doc();
        let lastNav = null;
        for (let i = 0; i < count; i++) {
            lastNav = subcircuitNavStack.pop();
            curDoc = foldSubcircuitIntoParent(curDoc, lastNav);
        }
        history.undoStack = Array.isArray(lastNav.undoStack) ? lastNav.undoStack : [];
        history.redoStack = Array.isArray(lastNav.redoStack) ? lastNav.redoStack : [];
        history.replaceSilent(curDoc);
        selected = lastNav.parentSelected;
        renderer.view = lastNav.parentView;
        clearWireDraft();
        recomputeAll();
        const where = subcircuitNavStack.length === 0
            ? 'Main Circuit'
            : (doc().subcircuits?.[currentEditingSubcircuitId()]?.name || 'parent subcircuit');
        setHint(`Saved subcircuit and returned to ${where}.`);
    }

    function buildRootDocSnapshot() {
        let snap = doc();
        for (let i = subcircuitNavStack.length - 1; i >= 0; i--) {
            snap = foldSubcircuitIntoParent(snap, subcircuitNavStack[i]);
        }
        return sanitizeLogicDocForExport(snap);
    }

    function syncInspectorProps(gate) {
        const wrap = $('inspectorPropsWrap');
        wrap.replaceChildren();
        const type = gate.type;
        const props = gate.props || {};
        const addPropRow = (label, el) => {
            const row = document.createElement('div');
            row.className = 'logic-inspector-prop-row';
            const lbl = document.createElement('label');
            lbl.textContent = label;
            row.append(lbl, el);
            wrap.appendChild(row);
        };

        if (type === 'TUNNEL') {
            const inp = document.createElement('input');
            inp.type = 'text';
            inp.value = props.label || gate.label || 'NET';
            inp.addEventListener('change', () => {
                commitGateMutation(g => {
                    g.props = { ...(g.props || {}), label: inp.value.trim() || 'NET' };
                    g.label = g.props.label;
                }, false);
            });
            addPropRow('Tunnel Net', inp);
        } else if (type === 'SPLITTER') {
            const fanSel = document.createElement('input');
            fanSel.type = 'number'; fanSel.min = '1'; fanSel.max = '16';
            fanSel.value = String(props.fanOut || (Array.isArray(props.branches) ? props.branches.length : 2));
            fanSel.addEventListener('change', () => {
                const fo = Math.max(1, Math.min(16, Number(fanSel.value) || 2));
                commitGateMutation(g => {
                    g.props = { ...(g.props || {}), fanOut: fo };
                    delete g.props.branches;
                });
            });
            addPropRow('Split Fan-Out', fanSel);
        } else if (type === 'PULL_RESISTOR') {
            const sel = document.createElement('select');
            [['up', 'Pull-Up (1)'], ['down', 'Pull-Down (0)']].forEach(([v, t]) => {
                const o = document.createElement('option'); o.value = v; o.textContent = t;
                o.selected = (props.direction || 'up') === v;
                sel.appendChild(o);
            });
            sel.addEventListener('change', () => {
                commitGateMutation(g => { g.props = { ...(g.props || {}), direction: sel.value }; }, false);
            });
            addPropRow('Pull Direction', sel);
        } else if (type === 'BIT_EXTENDER') {
            const inW = document.createElement('input');
            inW.type = 'number'; inW.min = '1'; inW.max = '32';
            inW.value = String(props.inWidth || gate.width || 4);
            inW.addEventListener('change', () => {
                commitGateMutation(g => { g.props = { ...(g.props || {}), inWidth: Math.max(1, Math.min(32, Number(inW.value) || 4)) }; });
            });
            addPropRow('In Width', inW);

            const outW = document.createElement('input');
            outW.type = 'number'; outW.min = '1'; outW.max = '32';
            outW.value = String(props.outWidth || 8);
            outW.addEventListener('change', () => {
                commitGateMutation(g => { g.props = { ...(g.props || {}), outWidth: Math.max(1, Math.min(32, Number(outW.value) || 8)) }; });
            });
            addPropRow('Out Width', outW);

            const modeSel = document.createElement('select');
            [['zero', 'Zero Extend'], ['one', 'One Extend'], ['sign', 'Sign Extend'], ['input', 'Input Fill Pin']].forEach(([v, t]) => {
                const o = document.createElement('option'); o.value = v; o.textContent = t;
                o.selected = (props.extMode || 'zero') === v;
                modeSel.appendChild(o);
            });
            modeSel.addEventListener('change', () => {
                commitGateMutation(g => { g.props = { ...(g.props || {}), extMode: modeSel.value }; });
            });
            addPropRow('Extend Mode', modeSel);
        } else if (type === 'TRANSISTOR_LOGIC') {
            const sel = document.createElement('select');
            [['n', 'nMOS (Active High Gate)'], ['p', 'pMOS (Active Low Gate)']].forEach(([v, t]) => {
                const o = document.createElement('option'); o.value = v; o.textContent = t;
                o.selected = (props.polarity || 'n') === v;
                sel.appendChild(o);
            });
            sel.addEventListener('change', () => {
                commitGateMutation(g => { g.props = { ...(g.props || {}), polarity: sel.value }; }, false);
            });
            addPropRow('MOS Polarity', sel);
        } else if (type === 'RAM' || type === 'DUAL_RAM' || type === 'ROM') {
            const ab = document.createElement('input');
            ab.type = 'number'; ab.min = '1'; ab.max = '12';
            ab.value = String(props.addrBits || 4);
            ab.addEventListener('change', () => {
                commitGateMutation(g => { g.props = { ...(g.props || {}), addrBits: Math.max(1, Math.min(12, Number(ab.value) || 4)) }; });
            });
            addPropRow('Address Bits', ab);

            const db = document.createElement('input');
            db.type = 'number'; db.min = '1'; db.max = '32';
            db.value = String(props.dataBits || gate.width || 8);
            db.addEventListener('change', () => {
                const v = Math.max(1, Math.min(32, Number(db.value) || 8));
                commitGateMutation(g => { g.width = v; g.props = { ...(g.props || {}), dataBits: v }; });
            });
            addPropRow('Data Bits', db);

            const hexBtn = document.createElement('button');
            hexBtn.type = 'button';
            hexBtn.className = 'logic-accent-btn';
            hexBtn.textContent = 'Edit Memory (Hex)…';
            hexBtn.addEventListener('click', () => openMemoryHexEditor(gate));
            wrap.appendChild(hexBtn);
        } else if (type === 'PLA') {
            const inC = document.createElement('input');
            inC.type = 'number'; inC.min = '1'; inC.max = '8';
            inC.value = String(props.inputs || 4);
            inC.addEventListener('change', () => {
                commitGateMutation(g => { g.props = { ...(g.props || {}), inputs: Math.max(1, Math.min(8, Number(inC.value) || 4)) }; });
            });
            addPropRow('PLA Inputs', inC);

            const outC = document.createElement('input');
            outC.type = 'number'; outC.min = '1'; outC.max = '8';
            outC.value = String(props.outputs || 4);
            outC.addEventListener('change', () => {
                commitGateMutation(g => { g.props = { ...(g.props || {}), outputs: Math.max(1, Math.min(8, Number(outC.value) || 4)) }; });
            });
            addPropRow('PLA Outputs', outC);

            const plaBtn = document.createElement('button');
            plaBtn.type = 'button';
            plaBtn.className = 'logic-accent-btn';
            plaBtn.textContent = 'Edit PLA Table…';
            plaBtn.addEventListener('click', () => openPlaEditor(gate));
            wrap.appendChild(plaBtn);
        } else if (type === 'SHIFTER_N') {
            const sel = document.createElement('select');
            [['lsl', 'Logical Left (LSL)'], ['lsr', 'Logical Right (LSR)'], ['asr', 'Arithmetic Right (ASR)'], ['rol', 'Rotate Left (ROL)'], ['ror', 'Rotate Right (ROR)']].forEach(([v, t]) => {
                const o = document.createElement('option'); o.value = v; o.textContent = t;
                o.selected = (props.shiftMode || 'lsl') === v;
                sel.appendChild(o);
            });
            sel.addEventListener('change', () => {
                commitGateMutation(g => { g.props = { ...(g.props || {}), shiftMode: sel.value }; }, false);
            });
            addPropRow('Shift Mode', sel);
        } else if (type === 'BIT_FINDER') {
            const sel = document.createElement('select');
            [['low1', 'Lowest 1'], ['high1', 'Highest 1'], ['low0', 'Lowest 0'], ['high0', 'Highest 0']].forEach(([v, t]) => {
                const o = document.createElement('option'); o.value = v; o.textContent = t;
                o.selected = (props.mode || 'low1') === v;
                sel.appendChild(o);
            });
            sel.addEventListener('change', () => {
                commitGateMutation(g => { g.props = { ...(g.props || {}), mode: sel.value }; }, false);
            });
            addPropRow('Search Mode', sel);
        } else if (['MULTIPLIER_N', 'DIVIDER_N', 'MINMAX_N', 'COMPARATOR_N'].includes(type)) {
            const chk = document.createElement('input');
            chk.type = 'checkbox';
            chk.checked = Boolean(props.signed);
            chk.addEventListener('change', () => {
                commitGateMutation(g => { g.props = { ...(g.props || {}), signed: chk.checked }; }, false);
            });
            addPropRow('Signed (2s Comp)', chk);
        } else if (['MUX8', 'DEC38', 'PRI_ENC83'].includes(type)) {
            const sel = document.createElement('select');
            [['0', 'Drive 0'], ['Z', 'Hi-Z (Floating)']].forEach(([v, t]) => {
                const o = document.createElement('option'); o.value = v; o.textContent = t;
                o.selected = (props.disabledMode || '0') === v;
                sel.appendChild(o);
            });
            sel.addEventListener('change', () => {
                commitGateMutation(g => { g.props = { ...(g.props || {}), disabledMode: sel.value }; }, false);
            });
            addPropRow('When Disabled', sel);
        } else if (type === 'BIT_SELECTOR') {
            const gw = document.createElement('input');
            gw.type = 'number'; gw.min = '1'; gw.max = '16';
            gw.value = String(props.groupWidth || 1);
            gw.addEventListener('change', () => {
                commitGateMutation(g => { g.props = { ...(g.props || {}), groupWidth: Math.max(1, Math.min(16, Number(gw.value) || 1)) }; });
            });
            addPropRow('Output Bits', gw);
        } else if (type === 'DOT_MATRIX') {
            const cols = document.createElement('input');
            cols.type = 'number'; cols.min = '1'; cols.max = '16'; cols.value = String(props.cols || 5);
            cols.addEventListener('change', () => {
                commitGateMutation(g => { g.props = { ...(g.props || {}), cols: Math.max(1, Math.min(16, Number(cols.value) || 5)) }; });
            });
            addPropRow('Columns', cols);
            const rows = document.createElement('input');
            rows.type = 'number'; rows.min = '1'; rows.max = '16'; rows.value = String(props.rows || 7);
            rows.addEventListener('change', () => {
                commitGateMutation(g => { g.props = { ...(g.props || {}), rows: Math.max(1, Math.min(16, Number(rows.value) || 7)) }; });
            });
            addPropRow('Rows', rows);
        } else if (type === 'BUTTON') {
            const tog = document.createElement('input');
            tog.type = 'checkbox'; tog.checked = Boolean(props.toggle);
            tog.addEventListener('change', () => {
                commitGateMutation(g => { g.props = { ...(g.props || {}), toggle: tog.checked }; }, false);
            });
            addPropRow('Latching Toggle', tog);
            const al = document.createElement('input');
            al.type = 'checkbox'; al.checked = Boolean(props.activeLow);
            al.addEventListener('change', () => {
                commitGateMutation(g => { g.props = { ...(g.props || {}), activeLow: al.checked }; }, false);
            });
            addPropRow('Active Low', al);
        } else if (type === 'KEYBOARD') {
            const kInp = document.createElement('input');
            kInp.type = 'text';
            kInp.placeholder = 'Type chars to enqueue…';
            const sendBtn = document.createElement('button');
            sendBtn.type = 'button';
            sendBtn.textContent = 'Enqueue Keys';
            sendBtn.addEventListener('click', () => {
                const str = kInp.value;
                if (!str) return;
                const liveGate = doc().gates.find(x => x.id === gate.id);
                if (!liveGate) return;
                if (!liveGate.state) liveGate.state = { buffer: [], prevClk: null };
                for (let i = 0; i < str.length; i++) liveGate.state.buffer.push(str.charCodeAt(i) & 0x7F);
                kInp.value = '';
                recomputeAll({ topologyChanged: false, truthChanged: false, clockTick: true });
            });
            addPropRow('Send ASCII', kInp);
            wrap.appendChild(sendBtn);
        } else if (type === 'TTY') {
            const clrBtn = document.createElement('button');
            clrBtn.type = 'button';
            clrBtn.textContent = 'Clear TTY Screen';
            clrBtn.addEventListener('click', () => {
                const liveGate = doc().gates.find(x => x.id === gate.id);
                if (liveGate && liveGate.state) liveGate.state.lines = [''];
                recomputeAll({ topologyChanged: false, truthChanged: false, clockTick: true });
            });
            wrap.appendChild(clrBtn);
        } else if (type === 'SUBCIRCUIT') {
            const curSubId = gate.subcircuitId || gate.props?.subcircuitId;
            const curDef = curSubId ? doc().subcircuits?.[curSubId] : null;
            if (curDef) {
                // 1. Subcircuit Name
                const nameInp = document.createElement('input');
                nameInp.type = 'text';
                nameInp.maxLength = 24;
                nameInp.value = curDef.name || 'SUB';
                nameInp.addEventListener('change', () => {
                    const cleanName = nameInp.value.trim();
                    if (!cleanName) { nameInp.value = curDef.name; return; }
                    const next = L.clone(doc());
                    if (L.renameSubcircuitDef(next, curSubId, cleanName)) {
                        history.commit(next);
                        recomputeAll();
                        setHint(`Renamed subcircuit to "${cleanName}".`);
                    }
                });
                addPropRow('Name', nameInp);

                // 2. Number of Inputs (1–16)
                const curIn = Math.max(1, curDef.doc?.inputs?.length || 1);
                const curOut = Math.max(1, curDef.doc?.outputs?.length || 1);
                const inSel = document.createElement('select');
                for (let n = 1; n <= (L.MAX_INPUTS || 16); n++) {
                    const o = document.createElement('option');
                    o.value = String(n);
                    o.textContent = `${n} input${n === 1 ? '' : 's'}`;
                    o.selected = n === curIn;
                    inSel.appendChild(o);
                }
                inSel.addEventListener('change', () => {
                    const next = L.clone(doc());
                    if (L.resizeSubcircuitPins(next, curSubId, Number(inSel.value), curOut)) {
                        history.commit(next);
                        recomputeAll();
                        setHint(`Updated "${curDef.name}" to ${inSel.value} input(s).`);
                    }
                });
                addPropRow('Inputs', inSel);

                // 3. Number of Outputs (1–16)
                const outSel = document.createElement('select');
                for (let n = 1; n <= (L.MAX_OUTPUTS || 16); n++) {
                    const o = document.createElement('option');
                    o.value = String(n);
                    o.textContent = `${n} output${n === 1 ? '' : 's'}`;
                    o.selected = n === curOut;
                    outSel.appendChild(o);
                }
                outSel.addEventListener('change', () => {
                    const next = L.clone(doc());
                    if (L.resizeSubcircuitPins(next, curSubId, curIn, Number(outSel.value))) {
                        history.commit(next);
                        recomputeAll();
                        setHint(`Updated "${curDef.name}" to ${outSel.value} output(s).`);
                    }
                });
                addPropRow('Outputs', outSel);
            }

            // 4. Switch definition (if multiple allowed definitions exist)
            const defs = Object.values(doc().subcircuits || {}).filter(d => !isSubcircuitBlockedHere(d.id) || d.id === curSubId);
            if (defs.length > 1) {
                const sel = document.createElement('select');
                for (const d of defs) {
                    const o = document.createElement('option');
                    o.value = d.id;
                    o.textContent = `${d.name} (${d.doc?.inputs?.length || 0}→${d.doc?.outputs?.length || 0})`;
                    o.selected = curSubId === d.id;
                    sel.appendChild(o);
                }
                sel.addEventListener('change', () => {
                    if (!sel.value) return;
                    commitGateMutation(g => {
                        g.subcircuitId = sel.value;
                        g.label = doc().subcircuits[sel.value]?.name || g.label;
                        g.state = { subState: {} };
                    });
                });
                addPropRow('Block Type', sel);
            }

            // 5. Open Subcircuit Editor (same as double-click) + Clone as New
            if (curDef) {
                const editBtn = document.createElement('button');
                editBtn.type = 'button';
                editBtn.className = 'logic-accent-btn';
                editBtn.textContent = '↗ Open Subcircuit (Double-Click)';
                editBtn.addEventListener('click', () => enterSubcircuitEditor(curSubId));
                wrap.appendChild(editBtn);

                const cloneBtn = document.createElement('button');
                cloneBtn.type = 'button';
                cloneBtn.textContent = 'Clone as Independent Subcircuit';
                cloneBtn.title = 'Fork a separate editable copy of this subcircuit for this block';
                cloneBtn.addEventListener('click', () => {
                    const next = L.clone(doc());
                    const srcDef = next.subcircuits?.[curSubId];
                    if (!srcDef) return;
                    const newDef = L.createSubcircuitDef(`${srcDef.name}_2`, srcDef.doc);
                    next.subcircuits[newDef.id] = newDef;
                    const g = next.gates.find(x => x.id === gate.id);
                    if (g) {
                        g.subcircuitId = newDef.id;
                        g.label = newDef.name;
                        g.state = { subState: {} };
                    }
                    history.commit(next);
                    activeSubcircuitId = newDef.id;
                    recomputeAll();
                    setHint(`Cloned "${srcDef.name}" as independent subcircuit "${newDef.name}".`);
                });
                wrap.appendChild(cloneBtn);
            }
        }

        wrap.hidden = wrap.children.length === 0;
    }

    function syncInspector() {
        const card = $('inspectorCard');
        const gateCtrls = $('gateInspectorControls');
        const ioCtrls = $('ioInspectorControls');
        const extCtrls = $('extInspectorControls');
        const negRow = $('inspectorNegatedRow');
        const propsWrap = $('inspectorPropsWrap');
        const toggleValBtn = $('toggleSelectedValueBtn');
        const rotateBtn = $('rotateSelectedBtn');
        const dupBtn = $('duplicateSelectedBtn');

        const hideExtFields = () => {
            extCtrls.hidden = true;
            negRow.hidden = true;
            propsWrap.hidden = true;
            [
                'inspectorWidth', 'inspectorWidthLabel',
                'inspectorRadix', 'inspectorRadixLabel',
                'inspectorBusValue', 'inspectorBusValueLabel',
                'inspectorXorMode', 'inspectorXorModeLabel',
                'inspectorOutputMode', 'inspectorOutputModeLabel',
                'inspectorTrigger', 'inspectorTriggerLabel',
                'inspectorDelay', 'inspectorDelayLabel'
            ].forEach(id => { if ($(id)) $(id).hidden = true; });
        };

        if (!selected) {
            card.hidden = true;
            return;
        }

        if (selected.kind === 'wire') {
            const w = doc().wires.find(x => x.id === selected.id);
            if (!w) {
                selected = null;
                card.hidden = true;
                return;
            }
            card.hidden = false;
            const bendCount = w.waypoints ? w.waypoints.length : 0;
            $('inspectorTitle').textContent = bendCount ? `Selected Wire (${bendCount} joint${bendCount === 1 ? '' : 's'})` : 'Selected Wire';
            gateCtrls.hidden = true;
            ioCtrls.hidden = true;
            hideExtFields();
            if (bendCount > 0) {
                toggleValBtn.hidden = false;
                toggleValBtn.textContent = '↺ Reset Wire Bends (Auto-Route)';
            } else {
                toggleValBtn.hidden = true;
            }
            rotateBtn.hidden = true;
            dupBtn.hidden = true;
            return;
        }

        const found = L.findNode(doc(), selected.id);
        if (!found) {
            selected = null;
            card.hidden = true;
            return;
        }

        card.hidden = false;
        hideExtFields();
        const { kind, node } = found;

        if (kind === 'gate') {
            const spec = L.getBlockSpec ? L.getBlockSpec(node, doc()) : (L.BLOCK_SPECS && L.BLOCK_SPECS[node.type]);
            const isSub = node.type === 'SUBCIRCUIT';
            $('inspectorTitle').textContent = isSub
                ? `Subcircuit · ${spec?.label || 'SUB'}`
                : (spec ? `${spec.subLabel} (${spec.label})` : `${node.type} Gate`);
            gateCtrls.hidden = isSub;
            ioCtrls.hidden = true;

            if (node.type === 'BUTTON') {
                toggleValBtn.hidden = false;
                toggleValBtn.textContent = `Button: ${node.state?.pressed ? 'PRESSED (1)' : 'RELEASED (0)'} · Click to Toggle`;
            } else if (node.type === 'DIP_SWITCH') {
                toggleValBtn.hidden = false;
                const v = (node.state?.value ?? 0) >>> 0;
                toggleValBtn.textContent = `DIP = 0x${v.toString(16).toUpperCase()} · Click to Increment`;
            } else if (spec && spec.stateful && !['RAM', 'DUAL_RAM', 'ROM', 'TTY', 'KEYBOARD', 'RTC', 'SUBCIRCUIT', 'MATRIX_KEYPAD'].includes(node.type)) {
                toggleValBtn.hidden = false;
                if (node.type === 'CLOCK' || node.type === 'TIMER555') {
                    const q = node.state?.q ? 1 : 0;
                    toggleValBtn.textContent = `${node.type === 'TIMER555' ? '555 OUT' : 'CLK'} = ${q} · Click to Pulse Edge`;
                } else if (node.type === 'CNT4' || node.type === 'BCD_CNT') {
                    const cnt = (Number(node.state?.count) || 0) & 0x0f;
                    toggleValBtn.textContent = `Count = ${cnt} (0x${cnt.toString(16).toUpperCase()}) · Reset to 0`;
                } else if (node.type === 'RING4') {
                    const b = Array.isArray(node.state?.bits) ? node.state.bits : [1, 0, 0, 0];
                    toggleValBtn.textContent = `Ring [${b[3]}${b[2]}${b[1]}${b[0]}] · Reset to 0001`;
                } else if (['REG4', 'SREG4', 'SISO4', 'PISO4', 'USR4', 'JOHN4'].includes(node.type)) {
                    const b = Array.isArray(node.state?.bits) ? node.state.bits : [0, 0, 0, 0];
                    toggleValBtn.textContent = `Bits [${b[3]}${b[2]}${b[1]}${b[0]}] · Clear to 0000`;
                } else if (['REGISTER_N', 'COUNTER_N', 'SHIFT_REG_N', 'RANDOM'].includes(node.type)) {
                    const v = node.type === 'RANDOM' ? (node.state?.q ?? 0) : (node.state?.value ?? 0);
                    toggleValBtn.textContent = `Value = 0x${(v >>> 0).toString(16).toUpperCase()} · Clear to 0`;
                } else {
                    const q = node.state?.q ? 1 : 0;
                    toggleValBtn.textContent = `Stored Q = ${q} · Click to Toggle Memory`;
                }
            } else {
                toggleValBtn.hidden = true;
            }
            rotateBtn.hidden = false;
            dupBtn.hidden = false;

            $('inspectorGateType').value = node.type;
            const variableFanIn = L.MULTI_INPUT_GATES ? L.MULTI_INPUT_GATES.has(node.type) : !spec;
            const fixedFanIn = L.SINGLE_INPUT_GATES.has(node.type) || (Boolean(spec) && !variableFanIn);
            $('inspectorFanIn').hidden = fixedFanIn;
            $('inspectorFanInLabel').hidden = fixedFanIn;
            if (!fixedFanIn) {
                $('inspectorFanIn').value = String(node.fanIn);
            }

            // Extended gate/component attributes (bit width controls removed for clean 1-bit schematic focus)
            if (!spec) {
                extCtrls.hidden = false;
                $('inspectorOutputMode').hidden = false;
                $('inspectorOutputModeLabel').hidden = false;
                $('inspectorOutputMode').value = node.outputMode || '01';

                if (node.type === 'XOR' || node.type === 'XNOR') {
                    $('inspectorXorMode').hidden = false;
                    $('inspectorXorModeLabel').hidden = false;
                    $('inspectorXorMode').value = node.xorMode || 'odd';
                }

                // Input negation bubbles
                const fanIn = L.normalizeFanIn(node.type, node.fanIn, node, doc());
                const pills = $('inspectorNegatedPills');
                pills.replaceChildren();
                const negMask = node.negatedMask || 0;
                for (let i = 0; i < fanIn; i++) {
                    const btn = document.createElement('button');
                    btn.type = 'button';
                    btn.className = 'logic-neg-pill';
                    const isNeg = Boolean((negMask >>> i) & 1);
                    btn.setAttribute('aria-pressed', String(isNeg));
                    btn.textContent = isNeg ? `○ In${i}` : `In${i}`;
                    btn.addEventListener('click', () => {
                        commitGateMutation(g => {
                            g.negatedMask = ((g.negatedMask || 0) ^ (1 << i)) >>> 0;
                        });
                    });
                    pills.appendChild(btn);
                }
                negRow.hidden = false;
            }
            if (spec?.clocked) {
                extCtrls.hidden = false;
                $('inspectorTrigger').hidden = false;
                $('inspectorTriggerLabel').hidden = false;
                $('inspectorTrigger').value = node.trigger || 'rising';
            }
            if (node.type !== 'SUBCIRCUIT') {
                extCtrls.hidden = false;
                $('inspectorDelay').hidden = false;
                $('inspectorDelayLabel').hidden = false;
                $('inspectorDelay').value = String(node.delay || 1);
            }

            syncInspectorProps(node);
        } else if (kind === 'input') {
            $('inspectorTitle').textContent = `Input ${node.name}`;
            gateCtrls.hidden = true;
            ioCtrls.hidden = false;
            toggleValBtn.hidden = false;
            toggleValBtn.textContent = `State: ${node.value ? '1 (High)' : '0 (Low)'} · Click to Toggle`;
            rotateBtn.hidden = true;
            dupBtn.hidden = true;

            $('inspectorIoLabel').textContent = 'Input Variable';
            const sel = $('inspectorIoName');
            sel.replaceChildren();
            const used = new Set(doc().inputs.filter(i => i.id !== node.id).map(i => i.name));
            const allInNames = [...L.INPUT_NAMES];
            if (!allInNames.includes(node.name)) allInNames.unshift(node.name);
            for (const name of allInNames) {
                const opt = document.createElement('option');
                opt.value = name;
                opt.textContent = used.has(name) ? `${name} (swap)` : name;
                opt.selected = name === node.name;
                sel.appendChild(opt);
            }
            const showCustom = subcircuitNavStack.length > 0;
            if ($('inspectorIoCustomLabel')) $('inspectorIoCustomLabel').hidden = !showCustom;
            if ($('inspectorIoCustomName')) {
                $('inspectorIoCustomName').hidden = !showCustom;
                $('inspectorIoCustomName').value = node.name;
            }
        } else if (kind === 'output') {
            $('inspectorTitle').textContent = `Output ${node.name}`;
            gateCtrls.hidden = true;
            ioCtrls.hidden = false;
            toggleValBtn.hidden = true;
            rotateBtn.hidden = true;
            dupBtn.hidden = true;

            $('inspectorIoLabel').textContent = 'Output Symbol';
            const sel = $('inspectorIoName');
            sel.replaceChildren();
            const used = new Set(doc().outputs.filter(o => o.id !== node.id).map(o => o.name));
            const allOutNames = [...L.OUTPUT_NAMES];
            if (!allOutNames.includes(node.name)) allOutNames.unshift(node.name);
            for (const name of allOutNames) {
                const opt = document.createElement('option');
                opt.value = name;
                opt.textContent = used.has(name) ? `${name} (swap)` : name;
                opt.selected = name === node.name;
                sel.appendChild(opt);
            }
            const showCustom = subcircuitNavStack.length > 0;
            if ($('inspectorIoCustomLabel')) $('inspectorIoCustomLabel').hidden = !showCustom;
            if ($('inspectorIoCustomName')) {
                $('inspectorIoCustomName').hidden = !showCustom;
                $('inspectorIoCustomName').value = node.name;
            }
        } else if (kind === 'const') {
            const isSw = Boolean(node.isSwitch);
            $('inspectorTitle').textContent = isSw
                ? `Switch (${node.value ? '1 · Closed' : '0 · Open'})`
                : `Constant ${node.value ? '1' : '0'}`;
            gateCtrls.hidden = true;
            ioCtrls.hidden = true;
            toggleValBtn.hidden = false;
            toggleValBtn.textContent = isSw
                ? `Switch: ${node.value ? '1 (Closed)' : '0 (Open)'} · Click to Toggle`
                : `Constant Value: ${node.value ? '1' : '0'} · Click to Flip`;
            rotateBtn.hidden = true;
            dupBtn.hidden = false;
        }
    }

    function syncDock() {
        document.querySelectorAll('.logic-dock-tabs button[data-tab]').forEach(btn => {
            btn.setAttribute('aria-selected', String(btn.dataset.tab === activeDockTab));
        });
        $('panelTable').hidden = activeDockTab !== 'table';
        $('panelKmap').hidden = activeDockTab !== 'kmap' || !hasSimplifier;
        $('panelSimplify').hidden = activeDockTab !== 'simplify' || !hasSimplifier;

        renderTruthTablePanel();
        if (hasSimplifier) {
            renderKmapPanel();
            renderSimplifyPanel();
        }
    }

    function getEffectiveTruthValue(outName, row) {
        const edited = editedTruthByOutput.get(outName);
        if (edited && row.index < edited.length) {
            return edited[row.index];
        }
        return row.outputs[outName];
    }

    function cycleTruthCell(outName, rowIndex, currentVal) {
        const nextVal = currentVal === 0 ? 1 : (currentVal === 1 ? '-' : 0);
        const maxMapVars = Math.min(6, truthTable.vars.length);
        const numRows = 1 << maxMapVars;
        if (!editedTruthByOutput.has(outName)) {
            const arr = [];
            for (let i = 0; i < numRows; i++) {
                const r = truthTable.rows[i];
                const raw = r ? r.outputs[outName] : 0;
                arr.push((raw === 0 || raw === 1 || raw === '-') ? raw : 0);
            }
            editedTruthByOutput.set(outName, arr);
        }
        const arr = editedTruthByOutput.get(outName);
        if (rowIndex < arr.length) arr[rowIndex] = nextVal;

        if (!dontCaresByOutput.has(outName)) dontCaresByOutput.set(outName, new Set());
        const dcSet = dontCaresByOutput.get(outName);
        if (nextVal === '-') dcSet.add(rowIndex);
        else dcSet.delete(rowIndex);

        if (hasSimplifier && maxMapVars > 0) {
            const style = $('notationSelect')?.value || 'compact';
            simplifiedByOutput.set(outName, L.simplify({
                vars: truthTable.vars.slice(0, maxMapVars),
                truthBits: arr,
                style
            }));
        }
        $('applyTruthTableBtn').hidden = false;
        renderTruthTablePanel();
        if (hasSimplifier) {
            renderKmapPanel();
            renderSimplifyPanel();
        }
    }

    function renderTruthTablePanel() {
        const thead = $('truthTableHead');
        const tbody = $('truthTableBody');
        const idCard = $('functionIdentityCard');
        const unsupBox = $('truthUnsupportedMsg');
        thead.replaceChildren();
        tbody.replaceChildren();
        idCard.replaceChildren();

        if (truthTable.unsupportedReason) {
            if (unsupBox) {
                unsupBox.hidden = false;
                unsupBox.textContent = truthTable.unsupportedReason === 'memory'
                    ? 'Truth table extraction is disabled for circuits containing RAM / ROM memory blocks.'
                    : 'Truth table extraction is disabled for circuits containing multi-bit buses (width > 1) or splitters.';
            }
            return;
        }
        if (unsupBox) unsupBox.hidden = true;

        const { vars, outputs, rows, outputSummaries } = truthTable;
        $('applyTruthTableBtn').hidden = editedTruthByOutput.size === 0;
        const ttHint = $('truthTableHint');
        if (ttHint) {
            if (vars.length > 6) {
                const activeSlice = vars.slice(0, 6).join(', ');
                const held = vars.slice(6).join(', ');
                ttHint.textContent = `Showing 64-row live slice over (${activeSlice}) with (${held}) held at current canvas values. Toggle any extra input to inspect other slices.`;
            } else {
                ttHint.textContent = 'Click any row to set inputs on the schematic and trace the active path.';
            }
        }

        const headRow = document.createElement('tr');
        if (vars.length === 0) {
            const th = document.createElement('th');
            th.textContent = 'Const';
            headRow.appendChild(th);
        } else {
            for (const v of vars) {
                const th = document.createElement('th');
                th.textContent = v;
                headRow.appendChild(th);
            }
        }

        if (outputs.length === 0) {
            const th = document.createElement('th');
            th.className = 'out-col';
            th.textContent = 'Out';
            headRow.appendChild(th);
        } else {
            for (const o of outputs) {
                const th = document.createElement('th');
                th.className = 'out-col';
                th.textContent = o.name;
                headRow.appendChild(th);
            }
        }
        thead.appendChild(headRow);

        for (const r of rows) {
            const tr = document.createElement('tr');
            if (r.active) tr.className = 'active-row';
            tr.title = editTruthMode
                ? 'Click output cells to cycle 0 → 1 → - (don\'t-care)'
                : 'Click to apply this input state on the schematic';
            tr.addEventListener('click', () => {
                if (!editTruthMode) applyInputCombination(r.inputBits);
            });

            if (vars.length === 0) {
                const td = document.createElement('td');
                td.textContent = '—';
                tr.appendChild(td);
            } else {
                for (const bit of r.inputBits) {
                    const td = document.createElement('td');
                    td.className = bit ? 'val-1' : 'val-0';
                    td.textContent = String(bit);
                    tr.appendChild(td);
                }
            }

            if (outputs.length === 0) {
                const td = document.createElement('td');
                td.className = 'out-col val-0';
                td.textContent = '—';
                tr.appendChild(td);
            } else {
                for (const o of outputs) {
                    const val = getEffectiveTruthValue(o.name, r);
                    const td = document.createElement('td');
                    td.className = 'out-col '
                        + (val === 1 ? 'val-1' : val === '-' ? 'val-dc' : 'val-0')
                        + (editTruthMode ? ' editable-cell' : '');
                    td.textContent = String(val);
                    if (editTruthMode) {
                        td.addEventListener('click', ev => {
                            ev.stopPropagation();
                            cycleTruthCell(o.name, r.index, val);
                        });
                    }
                    tr.appendChild(td);
                }
            }
            tbody.appendChild(tr);
        }

        // Populate Function Identity Card for focused output
        const focusedSummary = outputSummaries.get(focusedOutputName) || (outputs[0] && outputSummaries.get(outputs[0].name));
        if (!focusedSummary || !focusedSummary.valid) {
            const dt = document.createElement('dt');
            dt.textContent = 'Status';
            const dd = document.createElement('dd');
            dd.textContent = focusedSummary?.loop ? 'Feedback loop detected' : 'Connect all gate inputs to view minterms';
            idCard.append(dt, dd);
            return;
        }

        const addRow = (label, value) => {
            const dt = document.createElement('dt');
            dt.textContent = label;
            const dd = document.createElement('dd');
            dd.textContent = value;
            idCard.append(dt, dd);
        };

        const simp = simplifiedByOutput.get(focusedSummary.name);
        const mins = simp ? simp.minterms : focusedSummary.minterms;
        const maxs = simp ? simp.maxterms : focusedSummary.maxterms;
        const dcs = simp?.dontCares || focusedSummary.dontCares || [];

        addRow(`Output ${focusedSummary.name} Minterms`, mins.length ? `Σm(${mins.join(', ')})` : '∅ (Always 0)');
        if (dcs.length) addRow(`Don't-Cares`, `Σd(${dcs.join(', ')})`);
        addRow(`Output ${focusedSummary.name} Maxterms`, maxs.length ? `ΠM(${maxs.join(', ')})` : '∅ (Always 1)');
        if (vars.length <= 4) {
            addRow('16-Bit Truth Mask', `0x${focusedSummary.mask16.toString(16).toUpperCase().padStart(4, '0')}`);
        }
    }

    function sortDocInputs(inputs) {
        return [...(inputs || [])].sort((a, b) => {
            const ia = L.INPUT_NAMES.indexOf(a.name);
            const ib = L.INPUT_NAMES.indexOf(b.name);
            if (ia >= 0 && ib >= 0) return ia - ib;
            if (ia >= 0) return -1;
            if (ib >= 0) return 1;
            return String(a.name).localeCompare(String(b.name));
        });
    }

    function sortDocOutputs(outputs) {
        return [...(outputs || [])].sort((a, b) => {
            const ia = L.OUTPUT_NAMES.indexOf(a.name);
            const ib = L.OUTPUT_NAMES.indexOf(b.name);
            if (ia >= 0 && ib >= 0) return ia - ib;
            if (ia >= 0) return -1;
            if (ib >= 0) return 1;
            return String(a.name).localeCompare(String(b.name));
        });
    }

    function applyInputCombination(bits) {
        const orderedInputs = (truthTable && Array.isArray(truthTable.inputs) && truthTable.inputs.length === doc().inputs.length)
            ? truthTable.inputs.map(ti => doc().inputs.find(inp => inp.id === ti.id)).filter(Boolean)
            : sortDocInputs(doc().inputs);
        if (!orderedInputs.length) return;
        orderedInputs.forEach((inp, idx) => {
            if (idx < bits.length) inp.value = bits[idx] ? 1 : 0;
        });
        recomputeInputToggle();
    }

    function applyMintermIndex(mintermIndex) {
        const kmapVars = truthTable.vars.slice(0, 6);
        const k = kmapVars.length;
        if (!k) return;
        const orderedInputs = (truthTable && Array.isArray(truthTable.inputs) && truthTable.inputs.length === doc().inputs.length)
            ? truthTable.inputs.map(ti => doc().inputs.find(inp => inp.id === ti.id)).filter(Boolean)
            : sortDocInputs(doc().inputs);
        for (let j = 0; j < k; j++) {
            if (orderedInputs[j]) {
                orderedInputs[j].value = (mintermIndex >> (k - 1 - j)) & 1;
            }
        }
        recomputeInputToggle();
    }

    const KMAP_LOOP_COLORS = ['#37e0a1', '#38bdf8', '#f59e0b', '#a855f7', '#f43f5e', '#ec4899', '#14b8a6', '#84cc16'];

    function drawKmapLoopOverlays(table, svg, kmap) {
        if (!svg || !kmap || !Array.isArray(kmap.loopBoxes) || !kmap.loopBoxes.length) return;
        const tbody = table.querySelector('tbody');
        if (!tbody) return;
        const cellAt = (r, c) => tbody.children[r]?.children[c + 1] || null; // +1 for row header th
        const R = kmap.cells.length;
        const C = kmap.cells[0]?.length || 0;
        if (!R || !C) return;

        svg.setAttribute('width', String(table.offsetWidth));
        svg.setAttribute('height', String(table.offsetHeight));
        svg.setAttribute('viewBox', `0 0 ${table.offsetWidth} ${table.offsetHeight}`);
        svg.replaceChildren();

        const svgNS = 'http://www.w3.org/2000/svg';
        kmap.loopBoxes.forEach(box => {
            const col = KMAP_LOOP_COLORS[box.termIndex % KMAP_LOOP_COLORS.length];
            const isAct = activeKmapGroup === null || activeKmapGroup === box.termIndex;
            const opacity = activeKmapGroup === null ? 0.8 : (isAct ? 1 : 0.16);
            const inset = 3 + (box.termIndex % 3) * 2.5;

            const addRect = (r0, rSpan, c0, cSpan) => {
                const rEnd = (r0 + rSpan - 1) % R;
                const cEnd = (c0 + cSpan - 1) % C;
                const tl = cellAt(r0, c0);
                const br = cellAt(rEnd, cEnd);
                if (!tl || !br) return;
                const x = tl.offsetLeft + inset;
                const y = tl.offsetTop + inset;
                const w = (br.offsetLeft + br.offsetWidth) - tl.offsetLeft - inset * 2;
                const h = (br.offsetTop + br.offsetHeight) - tl.offsetTop - inset * 2;
                if (w <= 2 || h <= 2) return;
                const rect = document.createElementNS(svgNS, 'rect');
                rect.setAttribute('x', String(x));
                rect.setAttribute('y', String(y));
                rect.setAttribute('width', String(w));
                rect.setAttribute('height', String(h));
                rect.setAttribute('rx', '8');
                rect.setAttribute('fill', 'none');
                rect.setAttribute('stroke', col);
                rect.setAttribute('stroke-width', isAct && activeKmapGroup !== null ? '2.5' : '1.8');
                rect.setAttribute('stroke-opacity', String(opacity));
                if (box.wrapsH || box.wrapsV) rect.setAttribute('stroke-dasharray', '4 2');
                svg.appendChild(rect);
            };

            // Split wrap-around boxes cleanly across edges
            const rParts = box.wrapsV
                ? [{ r0: box.rowStart, span: R - box.rowStart }, { r0: 0, span: box.rowSpan - (R - box.rowStart) }]
                : [{ r0: box.rowStart, span: box.rowSpan }];
            const cParts = box.wrapsH
                ? [{ c0: box.colStart, span: C - box.colStart }, { c0: 0, span: box.colSpan - (C - box.colStart) }]
                : [{ c0: box.colStart, span: box.colSpan }];

            for (const rp of rParts) {
                for (const cp of cParts) {
                    if (rp.span > 0 && cp.span > 0) addRect(rp.r0, rp.span, cp.c0, cp.span);
                }
            }
        });
    }

    function renderKmapPanel() {
        const container = $('kmapContainer');
        const chipsWrap = $('kmapGroupChips');
        container.replaceChildren();
        chipsWrap.replaceChildren();

        $('kmapOutputLabel').textContent = `Output ${focusedOutputName}`;
        if (truthTable.unsupportedReason) {
            const p = document.createElement('p');
            p.className = 'logic-panel-hint';
            p.textContent = 'K-Map is unavailable for multi-bit bus or memory circuits.';
            container.appendChild(p);
            return;
        }

        const simp = simplifiedByOutput.get(focusedOutputName);
        if (!simp || !simp.kmap) {
            const p = document.createElement('p');
            p.className = 'logic-panel-hint';
            p.textContent = truthTable.vars.length > 6
                ? 'K-Map supports up to 6 variables (current circuit has ' + truthTable.vars.length + ').'
                : 'Wire a complete combinational circuit to Output ' + focusedOutputName + ' to generate its Karnaugh map.';
            container.appendChild(p);
            return;
        }

        const { kmap, sop } = simp;
        const style = $('notationSelect')?.value || 'compact';
        const kLen = kmap.vars.length;
        let activeMinterm = 0;
        for (let j = 0; j < kLen; j++) {
            const inp = truthTable.inputs[j];
            if (inp && inp.value) {
                activeMinterm |= (1 << (kLen - 1 - j));
            }
        }

        if (truthTable.vars.length > 6) {
            const extraSlice = truthTable.inputs
                .slice(6)
                .map(inp => `${inp.name}=${inp.value ? 1 : 0}`)
                .join(', ');
            const sliceNote = document.createElement('p');
            sliceNote.className = 'logic-panel-hint';
            sliceNote.style.marginBottom = '6px';
            sliceNote.textContent = `6-Variable K-Map (${kmap.vars.join(', ')}) conditioned on slice: ${extraSlice}`;
            container.appendChild(sliceNote);
        }

        const stage = document.createElement('div');
        stage.className = 'logic-kmap-stage' + (kLen >= 5 ? ' logic-kmap-compact' : '');

        const table = document.createElement('table');
        table.className = 'logic-kmap-table';

        const thead = document.createElement('thead');
        const trHead = document.createElement('tr');
        const corner = document.createElement('th');
        const rowVarText = kmap.rowVars.join('');
        const colVarText = kmap.colVars.join('');
        corner.textContent = rowVarText && colVarText ? `${rowVarText} \\ ${colVarText}` : (colVarText || 'Const');
        trHead.appendChild(corner);

        for (const colLbl of kmap.colLabels) {
            const th = document.createElement('th');
            th.textContent = colLbl;
            trHead.appendChild(th);
        }
        thead.appendChild(trHead);
        table.appendChild(thead);

        const tbody = document.createElement('tbody');
        kmap.cells.forEach((rowCells, rIdx) => {
            const tr = document.createElement('tr');
            const rowHeader = document.createElement('th');
            rowHeader.textContent = kmap.rowLabels[rIdx];
            tr.appendChild(rowHeader);

            for (const cell of rowCells) {
                const td = document.createElement('td');
                const inHighlightGroup = activeKmapGroup !== null && cell.groups.includes(activeKmapGroup);
                td.className = 'logic-kmap-cell'
                    + (cell.value === 1 ? ' is-one' : cell.value === '-' ? ' is-dc' : '')
                    + (cell.minterm === activeMinterm ? ' active-minterm' : '')
                    + (inHighlightGroup ? ' group-highlight' : '');
                td.dataset.minterm = String(cell.minterm);
                td.title = editTruthMode
                    ? `m${cell.minterm} · Click to cycle 0 → 1 → -`
                    : `m${cell.minterm} · Click to set inputs to this cell`;
                td.textContent = String(cell.value);

                const sub = document.createElement('span');
                sub.className = 'logic-kmap-mindex';
                sub.textContent = `m${cell.minterm}`;
                td.appendChild(sub);

                td.addEventListener('click', () => {
                    if (editTruthMode) {
                        cycleTruthCell(focusedOutputName, cell.minterm, cell.value);
                    } else {
                        applyMintermIndex(cell.minterm);
                    }
                });
                tr.appendChild(td);
            }
            tbody.appendChild(tr);
        });
        table.appendChild(tbody);

        const svgNS = 'http://www.w3.org/2000/svg';
        const svg = document.createElementNS(svgNS, 'svg');
        svg.setAttribute('class', 'logic-kmap-svg');
        stage.append(table, svg);
        container.appendChild(stage);
        requestAnimationFrame(() => drawKmapLoopOverlays(table, svg, kmap));

        // Render clickable Prime Implicant group chips
        if (sop.constant === 0 || sop.constant === 1) {
            const badge = document.createElement('span');
            badge.className = 'logic-panel-hint';
            badge.textContent = sop.constant === 1 ? 'Constant 1 (all cells covered)' : 'Constant 0 (no 1-cells)';
            chipsWrap.appendChild(badge);
            return;
        }

        sop.terms.forEach((term, gIdx) => {
            const chip = document.createElement('button');
            chip.type = 'button';
            chip.className = 'logic-group-chip' + (activeKmapGroup === gIdx ? ' active' : '');
            const color = KMAP_LOOP_COLORS[gIdx % KMAP_LOOP_COLORS.length];
            chip.style.borderColor = color;
            const termStr = L.formatProductTerm(term.literals, style);
            chip.textContent = `${termStr}  [m${(term.minterms || []).join(',m')}]`;
            chip.addEventListener('mouseenter', () => {
                activeKmapGroup = gIdx;
                renderKmapPanel();
            });
            chip.addEventListener('click', () => {
                activeKmapGroup = activeKmapGroup === gIdx ? null : gIdx;
                renderKmapPanel();
            });
            chipsWrap.appendChild(chip);
        });
    }

    function renderSimplifyPanel() {
        $('simplifyOutputLabel').textContent = `Output ${focusedOutputName}`;
        const style = $('notationSelect')?.value || 'compact';
        const outObj = doc().outputs.find(o => o.name === focusedOutputName) || doc().outputs[0];
        const simp = simplifiedByOutput.get(focusedOutputName);
        const piList = $('primeImplicantList');
        piList.replaceChildren();

        const hasValidSimp = Boolean(outObj && simp);
        $('applySopBtn').disabled = !hasValidSimp;
        $('applyPosBtn').disabled = !hasValidSimp;
        $('convertNandBtn').disabled = !hasValidSimp;
        $('convertNorBtn').disabled = !hasValidSimp;

        if (!outObj) {
            $('cardDrawnExpr').textContent = 'No output placed';
            $('cardDrawnCost').textContent = '—';
            $('cardSopExpr').textContent = '—';
            $('cardSopCost').textContent = '—';
            $('cardPosExpr').textContent = '—';
            $('cardPosCost').textContent = '—';
            return;
        }

        const ast = L.buildOutputAst(doc(), outObj.id);
        const drawnStr = L.formatAst(ast, style);
        const drawnLiterals = L.countAstLiterals(ast);
        $('cardDrawnExpr').textContent = `${outObj.name} = ${drawnStr}`;
        $('cardDrawnCost').textContent = `${doc().gates.length} gates · ${drawnLiterals} literals · ${evaluation.stats.transistors} CMOS transistors`;

        if (!simp) {
            $('cardSopExpr').textContent = 'Connect all gate inputs first';
            $('cardSopCost').textContent = '—';
            $('cardPosExpr').textContent = '—';
            $('cardPosCost').textContent = '—';
            return;
        }

        const sopExpr = simp.sop.format(style);
        const posExpr = simp.pos.format(style);
        $('cardSopExpr').textContent = `${outObj.name} = ${sopExpr}`;
        $('cardSopCost').textContent = `${simp.sop.cost.gates} gates · ${simp.sop.cost.literals} literals · ${simp.sop.cost.transistors} CMOS transistors`;

        $('cardPosExpr').textContent = `${outObj.name} = ${posExpr}`;
        $('cardPosCost').textContent = `${simp.pos.cost.gates} gates · ${simp.pos.cost.literals} literals · ${simp.pos.cost.transistors} CMOS transistors`;

        if (!simp.sop.primeImplicants.length) {
            const li = document.createElement('li');
            li.textContent = `Constant function (${outObj.name} = ${simp.sop.constant}) — no prime implicants needed.`;
            piList.appendChild(li);
            return;
        }

        for (const pi of simp.sop.primeImplicants) {
            const li = document.createElement('li');
            const code = document.createElement('code');
            code.textContent = L.formatProductTerm(pi.literals, style);
            const meta = document.createElement('span');
            meta.style.color = pi.essential ? '#37e0a1' : '#96a5ba';
            meta.textContent = `${pi.essential ? '★ Essential' : 'Prime'} · m(${pi.minterms.join(', ')})`;
            li.append(code, meta);
            piList.appendChild(li);
        }
    }

    function syncFooter() {
        const s = evaluation.stats;
        $('statGates').textContent = String(s.gates);
        $('statInputs').textContent = String(s.inputs);
        $('statOutputs').textContent = String(s.outputs);
        const maxInputs = L.MAX_INPUTS || L.INPUT_NAMES.length || 16;
        const maxOutputs = L.MAX_OUTPUTS || L.OUTPUT_NAMES.length || 16;
        if ($('statInputsMax')) $('statInputsMax').textContent = `/${maxInputs}`;
        if ($('statOutputsMax')) $('statOutputsMax').textContent = `/${maxOutputs}`;
        $('statDepth').textContent = String(s.depth);
        $('statTransistors').textContent = String(s.transistors);
        if ($('statSimTick')) $('statSimTick').textContent = String(simTick);

        const oscBadge = $('oscIndicatorBadge');
        if (oscBadge) {
            const isOsc = Boolean(evaluation.isOscillating);
            oscBadge.hidden = !isOsc;
            if (isOsc) {
                const pts = evaluation.oscPoints ? evaluation.oscPoints.size : 0;
                oscBadge.textContent = `⚠ Oscillating${pts ? ` (${pts})` : ''}`;
            }
        }

        const statusEl = $('statStatus');
        if (evaluation.isOscillating || evaluation.hasLoop) {
            statusEl.className = 'logic-status-err';
            statusEl.textContent = evaluation.isOscillating ? '⚠ Oscillation detected' : '⚠ Feedback loop detected';
        } else if (evaluation.widthErrors && evaluation.widthErrors.length > 0) {
            statusEl.className = 'logic-status-warn';
            statusEl.textContent = `⚠ Width mismatch (${evaluation.widthErrors.length})`;
        } else {
            const anyFloatingOut = doc().outputs.some(o => !evaluation.nodes.get(o.id)?.valid);
            if (anyFloatingOut) {
                statusEl.className = 'logic-status-warn';
                statusEl.textContent = '● Unconnected pins present';
            } else if (evaluation.hasSequential) {
                statusEl.className = 'logic-status-ok';
                statusEl.textContent = '↻ Sequential logic active';
            } else {
                statusEl.className = 'logic-status-ok';
                statusEl.textContent = '✓ Valid combinational circuit';
            }
        }
        const clkBar = $('clockTransportBar');
        if (clkBar) {
            const clocks = doc().gates.filter(g => g.type === 'CLOCK' || g.type === 'TIMER555');
            clkBar.hidden = clocks.length === 0;
            if (clocks.length > 0) {
                const anyRunning = clocks.some(c => c.running !== false);
                const ppBtn = $('clkPlayPauseBtn');
                if (ppBtn) ppBtn.textContent = anyRunning ? '⏸ Pause CLK' : '▶ Run CLK';
            }
        }
    }

    function drawCanvas() {
        const currentDoc = doc();
        const geom = renderer.geometry(currentDoc);
        let wirePreviewPath = null;
        if (wireStartPin && cursorWorld) {
            const snapPin = L.findSnapPin(
                currentDoc,
                cursorWorld,
                18 / renderer.view.zoom,
                wireStartPin,
                geom.pins
            );
            const snapTarget = snapPin || L.snapPoint(cursorWorld, $('snapToggle').checked);
            wirePreviewPath = L.previewWireRoute(currentDoc, wireStartPin, snapTarget, wireDraftJoints);
        }

        let placementPreview = null;
        if (cursorWorld && L.isPlacementTool(tool) && (!dragState || dragState.type === 'place' || dragState.type === 'toolbarDrag')) {
            const snap = $('snapToggle').checked && !dragState?.freeSnap;
            placementPreview = {
                tool,
                point: L.snapPoint(cursorWorld, snap),
                rotation: placementRotation,
                subcircuitId: activeSubcircuitId
            };
        }

        let dragSnapPreview = null;
        if (dragState && dragState.type === 'moveNode' && dragState.moved && $('snapToggle').checked && !dragState.freeSnap) {
            const found = L.findNode(currentDoc, dragState.id);
            if (found) {
                dragSnapPreview = {
                    kind: found.kind,
                    node: found.node,
                    point: L.snapPoint(found.node.position, true)
                };
            }
        }

        // Dynamic canvas cursor feedback
        if (tool === 'pan' || (dragState && dragState.type === 'pan')) {
            canvas.style.cursor = dragState ? 'grabbing' : 'grab';
        } else if (L.isPlacementTool(tool) || tool === 'wire' || wireStartPin) {
            canvas.style.cursor = 'crosshair';
        } else if (dragState && dragState.type === 'moveNode' && dragState.moved) {
            canvas.style.cursor = 'grabbing';
        } else if (hoverPinKey) {
            canvas.style.cursor = 'crosshair';
        } else {
            canvas.style.cursor = 'default';
        }

        renderer.render(currentDoc, evaluation, {
            selected,
            hoverNodeId,
            hoverPinKey,
            wireStartPin,
            wirePreviewPath,
            wireDraftJoints,
            placementPreview,
            dragSnapPreview
        });
    }

    function setTool(nextTool) {
        tool = nextTool;
        clearWireDraft();
        if (dragState && dragState.type !== 'toolbarDrag') {
            dragState = null;
            draftDoc = null;
        }
        syncHeaderAndTools();

        if (tool === 'select') {
            setHint('Click a pin to wire, then click empty space to add bend joints, or drag components to move.');
        } else if (tool === 'wire') {
            setHint('Click any pin to start a wire, click empty space to bend around parts, click a target pin to finish (Backspace undoes bend, Esc cancels).');
        } else if (tool === 'input') {
            const maxIn = L.MAX_INPUTS || 16;
            const nextName = L.nextInputName(doc());
            setHint(nextName && doc().inputs.length < maxIn ? `Click on the canvas to place Input ${nextName} (up to ${maxIn} inputs).` : `Maximum of ${maxIn} inputs reached.`);
        } else if (tool === 'output') {
            const maxOut = L.MAX_OUTPUTS || 16;
            const nextName = L.nextOutputName(doc());
            setHint(nextName && doc().outputs.length < maxOut ? `Click on the canvas to place Output ${nextName} (up to ${maxOut} outputs).` : `Maximum of ${maxOut} outputs reached.`);
        } else if (tool === 'switch') {
            setHint('Click on the canvas to place a toggle Switch (0/1 — click to open/close; excluded from Truth Table & K-Map).');
        } else if (tool === 'const1' || tool === 'const0') {
            setHint(`Click on the canvas to place a constant ${tool === 'const1' ? '1' : '0'} source.`);
        } else if (tool === 'pan') {
            setHint('Drag anywhere on the canvas to pan the viewport.');
        } else {
            setHint(`Click on the canvas to place ${tool}. Press R to rotate before placing.`);
        }
        scheduleRender();
    }

    function autoConnectDroppedNode(targetDoc, nodeId) {
        const found = L.findNode(targetDoc, nodeId);
        if (!found) return;
        const myPins = L.nodePins(found.node, found.kind, targetDoc);
        const all = L.allPins(targetDoc);
        const occupiedInputs = new Set(targetDoc.wires.map(w => L.pinKey(w.to.nodeId, w.to.pin)));
        for (const mp of myPins) {
            for (const other of all.values()) {
                if (other.nodeId === nodeId) continue;
                if (!L.canConnectPins(mp, other)) continue;
                const inPin = mp.role === 'in' ? mp : other;
                if (inPin.role === 'in' && !inPin.multiDriver && occupiedInputs.has(inPin.key)) continue;
                if (Math.hypot(mp.x - other.x, mp.y - other.y) <= 8) {
                    if (L.connectWire(targetDoc, mp, other)) {
                        occupiedInputs.add(inPin.key);
                    }
                }
            }
        }
    }

    function placeElementAt(worldPt, freeSnap = false) {
        const snap = $('snapToggle').checked && !freeSnap;
        const pt = L.snapPoint(worldPt, snap);
        const next = L.clone(history.doc);
        let created = null;
        let createdKind = null;

        if (tool === 'input') {
            const maxIn = L.MAX_INPUTS || 16;
            if (next.inputs.length >= maxIn) {
                setHint(`Maximum of ${maxIn} inputs reached.`, true);
                return false;
            }
            created = L.createInput(next, pt.x, pt.y);
            if (!created) {
                setHint(`Maximum of ${maxIn} inputs reached.`, true);
                return false;
            }
            next.inputs.push(created);
            createdKind = 'input';
        } else if (tool === 'output') {
            const maxOut = L.MAX_OUTPUTS || 16;
            if (next.outputs.length >= maxOut) {
                setHint(`Maximum of ${maxOut} outputs reached.`, true);
                return false;
            }
            created = L.createOutput(next, pt.x, pt.y);
            if (!created) {
                setHint(`Maximum of ${maxOut} outputs reached.`, true);
                return false;
            }
            next.outputs.push(created);
            focusedOutputName = created.name;
            createdKind = 'output';
        } else if (tool === 'switch') {
            created = L.createSwitch ? L.createSwitch(pt.x, pt.y, 0) : L.createConst(0, pt.x, pt.y, { isSwitch: true });
            next.consts.push(created);
            createdKind = 'const';
        } else if (tool === 'const1' || tool === 'const0') {
            created = L.createConst(tool === 'const1' ? 1 : 0, pt.x, pt.y);
            next.consts.push(created);
            createdKind = 'const';
        } else if (L.isKnownGateType ? L.isKnownGateType(tool) : L.GATE_TYPES.includes(tool)) {
            let subId = null;
            if (tool === 'SUBCIRCUIT') {
                const subKeys = Object.keys(next.subcircuits || {}).filter(sid => !isSubcircuitBlockedHere(sid));
                if (!subKeys.length) {
                    openNewSubcircuitModal();
                    return false;
                }
                subId = (activeSubcircuitId && next.subcircuits[activeSubcircuitId] && !isSubcircuitBlockedHere(activeSubcircuitId))
                    ? activeSubcircuitId
                    : subKeys[0];
            }
            created = L.createGate(tool, pt.x, pt.y, 2, null, {
                rotation: placementRotation,
                subcircuitId: subId,
                doc: next
            });
            next.gates.push(created);
            createdKind = 'gate';
        }

        if (created) {
            autoConnectDroppedNode(next, created.id);
            history.commit(next);
            selected = { kind: createdKind, id: created.id };
            if (!$('repeatToggle').checked && !freeSnap) {
                setTool('select');
            }
            recomputeAll();
            return true;
        }
        return false;
    }

    function runSynthesis(mode) {
        try {
            const nextDoc = L.synthesizeCircuit(doc(), { mode });
            history.commit(nextDoc);
            selected = null;
            renderer.fit(doc());
            recomputeAll();
            const modeLabel = mode === 'sop'
                ? 'Minimal SOP (AND/OR/NOT)'
                : mode === 'pos'
                ? 'Minimal POS (OR/AND/NOT)'
                : mode === 'nand'
                ? 'Universal NAND-Only'
                : 'Universal NOR-Only';
            setHint(`Rebuilt circuit in ${modeLabel} form (truth-table equivalence verified). Press Undo to restore.`);
        } catch (err) {
            setHint(err.message || 'Cannot synthesize circuit.', true);
        }
    }

    // Populate examples dropdown (clean 1-bit PRESETS)
    const exampleSelect = $('exampleSelect');
    for (const [id, preset] of Object.entries(L.PRESETS || {})) {
        const opt = document.createElement('option');
        opt.value = id;
        opt.textContent = preset.name;
        exampleSelect.appendChild(opt);
    }

    function loadPresetById(id) {
        subcircuitNavStack.length = 0;
        if (!id) {
            history.commit(L.blank());
            selected = null;
            clearWireDraft();
            activeKmapGroup = null;
            dontCaresByOutput.clear();
            editedTruthByOutput.clear();
            renderer.fit(doc());
            recomputeAll();
            setHint('Workspace cleared. Place inputs, gates/blocks, and outputs, or choose an example.');
            return;
        }
        const preset = L.PRESETS?.[id] || L.EXTENDED_PRESETS?.[id];
        if (!preset) return;
        history.commit(L.makePreset(id));
        selected = null;
        clearWireDraft();
        activeKmapGroup = null;
        dontCaresByOutput.clear();
        editedTruthByOutput.clear();
        renderer.fit(doc());
        recomputeAll();
        setHint(preset.description);
    }

    exampleSelect.addEventListener('change', () => {
        loadPresetById(exampleSelect.value);
    });

    // Header buttons
    $('undoBtn').addEventListener('click', () => {
        if (history.undo()) {
            selected = null;
            clearWireDraft();
            recomputeAll();
        }
    });

    $('redoBtn').addEventListener('click', () => {
        if (history.redo()) {
            selected = null;
            clearWireDraft();
            recomputeAll();
        }
    });

    $('clearBtn').addEventListener('click', () => {
        if (subcircuitNavStack.length > 0) {
            const next = L.clone(doc());
            next.gates = [];
            next.consts = [];
            next.wires = [];
            history.commit(next);
            selected = null;
            clearWireDraft();
            renderer.fit(doc());
            recomputeAll();
            setHint('Cleared internal gates & wires (kept subcircuit Input and Output pins).');
            return;
        }
        history.commit(L.blank());
        selected = null;
        clearWireDraft();
        exampleSelect.value = '';
        renderer.fit(doc());
        recomputeAll();
        setHint('Workspace cleared. Add inputs (A–P), gates/blocks, subcircuits, and outputs (Y0–Y15).');
    });

    // Save / Open / B&W Schematic Image Export + Drag-and-Drop
    const IO = window.ElectricsimIO;
    function sanitizeLogicDocForExport(rawDoc) {
        const clean = L.clone(rawDoc);
        for (const g of (clean.gates || [])) {
            delete g._lastToggleMs;
            delete g._lastLive;
        }
        return clean;
    }

    function loadSavedLogicDoc(loadedDoc, meta) {
        subcircuitNavStack.length = 0;
        const clean = L.repairDocument ? L.repairDocument(sanitizeLogicDocForExport(loadedDoc)) : sanitizeLogicDocForExport(loadedDoc);
        // Always resume clocks & reset prevClk baseline so sequential schematics run immediately after PNG/JSON upload
        for (const g of (clean.gates || [])) {
            if (g.type === 'CLOCK' || g.type === 'TIMER555') {
                delete g._lastToggleMs;
                g.running = true;
            } else if ((L.BLOCK_SPECS?.[g.type]?.clocked || L.EXTENDED_BLOCK_SPECS?.[g.type]?.clocked) && g.state) {
                g.state.prevClk = null;
                if ('prevClkB' in g.state) g.state.prevClkB = null;
            }
        }
        history.commit(clean);
        selected = null;
        clearWireDraft();
        activeKmapGroup = null;
        if (exampleSelect) exampleSelect.value = '';
        const loadedClk = doc().gates.find(g => g.type === 'CLOCK' || g.type === 'TIMER555');
        if (loadedClk && $('clkFreqSelect')) {
            const hz = String(Number(loadedClk.hz) || 1);
            if ([...$('clkFreqSelect').options].some(o => o.value === hz)) {
                $('clkFreqSelect').value = hz;
            }
        }
        renderer.fit(doc());
        recomputeAll();
        const label = (meta && (meta.sourceFilename || meta.name)) || 'saved logic circuit';
        setHint(`Loaded "${label}"${meta && meta.sourceKind === 'png' ? ' (from B&W PNG)' : ''}.`);
    }

    function saveLogicFile() {
        if (!IO) return;
        const filename = IO.downloadSavedJson('logic', buildRootDocSnapshot());
        setHint(`Saved "${filename}" — drag & drop it back here anytime to restore.`);
    }

    async function exportLogicBWImage() {
        if (!IO) return;
        const bwCanvas = renderer.renderBWCanvas(doc(), evaluation);
        if (!bwCanvas) {
            setHint('Place at least one gate or input before exporting a B&W schematic image.');
            return;
        }
        try {
            const filename = await IO.downloadBWImage(bwCanvas, 'logic', buildRootDocSnapshot());
            setHint(`Exported B&W schematic "${filename}" (drag & drop this PNG back anytime to reload).`);
        } catch (err) {
            setHint(`Could not export B&W schematic: ${err.message}`);
        }
    }

    if ($('saveBtn')) $('saveBtn').addEventListener('click', saveLogicFile);
    if ($('exportBwBtn')) $('exportBwBtn').addEventListener('click', exportLogicBWImage);
    if ($('openBtn') && $('openFileInput')) {
        $('openBtn').addEventListener('click', () => {
            $('openFileInput').value = '';
            $('openFileInput').click();
        });
        const validateLogicImport = raw => {
            if (L.repairDocument) L.repairDocument(raw);
            return L.validateDocument(raw);
        };
        const reportImportError = err => {
            setHint(`⚠ ${err}`, true);
            if (IO && typeof IO.showNotice === 'function') IO.showNotice(`⚠ ${err}`, true);
        };
        $('openFileInput').addEventListener('change', async () => {
            const file = $('openFileInput').files && $('openFileInput').files[0];
            if (!file || !IO) return;
            const res = await IO.readImportedFile(file, 'logic', validateLogicImport);
            if (res.ok) loadSavedLogicDoc(res.doc, res.meta);
            else reportImportError(res.error);
        });
    }
    if (IO) {
        IO.attachDropZone({
            expectedLab: 'logic',
            labTitle: 'Logic Lab',
            validateFn: raw => {
                if (L.repairDocument) L.repairDocument(raw);
                return L.validateDocument(raw);
            },
            onLoad: loadSavedLogicDoc,
            onError: err => {
                setHint(`⚠ ${err}`, true);
                if (typeof IO.showNotice === 'function') IO.showNotice(`⚠ ${err}`, true);
            }
        });
    }

    // Formula bar controls
    const formulaBarEl = $('formulaBar');
    const formulaToggleEl = $('formulaToggle');
    if (formulaBarEl && formulaToggleEl) {
        formulaToggleEl.addEventListener('change', () => {
            formulaBarEl.hidden = !formulaToggleEl.checked;
            if (typeof renderer.resize === 'function') renderer.resize();
            scheduleRender();
        });
    }

    $('notationSelect').addEventListener('change', () => {
        recomputeAll();
    });

    $('copyFormulaBtn').addEventListener('click', () => {
        const style = $('notationSelect').value;
        const lines = truthTable.outputs.map(out => {
            const ast = L.buildOutputAst(doc(), out.id);
            return `${out.name} = ${L.formatAst(ast, style)}`;
        });
        const text = lines.join('\n') || '';
        if (navigator.clipboard && text) {
            navigator.clipboard.writeText(text).then(() => {
                $('copyFormulaBtn').textContent = 'Copied ✓';
                setTimeout(() => { $('copyFormulaBtn').textContent = 'Copy'; }, 1200);
            }).catch(() => {});
        }
    });

    $('openSimplifyBtn').addEventListener('click', () => {
        activeDockTab = 'simplify';
        syncDock();
    });

    $('quickApplySopBtn').addEventListener('click', () => runSynthesis('sop'));
    $('quickNandBtn').addEventListener('click', () => runSynthesis('nand'));
    $('quickNorBtn').addEventListener('click', () => runSynthesis('nor'));

    $('applySopBtn').addEventListener('click', () => runSynthesis('sop'));
    $('applyPosBtn').addEventListener('click', () => runSynthesis('pos'));
    $('convertNandBtn').addEventListener('click', () => runSynthesis('nand'));
    $('convertNorBtn').addEventListener('click', () => runSynthesis('nor'));

    // Tool buttons: support both clicking to select tool AND dragging directly onto the canvas
    document.querySelectorAll('.logic-tools button[data-tool]').forEach(btn => {
        btn.addEventListener('click', () => {
            setTool(btn.dataset.tool);
        });
        btn.addEventListener('pointerdown', e => {
            if (e.button !== 0 && e.pointerType === 'mouse') return;
            const nextTool = btn.dataset.tool;
            if (!L.isPlacementTool(nextTool) || btn.disabled) return;
            setTool(nextTool);
            dragState = {
                type: 'toolbarDrag',
                tool: nextTool,
                startClientX: e.clientX,
                startClientY: e.clientY,
                freeSnap: e.shiftKey
            };
        });
    });

    window.addEventListener('pointercancel', () => {
        if (dragState && dragState.type === 'toolbarDrag') {
            dragState = null;
            cursorWorld = null;
            scheduleRender();
        }
    });

    window.addEventListener('pointermove', e => {
        if (!dragState || dragState.type !== 'toolbarDrag') return;
        const rect = canvas.getBoundingClientRect();
        const overCanvas = e.clientX >= rect.left && e.clientX <= rect.right && e.clientY >= rect.top && e.clientY <= rect.bottom;
        dragState.freeSnap = e.shiftKey;
        if (overCanvas) {
            cursorWorld = renderer.world(e.clientX, e.clientY);
        } else {
            cursorWorld = null;
        }
        scheduleRender();
    });

    window.addEventListener('pointerup', e => {
        if (!dragState || dragState.type !== 'toolbarDrag') return;
        const rect = canvas.getBoundingClientRect();
        const overCanvas = e.clientX >= rect.left && e.clientX <= rect.right && e.clientY >= rect.top && e.clientY <= rect.bottom;
        const dist = Math.hypot(e.clientX - dragState.startClientX, e.clientY - dragState.startClientY);
        dragState = null;
        if (overCanvas && dist > 12) {
            const worldPt = renderer.world(e.clientX, e.clientY);
            cursorWorld = worldPt;
            placeElementAt(worldPt, e.shiftKey);
        }
    });

    $('rotatePlacementBtn').addEventListener('click', () => {
        placementRotation = (placementRotation + 90) % 360;
        scheduleRender();
    });

    // Zoom buttons (zoom smoothly around viewport center)
    const zoomBy = factor => {
        const nextZoom = Math.max(0.3, Math.min(2.4, renderer.view.zoom * factor));
        const ratio = nextZoom / renderer.view.zoom;
        renderer.view.panX *= ratio;
        renderer.view.panY *= ratio;
        renderer.view.zoom = nextZoom;
        scheduleRender();
    };
    $('zoomInBtn').addEventListener('click', () => zoomBy(1.2));
    $('zoomOutBtn').addEventListener('click', () => zoomBy(1 / 1.2));
    $('fitBtn').addEventListener('click', () => {
        renderer.fit(doc());
        scheduleRender();
    });

    // Inspector events
    $('closeInspectorBtn').addEventListener('click', () => {
        selected = null;
        syncInspector();
        scheduleRender();
    });

    $('inspectorGateType').addEventListener('change', e => {
        if (!selected || selected.kind !== 'gate') return;
        const next = L.clone(doc());
        if (L.setGateType(next, selected.id, e.target.value)) {
            history.commit(next);
            recomputeAll();
        }
    });

    $('inspectorFanIn').addEventListener('change', e => {
        if (!selected || selected.kind !== 'gate') return;
        const next = L.clone(doc());
        if (L.setGateFanIn(next, selected.id, Number(e.target.value))) {
            history.commit(next);
            recomputeAll();
        }
    });

    $('inspectorIoName').addEventListener('change', e => {
        if (!selected) return;
        const next = L.clone(doc());
        const found = L.findNode(next, selected.id);
        if (!found) return;
        const nextName = e.target.value;
        const oldName = found.node.name;
        if (found.kind === 'input') {
            const existing = next.inputs.find(i => i.id !== found.node.id && i.name === nextName);
            if (existing) existing.name = oldName;
        } else if (found.kind === 'output') {
            const existing = next.outputs.find(o => o.id !== found.node.id && o.name === nextName);
            if (existing) existing.name = oldName;
        }
        found.node.name = nextName;
        if (found.kind === 'output') focusedOutputName = found.node.name;
        history.commit(next);
        recomputeAll();
    });

    $('inspectorIoCustomName')?.addEventListener('change', e => {
        if (!selected) return;
        const raw = e.target.value.trim();
        if (!raw || (L.isValidSignalName && !L.isValidSignalName(raw))) {
            setHint('Pin label must start with a letter and use letters, numbers, or _ (e.g. Cin, Sum, Cout).', true);
            syncInspector();
            return;
        }
        const next = L.clone(doc());
        const found = L.findNode(next, selected.id);
        if (!found || (found.kind !== 'input' && found.kind !== 'output')) return;
        const list = found.kind === 'input' ? next.inputs : next.outputs;
        if (list.some(n => n.id !== found.node.id && n.name === raw)) {
            setHint(`Another ${found.kind} already uses the name "${raw}".`, true);
            syncInspector();
            return;
        }
        found.node.name = raw;
        if (found.kind === 'output') focusedOutputName = raw;
        history.commit(next);
        recomputeAll();
        setHint(`Renamed ${found.kind} pin to "${raw}".`);
    });

    $('inspectorWidth')?.addEventListener('change', e => {
        const w = Math.max(1, Math.min(32, Number(e.target.value) || 1));
        commitNodeMutation(node => {
            if (w > 1) node.width = w;
            else delete node.width;
            if (node.type === 'RAM' || node.type === 'DUAL_RAM' || node.type === 'ROM') {
                node.props = { ...(node.props || {}), dataBits: w };
            } else if (node.type === 'SPLITTER') {
                node.props = { ...(node.props || {}), width: w };
                delete node.props.branches;
            }
        });
    });

    $('inspectorRadix')?.addEventListener('change', e => {
        commitNodeMutation((node, kind) => {
            if (kind === 'gate') {
                node.props = { ...(node.props || {}), radix: e.target.value };
            } else {
                node.radix = e.target.value;
            }
        }, false);
    });

    $('inspectorBusValue')?.addEventListener('change', e => {
        const raw = e.target.value.trim();
        let parsed = 0;
        if (/^0x[0-9a-f]+$/i.test(raw)) parsed = parseInt(raw.slice(2), 16) >>> 0;
        else if (/^0b[01]+$/i.test(raw)) parsed = parseInt(raw.slice(2), 2) >>> 0;
        else if (/^0o[0-7]+$/i.test(raw)) parsed = parseInt(raw.slice(2), 8) >>> 0;
        else parsed = (Number(raw) || 0) >>> 0;
        commitNodeMutation(node => {
            const w = Math.max(1, node.width || 1);
            const mask = w >= 32 ? 0xFFFFFFFF >>> 0 : ((1 << w) - 1) >>> 0;
            node.value = (parsed & mask) >>> 0;
        }, false);
    });

    $('inspectorXorMode')?.addEventListener('change', e => {
        commitGateMutation(g => { g.xorMode = e.target.value; }, false);
    });

    $('inspectorOutputMode')?.addEventListener('change', e => {
        commitGateMutation(g => { g.outputMode = e.target.value; }, false);
    });

    $('inspectorTrigger')?.addEventListener('change', e => {
        commitGateMutation(g => { g.trigger = e.target.value; }, false);
    });

    $('inspectorDelay')?.addEventListener('change', e => {
        const d = Math.max(1, Math.min(20, Number(e.target.value) || 1));
        commitGateMutation(g => { g.delay = d; }, false);
    });

    $('toggleSelectedValueBtn').addEventListener('click', () => {
        if (!selected) return;
        if (selected.kind === 'wire') {
            const next = L.clone(history.doc);
            const w = next.wires.find(x => x.id === selected.id);
            if (w && w.waypoints && w.waypoints.length) {
                w.waypoints = [];
                history.commit(next);
                recomputeAll();
                setHint('Wire bends reset to obstacle-avoiding auto-route.');
            }
            return;
        }
        const found = L.findNode(doc(), selected.id);
        if (!found) return;
        if (found.kind === 'input') {
            found.node.value = found.node.value ? 0 : 1;
            recomputeInputToggle();
        } else if (found.kind === 'const') {
            found.node.value = found.node.value ? 0 : 1;
            recomputeAll({ topologyChanged: false, truthChanged: true });
        } else if (found.kind === 'gate') {
            const g = found.node;
            const spec = L.getBlockSpec ? L.getBlockSpec(g, doc()) : L.BLOCK_SPECS?.[g.type];
            if (g.type === 'BUTTON') {
                g.state = { ...(g.state || {}), pressed: !g.state?.pressed };
                recomputeAll({ topologyChanged: false, truthChanged: false, clockTick: true });
            } else if (g.type === 'DIP_SWITCH') {
                const w = Math.max(1, g.width || 4);
                const mask = w >= 32 ? 0xFFFFFFFF >>> 0 : ((1 << w) - 1) >>> 0;
                const nextV = (((g.state?.value ?? 0) + 1) & mask) >>> 0;
                g.state = { ...(g.state || {}), value: nextV };
                g.props = { ...(g.props || {}), value: nextV };
                recomputeAll({ topologyChanged: false, truthChanged: false, clockTick: true });
            } else if (spec?.stateful) {
                if (g.type === 'CLOCK' || g.type === 'TIMER555') {
                    const nextQ = g.state?.q ? 0 : 1;
                    g.state = { ...(g.state || {}), q: nextQ, ticks: (g.state?.ticks || 0) + 1 };
                } else if (g.type === 'CNT4' || g.type === 'BCD_CNT') {
                    g.state = { count: 0, prevClk: g.state?.prevClk ?? null, mode: 'CLEAR' };
                } else if (g.type === 'RING4') {
                    g.state = { bits: [1, 0, 0, 0], prevClk: g.state?.prevClk ?? null, mode: 'INIT' };
                } else if (['REG4', 'SREG4', 'SISO4', 'PISO4', 'USR4', 'JOHN4'].includes(g.type)) {
                    g.state = { bits: [0, 0, 0, 0], prevClk: g.state?.prevClk ?? null, mode: 'CLEAR' };
                } else if (['REGISTER_N', 'COUNTER_N', 'SHIFT_REG_N'].includes(g.type)) {
                    g.state = { value: 0, prevClk: g.state?.prevClk ?? null, mode: 'CLEAR' };
                } else if (g.type === 'RANDOM') {
                    g.state = { ...(g.state || {}), q: 0 };
                } else {
                    const prevQ = g.state?.q ? 1 : 0;
                    const nextQ = prevQ ? 0 : 1;
                    g.state = { q: nextQ, qBar: nextQ ? 0 : 1, prevClk: g.state?.prevClk ?? null, invalid: false, mode: 'HOLD' };
                }
                recomputeAll({ topologyChanged: false, truthChanged: false, clockTick: true });
            }
        }
    });

    $('rotateSelectedBtn').addEventListener('click', () => {
        if (!selected || selected.kind !== 'gate') return;
        const next = L.clone(doc());
        const g = next.gates.find(x => x.id === selected.id);
        if (!g) return;
        g.rotation = ((g.rotation || 0) + 90) % 360;
        history.commit(next);
        recomputeAll();
    });

    $('duplicateSelectedBtn').addEventListener('click', () => {
        if (!selected) return;
        const found = L.findNode(doc(), selected.id);
        if (!found) return;
        const next = L.clone(doc());
        if (found.kind === 'gate') {
            const src = found.node;
            const copy = L.createGate(src.type, src.position.x + 48, src.position.y + 48, src.fanIn, null, {
                rotation: src.rotation || 0,
                width: src.width,
                negatedMask: src.negatedMask,
                xorMode: src.xorMode,
                outputMode: src.outputMode,
                trigger: src.trigger,
                subcircuitId: src.subcircuitId,
                props: src.props,
                doc: next
            });
            if (src.delay) copy.delay = src.delay;
            next.gates.push(copy);
            history.commit(next);
            selected = { kind: 'gate', id: copy.id };
            recomputeAll();
        } else if (found.kind === 'const') {
            const copy = L.createConst(found.node.value, found.node.position.x + 48, found.node.position.y + 48, { width: found.node.width });
            next.consts.push(copy);
            history.commit(next);
            selected = { kind: 'const', id: copy.id };
            recomputeAll();
        }
    });

    function deleteSelected() {
        if (!selected) return;
        const next = L.clone(doc());
        if (selected.kind === 'wire') {
            L.removeWire(next, selected.id);
        } else {
            L.removeNode(next, selected.id);
        }
        history.commit(next);
        selected = null;
        recomputeAll();
    }

    $('deleteSelectedBtn').addEventListener('click', deleteSelected);

    // Dock tab buttons
    document.querySelectorAll('.logic-dock-tabs button[data-tab]').forEach(btn => {
        btn.addEventListener('click', () => {
            activeDockTab = btn.dataset.tab;
            syncDock();
        });
    });

    function abandonPointers() {
        activePointers.clear();
        pinchState = null;
        if (dragState) {
            dragState = null;
            draftDoc = null;
            renderer.invalidate();
            scheduleRender();
        }
    }

    // Canvas pointer & touch interactions
    canvas.addEventListener('pointerdown', e => {
        if (e.button !== 0 && e.pointerType === 'mouse') {
            if (e.button === 2) {
                clearWireDraft();
                if (dragState) {
                    dragState = null;
                    draftDoc = null;
                    renderer.invalidate();
                }
                if (tool !== 'select') setTool('select');
                scheduleRender();
            }
            return;
        }
        canvas.focus({ preventScroll: true });
        try { canvas.setPointerCapture(e.pointerId); } catch (_) {}

        activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (activePointers.size === 2) {
            const pts = [...activePointers.values()];
            pinchState = {
                dist: Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y) || 1,
                midX: (pts[0].x + pts[1].x) / 2,
                midY: (pts[0].y + pts[1].y) / 2,
                zoom: renderer.view.zoom,
                panX: renderer.view.panX,
                panY: renderer.view.panY
            };
            dragState = null;
            draftDoc = null;
            clearWireDraft();
            renderer.invalidate();
            scheduleRender();
            return;
        }

        const worldPt = renderer.world(e.clientX, e.clientY);
        cursorWorld = worldPt;
        const isTouch = e.pointerType === 'touch';
        const currentDoc = history.doc;
        const geom = renderer.geometry(currentDoc);

        if (tool === 'pan') {
            dragState = {
                type: 'pan',
                startClientX: e.clientX,
                startClientY: e.clientY,
                startPanX: renderer.view.panX,
                startPanY: renderer.view.panY
            };
            scheduleRender();
            return;
        }

        // Press-slide-release placement for all placeable tools
        if (L.isPlacementTool(tool)) {
            dragState = {
                type: 'place',
                tool,
                startClientX: e.clientX,
                startClientY: e.clientY,
                freeSnap: e.shiftKey
            };
            scheduleRender();
            return;
        }

        // Check draggable joint handles on the currently selected wire first (when not mid-wiring)
        if (!wireStartPin && selected && selected.kind === 'wire') {
            const selWire = currentDoc.wires.find(w => w.id === selected.id);
            if (selWire && selWire.waypoints && selWire.waypoints.length) {
                const handleTol = (isTouch ? 18 : 11) / renderer.view.zoom;
                let hitJointIdx = -1;
                let bestD = handleTol;
                selWire.waypoints.forEach((pt, idx) => {
                    const d = Math.hypot(worldPt.x - pt.x, worldPt.y - pt.y);
                    if (d <= bestD) {
                        bestD = d;
                        hitJointIdx = idx;
                    }
                });
                if (hitJointIdx !== -1) {
                    dragState = {
                        type: 'moveWireJoint',
                        id: selWire.id,
                        jointIndex: hitJointIdx,
                        moved: false,
                        freeSnap: e.shiftKey,
                        startClientX: e.clientX,
                        startClientY: e.clientY,
                        baseDoc: L.clone(currentDoc)
                    };
                    scheduleRender();
                    return;
                }
            }
        }

        const preferNode = tool === 'select' && !wireStartPin;
        const hit = L.hitTest(currentDoc, worldPt, {
            touch: isTouch,
            zoom: renderer.view.zoom,
            preferNode,
            pins: geom.pins,
            routes: geom.routes
        });

        // Pin click or drag wiring (works in both 'wire' and 'select' modes)
        if (hit && hit.kind === 'pin') {
            if (wireStartPin) {
                if (L.canConnectPins ? L.canConnectPins(wireStartPin, hit.pin) : (wireStartPin.role !== hit.pin.role && wireStartPin.nodeId !== hit.pin.nodeId)) {
                    const next = L.clone(currentDoc);
                    const orderedJoints = (wireStartPin.role === 'in' || (wireStartPin.role === 'io' && hit.pin.role === 'out'))
                        ? [...wireDraftJoints].reverse()
                        : [...wireDraftJoints];
                    if (L.connectWire(next, wireStartPin, hit.pin, orderedJoints)) {
                        history.commit(next);
                        clearWireDraft();
                        recomputeAll();
                        return;
                    }
                }
                wireStartPin = hit.pin;
                wireDraftJoints = [];
                scheduleRender();
                return;
            }
            wireStartPin = hit.pin;
            wireDraftJoints = [];
            dragState = {
                type: 'wireDrag',
                startPin: hit.pin,
                startClientX: e.clientX,
                startClientY: e.clientY,
                moved: false
            };
            setHint('Click empty space to place bend joints, or click a compatible pin to connect (Backspace undoes bend, Esc cancels).');
            scheduleRender();
            return;
        }

        // Click on empty space (or over an existing wire) while actively wiring -> place a bend joint!
        if (wireStartPin) {
            if (!hit || hit.kind === 'wire') {
                const snap = $('snapToggle').checked && !e.shiftKey;
                const joint = L.snapPoint(worldPt, snap);
                const last = wireDraftJoints[wireDraftJoints.length - 1];
                if (!last || Math.hypot(joint.x - last.x, joint.y - last.y) >= 2) {
                    wireDraftJoints.push({ x: joint.x, y: joint.y });
                }
                setHint(`Joint #${wireDraftJoints.length} placed · Click space to bend again, click a pin to connect, Backspace to undo bend, Esc/Right-click to cancel.`);
                scheduleRender();
                return;
            }
            // Clicked directly on a component body while wiring
            if (tool === 'wire' || wireDraftJoints.length > 0) {
                setHint('Click a pin dot to finish the wire, click empty space to bend around the component, or press Esc/Right-click to cancel.');
                scheduleRender();
                return;
            }
            // Select tool with 0 joints placed yet: let click select the component
            clearWireDraft();
        }

        if (tool === 'wire') {
            clearWireDraft();
            scheduleRender();
            return;
        }

        if (hit && (hit.kind === 'gate' || hit.kind === 'input' || hit.kind === 'output' || hit.kind === 'const')) {
            const wasSelected = Boolean(selected && selected.id === hit.id);
            selected = { kind: hit.kind, id: hit.id };
            if (hit.kind === 'output') focusedOutputName = hit.node.name;

            let activeButtonId = null;
            let activeKeypadId = null;
            if (hit.kind === 'gate' && hit.node.type === 'BUTTON') {
                hit.node.state = {
                    ...(hit.node.state || {}),
                    pressed: hit.node.props?.toggle ? !hit.node.state?.pressed : true
                };
                activeButtonId = hit.id;
                recomputeAll({ topologyChanged: false, truthChanged: false, clockTick: true });
            } else if (hit.kind === 'gate' && hit.node.type === 'MATRIX_KEYPAD') {
                const subHit = L.hitGateInteractivePart ? L.hitGateInteractivePart(hit.node, worldPt, currentDoc) : null;
                if (subHit && subHit.part === 'keypad_key') {
                    hit.node.state = {
                        key: subHit.keyIndex,
                        pressed: hit.node.props?.toggle ? !(hit.node.state?.pressed && hit.node.state?.key === subHit.keyIndex) : true
                    };
                    activeKeypadId = hit.id;
                    recomputeAll({ topologyChanged: false, truthChanged: false, clockTick: true });
                }
            }

            // Note: Do NOT rebuild DOM or toggle inspector height during pointerdown so canvas bounds never shift mid-click!
            dragState = {
                type: 'moveNode',
                kind: hit.kind,
                id: hit.id,
                onToggle: Boolean(hit.onToggle),
                activeButtonId,
                activeKeypadId,
                wasSelected,
                moved: false,
                freeSnap: e.shiftKey,
                startClientX: e.clientX,
                startClientY: e.clientY,
                startWorldX: worldPt.x,
                startWorldY: worldPt.y,
                startNodeX: hit.node.position.x,
                startNodeY: hit.node.position.y,
                baseDoc: L.clone(currentDoc)
            };
            scheduleRender();
            return;
        }

        if (hit && hit.kind === 'wire') {
            selected = { kind: 'wire', id: hit.id };
            const segIdx = hit.segmentIndex;
            const path = hit.path || [];
            const segA = path[segIdx] || worldPt;
            const segB = path[segIdx + 1] || worldPt;
            const interiorPts = path.length > 2 ? path.slice(1, -1).map(p => ({ x: p.x, y: p.y })) : [];
            dragState = {
                type: 'moveWire',
                id: hit.id,
                moved: false,
                freeSnap: e.shiftKey,
                startClientX: e.clientX,
                startClientY: e.clientY,
                segmentIndex: segIdx,
                interiorPts,
                verticalSegment: Math.abs(segA.x - segB.x) < 1e-4,
                segA: { ...segA },
                segB: { ...segB },
                baseDoc: L.clone(currentDoc)
            };
            scheduleRender();
            return;
        }

        // Empty space: clear selection & pan
        selected = null;
        clearWireDraft();
        dragState = {
            type: 'pan',
            startClientX: e.clientX,
            startClientY: e.clientY,
            startPanX: renderer.view.panX,
            startPanY: renderer.view.panY,
            clearedSelection: true
        };
        scheduleRender();
    });

    canvas.addEventListener('pointermove', e => {
        if (activePointers.has(e.pointerId)) {
            activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        }
        if (pinchState && activePointers.size === 2) {
            const pts = [...activePointers.values()];
            const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y) || 1;
            const midX = (pts[0].x + pts[1].x) / 2;
            const midY = (pts[0].y + pts[1].y) / 2;
            const scale = dist / pinchState.dist;
            const nextZoom = Math.max(0.3, Math.min(2.4, pinchState.zoom * scale));
            const ratio = nextZoom / pinchState.zoom;
            const rect = canvas.getBoundingClientRect();
            const cx = pinchState.midX - rect.left - renderer.width / 2;
            const cy = pinchState.midY - rect.top - renderer.height / 2;
            renderer.view.panX = cx - (cx - pinchState.panX) * ratio + (midX - pinchState.midX);
            renderer.view.panY = cy - (cy - pinchState.panY) * ratio + (midY - pinchState.midY);
            renderer.view.zoom = nextZoom;
            scheduleRender();
            return;
        }

        const worldPt = renderer.world(e.clientX, e.clientY);
        cursorWorld = worldPt;
        const currentDoc = doc();
        const geom = renderer.geometry(currentDoc);

        const nearPin = L.findSnapPin(currentDoc, worldPt, 14 / renderer.view.zoom, null, geom.pins);
        const nextHoverPinKey = nearPin ? nearPin.key : null;
        const pinChanged = nextHoverPinKey !== hoverPinKey;
        hoverPinKey = nextHoverPinKey;

        if (!dragState) {
            if (wireStartPin || L.isPlacementTool(tool) || pinChanged) {
                scheduleRender();
            }
            return;
        }

        if (dragState.type === 'place') {
            dragState.freeSnap = e.shiftKey;
            scheduleRender();
            return;
        }

        if (dragState.type === 'pan') {
            renderer.view.panX = dragState.startPanX + (e.clientX - dragState.startClientX);
            renderer.view.panY = dragState.startPanY + (e.clientY - dragState.startClientY);
            scheduleRender();
            return;
        }

        if (dragState.type === 'wireDrag') {
            const distPx = Math.hypot(e.clientX - dragState.startClientX, e.clientY - dragState.startClientY);
            if (distPx > 6) dragState.moved = true;
            scheduleRender();
            return;
        }

        if (dragState.type === 'moveNode') {
            const distPx = Math.hypot(e.clientX - dragState.startClientX, e.clientY - dragState.startClientY);
            if (distPx > 4) dragState.moved = true;
            if (!dragState.moved) return;

            dragState.freeSnap = e.shiftKey;
            if (!draftDoc) {
                draftDoc = L.clone(dragState.baseDoc);
            }
            const found = L.findNode(draftDoc, dragState.id);
            if (!found) return;

            const dxWorld = worldPt.x - dragState.startWorldX;
            const dyWorld = worldPt.y - dragState.startWorldY;
            found.node.position = {
                x: Math.round(dragState.startNodeX + dxWorld),
                y: Math.round(dragState.startNodeY + dyWorld)
            };
            renderer.invalidate();
            scheduleRender();
            return;
        }

        if (dragState.type === 'moveWireJoint') {
            const distPx = Math.hypot(e.clientX - dragState.startClientX, e.clientY - dragState.startClientY);
            if (distPx > 3) dragState.moved = true;
            if (!dragState.moved) return;

            dragState.freeSnap = e.shiftKey;
            if (!draftDoc) {
                draftDoc = L.clone(dragState.baseDoc);
            }
            const w = draftDoc.wires.find(x => x.id === dragState.id);
            if (!w || !w.waypoints || dragState.jointIndex >= w.waypoints.length) return;
            w.waypoints[dragState.jointIndex] = {
                x: Math.round(worldPt.x),
                y: Math.round(worldPt.y)
            };
            renderer.invalidate();
            scheduleRender();
            return;
        }

        if (dragState.type === 'moveWire') {
            const distPx = Math.hypot(e.clientX - dragState.startClientX, e.clientY - dragState.startClientY);
            if (distPx > 4) dragState.moved = true;
            if (!dragState.moved) return;

            dragState.freeSnap = e.shiftKey;
            if (!draftDoc) {
                draftDoc = L.clone(dragState.baseDoc);
            }
            const w = draftDoc.wires.find(x => x.id === dragState.id);
            if (!w) return;
            const pts = dragState.interiorPts ? dragState.interiorPts.map(p => ({ x: p.x, y: p.y })) : [];
            const iA = dragState.segmentIndex - 1;
            const iB = dragState.segmentIndex;
            if (pts.length >= 2 && iA >= 0 && iB < pts.length) {
                if (dragState.verticalSegment) {
                    const x = Math.round(worldPt.x);
                    pts[iA].x = x;
                    pts[iB].x = x;
                } else {
                    const y = Math.round(worldPt.y);
                    pts[iA].y = y;
                    pts[iB].y = y;
                }
                w.waypoints = pts;
            } else if (dragState.verticalSegment) {
                const x = Math.round(worldPt.x);
                w.waypoints = [
                    { x, y: dragState.segA.y },
                    { x, y: dragState.segB.y }
                ];
            } else {
                const y = Math.round(worldPt.y);
                w.waypoints = [
                    { x: dragState.segA.x, y },
                    { x: dragState.segB.x, y }
                ];
            }
            renderer.invalidate();
            scheduleRender();
        }
    });

    function finishPointer(e) {
        activePointers.delete(e.pointerId);
        if (activePointers.size < 2) pinchState = null;
        if (!dragState) return;

        const action = dragState;
        dragState = null;
        const worldPt = renderer.world(e.clientX, e.clientY);
        cursorWorld = worldPt;

        if (action.type === 'place') {
            placeElementAt(worldPt, e.shiftKey);
            return;
        }

        if (action.type === 'pan') {
            if (action.clearedSelection) {
                syncInspector();
            }
            scheduleRender();
            return;
        }

        if (action.type === 'wireDrag') {
            const geom = renderer.geometry(history.doc);
            const snapRadius = (e.pointerType === 'touch' ? 28 : 20) / renderer.view.zoom;
            const endPin = L.findSnapPin(
                history.doc,
                worldPt,
                snapRadius,
                action.startPin,
                geom.pins
            );
            if (endPin && (L.canConnectPins ? L.canConnectPins(action.startPin, endPin) : (endPin.key !== action.startPin.key && endPin.nodeId !== action.startPin.nodeId))) {
                const next = L.clone(history.doc);
                const orderedJoints = (action.startPin.role === 'in' || (action.startPin.role === 'io' && endPin.role === 'out'))
                    ? [...wireDraftJoints].reverse()
                    : [...wireDraftJoints];
                if (L.connectWire(next, action.startPin, endPin, orderedJoints)) {
                    history.commit(next);
                    clearWireDraft();
                    recomputeAll();
                    return;
                }
            }
            // If user dragged out onto empty space and released, drop that point as Joint #1 so they can keep bending!
            const distPx = Math.hypot(e.clientX - action.startClientX, e.clientY - action.startClientY);
            if (distPx > 14) {
                const hit = L.hitTest(history.doc, worldPt, {
                    touch: e.pointerType === 'touch',
                    zoom: renderer.view.zoom,
                    preferNode: true,
                    pins: geom.pins,
                    routes: geom.routes
                });
                if (!hit || hit.kind === 'wire') {
                    const snap = $('snapToggle').checked && !e.shiftKey;
                    const joint = L.snapPoint(worldPt, snap);
                    wireDraftJoints.push({ x: joint.x, y: joint.y });
                    setHint(`Joint #${wireDraftJoints.length} placed · Click space to bend again, click a pin to connect, Backspace to undo bend, Esc/Right-click to cancel.`);
                } else {
                    clearWireDraft();
                }
            }
            scheduleRender();
            return;
        }

        if (action.type === 'moveNode') {
            if (action.moved && draftDoc) {
                const found = L.findNode(draftDoc, action.id);
                if (found) {
                    const snap = $('snapToggle').checked && !e.shiftKey;
                    found.node.position = L.snapPoint(found.node.position, snap);
                    autoConnectDroppedNode(draftDoc, action.id);
                }
                const committed = draftDoc;
                draftDoc = null;
                history.commit(committed);
                recomputeAll();
                return;
            }
            draftDoc = null;
            if (action.kind === 'input' || action.kind === 'const') {
                if (action.onToggle || action.wasSelected || action.kind === 'const') {
                    const found = L.findNode(history.doc, action.id);
                    if (found) {
                        found.node.value = found.node.value ? 0 : 1;
                        if (action.kind === 'const') {
                            recomputeAll({ topologyChanged: false, truthChanged: true });
                        } else {
                            recomputeInputToggle();
                        }
                        return;
                    }
                }
            } else if (action.kind === 'gate') {
                const found = L.findNode(history.doc, action.id);
                if (found && (found.node.type === 'CLOCK' || found.node.type === 'TIMER555')) {
                    const nextQ = found.node.state?.q ? 0 : 1;
                    found.node.state = { ...(found.node.state || {}), q: nextQ, ticks: (found.node.state?.ticks || 0) + 1 };
                    recomputeAll({ topologyChanged: false, truthChanged: false, clockTick: true });
                    return;
                }
                if (found && found.node.type === 'BUTTON' && action.activeButtonId) {
                    if (!found.node.props?.toggle) {
                        found.node.state = { ...(found.node.state || {}), pressed: false };
                        recomputeAll({ topologyChanged: false, truthChanged: false, clockTick: true });
                        return;
                    }
                }
                if (found && found.node.type === 'MATRIX_KEYPAD' && action.activeKeypadId) {
                    if (!found.node.props?.toggle) {
                        found.node.state = { ...(found.node.state || {}), pressed: false };
                        recomputeAll({ topologyChanged: false, truthChanged: false, clockTick: true });
                        return;
                    }
                }
                if (found && found.node.type === 'DIP_SWITCH') {
                    const subHit = L.hitGateInteractivePart ? L.hitGateInteractivePart(found.node, worldPt, history.doc) : null;
                    const bitIdx = subHit ? subHit.bitIndex : 0;
                    const curVal = (found.node.state?.value ?? 0) >>> 0;
                    const nextVal = (curVal ^ (1 << bitIdx)) >>> 0;
                    found.node.state = { ...(found.node.state || {}), value: nextVal };
                    found.node.props = { ...(found.node.props || {}), value: nextVal };
                    recomputeAll({ topologyChanged: false, truthChanged: false, clockTick: true });
                    return;
                }
            }
            syncFormulaBar();
            syncInspector();
            syncDock();
            scheduleRender();
            return;
        }

        if (action.type === 'moveWireJoint') {
            if (action.moved && draftDoc) {
                const w = draftDoc.wires.find(x => x.id === action.id);
                if (w && w.waypoints && action.jointIndex < w.waypoints.length) {
                    const snap = $('snapToggle').checked && !e.shiftKey;
                    w.waypoints[action.jointIndex] = L.snapPoint(w.waypoints[action.jointIndex], snap);
                }
                const committed = draftDoc;
                draftDoc = null;
                history.commit(committed);
                recomputeAll();
                return;
            }
            draftDoc = null;
            syncInspector();
            scheduleRender();
            return;
        }

        if (action.type === 'moveWire') {
            if (action.moved && draftDoc) {
                const w = draftDoc.wires.find(x => x.id === action.id);
                if (w && w.waypoints) {
                    const snap = $('snapToggle').checked && !e.shiftKey;
                    w.waypoints = w.waypoints.map(pt => L.snapPoint(pt, snap));
                }
                const committed = draftDoc;
                draftDoc = null;
                history.commit(committed);
                recomputeAll();
                return;
            }
            draftDoc = null;
            syncInspector();
            scheduleRender();
            return;
        }
    }

    canvas.addEventListener('pointerup', finishPointer);
    window.addEventListener('pointerup', e => {
        if (dragState && dragState.type !== 'toolbarDrag') finishPointer(e);
    });
    canvas.addEventListener('pointercancel', abandonPointers);
    canvas.addEventListener('lostpointercapture', abandonPointers);
    canvas.addEventListener('pointerleave', e => {
        if (!dragState) {
            cursorWorld = null;
            hoverPinKey = null;
            scheduleRender();
        }
    });
    canvas.addEventListener('dblclick', e => {
        const worldPt = renderer.world(e.clientX, e.clientY);
        const geom = renderer.geometry(history.doc);
        const hit = L.hitTest(history.doc, worldPt, {
            touch: false,
            zoom: renderer.view.zoom,
            preferNode: true,
            pins: geom.pins,
            routes: geom.routes
        });
        if (hit && hit.kind === 'gate' && hit.node?.type === 'SUBCIRCUIT') {
            const subId = hit.node.subcircuitId || hit.node.props?.subcircuitId;
            if (subId && history.doc.subcircuits?.[subId]) {
                enterSubcircuitEditor(subId);
                return;
            }
        }
        if (hit && hit.kind === 'wire' && hit.wire.waypoints?.length) {
            const next = L.clone(history.doc);
            const w = next.wires.find(x => x.id === hit.id);
            if (w) {
                w.waypoints = [];
                history.commit(next);
                recomputeAll();
            }
        }
    });
    canvas.addEventListener('contextmenu', e => e.preventDefault());
    window.addEventListener('blur', abandonPointers);
    document.addEventListener('visibilitychange', () => {
        if (document.hidden) abandonPointers();
    });

    canvas.addEventListener('wheel', e => {
        e.preventDefault();
        const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
        const nextZoom = Math.max(0.3, Math.min(2.4, renderer.view.zoom * factor));
        const ratio = nextZoom / renderer.view.zoom;
        const rect = canvas.getBoundingClientRect();
        const cx = e.clientX - rect.left - renderer.width / 2;
        const cy = e.clientY - rect.top - renderer.height / 2;
        renderer.view.panX = cx - (cx - renderer.view.panX) * ratio;
        renderer.view.panY = cy - (cy - renderer.view.panY) * ratio;
        renderer.view.zoom = nextZoom;
        scheduleRender();
    }, { passive: false });

    // Keyboard shortcuts
    window.addEventListener('keydown', e => {
        if ($('gatesMain')?.hidden) return;
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
            e.preventDefault();
            openOmniSearch();
            return;
        }
        if (e.key === 'Escape') {
            let closedAny = false;
            ['omniSearchModal', 'newSubcircuitModal', 'testVectorModal', 'subcircuitModal', 'bomModal', 'plaModal'].forEach(mid => {
                if ($(mid) && !$(mid).hidden) { $(mid).hidden = true; closedAny = true; }
            });
            if (closedAny) return;
        }
        const tag = document.activeElement?.tagName;
        if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;

        // Forward keypresses to selected KEYBOARD component if applicable
        if (selected && selected.kind === 'gate' && !e.ctrlKey && !e.metaKey && !e.altKey) {
            const found = L.findNode(doc(), selected.id);
            if (found && found.node.type === 'KEYBOARD') {
                let code = null;
                if (e.key === 'Enter') code = 10;
                else if (e.key === 'Backspace') code = 8;
                else if (e.key.length === 1) code = e.key.charCodeAt(0) & 0x7F;
                if (code !== null) {
                    e.preventDefault();
                    if (!found.node.state) found.node.state = { buffer: [], prevClk: null };
                    if (found.node.state.buffer.length < 64) {
                        found.node.state.buffer.push(code);
                    }
                    recomputeAll({ topologyChanged: false, truthChanged: false, clockTick: true });
                    setHint(`Enqueued ASCII 0x${code.toString(16).toUpperCase()} (${e.key}) into Keyboard FIFO.`);
                    return;
                }
            }
        }

        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
            e.preventDefault();
            if (e.shiftKey) {
                if (history.redo()) recomputeAll();
            } else if (history.undo()) {
                recomputeAll();
            }
            return;
        }
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
            e.preventDefault();
            if (history.redo()) recomputeAll();
            return;
        }
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
            e.preventDefault();
            saveLogicFile();
            return;
        }
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {
            if (selected) {
                e.preventDefault();
                $('duplicateSelectedBtn').click();
            }
            return;
        }
        if (e.key === 'Escape') {
            clearWireDraft();
            if (tool !== 'select') setTool('select');
            scheduleRender();
            return;
        }
        if (e.key === 'Backspace' && wireStartPin) {
            e.preventDefault();
            if (wireDraftJoints.length > 0) {
                wireDraftJoints.pop();
                setHint(wireDraftJoints.length
                    ? `Undid bend (${wireDraftJoints.length} joint${wireDraftJoints.length === 1 ? '' : 's'} left) · Click space to bend or click a pin to connect.`
                    : 'All bend joints cleared · Click space to bend or click a pin to connect (Esc cancels).');
            } else {
                clearWireDraft();
            }
            scheduleRender();
            return;
        }
        if (e.key === 'Delete' || e.key === 'Backspace') {
            if (selected) {
                e.preventDefault();
                deleteSelected();
            }
            return;
        }
        if (e.key.toLowerCase() === 'r') {
            if (L.isKnownGateType ? L.isKnownGateType(tool) : L.GATE_TYPES.includes(tool)) {
                placementRotation = (placementRotation + 90) % 360;
                scheduleRender();
            } else if (selected && selected.kind === 'gate') {
                $('rotateSelectedBtn').click();
            }
            return;
        }
        if (e.key === ' ' && selected && (selected.kind === 'input' || selected.kind === 'const')) {
            e.preventDefault();
            $('toggleSelectedValueBtn').click();
            return;
        }
        if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'ArrowUp' || e.key === 'ArrowDown') && selected && selected.kind !== 'wire') {
            const next = L.clone(history.doc);
            const found = L.findNode(next, selected.id);
            if (found) {
                e.preventDefault();
                const step = e.shiftKey ? 2 : L.GRID;
                const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
                const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
                found.node.position = {
                    x: found.node.position.x + dx,
                    y: found.node.position.y + dy
                };
                history.commit(next);
                recomputeAll();
            }
            return;
        }
        if (e.key === '[' || e.key === ']') {
            const d = history.doc;
            const list = [
                ...d.inputs.map(n => ({ kind: 'input', id: n.id })),
                ...d.consts.map(n => ({ kind: 'const', id: n.id })),
                ...d.gates.map(n => ({ kind: 'gate', id: n.id })),
                ...d.outputs.map(n => ({ kind: 'output', id: n.id }))
            ];
            if (!list.length) return;
            e.preventDefault();
            const curIdx = selected ? list.findIndex(item => item.id === selected.id) : -1;
            const dir = e.key === ']' ? 1 : -1;
            const nextIdx = (curIdx + dir + list.length) % list.length;
            selected = list[nextIdx];
            syncInspector();
            scheduleRender();
        }
    });

    renderer.onResize = () => {
        scheduleRender();
    };

    L.onGatesModeShown = () => {
        renderer.resize();
        scheduleRender();
    };

    // Live Clock Generator Engine + Transport Controls
    function stepAllClocks(force = false) {
        if (!force && document.hidden) return;
        // Only pause clocks during an actual spatial drag (not while clicking switches or holding buttons!)
        if (!force && dragState && dragState.moved) return;
        const current = doc();
        const clocks = current.gates.filter(g => g.type === 'CLOCK' || g.type === 'TIMER555');
        if (!clocks.length) return;
        const now = performance.now();
        let changed = false;
        for (const clk of clocks) {
            if (!force && clk.running === false) continue;
            if (clk.type === 'TIMER555') {
                const wTrig = current.wires.find(w => w.to?.nodeId === clk.id && w.to.pin === 'in0');
                const wThrs = current.wires.find(w => w.to?.nodeId === clk.id && w.to.pin === 'in1');
                const nodeEval = evaluation?.nodes?.get(clk.id);
                const trigLow = nodeEval?.inputValues?.[0] === 0;
                const rstHeldLow = nodeEval?.inputValues?.[2] === 0;
                if (rstHeldLow) {
                    clk._monoStartMs = 0;
                    continue;
                }
                const tiedTogether = Boolean(wTrig && wThrs && wTrig.from?.nodeId === wThrs.from?.nodeId && wTrig.from?.pin === wThrs.from?.pin);
                const selfFeedback = Boolean((wTrig && wTrig.from?.nodeId === clk.id) || (wThrs && wThrs.from?.nodeId === clk.id));
                const isMonostable = Boolean(wTrig && !wThrs && !selfFeedback);
                const isBistable = Boolean((wTrig || wThrs) && !tiedTogether && !selfFeedback && !isMonostable);

                if (isMonostable) {
                    const pulseMs = 1000 / Math.max(0.25, Math.min(8, Number(clk.hz) || 1));
                    if (clk.state?.q === 1) {
                        if (trigLow) {
                            clk._monoStartMs = now;
                        } else if (!clk._monoStartMs) {
                            clk._monoStartMs = now;
                        } else if (force || (now - clk._monoStartMs) >= pulseMs) {
                            clk._monoStartMs = 0;
                            clk.state = { ...(clk.state || {}), q: 0, mode: 'MONO', ticks: (clk.state?.ticks || 0) + 1 };
                            changed = true;
                        }
                    } else {
                        clk._monoStartMs = 0;
                    }
                    continue;
                }
                if (isBistable && !force) continue;
            }
            const hz = Math.max(0.25, Math.min(8, Number(clk.hz) || 1));
            const halfPeriodMs = 500 / hz;
            const elapsed = clk._lastToggleMs ? (now - clk._lastToggleMs) : Infinity;
            // Also recover immediately if _lastToggleMs came from a longer-running saved session (elapsed < 0)
            if (force || !clk._lastToggleMs || elapsed < 0 || elapsed >= halfPeriodMs) {
                clk._lastToggleMs = now;
                const nextQ = clk.state?.q ? 0 : 1;
                clk.state = { ...(clk.state || {}), q: nextQ, mode: clk.type === 'TIMER555' ? 'ASTABLE' : undefined, ticks: (clk.state?.ticks || 0) + 1 };
                changed = true;
            }
        }
        if (changed) recomputeAll({ topologyChanged: false, truthChanged: false, clockTick: true });
    }
    setInterval(() => stepAllClocks(false), 60);

    $('clkPlayPauseBtn')?.addEventListener('click', () => {
        const clocks = doc().gates.filter(g => g.type === 'CLOCK' || g.type === 'TIMER555');
        if (!clocks.length) return;
        const anyRunning = clocks.some(c => c.running !== false);
        for (const c of clocks) c.running = !anyRunning;
        syncFooter();
        scheduleRender();
    });

    $('clkStepBtn')?.addEventListener('click', () => {
        const clocks = doc().gates.filter(g => g.type === 'CLOCK' || g.type === 'TIMER555');
        for (const c of clocks) c.running = false;
        stepAllClocks(true);
    });

    $('clkFreqSelect')?.addEventListener('change', e => {
        const hz = Number(e.target.value) || 1;
        for (const c of doc().gates) {
            if (c.type === 'CLOCK' || c.type === 'TIMER555') c.hz = hz;
        }
        scheduleRender();
    });

    // Dark / Light Engineering Theme Toggle (persisted across Logic Lab & Logic IC Lab)
    function applyTheme(theme) {
        const mode = theme === 'light' ? 'light' : 'dark';
        document.documentElement.dataset.theme = mode;
        const btn = $('themeToggleBtn');
        if (btn) btn.textContent = mode === 'light' ? '☾ Dark' : '☀ Light';
        if (chronoViewer && typeof chronoViewer.setTheme === 'function') {
            chronoViewer.setTheme(mode);
        }
        try { localStorage.setItem('electricsim-theme', mode); } catch (_) {}
        scheduleRender();
    }
    try {
        applyTheme(localStorage.getItem('electricsim-theme') || 'dark');
    } catch (_) {
        applyTheme('dark');
    }
    $('themeToggleBtn')?.addEventListener('click', () => {
        applyTheme(document.documentElement.dataset.theme === 'light' ? 'dark' : 'light');
    });

    // -------------------------------------------------------------------------
    // M3 Extended UI Controllers: Palette Filter, Expr Synth, Truth Export,
    // Sim Step, Chronogram Drawer, OmniSearch, Test Vectors, Subcircuits, BOM
    // -------------------------------------------------------------------------

    function downloadTextFile(filename, text, mime = 'text/plain') {
        const blob = new Blob([text], { type: mime });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    }

    // 1. Left Palette Filter
    $('paletteFilterInput')?.addEventListener('input', e => {
        const q = e.target.value.trim().toLowerCase();
        document.querySelectorAll('.logic-palette-sidebar .palette-section').forEach(sec => {
            let anyVisible = false;
            sec.querySelectorAll('button').forEach(btn => {
                const txt = (btn.textContent + ' ' + (btn.dataset.tool || '') + ' ' + (btn.title || '')).toLowerCase();
                const show = !q || txt.includes(q);
                btn.hidden = !show;
                if (show) anyVisible = true;
            });
            sec.hidden = !anyVisible;
            if (q && anyVisible && sec.tagName === 'DETAILS') sec.open = true;
        });
    });

    // 2. Formula Bar Expression Synthesis
    function buildCircuitFromExpression() {
        const inputEl = $('exprInput');
        const errEl = $('exprErrorMsg');
        if (!inputEl || typeof L.parseExpression !== 'function' || typeof L.synthesizeFromAst !== 'function') return;
        const text = inputEl.value.trim();
        if (!text) {
            if (errEl) { errEl.textContent = 'Enter a Boolean expression first.'; errEl.hidden = false; }
            return;
        }
        const parsed = L.parseExpression(text, {
            knownVars: doc().inputs.map(i => i.name),
            knownOutputs: doc().outputs.map(o => o.name)
        });
        if (!parsed.ok) {
            if (errEl) {
                errEl.textContent = `Syntax error at col ${(parsed.error?.offset || 0) + 1}: ${parsed.error?.message || 'Invalid expression'}`;
                errEl.hidden = false;
            }
            if (parsed.error && typeof inputEl.setSelectionRange === 'function') {
                inputEl.focus();
                inputEl.setSelectionRange(parsed.error.offset, parsed.error.offset + Math.max(1, parsed.error.length || 1));
            }
            return;
        }
        if (errEl) errEl.hidden = true;
        try {
            const targetName = parsed.targetName || focusedOutputName || 'F';
            const twoInputOnly = Boolean($('exprTwoInputOnly')?.checked);
            const mode = $('exprSynthMode')?.value || 'mixed';
            const nextDoc = L.synthesizeFromAst(targetName, parsed.ast, { twoInputOnly, mode });
            history.commit(nextDoc);
            selected = null;
            focusedOutputName = targetName;
            renderer.fit(doc());
            recomputeAll();
            setHint(`Synthesized "${text}" (${mode}${twoInputOnly ? ', 2-input only' : ''}).`);
        } catch (err) {
            if (errEl) { errEl.textContent = err.message || 'Synthesis failed.'; errEl.hidden = false; }
        }
    }
    $('buildExprBtn')?.addEventListener('click', buildCircuitFromExpression);
    $('exprInput')?.addEventListener('keydown', e => {
        if (e.key === 'Enter') {
            e.preventDefault();
            buildCircuitFromExpression();
        }
    });

    // 3. Truth Table Edit Toggle, Synthesis from Truth Table & CSV / LaTeX Exports
    $('editTruthTableToggle')?.addEventListener('change', e => {
        editTruthMode = Boolean(e.target.checked);
        $('truthTableHint').textContent = editTruthMode
            ? 'Edit mode active: click any output cell (or K-map cell) to cycle 0 → 1 → - (don\'t-care).'
            : 'Click any row to set inputs on the schematic and trace the active path.';
        renderTruthTablePanel();
        if (hasSimplifier) renderKmapPanel();
    });

    $('applyTruthTableBtn')?.addEventListener('click', () => {
        if (!truthTable || truthTable.unsupportedReason || typeof L.synthesizeFromTruthTable !== 'function') return;
        try {
            const maxMapVars = Math.min(6, truthTable.vars.length);
            const tableClone = {
                vars: truthTable.vars.slice(0, maxMapVars),
                inputs: truthTable.inputs.slice(0, maxMapVars),
                outputs: truthTable.outputs,
                outputSummaries: new Map()
            };
            for (const out of truthTable.outputs) {
                const sum = truthTable.outputSummaries.get(out.name);
                if (!sum) continue;
                const edited = editedTruthByOutput.get(out.name);
                tableClone.outputSummaries.set(out.name, edited ? { ...sum, valid: true, truthBits: edited } : sum);
            }
            const nextDoc = L.synthesizeFromTruthTable(tableClone, { mode: 'sop' });
            history.commit(nextDoc);
            editedTruthByOutput.clear();
            dontCaresByOutput.clear();
            selected = null;
            renderer.fit(doc());
            recomputeAll();
            setHint('Synthesized minimal circuit from edited truth table (with don\'t-cares).');
        } catch (err) {
            setHint(err.message || 'Cannot synthesize from truth table.', true);
        }
    });

    $('exportTruthCsvBtn')?.addEventListener('click', () => {
        if (!truthTable || truthTable.unsupportedReason) return;
        const header = [...truthTable.vars, ...truthTable.outputs.map(o => o.name)].join(',');
        const lines = [header];
        for (const r of truthTable.rows) {
            lines.push([...r.inputBits, ...truthTable.outputs.map(o => getEffectiveTruthValue(o.name, r))].join(','));
        }
        downloadTextFile('truth-table.csv', lines.join('\n'), 'text/csv');
        setHint('Exported truth-table.csv');
    });

    $('exportTruthLatexBtn')?.addEventListener('click', () => {
        if (!truthTable || truthTable.unsupportedReason) return;
        const cols = 'c'.repeat(Math.max(1, truthTable.vars.length)) + '|' + 'c'.repeat(Math.max(1, truthTable.outputs.length));
        const head = [...truthTable.vars, ...truthTable.outputs.map(o => o.name)].join(' & ');
        const rows = truthTable.rows.map(r =>
            [...r.inputBits, ...truthTable.outputs.map(o => getEffectiveTruthValue(o.name, r))].join(' & ')
        ).join(' \\\\\n  ');
        const latex = `\\begin{array}{${cols}}\n  ${head} \\\\\n  \\hline\n  ${rows}\n\\end{array}`;
        if (navigator.clipboard) navigator.clipboard.writeText(latex).catch(() => {});
        downloadTextFile('truth-table.tex', latex, 'application/x-tex');
        setHint('Copied & downloaded truth-table.tex (LaTeX array).');
    });

    $('exportKmapLatexBtn')?.addEventListener('click', () => {
        const simp = simplifiedByOutput.get(focusedOutputName);
        if (!simp || !simp.kmap) return;
        const km = simp.kmap;
        const cells = km.cells.flat().map(c => c.value).join(' ');
        const latex = `% Karnaugh Map for ${focusedOutputName} (${km.vars.join(', ')})\n% Row vars: ${km.rowVars.join('')}, Col vars: ${km.colVars.join('')}\n\\begin{karnaugh-map}[${km.colLabels.length}][${km.rowLabels.length}][1][${km.vars.join('][')}]\n  \\manualterms{${cells}}\n\\end{karnaugh-map}`;
        if (navigator.clipboard) navigator.clipboard.writeText(latex).catch(() => {});
        downloadTextFile(`kmap-${focusedOutputName}.tex`, latex, 'application/x-tex');
        setHint(`Copied & downloaded kmap-${focusedOutputName}.tex`);
    });

    // 4. Simulation Single-Step, Mode, SimLimit & RandomShift
    $('simStepBtn')?.addEventListener('click', () => {
        recomputeAll({ topologyChanged: false, truthChanged: false, clockTick: true, singleStep: true });
    });

    $('simResetBtn')?.addEventListener('click', () => {
        if (simPropagator) simPropagator.reset();
        simTick = 0;
        for (const g of (doc().gates || [])) {
            delete g._lastLive;
            if (g.state) {
                if ('q' in g.state) g.state.q = g.type === 'POWER_ON_RESET' ? 1 : 0;
                if ('qBar' in g.state) g.state.qBar = 1;
                if ('count' in g.state) g.state.count = 0;
                if ('value' in g.state && !['DIP_SWITCH'].includes(g.type)) g.state.value = 0;
                if ('bits' in g.state) g.state.bits = g.type === 'RING4' ? [1, 0, 0, 0] : [0, 0, 0, 0];
                if ('prevClk' in g.state) g.state.prevClk = null;
                if ('ticks' in g.state) g.state.ticks = 0;
            }
        }
        recomputeAll({ topologyChanged: false, truthChanged: true });
        setHint('Simulation & sequential states reset.');
    });

    $('simModeSelect')?.addEventListener('change', e => {
        simConfig.mode = e.target.value;
        recomputeAll({ topologyChanged: false, truthChanged: false });
    });

    $('simLimitInput')?.addEventListener('change', e => {
        simConfig.simLimit = Math.max(20, Math.min(5000, Number(e.target.value) || 1000));
        if (simPropagator) simPropagator.setSimLimit(simConfig.simLimit);
        recomputeAll({ topologyChanged: false, truthChanged: false });
    });

    $('simJitterSelect')?.addEventListener('change', e => {
        simConfig.simRandomShift = Math.max(0, Math.min(3, Number(e.target.value) || 0));
        if (simPropagator) simPropagator.setSimRandomShift(simConfig.simRandomShift);
        recomputeAll({ topologyChanged: false, truthChanged: false });
    });

    // 5. Chronogram Drawer Controls
    $('chronoToggleBtn')?.addEventListener('click', () => {
        const drawer = $('chronoDrawer');
        if (!drawer) return;
        drawer.hidden = !drawer.hidden;
        if (typeof renderer.resize === 'function') renderer.resize();
        if (!drawer.hidden && chronoViewer) {
            syncChronoSignalsAndRecord(true);
            chronoViewer.render();
        }
        scheduleRender();
    });
    $('chronoCloseBtn')?.addEventListener('click', () => {
        $('chronoDrawer').hidden = true;
        if (typeof renderer.resize === 'function') renderer.resize();
        scheduleRender();
    });
    $('chronoRecBtn')?.addEventListener('click', () => {
        chronoRecording = !chronoRecording;
        $('chronoRecBtn').setAttribute('aria-pressed', String(chronoRecording));
        $('chronoRecBtn').textContent = chronoRecording ? '● Recording' : '⏸ Paused';
        if (chronoRecording) syncChronoSignalsAndRecord(true);
    });
    $('chronoModeSelect')?.addEventListener('change', e => {
        if (chronoRecorder) {
            chronoRecorder.mode = e.target.value;
            chronoRecorder._prevClockBit = null;
        }
    });
    $('chronoClearBtn')?.addEventListener('click', () => {
        simTick = 0;
        resetChronogram();
        syncChronoSignalsAndRecord(true);
    });
    $('chronoFitBtn')?.addEventListener('click', () => chronoViewer?.fitAll());
    $('chronoLiveBtn')?.addEventListener('click', () => chronoViewer?.jumpToLive());
    $('chronoZoomInBtn')?.addEventListener('click', () => chronoViewer?.zoomIn());
    $('chronoZoomOutBtn')?.addEventListener('click', () => chronoViewer?.zoomOut());
    window.addEventListener('resize', () => {
        if (chronoViewer && $('chronoDrawer') && !$('chronoDrawer').hidden) chronoViewer.render();
    });
    $('chronoExportWaveBtn')?.addEventListener('click', () => {
        if (!chronoRecorder) return;
        const json = JSON.stringify(chronoRecorder.exportWaveDrom(), null, 2);
        downloadTextFile('chronogram.wavedrom.json', json, 'application/json');
        setHint('Exported chronogram.wavedrom.json');
    });
    $('chronoExportCsvBtn')?.addEventListener('click', () => {
        if (!chronoRecorder) return;
        downloadTextFile('chronogram.csv', chronoRecorder.exportCsv(), 'text/csv');
        setHint('Exported chronogram.csv');
    });
    $('chronoExportPngBtn')?.addEventListener('click', () => {
        const url = chronoViewer?.exportPngDataUrl();
        if (!url) return;
        const a = document.createElement('a');
        a.href = url; a.download = 'chronogram.png';
        document.body.appendChild(a); a.click(); a.remove();
    });

    // 6. Ctrl+K OmniSearch Modal
    let omniEntries = [];
    let omniActiveIdx = 0;

    function buildOmniCatalog() {
        const items = [
            { kind: 'action', id: 'new_subcircuit', label: '＋ New Subcircuit Block', cat: 'subcircuit' },
            { kind: 'tool', id: 'input', label: 'Input Terminal', cat: 'I/O' },
            { kind: 'tool', id: 'output', label: 'Output Probe', cat: 'I/O' },
            { kind: 'tool', id: 'switch', label: 'Toggle Switch (0/1)', cat: 'I/O' },
            { kind: 'tool', id: 'const1', label: 'Constant 1', cat: 'I/O' },
            { kind: 'tool', id: 'const0', label: 'Constant 0', cat: 'I/O' }
        ];
        for (const sub of Object.values(doc().subcircuits || {})) {
            if (!isSubcircuitBlockedHere(sub.id)) {
                items.push({
                    kind: 'subcircuit',
                    id: sub.id,
                    label: `${sub.name} (${sub.doc?.inputs?.length || 0}→${sub.doc?.outputs?.length || 0})`,
                    cat: 'subcircuit'
                });
            }
        }
        const hiddenTools = new Set([
            ...(L.WIRING_TYPES || []),
            ...(L.IO_TYPES || []),
            'BIT_SELECTOR',
            'SUBCIRCUIT'
        ]);
        const allGates = (L.ALL_GATE_TYPES || L.GATE_TYPES).filter(t => !hiddenTools.has(t));
        for (const t of allGates) {
            const spec = L.getBlockSpec ? L.getBlockSpec(t) : L.BLOCK_SPECS?.[t];
            items.push({
                kind: 'tool',
                id: t,
                label: spec ? `${spec.subLabel} (${t})` : `${t} Gate`,
                cat: spec?.category || 'gate'
            });
        }
        for (const [id, p] of Object.entries(L.PRESETS || {})) {
            items.push({ kind: 'preset', id, label: p.name, cat: 'preset' });
        }
        return items;
    }

    function renderOmniList() {
        const q = ($('omniSearchInput')?.value || '').trim().toLowerCase();
        const catalog = buildOmniCatalog();
        omniEntries = catalog.filter(it => !q || `${it.label} ${it.id} ${it.cat}`.toLowerCase().includes(q)).slice(0, 24);
        if (omniActiveIdx >= omniEntries.length) omniActiveIdx = 0;
        const ul = $('omniResultsList');
        ul.replaceChildren();
        omniEntries.forEach((it, idx) => {
            const li = document.createElement('li');
            li.className = 'logic-omni-item' + (idx === omniActiveIdx ? ' active' : '');
            const lbl = document.createElement('span');
            lbl.textContent = it.label;
            const cat = document.createElement('span');
            cat.className = 'logic-omni-cat';
            cat.textContent = it.cat;
            li.append(lbl, cat);
            li.addEventListener('click', () => activateOmniItem(it));
            ul.appendChild(li);
        });
    }

    function activateOmniItem(item) {
        if (!item) return;
        $('omniSearchModal').hidden = true;
        if (item.kind === 'action' && item.id === 'new_subcircuit') {
            openNewSubcircuitModal();
        } else if (item.kind === 'subcircuit') {
            activeSubcircuitId = item.id;
            setTool('SUBCIRCUIT');
        } else if (item.kind === 'tool') {
            setTool(item.id);
        } else if (item.kind === 'preset') {
            if ($('exampleSelect')) $('exampleSelect').value = item.id;
            loadPresetById(item.id);
        }
    }

    function openOmniSearch() {
        const modal = $('omniSearchModal');
        if (!modal) return;
        modal.hidden = false;
        omniActiveIdx = 0;
        const inp = $('omniSearchInput');
        inp.value = '';
        renderOmniList();
        setTimeout(() => inp.focus(), 10);
    }

    $('omniSearchBtn')?.addEventListener('click', openOmniSearch);
    $('omniCloseBtn')?.addEventListener('click', () => { $('omniSearchModal').hidden = true; });
    $('omniSearchInput')?.addEventListener('input', () => { omniActiveIdx = 0; renderOmniList(); });
    $('omniSearchInput')?.addEventListener('keydown', e => {
        if (e.key === 'ArrowDown') {
            e.preventDefault();
            if (omniEntries.length) omniActiveIdx = (omniActiveIdx + 1) % omniEntries.length;
            renderOmniList();
        } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            if (omniEntries.length) omniActiveIdx = (omniActiveIdx - 1 + omniEntries.length) % omniEntries.length;
            renderOmniList();
        } else if (e.key === 'Enter') {
            e.preventDefault();
            activateOmniItem(omniEntries[omniActiveIdx]);
        } else if (e.key === 'Escape') {
            $('omniSearchModal').hidden = true;
        }
    });

    // 7. Test Vector Runner Modal
    function buildVectorTemplate() {
        const d = doc();
        const ins = d.inputs || [];
        const outs = d.outputs || [];
        if (!ins.length && !outs.length) return '# Place inputs and outputs first\nA B F\n0 0 0\n0 1 0\n1 0 0\n1 1 1\n';
        const hdr = [
            ...ins.map(i => (i.width || 1) > 1 ? `${i.name}[${i.width}]` : i.name),
            ...outs.map(o => (o.width || 1) > 1 ? `${o.name}[${o.width}]` : o.name)
        ].join(' ');
        const lines = [`# Test Vectors for Logic Lab`, hdr];
        if (truthTable && !truthTable.unsupportedReason && truthTable.rows.length) {
            for (const r of truthTable.rows.slice(0, 16)) {
                lines.push([...r.inputBits, ...outs.map(o => r.outputs[o.name] === '-' ? '<DC>' : r.outputs[o.name])].join(' '));
            }
        } else {
            const row = [...ins.map(i => (i.width || 1) > 1 ? '0x0' : '0'), ...outs.map(() => '<DC>')].join(' ');
            lines.push(row);
        }
        return lines.join('\n') + '\n';
    }

    $('testVectorBtn')?.addEventListener('click', () => {
        if (!$('tvInputText').value.trim()) $('tvInputText').value = buildVectorTemplate();
        $('testVectorModal').hidden = false;
    });
    $('tvCloseBtn')?.addEventListener('click', () => { $('testVectorModal').hidden = true; });
    $('tvTemplateBtn')?.addEventListener('click', () => { $('tvInputText').value = buildVectorTemplate(); });
    $('tvLoadFileBtn')?.addEventListener('click', () => { $('tvFileInput').click(); });
    $('tvFileInput')?.addEventListener('change', async e => {
        const f = e.target.files?.[0];
        if (!f) return;
        $('tvInputText').value = await f.text();
    });
    $('tvRunBtn')?.addEventListener('click', () => {
        if (!TestVec) return;
        const parsed = TestVec.parse($('tvInputText').value);
        const wrap = $('tvResultsWrap');
        wrap.replaceChildren();
        if (parsed.errors.length) {
            $('tvSummaryBadge').textContent = `Parse Error (${parsed.errors.length})`;
            const p = document.createElement('p');
            p.className = 'logic-expr-error';
            p.textContent = parsed.errors.map(er => `Line ${er.line}: ${er.message}`).join(' | ');
            wrap.appendChild(p);
            return;
        }
        let workDoc = L.clone(doc());
        let lastEval = null;
        const adapter = {
            reset() { workDoc = L.clone(doc()); },
            setInputs(rowVals) {
                for (const inp of workDoc.inputs) {
                    if (Object.prototype.hasOwnProperty.call(rowVals, inp.name)) {
                        const lv = rowVals[inp.name];
                        inp._logicValue = lv;
                        inp.value = lv && lv.isFullyDefined && lv.isFullyDefined() ? lv.toInt() : 0;
                    }
                }
            },
            stepClock() {
                for (const g of workDoc.gates) {
                    if (g.type === 'CLOCK' || g.type === 'TIMER555') {
                        g.state = { ...(g.state || {}), q: g.state?.q ? 0 : 1, ticks: (g.state?.ticks || 0) + 1 };
                    }
                }
            },
            propagate() {
                lastEval = L.evaluateCircuit(workDoc, { evalMode: 'event', simLimit: simConfig.simLimit, simRandomShift: simConfig.simRandomShift });
                return { isOscillating: Boolean(lastEval.isOscillating) };
            },
            readOutputs() {
                const m = new Map();
                for (const out of workDoc.outputs) {
                    const n = lastEval?.nodes.get(out.id);
                    m.set(out.name, n?.logicValue || (n?.valid ? n.live : 'Z'));
                }
                return m;
            }
        };
        const res = TestVec.run(parsed, adapter);
        $('tvSummaryBadge').textContent = `Passed ${res.passed} / ${res.total}` + (res.oscillating ? ' (Oscillating)' : '');
        const tbl = document.createElement('table');
        tbl.className = 'logic-tv-table';
        const thead = document.createElement('thead');
        thead.innerHTML = '<tr><th>#</th><th>Status</th><th>Details</th></tr>';
        tbl.appendChild(thead);
        const tbody = document.createElement('tbody');
        for (const r of res.results) {
            const tr = document.createElement('tr');
            const tdI = document.createElement('td'); tdI.textContent = String(r.rowIndex + 1);
            const tdS = document.createElement('td');
            tdS.className = r.pass ? 'logic-tv-pass' : 'logic-tv-fail';
            tdS.textContent = r.pass ? 'PASS' : 'FAIL';
            const tdD = document.createElement('td');
            tdD.textContent = r.pass
                ? 'OK'
                : (r.diffs || []).map(d => `${d.name}: exp ${d.expected}, got ${d.actual}`).join('; ') || r.error || 'Mismatch';
            tr.append(tdI, tdS, tdD);
            tbody.appendChild(tr);
        }
        tbl.appendChild(tbody);
        wrap.appendChild(tbl);
    });

    // 8. Subcircuit Creation Modal & Hierarchy Navigation
    function updateNewSubcktPreview() {
        const prev = $('newSubcktPreview');
        if (!prev) return;
        const maxIn = L.MAX_INPUTS || 16;
        const maxOut = L.MAX_OUTPUTS || 16;
        const nIn = Math.max(1, Math.min(maxIn, Number($('newSubcktInCount')?.value) || 2));
        const nOut = Math.max(1, Math.min(maxOut, Number($('newSubcktOutCount')?.value) || 1));
        const inList = nIn <= 8
            ? L.INPUT_NAMES.slice(0, nIn).join(', ')
            : `${L.INPUT_NAMES[0]}–${L.INPUT_NAMES[nIn - 1]} (${nIn})`;
        const outList = nOut <= 6
            ? L.OUTPUT_NAMES.slice(0, nOut).join(', ')
            : `${L.OUTPUT_NAMES[0]}–${L.OUTPUT_NAMES[nOut - 1]} (${nOut})`;
        prev.textContent = `Pins: In [${inList}]  →  Out [${outList}]`;
    }

    function openNewSubcircuitModal() {
        const modal = $('newSubcircuitModal');
        if (!modal) return;
        const existingCount = Object.keys(doc().subcircuits || {}).length;
        const nameInp = $('newSubcktNameInput');
        if (nameInp) {
            nameInp.value = `SUB_${existingCount + 1}`;
        }
        if ($('newSubcktInCount')) $('newSubcktInCount').value = '2';
        if ($('newSubcktOutCount')) $('newSubcktOutCount').value = '1';
        updateNewSubcktPreview();
        modal.hidden = false;
        setTimeout(() => {
            if (nameInp) { nameInp.focus(); nameInp.select(); }
        }, 10);
    }

    function createSubcircuitFromModal(openImmediately) {
        const rawName = ($('newSubcktNameInput')?.value || '').trim();
        const existingCount = Object.keys(doc().subcircuits || {}).length;
        const name = (rawName || `SUB_${existingCount + 1}`).slice(0, 24);
        const maxIn = L.MAX_INPUTS || 16;
        const maxOut = L.MAX_OUTPUTS || 16;
        const nIn = Math.max(1, Math.min(maxIn, Number($('newSubcktInCount')?.value) || 2));
        const nOut = Math.max(1, Math.min(maxOut, Number($('newSubcktOutCount')?.value) || 1));

        const next = L.clone(doc());
        if (!next.subcircuits) next.subcircuits = {};
        const subDoc = L.createBlankSubcircuitDoc(nIn, nOut);
        const def = L.createSubcircuitDef(name, subDoc);
        next.subcircuits[def.id] = def;
        activeSubcircuitId = def.id;

        if ($('newSubcircuitModal')) $('newSubcircuitModal').hidden = true;

        if (openImmediately) {
            // Place one instance neatly near the center of the current viewport, then open its internal editor immediately!
            const centerX = L.snapValue(-renderer.view.panX / (renderer.view.zoom || 1));
            const centerY = L.snapValue(-renderer.view.panY / (renderer.view.zoom || 1));
            let px = centerX, py = centerY;
            const occupied = (x, y) => next.gates.some(g => Math.hypot((g.position?.x || 0) - x, (g.position?.y || 0) - y) < 60);
            for (let tries = 0; tries < 10 && occupied(px, py); tries++) {
                px = L.snapValue(px + 48);
                py = L.snapValue(py + 48);
            }
            const inst = L.addSubcircuitInstance(next, def, px, py, { doc: next });
            next.gates.push(inst);
            history.commit(next);
            selected = { kind: 'gate', id: inst.id };
            recomputeAll();
            enterSubcircuitEditor(def.id);
        } else {
            history.commit(next);
            setTool('SUBCIRCUIT');
            recomputeAll({ topologyChanged: false, truthChanged: false });
            setHint(`Created "${def.name}" (${nIn} in → ${nOut} out). Click canvas to place it, then double-click the block to design inside.`);
        }
    }

    $('newSubcircuitBtn')?.addEventListener('click', openNewSubcircuitModal);
    $('newSubcktCloseBtn')?.addEventListener('click', () => { if ($('newSubcircuitModal')) $('newSubcircuitModal').hidden = true; });
    $('newSubcktInCount')?.addEventListener('change', updateNewSubcktPreview);
    $('newSubcktOutCount')?.addEventListener('change', updateNewSubcktPreview);
    $('newSubcktCreateOpenBtn')?.addEventListener('click', () => createSubcircuitFromModal(true));
    $('newSubcktCreatePlaceBtn')?.addEventListener('click', () => createSubcircuitFromModal(false));
    $('newSubcktNameInput')?.addEventListener('keydown', e => {
        if (e.key === 'Enter') {
            e.preventDefault();
            createSubcircuitFromModal(true);
        }
    });

    $('subcircuitSaveReturnBtn')?.addEventListener('click', () => saveAndReturnSubcircuit(1));

    $('subcircuitCancelReturnBtn')?.addEventListener('click', () => {
        if (!subcircuitNavStack.length) return;
        const topNav = subcircuitNavStack.pop();
        history.undoStack = Array.isArray(topNav.undoStack) ? topNav.undoStack : [];
        history.redoStack = Array.isArray(topNav.redoStack) ? topNav.redoStack : [];
        history.replaceSilent(topNav.parentDoc);
        selected = topNav.parentSelected;
        renderer.view = topNav.parentView;
        clearWireDraft();
        recomputeAll();
        setHint('Cancelled subcircuit edit and returned to parent schematic.');
    });

    // 9. BOM Modal
    $('bomBtn')?.addEventListener('click', () => {
        const bom = typeof L.computeBomStatistics === 'function' ? L.computeBomStatistics(doc()) : null;
        const body = $('bomModalBody');
        body.replaceChildren();
        if (!bom) return;
        const grid = document.createElement('div');
        grid.className = 'logic-bom-grid';
        [
            ['Simple Total', bom.simple.total, `${bom.simple.wires} wires`],
            ['Unique Types', bom.unique.gateTypes, `${bom.unique.subcircuits} subcircuits`],
            ['Recursive Gates', bom.recursive.gates, `${bom.recursive.transistors} CMOS`]
        ].forEach(([lbl, val, sub]) => {
            const c = document.createElement('div');
            c.className = 'logic-bom-card';
            c.innerHTML = `<span class="logic-card-kicker">${lbl}</span><strong>${val}</strong><small>${sub}</small>`;
            grid.appendChild(c);
        });
        body.appendChild(grid);

        const tbl = document.createElement('table');
        tbl.className = 'logic-tv-table';
        tbl.innerHTML = '<thead><tr><th>Type</th><th>Top-Level</th><th>Recursive</th></tr></thead>';
        const tb = document.createElement('tbody');
        const allTypes = Array.from(new Set([...Object.keys(bom.simple.byType || {}), ...Object.keys(bom.recursive.byType || {})])).sort();
        for (const t of allTypes) {
            const tr = document.createElement('tr');
            tr.innerHTML = `<td>${t}</td><td>${bom.simple.byType[t] || 0}</td><td>${bom.recursive.byType[t] || 0}</td>`;
            tb.appendChild(tr);
        }
        tbl.appendChild(tb);
        body.appendChild(tbl);
        $('bomModal').hidden = false;
    });
    $('bomCloseBtn')?.addEventListener('click', () => { $('bomModal').hidden = true; });
    $('bomCopyCsvBtn')?.addEventListener('click', () => {
        const bom = typeof L.computeBomStatistics === 'function' ? L.computeBomStatistics(doc()) : null;
        if (!bom) return;
        const lines = ['Type,TopLevel,Recursive'];
        const allTypes = Array.from(new Set([...Object.keys(bom.simple.byType || {}), ...Object.keys(bom.recursive.byType || {})])).sort();
        for (const t of allTypes) lines.push(`${t},${bom.simple.byType[t] || 0},${bom.recursive.byType[t] || 0}`);
        if (navigator.clipboard) navigator.clipboard.writeText(lines.join('\n')).catch(() => {});
        setHint('Copied BOM CSV to clipboard.');
    });

    // 10. PLA Modal
    $('plaCloseBtn')?.addEventListener('click', () => { $('plaModal').hidden = true; plaEditingGateId = null; });
    $('plaApplyBtn')?.addEventListener('click', () => {
        if (!plaEditingGateId) return;
        const lines = ($('plaRowsInput').value || '').split(/\r?\n/).map(s => s.trim()).filter(Boolean);
        const rows = [];
        for (const ln of lines) {
            const parts = ln.split(/->|:|\s+/);
            if (parts.length >= 2) {
                rows.push({ inPattern: parts[0], outPattern: parts[parts.length - 1] });
            }
        }
        const next = L.clone(doc());
        const g = next.gates.find(x => x.id === plaEditingGateId);
        if (g) {
            g.props = { ...(g.props || {}), rows };
            history.commit(next);
            recomputeAll({ topologyChanged: false, truthChanged: true });
        }
        $('plaModal').hidden = true;
        plaEditingGateId = null;
    });

    // Close modals on backdrop click
    ['omniSearchModal', 'newSubcircuitModal', 'testVectorModal', 'subcircuitModal', 'bomModal', 'plaModal'].forEach(mid => {
        $(mid)?.addEventListener('click', e => {
            if (e.target === $(mid)) $(mid).hidden = true;
        });
    });

    // Initial fit & render
    renderer.fit(doc());
    recomputeAll();
})();
