(function (root) {
    'use strict';

    const LogicValue = typeof module !== 'undefined' && module.exports
        ? require('./logic-value.js')
        : (root.LogicValue || (root.LogicLab && root.LogicLab.LogicValue));

    const LogicPropagator = typeof module !== 'undefined' && module.exports
        ? require('./logic-propagator.js')
        : (root.LogicPropagator || (root.LogicLab && {
            Propagator: root.LogicLab.Propagator,
            NetResolver: root.LogicLab.NetResolver,
            OscillationDetector: root.LogicLab.OscillationDetector
        }));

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

    const EXTENDED_WIRE_TYPES = new Set([
        'SPLITTER', 'TUNNEL', 'PULL_RESISTOR', 'BIT_EXTENDER',
        'POWER', 'GROUND', 'PROBE', 'DO_NOT_CONNECT',
        'TRANSMISSION_GATE', 'TRANSISTOR_LOGIC', 'POWER_ON_RESET',
        'CONTROLLED_BUF', 'CONTROLLED_INV', 'ODD_PARITY', 'EVEN_PARITY', 'PLA',
        'ADDER_N', 'SUBTRACTOR_N', 'MULTIPLIER_N', 'DIVIDER_N',
        'NEGATOR_N', 'ABS_N', 'MINMAX_N', 'SQRT_N', 'POW_N',
        'SHIFTER_N', 'BIT_ADDER', 'BIT_FINDER', 'COMPARATOR_N', 'BIN2BCD', 'BCD2SEG',
        'MUX8', 'DEC38', 'PRI_ENC83', 'BIT_SELECTOR',
        'RAM', 'DUAL_RAM', 'ROM', 'RANDOM', 'REGISTER_N', 'COUNTER_N', 'SHIFT_REG_N', 'RTC',
        'BUTTON', 'DIP_SWITCH', 'LED', 'LED_BAR', 'RGB_LED',
        'HEX_DIGIT', 'SEG7_DISPLAY', 'DOT_MATRIX', 'TTY', 'KEYBOARD', 'MATRIX_KEYPAD',
        'SUBCIRCUIT'
    ]);

    function getInputShiftMap(doc) {
        const sortedInputs = [...(doc?.inputs || [])].sort((a, b) => {
            const ia = L.INPUT_NAMES.indexOf(a.name);
            const ib = L.INPUT_NAMES.indexOf(b.name);
            if (ia >= 0 && ib >= 0) return ia - ib;
            if (ia >= 0) return -1;
            if (ib >= 0) return 1;
            return String(a.name).localeCompare(String(b.name));
        });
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

    function evalGateMask(type, masks, gateOpts = {}) {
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
            case 'ODD_PARITY': {
                if (type === 'XOR' && gateOpts.xorMode === 'one') {
                    let ones = 0;
                    let twos = 0;
                    for (let i = 0; i < masks.length; i++) {
                        const m = masks[i] & FULL_MASK;
                        twos |= (ones & m);
                        ones ^= m;
                    }
                    return (ones & ~twos) & FULL_MASK;
                }
                return masks.reduce((acc, m) => acc ^ m, 0) & FULL_MASK;
            }
            case 'XNOR':
            case 'EVEN_PARITY': {
                if (type === 'XNOR' && gateOpts.xorMode === 'one') {
                    let ones = 0;
                    let twos = 0;
                    for (let i = 0; i < masks.length; i++) {
                        const m = masks[i] & FULL_MASK;
                        twos |= (ones & m);
                        ones ^= m;
                    }
                    return (~(ones & ~twos)) & FULL_MASK;
                }
                return (~masks.reduce((acc, m) => acc ^ m, 0)) & FULL_MASK;
            }
            default:
                return 0;
        }
    }

    function evalGateLive(type, lives, gateOpts = {}) {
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
            case 'ODD_PARITY': {
                if (type === 'XOR' && gateOpts.xorMode === 'one') {
                    return b.reduce((acc, v) => acc + v, 0) === 1 ? 1 : 0;
                }
                return b.reduce((acc, v) => acc ^ v, 0);
            }
            case 'XNOR':
            case 'EVEN_PARITY': {
                if (type === 'XNOR' && gateOpts.xorMode === 'one') {
                    return b.reduce((acc, v) => acc + v, 0) === 1 ? 0 : 1;
                }
                return b.reduce((acc, v) => acc ^ v, 0) ? 0 : 1;
            }
            default:
                return 0;
        }
    }

    function isTriggerActive(prevClk, clk, trigger = 'rising') {
        switch (trigger) {
            case 'falling':
                return prevClk === 1 && clk === 0;
            case 'high':
                return clk === 1;
            case 'low':
                return clk === 0;
            case 'rising':
            default:
                return prevClk === 0 && clk === 1;
        }
    }

    function evalBlockOutputs(type, inMasks, inLives, gateObj, updateState = true) {
        const M = i => (inMasks[i] ?? 0) & FULL_MASK;
        const V = i => (inLives[i] ? 1 : 0);
        const pinMasks = {};
        const pinLives = {};
        const trigger = gateObj?.trigger || 'rising';
        const preN = gateObj?.props?.preN;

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
            case 'DEMUX2': {
                const D = M(0), S = M(1);
                const d = V(0), s = V(1);
                pinMasks.out  = (D & (~S)) & FULL_MASK;
                pinMasks.out1 = (D & S) & FULL_MASK;
                pinLives.out  = (d && !s) ? 1 : 0;
                pinLives.out1 = (d && s) ? 1 : 0;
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
            case 'DEMUX8': {
                const D = M(0), S2 = M(1), S1 = M(2), S0 = M(3);
                const d = V(0), s2 = V(1), s1 = V(2), s0 = V(3);
                const sel = ((s2 ? 4 : 0) | (s1 ? 2 : 0) | (s0 ? 1 : 0));
                for (let i = 0; i < 8; i++) {
                    const m2 = (i & 4) ? S2 : (~S2);
                    const m1 = (i & 2) ? S1 : (~S1);
                    const m0 = (i & 1) ? S0 : (~S0);
                    const key = i === 0 ? 'out' : `out${i}`;
                    pinMasks[key] = (D & m2 & m1 & m0) & FULL_MASK;
                    pinLives[key] = (d && sel === i) ? 1 : 0;
                }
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
                const triggered = isTriggerActive(st.prevClk, clk, trigger);
                if (preN === 0) {
                    q = 1; qBar = 0; invalid = false; mode = 'PRESET';
                } else if (updateState && triggered) {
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
                const triggered = isTriggerActive(st.prevClk, clk, trigger);
                if (clrN === 0) {
                    q = 0; mode = 'CLEAR';
                } else if (preN === 0) {
                    q = 1; mode = 'PRESET';
                } else if (updateState && triggered) {
                    q = d; mode = d ? 'LATCH 1' : 'LATCH 0';
                } else if (mode === 'CLEAR' || mode === 'PRESET') {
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
                const triggered = isTriggerActive(st.prevClk, clk, trigger);
                if (clrN === 0) {
                    q = 0; mode = 'CLEAR';
                } else if (preN === 0) {
                    q = 1; mode = 'PRESET';
                } else if (updateState && triggered) {
                    if (j === 1 && k === 0) { q = 1; mode = 'SET'; }
                    else if (j === 0 && k === 1) { q = 0; mode = 'RESET'; }
                    else if (j === 1 && k === 1) { q = q ? 0 : 1; mode = 'TOGGLE'; }
                    else { mode = 'HOLD'; }
                } else if (mode === 'CLEAR' || mode === 'PRESET') {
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
                const triggered = isTriggerActive(st.prevClk, clk, trigger);
                if (clrN === 0) {
                    q = 0; mode = 'CLEAR';
                } else if (preN === 0) {
                    q = 1; mode = 'PRESET';
                } else if (updateState && triggered) {
                    if (t === 1) { q = q ? 0 : 1; mode = 'TOGGLE'; }
                    else { mode = 'HOLD'; }
                } else if (mode === 'CLEAR' || mode === 'PRESET') {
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
                const triggered = isTriggerActive(st.prevClk, clk, trigger);
                if (clrN === 0) {
                    count = 0; mode = 'CLEAR';
                } else if (updateState && triggered && en === 1) {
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
                const triggered = isTriggerActive(st.prevClk, clk, trigger);
                if (clrN === 0) {
                    bits = [0, 0, 0, 0]; mode = 'CLEAR';
                } else if (updateState && triggered && ld === 1) {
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
                const triggered = isTriggerActive(st.prevClk, clk, trigger);
                if (clrN === 0) {
                    bits = [0, 0, 0, 0]; mode = 'CLEAR';
                } else if (updateState && triggered) {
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
                const triggered = isTriggerActive(st.prevClk, clk, trigger);
                if (clrN === 0) {
                    bits = [0, 0, 0, 0]; mode = 'CLEAR';
                } else if (updateState && triggered) {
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
                const triggered = isTriggerActive(st.prevClk, clk, trigger);
                if (shLdN === 0) {
                    bits = [d0, d1, d2, d3]; mode = 'LOAD';
                } else if (updateState && triggered) {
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
                const triggered = isTriggerActive(st.prevClk, clk, trigger);
                if (clrN === 0) {
                    bits = [0, 0, 0, 0]; mode = 'CLEAR';
                } else if (updateState && triggered) {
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
                const triggered = isTriggerActive(st.prevClk, clk, trigger);
                if (clrN === 0) {
                    bits = [1, 0, 0, 0]; mode = 'INIT';
                } else if (updateState && triggered) {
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
                const triggered = isTriggerActive(st.prevClk, clk, trigger);
                if (clrN === 0) {
                    bits = [0, 0, 0, 0]; mode = 'CLEAR';
                } else if (updateState && triggered) {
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
                const triggered = isTriggerActive(st.prevClk, clk, trigger);
                if (clrN === 0) {
                    count = 0; mode = 'CLEAR';
                } else if (updateState && triggered && en === 1) {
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

    function liveToLogicValue(live, width = 1) {
        if (live instanceof LogicValue) return live;
        if (live === null || live === undefined) return LogicValue.createUnknown(width);
        if (live === 'Z' || live === 'z') return LogicValue.createUnknown(width);
        if (live === 'E' || live === 'e') return LogicValue.createError(width);
        if (typeof live === 'number' && Number.isFinite(live)) {
            return LogicValue.createKnown(width, live >>> 0);
        }
        return LogicValue.createUnknown(width);
    }

    function computeBomStatistics(doc, subcircuitsRegistry = null, visitedDefs = new Set()) {
        if (subcircuitsRegistry instanceof Set) {
            visitedDefs = subcircuitsRegistry;
            subcircuitsRegistry = null;
        }
        const mergedRegistry = {
            ...(subcircuitsRegistry || {}),
            ...(doc?.subcircuits || {})
        };
        const simpleByType = {};
        const recursiveByType = {};
        const subcircuitsSeen = new Set();

        const inputsCount = (doc?.inputs || []).length;
        const outputsCount = (doc?.outputs || []).length;
        const constsCount = (doc?.consts || []).length;
        const gatesList = doc?.gates || [];
        const wiresCount = (doc?.wires || []).length;

        const inc = (map, k, n = 1) => { map[k] = (map[k] || 0) + n; };
        if (inputsCount) inc(simpleByType, 'INPUT', inputsCount);
        if (outputsCount) inc(simpleByType, 'OUTPUT', outputsCount);
        if (constsCount) inc(simpleByType, 'CONST', constsCount);

        let recGates = 0;
        let recTransistors = 0;

        for (const g of gatesList) {
            if (!g) continue;
            const t = g.type || 'UNKNOWN';
            inc(simpleByType, t, 1);

            const subDef = (t === 'SUBCIRCUIT' && g.subcircuitId) ? mergedRegistry[g.subcircuitId] : null;
            if (subDef && subDef.doc) {
                subcircuitsSeen.add(g.subcircuitId);
                if (!visitedDefs.has(g.subcircuitId)) {
                    const nextVisited = new Set(visitedDefs);
                    nextVisited.add(g.subcircuitId);
                    const subStats = computeBomStatistics(subDef.doc, mergedRegistry, nextVisited);
                    recGates += subStats.recursive.gates;
                    recTransistors += subStats.recursive.transistors;
                    for (const [k, v] of Object.entries(subStats.recursive.byType)) {
                        inc(recursiveByType, k, v);
                    }
                } else {
                    inc(recursiveByType, t, 1);
                    recGates += 1;
                }
            } else {
                inc(recursiveByType, t, 1);
                recGates += 1;
                const fn = L.CMOS_TRANSISTORS && L.CMOS_TRANSISTORS[t];
                recTransistors += fn ? fn(L.normalizeFanIn(t, g.fanIn, g, doc)) : 4;
            }
        }

        const uniqueTypes = Object.keys(simpleByType);
        return {
            simple: {
                total: inputsCount + outputsCount + constsCount + gatesList.length,
                inputs: inputsCount,
                outputs: outputsCount,
                consts: constsCount,
                gates: gatesList.length,
                wires: wiresCount,
                byType: simpleByType
            },
            unique: {
                gateTypes: uniqueTypes.length,
                subcircuits: subcircuitsSeen.size,
                byType: simpleByType
            },
            recursive: {
                total: inputsCount + outputsCount + constsCount + recGates,
                gates: recGates,
                transistors: recTransistors,
                byType: recursiveByType
            }
        };
    }

    function needsExtendedEngine(doc, opts = {}) {
        if (opts.evalMode === 'event' || opts.usePropagator || opts.singleStep || opts.propagator) return true;
        for (const inp of (doc?.inputs || [])) {
            if ((inp.width || 1) > 1 || inp._logicValue instanceof LogicValue) return true;
        }
        for (const out of (doc?.outputs || [])) {
            if ((out.width || 1) > 1) return true;
        }
        for (const c of (doc?.consts || [])) {
            if ((c.width || 1) > 1) return true;
        }
        for (const g of (doc?.gates || [])) {
            if (!g) continue;
            if ((g.width || 1) > 1) return true;
            if (g.outputMode && g.outputMode !== '01') return true;
            if (EXTENDED_WIRE_TYPES.has(g.type)) return true;
        }
        // Check if any target pin has multiple incoming wires or 'io' endpoints
        const seenTargets = new Set();
        const pins = L.allPins ? L.allPins(doc) : null;
        for (const w of (doc?.wires || [])) {
            const fk = L.pinKey(w.from?.nodeId, w.from?.pin);
            const tk = L.pinKey(w.to?.nodeId, w.to?.pin);
            if (seenTargets.has(tk)) return true;
            seenTargets.add(tk);
            if (pins) {
                const fp = pins.get(fk);
                const tp = pins.get(tk);
                if (fp?.role === 'io' || tp?.role === 'io') return true;
            }
        }
        return false;
    }

    // -------------------------------------------------------------------------
    // Extended Multi-Bit / NetResolver / Propagator / Subcircuit Evaluator
    // -------------------------------------------------------------------------

    function applyOutputMode(lv, outputMode = '01') {
        if (!lv || outputMode === '01' || !outputMode) return lv;
        if (lv.width === 1) {
            if (outputMode === '0Z') return lv === LogicValue.TRUE ? LogicValue.UNKNOWN : lv;
            if (outputMode === 'Z1') return lv === LogicValue.FALSE ? LogicValue.UNKNOWN : lv;
            return lv;
        }
        const bits = lv.toBits();
        for (let i = 0; i < bits.length; i++) {
            if (outputMode === '0Z' && bits[i] === LogicValue.TRUE) bits[i] = LogicValue.UNKNOWN;
            else if (outputMode === 'Z1' && bits[i] === LogicValue.FALSE) bits[i] = LogicValue.UNKNOWN;
        }
        return LogicValue.fromBits(bits);
    }

    function evalExtendedLogicGate(node, inVals) {
        const type = node.type;
        const w = Math.max(1, node.width || 1);
        const negMask = node.negatedMask || 0;
        const adj = inVals.map((v, idx) => ((negMask >>> idx) & 1) ? v.not() : v);

        let out = LogicValue.createUnknown(w);
        switch (type) {
            case 'NOT':
                out = adj[0].not();
                break;
            case 'BUF':
                out = adj[0];
                break;
            case 'AND':
                out = adj.slice(1).reduce((a, b) => a.and(b), adj[0] || LogicValue.createUnknown(w));
                break;
            case 'NAND':
                out = adj.slice(1).reduce((a, b) => a.and(b), adj[0] || LogicValue.createUnknown(w)).not();
                break;
            case 'OR':
                out = adj.slice(1).reduce((a, b) => a.or(b), adj[0] || LogicValue.createUnknown(w));
                break;
            case 'NOR':
                out = adj.slice(1).reduce((a, b) => a.or(b), adj[0] || LogicValue.createUnknown(w)).not();
                break;
            case 'XOR':
                out = LogicValue.xorAll(adj, node.xorMode || 'odd');
                break;
            case 'XNOR':
                out = LogicValue.xorAll(adj, node.xorMode || 'odd').not();
                break;
            case 'ODD_PARITY': {
                let parity = 0;
                for (let i = 0; i < adj.length; i++) {
                    const v = adj[i];
                    if (!v || !v.isFullyDefined()) return applyOutputMode(LogicValue.ERROR, node.outputMode);
                    for (let b = 0; b < v.width; b++) {
                        parity ^= ((v.value >>> b) & 1);
                    }
                }
                out = parity ? LogicValue.TRUE : LogicValue.FALSE;
                break;
            }
            case 'EVEN_PARITY': {
                let parity = 0;
                for (let i = 0; i < adj.length; i++) {
                    const v = adj[i];
                    if (!v || !v.isFullyDefined()) return applyOutputMode(LogicValue.ERROR, node.outputMode);
                    for (let b = 0; b < v.width; b++) {
                        parity ^= ((v.value >>> b) & 1);
                    }
                }
                out = parity ? LogicValue.FALSE : LogicValue.TRUE;
                break;
            }
            case 'CONTROLLED_BUF': {
                const data = adj[0] || LogicValue.createUnknown(w);
                const en = adj[1] || LogicValue.UNKNOWN;
                out = en.controls(data);
                break;
            }
            case 'CONTROLLED_INV': {
                const data = (adj[0] || LogicValue.createUnknown(w)).not();
                const en = adj[1] || LogicValue.UNKNOWN;
                out = en.controls(data);
                break;
            }
            default:
                out = LogicValue.createUnknown(w);
        }
        return applyOutputMode(out, node.outputMode);
    }

    function evalPla(node, inVals) {
        const props = node.props || {};
        const inCount = Math.max(1, Math.min(8, (props.inputs != null ? props.inputs : 4) | 0));
        const outCount = Math.max(1, Math.min(8, (props.outputs != null ? props.outputs : 4) | 0));
        const rows = Array.isArray(props.rows) ? props.rows : [];
        const pinMap = {};

        for (let i = 0; i < outCount; i++) {
            pinMap[i === 0 ? 'out' : `out${i}`] = LogicValue.FALSE;
        }
        for (let i = 0; i < inCount; i++) {
            const iv = inVals[i] || LogicValue.UNKNOWN;
            if (!iv.isFullyDefined()) {
                for (let o = 0; o < outCount; o++) {
                    pinMap[o === 0 ? 'out' : `out${o}`] = LogicValue.ERROR;
                }
                return pinMap;
            }
        }

        const outBits = new Array(outCount).fill(0);
        for (let r = 0; r < rows.length; r++) {
            const row = rows[r];
            const inPat = String(row.inPattern || row.in || '');
            const outPat = String(row.outPattern || row.out || '');
            let matched = true;
            for (let i = 0; i < inCount; i++) {
                const ch = inPat[i] || '-';
                if (ch === '-' || ch === 'X' || ch === 'x') continue;
                const bit = inVals[i].toInt() & 1;
                if ((ch === '1' && bit !== 1) || (ch === '0' && bit !== 0)) {
                    matched = false;
                    break;
                }
            }
            if (matched) {
                for (let o = 0; o < outCount; o++) {
                    if (outPat[o] === '1') outBits[o] = 1;
                }
            }
        }
        for (let o = 0; o < outCount; o++) {
            pinMap[o === 0 ? 'out' : `out${o}`] = outBits[o] ? LogicValue.TRUE : LogicValue.FALSE;
        }
        return pinMap;
    }

    function evalExtendedBlock(node, spec, inPinMap, doc, opts, updateState) {
        const type = node.type;
        const props = node.props || {};
        const w = Math.max(1, node.width || (spec.defaultWidth || 1));
        const maskW = w >= 32 ? 0xFFFFFFFF >>> 0 : ((1 << w) - 1) >>> 0;
        const trigger = node.trigger || 'rising';
        const outMap = {};
        const inVals = (spec.inputs || []).map(inp => {
            const v = inPinMap.get(inp.pin);
            if (v && v !== LogicValue.NIL && !(inp.optional && v.isUnknown())) return v;
            if (inp.optional) {
                const iw = inp.width != null ? inp.width : w;
                return LogicValue.createKnown(iw, inp.defaultVal || 0);
            }
            return LogicValue.createUnknown(inp.width != null ? inp.width : w);
        });

        const getScalar = idx => {
            const v = inVals[idx];
            if (!v || !v.isFullyDefined()) return null;
            return v.toInt() & 1;
        };

        switch (type) {
            case 'POWER':
                outMap.out = LogicValue.createKnown(w, maskW);
                break;
            case 'GROUND':
                outMap.out = LogicValue.createKnown(w, 0);
                break;
            case 'POWER_ON_RESET': {
                if (!node.state) node.state = { ticks: 0, q: 1 };
                const dur = Math.max(1, Number(props.durationTicks) || 2);
                const active = node.state.ticks < dur ? 1 : 0;
                if (updateState && !opts._isRepeatPass) {
                    node.state.ticks += 1;
                    node.state.q = active;
                }
                outMap.out = active ? LogicValue.TRUE : LogicValue.FALSE;
                break;
            }
            case 'PROBE': {
                const v = inVals[0] || LogicValue.createUnknown(w);
                node.state = {
                    value: v,
                    formatted: v.formatRadix(props.radix || 'hex')
                };
                break;
            }
            case 'DO_NOT_CONNECT':
            case 'TUNNEL':
            case 'PULL_RESISTOR':
                break;
            case 'SPLITTER': {
                // Handled structurally by NetResolver WireThreads; no independent output driver needed
                break;
            }
            case 'BIT_EXTENDER': {
                const inV = inVals[0];
                const outW = spec.outputs[0].width;
                const mode = props.extMode || 'zero';
                if (mode === 'input') {
                    const fill = inVals[1] ? inVals[1].get(0) : LogicValue.FALSE;
                    outMap.out = inV.extendWidth(outW, fill);
                } else {
                    outMap.out = inV.extendWidth(outW, mode);
                }
                break;
            }
            case 'TRANSMISSION_GATE': {
                const data = inVals[0];
                const pGate = inVals[1]; // conducts on 0
                const nGate = inVals[2]; // conducts on 1
                if (pGate.isFullyDefined() && nGate.isFullyDefined() && !pGate.equals(nGate)) {
                    outMap.out = pGate === LogicValue.TRUE ? LogicValue.createUnknown(data.width) : data;
                } else {
                    const bits = data.toBits().map(b => (b === LogicValue.UNKNOWN ? LogicValue.UNKNOWN : LogicValue.ERROR));
                    outMap.out = LogicValue.fromBits(bits);
                }
                break;
            }
            case 'TRANSISTOR_LOGIC': {
                const data = inVals[0];
                const gate = inVals[1];
                const isP = (props.polarity || 'n') === 'p';
                const desired = isP ? LogicValue.FALSE : LogicValue.TRUE;
                if (!gate.isFullyDefined()) {
                    const bits = data.toBits().map(b => (b === LogicValue.UNKNOWN ? LogicValue.UNKNOWN : LogicValue.ERROR));
                    outMap.out = LogicValue.fromBits(bits);
                } else if (!gate.equals(desired)) {
                    outMap.out = LogicValue.createUnknown(data.width);
                } else {
                    const bits = data.toBits().map(b => (b.equals(desired) ? LogicValue.UNKNOWN : b));
                    outMap.out = LogicValue.fromBits(bits);
                }
                break;
            }
            case 'CONTROLLED_BUF':
            case 'CONTROLLED_INV':
            case 'ODD_PARITY':
            case 'EVEN_PARITY':
                outMap.out = evalExtendedLogicGate(node, inVals);
                break;
            case 'PLA':
                Object.assign(outMap, evalPla(node, inVals));
                break;

            // Multi-Bit Arithmetic
            case 'ADDER_N': {
                const a = inVals[0], b = inVals[1], cin = inVals[2];
                if (a.isErrorValue() || b.isErrorValue() || cin.isErrorValue()) {
                    outMap.out = LogicValue.createError(w);
                    outMap.out1 = LogicValue.ERROR;
                } else if (!a.isFullyDefined() || !b.isFullyDefined() || !cin.isFullyDefined()) {
                    outMap.out = LogicValue.createUnknown(w);
                    outMap.out1 = LogicValue.UNKNOWN;
                } else {
                    const sumBig = BigInt(a.toInt()) + BigInt(b.toInt()) + BigInt(cin.toInt() & 1);
                    const sum = Number(sumBig & BigInt(maskW)) >>> 0;
                    const cout = Number((sumBig >> BigInt(w)) & 1n);
                    outMap.out = LogicValue.createKnown(w, sum);
                    outMap.out1 = cout ? LogicValue.TRUE : LogicValue.FALSE;
                }
                break;
            }
            case 'SUBTRACTOR_N': {
                const a = inVals[0], b = inVals[1], bin = inVals[2];
                if (a.isErrorValue() || b.isErrorValue() || bin.isErrorValue()) {
                    outMap.out = LogicValue.createError(w);
                    outMap.out1 = LogicValue.ERROR;
                } else if (!a.isFullyDefined() || !b.isFullyDefined() || !bin.isFullyDefined()) {
                    outMap.out = LogicValue.createUnknown(w);
                    outMap.out1 = LogicValue.UNKNOWN;
                } else {
                    const av = BigInt(a.toInt());
                    const bv = BigInt(b.toInt()) + BigInt(bin.toInt() & 1);
                    const diff = av - bv;
                    const bout = diff < 0n ? 1 : 0;
                    outMap.out = LogicValue.createKnown(w, Number(diff & BigInt(maskW)) >>> 0);
                    outMap.out1 = bout ? LogicValue.TRUE : LogicValue.FALSE;
                }
                break;
            }
            case 'MULTIPLIER_N': {
                const a = inVals[0], b = inVals[1], cin = inVals[2];
                if (a.isErrorValue() || b.isErrorValue() || cin.isErrorValue()) {
                    outMap.out = LogicValue.createError(w);
                    outMap.out1 = LogicValue.createError(w);
                } else if (!a.isFullyDefined() || !b.isFullyDefined() || !cin.isFullyDefined()) {
                    outMap.out = LogicValue.createUnknown(w);
                    outMap.out1 = LogicValue.createUnknown(w);
                } else {
                    const signed = Boolean(props.signed);
                    const av = signed ? BigInt(a.toSignedInt()) : BigInt(a.toInt());
                    const bv = signed ? BigInt(b.toSignedInt()) : BigInt(b.toInt());
                    const cv = signed ? BigInt(cin.toSignedInt()) : BigInt(cin.toInt());
                    const prod = av * bv + cv;
                    const lo = Number(prod & BigInt(maskW)) >>> 0;
                    const hi = Number((prod >> BigInt(w)) & BigInt(maskW)) >>> 0;
                    outMap.out = LogicValue.createKnown(w, lo);
                    outMap.out1 = LogicValue.createKnown(w, hi);
                }
                break;
            }
            case 'DIVIDER_N': {
                const a = inVals[0], b = inVals[1], upper = inVals[2];
                const hasUpper = inPinMap.has('in2') && upper && !upper.isUnknown();
                const effUpper = hasUpper ? upper : LogicValue.createKnown(w, 0);
                if (a.isErrorValue() || b.isErrorValue() || effUpper.isErrorValue()) {
                    outMap.out = LogicValue.createError(w);
                    outMap.out1 = LogicValue.createError(w);
                } else if (!a.isFullyDefined() || !b.isFullyDefined() || !effUpper.isFullyDefined()) {
                    outMap.out = LogicValue.createUnknown(w);
                    outMap.out1 = LogicValue.createUnknown(w);
                } else {
                    const unsigned = !props.signed;
                    if (unsigned) {
                        const den = b.toInt() === 0 ? 1n : BigInt(b.toInt());
                        const num = hasUpper ? ((BigInt(effUpper.toInt()) << BigInt(w)) | BigInt(a.toInt())) : BigInt(a.toInt());
                        outMap.out = LogicValue.createKnown(w, Number((num / den) & BigInt(maskW)) >>> 0);
                        outMap.out1 = LogicValue.createKnown(w, Number((num % den) & BigInt(maskW)) >>> 0);
                    } else {
                        const den = b.toSignedInt() === 0 ? 1n : BigInt(b.toSignedInt());
                        const num = hasUpper ? ((BigInt(effUpper.toSignedInt()) << BigInt(w)) | BigInt(a.toInt())) : BigInt(a.toSignedInt());
                        outMap.out = LogicValue.createKnown(w, Number((num / den) & BigInt(maskW)) >>> 0);
                        outMap.out1 = LogicValue.createKnown(w, Number((num % den) & BigInt(maskW)) >>> 0);
                    }
                }
                break;
            }
            case 'NEGATOR_N': {
                const a = inVals[0];
                if (a.isErrorValue()) outMap.out = LogicValue.createError(w);
                else if (!a.isFullyDefined()) outMap.out = LogicValue.createUnknown(w);
                else outMap.out = LogicValue.createKnown(w, ((-a.toSignedInt()) & maskW) >>> 0);
                break;
            }
            case 'ABS_N': {
                const a = inVals[0];
                if (a.isErrorValue()) outMap.out = LogicValue.createError(w);
                else if (!a.isFullyDefined()) outMap.out = LogicValue.createUnknown(w);
                else {
                    const s = a.toSignedInt();
                    outMap.out = LogicValue.createKnown(w, ((s < 0 ? -s : s) & maskW) >>> 0);
                }
                break;
            }
            case 'MINMAX_N': {
                const a = inVals[0], b = inVals[1];
                if (a.isErrorValue() || b.isErrorValue()) {
                    outMap.out = LogicValue.createError(w);
                    outMap.out1 = LogicValue.createError(w);
                } else if (!a.isFullyDefined() || !b.isFullyDefined()) {
                    outMap.out = LogicValue.createUnknown(w);
                    outMap.out1 = LogicValue.createUnknown(w);
                } else {
                    const av = props.signed ? a.toSignedInt() : a.toInt();
                    const bv = props.signed ? b.toSignedInt() : b.toInt();
                    const minV = av <= bv ? a : b;
                    const maxV = av >= bv ? a : b;
                    outMap.out = minV;
                    outMap.out1 = maxV;
                }
                break;
            }
            case 'SQRT_N': {
                const a = inVals[0];
                if (a.isErrorValue()) outMap.out = LogicValue.createError(w);
                else if (!a.isFullyDefined()) outMap.out = LogicValue.createUnknown(w);
                else outMap.out = LogicValue.createKnown(w, Math.floor(Math.sqrt(a.toInt())) >>> 0);
                break;
            }
            case 'POW_N': {
                const a = inVals[0], b = inVals[1];
                if (a.isErrorValue() || b.isErrorValue()) outMap.out = LogicValue.createError(w);
                else if (!a.isFullyDefined() || !b.isFullyDefined()) outMap.out = LogicValue.createUnknown(w);
                else {
                    let base = BigInt(a.toInt());
                    let exp = BigInt(b.toInt());
                    const mod = 1n << BigInt(w);
                    let res = 1n;
                    while (exp > 0n) {
                        if (exp & 1n) res = (res * base) % mod;
                        base = (base * base) % mod;
                        exp >>= 1n;
                    }
                    outMap.out = LogicValue.createKnown(w, Number(res) >>> 0);
                }
                break;
            }
            case 'SHIFTER_N': {
                const vx = inVals[0], vd = inVals[1];
                const mode = props.shiftMode || 'lsl';
                if (vx.isErrorValue() || vd.isErrorValue()) outMap.out = LogicValue.createError(w);
                else if (!vx.isFullyDefined() || !vd.isFullyDefined()) outMap.out = LogicValue.createUnknown(w);
                else {
                    const d = vd.toInt();
                    const x = vx.toInt();
                    let y = x;
                    if (d === 0) y = x;
                    else if (mode === 'lsl') y = d >= w ? 0 : ((x << d) & maskW) >>> 0;
                    else if (mode === 'lsr') y = d >= w ? 0 : (x >>> d) & maskW;
                    else if (mode === 'asr') {
                        const s = vx.toSignedInt();
                        y = ((d >= w ? (s < 0 ? -1 : 0) : (s >> d)) & maskW) >>> 0;
                    } else if (mode === 'rol') {
                        const k = d % w;
                        y = (((x << k) | (x >>> (w - k))) & maskW) >>> 0;
                    } else if (mode === 'ror') {
                        const k = d % w;
                        y = (((x >>> k) | (x << (w - k))) & maskW) >>> 0;
                    }
                    outMap.out = LogicValue.createKnown(w, y);
                }
                break;
            }
            case 'BIT_ADDER': {
                const v = inVals[0];
                const outW = spec.outputs[0].width;
                if (v.isErrorValue()) outMap.out = LogicValue.createError(outW);
                else if (!v.isFullyDefined()) outMap.out = LogicValue.createUnknown(outW);
                else {
                    let cnt = 0;
                    const x = v.toInt();
                    for (let i = 0; i < v.width; i++) if ((x >>> i) & 1) cnt++;
                    outMap.out = LogicValue.createKnown(outW, cnt);
                }
                break;
            }
            case 'BIT_FINDER': {
                const v = inVals[0];
                const idxW = spec.outputs[0].width;
                const mode = props.mode || 'low1';
                const bits = v.toBits();
                const want = (mode === 'low0' || mode === 'high0') ? LogicValue.FALSE : LogicValue.TRUE;
                const fromHigh = mode === 'high0' || mode === 'high1';
                let foundIdx = -1;
                if (fromHigh) {
                    for (let i = bits.length - 1; i >= 0; i--) {
                        if (!bits[i].equals(want === LogicValue.TRUE ? LogicValue.FALSE : LogicValue.TRUE)) {
                            foundIdx = i;
                            break;
                        }
                    }
                } else {
                    for (let i = 0; i < bits.length; i++) {
                        if (!bits[i].equals(want === LogicValue.TRUE ? LogicValue.FALSE : LogicValue.TRUE)) {
                            foundIdx = i;
                            break;
                        }
                    }
                }
                if (foundIdx < 0) {
                    outMap.out = LogicValue.createKnown(idxW, 0);
                    outMap.out1 = LogicValue.FALSE;
                } else if (bits[foundIdx].equals(want)) {
                    outMap.out = LogicValue.createKnown(idxW, foundIdx);
                    outMap.out1 = LogicValue.TRUE;
                } else {
                    outMap.out = LogicValue.createError(idxW);
                    outMap.out1 = LogicValue.ERROR;
                }
                break;
            }
            case 'COMPARATOR_N': {
                const a = inVals[0], b = inVals[1];
                if (a.isErrorValue() || b.isErrorValue()) {
                    outMap.out = LogicValue.ERROR; outMap.out1 = LogicValue.ERROR; outMap.out2 = LogicValue.ERROR;
                } else if (!a.isFullyDefined() || !b.isFullyDefined()) {
                    outMap.out = LogicValue.UNKNOWN; outMap.out1 = LogicValue.UNKNOWN; outMap.out2 = LogicValue.UNKNOWN;
                } else {
                    const av = props.signed ? a.toSignedInt() : a.toInt();
                    const bv = props.signed ? b.toSignedInt() : b.toInt();
                    outMap.out = av > bv ? LogicValue.TRUE : LogicValue.FALSE;
                    outMap.out1 = av === bv ? LogicValue.TRUE : LogicValue.FALSE;
                    outMap.out2 = av < bv ? LogicValue.TRUE : LogicValue.FALSE;
                }
                break;
            }
            case 'BIN2BCD': {
                const b3 = inVals[0], b2 = inVals[1], b1 = inVals[2], b0 = inVals[3];
                const bits = [b3, b2, b1, b0];
                if (bits.some(b => b && b.isErrorValue())) {
                    for (let i = 0; i < 5; i++) outMap[i === 0 ? 'out' : `out${i}`] = LogicValue.ERROR;
                } else if (bits.some(b => !b || !b.isFullyDefined())) {
                    for (let i = 0; i < 5; i++) outMap[i === 0 ? 'out' : `out${i}`] = LogicValue.UNKNOWN;
                } else {
                    const val = ((b3.toInt() & 1) << 3) | ((b2.toInt() & 1) << 2) | ((b1.toInt() & 1) << 1) | (b0.toInt() & 1);
                    const tens = val >= 10 ? 1 : 0;
                    const ones = val % 10;
                    outMap.out  = tens ? LogicValue.TRUE : LogicValue.FALSE;
                    outMap.out1 = (ones & 8) ? LogicValue.TRUE : LogicValue.FALSE;
                    outMap.out2 = (ones & 4) ? LogicValue.TRUE : LogicValue.FALSE;
                    outMap.out3 = (ones & 2) ? LogicValue.TRUE : LogicValue.FALSE;
                    outMap.out4 = (ones & 1) ? LogicValue.TRUE : LogicValue.FALSE;
                }
                break;
            }
            case 'BCD2SEG': {
                const b3 = inVals[0], b2 = inVals[1], b1 = inVals[2], b0 = inVals[3];
                const bits = [b3, b2, b1, b0];
                if (bits.some(b => b && b.isErrorValue())) {
                    for (let i = 0; i < 7; i++) outMap[i === 0 ? 'out' : `out${i}`] = LogicValue.ERROR;
                } else if (bits.some(b => !b || !b.isFullyDefined())) {
                    for (let i = 0; i < 7; i++) outMap[i === 0 ? 'out' : `out${i}`] = LogicValue.UNKNOWN;
                } else {
                    const val = ((b3.toInt() & 1) << 3) | ((b2.toInt() & 1) << 2) | ((b1.toInt() & 1) << 1) | (b0.toInt() & 1);
                    const TABLE = [0x3F, 0x06, 0x5B, 0x4F, 0x66, 0x6D, 0x7D, 0x07, 0x7F, 0x6F, 0x77, 0x7C, 0x39, 0x5E, 0x79, 0x71];
                    const mask = TABLE[val & 0xF];
                    for (let i = 0; i < 7; i++) {
                        outMap[i === 0 ? 'out' : `out${i}`] = ((mask >> i) & 1) ? LogicValue.TRUE : LogicValue.FALSE;
                    }
                }
                break;
            }

            // Extended Plexers (1-bit individual pins)
            case 'MUX8': {
                const s2 = inVals[8], s1 = inVals[9], s0 = inVals[10];
                const sels = [s2, s1, s0];
                if (sels.some(s => s && s.isErrorValue())) {
                    outMap.out = LogicValue.ERROR;
                } else if (sels.some(s => !s || !s.isFullyDefined())) {
                    outMap.out = LogicValue.UNKNOWN;
                } else {
                    const idx = ((s2.toInt() & 1) << 2) | ((s1.toInt() & 1) << 1) | (s0.toInt() & 1);
                    outMap.out = inVals[idx] || LogicValue.UNKNOWN;
                }
                break;
            }
            case 'DEC38': {
                const a2 = inVals[0], a1 = inVals[1], a0 = inVals[2], en = inVals[3];
                const addrs = [a2, a1, a0];
                if (en && en.isFullyDefined() && en.toInt() === 0) {
                    const fill = props.disabledMode === 'Z' ? LogicValue.UNKNOWN : LogicValue.FALSE;
                    for (let i = 0; i < 8; i++) outMap[i === 0 ? 'out' : `out${i}`] = fill;
                } else if ((en && en.isErrorValue()) || addrs.some(a => a && a.isErrorValue())) {
                    for (let i = 0; i < 8; i++) outMap[i === 0 ? 'out' : `out${i}`] = LogicValue.ERROR;
                } else if (addrs.some(a => !a || !a.isFullyDefined())) {
                    for (let i = 0; i < 8; i++) outMap[i === 0 ? 'out' : `out${i}`] = LogicValue.UNKNOWN;
                } else {
                    const sel = ((a2.toInt() & 1) << 2) | ((a1.toInt() & 1) << 1) | (a0.toInt() & 1);
                    for (let i = 0; i < 8; i++) outMap[i === 0 ? 'out' : `out${i}`] = i === sel ? LogicValue.TRUE : LogicValue.FALSE;
                }
                break;
            }
            case 'PRI_ENC83': {
                const ei = inVals[8];
                if (ei && ei.isFullyDefined() && ei.toInt() === 0) {
                    const fill = props.disabledMode === 'Z' ? LogicValue.UNKNOWN : LogicValue.FALSE;
                    outMap.out = fill;
                    outMap.out1 = fill;
                    outMap.out2 = fill;
                    outMap.out3 = LogicValue.FALSE;
                } else {
                    let hi = -1;
                    for (let i = 7; i >= 0; i--) {
                        if (inVals[i] && inVals[i].isFullyDefined() && inVals[i].toInt() === 1) {
                            hi = i;
                            break;
                        }
                    }
                    if (hi >= 0) {
                        outMap.out  = (hi & 4) ? LogicValue.TRUE : LogicValue.FALSE;
                        outMap.out1 = (hi & 2) ? LogicValue.TRUE : LogicValue.FALSE;
                        outMap.out2 = (hi & 1) ? LogicValue.TRUE : LogicValue.FALSE;
                        outMap.out3 = LogicValue.TRUE;
                    } else {
                        outMap.out  = LogicValue.FALSE;
                        outMap.out1 = LogicValue.FALSE;
                        outMap.out2 = LogicValue.FALSE;
                        outMap.out3 = LogicValue.FALSE;
                    }
                }
                break;
            }
            case 'BIT_SELECTOR': {
                const data = inVals[0], sel = inVals[1];
                const groupW = spec.outputs[0].width;
                if (!sel.isFullyDefined()) {
                    outMap.out = sel.isErrorValue() ? LogicValue.createError(groupW) : LogicValue.createUnknown(groupW);
                } else {
                    const shift = sel.toInt() * groupW;
                    const bits = [];
                    for (let i = 0; i < groupW; i++) {
                        bits.push(shift + i < data.width ? data.get(shift + i) : LogicValue.FALSE);
                    }
                    outMap.out = LogicValue.fromBits(bits);
                }
                break;
            }

            // Memory & Extended Sequential
            case 'RAM': {
                const addrBits = Math.max(1, Math.min(16, (props.addrBits != null ? props.addrBits : 4) | 0));
                const dataBits = Math.max(1, Math.min(32, (props.dataBits != null ? props.dataBits : w) | 0));
                if (!node.state) node.state = { prevClk: null, mem: {} };
                if (!node.state.mem) node.state.mem = {};
                if (Array.isArray(props.data)) {
                    for (let i = 0; i < props.data.length; i++) {
                        if (!(i in node.state.mem) && props.data[i] != null) node.state.mem[i] = props.data[i] >>> 0;
                    }
                }
                const addr = inVals[0], din = inVals[1];
                const we = getScalar(2) ?? 0;
                const clk = getScalar(3) ?? 0;
                const cs = getScalar(4) ?? 1;
                const oe = getScalar(5) ?? 1;
                const clr = getScalar(6) ?? 0;
                const triggered = isTriggerActive(node.state.prevClk, clk, trigger);
                if (clr === 1 && updateState) {
                    node.state.mem = {};
                } else if (updateState && cs === 1 && we === 1 && triggered && addr.isFullyDefined()) {
                    const a = addr.toInt() & ((1 << addrBits) - 1);
                    const dv = din.isFullyDefined() ? din.toInt() : 0;
                    node.state.mem[a] = dv >>> 0;
                }
                if (updateState) node.state.prevClk = clk;
                if (cs === 0 || oe === 0) {
                    outMap.out = LogicValue.createUnknown(dataBits);
                } else if (!addr.isFullyDefined()) {
                    outMap.out = addr.isErrorValue() ? LogicValue.createError(dataBits) : LogicValue.createUnknown(dataBits);
                } else {
                    const a = addr.toInt() & ((1 << addrBits) - 1);
                    const val = (node.state.mem[a] != null ? node.state.mem[a] : 0) >>> 0;
                    outMap.out = LogicValue.createKnown(dataBits, val);
                }
                break;
            }
            case 'DUAL_RAM': {
                const addrBits = Math.max(1, Math.min(16, (props.addrBits != null ? props.addrBits : 4) | 0));
                const dataBits = Math.max(1, Math.min(32, (props.dataBits != null ? props.dataBits : w) | 0));
                if (!node.state) node.state = { prevClk: null, prevClkB: null, mem: {} };
                if (!node.state.mem) node.state.mem = {};
                const aA = inVals[0], diA = inVals[1], weA = getScalar(2) ?? 0, ckA = getScalar(3) ?? 0;
                const aB = inVals[4], diB = inVals[5], weB = getScalar(6) ?? 0, ckB = getScalar(7) ?? 0;
                if (updateState) {
                    if (weA === 1 && isTriggerActive(node.state.prevClk, ckA, trigger) && aA.isFullyDefined()) {
                        node.state.mem[aA.toInt() & ((1 << addrBits) - 1)] = diA.isFullyDefined() ? diA.toInt() : 0;
                    }
                    if (weB === 1 && isTriggerActive(node.state.prevClkB, ckB, trigger) && aB.isFullyDefined()) {
                        node.state.mem[aB.toInt() & ((1 << addrBits) - 1)] = diB.isFullyDefined() ? diB.toInt() : 0;
                    }
                    node.state.prevClk = ckA;
                    node.state.prevClkB = ckB;
                }
                const readPort = addrV => {
                    if (!addrV.isFullyDefined()) return addrV.isErrorValue() ? LogicValue.createError(dataBits) : LogicValue.createUnknown(dataBits);
                    const a = addrV.toInt() & ((1 << addrBits) - 1);
                    return LogicValue.createKnown(dataBits, (node.state.mem[a] || 0) >>> 0);
                };
                outMap.out = readPort(aA);
                outMap.out1 = readPort(aB);
                break;
            }
            case 'ROM': {
                const addrBits = Math.max(1, Math.min(16, (props.addrBits != null ? props.addrBits : 4) | 0));
                const dataBits = Math.max(1, Math.min(32, (props.dataBits != null ? props.dataBits : w) | 0));
                const addr = inVals[0];
                const cs = getScalar(1) ?? 1;
                const dataArr = Array.isArray(props.data) ? props.data : (node.state?.mem || []);
                if (cs === 0) {
                    outMap.out = LogicValue.createUnknown(dataBits);
                } else if (!addr.isFullyDefined()) {
                    outMap.out = addr.isErrorValue() ? LogicValue.createError(dataBits) : LogicValue.createUnknown(dataBits);
                } else {
                    const a = addr.toInt() & ((1 << addrBits) - 1);
                    outMap.out = LogicValue.createKnown(dataBits, (dataArr[a] || 0) >>> 0);
                }
                break;
            }
            case 'RANDOM': {
                const seed = (props.seed || 0x13579BDF) >>> 0;
                if (!node.state) node.state = { rng: seed, q: 0, prevClk: null };
                const clk = getScalar(0) ?? 0, en = getScalar(1) ?? 1, rst = getScalar(2) ?? 0;
                if (rst === 1 && updateState) {
                    node.state.rng = seed;
                    node.state.q = 0;
                } else if (updateState && en === 1 && isTriggerActive(node.state.prevClk, clk, trigger)) {
                    let s = (node.state.rng || seed) >>> 0;
                    s ^= s << 13; s ^= s >>> 17; s ^= s << 5;
                    node.state.rng = s >>> 0;
                    node.state.q = (s >>> 0) & maskW;
                }
                if (updateState) node.state.prevClk = clk;
                outMap.out = LogicValue.createKnown(w, node.state.q || 0);
                break;
            }
            case 'REGISTER_N': {
                if (!node.state) node.state = { value: 0, prevClk: null, mode: 'HOLD' };
                const d = inVals[0], clk = getScalar(1) ?? 0, en = getScalar(2) ?? 1, clr = getScalar(3) ?? 0;
                let val = (node.state.value || 0) >>> 0;
                if (clr === 1) {
                    val = 0;
                    if (updateState) node.state.mode = 'CLEAR';
                } else if (updateState && en === 1 && isTriggerActive(node.state.prevClk, clk, trigger)) {
                    val = d.isFullyDefined() ? (d.toInt() & maskW) : 0;
                    node.state.mode = 'LOADED';
                }
                if (updateState) {
                    node.state.value = val >>> 0;
                    node.state.prevClk = clk;
                }
                outMap.out = LogicValue.createKnown(w, val);
                break;
            }
            case 'COUNTER_N': {
                if (!node.state) node.state = { value: 0, prevClk: null, mode: 'HOLD' };
                const clk = getScalar(0) ?? 0, ld = getScalar(1) ?? 0, d = inVals[2];
                const en = getScalar(3) ?? 1, up = getScalar(4) ?? 1, clr = getScalar(5) ?? 0;
                let val = (node.state.value || 0) >>> 0;
                if (clr === 1) {
                    val = 0;
                } else if (updateState && isTriggerActive(node.state.prevClk, clk, trigger)) {
                    if (ld === 1) val = d.isFullyDefined() ? (d.toInt() & maskW) : 0;
                    else if (en === 1) val = up === 1 ? ((val + 1) & maskW) >>> 0 : ((val - 1) & maskW) >>> 0;
                }
                if (updateState) {
                    node.state.value = val >>> 0;
                    node.state.prevClk = clk;
                }
                const ovf = (en === 1 && ((up === 1 && val === maskW) || (up === 0 && val === 0))) ? 1 : 0;
                outMap.out = LogicValue.createKnown(w, val);
                outMap.out1 = ovf ? LogicValue.TRUE : LogicValue.FALSE;
                break;
            }
            case 'SHIFT_REG_N': {
                if (!node.state) node.state = { value: 0, prevClk: null, mode: 'HOLD' };
                const si = getScalar(0) ?? 0, clk = getScalar(1) ?? 0, sh = getScalar(2) ?? 1;
                const ld = getScalar(3) ?? 0, d = inVals[4], clr = getScalar(5) ?? 0;
                let val = (node.state.value || 0) >>> 0;
                if (clr === 1) {
                    val = 0;
                } else if (updateState && isTriggerActive(node.state.prevClk, clk, trigger)) {
                    if (ld === 1) val = d.isFullyDefined() ? (d.toInt() & maskW) : 0;
                    else if (sh === 1) val = (((val << 1) | (si & 1)) & maskW) >>> 0;
                }
                if (updateState) {
                    node.state.value = val >>> 0;
                    node.state.prevClk = clk;
                }
                outMap.out = LogicValue.createKnown(w, val);
                outMap.out1 = ((val >>> (w - 1)) & 1) ? LogicValue.TRUE : LogicValue.FALSE;
                break;
            }
            case 'RTC': {
                if (!node.state) node.state = { ticks: 0 };
                if (updateState && !opts._isRepeatPass) {
                    node.state.ticks = (node.state.ticks || 0) + 1;
                }
                const now = new Date();
                outMap.out = LogicValue.createKnown(6, now.getSeconds());
                outMap.out1 = LogicValue.createKnown(6, now.getMinutes());
                outMap.out2 = LogicValue.createKnown(5, now.getHours());
                break;
            }

            // Interactive I/O
            case 'BUTTON': {
                const pressed = Boolean(node.state?.pressed ?? props.pressed);
                const val = props.activeLow ? (pressed ? 0 : 1) : (pressed ? 1 : 0);
                outMap.out = val ? LogicValue.TRUE : LogicValue.FALSE;
                break;
            }
            case 'DIP_SWITCH': {
                const val = (node.state?.value ?? props.value ?? 0) & maskW;
                outMap.out = LogicValue.createKnown(w, val);
                break;
            }
            case 'LED':
            case 'LED_BAR':
            case 'RGB_LED':
            case 'HEX_DIGIT':
            case 'SEG7_DISPLAY':
            case 'DOT_MATRIX': {
                node.state = { ...(node.state || {}), display: inVals.map(v => v.toInt()) };
                break;
            }
            case 'TTY': {
                if (!node.state) node.state = { lines: [''], prevClk: null };
                const ch = inVals[0], we = getScalar(1) ?? 1, clk = getScalar(2) ?? 0, clr = getScalar(3) ?? 0;
                if (clr === 1 && updateState) {
                    node.state.lines = [''];
                } else if (updateState && we === 1 && isTriggerActive(node.state.prevClk, clk, trigger) && ch.isFullyDefined()) {
                    const code = ch.toInt() & 0x7F;
                    const lines = Array.isArray(node.state.lines) ? node.state.lines.slice() : [''];
                    if (code === 10 || code === 13) lines.push('');
                    else if (code === 8) lines[lines.length - 1] = lines[lines.length - 1].slice(0, -1);
                    else if (code >= 32) lines[lines.length - 1] += String.fromCharCode(code);
                    node.state.lines = lines.slice(-24);
                }
                if (updateState) node.state.prevClk = clk;
                break;
            }
            case 'KEYBOARD': {
                if (!node.state) node.state = { buffer: [], prevClk: null };
                const clk = getScalar(0) ?? 0, re = getScalar(1) ?? 1, clr = getScalar(2) ?? 0;
                if (clr === 1 && updateState) node.state.buffer = [];
                else if (updateState && re === 1 && isTriggerActive(node.state.prevClk, clk, trigger) && node.state.buffer.length > 0) {
                    node.state.buffer.shift();
                }
                if (updateState) node.state.prevClk = clk;
                const avail = node.state.buffer.length > 0;
                outMap.out = LogicValue.createKnown(7, avail ? (node.state.buffer[0] & 0x7F) : 0);
                outMap.out1 = avail ? LogicValue.TRUE : LogicValue.FALSE;
                break;
            }
            case 'MATRIX_KEYPAD': {
                const key = (node.state?.key ?? 0) & 0xF;
                const pressed = Boolean(node.state?.pressed);
                outMap.out = LogicValue.createKnown(4, key);
                outMap.out1 = pressed ? LogicValue.TRUE : LogicValue.FALSE;
                break;
            }

            case 'SUBCIRCUIT': {
                const subId = node.subcircuitId || props.subcircuitId;
                const subDef = doc?.subcircuits?.[subId];
                const depth = (opts._depth || 0);
                const subStack = opts._subcircuitStack instanceof Set ? opts._subcircuitStack : new Set();
                const isCyclic = Boolean(subId && subStack.has(subId));
                if (!subDef || !subDef.doc || depth >= 16 || isCyclic) {
                    if (isCyclic) {
                        node._subcircuitCycle = true;
                        if (opts._cycleRef) opts._cycleRef.detected = true;
                    }
                    for (const o of (spec.outputs || [])) {
                        outMap[o.pin] = LogicValue.createUnknown(o.width || 1);
                    }
                    break;
                }
                const nextSubStack = new Set(subStack);
                if (subId) nextSubStack.add(subId);
                if (!node.state) node.state = { subState: {} };
                if (!node.state.subState) node.state.subState = {};

                const childDoc = L.clone(subDef.doc);
                childDoc.subcircuits = doc.subcircuits;
                // Restore stateful child gate states
                for (const cg of (childDoc.gates || [])) {
                    if (node.state.subState[cg.id]) cg.state = L.clone(node.state.subState[cg.id]);
                }
                // Bind input values
                for (let i = 0; i < (spec.inputs || []).length; i++) {
                    const inpSpec = spec.inputs[i];
                    const childInp = (childDoc.inputs || []).find(ci => ci.id === inpSpec.sourceId || ci.name === inpSpec.sourceName);
                    if (childInp) {
                        const lv = inVals[i] || LogicValue.createUnknown(inpSpec.width || 1);
                        childInp._logicValue = lv;
                        childInp.value = lv.isFullyDefined() ? lv.toInt() : 0;
                    }
                }
                const subEval = evaluateCircuit(childDoc, {
                    ...opts,
                    updateStateful: updateState,
                    _depth: depth + 1,
                    _subcircuitStack: nextSubStack
                });
                if (subEval?.hasLoop) {
                    node._subcircuitCycle = true;
                    if (opts._cycleRef) opts._cycleRef.detected = true;
                }
                if (updateState) {
                    for (const cg of (childDoc.gates || [])) {
                        if (cg.state) node.state.subState[cg.id] = L.clone(cg.state);
                    }
                }
                for (let i = 0; i < (spec.outputs || []).length; i++) {
                    const outSpec = spec.outputs[i];
                    const childOut = (childDoc.outputs || []).find(co => co.id === outSpec.sourceId || co.name === outSpec.sourceName);
                    const subRes = childOut ? subEval.nodes.get(childOut.id) : null;
                    outMap[outSpec.pin] = subRes?.logicValue || liveToLogicValue(subRes?.live, outSpec.width || 1);
                }
                break;
            }
            case 'MUX2':
            case 'MUX4':
            case 'MUX8': {
                const nData = type === 'MUX2' ? 2 : type === 'MUX4' ? 4 : 8;
                const nSel = type === 'MUX2' ? 1 : type === 'MUX4' ? 2 : 3;
                let selIdx = 0;
                let selErr = false, selUnk = false;
                for (let si = 0; si < nSel; si++) {
                    const sv = inVals[nData + si] || LogicValue.UNKNOWN;
                    if (sv.isErrorValue()) { selErr = true; break; }
                    if (!sv.isFullyDefined()) { selUnk = true; break; }
                    selIdx = (selIdx << 1) | (sv.toInt() & 1);
                }
                if (selErr) outMap.out = LogicValue.ERROR;
                else if (selUnk) outMap.out = LogicValue.UNKNOWN;
                else outMap.out = inVals[selIdx] || LogicValue.UNKNOWN;
                break;
            }
            default: {
                // Legacy BLOCK_SPECS evaluated inside extended mode
                const inLives = inVals.map(v => (v.isFullyDefined() ? (v.toInt() & 1) : 0));
                const inMasks = inLives.map(b => (b ? FULL_MASK : 0));
                const { pinLives } = evalBlockOutputs(type, inMasks, inLives, node, updateState);
                for (const outSpec of (spec.outputs || [])) {
                    const bit = pinLives[outSpec.pin] ?? 0;
                    outMap[outSpec.pin] = bit ? LogicValue.TRUE : LogicValue.FALSE;
                }
                break;
            }
        }
        return outMap;
    }

    function evaluateExtendedCircuit(doc, opts = {}) {
        const updateStateful = opts.updateStateful !== false;
        const simLimit = Math.max(20, (opts.simLimit != null ? opts.simLimit : 1000) | 0);
        const simRandomShift = Math.max(0, Math.min(3, (opts.simRandomShift != null ? opts.simRandomShift : 0) | 0));
        const cycleRef = opts._cycleRef || { detected: false };
        const baseEvalOpts = opts._cycleRef ? opts : { ...opts, _cycleRef: cycleRef };
        const { maskById } = getInputShiftMap(doc);

        const nodeKindById = new Map();
        const nodeObjById = new Map();
        const allIds = [];
        for (const n of (doc.inputs || [])) { allIds.push(n.id); nodeKindById.set(n.id, 'input'); nodeObjById.set(n.id, n); }
        for (const n of (doc.consts || [])) { allIds.push(n.id); nodeKindById.set(n.id, 'const'); nodeObjById.set(n.id, n); }
        for (const n of (doc.gates || [])) { delete n._subcircuitCycle; allIds.push(n.id); nodeKindById.set(n.id, 'gate'); nodeObjById.set(n.id, n); }
        for (const n of (doc.outputs || [])) { allIds.push(n.id); nodeKindById.set(n.id, 'output'); nodeObjById.set(n.id, n); }

        // Build NetResolver topology
        const resolver = new LogicPropagator.NetResolver();
        const pins = L.allPins(doc);
        for (const [pk, p] of pins.entries()) {
            resolver.addPin(pk, p.width || 1, p.role || 'io', p);
        }
        for (const w of (doc.wires || [])) {
            const fk = L.pinKey(w.from?.nodeId, w.from?.pin);
            const tk = L.pinKey(w.to?.nodeId, w.to?.pin);
            if (pins.has(fk) && pins.has(tk)) {
                resolver.connect(fk, tk);
            }
        }
        for (const g of (doc.gates || [])) {
            if (g.type === 'TUNNEL') {
                const lbl = String(g.props?.label || g.label || '').trim();
                if (lbl) resolver.connectTunnel(lbl, L.pinKey(g.id, 'io'));
            } else if (g.type === 'PULL_RESISTOR') {
                resolver.addPull(L.pinKey(g.id, 'io'), g.props?.direction || 'up');
            } else if (g.type === 'SPLITTER') {
                const spSpec = L.getBlockSpec(g, doc);
                if (spSpec) {
                    resolver.addSplitter({
                        id: g.id,
                        combinedPin: L.pinKey(g.id, 'in0'),
                        combinedWidth: spSpec.inputs[0].width,
                        branches: spSpec.outputs.map(o => ({
                            pin: L.pinKey(g.id, o.pin),
                            bits: o.bits || [0]
                        }))
                    });
                }
            }
        }
        const compiledNets = resolver.compile();

        const drivenValues = new Map();
        const wiredTargetPins = new Set();
        for (const w of (doc.wires || [])) {
            if (w.to?.nodeId && w.to?.pin) wiredTargetPins.add(L.pinKey(w.to.nodeId, w.to.pin));
        }
        const seedSources = () => {
            for (const inp of (doc.inputs || [])) {
                const w = Math.max(1, inp.width || 1);
                const lv = inp._logicValue instanceof LogicValue
                    ? inp._logicValue
                    : LogicValue.createKnown(w, Number(inp.value) || 0);
                drivenValues.set(L.pinKey(inp.id, 'out'), lv);
            }
            for (const c of (doc.consts || [])) {
                const w = Math.max(1, c.width || 1);
                drivenValues.set(L.pinKey(c.id, 'out'), LogicValue.createKnown(w, Number(c.value) || 0));
            }
            // Seed fully-wired scalar basic gates from previous state or alternating parity
            // so bistable latches retain state and odd inverter rings oscillate instead of sticking at E
            const basicSet = new Set(['NOT', 'BUF', 'AND', 'NAND', 'OR', 'NOR', 'XOR', 'XNOR']);
            (doc.gates || []).forEach((g, idx) => {
                if (!basicSet.has(g.type)) return;
                if ((g.width || 1) !== 1 || (g.outputMode && g.outputMode !== '01')) return;
                const fanIn = L.normalizeFanIn(g.type, g.fanIn, g, doc);
                let allWired = true;
                for (let i = 0; i < fanIn; i++) {
                    if (!wiredTargetPins.has(L.pinKey(g.id, `in${i}`))) {
                        allWired = false;
                        break;
                    }
                }
                if (!allWired) return;
                const seedBit = g._lastLive !== undefined ? (g._lastLive ? 1 : 0) : (idx % 2);
                drivenValues.set(L.pinKey(g.id, 'out'), seedBit ? LogicValue.TRUE : LogicValue.FALSE);
            });
        };
        seedSources();

        const evalGateToDriven = (g, resolvedPinValues, allowClockUpdate, evalOpts = baseEvalOpts) => {
            const spec = L.BLOCK_SPECS[g.type] || L.getBlockSpec(g, doc);
            const isClocked = Boolean(spec && spec.clocked);
            const doUpdate = allowClockUpdate && updateStateful;

            if (spec) {
                const inMap = new Map();
                for (const inp of (spec.inputs || [])) {
                    const pk = L.pinKey(g.id, inp.pin);
                    const pv = resolvedPinValues.get(pk);
                    if (pv && pv !== LogicValue.NIL) inMap.set(inp.pin, pv);
                }
                const outMap = isClocked && !allowClockUpdate
                    ? (() => {
                        const seed = getStatefulSeedOutputs(g);
                        const m = {};
                        if (L.BLOCK_SPECS[g.type]) {
                            for (const o of (spec.outputs || [])) {
                                m[o.pin] = seed.pinLives[o.pin] ? LogicValue.TRUE : LogicValue.FALSE;
                            }
                        } else {
                            // Extended clocked blocks seed from current state
                            return evalExtendedBlock(g, spec, inMap, doc, evalOpts, false);
                        }
                        return m;
                    })()
                    : evalExtendedBlock(g, spec, inMap, doc, evalOpts, doUpdate);

                let changed = false;
                for (const [pinName, lv] of Object.entries(outMap)) {
                    const pk = L.pinKey(g.id, pinName);
                    const prev = drivenValues.get(pk);
                    if (!LogicValue.equal(prev, lv)) {
                        drivenValues.set(pk, lv);
                        changed = true;
                    }
                }
                return changed;
            }

            // Basic gate (AND/OR/NOT/NAND/NOR/XOR/XNOR/BUF)
            const fanIn = L.normalizeFanIn(g.type, g.fanIn, g, doc);
            const w = Math.max(1, g.width || 1);
            const inVals = [];
            for (let i = 0; i < fanIn; i++) {
                const pv = resolvedPinValues.get(L.pinKey(g.id, `in${i}`));
                inVals.push(pv && pv !== LogicValue.NIL ? pv : LogicValue.createUnknown(w));
            }
            const outLv = evalExtendedLogicGate(g, inVals);
            if (updateStateful && outLv.isFullyDefined() && w === 1) {
                g._lastLive = outLv.toInt() & 1;
            }
            const pk = L.pinKey(g.id, 'out');
            const prev = drivenValues.get(pk);
            if (!LogicValue.equal(prev, outLv)) {
                drivenValues.set(pk, outLv);
                return true;
            }
            return false;
        };

        // Run Propagator (event-driven unit-delay) or relaxation
        const prop = opts.propagator || new LogicPropagator.Propagator({ simLimit, simRandomShift });
        let isOscillating = false;
        let oscPoints = new Set();
        let netRes = resolver.resolveNets(drivenValues);

        const runCombinationalSettle = () => {
            if (opts.evalMode === 'event' || opts.usePropagator || opts.singleStep) {
                if (!opts.propagator) {
                    prop.reset();
                }
                // Schedule initial evaluation for all gates
                for (const g of (doc.gates || [])) {
                    prop.schedule('root', g.id, 'eval', null, null, Math.max(1, g.delay || 1));
                }

                // Wire net-dependent sinks for propagation
                const netSinks = new Map(); // netId -> Set<gateId>
                for (const g of (doc.gates || [])) {
                    const gPins = L.nodePins(g, 'gate', doc);
                    for (const p of gPins) {
                        if (p.role === 'in' || p.role === 'io') {
                            const b = compiledNets.pinToBundle.get(p.key);
                            if (b) {
                                if (!netSinks.has(b.netId)) netSinks.set(b.netId, new Set());
                                netSinks.get(b.netId).add(g.id);
                            }
                        }
                    }
                }

                const prevSplitterPinValues = new Map();
                for (const g of (doc.gates || [])) {
                    if (g.type !== 'SPLITTER') continue;
                    for (const p of L.nodePins(g, 'gate', doc)) {
                        prevSplitterPinValues.set(p.key, netRes.pinValues.get(p.key));
                    }
                }

                prop.onEvalComponents = (dirtyTargets, _evs, pInst) => {
                    netRes = resolver.resolveNets(drivenValues);
                    for (const gid of dirtyTargets) {
                        const g = nodeObjById.get(gid);
                        if (!g || nodeKindById.get(gid) !== 'gate') continue;
                        if (g.type === 'SPLITTER') {
                            const gPins = L.nodePins(g, 'gate', doc);
                            for (const p of gPins) {
                                const currLv = netRes.pinValues.get(p.key);
                                const prevLv = prevSplitterPinValues.get(p.key);
                                if (!LogicValue.equal(prevLv, currLv)) {
                                    prevSplitterPinValues.set(p.key, currLv);
                                    const b = compiledNets.pinToBundle.get(p.key);
                                    if (b && netSinks.has(b.netId)) {
                                        for (const sinkId of netSinks.get(b.netId)) {
                                            if (sinkId === gid) continue;
                                            pInst.schedule('root', sinkId, p.pin, currLv, gid, Math.max(1, g.delay || 1));
                                        }
                                    }
                                }
                            }
                            continue;
                        }
                        const changed = evalGateToDriven(g, netRes.pinValues, false);
                        if (changed) {
                            const gPins = L.nodePins(g, 'gate', doc);
                            for (const p of gPins) {
                                if (p.role === 'out' || p.role === 'io') {
                                    const b = compiledNets.pinToBundle.get(p.key);
                                    if (b && netSinks.has(b.netId)) {
                                        for (const sinkId of netSinks.get(b.netId)) {
                                            pInst.schedule('root', sinkId, p.pin, drivenValues.get(p.key), gid, Math.max(1, g.delay || 1));
                                        }
                                    }
                                }
                            }
                        }
                    }
                    netRes = resolver.resolveNets(drivenValues);
                };

                if (opts.singleStep) {
                    prop.step();
                } else {
                    const pRes = prop.propagate();
                    isOscillating = Boolean(pRes.isOscillating);
                    oscPoints = pRes.oscPoints || new Set();
                }
            } else {
                const maxIter = Math.min(simLimit, Math.max(32, (doc.gates || []).length * 4 + 16));
                let converged = false;
                let lastChangedGates = new Set();
                for (let iter = 0; iter < maxIter; iter++) {
                    const iterChanged = new Set();
                    for (const g of (doc.gates || [])) {
                        if (evalGateToDriven(g, netRes.pinValues, false)) iterChanged.add(g.id);
                    }
                    netRes = resolver.resolveNets(drivenValues);
                    if (iterChanged.size === 0) {
                        converged = true;
                        break;
                    }
                    lastChangedGates = iterChanged;
                }
                if (!converged) {
                    isOscillating = true;
                    for (const gid of lastChangedGates) oscPoints.add(`root:${gid}:out`);
                }
            }
        };

        runCombinationalSettle();

        // Phase B: Synchronous clocked & stateful commit passes (if not single-step)
        if (!opts.singleStep && updateStateful) {
            const ONE_SHOT_TICK_TYPES = new Set(['POWER_ON_RESET', 'RTC']);
            const LATCH_STATEFUL_TYPES = new Set(['SR_LATCH', 'D_LATCH', 'TIMER555', 'SUBCIRCUIT']);
            const clockedOrStatefulGates = [];
            const oneShotTickGates = [];
            for (const g of (doc.gates || [])) {
                const sp = L.BLOCK_SPECS[g.type] || L.getBlockSpec(g, doc);
                if (!sp) continue;
                if (ONE_SHOT_TICK_TYPES.has(g.type)) {
                    oneShotTickGates.push(g);
                } else if (sp.clocked || LATCH_STATEFUL_TYPES.has(g.type)) {
                    clockedOrStatefulGates.push(g);
                }
            }
            for (let pass = 0; pass < 16 && clockedOrStatefulGates.length > 0; pass++) {
                let anyClockedChange = false;
                const passOpts = pass > 0 ? { ...baseEvalOpts, _isRepeatPass: true } : baseEvalOpts;
                for (const g of clockedOrStatefulGates) {
                    if (evalGateToDriven(g, netRes.pinValues, true, passOpts)) anyClockedChange = true;
                }
                netRes = resolver.resolveNets(drivenValues);
                if (!anyClockedChange) break;
                runCombinationalSettle();
            }
            if (!opts._isRepeatPass && oneShotTickGates.length > 0) {
                let anyOneShotChange = false;
                for (const g of oneShotTickGates) {
                    if (evalGateToDriven(g, netRes.pinValues, true, baseEvalOpts)) anyOneShotChange = true;
                }
                netRes = resolver.resolveNets(drivenValues);
                if (anyOneShotChange) {
                    runCombinationalSettle();
                }
            }
        }

        if (cycleRef.detected) {
            isOscillating = true;
            for (const g of (doc.gates || [])) {
                if (g._subcircuitCycle) oscPoints.add(`root:${g.id}:out`);
            }
        }

        // Scope oscillation taint strictly to oscillating gates and their downstream dependents
        const loopNodeIds = new Set();
        if (isOscillating) {
            const oscSeeds = [];
            for (const pt of oscPoints) {
                const parts = String(pt).split(':');
                const nid = parts.length >= 2 ? parts[1] : parts[0];
                if (nid && !loopNodeIds.has(nid)) {
                    loopNodeIds.add(nid);
                    oscSeeds.push(nid);
                }
            }
            if (oscSeeds.length === 0) {
                for (const id of allIds) loopNodeIds.add(id);
            } else {
                const downAdj = new Map();
                for (const w of (doc.wires || [])) {
                    const fn = w.from?.nodeId, tn = w.to?.nodeId;
                    if (!fn || !tn) continue;
                    if (!downAdj.has(fn)) downAdj.set(fn, []);
                    downAdj.get(fn).push(tn);
                }
                for (let qi = 0; qi < oscSeeds.length; qi++) {
                    const nexts = downAdj.get(oscSeeds[qi]) || [];
                    for (const tn of nexts) {
                        if (!loopNodeIds.has(tn)) {
                            loopNodeIds.add(tn);
                            oscSeeds.push(tn);
                        }
                    }
                }
            }
        }

        // Build return nodes & wires maps matching evaluateCircuit contract
        const nodes = new Map();
        const wires = new Map();
        let hasSequential = false;

        for (const inp of (doc.inputs || [])) {
            const pk = L.pinKey(inp.id, 'out');
            const lv = netRes.pinValues.get(pk) || LogicValue.createKnown(inp.width || 1, Number(inp.value) || 0);
            const m = maskById.get(inp.id) ?? (VAR_MASKS[inp.name] ?? (inp.value ? FULL_MASK : 0));
            const live = lv.isFullyDefined() ? lv.toInt() : null;
            nodes.set(inp.id, {
                id: inp.id, kind: 'input', valid: lv.isFullyDefined(), floating: lv.isUnknown(),
                loop: false, mask: m, live, logicValue: lv, depth: 0
            });
        }
        for (const c of (doc.consts || [])) {
            const pk = L.pinKey(c.id, 'out');
            const lv = netRes.pinValues.get(pk) || LogicValue.createKnown(c.width || 1, Number(c.value) || 0);
            const live = lv.isFullyDefined() ? lv.toInt() : null;
            nodes.set(c.id, {
                id: c.id, kind: 'const', valid: lv.isFullyDefined(), floating: lv.isUnknown(),
                loop: false, mask: live ? FULL_MASK : 0, live, logicValue: lv, depth: 0
            });
        }
        function isSubcircuitSequential(subId, visited = new Set()) {
            if (!subId || visited.has(subId)) return false;
            const subDef = doc?.subcircuits?.[subId];
            if (!subDef || !subDef.doc) return false;
            const nextVisited = new Set(visited);
            nextVisited.add(subId);
            for (const cg of (subDef.doc.gates || [])) {
                if (cg.type === 'SUBCIRCUIT') {
                    if (isSubcircuitSequential(cg.subcircuitId || cg.props?.subcircuitId, nextVisited)) return true;
                } else {
                    const cSpec = L.BLOCK_SPECS[cg.type] || L.getBlockSpec(cg, subDef.doc);
                    if (cSpec && cSpec.stateful) return true;
                }
            }
            return false;
        }
        for (const g of (doc.gates || [])) {
            const spec = L.BLOCK_SPECS[g.type] || L.getBlockSpec(g, doc);
            if (g.type === 'SUBCIRCUIT') {
                if (isSubcircuitSequential(g.subcircuitId || g.props?.subcircuitId)) hasSequential = true;
            } else if (spec && spec.stateful) {
                hasSequential = true;
            }
            const outPins = spec ? (spec.outputs || []) : [{ pin: 'out' }];
            const pinLives = {};
            const pinMasks = {};
            const pinLogicValues = {};
            for (const o of outPins) {
                const lv = netRes.pinValues.get(L.pinKey(g.id, o.pin)) || drivenValues.get(L.pinKey(g.id, o.pin)) || LogicValue.UNKNOWN;
                pinLogicValues[o.pin] = lv;
                pinLives[o.pin] = lv.isFullyDefined() ? lv.toInt() : null;
                pinMasks[o.pin] = lv.isFullyDefined() && lv.toInt() ? FULL_MASK : 0;
            }
            const mainLv = pinLogicValues.out || netRes.pinValues.get(L.pinKey(g.id, 'io')) || LogicValue.UNKNOWN;
            const nodeInLoop = loopNodeIds.has(g.id);
            const isValid = !nodeInLoop && !mainLv.isUnknown() && !mainLv.isErrorValue();
            nodes.set(g.id, {
                id: g.id,
                kind: 'gate',
                valid: isValid,
                floating: !nodeInLoop && mainLv.isUnknown(),
                loop: nodeInLoop,
                mask: pinMasks.out ?? 0,
                live: isValid && mainLv.isFullyDefined() ? mainLv.toInt() : null,
                logicValue: mainLv,
                pinMasks,
                pinLives,
                pinLogicValues,
                state: g.state ? { ...g.state } : null,
                depth: 1
            });
        }
        for (const out of (doc.outputs || [])) {
            const pk = L.pinKey(out.id, 'in0');
            const lv = netRes.pinValues.get(pk) || LogicValue.createUnknown(out.width || 1);
            const hasIncoming = (doc.wires || []).some(w => w.to?.nodeId === out.id && w.to?.pin === 'in0');
            const outInLoop = loopNodeIds.has(out.id);
            const isValid = hasIncoming && !outInLoop && lv.isFullyDefined();
            const live = isValid ? lv.toInt() : null;
            nodes.set(out.id, {
                id: out.id,
                kind: 'output',
                valid: isValid,
                floating: !outInLoop && (!hasIncoming || lv.isUnknown()),
                loop: outInLoop,
                mask: live ? FULL_MASK : 0,
                live,
                logicValue: lv,
                depth: 1
            });
        }
        for (const w of (doc.wires || [])) {
            const fk = L.pinKey(w.from?.nodeId, w.from?.pin);
            const lv = netRes.pinValues.get(fk) || LogicValue.UNKNOWN;
            const wireInLoop = loopNodeIds.has(w.from?.nodeId);
            const isValid = !wireInLoop && lv.isFullyDefined();
            wires.set(w.id, {
                id: w.id,
                valid: isValid,
                loop: wireInLoop,
                floating: !wireInLoop && lv.isUnknown(),
                live: isValid ? lv.toInt() : null,
                logicValue: lv,
                mask: isValid && lv.toInt() ? FULL_MASK : 0
            });
        }

        const bomStats = computeBomStatistics(doc);
        const computeSubTransistors = (subId, visited = new Set()) => {
            if (!subId || visited.has(subId)) return 0;
            const subDef = doc?.subcircuits?.[subId];
            if (!subDef || !subDef.doc) return 0;
            const nextV = new Set(visited);
            nextV.add(subId);
            let sum = 0;
            for (const cg of (subDef.doc.gates || [])) {
                if (cg.type === 'SUBCIRCUIT') {
                    sum += computeSubTransistors(cg.subcircuitId || cg.props?.subcircuitId, nextV);
                } else {
                    const cfn = L.CMOS_TRANSISTORS && L.CMOS_TRANSISTORS[cg.type];
                    sum += cfn ? cfn(L.normalizeFanIn(cg.type, cg.fanIn, cg, subDef.doc)) : 4;
                }
            }
            return sum;
        };
        let transistors = 0;
        for (const g of (doc.gates || [])) {
            if (g.type === 'SUBCIRCUIT') {
                transistors += computeSubTransistors(g.subcircuitId || g.props?.subcircuitId);
            } else {
                const fn = L.CMOS_TRANSISTORS && L.CMOS_TRANSISTORS[g.type];
                transistors += fn ? fn(L.normalizeFanIn(g.type, g.fanIn, g, doc)) : 4;
            }
        }

        return {
            hasLoop: isOscillating,
            hasFeedback: false,
            hasSequential,
            isOscillating,
            oscPoints,
            loopNodeIds,
            order: allIds,
            row16: activeRow16(doc),
            nodes,
            wires,
            pinValues: netRes.pinValues,
            netValues: netRes.bundleValues,
            widthErrors: netRes.widthMismatches || [],
            widthMismatches: netRes.widthMismatches || [],
            bomStats,
            propagator: prop,
            stats: {
                gates: (doc.gates || []).length,
                inputs: (doc.inputs || []).length,
                outputs: (doc.outputs || []).length,
                wires: (doc.wires || []).length,
                depth: 1,
                transistors
            }
        };
    }

    // -------------------------------------------------------------------------
    // Main evaluateCircuit (Fast Scalar Path + Seamless Extended Dispatch)
    // -------------------------------------------------------------------------

    function evaluateCircuit(doc, opts = {}) {
        if (needsExtendedEngine(doc, opts)) {
            return evaluateExtendedCircuit(doc, opts);
        }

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
            if (!clockedIds.has(u) && !clockedIds.has(v)) {
                outgoing.get(u).push({ toId: v, wire: w });
                inDegree.set(v, (inDegree.get(v) || 0) + 1);
            }
        }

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
                const fanIn = L.normalizeFanIn(obj.type, obj.fanIn, obj, doc);
                const spec = L.BLOCK_SPECS && L.BLOCK_SPECS[obj.type];
                const negMask = obj.negatedMask || 0;
                const inMasks = [];
                const inLives = [];
                const pinMaskAt = new Array(fanIn).fill(null);
                const pinLiveAt = new Array(fanIn).fill(null);
                let floating = false;
                let loopTainted = false;
                let maxParentDepth = 0;

                for (let idx = 0; idx < fanIn; idx++) {
                    const inpSpec = spec && spec.inputs ? spec.inputs[idx] : null;
                    const w = incomingByPin.get(L.pinKey(id, `in${idx}`));
                    if (!w) {
                        if (inpSpec && inpSpec.optional) {
                            const dv = inpSpec.defaultVal ? 1 : 0;
                            const dm = dv ? FULL_MASK : 0;
                            inMasks.push(dm);
                            inLives.push(dv);
                            pinMaskAt[idx] = dm;
                            pinLiveAt[idx] = dv;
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
                        let m = getSourcePinMask(src, w.from.pin);
                        let v = getSourcePinLive(src, w.from.pin);
                        if (!spec && ((negMask >>> idx) & 1)) {
                            m = (~m) & FULL_MASK;
                            v = v ? 0 : 1;
                        }
                        inMasks.push(m);
                        inLives.push(v);
                        pinMaskAt[idx] = m;
                        pinLiveAt[idx] = v;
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

                // Selected-channel pass-through for MUX2/MUX4/MUX8 when unselected data pins float (Z)
                if ((floating || inMasks.length < fanIn) && (obj.type === 'MUX2' || obj.type === 'MUX4' || obj.type === 'MUX8')) {
                    const nData = obj.type === 'MUX2' ? 2 : obj.type === 'MUX4' ? 4 : 8;
                    const nSel = obj.type === 'MUX2' ? 1 : obj.type === 'MUX4' ? 2 : 3;
                    let allSelValid = true;
                    let selIdx = 0;
                    for (let si = 0; si < nSel; si++) {
                        if (pinLiveAt[nData + si] === null) { allSelValid = false; break; }
                        selIdx = (selIdx << 1) | (pinLiveAt[nData + si] ? 1 : 0);
                    }
                    if (allSelValid && pinLiveAt[selIdx] !== null) {
                        const bit = pinLiveAt[selIdx] ? 1 : 0;
                        const mask = pinMaskAt[selIdx] ?? (bit ? FULL_MASK : 0);
                        if (updateStateful) obj._lastLive = bit;
                        return {
                            id, kind, valid: true, floating: false, loop: false,
                            mask, live: bit, pinMasks: { out: mask }, pinLives: { out: bit },
                            depth: maxParentDepth + 1
                        };
                    }
                }

                // Dominant-input check for basic gates when another input floats (Z)
                if ((floating || inMasks.length < fanIn) && !spec && inMasks.length > 0) {
                    if (obj.type === 'AND' || obj.type === 'NAND') {
                        const hasConstZero = inMasks.some((m, i) => m === 0 && inLives[i] === 0);
                        if (hasConstZero) {
                            const bit = obj.type === 'NAND' ? 1 : 0;
                            const mask = bit ? FULL_MASK : 0;
                            if (updateStateful) obj._lastLive = bit;
                            return {
                                id, kind, valid: true, floating: false, loop: false,
                                mask, live: bit, pinMasks: { out: mask }, pinLives: { out: bit },
                                depth: maxParentDepth + 1
                            };
                        }
                    } else if (obj.type === 'OR' || obj.type === 'NOR') {
                        const hasConstOne = inMasks.some((m, i) => m === FULL_MASK && inLives[i] === 1);
                        if (hasConstOne) {
                            const bit = obj.type === 'NOR' ? 0 : 1;
                            const mask = bit ? FULL_MASK : 0;
                            if (updateStateful) obj._lastLive = bit;
                            return {
                                id, kind, valid: true, floating: false, loop: false,
                                mask, live: bit, pinMasks: { out: mask }, pinLives: { out: bit },
                                depth: maxParentDepth + 1
                            };
                        }
                    }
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
                const gateOpts = { xorMode: obj.xorMode || 'odd' };
                const mask = evalGateMask(obj.type, inMasks, gateOpts);
                const live = evalGateLive(obj.type, inLives, gateOpts);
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
            for (const id of combOrder) {
                evalSingleNode(id, false);
            }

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

        evalCombinationalPass();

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

        // Populate pinValues Map<pinKey, LogicValue>
        const pinValues = new Map();
        for (const [id, res] of nodes.entries()) {
            const kind = res.kind;
            if (kind === 'input' || kind === 'const') {
                pinValues.set(L.pinKey(id, 'out'), liveToLogicValue(res.live, 1));
            } else if (kind === 'output') {
                pinValues.set(L.pinKey(id, 'in0'), res.loop ? LogicValue.ERROR : liveToLogicValue(res.live, 1));
            } else if (kind === 'gate') {
                const obj = nodeObjById.get(id);
                const spec = L.BLOCK_SPECS?.[obj.type];
                if (spec) {
                    for (const o of spec.outputs) {
                        const lv = res.loop ? LogicValue.ERROR : liveToLogicValue(res.pinLives ? res.pinLives[o.pin] : res.live, 1);
                        pinValues.set(L.pinKey(id, o.pin), lv);
                    }
                } else {
                    pinValues.set(L.pinKey(id, 'out'), res.loop ? LogicValue.ERROR : liveToLogicValue(res.live, 1));
                }
            }
        }
        for (const w of doc.wires) {
            const fk = L.pinKey(w.from?.nodeId, w.from?.pin);
            const tk = L.pinKey(w.to?.nodeId, w.to?.pin);
            if (pinValues.has(fk) && !pinValues.has(tk)) {
                pinValues.set(tk, pinValues.get(fk));
            }
        }

        let maxDepth = 0;
        let transistors = 0;
        let hasSequential = hasFeedback;
        for (const g of doc.gates) {
            const n = nodes.get(g.id);
            if (n && n.depth > maxDepth) maxDepth = n.depth;
            const fn = L.CMOS_TRANSISTORS[g.type];
            transistors += fn ? fn(L.normalizeFanIn(g.type, g.fanIn, g, doc)) : 4;
            if (L.BLOCK_SPECS && L.BLOCK_SPECS[g.type]?.stateful) hasSequential = true;
        }

        const oscPoints = new Set();
        if (hasLoop) {
            for (const lid of loopNodeIds) oscPoints.add(`root:${lid}:out`);
        }

        return {
            hasLoop,
            hasFeedback,
            hasSequential,
            isOscillating: hasLoop,
            oscPoints,
            loopNodeIds,
            order,
            row16,
            nodes,
            wires,
            pinValues,
            netValues: new Map(),
            widthErrors: [],
            widthMismatches: [],
            bomStats: computeBomStatistics(doc),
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

    function extractTruthTable(doc, evaluation = evaluateCircuit(doc), opts = {}) {
        const { sortedInputs, shiftByName } = getInputShiftMap(doc);
        const sortedOutputs = [...(doc?.outputs || [])].sort((a, b) => {
            const ia = L.OUTPUT_NAMES.indexOf(a.name);
            const ib = L.OUTPUT_NAMES.indexOf(b.name);
            if (ia >= 0 && ib >= 0) return ia - ib;
            if (ia >= 0) return -1;
            if (ib >= 0) return 1;
            return String(a.name).localeCompare(String(b.name));
        });
        const vars = sortedInputs.map(i => i.name);

        // Guard against memory or multi-bit bus circuits
        const hasMemory = (doc?.gates || []).some(g => ['RAM', 'DUAL_RAM', 'ROM'].includes(g.type));
        if (hasMemory) {
            return {
                unsupportedReason: 'memory',
                vars,
                inputs: sortedInputs,
                outputs: sortedOutputs,
                rows: [],
                outputSummaries: new Map()
            };
        }
        const hasMultiBit =
            (doc?.inputs || []).some(i => (i.width || 1) > 1) ||
            (doc?.outputs || []).some(o => (o.width || 1) > 1) ||
            (doc?.consts || []).some(c => (c.width || 1) > 1) ||
            (doc?.gates || []).some(g => (g.width || 1) > 1 || g.type === 'SPLITTER' || g.type === 'BIT_EXTENDER');
        if (hasMultiBit) {
            return {
                unsupportedReason: 'multi-bit',
                vars,
                inputs: sortedInputs,
                outputs: sortedOutputs,
                rows: [],
                outputSummaries: new Map()
            };
        }

        const k = vars.length;
        const maxAutoVars = Math.max(1, Math.min(12, (opts.maxAutoVars != null ? opts.maxAutoVars : 6) | 0));
        const maxVars = Math.min(k, maxAutoVars);
        const rowCount = 1 << maxVars;
        const rows = [];

        const hasExtendedGate = (doc?.gates || []).some(g => EXTENDED_WIRE_TYPES.has(g.type) || (g.negatedMask || 0) !== 0 || g.xorMode === 'one');
        const useDirectEval = k > 4 || hasExtendedGate;

        const dontCaresOpt = opts.dontCares || null;
        const isDontCareRow = (outName, idx) => {
            if (!dontCaresOpt) return false;
            const entry = dontCaresOpt instanceof Map ? dontCaresOpt.get(outName) : dontCaresOpt[outName];
            if (!entry) return false;
            if (entry instanceof Set) return entry.has(idx);
            if (Array.isArray(entry)) return entry.includes(idx);
            if (typeof entry === 'number') return Boolean((entry >>> idx) & 1);
            return false;
        };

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
                maxterms: [],
                dontCares: [],
                truthBits: []
            });
        }

        const savedValues = sortedInputs.map(inp => inp.value);
        const savedLogicValues = sortedInputs.map(inp => inp._logicValue);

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
                for (let j = 0; j < k; j++) {
                    sortedInputs[j].value = inputBits[j];
                    sortedInputs[j]._logicValue = undefined;
                }
                rowEval = evaluateCircuit(doc, { updateStateful: false });
            }

            const outValues = {};
            for (const out of sortedOutputs) {
                const summary = outputSummaries.get(out.name);
                if (isDontCareRow(out.name, idx)) {
                    outValues[out.name] = '-';
                    summary.dontCares.push(idx);
                    summary.truthBits.push('-');
                } else if (useDirectEval) {
                    const rn = rowEval.nodes.get(out.id);
                    if (rn && rn.loop) {
                        outValues[out.name] = '↻';
                        summary.truthBits.push('↻');
                        summary._sawLoop = true;
                    } else if (!rn || !rn.valid || rn.live === null || rn.live === undefined) {
                        outValues[out.name] = '?';
                        summary.truthBits.push('?');
                        summary._sawFloating = true;
                    } else {
                        const bit = rn.live ? 1 : 0;
                        outValues[out.name] = bit;
                        summary.truthBits.push(bit);
                        if (bit === 1) summary.minterms.push(idx);
                        else summary.maxterms.push(idx);
                    }
                } else if (summary.valid) {
                    const bit = (summary.mask16 >> r16) & 1;
                    outValues[out.name] = bit;
                    summary.truthBits.push(bit);
                    if (bit === 1) summary.minterms.push(idx);
                    else summary.maxterms.push(idx);
                } else if (summary.loop) {
                    outValues[out.name] = '↻';
                    summary.truthBits.push('↻');
                } else {
                    outValues[out.name] = '?';
                    summary.truthBits.push('?');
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
            for (let j = 0; j < k; j++) {
                sortedInputs[j].value = savedValues[j];
                if (savedLogicValues[j] !== undefined) sortedInputs[j]._logicValue = savedLogicValues[j];
                else delete sortedInputs[j]._logicValue;
            }
            for (const out of sortedOutputs) {
                const summary = outputSummaries.get(out.name);
                if (summary._sawLoop) {
                    summary.loop = true;
                    summary.valid = false;
                    summary.floating = false;
                } else if (summary._sawFloating) {
                    summary.floating = true;
                    summary.valid = false;
                    summary.loop = false;
                } else {
                    summary.valid = true;
                    summary.floating = false;
                    summary.loop = false;
                    if (k <= 4) {
                        let mask16 = 0;
                        const shifts = sortedInputs.map(inp => shiftByName.get(inp.name));
                        for (let rowIdx = 0; rowIdx < rows.length; rowIdx++) {
                            const row = rows[rowIdx];
                            if (row.outputs[out.name] !== 1) continue;
                            for (let r = 0; r < 16; r++) {
                                let match = true;
                                for (let j = 0; j < k; j++) {
                                    const sh = shifts[j];
                                    if (sh !== undefined && sh !== null && (((r >> sh) & 1) !== row.inputBits[j])) {
                                        match = false;
                                        break;
                                    }
                                }
                                if (match) mask16 |= (1 << r);
                            }
                        }
                        summary.mask16 = mask16 & FULL_MASK;
                    }
                }
                delete summary._sawLoop;
                delete summary._sawFloating;
            }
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
        extractTruthTable,
        computeBomStatistics
    });

    if (typeof module !== 'undefined' && module.exports) {
        module.exports = L;
    }
})(typeof window !== 'undefined' ? window : globalThis);
