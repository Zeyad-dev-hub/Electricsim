(function (root) {
    'use strict';
    const L = typeof module !== 'undefined' && module.exports
        ? require('./logic-evaluator.js')
        : (root.LogicLab || (root.LogicLab = {}));

    const NOTATION_STYLES = {
        compact: { label: "Engineering (A·B + A')", and: ' · ', or: ' + ', xor: ' ⊕ ' },
        overbar: { label: 'Textbook (A·B + A\u0305)', and: ' · ', or: ' + ', xor: ' ⊕ ' },
        symbolic: { label: 'Symbolic (A ∧ B ∨ ¬A)', and: ' ∧ ', or: ' ∨ ', xor: ' ⊕ ' },
        code: { label: 'Code (A && B || !A)', and: ' && ', or: ' || ', xor: ' ^ ' }
    };

    const PRECEDENCE = {
        VAR: 5,
        CONST: 5,
        HOLE: 5,
        LOOP: 5,
        BUF: 5,
        NOT: 4,
        NAND: 4,
        NOR: 4,
        XNOR: 4,
        AND: 3,
        XOR: 2,
        OR: 1
    };

    function buildBlockPinAst(type, outPin, args, nodeId, state) {
        const g = (op, ...a) => ({ kind: 'gate', op, args: a, nodeId });
        const not = a => g('NOT', a);
        const and = (...a) => g('AND', ...a);
        const or = (...a) => g('OR', ...a);
        const xor = (...a) => g('XOR', ...a);
        const xnor = (...a) => g('XNOR', ...a);

        switch (type) {
            case 'HA': {
                const [A, B] = args;
                if (outPin === 'out1') return and(A, B);
                return xor(A, B);
            }
            case 'FA': {
                const [A, B, Cin] = args;
                if (outPin === 'out1') return or(and(A, B), and(Cin, xor(A, B)));
                return xor(A, B, Cin);
            }
            case 'MUX2': {
                const [D0, D1, S] = args;
                return or(and(not(S), D0), and(S, D1));
            }
            case 'MUX4': {
                const [D0, D1, D2, D3, S1, S0] = args;
                return or(
                    and(not(S1), not(S0), D0),
                    and(not(S1), S0, D1),
                    and(S1, not(S0), D2),
                    and(S1, S0, D3)
                );
            }
            case 'DEMUX2': {
                const [D, S] = args;
                if (outPin === 'out') return and(D, not(S));
                return and(D, S);
            }
            case 'DEMUX4': {
                const [D, S1, S0] = args;
                if (outPin === 'out') return and(D, not(S1), not(S0));
                if (outPin === 'out1') return and(D, not(S1), S0);
                if (outPin === 'out2') return and(D, S1, not(S0));
                return and(D, S1, S0);
            }
            case 'DEMUX8': {
                const [D, S2, S1, S0] = args;
                const idx = outPin === 'out' ? 0 : Math.max(0, Math.min(7, Number(outPin.slice(3)) || 0));
                return and(D, (idx & 4) ? S2 : not(S2), (idx & 2) ? S1 : not(S1), (idx & 1) ? S0 : not(S0));
            }
            case 'ENC42': {
                const [D0, D1, D2, D3] = args;
                if (outPin === 'out') return or(D3, D2);
                if (outPin === 'out1') return or(D3, and(not(D2), D1));
                return or(D3, D2, D1, D0);
            }
            case 'DEC24': {
                const [A1, A0] = args;
                if (outPin === 'out') return and(not(A1), not(A0));
                if (outPin === 'out1') return and(not(A1), A0);
                if (outPin === 'out2') return and(A1, not(A0));
                return and(A1, A0);
            }
            case 'COMP2': {
                const [A, B] = args;
                if (outPin === 'out') return and(A, not(B));
                if (outPin === 'out1') return xnor(A, B);
                return and(not(A), B);
            }
            case 'SR_LATCH': {
                const [S, R] = args;
                const qPrev = { kind: 'var', name: 'Q', nodeId };
                if (outPin === 'out1') return and(not(S), or(R, not(qPrev)));
                return or(S, and(not(R), qPrev));
            }
            case 'D_LATCH': {
                const [D, EN] = args;
                const qPrev = { kind: 'var', name: 'Q', nodeId };
                const nextQ = or(and(EN, D), and(not(EN), qPrev));
                if (outPin === 'out1') return not(nextQ);
                return nextQ;
            }
            case 'ODD_PARITY':
                return { kind: 'gate', op: 'XOR', args, nodeId };
            case 'EVEN_PARITY':
                return { kind: 'gate', op: 'XNOR', args, nodeId };
            case 'CONTROLLED_BUF':
                return { kind: 'gate', op: 'BUF', args: [args[0]], nodeId };
            case 'CONTROLLED_INV':
                return { kind: 'gate', op: 'NOT', args: [args[0]], nodeId };
            default: {
                const spec = (L.BLOCK_SPECS && L.BLOCK_SPECS[type]) || (L.EXTENDED_BLOCK_SPECS && L.EXTENDED_BLOCK_SPECS[type]);
                if (spec && spec.stateful) {
                    const outSpec = (spec.outputs || []).find(o => o.pin === outPin);
                    const pinLbl = outSpec ? outSpec.label : 'Q';
                    return { kind: 'var', name: `${type}.${pinLbl}`, nodeId };
                }
                return { kind: 'gate', op: type, args, nodeId };
            }
        }
    }

    function buildOutputAst(doc, outputNodeId) {
        const nodeObjById = new Map();
        const nodeKindById = new Map();
        for (const n of (doc.inputs || [])) { nodeObjById.set(n.id, n); nodeKindById.set(n.id, 'input'); }
        for (const n of (doc.consts || [])) { nodeObjById.set(n.id, n); nodeKindById.set(n.id, 'const'); }
        for (const n of (doc.gates || [])) { nodeObjById.set(n.id, n); nodeKindById.set(n.id, 'gate'); }
        for (const n of (doc.outputs || [])) { nodeObjById.set(n.id, n); nodeKindById.set(n.id, 'output'); }

        const incomingByPin = new Map();
        for (const w of (doc.wires || [])) {
            if (w.to && w.from) {
                incomingByPin.set(L.pinKey(w.to.nodeId, w.to.pin), w);
            }
        }

        function walk(nodeId, ancestors, outPin = 'out') {
            if (!nodeId || !nodeKindById.has(nodeId)) {
                return { kind: 'hole', nodeId: null };
            }
            if (ancestors.has(nodeId)) {
                return { kind: 'loop', nodeId };
            }
            const kind = nodeKindById.get(nodeId);
            const obj = nodeObjById.get(nodeId);

            if (kind === 'input') {
                return { kind: 'var', name: obj.name, nodeId };
            }
            if (kind === 'const') {
                return { kind: 'const', value: obj.value ? 1 : 0, nodeId };
            }
            if (kind === 'output') {
                const w = incomingByPin.get(L.pinKey(nodeId, 'in0'));
                if (!w) return { kind: 'hole', nodeId };
                const nextAnc = new Set(ancestors);
                nextAnc.add(nodeId);
                return walk(w.from.nodeId, nextAnc, w.from.pin);
            }
            if (kind === 'gate') {
                const fanIn = L.normalizeFanIn(obj.type, obj.fanIn, obj, doc);
                const nextAnc = new Set(ancestors);
                nextAnc.add(nodeId);
                const negMask = obj.negatedMask || 0;
                const args = [];
                for (let i = 0; i < fanIn; i++) {
                    const w = incomingByPin.get(L.pinKey(nodeId, `in${i}`));
                    if (!w) {
                        args.push({ kind: 'hole', nodeId });
                    } else {
                        let childAst = walk(w.from.nodeId, nextAnc, w.from.pin);
                        if ((negMask >>> i) & 1) {
                            childAst = { kind: 'gate', op: 'NOT', args: [childAst], nodeId };
                        }
                        args.push(childAst);
                    }
                }
                if ((L.BLOCK_SPECS && L.BLOCK_SPECS[obj.type]) || (L.EXTENDED_BLOCK_SPECS && L.EXTENDED_BLOCK_SPECS[obj.type])) {
                    return buildBlockPinAst(obj.type, outPin, args, nodeId, obj.state);
                }
                return {
                    kind: 'gate',
                    op: obj.type,
                    args,
                    nodeId
                };
            }
            return { kind: 'hole', nodeId };
        }

        return walk(outputNodeId, new Set(), 'out');
    }

    function countAstLiterals(ast) {
        if (!ast) return 0;
        if (ast.kind === 'var') return 1;
        if (ast.kind === 'gate') {
            return ast.args.reduce((sum, child) => sum + countAstLiterals(child), 0);
        }
        return 0;
    }

    function collectAstVars(ast, outSet = new Set()) {
        if (!ast) return [];
        if (ast.kind === 'var') {
            outSet.add(ast.name);
        } else if (ast.kind === 'gate' && Array.isArray(ast.args)) {
            for (const c of ast.args) collectAstVars(c, outSet);
        }
        return Array.from(outSet);
    }

    function evaluateAst(ast, env = {}) {
        if (!ast) return 0;
        if (ast.kind === 'const') return ast.value ? 1 : 0;
        if (ast.kind === 'var') {
            const v = env instanceof Map ? env.get(ast.name) : env[ast.name];
            return v ? 1 : 0;
        }
        if (ast.kind === 'gate') {
            const vals = (ast.args || []).map(a => evaluateAst(a, env));
            switch (ast.op) {
                case 'BUF': return vals[0] ? 1 : 0;
                case 'NOT': return vals[0] ? 0 : 1;
                case 'AND': return vals.every(v => v === 1) ? 1 : 0;
                case 'NAND': return vals.every(v => v === 1) ? 0 : 1;
                case 'OR': return vals.some(v => v === 1) ? 1 : 0;
                case 'NOR': return vals.some(v => v === 1) ? 0 : 1;
                case 'XOR': return vals.reduce((a, b) => a ^ b, 0);
                case 'XNOR': return vals.reduce((a, b) => a ^ b, 0) ? 0 : 1;
                default: return 0;
            }
        }
        return 0;
    }

    function astPrecedence(ast) {
        if (!ast) return 5;
        if (ast.kind !== 'gate') return 5;
        return PRECEDENCE[ast.op] || 1;
    }

    function isAtomicAst(ast) {
        if (!ast) return true;
        return ast.kind === 'var' || ast.kind === 'const' || ast.kind === 'hole' || ast.kind === 'loop';
    }

    function formatAst(ast, style = 'compact') {
        const cfg = NOTATION_STYLES[style] || NOTATION_STYLES.compact;
        if (!ast) return '□';

        if (ast.kind === 'var') return ast.name;
        if (ast.kind === 'const') return String(ast.value);
        if (ast.kind === 'hole') return '□';
        if (ast.kind === 'loop') return '↻';

        if (ast.kind === 'gate') {
            const op = ast.op;
            if (op === 'BUF') {
                return formatAst(ast.args[0], style);
            }
            if (op === 'NOT') {
                const child = ast.args[0];
                const inner = formatAst(child, style);
                const atomic = isAtomicAst(child);
                if (style === 'compact') {
                    return atomic ? `${inner}'` : `(${inner})'`;
                }
                if (style === 'overbar') {
                    return atomic ? `${inner}\u0305` : `¬(${inner})`;
                }
                if (style === 'code') {
                    return atomic ? `!${inner}` : `!(${inner})`;
                }
                return atomic ? `¬${inner}` : `¬(${inner})`;
            }

            const baseOp = op === 'NAND' ? 'AND' : op === 'NOR' ? 'OR' : op === 'XNOR' ? 'XOR' : op;
            const inverted = op === 'NAND' || op === 'NOR' || op === 'XNOR';
            const sep = baseOp === 'AND' ? cfg.and : baseOp === 'OR' ? cfg.or : cfg.xor;
            const myPrec = PRECEDENCE[baseOp];

            const parts = ast.args.map(arg => {
                const text = formatAst(arg, style);
                if (arg.kind === 'gate' && arg.op !== 'BUF') {
                    const childPrec = astPrecedence(arg);
                    if (childPrec < myPrec || (arg.op !== baseOp && childPrec === myPrec)) {
                        return `(${text})`;
                    }
                }
                return text;
            });

            const joined = parts.join(sep);
            if (!inverted) return joined;

            if (style === 'compact') return `(${joined})'`;
            if (style === 'code') return `!(${joined})`;
            return `¬(${joined})`;
        }

        return '□';
    }

    function buildAstDom(ast, style = 'compact', docRef = document) {
        const cfg = NOTATION_STYLES[style] || NOTATION_STYLES.compact;
        const span = (text, nodeId, cls = 'logic-expr-token') => {
            const el = docRef.createElement('span');
            el.className = cls;
            if (nodeId) el.dataset.nodeId = nodeId;
            if (text !== null && text !== undefined) el.textContent = text;
            return el;
        };

        function render(node) {
            if (!node) return span('□', null, 'logic-expr-hole');
            if (node.kind === 'var') return span(node.name, node.nodeId, 'logic-expr-var');
            if (node.kind === 'const') return span(String(node.value), node.nodeId, 'logic-expr-const');
            if (node.kind === 'hole') return span('□', node.nodeId, 'logic-expr-hole');
            if (node.kind === 'loop') return span('↻', node.nodeId, 'logic-expr-loop');

            if (node.kind === 'gate') {
                const op = node.op;
                const wrap = span(null, node.nodeId, 'logic-expr-gate');

                if (op === 'BUF') {
                    wrap.appendChild(render(node.args[0]));
                    return wrap;
                }

                if (op === 'NOT') {
                    const child = node.args[0];
                    const atomic = isAtomicAst(child);
                    if (style === 'compact') {
                        if (!atomic) wrap.appendChild(docRef.createTextNode('('));
                        wrap.appendChild(render(child));
                        if (!atomic) wrap.appendChild(docRef.createTextNode(')'));
                        wrap.appendChild(docRef.createTextNode("'"));
                        return wrap;
                    }
                    if (style === 'overbar') {
                        if (atomic && (child.kind === 'var' || child.kind === 'const')) {
                            const childEl = render(child);
                            childEl.textContent = `${childEl.textContent}\u0305`;
                            wrap.appendChild(childEl);
                        } else {
                            wrap.appendChild(docRef.createTextNode('¬('));
                            wrap.appendChild(render(child));
                            wrap.appendChild(docRef.createTextNode(')'));
                        }
                        return wrap;
                    }
                    const prefix = style === 'code' ? '!' : '¬';
                    wrap.appendChild(docRef.createTextNode(atomic ? prefix : `${prefix}(`));
                    wrap.appendChild(render(child));
                    if (!atomic) wrap.appendChild(docRef.createTextNode(')'));
                    return wrap;
                }

                const baseOp = op === 'NAND' ? 'AND' : op === 'NOR' ? 'OR' : op === 'XNOR' ? 'XOR' : op;
                const inverted = op === 'NAND' || op === 'NOR' || op === 'XNOR';
                const sep = baseOp === 'AND' ? cfg.and : baseOp === 'OR' ? cfg.or : cfg.xor;
                const myPrec = PRECEDENCE[baseOp];

                if (inverted) {
                    const open = style === 'compact' ? '(' : style === 'code' ? '!(' : '¬(';
                    wrap.appendChild(docRef.createTextNode(open));
                }

                node.args.forEach((arg, idx) => {
                    if (idx > 0) wrap.appendChild(docRef.createTextNode(sep));
                    let needParens = false;
                    if (arg.kind === 'gate' && arg.op !== 'BUF') {
                        const childPrec = astPrecedence(arg);
                        if (childPrec < myPrec || (arg.op !== baseOp && childPrec === myPrec)) {
                            needParens = true;
                        }
                    }
                    if (needParens) wrap.appendChild(docRef.createTextNode('('));
                    wrap.appendChild(render(arg));
                    if (needParens) wrap.appendChild(docRef.createTextNode(')'));
                });

                if (inverted) {
                    wrap.appendChild(docRef.createTextNode(style === 'compact' ? ")'" : ')'));
                }

                return wrap;
            }

            return span('□', null, 'logic-expr-hole');
        }

        return render(ast);
    }

    function formatLiteral(varName, negated, style = 'compact') {
        if (!negated) return varName;
        if (style === 'compact') return `${varName}'`;
        if (style === 'overbar') return `${varName}\u0305`;
        if (style === 'code') return `!${varName}`;
        return `¬${varName}`;
    }

    function formatProductTerm(literals, style = 'compact') {
        const cfg = NOTATION_STYLES[style] || NOTATION_STYLES.compact;
        if (!literals || !literals.length) return '1';
        return literals.map(l => formatLiteral(l.var, l.negated, style)).join(cfg.and);
    }

    function formatSumClause(literals, style = 'compact', wrapParens = false) {
        const cfg = NOTATION_STYLES[style] || NOTATION_STYLES.compact;
        if (!literals || !literals.length) return '0';
        const inner = literals.map(l => formatLiteral(l.var, l.negated, style)).join(cfg.or);
        return (wrapParens && literals.length > 1) ? `(${inner})` : inner;
    }

    function formatSopTerms(terms, constantValue = null, style = 'compact') {
        const cfg = NOTATION_STYLES[style] || NOTATION_STYLES.compact;
        if (constantValue === 0 || constantValue === '0') return '0';
        if (constantValue === 1 || constantValue === '1') return '1';
        if (!terms || !terms.length) return '0';
        return terms.map(t => {
            const s = formatProductTerm(t.literals, style);
            return (terms.length > 1 && t.literals.length > 1 && style === 'code') ? `(${s})` : s;
        }).join(cfg.or);
    }

    function formatPosClauses(clauses, constantValue = null, style = 'compact') {
        const cfg = NOTATION_STYLES[style] || NOTATION_STYLES.compact;
        if (constantValue === 0 || constantValue === '0') return '0';
        if (constantValue === 1 || constantValue === '1') return '1';
        if (!clauses || !clauses.length) return '1';
        return clauses.map(c => formatSumClause(c.literals, style, clauses.length > 1)).join(cfg.and);
    }

    // -------------------------------------------------------------------------
    // Boolean Expression Parser (All 4 Notations + Implicit AND + Assignments)
    // -------------------------------------------------------------------------

    function isIdentStart(ch) {
        return /[A-Za-z_]/.test(ch);
    }

    function isIdentPart(ch) {
        return /[A-Za-z0-9_]/.test(ch);
    }

    function tokenizeExpression(input, opts = {}) {
        const tokens = [];
        const len = input.length;
        let i = 0;

        while (i < len) {
            const ch = input[i];
            if (/\s/.test(ch)) {
                i++;
                continue;
            }
            const start = i;

            if (ch === '(') {
                tokens.push({ type: 'LPAREN', text: '(', offset: start, length: 1 });
                i++;
                continue;
            }
            if (ch === ')') {
                tokens.push({ type: 'RPAREN', text: ')', offset: start, length: 1 });
                i++;
                continue;
            }
            if (ch === "'" || ch === '\u0305') {
                tokens.push({ type: 'POSTFIX_NOT', text: ch, offset: start, length: 1 });
                i++;
                continue;
            }
            if (ch === '0' || ch === '⊥') {
                tokens.push({ type: 'CONST', value: 0, text: ch, offset: start, length: 1 });
                i++;
                continue;
            }
            if (ch === '1' || ch === '⊤') {
                tokens.push({ type: 'CONST', value: 1, text: ch, offset: start, length: 1 });
                i++;
                continue;
            }
            if (ch === '~' || ch === '¬' || ch === '˜') {
                tokens.push({ type: 'PREFIX_NOT', text: ch, offset: start, length: 1 });
                i++;
                continue;
            }
            if (ch === '!') {
                if (input[i + 1] === '=') {
                    tokens.push({ type: 'XOR', text: '!=', offset: start, length: 2, prec: 2 });
                    i += 2;
                } else {
                    tokens.push({ type: 'PREFIX_NOT', text: '!', offset: start, length: 1 });
                    i++;
                }
                continue;
            }
            if (ch === '^' || ch === '⊕' || ch === '⊻' || ch === '≢' || ch === '≠') {
                tokens.push({ type: 'XOR', text: ch, offset: start, length: 1, prec: 2 });
                i++;
                continue;
            }
            if (ch === '+' || ch === '∨' || ch === '⋁' || ch === '∥') {
                tokens.push({ type: 'OR', text: ch, offset: start, length: 1, prec: 1 });
                i++;
                continue;
            }
            if (ch === '|' ) {
                if (input[i + 1] === '|') {
                    tokens.push({ type: 'OR', text: '||', offset: start, length: 2, prec: 1 });
                    i += 2;
                } else {
                    tokens.push({ type: 'OR', text: '|', offset: start, length: 1, prec: 1 });
                    i++;
                }
                continue;
            }
            if (ch === '*' || ch === '·' || ch === '⋅' || ch === '∙' || ch === '∧' || ch === '⋀') {
                tokens.push({ type: 'AND', text: ch, offset: start, length: 1, prec: 3 });
                i++;
                continue;
            }
            if (ch === '&') {
                if (input[i + 1] === '&') {
                    tokens.push({ type: 'AND', text: '&&', offset: start, length: 2, prec: 3 });
                    i += 2;
                } else {
                    tokens.push({ type: 'AND', text: '&', offset: start, length: 1, prec: 3 });
                    i++;
                }
                continue;
            }
            if (ch === '≡' || ch === '↔' || ch === '⇔' || ch === '⊙') {
                tokens.push({ type: 'XNOR', text: ch, offset: start, length: 1, prec: 2 });
                i++;
                continue;
            }
            if (ch === '=') {
                if (input[i + 1] === '=') {
                    tokens.push({ type: 'XNOR', text: '==', offset: start, length: 2, prec: 2 });
                    i += 2;
                } else {
                    tokens.push({ type: 'ASSIGN_OR_EQ', text: '=', offset: start, length: 1, prec: 2 });
                    i++;
                }
                continue;
            }
            if (ch === ':') {
                if (input[i + 1] === '=') {
                    tokens.push({ type: 'ASSIGN', text: ':=', offset: start, length: 2 });
                    i += 2;
                } else {
                    tokens.push({ type: 'ASSIGN', text: ':', offset: start, length: 1 });
                    i++;
                }
                continue;
            }

            if (isIdentStart(ch)) {
                while (i < len && isIdentPart(input[i])) i++;
                let name = input.slice(start, i);

                // Check subscript [N]
                if (input[i] === '[') {
                    const brStart = i;
                    i++;
                    while (i < len && /\s/.test(input[i])) i++;
                    const numStart = i;
                    while (i < len && /[0-9]/.test(input[i])) i++;
                    const numStr = input.slice(numStart, i);
                    while (i < len && /\s/.test(input[i])) i++;
                    if (i >= len || input[i] !== ']') {
                        return {
                            error: {
                                message: `Missing closing bracket ']' in "${input.slice(start, i)}"`,
                                offset: brStart,
                                length: Math.max(1, i - brStart)
                            }
                        };
                    }
                    if (!numStr) {
                        return {
                            error: {
                                message: `Missing bit index inside '[]' for "${name}"`,
                                offset: brStart,
                                length: i - brStart + 1
                            }
                        };
                    }
                    i++; // consume ']'
                    name = `${name}[${parseInt(numStr, 10)}]`;
                    tokens.push({ type: 'IDENT', text: name, offset: start, length: i - start });
                    continue;
                }

                // Keyword check (case-insensitive) unless explicitly declared in knownVars
                const knownVars = Array.isArray(opts.knownVars) ? opts.knownVars : null;
                const isKnownVar = knownVars && knownVars.includes(name);
                const upper = name.toUpperCase();
                if (!isKnownVar) {
                    if (upper === 'NOT') {
                        tokens.push({ type: 'PREFIX_NOT', text: name, offset: start, length: name.length });
                        continue;
                    }
                    if (upper === 'AND') {
                        tokens.push({ type: 'AND', text: name, offset: start, length: name.length, prec: 3 });
                        continue;
                    }
                    if (upper === 'NAND') {
                        tokens.push({ type: 'NAND', text: name, offset: start, length: name.length, prec: 3 });
                        continue;
                    }
                    if (upper === 'OR') {
                        tokens.push({ type: 'OR', text: name, offset: start, length: name.length, prec: 1 });
                        continue;
                    }
                    if (upper === 'NOR') {
                        tokens.push({ type: 'NOR', text: name, offset: start, length: name.length, prec: 1 });
                        continue;
                    }
                    if (upper === 'XOR') {
                        tokens.push({ type: 'XOR', text: name, offset: start, length: name.length, prec: 2 });
                        continue;
                    }
                    if (upper === 'XNOR' || upper === 'EQUALS') {
                        tokens.push({ type: 'XNOR', text: name, offset: start, length: name.length, prec: 2 });
                        continue;
                    }
                    // Implicit multi-char juxtaposition split when knownVars is provided (e.g. AB -> A B)
                    if (knownVars && name.length > 1 && name.split('').every(c => knownVars.includes(c))) {
                        for (let k = 0; k < name.length; k++) {
                            tokens.push({ type: 'IDENT', text: name[k], offset: start + k, length: 1 });
                        }
                        continue;
                    }
                }

                tokens.push({ type: 'IDENT', text: name, offset: start, length: name.length });
                continue;
            }

            return {
                error: {
                    message: `Unexpected character "${ch}" at position ${start}`,
                    offset: start,
                    length: 1
                }
            };
        }

        return { tokens };
    }

    function parseExpression(text, opts = {}) {
        if (typeof text !== 'string') {
            return {
                ok: false,
                ast: null,
                targetName: null,
                vars: [],
                error: { message: 'Expression must be a string', offset: 0, length: 0 }
            };
        }
        const tokRes = tokenizeExpression(text, opts);
        if (tokRes.error) {
            return { ok: false, ast: null, targetName: null, vars: [], error: tokRes.error };
        }
        let tokens = tokRes.tokens;
        if (tokens.length === 0) {
            return {
                ok: false,
                ast: null,
                targetName: null,
                vars: [],
                error: { message: 'Expression cannot be empty', offset: 0, length: 0 }
            };
        }

        let targetName = null;
        if (tokens.length >= 2 && tokens[0].type === 'IDENT' && (tokens[1].type === 'ASSIGN' || tokens[1].type === 'ASSIGN_OR_EQ')) {
            const isOutAssign = opts.allowAssignment !== false && (
                tokens[1].type === 'ASSIGN' ||
                !Array.isArray(opts.knownVars) ||
                !opts.knownVars.includes(tokens[0].text) ||
                (Array.isArray(opts.knownOutputs) && opts.knownOutputs.includes(tokens[0].text))
            );
            if (isOutAssign) {
                targetName = tokens[0].text;
                tokens = tokens.slice(2);
                if (tokens.length === 0) {
                    return {
                        ok: false,
                        ast: null,
                        targetName,
                        vars: [],
                        error: {
                            message: `Missing expression after "${targetName} ="`,
                            offset: text.length,
                            length: 1
                        }
                    };
                }
            }
        }

        // Convert remaining ASSIGN_OR_EQ to XNOR or reject unexpected ASSIGN
        for (let i = 0; i < tokens.length; i++) {
            if (tokens[i].type === 'ASSIGN') {
                return {
                    ok: false,
                    ast: null,
                    targetName: null,
                    vars: [],
                    error: {
                        message: `Unexpected assignment operator "${tokens[i].text}"`,
                        offset: tokens[i].offset,
                        length: tokens[i].length
                    }
                };
            }
            if (tokens[i].type === 'ASSIGN_OR_EQ') {
                tokens[i].type = 'XNOR';
                tokens[i].prec = 2;
            }
        }

        let pos = 0;
        const peek = () => tokens[pos] || null;
        const consume = () => tokens[pos++] || null;

        function makeError(msg, tok) {
            const offset = tok ? tok.offset : text.length;
            const length = tok ? tok.length : 1;
            return { message: msg, offset, length };
        }

        function isPrimaryStart(tok) {
            if (!tok) return false;
            return tok.type === 'IDENT' || tok.type === 'CONST' || tok.type === 'LPAREN' || tok.type === 'PREFIX_NOT';
        }

        function parseExpr(minPrec = 1) {
            let left = parseUnary();
            if (left.error) return left;

            while (true) {
                const tok = peek();
                if (!tok) break;

                // Implicit AND when next token starts a primary expression (e.g. A B, A(B), A'B, A !B)
                if (isPrimaryStart(tok)) {
                    const implPrec = 3; // same precedence as AND
                    if (implPrec < minPrec) break;
                    const right = parseExpr(implPrec + 1);
                    if (right.error) return right;
                    left = {
                        ast: flattenGate('AND', left.ast, right.ast)
                    };
                    continue;
                }

                if (tok.type === 'AND' || tok.type === 'NAND' || tok.type === 'OR' || tok.type === 'NOR' || tok.type === 'XOR' || tok.type === 'XNOR') {
                    const prec = tok.prec;
                    if (prec < minPrec) break;
                    consume();
                    const nextTok = peek();
                    if (!nextTok || nextTok.type === 'RPAREN' || (!isPrimaryStart(nextTok) && nextTok.type !== 'PREFIX_NOT')) {
                        return { error: makeError(`Missing right operand after "${tok.text}"`, nextTok || tok) };
                    }
                    const right = parseExpr(prec + 1);
                    if (right.error) return right;
                    left = {
                        ast: combineGate(tok.type, left.ast, right.ast)
                    };
                    continue;
                }

                break;
            }
            return left;
        }

        function flattenGate(op, a, b) {
            const args = [];
            if (a.kind === 'gate' && a.op === op) args.push(...a.args);
            else args.push(a);
            if (b.kind === 'gate' && b.op === op) args.push(...b.args);
            else args.push(b);
            return { kind: 'gate', op, args };
        }

        function combineGate(op, a, b) {
            if (op === 'AND' || op === 'OR' || op === 'XOR') {
                return flattenGate(op, a, b);
            }
            return { kind: 'gate', op, args: [a, b] };
        }

        function parseUnary() {
            const tok = peek();
            if (!tok) {
                return { error: makeError('Unexpected end of expression', null) };
            }
            if (tok.type === 'PREFIX_NOT') {
                consume();
                const operand = parseUnary();
                if (operand.error) return operand;
                return { ast: { kind: 'gate', op: 'NOT', args: [operand.ast] } };
            }
            return parsePostfix();
        }

        function parsePostfix() {
            const prim = parsePrimary();
            if (prim.error) return prim;
            let node = prim.ast;
            while (peek() && peek().type === 'POSTFIX_NOT') {
                consume();
                node = { kind: 'gate', op: 'NOT', args: [node] };
            }
            return { ast: node };
        }

        function parsePrimary() {
            const tok = peek();
            if (!tok) {
                return { error: makeError('Expected variable, constant, or "("', null) };
            }
            if (tok.type === 'IDENT') {
                consume();
                return { ast: { kind: 'var', name: tok.text } };
            }
            if (tok.type === 'CONST') {
                consume();
                return { ast: { kind: 'const', value: tok.value } };
            }
            if (tok.type === 'LPAREN') {
                const openTok = consume();
                if (peek() && peek().type === 'RPAREN') {
                    return { error: makeError('Empty parentheses "()"', peek()) };
                }
                const inner = parseExpr(1);
                if (inner.error) return inner;
                const closeTok = peek();
                if (!closeTok || closeTok.type !== 'RPAREN') {
                    return { error: makeError('Missing closing parenthesis ")"', openTok) };
                }
                consume();
                return inner;
            }
            if (tok.type === 'POSTFIX_NOT') {
                return { error: makeError(`Unexpected postfix "${tok.text}" without operand`, tok) };
            }
            if (tok.type === 'RPAREN') {
                return { error: makeError('Unmatched closing parenthesis ")"', tok) };
            }
            return { error: makeError(`Missing left operand before "${tok.text}"`, tok) };
        }

        const parsed = parseExpr(1);
        if (parsed.error) {
            return { ok: false, ast: null, targetName, vars: [], error: parsed.error };
        }
        if (pos < tokens.length) {
            const extra = tokens[pos];
            const msg = extra.type === 'RPAREN'
                ? 'Unmatched closing parenthesis ")"'
                : `Unexpected token "${extra.text}"`;
            return {
                ok: false,
                ast: null,
                targetName,
                vars: [],
                error: makeError(msg, extra)
            };
        }

        const vars = collectAstVars(parsed.ast);
        return {
            ok: true,
            ast: parsed.ast,
            targetName,
            vars,
            error: null
        };
    }

    Object.assign(L, {
        NOTATION_STYLES,
        PRECEDENCE,
        buildOutputAst,
        countAstLiterals,
        collectAstVars,
        evaluateAst,
        formatAst,
        buildAstDom,
        formatLiteral,
        formatProductTerm,
        formatSumClause,
        formatSopTerms,
        formatPosClauses,
        parseExpression
    });

    if (typeof module !== 'undefined' && module.exports) {
        module.exports = L;
    }
})(typeof window !== 'undefined' ? window : globalThis);
