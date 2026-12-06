(function (root) {
    'use strict';
    const L = typeof module !== 'undefined' && module.exports
        ? require('./logic-model.js')
        : (root.LogicLab || (root.LogicLab = {}));

    const FULL_MASK = 0xFFFF;
    const VAR_MASKS = {
        A: 0xFF00,
        B: 0xF0F0,
        C: 0xCCCC,
        D: 0xAAAA
    };
    const VAR_SHIFTS = { A: 3, B: 2, C: 1, D: 0 };
    const POS_MASKS = [0xFF00, 0xF0F0, 0xCCCC, 0xAAAA];
    const POS_SHIFTS = [3, 2, 1, 0];

    function getInputShiftMap(doc) {
        const sortedInputs = [...(doc?.inputs || [])].sort(
            (a, b) => L.INPUT_NAMES.indexOf(a.name) - L.INPUT_NAMES.indexOf(b.name)
        );
        const allInABCD = sortedInputs.length <= 4 && sortedInputs.every(inp => inp.name in VAR_SHIFTS);
        const shiftById = new Map();
        const maskById = new Map();
        const shiftByName = new Map();
        sortedInputs.forEach((inp, idx) => {
            if (allInABCD) {
                const sh = VAR_SHIFTS[inp.name];
                shiftById.set(inp.id, sh);
                shiftByName.set(inp.name, sh);
                maskById.set(inp.id, VAR_MASKS[inp.name]);
            } else if (idx < 4) {
                const sh = POS_SHIFTS[idx];
                shiftById.set(inp.id, sh);
                shiftByName.set(inp.name, sh);
                maskById.set(inp.id, POS_MASKS[idx]);
            } else {
                shiftById.set(inp.id, null);
                shiftByName.set(inp.name, null);
                maskById.set(inp.id, inp.value ? FULL_MASK : 0);
            }
        });
        return { sortedInputs, allInABCD, shiftById, shiftByName, maskById };
    }

    function evalGateMask(type, masks) {
        switch (type) {
            case 'NOT':
                return (~masks[0]) & FULL_MASK;
            case 'BUF':
                return masks[0] & FULL_MASK;
            case 'AND':
                return masks.reduce((acc, m) => acc & m, FULL_MASK) & FULL_MASK;
            case 'NAND':
                return (~masks.reduce((acc, m) => acc & m, FULL_MASK)) & FULL_MASK;
            case 'OR':
                return masks.reduce((acc, m) => acc | m, 0) & FULL_MASK;
            case 'NOR':
                return (~masks.reduce((acc, m) => acc | m, 0)) & FULL_MASK;
            case 'XOR':
                return masks.reduce((acc, m) => acc ^ m, 0) & FULL_MASK;
            case 'XNOR':
                return (~masks.reduce((acc, m) => acc ^ m, 0)) & FULL_MASK;
            default:
                return 0;
        }
    }

    function evalGateLive(type, lives) {
        const b = lives.map(v => (v ? 1 : 0));
        switch (type) {
            case 'NOT':
                return b[0] ? 0 : 1;
            case 'BUF':
                return b[0] ? 1 : 0;
            case 'AND':
                return b.every(v => v === 1) ? 1 : 0;
            case 'NAND':
                return b.every(v => v === 1) ? 0 : 1;
            case 'OR':
                return b.some(v => v === 1) ? 1 : 0;
            case 'NOR':
                return b.some(v => v === 1) ? 0 : 1;
            case 'XOR':
                return b.reduce((acc, v) => acc ^ v, 0);
            case 'XNOR':
                return b.reduce((acc, v) => acc ^ v, 0) ? 0 : 1;
            default:
                return 0;
        }
    }

    function evalBlockOutputs(type, inMasks, inLives, gateObj, updateState = true) {
        const M = i => (inMasks[i] ?? 0) & FULL_MASK;
        const V = i => (inLives[i] ? 1 : 0);
        const pinMasks = {};
        const pinLives = {};

        switch (type) {
            case 'HA': {
                const A = M(0), B = M(1);
                const a = V(0), b = V(1);
                pinMasks.out = (A ^ B) & FULL_MASK;
                pinMasks.out1 = (A & B) & FULL_MASK;
                pinLives.out = a ^ b;
                pinLives.out1 = a & b;
                break;
            }
            case 'FA': {
                const A = M(0), B = M(1), Cin = M(2);
                const a = V(0), b = V(1), cin = V(2);
                pinMasks.out = (A ^ B ^ Cin) & FULL_MASK;
                pinMasks.out1 = ((A & B) | (Cin & (A ^ B))) & FULL_MASK;
                pinLives.out = a ^ b ^ cin;
                pinLives.out1 = (a & b) | (cin & (a ^ b));
                break;
            }
            case 'MUX2': {
                const D0 = M(0), D1 = M(1), S = M(2);
                const d0 = V(0), d1 = V(1), s = V(2);
                pinMasks.out = (((~S) & D0) | (S & D1)) & FULL_MASK;
                pinLives.out = s ? d1 : d0;
                break;
            }
            case 'MUX4': {
                const D0 = M(0), D1 = M(1), D2 = M(2), D3 = M(3), S1 = M(4), S0 = M(5);
                const d = [V(0), V(1), V(2), V(3)];
                const sel = (V(4) << 1) | V(5);
                pinMasks.out = (
                    ((~S1) & (~S0) & D0) |
                    ((~S1) & S0 & D1) |
                    (S1 & (~S0) & D2) |
                    (S1 & S0 & D3)
                ) & FULL_MASK;
                pinLives.out = d[sel];
                break;
            }
            case 'ENC42': {
                const D0 = M(0), D1 = M(1), D2 = M(2), D3 = M(3);
                const d0 = V(0), d1 = V(1), d2 = V(2), d3 = V(3);
                pinMasks.out = (D3 | D2) & FULL_MASK;
                pinMasks.out1 = (D3 | ((~D2) & D1)) & FULL_MASK;
                pinMasks.out2 = (D3 | D2 | D1 | D0) & FULL_MASK;
                pinLives.out = (d3 | d2) ? 1 : 0;
                pinLives.out1 = (d3 | ((!d2) & d1)) ? 1 : 0;
                pinLives.out2 = (d3 | d2 | d1 | d0) ? 1 : 0;
                break;
            }
            case 'DEC24': {
                const A1 = M(0), A0 = M(1);
                const a1 = V(0), a0 = V(1);
                pinMasks.out = ((~A1) & (~A0)) & FULL_MASK;
                pinMasks.out1 = ((~A1) & A0) & FULL_MASK;
                pinMasks.out2 = (A1 & (~A0)) & FULL_MASK;
                pinMasks.out3 = (A1 & A0) & FULL_MASK;
                pinLives.out = (!a1 && !a0) ? 1 : 0;
                pinLives.out1 = (!a1 && a0) ? 1 : 0;
                pinLives.out2 = (a1 && !a0) ? 1 : 0;
                pinLives.out3 = (a1 && a0) ? 1 : 0;
                break;
            }
            case 'COMP2': {
                const A = M(0), B = M(1);
                const a = V(0), b = V(1);
                pinMasks.out = (A & (~B)) & FULL_MASK;
                pinMasks.out1 = (~(A ^ B)) & FULL_MASK;
                pinMasks.out2 = ((~A) & B) & FULL_MASK;
                pinLives.out = (a > b) ? 1 : 0;
                pinLives.out1 = (a === b) ? 1 : 0;
                pinLives.out2 = (a < b) ? 1 : 0;
                break;
            }
            case 'SR_LATCH': {
                const S = M(0), R = M(1);
                const s = V(0), r = V(1);
                if (gateObj && !gateObj.state) {
                    gateObj.state = { q: 0, qBar: 1, invalid: false, mode: 'HOLD' };
                }
                const prevQ = gateObj?.state ? (gateObj.state.q ? 1 : 0) : 0;
                let q = prevQ;
                let qBar = gateObj?.state ? (gateObj.state.qBar ? 1 : 0) : 1;
                let invalid = false;
                let mode = 'HOLD';
                if (s === 1 && r === 0) {
                    q = 1; qBar = 0; mode = 'SET';
                } else if (s === 0 && r === 1) {
                    q = 0; qBar = 1; mode = 'RESET';
                } else if (s === 1 && r === 1) {
                    q = 0; qBar = 0; invalid = true; mode = 'INVALID';
                } else {
                    qBar = q ? 0 : 1;
                    mode = 'HOLD';
                }
                if (updateState && gateObj) {
                    gateObj.state = { q, qBar, invalid, mode };
                }
                const qMask = q ? FULL_MASK : 0;
                pinMasks.out = ((S | ((~R) & qMask)) & (~(S & R))) & FULL_MASK;
                pinMasks.out1 = ((~S) & (R | (~qMask))) & FULL_MASK;
                pinLives.out = q;
                pinLives.out1 = qBar;
                break;
            }
            case 'D_LATCH': {
                const D = M(0), EN = M(1);
                const d = V(0), en = V(1);
                if (gateObj && !gateObj.state) {
                    gateObj.state = { q: 0, qBar: 1, invalid: false, mode: 'LATCHED' };
                }
                const prevQ = gateObj?.state ? (gateObj.state.q ? 1 : 0) : 0;
                const q = en === 1 ? d : prevQ;
                const qBar = q ? 0 : 1;
                const mode = en === 1 ? 'TRANSPARENT' : 'LATCHED';
                if (updateState && gateObj) {
                    gateObj.state = { q, qBar, invalid: false, mode };
                }
                const qMask = q ? FULL_MASK : 0;
                const nextQMask = ((EN & D) | ((~EN) & qMask)) & FULL_MASK;
                pinMasks.out = nextQMask;
                pinMasks.out1 = (~nextQMask) & FULL_MASK;
                pinLives.out = q;
                pinLives.out1 = qBar;
                break;
            }
            case 'DEMUX4': {
                const D = M(0), S1 = M(1), S0 = M(2);
                const d = V(0), s1 = V(1), s0 = V(2);
                pinMasks.out  = (D & (~S1) & (~S0)) & FULL_MASK;
                pinMasks.out1 = (D & (~S1) & S0) & FULL_MASK;
                pinMasks.out2 = (D & S1 & (~S0)) & FULL_MASK;
                pinMasks.out3 = (D & S1 & S0) & FULL_MASK;
                pinLives.out  = (d && !s1 && !s0) ? 1 : 0;
                pinLives.out1 = (d && !s1 && s0) ? 1 : 0;
                pinLives.out2 = (d && s1 && !s0) ? 1 : 0;
                pinLives.out3 = (d && s1 && s0) ? 1 : 0;
                break;
            }
            case 'CLOCK': {
                if (gateObj && !gateObj.state) gateObj.state = { q: 0, ticks: 0 };
                const q = gateObj?.state?.q ? 1 : 0;
                pinMasks.out = q ? FULL_MASK : 0;
                pinLives.out = q;
                break;
            }
            case 'SR_FF': {
                const s = V(0), clk = V(1), r = V(2);
                if (gateObj && !gateObj.state) gateObj.state = { q: 0, qBar: 1, prevClk: null, invalid: false, mode: 'HOLD' };
                const st = gateObj?.state || { q: 0, qBar: 1, prevClk: null, invalid: false, mode: 'HOLD' };
                let q = st.q ? 1 : 0;
                let qBar = st.qBar ? 1 : 0;
                let invalid = Boolean(st.invalid);
                let mode = st.mode || 'HOLD';
                const rising = st.prevClk === 0 && clk === 1;
                if (updateState && rising) {
                    if (s === 1 && r === 0) { q = 1; qBar = 0; invalid = false; mode = 'SET'; }
                    else if (s === 0 && r === 1) { q = 0; qBar = 1; invalid = false; mode = 'RESET'; }
                    else if (s === 1 && r === 1) { q = 0; qBar = 0; invalid = true; mode = 'INVALID'; }
                    else { qBar = q ? 0 : 1; invalid = false; mode = 'HOLD'; }
                }
                if (updateState && gateObj) gateObj.state = { q, qBar, prevClk: clk, invalid, mode };
                pinMasks.out = q ? FULL_MASK : 0;
                pinMasks.out1 = qBar ? FULL_MASK : 0;
                pinLives.out = q;
                pinLives.out1 = qBar;
                break;
            }
            case 'D_FF': {
                const d = V(0), clk = V(1), clrN = V(2);
                if (gateObj && !gateObj.state) gateObj.state = { q: 0, qBar: 1, prevClk: null, invalid: false, mode: 'HOLD' };
                const st = gateObj?.state || { q: 0, qBar: 1, prevClk: null, mode: 'HOLD' };
                let q = st.q ? 1 : 0;
                let mode = st.mode || 'HOLD';
                const rising = st.prevClk === 0 && clk === 1;
                if (clrN === 0) {
                    q = 0; mode = 'CLEAR';
                } else if (updateState && rising) {
                    q = d; mode = d ? 'LATCH 1' : 'LATCH 0';
                } else if (mode === 'CLEAR') {
                    mode = 'HOLD';
                }
                const qBar = q ? 0 : 1;
                if (updateState && gateObj) gateObj.state = { q, qBar, prevClk: clk, invalid: false, mode };
                pinMasks.out = q ? FULL_MASK : 0;
                pinMasks.out1 = qBar ? FULL_MASK : 0;
                pinLives.out = q;
                pinLives.out1 = qBar;
                break;
            }
            case 'JK_FF': {
                const j = V(0), clk = V(1), k = V(2), clrN = V(3);
                if (gateObj && !gateObj.state) gateObj.state = { q: 0, qBar: 1, prevClk: null, invalid: false, mode: 'HOLD' };
                const st = gateObj?.state || { q: 0, qBar: 1, prevClk: null, mode: 'HOLD' };
                let q = st.q ? 1 : 0;
                let mode = st.mode || 'HOLD';
                const rising = st.prevClk === 0 && clk === 1;
                if (clrN === 0) {
                    q = 0; mode = 'CLEAR';
                } else if (updateState && rising) {
                    if (j === 1 && k === 0) { q = 1; mode = 'SET'; }
                    else if (j === 0 && k === 1) { q = 0; mode = 'RESET'; }
                    else if (j === 1 && k === 1) { q = q ? 0 : 1; mode = 'TOGGLE'; }
                    else { mode = 'HOLD'; }
                } else if (mode === 'CLEAR') {
                    mode = 'HOLD';
                }
                const qBar = q ? 0 : 1;
                if (updateState && gateObj) gateObj.state = { q, qBar, prevClk: clk, invalid: false, mode };
                pinMasks.out = q ? FULL_MASK : 0;
                pinMasks.out1 = qBar ? FULL_MASK : 0;
                pinLives.out = q;
                pinLives.out1 = qBar;
                break;
            }
            case 'T_FF': {
                const t = V(0), clk = V(1), clrN = V(2);
                if (gateObj && !gateObj.state) gateObj.state = { q: 0, qBar: 1, prevClk: null, invalid: false, mode: 'HOLD' };
                const st = gateObj?.state || { q: 0, qBar: 1, prevClk: null, mode: 'HOLD' };
                let q = st.q ? 1 : 0;
                let mode = st.mode || 'HOLD';
                const rising = st.prevClk === 0 && clk === 1;
                if (clrN === 0) {
                    q = 0; mode = 'CLEAR';
                } else if (updateState && rising) {
                    if (t === 1) { q = q ? 0 : 1; mode = 'TOGGLE'; }
                    else { mode = 'HOLD'; }
                } else if (mode === 'CLEAR') {
                    mode = 'HOLD';
                }
                const qBar = q ? 0 : 1;
                if (updateState && gateObj) gateObj.state = { q, qBar, prevClk: clk, invalid: false, mode };
                pinMasks.out = q ? FULL_MASK : 0;
                pinMasks.out1 = qBar ? FULL_MASK : 0;
                pinLives.out = q;
                pinLives.out1 = qBar;
                break;
            }
            case 'CNT4': {
                const clk = V(0), en = V(1), up = V(2), clrN = V(3);
                if (gateObj && !gateObj.state) gateObj.state = { count: 0, prevClk: null, mode: 'HOLD' };
                const st = gateObj?.state || { count: 0, prevClk: null, mode: 'HOLD' };
                let count = (Number(st.count) || 0) & 0x0f;
                let mode = st.mode || 'HOLD';
                const rising = st.prevClk === 0 && clk === 1;
                if (clrN === 0) {
                    count = 0; mode = 'CLEAR';
                } else if (updateState && rising && en === 1) {
                    count = up === 1 ? ((count + 1) & 0x0f) : ((count - 1) & 0x0f);
                    mode = up === 1 ? 'COUNT UP' : 'COUNT DN';
                } else if (mode === 'CLEAR') {
                    mode = 'HOLD';
                }
                const b0 = count & 1, b1 = (count >> 1) & 1, b2 = (count >> 2) & 1, b3 = (count >> 3) & 1;
                const rco = en === 1 && ((up === 1 && count === 15) || (up === 0 && count === 0)) ? 1 : 0;
                if (updateState && gateObj) gateObj.state = { count, prevClk: clk, mode, rco };
                pinLives.out = b0; pinLives.out1 = b1; pinLives.out2 = b2; pinLives.out3 = b3; pinLives.out4 = rco;
                pinMasks.out = b0 ? FULL_MASK : 0; pinMasks.out1 = b1 ? FULL_MASK : 0;
                pinMasks.out2 = b2 ? FULL_MASK : 0; pinMasks.out3 = b3 ? FULL_MASK : 0; pinMasks.out4 = rco ? FULL_MASK : 0;
                break;
            }
            case 'REG4': {
                const d0 = V(0), d1 = V(1), d2 = V(2), d3 = V(3), clk = V(4), ld = V(5), clrN = V(6);
                if (gateObj && !gateObj.state) gateObj.state = { bits: [0, 0, 0, 0], prevClk: null, mode: 'HOLD' };
                const st = gateObj?.state || { bits: [0, 0, 0, 0], prevClk: null, mode: 'HOLD' };
                let bits = Array.isArray(st.bits) ? st.bits.slice(0, 4) : [0, 0, 0, 0];
                let mode = st.mode || 'HOLD';
                const rising = st.prevClk === 0 && clk === 1;
                if (clrN === 0) {
                    bits = [0, 0, 0, 0]; mode = 'CLEAR';
                } else if (updateState && rising && ld === 1) {
                    bits = [d0, d1, d2, d3]; mode = 'LOADED';
                } else if (mode === 'CLEAR') {
                    mode = 'HOLD';
                }
                if (updateState && gateObj) gateObj.state = { bits, prevClk: clk, mode };
                pinLives.out = bits[0]; pinLives.out1 = bits[1]; pinLives.out2 = bits[2]; pinLives.out3 = bits[3];
                pinMasks.out = bits[0] ? FULL_MASK : 0; pinMasks.out1 = bits[1] ? FULL_MASK : 0;
                pinMasks.out2 = bits[2] ? FULL_MASK : 0; pinMasks.out3 = bits[3] ? FULL_MASK : 0;
                break;
            }
            case 'SREG4': {
                const si = V(0), clk = V(1), clrN = V(2);
                if (gateObj && !gateObj.state) gateObj.state = { bits: [0, 0, 0, 0], prevClk: null, mode: 'HOLD' };
                const st = gateObj?.state || { bits: [0, 0, 0, 0], prevClk: null, mode: 'HOLD' };
                let bits = Array.isArray(st.bits) ? st.bits.slice(0, 4) : [0, 0, 0, 0];
                let mode = st.mode || 'HOLD';
                const rising = st.prevClk === 0 && clk === 1;
                if (clrN === 0) {
                    bits = [0, 0, 0, 0]; mode = 'CLEAR';
                } else if (updateState && rising) {
                    bits = [si, bits[0], bits[1], bits[2]];
                    mode = 'SHIFT';
                }
                if (updateState && gateObj) gateObj.state = { bits, prevClk: clk, mode };
                pinLives.out = bits[0]; pinLives.out1 = bits[1]; pinLives.out2 = bits[2]; pinLives.out3 = bits[3];
                pinMasks.out = bits[0] ? FULL_MASK : 0; pinMasks.out1 = bits[1] ? FULL_MASK : 0;
                pinMasks.out2 = bits[2] ? FULL_MASK : 0; pinMasks.out3 = bits[3] ? FULL_MASK : 0;
                break;
            }
            case 'SISO4': {
                const si = V(0), clk = V(1), clrN = V(2);
                if (gateObj && !gateObj.state) gateObj.state = { bits: [0, 0, 0, 0], prevClk: null, mode: 'HOLD' };
                const st = gateObj?.state || { bits: [0, 0, 0, 0], prevClk: null, mode: 'HOLD' };
                let bits = Array.isArray(st.bits) ? st.bits.slice(0, 4) : [0, 0, 0, 0];
                let mode = st.mode || 'HOLD';
                const rising = st.prevClk === 0 && clk === 1;
                if (clrN === 0) {
                    bits = [0, 0, 0, 0]; mode = 'CLEAR';
                } else if (updateState && rising) {
                    bits = [si, bits[0], bits[1], bits[2]];
                    mode = 'SHIFT';
                }
                if (updateState && gateObj) gateObj.state = { bits, prevClk: clk, mode };
                pinLives.out = bits[3];
                pinMasks.out = bits[3] ? FULL_MASK : 0;
                break;
            }
            case 'PISO4': {
                const d0 = V(0), d1 = V(1), d2 = V(2), d3 = V(3), shLdN = V(4), clk = V(5);
                if (gateObj && !gateObj.state) gateObj.state = { bits: [0, 0, 0, 0], prevClk: null, mode: 'HOLD' };
                const st = gateObj?.state || { bits: [0, 0, 0, 0], prevClk: null, mode: 'HOLD' };
                let bits = Array.isArray(st.bits) ? st.bits.slice(0, 4) : [0, 0, 0, 0];
                let mode = st.mode || 'HOLD';
                const rising = st.prevClk === 0 && clk === 1;
                if (shLdN === 0) {
                    bits = [d0, d1, d2, d3]; mode = 'LOAD';
                } else if (updateState && rising) {
                    bits = [0, bits[0], bits[1], bits[2]];
                    mode = 'SHIFT';
                }
                if (updateState && gateObj) gateObj.state = { bits, prevClk: clk, mode };
                pinLives.out = bits[3];
                pinMasks.out = bits[3] ? FULL_MASK : 0;
                break;
            }
            case 'USR4': {
                const d0 = V(0), d1 = V(1), d2 = V(2), d3 = V(3);
                const sr = V(4), sl = V(5), clk = V(6), clrN = V(7), s1 = V(8), s0 = V(9);
                if (gateObj && !gateObj.state) gateObj.state = { bits: [0, 0, 0, 0], prevClk: null, mode: 'HOLD' };
                const st = gateObj?.state || { bits: [0, 0, 0, 0], prevClk: null, mode: 'HOLD' };
                let bits = Array.isArray(st.bits) ? st.bits.slice(0, 4) : [0, 0, 0, 0];
                let mode = st.mode || 'HOLD';
                const rising = st.prevClk === 0 && clk === 1;
                if (clrN === 0) {
                    bits = [0, 0, 0, 0]; mode = 'CLEAR';
                } else if (updateState && rising) {
                    const sel = (s1 << 1) | s0;
                    if (sel === 1) { bits = [sr, bits[0], bits[1], bits[2]]; mode = 'SH-R'; }
                    else if (sel === 2) { bits = [bits[1], bits[2], bits[3], sl]; mode = 'SH-L'; }
                    else if (sel === 3) { bits = [d0, d1, d2, d3]; mode = 'LOAD'; }
                    else { mode = 'HOLD'; }
                }
                if (updateState && gateObj) gateObj.state = { bits, prevClk: clk, mode };
                pinLives.out = bits[0]; pinLives.out1 = bits[1]; pinLives.out2 = bits[2]; pinLives.out3 = bits[3];
                pinMasks.out = bits[0] ? FULL_MASK : 0; pinMasks.out1 = bits[1] ? FULL_MASK : 0;
                pinMasks.out2 = bits[2] ? FULL_MASK : 0; pinMasks.out3 = bits[3] ? FULL_MASK : 0;
                break;
            }
            case 'RING4': {
                const clk = V(0), clrN = V(1);
                if (gateObj && !gateObj.state) gateObj.state = { bits: [1, 0, 0, 0], prevClk: null, mode: 'RING' };
                const st = gateObj?.state || { bits: [1, 0, 0, 0], prevClk: null, mode: 'RING' };
                let bits = Array.isArray(st.bits) ? st.bits.slice(0, 4) : [1, 0, 0, 0];
                let mode = st.mode || 'RING';
                const rising = st.prevClk === 0 && clk === 1;
                if (clrN === 0) {
                    bits = [1, 0, 0, 0]; mode = 'INIT';
                } else if (updateState && rising) {
                    bits = [bits[3], bits[0], bits[1], bits[2]];
                    mode = 'RING';
                }
                if (updateState && gateObj) gateObj.state = { bits, prevClk: clk, mode };
                pinLives.out = bits[0]; pinLives.out1 = bits[1]; pinLives.out2 = bits[2]; pinLives.out3 = bits[3];
                pinMasks.out = bits[0] ? FULL_MASK : 0; pinMasks.out1 = bits[1] ? FULL_MASK : 0;
                pinMasks.out2 = bits[2] ? FULL_MASK : 0; pinMasks.out3 = bits[3] ? FULL_MASK : 0;
                break;
            }
            case 'JOHN4': {
                const clk = V(0), clrN = V(1);
                if (gateObj && !gateObj.state) gateObj.state = { bits: [0, 0, 0, 0], prevClk: null, mode: 'HOLD' };
                const st = gateObj?.state || { bits: [0, 0, 0, 0], prevClk: null, mode: 'HOLD' };
                let bits = Array.isArray(st.bits) ? st.bits.slice(0, 4) : [0, 0, 0, 0];
                let mode = st.mode || 'HOLD';
                const rising = st.prevClk === 0 && clk === 1;
                if (clrN === 0) {
                    bits = [0, 0, 0, 0]; mode = 'CLEAR';
                } else if (updateState && rising) {
                    bits = [bits[3] ? 0 : 1, bits[0], bits[1], bits[2]];
                    mode = 'TWIST';
                }
                if (updateState && gateObj) gateObj.state = { bits, prevClk: clk, mode };
                pinLives.out = bits[0]; pinLives.out1 = bits[1]; pinLives.out2 = bits[2]; pinLives.out3 = bits[3];
                pinMasks.out = bits[0] ? FULL_MASK : 0; pinMasks.out1 = bits[1] ? FULL_MASK : 0;
                pinMasks.out2 = bits[2] ? FULL_MASK : 0; pinMasks.out3 = bits[3] ? FULL_MASK : 0;
                break;
            }
            case 'BCD_CNT': {
                const clk = V(0), en = V(1), clrN = V(2);
                if (gateObj && !gateObj.state) gateObj.state = { count: 0, prevClk: null, mode: 'HOLD' };
                const st = gateObj?.state || { count: 0, prevClk: null, mode: 'HOLD' };
                let count = Math.max(0, Math.min(9, Number(st.count) || 0));
                let mode = st.mode || 'HOLD';
                const rising = st.prevClk === 0 && clk === 1;
                if (clrN === 0) {
                    count = 0; mode = 'CLEAR';
                } else if (updateState && rising && en === 1) {
                    count = (count + 1) % 10;
                    mode = 'BCD';
                } else if (mode === 'CLEAR') {
                    mode = 'HOLD';
                }
                const b0 = count & 1, b1 = (count >> 1) & 1, b2 = (count >> 2) & 1, b3 = (count >> 3) & 1;
                const rco = (en === 1 && count === 9) ? 1 : 0;
                if (updateState && gateObj) gateObj.state = { count, prevClk: clk, mode, rco };
                pinLives.out = b0; pinLives.out1 = b1; pinLives.out2 = b2; pinLives.out3 = b3; pinLives.out4 = rco;
                pinMasks.out = b0 ? FULL_MASK : 0; pinMasks.out1 = b1 ? FULL_MASK : 0;
                pinMasks.out2 = b2 ? FULL_MASK : 0; pinMasks.out3 = b3 ? FULL_MASK : 0; pinMasks.out4 = rco ? FULL_MASK : 0;
                break;
            }
            case 'TIMER555': {
                const trigN = V(0), thres = V(1), rstN = V(2);
                if (gateObj && !gateObj.state) gateObj.state = { q: 0, mode: 'ASTABLE', ticks: 0 };
                const st = gateObj?.state || { q: 0, mode: 'ASTABLE', ticks: 0 };
                let q = st.q ? 1 : 0;
                let mode = st.mode || 'ASTABLE';
                if (rstN === 0) {
                    q = 0; mode = 'RESET';
                } else if (trigN === 0) {
                    q = 1; mode = 'TRIG';
                } else if (thres === 1) {
                    q = 0; mode = 'THRES';
                } else if (mode === 'RESET') {
                    mode = 'ASTABLE';
                }
                if (updateState && gateObj) gateObj.state = { ...st, q, mode };
                const dis = q ? 1 : 0;
                pinLives.out = q; pinLives.out1 = dis;
                pinMasks.out = q ? FULL_MASK : 0; pinMasks.out1 = dis ? FULL_MASK : 0;
                break;
            }
        }
        return { pinMasks, pinLives };
    }

    function getSourcePinMask(srcNode, pinName = 'out') {
        if (!srcNode) return 0;
        if (srcNode.pinMasks && pinName in srcNode.pinMasks) return srcNode.pinMasks[pinName];
        return srcNode.mask ?? 0;
    }

    function getSourcePinLive(srcNode, pinName = 'out') {
        if (!srcNode) return null;
        if (srcNode.pinLives && pinName in srcNode.pinLives) return srcNode.pinLives[pinName];
        return srcNode.live ?? null;
    }

    function activeRow16(doc) {
        const { shiftById } = getInputShiftMap(doc);
        let row = 0;
        for (const inp of doc.inputs) {
            if (inp.value) {
                const shift = shiftById.get(inp.id);
                if (shift !== undefined && shift !== null) row |= (1 << shift);
            }
        }
        return row;
    }

    function getStatefulSeedOutputs(gateObj) {
        const type = gateObj?.type;
        const st = gateObj?.state;
        const pinLives = {};
        const pinMasks = {};
        const setPin = (k, bit) => {
            const v = bit ? 1 : 0;
            pinLives[k] = v;
            pinMasks[k] = v ? FULL_MASK : 0;
        };

        switch (type) {
            case 'SR_LATCH':
            case 'D_LATCH':
            case 'SR_FF':
            case 'D_FF':
            case 'JK_FF':
            case 'T_FF': {
                const q = st?.q ? 1 : 0;
                const qBar = st && st.qBar !== undefined ? (st.qBar ? 1 : 0) : (q ? 0 : 1);
                setPin('out', q);
                setPin('out1', qBar);
                break;
            }
            case 'CNT4':
            case 'BCD_CNT': {
                const count = st ? (Number(st.count) || 0) : 0;
                setPin('out', count & 1);
                setPin('out1', (count >> 1) & 1);
                setPin('out2', (count >> 2) & 1);
                setPin('out3', (count >> 3) & 1);
                setPin('out4', st?.rco ? 1 : 0);
                break;
            }
            case 'REG4':
            case 'SREG4':
            case 'USR4':
            case 'RING4':
            case 'JOHN4': {
                const def = type === 'RING4' ? [1, 0, 0, 0] : [0, 0, 0, 0];
                const bits = Array.isArray(st?.bits) ? st.bits : def;
                setPin('out', bits[0]);
                setPin('out1', bits[1]);
                setPin('out2', bits[2]);
                setPin('out3', bits[3]);
                break;
            }
            case 'SISO4':
            case 'PISO4': {
                const bits = Array.isArray(st?.bits) ? st.bits : [0, 0, 0, 0];
                setPin('out', bits[3]);
                break;
            }
            case 'TIMER555': {
                const q = st?.q ? 1 : 0;
                setPin('out', q);
                setPin('out1', q);
                break;
            }
            case 'CLOCK': {
                const q = st?.q ? 1 : 0;
                setPin('out', q);
                break;
            }
            default: {
                setPin('out', 0);
                break;
            }
        }
        return { pinMasks, pinLives };
    }

    function nodeOutputsEqual(a, b) {
        if (!a || !b) return false;
        if (a.valid !== b.valid || a.floating !== b.floating || a.loop !== b.loop) return false;
        if (a.live !== b.live) return false;
        const aPins = a.pinLives || {};
        const bPins = b.pinLives || {};
        const keys = new Set([...Object.keys(aPins), ...Object.keys(bPins)]);
        for (const k of keys) {
            if ((aPins[k] ?? null) !== (bPins[k] ?? null)) return false;
        }
        return true;
    }

    function evaluateCircuit(doc, opts = {}) {
        const updateStateful = opts.updateStateful !== false;
        const { maskById } = getInputShiftMap(doc);
        const allIds = [];
        const nodeKindById = new Map();
        const nodeObjById = new Map();
        const clockedIds = new Set();

        for (const n of doc.inputs) { allIds.push(n.id); nodeKindById.set(n.id, 'input'); nodeObjById.set(n.id, n); }
        for (const n of doc.consts) { allIds.push(n.id); nodeKindById.set(n.id, 'const'); nodeObjById.set(n.id, n); }
        for (const n of doc.gates) {
            allIds.push(n.id);
            nodeKindById.set(n.id, 'gate');
            nodeObjById.set(n.id, n);
            if (L.BLOCK_SPECS && L.BLOCK_SPECS[n.type]?.clocked) {
                clockedIds.add(n.id);
            }
        }
        for (const n of doc.outputs) { allIds.push(n.id); nodeKindById.set(n.id, 'output'); nodeObjById.set(n.id, n); }

        const combIds = allIds.filter(id => !clockedIds.has(id));
        const outgoing = new Map(combIds.map(id => [id, []]));
        const incomingByPin = new Map();
        const inDegree = new Map(combIds.map(id => [id, 0]));

        for (const w of doc.wires) {
            const u = w.from?.nodeId;
            const v = w.to?.nodeId;
            if (!nodeKindById.has(u) || !nodeKindById.has(v)) continue;
            incomingByPin.set(L.pinKey(v, w.to.pin), w);
            // Clocked sequential blocks break combinational cycles at their register boundary:
            // their pre-edge outputs come from stored state, not combinationally from their inputs.
            if (!clockedIds.has(u) && !clockedIds.has(v)) {
                outgoing.get(u).push({ toId: v, wire: w });
                inDegree.set(v, (inDegree.get(v) || 0) + 1);
            }
        }

        // Kahn's topological sort over combinational & unclocked nodes
        const queue = [];
        for (const id of combIds) {
            if (inDegree.get(id) === 0) queue.push(id);
        }

        const combOrder = [];
        for (let i = 0; i < queue.length; i++) {
            const u = queue[i];
            combOrder.push(u);
            for (const edge of outgoing.get(u)) {
                const nextDeg = inDegree.get(edge.toId) - 1;
                inDegree.set(edge.toId, nextDeg);
                if (nextDeg === 0) queue.push(edge.toId);
            }
        }

        const visited = new Set(combOrder);
        const loopNodeIds = new Set(combIds.filter(id => !visited.has(id)));
        let hasLoop = loopNodeIds.size > 0;
        let hasFeedback = false;

        const row16 = activeRow16(doc);
        const nodes = new Map();
        const wires = new Map();

        // Pre-seed clocked sequential blocks from their true stored state before combinational settle
        for (const id of clockedIds) {
            const g = nodeObjById.get(id);
            const { pinMasks, pinLives } = getStatefulSeedOutputs(g);
            nodes.set(id, {
                id,
                kind: 'gate',
                valid: true,
                floating: false,
                loop: false,
                mask: pinMasks.out ?? 0,
                live: pinLives.out ?? 0,
                pinMasks,
                pinLives,
                state: g.state ? { ...g.state } : null,
                depth: 0
            });
        }

        // Initialize combinational loop nodes
        for (const id of loopNodeIds) {
            nodes.set(id, {
                id,
                kind: nodeKindById.get(id),
                valid: false,
                floating: false,
                loop: true,
                mask: 0,
                live: null,
                depth: 0
            });
        }

        function computeNodeResult(id, allowFeedback = false) {
            const kind = nodeKindById.get(id);
            const obj = nodeObjById.get(id);

            if (kind === 'input') {
                const mask = maskById.get(id) ?? (VAR_MASKS[obj.name] ?? (obj.value ? FULL_MASK : 0));
                return {
                    id,
                    kind,
                    valid: true,
                    floating: false,
                    loop: false,
                    mask,
                    live: obj.value ? 1 : 0,
                    depth: 0
                };
            }
            if (kind === 'const') {
                const mask = obj.value ? FULL_MASK : 0;
                return {
                    id,
                    kind,
                    valid: true,
                    floating: false,
                    loop: false,
                    mask,
                    live: obj.value ? 1 : 0,
                    depth: 0
                };
            }
            if (kind === 'gate') {
                const fanIn = L.normalizeFanIn(obj.type, obj.fanIn);
                const spec = L.BLOCK_SPECS && L.BLOCK_SPECS[obj.type];
                const inMasks = [];
                const inLives = [];
                let floating = false;
                let loopTainted = false;
                let maxParentDepth = 0;

                for (let idx = 0; idx < fanIn; idx++) {
                    const inpSpec = spec && spec.inputs ? spec.inputs[idx] : null;
                    const w = incomingByPin.get(L.pinKey(id, `in${idx}`));
                    if (!w) {
                        if (inpSpec && inpSpec.optional) {
                            const dv = inpSpec.defaultVal ? 1 : 0;
                            inMasks.push(dv ? FULL_MASK : 0);
                            inLives.push(dv);
                            continue;
                        }
                        floating = true;
                        continue;
                    }
                    const src = nodes.get(w.from.nodeId);
                    if (!src || (src.loop && !allowFeedback)) {
                        loopTainted = true;
                    } else if (!src.valid) {
                        floating = true;
                    } else {
                        inMasks.push(getSourcePinMask(src, w.from.pin));
                        inLives.push(getSourcePinLive(src, w.from.pin));
                        if (src.depth > maxParentDepth) maxParentDepth = src.depth;
                    }
                }

                if (loopTainted) {
                    return {
                        id,
                        kind,
                        valid: false,
                        floating: false,
                        loop: true,
                        mask: 0,
                        live: null,
                        depth: maxParentDepth + 1
                    };
                }
                if (floating || inMasks.length < fanIn) {
                    return {
                        id,
                        kind,
                        valid: false,
                        floating: true,
                        loop: false,
                        mask: 0,
                        live: null,
                        depth: maxParentDepth + 1
                    };
                }
                if (spec) {
                    const { pinMasks, pinLives } = evalBlockOutputs(obj.type, inMasks, inLives, obj, updateStateful);
                    return {
                        id,
                        kind,
                        valid: true,
                        floating: false,
                        loop: false,
                        mask: pinMasks.out ?? 0,
                        live: pinLives.out ?? 0,
                        pinMasks,
                        pinLives,
                        inputValues: inLives.slice(),
                        state: obj.state ? { ...obj.state } : null,
                        depth: maxParentDepth + 1
                    };
                }
                const mask = evalGateMask(obj.type, inMasks);
                const live = evalGateLive(obj.type, inLives);
                if (updateStateful) obj._lastLive = live;
                return {
                    id,
                    kind,
                    valid: true,
                    floating: false,
                    loop: false,
                    mask,
                    live,
                    pinMasks: { out: mask },
                    pinLives: { out: live },
                    depth: maxParentDepth + 1
                };
            }
            if (kind === 'output') {
                const w = incomingByPin.get(L.pinKey(id, 'in0'));
                if (!w) {
                    return {
                        id,
                        kind,
                        valid: false,
                        floating: true,
                        loop: false,
                        mask: 0,
                        live: null,
                        depth: 0
                    };
                }
                const src = nodes.get(w.from.nodeId);
                if (!src || (src.loop && !allowFeedback)) {
                    return {
                        id,
                        kind,
                        valid: false,
                        floating: false,
                        loop: true,
                        mask: 0,
                        live: null,
                        depth: 0
                    };
                }
                if (!src.valid) {
                    return {
                        id,
                        kind,
                        valid: false,
                        floating: true,
                        loop: false,
                        mask: 0,
                        live: null,
                        depth: src.depth
                    };
                }
                const outMask = getSourcePinMask(src, w.from.pin);
                const outLive = getSourcePinLive(src, w.from.pin);
                return {
                    id,
                    kind,
                    valid: true,
                    floating: false,
                    loop: false,
                    mask: outMask,
                    live: outLive,
                    depth: src.depth
                };
            }
            return null;
        }

        function evalSingleNode(id, allowFeedback = false) {
            const res = computeNodeResult(id, allowFeedback);
            if (res) nodes.set(id, res);
        }

        function evalCombinationalPass() {
            // Evaluate acyclic combinational nodes in topological order
            for (const id of combOrder) {
                evalSingleNode(id, false);
            }

            // Iterative sequential relaxation for genuine unclocked feedback loops (e.g. cross-coupled NOR/NAND SR latches)
            hasLoop = loopNodeIds.size > 0;
            hasFeedback = false;
            if (loopNodeIds.size > 0) {
                const loopGates = [...loopNodeIds].filter(id => nodeKindById.get(id) === 'gate');
                const loopOutputs = [...loopNodeIds].filter(id => nodeKindById.get(id) === 'output');
                const hasStatefulInLoop = loopGates.some(id => Boolean(L.BLOCK_SPECS?.[nodeObjById.get(id).type]?.stateful));
                if (loopGates.length >= 2 || (loopGates.length >= 1 && hasStatefulInLoop)) {
                    loopGates.forEach((id, idx) => {
                        const g = nodeObjById.get(id);
                        const spec = L.BLOCK_SPECS?.[g.type];
                        if (spec && spec.stateful) {
                            const { pinMasks, pinLives } = getStatefulSeedOutputs(g);
                            nodes.set(id, {
                                id,
                                kind: 'gate',
                                valid: true,
                                floating: false,
                                loop: false,
                                feedback: true,
                                mask: pinMasks.out ?? 0,
                                live: pinLives.out ?? 0,
                                pinMasks,
                                pinLives,
                                state: g.state ? { ...g.state } : null,
                                depth: 1
                            });
                        } else {
                            const seed = g._lastLive !== undefined ? g._lastLive : (idx % 2);
                            const seedMask = seed ? FULL_MASK : 0;
                            nodes.set(id, {
                                id,
                                kind: 'gate',
                                valid: true,
                                floating: false,
                                loop: false,
                                feedback: true,
                                mask: seedMask,
                                live: seed,
                                pinMasks: { out: seedMask },
                                pinLives: { out: seed },
                                depth: 1
                            });
                        }
                    });

                    let converged = false;
                    let anyFloatingInLoop = false;
                    for (let iter = 0; iter < 16; iter++) {
                        let changed = false;
                        anyFloatingInLoop = false;
                        for (const id of loopGates) {
                            const prevNode = nodes.get(id);
                            evalSingleNode(id, true);
                            const curr = nodes.get(id);
                            if (!curr.valid || curr.floating) {
                                anyFloatingInLoop = true;
                                break;
                            }
                            curr.feedback = true;
                            if (!nodeOutputsEqual(prevNode, curr)) changed = true;
                        }
                        if (anyFloatingInLoop) break;
                        if (!changed) {
                            converged = true;
                            break;
                        }
                    }

                    if (converged && !anyFloatingInLoop) {
                        hasLoop = false;
                        hasFeedback = true;
                        for (const id of loopOutputs) {
                            evalSingleNode(id, true);
                        }
                    } else {
                        for (const id of loopNodeIds) {
                            nodes.set(id, {
                                id,
                                kind: nodeKindById.get(id),
                                valid: false,
                                floating: anyFloatingInLoop,
                                loop: !anyFloatingInLoop,
                                mask: 0,
                                live: null,
                                depth: 0
                            });
                        }
                    }
                }
            }
        }

        // Phase A: Pre-edge combinational settle using stored clocked states
        evalCombinationalPass();

        // Phase B: Synchronous master-slave clocked commit (simultaneous sampling prevents shoot-through,
        // while up to 16 passes allow deep asynchronous ripple-clock cascades like 8-bit/16-bit FF counters)
        if (clockedIds.size > 0) {
            const clkPinIdxByType = {
                SR_FF: 1, D_FF: 1, JK_FF: 1, T_FF: 1,
                CNT4: 0, BCD_CNT: 0, RING4: 0, JOHN4: 0,
                REG4: 4, SREG4: 1, SISO4: 1, PISO4: 5, USR4: 6
            };
            for (let pass = 0; pass < 16; pass++) {
                const nextClocked = new Map();
                const clearedThisPass = [];
                for (const id of clockedIds) {
                    const res = computeNodeResult(id, false);
                    nextClocked.set(id, res);
                    if (res && res.state && (res.state.mode === 'CLEAR' || res.state.mode === 'INIT')) {
                        clearedThisPass.push(id);
                    }
                }
                let clockedChanged = false;
                for (const [id, nextNode] of nextClocked.entries()) {
                    if (!nodeOutputsEqual(nodes.get(id), nextNode)) {
                        clockedChanged = true;
                    }
                    nodes.set(id, nextNode);
                }
                if (!clockedChanged) break;
                evalCombinationalPass();
                // Resync prevClk on blocks asynchronously cleared during this pass so an upstream FF
                // clearing on the exact same CLR' pulse (Q': 0->1) never false-clocks a downstream FF!
                if (updateStateful && clearedThisPass.length > 0) {
                    for (const id of clearedThisPass) {
                        const gObj = nodeObjById.get(id);
                        const cIdx = gObj ? clkPinIdxByType[gObj.type] : undefined;
                        if (gObj && gObj.state && cIdx !== undefined) {
                            const wClk = incomingByPin.get(L.pinKey(id, `in${cIdx}`));
                            const src = wClk ? nodes.get(wClk.from.nodeId) : null;
                            if (src && src.valid) {
                                gObj.state.prevClk = getSourcePinLive(src, wClk.from.pin) ? 1 : 0;
                            }
                        }
                    }
                }
            }
        }

        const order = [...combOrder, ...clockedIds];

        // Populate wire live state
        for (const w of doc.wires) {
            const src = nodes.get(w.from?.nodeId);
            const dst = nodes.get(w.to?.nodeId);
            const inLoop = Boolean((src && src.loop) || (dst && dst.loop));
            const pinLive = src && src.valid && !inLoop ? getSourcePinLive(src, w.from.pin) : null;
            const pinMask = src && src.valid ? getSourcePinMask(src, w.from.pin) : 0;
            wires.set(w.id, {
                id: w.id,
                valid: Boolean(src && src.valid && !inLoop),
                loop: inLoop,
                floating: Boolean(!inLoop && (!src || !src.valid)),
                live: pinLive,
                mask: pinMask
            });
        }

        // Compute circuit cost metrics
        let maxDepth = 0;
        let transistors = 0;
        let hasSequential = hasFeedback;
        for (const g of doc.gates) {
            const n = nodes.get(g.id);
            if (n && n.depth > maxDepth) maxDepth = n.depth;
            const fn = L.CMOS_TRANSISTORS[g.type];
            transistors += fn ? fn(L.normalizeFanIn(g.type, g.fanIn)) : 4;
            if (L.BLOCK_SPECS && L.BLOCK_SPECS[g.type]?.stateful) hasSequential = true;
        }

        return {
            hasLoop,
            hasFeedback,
            hasSequential,
            loopNodeIds,
            order,
            row16,
            nodes,
            wires,
            stats: {
                gates: doc.gates.length,
                inputs: doc.inputs.length,
                outputs: doc.outputs.length,
                wires: doc.wires.length,
                depth: maxDepth,
                transistors
            }
        };
    }

    function extractTruthTable(doc, evaluation = evaluateCircuit(doc)) {
        const { sortedInputs, shiftByName } = getInputShiftMap(doc);
        const sortedOutputs = [...doc.outputs].sort(
            (a, b) => L.OUTPUT_NAMES.indexOf(a.name) - L.OUTPUT_NAMES.indexOf(b.name)
        );
        const vars = sortedInputs.map(i => i.name);
        const k = vars.length;
        const maxVars = Math.min(k, 6);
        const rowCount = 1 << maxVars;
        const rows = [];

        const useDirectEval = k > 4;

        const outputSummaries = new Map();
        for (const out of sortedOutputs) {
            const n = evaluation.nodes.get(out.id);
            outputSummaries.set(out.name, {
                id: out.id,
                name: out.name,
                valid: Boolean(n && n.valid),
                loop: Boolean(n && n.loop),
                floating: Boolean(!n || n.floating),
                mask16: n && n.valid ? n.mask : 0,
                minterms: [],
                maxterms: []
            });
        }

        const savedValues = sortedInputs.map(inp => inp.value);

        for (let idx = 0; idx < rowCount; idx++) {
            const inputBits = [];
            let r16 = 0;
            let isActive = true;

            for (let j = 0; j < k; j++) {
                const bit = j < maxVars ? ((idx >> (maxVars - 1 - j)) & 1) : (sortedInputs[j].value ? 1 : 0);
                inputBits.push(bit);
                const shift = shiftByName.get(vars[j]);
                if (bit && shift !== undefined && shift !== null) r16 |= (1 << shift);
                if ((savedValues[j] ? 1 : 0) !== bit) isActive = false;
            }

            let rowEval = null;
            if (useDirectEval) {
                for (let j = 0; j < k; j++) sortedInputs[j].value = inputBits[j];
                rowEval = evaluateCircuit(doc, { updateStateful: false });
            }

            const outValues = {};
            for (const out of sortedOutputs) {
                const summary = outputSummaries.get(out.name);
                if (summary.valid) {
                    const bit = rowEval
                        ? (rowEval.nodes.get(out.id)?.live ?? 0)
                        : ((summary.mask16 >> r16) & 1);
                    outValues[out.name] = bit;
                    if (bit === 1) summary.minterms.push(idx);
                    else summary.maxterms.push(idx);
                } else if (summary.loop) {
                    outValues[out.name] = '↻';
                } else {
                    outValues[out.name] = '?';
                }
            }

            rows.push({
                index: idx,
                r16,
                inputBits,
                outputs: outValues,
                active: isActive
            });
        }

        if (useDirectEval) {
            for (let j = 0; j < k; j++) sortedInputs[j].value = savedValues[j];
        }

        return {
            vars,
            inputs: sortedInputs,
            outputs: sortedOutputs,
            rows,
            outputSummaries
        };
    }

    Object.assign(L, {
        FULL_MASK,
        VAR_MASKS,
        VAR_SHIFTS,
        POS_MASKS,
        POS_SHIFTS,
        getInputShiftMap,
        evalGateMask,
        evalGateLive,
        evalBlockOutputs,
        getSourcePinMask,
        getSourcePinLive,
        activeRow16,
        evaluateCircuit,
        extractTruthTable
    });

    if (typeof module !== 'undefined' && module.exports) {
        module.exports = L;
    }
})(typeof window !== 'undefined' ? window : globalThis);
