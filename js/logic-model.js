(function (root) {
    'use strict';
    const L = root.LogicLab || (root.LogicLab = {});

    const GRID = 24;
    const INPUT_NAMES = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M', 'N', 'O', 'P'];
    const OUTPUT_NAMES = ['Y0', 'Y1', 'Y2', 'Y3', 'Y4', 'Y5', 'Y6', 'Y7', 'Y8', 'Y9', 'Y10', 'Y11', 'Y12', 'Y13', 'Y14', 'Y15'];
    const EXTENDED_INPUT_NAMES = Array.from({ length: 16 }, (_, i) => `IN${16 + i}`);
    const EXTENDED_OUTPUT_NAMES = Array.from({ length: 16 }, (_, i) => `OUT${16 + i}`);
    const MAX_INPUTS = INPUT_NAMES.length;
    const MAX_OUTPUTS = OUTPUT_NAMES.length;

    const GATE_TYPES = [
        'AND', 'OR', 'NOT', 'NAND', 'NOR', 'XOR', 'XNOR', 'BUF',
        'HA', 'FA', 'MUX2', 'MUX4', 'DEMUX2', 'DEMUX4', 'DEMUX8', 'ENC42', 'DEC24', 'COMP2',
        'CLOCK', 'TIMER555', 'SR_LATCH', 'D_LATCH',
        'SR_FF', 'D_FF', 'JK_FF', 'T_FF',
        'CNT4', 'BCD_CNT', 'RING4', 'JOHN4',
        'REG4', 'SREG4', 'SISO4', 'PISO4', 'USR4'
    ];

    const WIRING_TYPES = [
        'SPLITTER', 'TUNNEL', 'PULL_RESISTOR', 'BIT_EXTENDER',
        'POWER', 'GROUND', 'PROBE', 'DO_NOT_CONNECT',
        'TRANSMISSION_GATE', 'TRANSISTOR_LOGIC', 'POWER_ON_RESET'
    ];
    const EXT_GATE_TYPES = [
        'CONTROLLED_BUF', 'CONTROLLED_INV', 'ODD_PARITY', 'EVEN_PARITY', 'PLA'
    ];
    const ARITH_TYPES = [
        'ADDER_N', 'SUBTRACTOR_N', 'MULTIPLIER_N', 'DIVIDER_N',
        'NEGATOR_N', 'ABS_N', 'MINMAX_N', 'SQRT_N', 'POW_N',
        'SHIFTER_N', 'BIT_ADDER', 'BIT_FINDER', 'COMPARATOR_N',
        'BIN2BCD', 'BCD2SEG'
    ];
    const PLEXER_EXT_TYPES = [
        'MUX8', 'DEC38', 'PRI_ENC83', 'BIT_SELECTOR'
    ];
    const MEMORY_TYPES = [
        'RAM', 'DUAL_RAM', 'ROM', 'RANDOM', 'REGISTER_N', 'COUNTER_N', 'SHIFT_REG_N', 'RTC'
    ];
    const IO_TYPES = [
        'BUTTON', 'DIP_SWITCH', 'LED', 'LED_BAR', 'RGB_LED',
        'HEX_DIGIT', 'SEG7_DISPLAY', 'DOT_MATRIX', 'TTY', 'KEYBOARD', 'MATRIX_KEYPAD'
    ];
    const SUBCIRCUIT_TYPE = 'SUBCIRCUIT';

    const EXTENDED_GATE_TYPES = [
        ...WIRING_TYPES,
        ...EXT_GATE_TYPES,
        ...ARITH_TYPES,
        ...PLEXER_EXT_TYPES,
        ...MEMORY_TYPES,
        ...IO_TYPES,
        SUBCIRCUIT_TYPE
    ];
    const ALL_GATE_TYPES = [...GATE_TYPES, ...EXTENDED_GATE_TYPES];
    const EXTENDED_GATE_SET = new Set(EXTENDED_GATE_TYPES);
    const MULTI_DRIVER_TYPES = new Set([
        'SPLITTER', 'TUNNEL', 'PULL_RESISTOR', 'CONTROLLED_BUF', 'CONTROLLED_INV',
        'TRANSMISSION_GATE', 'TRANSISTOR_LOGIC', 'TRI_STATE', 'RAM', 'DUAL_RAM'
    ]);

    const BLOCK_TYPES = new Set([
        'HA', 'FA', 'MUX2', 'MUX4', 'DEMUX2', 'DEMUX4', 'DEMUX8', 'ENC42', 'DEC24', 'COMP2',
        'CLOCK', 'TIMER555', 'SR_LATCH', 'D_LATCH',
        'SR_FF', 'D_FF', 'JK_FF', 'T_FF',
        'CNT4', 'BCD_CNT', 'RING4', 'JOHN4',
        'REG4', 'SREG4', 'SISO4', 'PISO4', 'USR4'
    ]);
    const SINGLE_INPUT_GATES = new Set(['NOT', 'BUF']);
    const INVERTING_GATES = new Set(['NOT', 'NAND', 'NOR', 'XNOR', 'CONTROLLED_INV']);
    const MULTI_INPUT_GATES = new Set(['AND', 'OR', 'NAND', 'NOR', 'XOR', 'XNOR', 'ODD_PARITY', 'EVEN_PARITY']);

    const BLOCK_SPECS = {
        HA: {
            type: 'HA',
            label: 'HA',
            subLabel: 'Half Adder',
            category: 'arithmetic',
            accent: '#38bdf8',
            w: 88,
            h: 124,
            inputs: [
                { pin: 'in0', label: 'A', y: -24 },
                { pin: 'in1', label: 'B', y: 24 }
            ],
            outputs: [
                { pin: 'out', label: 'S', y: -24 },
                { pin: 'out1', label: 'C', y: 24 }
            ]
        },
        FA: {
            type: 'FA',
            label: 'FA',
            subLabel: 'Full Adder',
            category: 'arithmetic',
            accent: '#0ea5e9',
            w: 92,
            h: 144,
            inputs: [
                { pin: 'in0', label: 'A', y: -36 },
                { pin: 'in1', label: 'B', y: 0 },
                { pin: 'in2', label: 'Cin', y: 36 }
            ],
            outputs: [
                { pin: 'out', label: 'S', y: -24 },
                { pin: 'out1', label: 'Cout', y: 24 }
            ]
        },
        MUX2: {
            type: 'MUX2',
            label: 'MUX 2:1',
            subLabel: 'Data Selector',
            category: 'plexer',
            shape: 'mux',
            accent: '#a855f7',
            w: 72,
            h: 124,
            inputs: [
                { pin: 'in0', label: 'D0', y: -28 },
                { pin: 'in1', label: 'D1', y: 28 },
                { pin: 'in2', label: 'S', side: 'bottom', x: 0 }
            ],
            outputs: [
                { pin: 'out', label: 'Y', y: 0 }
            ]
        },
        MUX4: {
            type: 'MUX4',
            label: 'MUX 4:1',
            subLabel: '4-Ch Selector',
            category: 'plexer',
            shape: 'mux',
            accent: '#9333ea',
            w: 84,
            h: 180,
            inputs: [
                { pin: 'in0', label: 'D0', y: -54 },
                { pin: 'in1', label: 'D1', y: -18 },
                { pin: 'in2', label: 'D2', y: 18 },
                { pin: 'in3', label: 'D3', y: 54 },
                { pin: 'in4', label: 'S1', side: 'bottom', x: -12 },
                { pin: 'in5', label: 'S0', side: 'bottom', x: 12 }
            ],
            outputs: [
                { pin: 'out', label: 'Y', y: 0 }
            ]
        },
        DEMUX2: {
            type: 'DEMUX2',
            label: 'DEMUX 1:2',
            subLabel: '1:2 Distributor',
            category: 'plexer',
            shape: 'demux',
            accent: '#c026d3',
            w: 72,
            h: 124,
            inputs: [
                { pin: 'in0', label: 'D', y: 0 },
                { pin: 'in1', label: 'S', side: 'bottom', x: 0 }
            ],
            outputs: [
                { pin: 'out',  label: 'Y0', y: -28 },
                { pin: 'out1', label: 'Y1', y: 28 }
            ]
        },
        DEMUX4: {
            type: 'DEMUX4',
            label: 'DEMUX 1:4',
            subLabel: '1:4 Distributor',
            category: 'plexer',
            shape: 'demux',
            accent: '#c026d3',
            w: 84,
            h: 180,
            inputs: [
                { pin: 'in0', label: 'D', y: 0 },
                { pin: 'in1', label: 'S1', side: 'bottom', x: -12 },
                { pin: 'in2', label: 'S0', side: 'bottom', x: 12 }
            ],
            outputs: [
                { pin: 'out',  label: 'Y0', y: -54 },
                { pin: 'out1', label: 'Y1', y: -18 },
                { pin: 'out2', label: 'Y2', y: 18 },
                { pin: 'out3', label: 'Y3', y: 54 }
            ]
        },
        DEMUX8: {
            type: 'DEMUX8',
            label: 'DEMUX 1:8',
            subLabel: '1:8 Distributor',
            category: 'plexer',
            shape: 'demux',
            accent: '#c026d3',
            w: 92,
            h: 252,
            inputs: [
                { pin: 'in0', label: 'D', y: 0 },
                { pin: 'in1', label: 'S2', side: 'bottom', x: -24 },
                { pin: 'in2', label: 'S1', side: 'bottom', x: 0 },
                { pin: 'in3', label: 'S0', side: 'bottom', x: 24 }
            ],
            outputs: [
                { pin: 'out',  label: 'Y0', y: -84 },
                { pin: 'out1', label: 'Y1', y: -60 },
                { pin: 'out2', label: 'Y2', y: -36 },
                { pin: 'out3', label: 'Y3', y: -12 },
                { pin: 'out4', label: 'Y4', y: 12 },
                { pin: 'out5', label: 'Y5', y: 36 },
                { pin: 'out6', label: 'Y6', y: 60 },
                { pin: 'out7', label: 'Y7', y: 84 }
            ]
        },
        ENC42: {
            type: 'ENC42',
            label: 'ENC 4:2',
            subLabel: 'Priority Enc',
            category: 'plexer',
            accent: '#ec4899',
            w: 92,
            h: 164,
            inputs: [
                { pin: 'in0', label: 'D0', y: -48 },
                { pin: 'in1', label: 'D1', y: -16 },
                { pin: 'in2', label: 'D2', y: 16 },
                { pin: 'in3', label: 'D3', y: 48 }
            ],
            outputs: [
                { pin: 'out', label: 'Y1', y: -32 },
                { pin: 'out1', label: 'Y0', y: 0 },
                { pin: 'out2', label: 'V', y: 32 }
            ]
        },
        DEC24: {
            type: 'DEC24',
            label: 'DEC 2:4',
            subLabel: '2:4 Decoder',
            category: 'plexer',
            accent: '#6366f1',
            w: 92,
            h: 164,
            inputs: [
                { pin: 'in0', label: 'A1', y: -24 },
                { pin: 'in1', label: 'A0', y: 24 }
            ],
            outputs: [
                { pin: 'out', label: 'Y0', y: -48 },
                { pin: 'out1', label: 'Y1', y: -16 },
                { pin: 'out2', label: 'Y2', y: 16 },
                { pin: 'out3', label: 'Y3', y: 48 }
            ]
        },
        COMP2: {
            type: 'COMP2',
            label: 'COMP',
            subLabel: 'Magnitude',
            category: 'arithmetic',
            accent: '#14b8a6',
            w: 96,
            h: 148,
            inputs: [
                { pin: 'in0', label: 'A', y: -24 },
                { pin: 'in1', label: 'B', y: 24 }
            ],
            outputs: [
                { pin: 'out', label: 'A>B', y: -32 },
                { pin: 'out1', label: 'A=B', y: 0 },
                { pin: 'out2', label: 'A<B', y: 32 }
            ]
        },
        SR_LATCH: {
            type: 'SR_LATCH',
            label: 'SR',
            subLabel: 'SR Latch',
            category: 'sequential',
            accent: '#f59e0b',
            w: 84,
            h: 124,
            stateful: true,
            inputs: [
                { pin: 'in0', label: 'S', y: -24 },
                { pin: 'in1', label: 'R', y: 24 }
            ],
            outputs: [
                { pin: 'out', label: 'Q', y: -24 },
                { pin: 'out1', label: "Q'", y: 24 }
            ]
        },
        D_LATCH: {
            type: 'D_LATCH',
            label: 'D-LATCH',
            subLabel: 'Gated Memory',
            category: 'sequential',
            accent: '#10b981',
            w: 84,
            h: 124,
            stateful: true,
            inputs: [
                { pin: 'in0', label: 'D', y: -24 },
                { pin: 'in1', label: 'EN', y: 24 }
            ],
            outputs: [
                { pin: 'out', label: 'Q', y: -24 },
                { pin: 'out1', label: "Q'", y: 24, activeLow: true }
            ]
        },
        CLOCK: {
            type: 'CLOCK',
            label: 'CLK',
            subLabel: 'Clock Gen',
            category: 'sequential',
            accent: '#38bdf8',
            w: 92,
            h: 72,
            stateful: true,
            sourceBlock: true,
            inputs: [],
            outputs: [
                { pin: 'out', label: 'CLK', y: 0 }
            ]
        },
        SR_FF: {
            type: 'SR_FF',
            label: 'SR FF',
            subLabel: 'Edge SR',
            category: 'sequential',
            accent: '#f59e0b',
            w: 88,
            h: 136,
            stateful: true,
            clocked: true,
            inputs: [
                { pin: 'in0', label: 'S', y: -32 },
                { pin: 'in1', label: 'CLK', y: 0, clock: true },
                { pin: 'in2', label: 'R', y: 32 }
            ],
            outputs: [
                { pin: 'out', label: 'Q', y: -28 },
                { pin: 'out1', label: "Q'", y: 28, activeLow: true }
            ]
        },
        D_FF: {
            type: 'D_FF',
            label: 'D FF',
            subLabel: 'Pos-Edge D',
            category: 'sequential',
            accent: '#10b981',
            w: 88,
            h: 136,
            stateful: true,
            clocked: true,
            inputs: [
                { pin: 'in0', label: 'D', y: -28 },
                { pin: 'in1', label: 'CLK', y: 28, clock: true },
                { pin: 'in2', label: "CLR'", side: 'bottom', x: 0, activeLow: true, optional: true, defaultVal: 1 }
            ],
            outputs: [
                { pin: 'out', label: 'Q', y: -28 },
                { pin: 'out1', label: "Q'", y: 28, activeLow: true }
            ]
        },
        JK_FF: {
            type: 'JK_FF',
            label: 'JK FF',
            subLabel: 'Pos-Edge JK',
            category: 'sequential',
            accent: '#06b6d4',
            w: 88,
            h: 144,
            stateful: true,
            clocked: true,
            inputs: [
                { pin: 'in0', label: 'J', y: -36 },
                { pin: 'in1', label: 'CLK', y: 0, clock: true },
                { pin: 'in2', label: 'K', y: 36 },
                { pin: 'in3', label: "CLR'", side: 'bottom', x: 0, activeLow: true, optional: true, defaultVal: 1 }
            ],
            outputs: [
                { pin: 'out', label: 'Q', y: -28 },
                { pin: 'out1', label: "Q'", y: 28, activeLow: true }
            ]
        },
        T_FF: {
            type: 'T_FF',
            label: 'T FF',
            subLabel: 'Toggle FF',
            category: 'sequential',
            accent: '#8b5cf6',
            w: 88,
            h: 136,
            stateful: true,
            clocked: true,
            inputs: [
                { pin: 'in0', label: 'T', y: -28 },
                { pin: 'in1', label: 'CLK', y: 28, clock: true },
                { pin: 'in2', label: "CLR'", side: 'bottom', x: 0, activeLow: true, optional: true, defaultVal: 1 }
            ],
            outputs: [
                { pin: 'out', label: 'Q', y: -28 },
                { pin: 'out1', label: "Q'", y: 28, activeLow: true }
            ]
        },
        CNT4: {
            type: 'CNT4',
            label: 'CNT 4B',
            subLabel: 'Up/Dn Counter',
            category: 'sequential',
            accent: '#3b82f6',
            w: 108,
            h: 184,
            stateful: true,
            clocked: true,
            inputs: [
                { pin: 'in0', label: 'CLK', y: -48, clock: true },
                { pin: 'in1', label: 'EN',  y: -16, optional: true, defaultVal: 1 },
                { pin: 'in2', label: 'UP',  y: 16,  optional: true, defaultVal: 1 },
                { pin: 'in3', label: "CLR'", y: 48, activeLow: true, optional: true, defaultVal: 1 }
            ],
            outputs: [
                { pin: 'out',  label: 'Q0',  y: -56 },
                { pin: 'out1', label: 'Q1',  y: -28 },
                { pin: 'out2', label: 'Q2',  y: 0 },
                { pin: 'out3', label: 'Q3',  y: 28 },
                { pin: 'out4', label: 'RCO', y: 56 }
            ]
        },
        REG4: {
            type: 'REG4',
            label: 'REG 4B',
            subLabel: 'Parallel Reg',
            category: 'sequential',
            accent: '#0ea5e9',
            w: 108,
            h: 188,
            stateful: true,
            clocked: true,
            inputs: [
                { pin: 'in0', label: 'D0', y: -56 },
                { pin: 'in1', label: 'D1', y: -28 },
                { pin: 'in2', label: 'D2', y: 0 },
                { pin: 'in3', label: 'D3', y: 28 },
                { pin: 'in4', label: 'CLK', y: 56, clock: true },
                { pin: 'in5', label: 'LD', side: 'bottom', x: -16, optional: true, defaultVal: 1 },
                { pin: 'in6', label: "CLR'", side: 'bottom', x: 16, activeLow: true, optional: true, defaultVal: 1 }
            ],
            outputs: [
                { pin: 'out',  label: 'Q0', y: -48 },
                { pin: 'out1', label: 'Q1', y: -16 },
                { pin: 'out2', label: 'Q2', y: 16 },
                { pin: 'out3', label: 'Q3', y: 48 }
            ]
        },
        SREG4: {
            type: 'SREG4',
            label: 'SIPO 4B',
            subLabel: 'SIPO Shift Reg',
            category: 'sequential',
            accent: '#ec4899',
            w: 108,
            h: 168,
            stateful: true,
            clocked: true,
            inputs: [
                { pin: 'in0', label: 'SI',  y: -36 },
                { pin: 'in1', label: 'CLK', y: 0, clock: true },
                { pin: 'in2', label: "CLR'", y: 36, activeLow: true, optional: true, defaultVal: 1 }
            ],
            outputs: [
                { pin: 'out',  label: 'Q0', y: -48 },
                { pin: 'out1', label: 'Q1', y: -16 },
                { pin: 'out2', label: 'Q2', y: 16 },
                { pin: 'out3', label: 'Q3', y: 48 }
            ]
        },
        SISO4: {
            type: 'SISO4',
            label: 'SISO 4B',
            subLabel: 'SISO Shift Reg',
            category: 'sequential',
            accent: '#f43f5e',
            w: 104,
            h: 156,
            stateful: true,
            clocked: true,
            inputs: [
                { pin: 'in0', label: 'SI',  y: -36 },
                { pin: 'in1', label: 'CLK', y: 0, clock: true },
                { pin: 'in2', label: "CLR'", y: 36, activeLow: true, optional: true, defaultVal: 1 }
            ],
            outputs: [
                { pin: 'out', label: 'SO', y: 0 }
            ]
        },
        PISO4: {
            type: 'PISO4',
            label: 'PISO 4B',
            subLabel: 'PISO Shift Reg',
            category: 'sequential',
            accent: '#d946ef',
            w: 112,
            h: 192,
            stateful: true,
            clocked: true,
            inputs: [
                { pin: 'in0', label: 'D0', y: -64, optional: true, defaultVal: 0 },
                { pin: 'in1', label: 'D1', y: -38, optional: true, defaultVal: 0 },
                { pin: 'in2', label: 'D2', y: -12, optional: true, defaultVal: 0 },
                { pin: 'in3', label: 'D3', y: 14,  optional: true, defaultVal: 0 },
                { pin: 'in4', label: "SH/LD'", y: 40, optional: true, defaultVal: 1 },
                { pin: 'in5', label: 'CLK', y: 66, clock: true }
            ],
            outputs: [
                { pin: 'out', label: 'SO', y: 0 }
            ]
        },
        USR4: {
            type: 'USR4',
            label: 'USR 4B',
            subLabel: 'Universal Shift',
            category: 'sequential',
            accent: '#a855f7',
            w: 120,
            h: 216,
            stateful: true,
            clocked: true,
            inputs: [
                { pin: 'in0', label: 'D0', y: -76, optional: true, defaultVal: 0 },
                { pin: 'in1', label: 'D1', y: -52, optional: true, defaultVal: 0 },
                { pin: 'in2', label: 'D2', y: -28, optional: true, defaultVal: 0 },
                { pin: 'in3', label: 'D3', y: -4,  optional: true, defaultVal: 0 },
                { pin: 'in4', label: 'SR', y: 20,  optional: true, defaultVal: 0 },
                { pin: 'in5', label: 'SL', y: 44,  optional: true, defaultVal: 0 },
                { pin: 'in6', label: 'CLK', y: 68, clock: true },
                { pin: 'in7', label: "CLR'", y: 90, activeLow: true, optional: true, defaultVal: 1 },
                { pin: 'in8', label: 'S1', side: 'bottom', x: -16, optional: true, defaultVal: 0 },
                { pin: 'in9', label: 'S0', side: 'bottom', x: 16,  optional: true, defaultVal: 1 }
            ],
            outputs: [
                { pin: 'out',  label: 'Q0', y: -54 },
                { pin: 'out1', label: 'Q1', y: -18 },
                { pin: 'out2', label: 'Q2', y: 18 },
                { pin: 'out3', label: 'Q3', y: 54 }
            ]
        },
        RING4: {
            type: 'RING4',
            label: 'RING 4B',
            subLabel: 'Ring Counter',
            category: 'sequential',
            accent: '#14b8a6',
            w: 104,
            h: 168,
            stateful: true,
            clocked: true,
            inputs: [
                { pin: 'in0', label: 'CLK', y: -24, clock: true },
                { pin: 'in1', label: "CLR'", y: 24, activeLow: true, optional: true, defaultVal: 1 }
            ],
            outputs: [
                { pin: 'out',  label: 'Q0', y: -48 },
                { pin: 'out1', label: 'Q1', y: -16 },
                { pin: 'out2', label: 'Q2', y: 16 },
                { pin: 'out3', label: 'Q3', y: 48 }
            ]
        },
        JOHN4: {
            type: 'JOHN4',
            label: 'JOHN 4B',
            subLabel: 'Johnson Counter',
            category: 'sequential',
            accent: '#06b6d4',
            w: 104,
            h: 168,
            stateful: true,
            clocked: true,
            inputs: [
                { pin: 'in0', label: 'CLK', y: -24, clock: true },
                { pin: 'in1', label: "CLR'", y: 24, activeLow: true, optional: true, defaultVal: 1 }
            ],
            outputs: [
                { pin: 'out',  label: 'Q0', y: -48 },
                { pin: 'out1', label: 'Q1', y: -16 },
                { pin: 'out2', label: 'Q2', y: 16 },
                { pin: 'out3', label: 'Q3', y: 48 }
            ]
        },
        BCD_CNT: {
            type: 'BCD_CNT',
            label: 'BCD 0-9',
            subLabel: 'Decade Counter',
            category: 'sequential',
            accent: '#2563eb',
            w: 108,
            h: 184,
            stateful: true,
            clocked: true,
            inputs: [
                { pin: 'in0', label: 'CLK', y: -42, clock: true },
                { pin: 'in1', label: 'EN',  y: 0,   optional: true, defaultVal: 1 },
                { pin: 'in2', label: "CLR'", y: 42, activeLow: true, optional: true, defaultVal: 1 }
            ],
            outputs: [
                { pin: 'out',  label: 'Q0',  y: -56 },
                { pin: 'out1', label: 'Q1',  y: -28 },
                { pin: 'out2', label: 'Q2',  y: 0 },
                { pin: 'out3', label: 'Q3',  y: 28 },
                { pin: 'out4', label: 'RCO', y: 56 }
            ]
        },
        TIMER555: {
            type: 'TIMER555',
            label: 'NE555',
            subLabel: '555 Timer IC',
            category: 'sequential',
            accent: '#f97316',
            w: 100,
            h: 148,
            stateful: true,
            sourceBlock: true,
            inputs: [
                { pin: 'in0', label: "TRIG'", y: -36, activeLow: true, optional: true, defaultVal: 1 },
                { pin: 'in1', label: 'THRS',  y: 0,   optional: true, defaultVal: 0 },
                { pin: 'in2', label: "RST'",  y: 36,  activeLow: true, optional: true, defaultVal: 1 }
            ],
            outputs: [
                { pin: 'out',  label: 'OUT', y: -24 },
                { pin: 'out1', label: 'DIS', y: 24 }
            ]
        }
    };

    const EXTENDED_BLOCK_SPECS = {
        // Wiring & Switch-Level Components
        SPLITTER: {
            type: 'SPLITTER', label: 'SPLIT', subLabel: 'Bus Splitter', category: 'wiring',
            accent: '#38bdf8', w: 68, h: 112, defaultWidth: 4, multiDriver: true,
            inputs: [{ pin: 'in0', label: 'BUS', role: 'io', y: 0, width: 4 }],
            outputs: [
                { pin: 'out', label: '0..1', role: 'io', y: -24, width: 2 },
                { pin: 'out1', label: '2..3', role: 'io', y: 24, width: 2 }
            ]
        },
        TUNNEL: {
            type: 'TUNNEL', label: 'TUNNEL', subLabel: 'Net Tunnel', category: 'wiring',
            accent: '#06b6d4', w: 76, h: 36, multiDriver: true,
            inputs: [{ pin: 'io', label: '', role: 'io', side: 'left', y: 0 }],
            outputs: []
        },
        PULL_RESISTOR: {
            type: 'PULL_RESISTOR', label: 'PULL', subLabel: 'Pull Resistor', category: 'wiring',
            accent: '#f59e0b', w: 64, h: 48, multiDriver: true,
            inputs: [{ pin: 'io', label: 'P', role: 'io', side: 'bottom', x: 0 }],
            outputs: []
        },
        BIT_EXTENDER: {
            type: 'BIT_EXTENDER', label: 'EXT', subLabel: 'Bit Extender', category: 'wiring',
            accent: '#0ea5e9', w: 88, h: 68, defaultWidth: 4,
            inputs: [{ pin: 'in0', label: 'IN', y: 0, width: 4 }],
            outputs: [{ pin: 'out', label: 'OUT', y: 0, width: 8 }]
        },
        POWER: {
            type: 'POWER', label: 'VDD', subLabel: 'Power (1)', category: 'wiring',
            accent: '#ef4444', w: 56, h: 48, sourceBlock: true,
            inputs: [],
            outputs: [{ pin: 'out', label: '1', y: 0 }]
        },
        GROUND: {
            type: 'GROUND', label: 'GND', subLabel: 'Ground (0)', category: 'wiring',
            accent: '#64748b', w: 56, h: 48, sourceBlock: true,
            inputs: [],
            outputs: [{ pin: 'out', label: '0', y: 0 }]
        },
        PROBE: {
            type: 'PROBE', label: 'PROBE', subLabel: 'Bus Probe', category: 'wiring',
            accent: '#22d3ee', w: 84, h: 52,
            inputs: [{ pin: 'in0', label: 'IN', y: 0 }],
            outputs: []
        },
        DO_NOT_CONNECT: {
            type: 'DO_NOT_CONNECT', label: 'NC', subLabel: 'No Connect', category: 'wiring',
            accent: '#94a3b8', w: 44, h: 44,
            inputs: [{ pin: 'in0', label: 'X', role: 'io', y: 0 }],
            outputs: []
        },
        TRANSMISSION_GATE: {
            type: 'TRANSMISSION_GATE', label: 'TGATE', subLabel: 'Transmission Gate', category: 'wiring',
            accent: '#a855f7', w: 84, h: 92, multiDriver: true,
            inputs: [
                { pin: 'in0', label: 'A', role: 'io', y: 0 },
                { pin: 'in1', label: "pEN'", side: 'top', x: 0, activeLow: true },
                { pin: 'in2', label: 'nEN', side: 'bottom', x: 0 }
            ],
            outputs: [{ pin: 'out', label: 'B', role: 'io', y: 0 }]
        },
        TRANSISTOR_LOGIC: {
            type: 'TRANSISTOR_LOGIC', label: 'FET', subLabel: 'MOS Transistor', category: 'wiring',
            accent: '#ec4899', w: 76, h: 84, multiDriver: true,
            inputs: [
                { pin: 'in0', label: 'S', y: 0 },
                { pin: 'in1', label: 'G', side: 'bottom', x: 0 }
            ],
            outputs: [{ pin: 'out', label: 'D', y: 0 }]
        },
        POWER_ON_RESET: {
            type: 'POWER_ON_RESET', label: 'POR', subLabel: 'Power-On Reset', category: 'wiring',
            accent: '#f97316', w: 84, h: 56, stateful: true, sourceBlock: true,
            inputs: [],
            outputs: [{ pin: 'out', label: 'RST', y: 0, width: 1 }]
        },

        // Extended Gates
        CONTROLLED_BUF: {
            type: 'CONTROLLED_BUF', label: 'TRIBUF', subLabel: 'Tri-State Buffer', category: 'gates',
            accent: '#38bdf8', w: 76, h: 72, multiDriver: true,
            inputs: [
                { pin: 'in0', label: 'D', y: 0 },
                { pin: 'in1', label: 'EN', side: 'bottom', x: 0 }
            ],
            outputs: [{ pin: 'out', label: 'Y', y: 0 }]
        },
        CONTROLLED_INV: {
            type: 'CONTROLLED_INV', label: 'TRIINV', subLabel: 'Tri-State Inverter', category: 'gates',
            accent: '#06b6d4', w: 76, h: 72, multiDriver: true,
            inputs: [
                { pin: 'in0', label: 'D', y: 0 },
                { pin: 'in1', label: 'EN', side: 'bottom', x: 0 }
            ],
            outputs: [{ pin: 'out', label: "Y'", y: 0 }]
        },
        ODD_PARITY: {
            type: 'ODD_PARITY', label: '2k+1', subLabel: 'Odd Parity', category: 'gates',
            accent: '#8b5cf6', w: 72, h: 76,
            inputs: [
                { pin: 'in0', label: '0', y: -16 },
                { pin: 'in1', label: '1', y: 16 }
            ],
            outputs: [{ pin: 'out', label: 'P', y: 0, width: 1 }]
        },
        EVEN_PARITY: {
            type: 'EVEN_PARITY', label: '2k', subLabel: 'Even Parity', category: 'gates',
            accent: '#a855f7', w: 72, h: 76,
            inputs: [
                { pin: 'in0', label: '0', y: -16 },
                { pin: 'in1', label: '1', y: 16 }
            ],
            outputs: [{ pin: 'out', label: "P'", y: 0, width: 1 }]
        },
        PLA: {
            type: 'PLA', label: 'PLA', subLabel: 'Programmable Array', category: 'gates',
            accent: '#10b981', w: 112, h: 152,
            inputs: [
                { pin: 'in0', label: 'I0', y: -42 },
                { pin: 'in1', label: 'I1', y: -14 },
                { pin: 'in2', label: 'I2', y: 14 },
                { pin: 'in3', label: 'I3', y: 42 }
            ],
            outputs: [
                { pin: 'out', label: 'O0', y: -42 },
                { pin: 'out1', label: 'O1', y: -14 },
                { pin: 'out2', label: 'O2', y: 14 },
                { pin: 'out3', label: 'O3', y: 42 }
            ]
        },

        // Multi-Bit Arithmetic
        ADDER_N: {
            type: 'ADDER_N', label: 'ADD N', subLabel: 'N-Bit Adder', category: 'arithmetic',
            accent: '#0ea5e9', w: 100, h: 120, defaultWidth: 4,
            inputs: [
                { pin: 'in0', label: 'A', y: -24 },
                { pin: 'in1', label: 'B', y: 24 },
                { pin: 'in2', label: 'Cin', side: 'top', x: 0, width: 1, optional: true, defaultVal: 0 }
            ],
            outputs: [
                { pin: 'out', label: 'S', y: 0 },
                { pin: 'out1', label: 'Cout', side: 'bottom', x: 0, width: 1 }
            ]
        },
        SUBTRACTOR_N: {
            type: 'SUBTRACTOR_N', label: 'SUB N', subLabel: 'N-Bit Subtractor', category: 'arithmetic',
            accent: '#0284c7', w: 100, h: 120, defaultWidth: 4,
            inputs: [
                { pin: 'in0', label: 'A', y: -24 },
                { pin: 'in1', label: 'B', y: 24 },
                { pin: 'in2', label: 'Bin', side: 'top', x: 0, width: 1, optional: true, defaultVal: 0 }
            ],
            outputs: [
                { pin: 'out', label: 'D', y: 0 },
                { pin: 'out1', label: 'Bout', side: 'bottom', x: 0, width: 1 }
            ]
        },
        MULTIPLIER_N: {
            type: 'MULTIPLIER_N', label: 'MUL N', subLabel: 'N-Bit Multiplier', category: 'arithmetic',
            accent: '#2563eb', w: 100, h: 120, defaultWidth: 4,
            inputs: [
                { pin: 'in0', label: 'A', y: -24 },
                { pin: 'in1', label: 'B', y: 24 },
                { pin: 'in2', label: 'Cin', side: 'top', x: 0, optional: true, defaultVal: 0 }
            ],
            outputs: [
                { pin: 'out', label: 'P', y: 0 },
                { pin: 'out1', label: 'Hi', side: 'bottom', x: 0 }
            ]
        },
        DIVIDER_N: {
            type: 'DIVIDER_N', label: 'DIV N', subLabel: 'N-Bit Divider', category: 'arithmetic',
            accent: '#4f46e5', w: 100, h: 120, defaultWidth: 4,
            inputs: [
                { pin: 'in0', label: 'A', y: -24 },
                { pin: 'in1', label: 'B', y: 24 },
                { pin: 'in2', label: 'Up', side: 'top', x: 0, optional: true, defaultVal: 0 }
            ],
            outputs: [
                { pin: 'out', label: 'Q', y: 0 },
                { pin: 'out1', label: 'Rem', side: 'bottom', x: 0 }
            ]
        },
        NEGATOR_N: {
            type: 'NEGATOR_N', label: 'NEG', subLabel: "2's Negator", category: 'arithmetic',
            accent: '#6366f1', w: 88, h: 76, defaultWidth: 4,
            inputs: [{ pin: 'in0', label: 'A', y: 0 }],
            outputs: [{ pin: 'out', label: '-A', y: 0 }]
        },
        ABS_N: {
            type: 'ABS_N', label: '|A|', subLabel: 'Absolute Value', category: 'arithmetic',
            accent: '#6366f1', w: 88, h: 76, defaultWidth: 4,
            inputs: [{ pin: 'in0', label: 'A', y: 0 }],
            outputs: [{ pin: 'out', label: '|A|', y: 0 }]
        },
        MINMAX_N: {
            type: 'MINMAX_N', label: 'MIN/MAX', subLabel: 'Min & Max', category: 'arithmetic',
            accent: '#14b8a6', w: 96, h: 112, defaultWidth: 4,
            inputs: [
                { pin: 'in0', label: 'A', y: -24 },
                { pin: 'in1', label: 'B', y: 24 }
            ],
            outputs: [
                { pin: 'out', label: 'Min', y: -24 },
                { pin: 'out1', label: 'Max', y: 24 }
            ]
        },
        SQRT_N: {
            type: 'SQRT_N', label: '√A', subLabel: 'Integer Sqrt', category: 'arithmetic',
            accent: '#0d9488', w: 88, h: 76, defaultWidth: 8,
            inputs: [{ pin: 'in0', label: 'A', y: 0 }],
            outputs: [{ pin: 'out', label: '√A', y: 0 }]
        },
        POW_N: {
            type: 'POW_N', label: 'A^B', subLabel: 'Integer Power', category: 'arithmetic',
            accent: '#0d9488', w: 96, h: 104, defaultWidth: 4,
            inputs: [
                { pin: 'in0', label: 'A', y: -24 },
                { pin: 'in1', label: 'B', y: 24 }
            ],
            outputs: [{ pin: 'out', label: 'A^B', y: 0 }]
        },
        SHIFTER_N: {
            type: 'SHIFTER_N', label: 'SHIFT', subLabel: 'Barrel Shifter', category: 'arithmetic',
            accent: '#3b82f6', w: 96, h: 104, defaultWidth: 4,
            inputs: [
                { pin: 'in0', label: 'D', y: -20 },
                { pin: 'in1', label: 'Amt', y: 20, width: 2 }
            ],
            outputs: [{ pin: 'out', label: 'Y', y: 0 }]
        },
        BIT_ADDER: {
            type: 'BIT_ADDER', label: 'POPCNT', subLabel: 'Bit Adder', category: 'arithmetic',
            accent: '#0ea5e9', w: 96, h: 80, defaultWidth: 8,
            inputs: [{ pin: 'in0', label: 'IN', y: 0, width: 8 }],
            outputs: [{ pin: 'out', label: 'CNT', y: 0, width: 4 }]
        },
        BIT_FINDER: {
            type: 'BIT_FINDER', label: 'FIND', subLabel: 'Bit Finder', category: 'arithmetic',
            accent: '#0ea5e9', w: 96, h: 96, defaultWidth: 8,
            inputs: [{ pin: 'in0', label: 'IN', y: 0, width: 8 }],
            outputs: [
                { pin: 'out', label: 'IDX', y: -16, width: 3 },
                { pin: 'out1', label: 'OK', y: 16, width: 1 }
            ]
        },
        COMPARATOR_N: {
            type: 'COMPARATOR_N', label: 'CMP N', subLabel: 'N-Bit Comparator', category: 'arithmetic',
            accent: '#14b8a6', w: 100, h: 136, defaultWidth: 4,
            inputs: [
                { pin: 'in0', label: 'A', y: -24 },
                { pin: 'in1', label: 'B', y: 24 }
            ],
            outputs: [
                { pin: 'out', label: '>', y: -32, width: 1 },
                { pin: 'out1', label: '=', y: 0, width: 1 },
                { pin: 'out2', label: '<', y: 32, width: 1 }
            ]
        },
        BIN2BCD: {
            type: 'BIN2BCD', label: 'BIN→BCD', subLabel: 'Binary to BCD', category: 'arithmetic',
            accent: '#22c55e', w: 108, h: 168,
            inputs: [
                { pin: 'in0', label: 'B3', y: -48, width: 1 },
                { pin: 'in1', label: 'B2', y: -16, width: 1 },
                { pin: 'in2', label: 'B1', y: 16,  width: 1 },
                { pin: 'in3', label: 'B0', y: 48,  width: 1 }
            ],
            outputs: [
                { pin: 'out',  label: 'T0', y: -56, width: 1 },
                { pin: 'out1', label: 'D3', y: -28, width: 1 },
                { pin: 'out2', label: 'D2', y: 0,   width: 1 },
                { pin: 'out3', label: 'D1', y: 28,  width: 1 },
                { pin: 'out4', label: 'D0', y: 56,  width: 1 }
            ]
        },
        BCD2SEG: {
            type: 'BCD2SEG', label: 'BCD→7S', subLabel: 'BCD to 7-Seg', category: 'arithmetic',
            accent: '#10b981', w: 108, h: 212,
            inputs: [
                { pin: 'in0', label: 'B3', y: -48, width: 1 },
                { pin: 'in1', label: 'B2', y: -16, width: 1 },
                { pin: 'in2', label: 'B1', y: 16,  width: 1 },
                { pin: 'in3', label: 'B0', y: 48,  width: 1 }
            ],
            outputs: [
                { pin: 'out',  label: 'a', y: -72, width: 1 },
                { pin: 'out1', label: 'b', y: -48, width: 1 },
                { pin: 'out2', label: 'c', y: -24, width: 1 },
                { pin: 'out3', label: 'd', y: 0,   width: 1 },
                { pin: 'out4', label: 'e', y: 24,  width: 1 },
                { pin: 'out5', label: 'f', y: 48,  width: 1 },
                { pin: 'out6', label: 'g', y: 72,  width: 1 }
            ]
        },

        // Extended Plexers
        MUX8: {
            type: 'MUX8', label: 'MUX 8:1', subLabel: '8-Ch Selector', category: 'plexer',
            shape: 'mux', accent: '#9333ea', w: 92, h: 252,
            inputs: [
                { pin: 'in0', label: 'D0', y: -84, width: 1 },
                { pin: 'in1', label: 'D1', y: -60, width: 1 },
                { pin: 'in2', label: 'D2', y: -36, width: 1 },
                { pin: 'in3', label: 'D3', y: -12, width: 1 },
                { pin: 'in4', label: 'D4', y: 12,  width: 1 },
                { pin: 'in5', label: 'D5', y: 36,  width: 1 },
                { pin: 'in6', label: 'D6', y: 60,  width: 1 },
                { pin: 'in7', label: 'D7', y: 84,  width: 1 },
                { pin: 'in8',  label: 'S2', side: 'bottom', x: -24, width: 1 },
                { pin: 'in9',  label: 'S1', side: 'bottom', x: 0,   width: 1 },
                { pin: 'in10', label: 'S0', side: 'bottom', x: 24,  width: 1 }
            ],
            outputs: [{ pin: 'out', label: 'Y', y: 0, width: 1 }]
        },
        DEC38: {
            type: 'DEC38', label: 'DEC 3:8', subLabel: '3:8 Decoder', category: 'plexer',
            accent: '#6366f1', w: 96, h: 240,
            inputs: [
                { pin: 'in0', label: 'A2', y: -36, width: 1 },
                { pin: 'in1', label: 'A1', y: 0,   width: 1 },
                { pin: 'in2', label: 'A0', y: 36,  width: 1 },
                { pin: 'in3', label: 'EN', side: 'bottom', x: 0, width: 1, optional: true, defaultVal: 1 }
            ],
            outputs: [
                { pin: 'out',  label: 'Y0', y: -84, width: 1 },
                { pin: 'out1', label: 'Y1', y: -60, width: 1 },
                { pin: 'out2', label: 'Y2', y: -36, width: 1 },
                { pin: 'out3', label: 'Y3', y: -12, width: 1 },
                { pin: 'out4', label: 'Y4', y: 12,  width: 1 },
                { pin: 'out5', label: 'Y5', y: 36,  width: 1 },
                { pin: 'out6', label: 'Y6', y: 60,  width: 1 },
                { pin: 'out7', label: 'Y7', y: 84,  width: 1 }
            ]
        },
        PRI_ENC83: {
            type: 'PRI_ENC83', label: 'ENC 8:3', subLabel: '8:3 Priority Enc', category: 'plexer',
            accent: '#ec4899', w: 100, h: 240,
            inputs: [
                { pin: 'in0', label: 'D0', y: -84, width: 1 },
                { pin: 'in1', label: 'D1', y: -60, width: 1 },
                { pin: 'in2', label: 'D2', y: -36, width: 1 },
                { pin: 'in3', label: 'D3', y: -12, width: 1 },
                { pin: 'in4', label: 'D4', y: 12,  width: 1 },
                { pin: 'in5', label: 'D5', y: 36,  width: 1 },
                { pin: 'in6', label: 'D6', y: 60,  width: 1 },
                { pin: 'in7', label: 'D7', y: 84,  width: 1 },
                { pin: 'in8', label: 'EI', side: 'bottom', x: 0, width: 1, optional: true, defaultVal: 1 }
            ],
            outputs: [
                { pin: 'out',  label: 'Y2', y: -48, width: 1 },
                { pin: 'out1', label: 'Y1', y: -16, width: 1 },
                { pin: 'out2', label: 'Y0', y: 16,  width: 1 },
                { pin: 'out3', label: 'V',  y: 48,  width: 1 }
            ]
        },
        BIT_SELECTOR: {
            type: 'BIT_SELECTOR', label: 'BSEL', subLabel: 'Bit Selector', category: 'plexer',
            shape: 'mux', accent: '#a855f7', w: 80, h: 104, defaultWidth: 8,
            inputs: [
                { pin: 'in0', label: 'D', y: 0, width: 8 },
                { pin: 'in1', label: 'S', side: 'bottom', x: 0, width: 3 }
            ],
            outputs: [{ pin: 'out', label: 'Y', y: 0, width: 1 }]
        },

        // Memory & Extended Sequential
        RAM: {
            type: 'RAM', label: 'RAM', subLabel: 'Static RAM', category: 'memory',
            accent: '#3b82f6', w: 132, h: 196, stateful: true, clocked: true, defaultWidth: 8,
            inputs: [
                { pin: 'in0', label: 'A',   y: -64, width: 4 },
                { pin: 'in1', label: 'Din', y: -32, width: 8, optional: true, defaultVal: 0 },
                { pin: 'in2', label: 'WE',  y: 0,   width: 1, optional: true, defaultVal: 0 },
                { pin: 'in3', label: 'CLK', y: 32,  width: 1, clock: true, optional: true, defaultVal: 0 },
                { pin: 'in4', label: 'CS',  y: 64,  width: 1, optional: true, defaultVal: 1 },
                { pin: 'in5', label: 'OE',  side: 'bottom', x: -16, width: 1, optional: true, defaultVal: 1 },
                { pin: 'in6', label: 'CLR', side: 'bottom', x: 16,  width: 1, optional: true, defaultVal: 0 }
            ],
            outputs: [{ pin: 'out', label: 'Dout', y: 0, width: 8 }]
        },
        DUAL_RAM: {
            type: 'DUAL_RAM', label: '2P-RAM', subLabel: 'Dual-Port RAM', category: 'memory',
            accent: '#2563eb', w: 140, h: 240, stateful: true, clocked: true, defaultWidth: 8,
            inputs: [
                { pin: 'in0', label: 'A_A',  y: -84, width: 4 },
                { pin: 'in1', label: 'Di_A', y: -60, width: 8, optional: true, defaultVal: 0 },
                { pin: 'in2', label: 'WE_A', y: -36, width: 1, optional: true, defaultVal: 0 },
                { pin: 'in3', label: 'CK_A', y: -12, width: 1, clock: true, optional: true, defaultVal: 0 },
                { pin: 'in4', label: 'A_B',  y: 12,  width: 4 },
                { pin: 'in5', label: 'Di_B', y: 36,  width: 8, optional: true, defaultVal: 0 },
                { pin: 'in6', label: 'WE_B', y: 60,  width: 1, optional: true, defaultVal: 0 },
                { pin: 'in7', label: 'CK_B', y: 84,  width: 1, clock: true, optional: true, defaultVal: 0 }
            ],
            outputs: [
                { pin: 'out',  label: 'Do_A', y: -48, width: 8 },
                { pin: 'out1', label: 'Do_B', y: 48,  width: 8 }
            ]
        },
        ROM: {
            type: 'ROM', label: 'ROM', subLabel: 'Read-Only Mem', category: 'memory',
            accent: '#6366f1', w: 124, h: 132, stateful: true, defaultWidth: 8,
            inputs: [
                { pin: 'in0', label: 'A',  y: -20, width: 4 },
                { pin: 'in1', label: 'CS', y: 20,  width: 1, optional: true, defaultVal: 1 }
            ],
            outputs: [{ pin: 'out', label: 'D', y: 0, width: 8 }]
        },
        RANDOM: {
            type: 'RANDOM', label: 'RNG', subLabel: 'Random Gen', category: 'memory',
            accent: '#a855f7', w: 100, h: 128, stateful: true, clocked: true, defaultWidth: 8,
            inputs: [
                { pin: 'in0', label: 'CLK', y: -28, width: 1, clock: true },
                { pin: 'in1', label: 'EN',  y: 0,   width: 1, optional: true, defaultVal: 1 },
                { pin: 'in2', label: 'RST', y: 28,  width: 1, optional: true, defaultVal: 0 }
            ],
            outputs: [{ pin: 'out', label: 'Q', y: 0, width: 8 }]
        },
        REGISTER_N: {
            type: 'REGISTER_N', label: 'REG N', subLabel: 'N-Bit Register', category: 'memory',
            accent: '#0ea5e9', w: 104, h: 136, stateful: true, clocked: true, defaultWidth: 8,
            inputs: [
                { pin: 'in0', label: 'D',   y: -24 },
                { pin: 'in1', label: 'CLK', y: 24,  width: 1, clock: true },
                { pin: 'in2', label: 'EN',  side: 'bottom', x: -16, width: 1, optional: true, defaultVal: 1 },
                { pin: 'in3', label: 'CLR', side: 'bottom', x: 16,  width: 1, optional: true, defaultVal: 0 }
            ],
            outputs: [{ pin: 'out', label: 'Q', y: 0 }]
        },
        COUNTER_N: {
            type: 'COUNTER_N', label: 'CNT N', subLabel: 'N-Bit Counter', category: 'memory',
            accent: '#3b82f6', w: 112, h: 164, stateful: true, clocked: true, defaultWidth: 8,
            inputs: [
                { pin: 'in0', label: 'CLK', y: -40, width: 1, clock: true },
                { pin: 'in1', label: 'LD',  y: -14, width: 1, optional: true, defaultVal: 0 },
                { pin: 'in2', label: 'D',   y: 14,  optional: true, defaultVal: 0 },
                { pin: 'in3', label: 'EN',  y: 40,  width: 1, optional: true, defaultVal: 1 },
                { pin: 'in4', label: 'UP',  side: 'bottom', x: -16, width: 1, optional: true, defaultVal: 1 },
                { pin: 'in5', label: 'CLR', side: 'bottom', x: 16,  width: 1, optional: true, defaultVal: 0 }
            ],
            outputs: [
                { pin: 'out',  label: 'Q',   y: -24 },
                { pin: 'out1', label: 'OVF', y: 24, width: 1 }
            ]
        },
        SHIFT_REG_N: {
            type: 'SHIFT_REG_N', label: 'SREG N', subLabel: 'N-Bit Shift Reg', category: 'memory',
            accent: '#ec4899', w: 112, h: 168, stateful: true, clocked: true, defaultWidth: 8,
            inputs: [
                { pin: 'in0', label: 'SI',  y: -40, width: 1 },
                { pin: 'in1', label: 'CLK', y: -14, width: 1, clock: true },
                { pin: 'in2', label: 'SH',  y: 14,  width: 1, optional: true, defaultVal: 1 },
                { pin: 'in3', label: 'LD',  y: 40,  width: 1, optional: true, defaultVal: 0 },
                { pin: 'in4', label: 'D',   side: 'bottom', x: -16, optional: true, defaultVal: 0 },
                { pin: 'in5', label: 'CLR', side: 'bottom', x: 16,  width: 1, optional: true, defaultVal: 0 }
            ],
            outputs: [
                { pin: 'out',  label: 'Q',  y: -24 },
                { pin: 'out1', label: 'SO', y: 24, width: 1 }
            ]
        },
        RTC: {
            type: 'RTC', label: 'RTC', subLabel: 'Real-Time Clock', category: 'memory',
            accent: '#14b8a6', w: 100, h: 124, stateful: true, sourceBlock: true,
            inputs: [],
            outputs: [
                { pin: 'out',  label: 'SEC', y: -32, width: 6 },
                { pin: 'out1', label: 'MIN', y: 0,   width: 6 },
                { pin: 'out2', label: 'HR',  y: 32,  width: 5 }
            ]
        },

        // Interactive I/O Components
        BUTTON: {
            type: 'BUTTON', label: 'BTN', subLabel: 'Push Button', category: 'io',
            accent: '#f59e0b', w: 64, h: 64, stateful: true, sourceBlock: true,
            inputs: [],
            outputs: [{ pin: 'out', label: 'OUT', y: 0, width: 1 }]
        },
        DIP_SWITCH: {
            type: 'DIP_SWITCH', label: 'DIP', subLabel: 'DIP Switch', category: 'io',
            accent: '#f59e0b', w: 84, h: 96, stateful: true, sourceBlock: true, defaultWidth: 4,
            inputs: [],
            outputs: [{ pin: 'out', label: 'OUT', y: 0, width: 4 }]
        },
        LED: {
            type: 'LED', label: 'LED', subLabel: 'Indicator LED', category: 'io',
            accent: '#ef4444', w: 60, h: 60,
            inputs: [{ pin: 'in0', label: 'IN', y: 0, width: 1 }],
            outputs: []
        },
        LED_BAR: {
            type: 'LED_BAR', label: 'LEDBAR', subLabel: 'Bus LED Bar', category: 'io',
            accent: '#22c55e', w: 112, h: 68, defaultWidth: 8,
            inputs: [{ pin: 'in0', label: 'IN', y: 0, width: 8 }],
            outputs: []
        },
        RGB_LED: {
            type: 'RGB_LED', label: 'RGB', subLabel: 'RGB LED', category: 'io',
            accent: '#ec4899', w: 72, h: 96,
            inputs: [
                { pin: 'in0', label: 'R', y: -24, width: 1, optional: true, defaultVal: 0 },
                { pin: 'in1', label: 'G', y: 0,   width: 1, optional: true, defaultVal: 0 },
                { pin: 'in2', label: 'B', y: 24,  width: 1, optional: true, defaultVal: 0 }
            ],
            outputs: []
        },
        HEX_DIGIT: {
            type: 'HEX_DIGIT', label: 'HEX', subLabel: 'Hex Digit Display', category: 'io',
            accent: '#ef4444', w: 80, h: 108,
            inputs: [
                { pin: 'in0', label: 'D',  y: -16, width: 4 },
                { pin: 'in1', label: 'DP', y: 20,  width: 1, optional: true, defaultVal: 0 }
            ],
            outputs: []
        },
        SEG7_DISPLAY: {
            type: 'SEG7_DISPLAY', label: '7-SEG', subLabel: '7-Segment Display', category: 'io',
            accent: '#ef4444', w: 84, h: 112,
            inputs: [
                { pin: 'in0', label: 'SEG', y: -16, width: 7 },
                { pin: 'in1', label: 'DP',  y: 20,  width: 1, optional: true, defaultVal: 0 }
            ],
            outputs: []
        },
        DOT_MATRIX: {
            type: 'DOT_MATRIX', label: 'MATRIX', subLabel: 'LED Dot Matrix', category: 'io',
            accent: '#ef4444', w: 120, h: 132,
            inputs: [
                { pin: 'in0', label: 'COL', y: -24, width: 5 },
                { pin: 'in1', label: 'ROW', y: 24,  width: 7, optional: true, defaultVal: 0x7F }
            ],
            outputs: []
        },
        TTY: {
            type: 'TTY', label: 'TTY', subLabel: 'ASCII Terminal', category: 'io',
            accent: '#10b981', w: 168, h: 132, stateful: true, clocked: true,
            inputs: [
                { pin: 'in0', label: 'CHR', y: -36, width: 7 },
                { pin: 'in1', label: 'WE',  y: -12, width: 1, optional: true, defaultVal: 1 },
                { pin: 'in2', label: 'CLK', y: 12,  width: 1, clock: true },
                { pin: 'in3', label: 'CLR', y: 36,  width: 1, optional: true, defaultVal: 0 }
            ],
            outputs: []
        },
        KEYBOARD: {
            type: 'KEYBOARD', label: 'KBD', subLabel: 'Keyboard FIFO', category: 'io',
            accent: '#06b6d4', w: 112, h: 112, stateful: true, clocked: true, sourceBlock: true,
            inputs: [
                { pin: 'in0', label: 'CLK', y: -24, width: 1, clock: true, optional: true, defaultVal: 0 },
                { pin: 'in1', label: 'RE',  y: 0,   width: 1, optional: true, defaultVal: 1 },
                { pin: 'in2', label: 'CLR', y: 24,  width: 1, optional: true, defaultVal: 0 }
            ],
            outputs: [
                { pin: 'out',  label: 'CHR', y: -16, width: 7 },
                { pin: 'out1', label: 'AVL', y: 16,  width: 1 }
            ]
        },
        MATRIX_KEYPAD: {
            type: 'MATRIX_KEYPAD', label: 'KEYPAD', subLabel: '4x4 Keypad', category: 'io',
            accent: '#f59e0b', w: 116, h: 132, stateful: true, sourceBlock: true,
            inputs: [],
            outputs: [
                { pin: 'out',  label: 'KEY', y: -20, width: 4 },
                { pin: 'out1', label: 'HIT', y: 20,  width: 1 }
            ]
        },

        SUBCIRCUIT: {
            type: 'SUBCIRCUIT', label: 'SUB', subLabel: 'Subcircuit', category: 'subcircuit',
            accent: '#8b5cf6', w: 116, h: 124, stateful: true,
            inputs: [{ pin: 'in0', label: 'IN', y: 0, width: 1 }],
            outputs: [{ pin: 'out', label: 'OUT', y: 0, width: 1 }]
        }
    };

    const CMOS_TRANSISTORS = {
        NOT: () => 2,
        BUF: () => 4,
        NAND: n => 2 * n,
        NOR: n => 2 * n,
        AND: n => 2 * n + 2,
        OR: n => 2 * n + 2,
        XOR: n => 8 * Math.max(1, n - 1),
        XNOR: n => 8 * Math.max(1, n - 1),
        HA: () => 16,
        FA: () => 28,
        MUX2: () => 14,
        MUX4: () => 36,
        DEMUX2: () => 14,
        DEMUX4: () => 28,
        DEMUX8: () => 64,
        ENC42: () => 22,
        DEC24: () => 20,
        COMP2: () => 18,
        CLOCK: () => 12,
        TIMER555: () => 25,
        SR_LATCH: () => 8,
        D_LATCH: () => 18,
        SR_FF: () => 22,
        D_FF: () => 24,
        JK_FF: () => 32,
        T_FF: () => 26,
        CNT4: () => 140,
        BCD_CNT: () => 144,
        RING4: () => 108,
        JOHN4: () => 110,
        REG4: () => 112,
        SREG4: () => 104,
        SISO4: () => 96,
        PISO4: () => 124,
        USR4: () => 156,
        SPLITTER: () => 0,
        TUNNEL: () => 0,
        PULL_RESISTOR: () => 0,
        BIT_EXTENDER: () => 0,
        POWER: () => 0,
        GROUND: () => 0,
        PROBE: () => 0,
        DO_NOT_CONNECT: () => 0,
        TRANSMISSION_GATE: () => 2,
        TRANSISTOR_LOGIC: () => 1,
        POWER_ON_RESET: () => 12,
        CONTROLLED_BUF: () => 6,
        CONTROLLED_INV: () => 4,
        ODD_PARITY: n => 8 * Math.max(1, n - 1),
        EVEN_PARITY: n => 8 * Math.max(1, n - 1),
        PLA: () => 48,
        ADDER_N: n => 28 * Math.max(1, n),
        SUBTRACTOR_N: n => 30 * Math.max(1, n),
        MULTIPLIER_N: () => 180,
        DIVIDER_N: () => 240,
        NEGATOR_N: () => 36,
        ABS_N: () => 42,
        MINMAX_N: () => 56,
        SQRT_N: () => 120,
        POW_N: () => 160,
        SHIFTER_N: () => 64,
        BIT_ADDER: () => 72,
        BIT_FINDER: () => 48,
        COMPARATOR_N: () => 44,
        BIN2BCD: () => 96,
        BCD2SEG: () => 42,
        MUX8: () => 84,
        DEC38: () => 48,
        PRI_ENC83: () => 64,
        BIT_SELECTOR: () => 36,
        RAM: () => 512,
        DUAL_RAM: () => 768,
        ROM: () => 256,
        RANDOM: () => 128,
        REGISTER_N: () => 128,
        COUNTER_N: () => 160,
        SHIFT_REG_N: () => 144,
        RTC: () => 64,
        BUTTON: () => 2,
        DIP_SWITCH: () => 8,
        LED: () => 1,
        LED_BAR: () => 8,
        RGB_LED: () => 3,
        HEX_DIGIT: () => 24,
        SEG7_DISPLAY: () => 14,
        DOT_MATRIX: () => 70,
        TTY: () => 120,
        KEYBOARD: () => 96,
        MATRIX_KEYPAD: () => 32,
        SUBCIRCUIT: () => 32
    };

    let serial = 0;
    const uid = prefix => `${prefix}-${Date.now().toString(36)}-${++serial}`;
    const clone = value => JSON.parse(JSON.stringify(value));
    const snapValue = v => Math.round(v / GRID) * GRID;
    const snapPoint = (p, enabled = true) => enabled
        ? { x: snapValue(p.x), y: snapValue(p.y) }
        : { x: Math.round(p.x), y: Math.round(p.y) };

    function isExtendedGateType(type) {
        return EXTENDED_GATE_SET.has(String(type || '').toUpperCase());
    }

    function isKnownGateType(type) {
        const upper = String(type || '').toUpperCase();
        return GATE_TYPES.includes(upper) || EXTENDED_GATE_SET.has(upper);
    }

    function buildDynamicSubcircuitSpec(node, doc) {
        const subId = node.subcircuitId || node.props?.subcircuitId;
        const subDef = doc?.subcircuits && subId ? doc.subcircuits[subId] : null;
        if (!subDef) return EXTENDED_BLOCK_SPECS.SUBCIRCUIT;

        const subDoc = subDef.doc || {};
        const sortPins = (list, orderList) => {
            const arr = [...(list || [])];
            const allStd = arr.every(item => orderList.includes(item.name));
            if (allStd) {
                return arr.sort((a, b) => orderList.indexOf(a.name) - orderList.indexOf(b.name));
            }
            return arr.sort((a, b) => {
                const dy = (a.position?.y ?? 0) - (b.position?.y ?? 0);
                if (Math.abs(dy) > 1) return dy;
                const dx = (a.position?.x ?? 0) - (b.position?.x ?? 0);
                if (Math.abs(dx) > 1) return dx;
                return String(a.name).localeCompare(String(b.name));
            });
        };
        const sortedIns = sortPins(subDoc.inputs, INPUT_NAMES);
        const sortedOuts = sortPins(subDoc.outputs, OUTPUT_NAMES);
        const customInLayout = subDef.pinLayout?.inputs;
        const customOutLayout = subDef.pinLayout?.outputs;

        const inCount = Math.max(1, sortedIns.length);
        const outCount = Math.max(1, sortedOuts.length);
        const maxSide = Math.max(inCount, outCount);
        const pinSpacing = maxSide > 8 ? 22 : 28;
        const h = Math.max(100, maxSide * pinSpacing + 48);
        const titleStr = subDef.name || 'SUB';
        const maxInChars = sortedIns.reduce((m, i) => Math.max(m, String(i.name || '').length), 1);
        const maxOutChars = sortedOuts.reduce((m, o) => Math.max(m, String(o.name || '').length), 1);
        const pinSpanW = (maxInChars + maxOutChars) * 6.5 + 52;
        const titleW = titleStr.length * 8.5 + 44;
        const w = Math.max(120, Math.min(220, Math.ceil(Math.max(pinSpanW, titleW) / 4) * 4));

        const inputs = sortedIns.map((inp, idx) => {
            const custom = Array.isArray(customInLayout) ? customInLayout.find(p => p && p.sourceId === inp.id) : null;
            const y = custom?.y != null && sortedIns.length === (customInLayout?.length || 0)
                ? custom.y
                : Math.round((idx - (sortedIns.length - 1) / 2) * pinSpacing);
            return {
                pin: `in${idx}`,
                label: inp.name,
                sourceId: inp.id,
                sourceName: inp.name,
                width: Math.max(1, inp.width || 1),
                y
            };
        });
        const outputs = sortedOuts.map((outp, idx) => {
            const custom = Array.isArray(customOutLayout) ? customOutLayout.find(p => p && p.sourceId === outp.id) : null;
            const y = custom?.y != null && sortedOuts.length === (customOutLayout?.length || 0)
                ? custom.y
                : Math.round((idx - (sortedOuts.length - 1) / 2) * pinSpacing);
            return {
                pin: idx === 0 ? 'out' : `out${idx}`,
                label: outp.name,
                sourceId: outp.id,
                sourceName: outp.name,
                width: Math.max(1, outp.width || 1),
                y
            };
        });

        return {
            type: 'SUBCIRCUIT',
            label: titleStr,
            subLabel: subDef.subLabel || 'Subcircuit',
            category: 'subcircuit',
            accent: '#8b5cf6',
            w,
            h,
            stateful: true,
            isSubcircuit: true,
            subcircuitId: subId,
            inputs,
            outputs
        };
    }

    function getBlockSpec(nodeOrType, doc = null) {
        if (!nodeOrType) return null;
        if (typeof nodeOrType === 'string') {
            const upper = nodeOrType.toUpperCase();
            return BLOCK_SPECS[upper] || EXTENDED_BLOCK_SPECS[upper] || null;
        }
        const type = String(nodeOrType.type || '').toUpperCase();
        if (BLOCK_SPECS[type]) return BLOCK_SPECS[type];

        const base = EXTENDED_BLOCK_SPECS[type];
        if (!base) return null;

        const props = nodeOrType.props || {};
        const nodeW = Math.max(1, Math.min(32, (nodeOrType.width != null ? nodeOrType.width : (base.defaultWidth || 1)) | 0));

        if (type === 'SUBCIRCUIT') {
            return buildDynamicSubcircuitSpec(nodeOrType, doc);
        }

        if (type === 'SPLITTER') {
            const combWidth = Math.max(1, Math.min(32, (props.width != null ? props.width : nodeW) | 0));
            let branches = Array.isArray(props.branches) ? props.branches : null;
            if (!branches) {
                const fanOut = Math.max(1, Math.min(32, (props.fanOut != null ? props.fanOut : 2) | 0));
                branches = [];
                if (fanOut === combWidth) {
                    for (let i = 0; i < fanOut; i++) {
                        branches.push({ label: String(i), bits: [i] });
                    }
                } else {
                    const per = Math.floor(combWidth / fanOut);
                    const rem = combWidth % fanOut;
                    let cur = 0;
                    for (let i = 0; i < fanOut; i++) {
                        const cnt = per + (i < rem ? 1 : 0);
                        const bits = [];
                        for (let j = 0; j < cnt && cur < combWidth; j++) bits.push(cur++);
                        const lbl = bits.length <= 1 ? (bits.length ? String(bits[0]) : '-') : `${bits[0]}..${bits[bits.length - 1]}`;
                        branches.push({ label: lbl, bits });
                    }
                }
            }
            const fanOut = Math.max(1, branches.length);
            const h = Math.max(76, fanOut * 28 + 36);
            const outputs = branches.map((br, i) => ({
                pin: i === 0 ? 'out' : `out${i}`,
                label: br.label != null ? String(br.label) : String(i),
                role: 'io',
                width: Math.max(1, (br.bits && br.bits.length) || br.width || 1),
                bits: Array.isArray(br.bits) ? br.bits.slice() : [i],
                y: Math.round((i - (fanOut - 1) / 2) * 26)
            }));
            return {
                ...base,
                w: 72,
                h,
                inputs: [{ pin: 'in0', label: `0..${combWidth - 1}`, role: 'io', y: 0, width: combWidth }],
                outputs
            };
        }

        if (type === 'ODD_PARITY' || type === 'EVEN_PARITY') {
            const fanIn = normalizeFanIn(type, nodeOrType.fanIn);
            const ys = gatePinOffsets(fanIn);
            const h = Math.max(72, fanIn * 22 + 28);
            return {
                ...base,
                h,
                inputs: ys.map((ly, idx) => ({ pin: `in${idx}`, label: String(idx), y: ly, width: nodeW })),
                outputs: [{ pin: 'out', label: type === 'ODD_PARITY' ? 'P' : "P'", y: 0, width: 1 }]
            };
        }

        if (type === 'PLA') {
            const inCount = Math.max(1, Math.min(8, (props.inputs != null ? props.inputs : 4) | 0));
            const outCount = Math.max(1, Math.min(8, (props.outputs != null ? props.outputs : 4) | 0));
            const maxC = Math.max(inCount, outCount);
            const h = Math.max(100, maxC * 28 + 36);
            return {
                ...base,
                h,
                inputs: Array.from({ length: inCount }, (_, i) => ({
                    pin: `in${i}`,
                    label: `I${i}`,
                    y: Math.round((i - (inCount - 1) / 2) * 26),
                    width: 1
                })),
                outputs: Array.from({ length: outCount }, (_, i) => ({
                    pin: i === 0 ? 'out' : `out${i}`,
                    label: `O${i}`,
                    y: Math.round((i - (outCount - 1) / 2) * 26),
                    width: 1
                }))
            };
        }

        if (type === 'BIT_EXTENDER') {
            const inW = Math.max(1, Math.min(32, (props.inWidth != null ? props.inWidth : nodeW) | 0));
            const outW = Math.max(1, Math.min(32, (props.outWidth != null ? props.outWidth : Math.max(8, inW * 2)) | 0));
            const inputs = [{ pin: 'in0', label: `IN[${inW}]`, y: props.extMode === 'input' ? -14 : 0, width: inW }];
            if (props.extMode === 'input') {
                inputs.push({ pin: 'in1', label: 'FILL', y: 16, width: 1, optional: true, defaultVal: 0 });
            }
            return {
                ...base,
                inputs,
                outputs: [{ pin: 'out', label: `OUT[${outW}]`, y: 0, width: outW }]
            };
        }

        if (type === 'RAM' || type === 'DUAL_RAM' || type === 'ROM') {
            const addrBits = Math.max(1, Math.min(16, (props.addrBits != null ? props.addrBits : 4) | 0));
            const dataBits = Math.max(1, Math.min(32, (props.dataBits != null ? props.dataBits : nodeW) | 0));
            return {
                ...base,
                inputs: base.inputs.map(p => {
                    if (p.label.startsWith('A')) return { ...p, width: addrBits };
                    if (p.label.startsWith('D')) return { ...p, width: dataBits };
                    return { ...p, width: p.width || 1 };
                }),
                outputs: base.outputs.map(p => ({ ...p, width: dataBits }))
            };
        }

        if (type === 'SHIFTER_N') {
            let shiftBits = 1;
            while ((1 << shiftBits) < nodeW) shiftBits++;
            return {
                ...base,
                inputs: [
                    { pin: 'in0', label: 'D', y: -20, width: nodeW },
                    { pin: 'in1', label: 'Amt', y: 20, width: shiftBits }
                ],
                outputs: [{ pin: 'out', label: 'Y', y: 0, width: nodeW }]
            };
        }

        if (type === 'BIT_ADDER') {
            let outBits = 1;
            while (((1 << outBits) - 1) < nodeW) outBits++;
            return {
                ...base,
                inputs: [{ pin: 'in0', label: 'IN', y: 0, width: nodeW }],
                outputs: [{ pin: 'out', label: 'CNT', y: 0, width: outBits }]
            };
        }

        if (type === 'BIT_FINDER') {
            let idxBits = 1;
            while ((1 << idxBits) < nodeW) idxBits++;
            return {
                ...base,
                inputs: [{ pin: 'in0', label: 'IN', y: 0, width: nodeW }],
                outputs: [
                    { pin: 'out', label: 'IDX', y: -16, width: idxBits },
                    { pin: 'out1', label: 'OK', y: 16, width: 1 }
                ]
            };
        }

        if (type === 'BIT_SELECTOR') {
            const groupW = Math.max(1, Math.min(32, (props.groupWidth != null ? props.groupWidth : 1) | 0));
            const groups = Math.max(1, Math.ceil(nodeW / groupW));
            let selBits = 1;
            while ((1 << selBits) < groups) selBits++;
            return {
                ...base,
                inputs: [
                    { pin: 'in0', label: 'D', y: 0, width: nodeW },
                    { pin: 'in1', label: 'S', side: 'bottom', x: 0, width: selBits }
                ],
                outputs: [{ pin: 'out', label: 'Y', y: 0, width: groupW }]
            };
        }

        if (type === 'DOT_MATRIX') {
            const cols = Math.max(1, Math.min(32, (props.cols != null ? props.cols : 5) | 0));
            const rows = Math.max(1, Math.min(32, (props.rows != null ? props.rows : 7) | 0));
            return {
                ...base,
                w: Math.max(108, cols * 12 + 48),
                h: Math.max(116, rows * 12 + 40),
                inputs: [
                    { pin: 'in0', label: 'COL', y: -24, width: cols },
                    { pin: 'in1', label: 'ROW', y: 24, width: rows, optional: true, defaultVal: ((1 << rows) - 1) >>> 0 }
                ]
            };
        }

        // Propagate node.width onto unspecified-width pins of width-configurable blocks
        return {
            ...base,
            inputs: base.inputs.map(p => ({ ...p, width: p.width != null ? p.width : nodeW })),
            outputs: base.outputs.map(p => ({ ...p, width: p.width != null ? p.width : nodeW }))
        };
    }

    function blank() {
        return {
            schemaVersion: 1,
            inputs: [],
            outputs: [],
            gates: [],
            consts: [],
            wires: [],
            view: { panX: 0, panY: 0, zoom: 1 }
        };
    }

    function nextInputName(doc) {
        const used = new Set((doc?.inputs || []).map(i => i.name));
        return INPUT_NAMES.find(n => !used.has(n)) || EXTENDED_INPUT_NAMES.find(n => !used.has(n)) || null;
    }

    function nextOutputName(doc) {
        const used = new Set((doc?.outputs || []).map(o => o.name));
        return OUTPUT_NAMES.find(n => !used.has(n)) || EXTENDED_OUTPUT_NAMES.find(n => !used.has(n)) || null;
    }

    function isValidSignalName(name) {
        return typeof name === 'string' && /^[A-Za-z_][A-Za-z0-9_]*(\[\d+\])?$/.test(name);
    }

    function createInput(doc, x, y, preferredName = null, value = 0, opts = {}) {
        const used = new Set((doc?.inputs || []).map(i => i.name));
        if (used.size >= 32) return null;
        const allowPreferred = preferredName && !used.has(preferredName) && (
            INPUT_NAMES.includes(preferredName) ||
            EXTENDED_INPUT_NAMES.includes(preferredName) ||
            isValidSignalName(preferredName)
        );
        const name = allowPreferred ? preferredName : nextInputName(doc);
        if (!name) return null;
        const width = opts.width != null ? Math.max(1, Math.min(32, opts.width | 0)) : 1;
        const node = {
            id: uid('in'),
            name,
            value: width > 1 ? (Number(value) >>> 0) : (value ? 1 : 0),
            position: { x, y }
        };
        if (width > 1) node.width = width;
        if (opts.radix) node.radix = opts.radix;
        return node;
    }

    function createOutput(doc, x, y, preferredName = null, opts = {}) {
        const used = new Set((doc?.outputs || []).map(o => o.name));
        if (used.size >= 32) return null;
        const allowPreferred = preferredName && !used.has(preferredName) && (
            OUTPUT_NAMES.includes(preferredName) ||
            EXTENDED_OUTPUT_NAMES.includes(preferredName) ||
            isValidSignalName(preferredName)
        );
        const name = allowPreferred ? preferredName : nextOutputName(doc);
        if (!name) return null;
        const width = opts.width != null ? Math.max(1, Math.min(32, opts.width | 0)) : 1;
        const node = {
            id: uid('out'),
            name,
            position: { x, y }
        };
        if (width > 1) node.width = width;
        if (opts.radix) node.radix = opts.radix;
        return node;
    }

    function normalizeFanIn(type, fanIn = 2, node = null, doc = null) {
        const upper = String(type || 'AND').toUpperCase();
        if (upper === 'ODD_PARITY' || upper === 'EVEN_PARITY') {
            const n = Math.round(Number(fanIn) || 2);
            return Math.max(2, Math.min(16, n));
        }
        if (BLOCK_SPECS[upper]) return BLOCK_SPECS[upper].inputs.length;
        if (EXTENDED_BLOCK_SPECS[upper]) {
            const spec = node ? getBlockSpec(node, doc) : EXTENDED_BLOCK_SPECS[upper];
            return spec ? spec.inputs.length : 1;
        }
        if (SINGLE_INPUT_GATES.has(upper)) return 1;
        const n = Math.round(Number(fanIn) || 2);
        return Math.max(2, Math.min(16, n));
    }

    function initStatefulGateState(upper, gate) {
        if (upper === 'CLOCK') {
            gate.hz = gate.hz || 1;
            gate.running = gate.running !== undefined ? gate.running : true;
            gate.state = { q: 0, ticks: 0 };
        } else if (upper === 'TIMER555') {
            gate.hz = gate.hz || 1;
            gate.running = gate.running !== undefined ? gate.running : true;
            gate.state = { q: 0, mode: 'ASTABLE', ticks: 0 };
        } else if (upper === 'CNT4' || upper === 'BCD_CNT') {
            gate.state = { count: 0, prevClk: null, mode: 'HOLD' };
        } else if (upper === 'RING4') {
            gate.state = { bits: [1, 0, 0, 0], prevClk: null, mode: 'RING' };
        } else if (upper === 'REG4' || upper === 'SREG4' || upper === 'SISO4' || upper === 'PISO4' || upper === 'USR4' || upper === 'JOHN4') {
            gate.state = { bits: [0, 0, 0, 0], prevClk: null, mode: 'HOLD' };
        } else if (upper === 'RAM' || upper === 'DUAL_RAM' || upper === 'ROM') {
            gate.state = { prevClk: null, prevClkB: null, mem: {} };
        } else if (upper === 'RANDOM') {
            const seed = (gate.props && gate.props.seed) || 0x13579BDF;
            gate.state = { rng: seed >>> 0, q: 0, prevClk: null };
        } else if (upper === 'REGISTER_N' || upper === 'COUNTER_N' || upper === 'SHIFT_REG_N') {
            gate.state = { value: 0, prevClk: null, mode: 'HOLD' };
        } else if (upper === 'POWER_ON_RESET') {
            gate.state = { ticks: 0, q: 1 };
        } else if (upper === 'BUTTON') {
            gate.state = { pressed: Boolean(gate.props?.pressed) };
        } else if (upper === 'DIP_SWITCH') {
            gate.state = { value: Number(gate.props?.value) || 0 };
        } else if (upper === 'TTY') {
            gate.state = { lines: [''], prevClk: null };
        } else if (upper === 'KEYBOARD') {
            gate.state = { buffer: [], prevClk: null };
        } else if (upper === 'MATRIX_KEYPAD') {
            gate.state = { key: 0, pressed: false };
        } else if (upper === 'RTC') {
            gate.state = { ticks: 0 };
        } else if (upper === 'SUBCIRCUIT') {
            gate.state = { subState: {} };
        } else {
            gate.state = { q: 0, qBar: 1, prevClk: null, invalid: false, mode: 'HOLD' };
        }
    }

    function createGate(type, x, y, fanIn = 2, label = null, opts = {}) {
        const upper = String(type || 'AND').toUpperCase();
        if (!isKnownGateType(upper)) throw new Error(`Unknown gate type: ${type}`);
        const id = uid('gate');
        const spec = BLOCK_SPECS[upper] || EXTENDED_BLOCK_SPECS[upper] || null;
        const gate = {
            id,
            type: upper,
            label: label || `${upper}-${serial}`,
            fanIn: normalizeFanIn(upper, fanIn),
            position: { x, y },
            rotation: opts.rotation || 0
        };
        if (opts.width != null && opts.width > 1) gate.width = Math.max(1, Math.min(32, opts.width | 0));
        if (opts.negatedMask) gate.negatedMask = opts.negatedMask >>> 0;
        if (opts.xorMode && opts.xorMode !== 'odd') gate.xorMode = opts.xorMode;
        if (opts.outputMode && opts.outputMode !== '01') gate.outputMode = opts.outputMode;
        if (opts.trigger && opts.trigger !== 'rising') gate.trigger = opts.trigger;
        if (opts.subcircuitId) gate.subcircuitId = opts.subcircuitId;
        if (opts.props) gate.props = clone(opts.props);
        if (spec) {
            if (upper === 'SPLITTER' || upper === 'PLA' || upper === 'BIT_EXTENDER' || upper === 'PULL_RESISTOR' || upper === 'TRANSISTOR_LOGIC' || upper === 'RAM' || upper === 'DUAL_RAM' || upper === 'ROM' || upper === 'SHIFTER_N' || upper === 'BIT_FINDER' || upper === 'COMPARATOR_N') {
                gate.props = gate.props || {};
            }
            gate.fanIn = normalizeFanIn(upper, fanIn, gate, opts.doc || null);
        }
        if (spec && spec.stateful) {
            initStatefulGateState(upper, gate);
        }
        return gate;
    }

    function createConst(value, x, y, opts = {}) {
        const width = opts.width != null ? Math.max(1, Math.min(32, opts.width | 0)) : 1;
        const node = {
            id: uid('const'),
            value: width > 1 ? (Number(value) >>> 0) : (value ? 1 : 0),
            position: { x, y }
        };
        if (width > 1) node.width = width;
        if (opts.isSwitch) node.isSwitch = true;
        return node;
    }

    function createSwitch(x, y, value = 0) {
        return createConst(value ? 1 : 0, x, y, { isSwitch: true });
    }

    function createBlankSubcircuitDoc(inCount = 2, outCount = 1, opts = {}) {
        const nIn = Math.max(1, Math.min(MAX_INPUTS, Math.round(Number(inCount) || 2)));
        const nOut = Math.max(1, Math.min(MAX_OUTPUTS, Math.round(Number(outCount) || 1)));
        const subDoc = blank();
        const inSpacing = nIn > 8 ? 48 : 72;
        const outSpacing = nOut > 8 ? 48 : 72;
        const inNames = Array.isArray(opts.inputNames) ? opts.inputNames : null;
        const outNames = Array.isArray(opts.outputNames) ? opts.outputNames : null;
        for (let i = 0; i < nIn; i++) {
            const y = snapValue(Math.round((i - (nIn - 1) / 2) * inSpacing));
            const pref = inNames && inNames[i] ? String(inNames[i]).trim() : INPUT_NAMES[i];
            const inp = createInput(subDoc, -216, y, pref, 0);
            if (inp) subDoc.inputs.push(inp);
        }
        for (let i = 0; i < nOut; i++) {
            const y = snapValue(Math.round((i - (nOut - 1) / 2) * outSpacing));
            const pref = outNames && outNames[i] ? String(outNames[i]).trim() : OUTPUT_NAMES[i];
            const outp = createOutput(subDoc, 216, y, pref);
            if (outp) subDoc.outputs.push(outp);
        }
        return subDoc;
    }

    function syncSubcircuitPinLayout(subDef) {
        if (!subDef || !subDef.doc) return subDef;
        const subDoc = subDef.doc;
        const sortPins = (list, orderList) => {
            const arr = [...(list || [])];
            const allStd = arr.every(item => orderList.includes(item.name));
            if (allStd) return arr.sort((a, b) => orderList.indexOf(a.name) - orderList.indexOf(b.name));
            return arr.sort((a, b) => {
                const dy = (a.position?.y ?? 0) - (b.position?.y ?? 0);
                if (Math.abs(dy) > 1) return dy;
                return String(a.name).localeCompare(String(b.name));
            });
        };
        const sortedIns = sortPins(subDoc.inputs, INPUT_NAMES);
        const sortedOuts = sortPins(subDoc.outputs, OUTPUT_NAMES);
        subDef.pinLayout = {
            inputs: sortedIns.map((inp, idx) => ({
                pin: `in${idx}`,
                label: inp.name,
                sourceId: inp.id,
                width: Math.max(1, inp.width || 1)
            })),
            outputs: sortedOuts.map((outp, idx) => ({
                pin: idx === 0 ? 'out' : `out${idx}`,
                label: outp.name,
                sourceId: outp.id,
                width: Math.max(1, outp.width || 1)
            }))
        };
        return subDef;
    }

    function createSubcircuitDef(name, subDoc, pinLayout = null) {
        const id = uid('sub');
        const cleanDoc = clone(subDoc || createBlankSubcircuitDoc(2, 1));
        delete cleanDoc.subcircuits;
        const def = {
            id,
            name: String(name || 'SUB').trim().slice(0, 24) || 'SUB',
            doc: cleanDoc,
            pinLayout: pinLayout ? clone(pinLayout) : null
        };
        if (!def.pinLayout) syncSubcircuitPinLayout(def);
        return def;
    }

    function resizeSubcircuitPins(doc, subId, nextInCount, nextOutCount) {
        const subDef = doc?.subcircuits?.[subId];
        if (!subDef || !subDef.doc) return false;
        const subDoc = subDef.doc;
        const targetIn = Math.max(1, Math.min(MAX_INPUTS, Math.round(Number(nextInCount) || 1)));
        const targetOut = Math.max(1, Math.min(MAX_OUTPUTS, Math.round(Number(nextOutCount) || 1)));
        const inSpacing = targetIn > 8 ? 48 : 72;
        const outSpacing = targetOut > 8 ? 48 : 72;

        while (subDoc.inputs.length < targetIn) {
            const maxY = subDoc.inputs.reduce((m, n) => Math.max(m, n.position?.y ?? -inSpacing), -inSpacing);
            const y = subDoc.inputs.length === 0 ? 0 : snapValue(maxY + inSpacing);
            const inp = createInput(subDoc, -216, y, null, 0);
            if (!inp) break;
            subDoc.inputs.push(inp);
        }
        while (subDoc.inputs.length > targetIn) {
            const removed = subDoc.inputs.pop();
            if (removed) subDoc.wires = subDoc.wires.filter(w => w.from?.nodeId !== removed.id && w.to?.nodeId !== removed.id);
        }
        while (subDoc.outputs.length < targetOut) {
            const maxY = subDoc.outputs.reduce((m, n) => Math.max(m, n.position?.y ?? -outSpacing), -outSpacing);
            const y = subDoc.outputs.length === 0 ? 0 : snapValue(maxY + outSpacing);
            const outp = createOutput(subDoc, 216, y, null);
            if (!outp) break;
            subDoc.outputs.push(outp);
        }
        while (subDoc.outputs.length > targetOut) {
            const removed = subDoc.outputs.pop();
            if (removed) subDoc.wires = subDoc.wires.filter(w => w.from?.nodeId !== removed.id && w.to?.nodeId !== removed.id);
        }

        syncSubcircuitPinLayout(subDef);
        repairDocument(doc);
        return true;
    }

    function renameSubcircuitDef(doc, subId, newName) {
        const subDef = doc?.subcircuits?.[subId];
        const clean = String(newName || '').trim().slice(0, 24);
        if (!subDef || !clean) return false;
        const oldName = subDef.name;
        subDef.name = clean;
        const updateGates = (d) => {
            for (const g of (d?.gates || [])) {
                if (g.type === 'SUBCIRCUIT' && (g.subcircuitId === subId || g.props?.subcircuitId === subId)) {
                    if (!g.label || g.label === oldName) g.label = clean;
                }
            }
        };
        updateGates(doc);
        for (const other of Object.values(doc.subcircuits || {})) {
            if (other && other.doc) updateGates(other.doc);
        }
        return true;
    }

    function wouldCreateSubcircuitCycle(subcircuits, parentSubId, candidateSubId) {
        if (!parentSubId || !candidateSubId) return false;
        if (parentSubId === candidateSubId) return true;
        const visited = new Set();
        const stack = [candidateSubId];
        while (stack.length) {
            const cur = stack.pop();
            if (cur === parentSubId) return true;
            if (visited.has(cur)) continue;
            visited.add(cur);
            const def = subcircuits?.[cur];
            for (const g of (def?.doc?.gates || [])) {
                if (g.type === 'SUBCIRCUIT') {
                    const cid = g.subcircuitId || g.props?.subcircuitId;
                    if (cid) stack.push(cid);
                }
            }
        }
        return false;
    }

    function addSubcircuitInstance(doc, subDef, x, y, opts = {}) {
        if (!doc.subcircuits) doc.subcircuits = {};
        if (subDef && subDef.id && !doc.subcircuits[subDef.id]) {
            doc.subcircuits[subDef.id] = clone(subDef);
        }
        return createGate('SUBCIRCUIT', x, y, 1, opts.label || subDef?.name || null, {
            ...opts,
            subcircuitId: subDef?.id || opts.subcircuitId,
            doc
        });
    }

    function pinKey(nodeId, pin) {
        return `${nodeId}:${pin}`;
    }

    function gatePinOffsets(fanIn) {
        if (fanIn === 1) return [0];
        if (fanIn === 2) return [-16, 16];
        if (fanIn === 3) return [-24, 0, 24];
        if (fanIn === 4) return [-24, -8, 8, 24];
        const step = 18;
        const start = -((fanIn - 1) * step) / 2;
        return Array.from({ length: fanIn }, (_, i) => Math.round(start + i * step));
    }

    function rotateOffset(lx, ly, rotation = 0) {
        const rad = ((rotation || 0) * Math.PI) / 180;
        const c = Math.round(Math.cos(rad));
        const s = Math.round(Math.sin(rad));
        return {
            x: lx * c - ly * s,
            y: lx * s + ly * c,
            dx: c,
            dy: s
        };
    }

    function nodePins(node, kind, doc = null) {
        const { x, y } = node.position;
        if (kind === 'input' || kind === 'const') {
            return [{
                key: pinKey(node.id, 'out'),
                nodeId: node.id,
                nodeKind: kind,
                pin: 'out',
                role: 'out',
                width: Math.max(1, node.width || 1),
                index: 0,
                x: x + 36,
                y,
                dir: { dx: 1, dy: 0 }
            }];
        }
        if (kind === 'output') {
            return [{
                key: pinKey(node.id, 'in0'),
                nodeId: node.id,
                nodeKind: 'output',
                pin: 'in0',
                role: 'in',
                width: Math.max(1, node.width || 1),
                index: 0,
                x: x - 36,
                y,
                dir: { dx: -1, dy: 0 }
            }];
        }
        if (kind === 'gate') {
            const rot = node.rotation || 0;
            const spec = BLOCK_SPECS[node.type] || getBlockSpec(node, doc);
            if (spec) {
                const halfW = spec.w / 2;
                const halfH = spec.h / 2;
                const pins = [];
                const isMulti = Boolean(spec.multiDriver || (node.outputMode && node.outputMode !== '01'));
                (spec.inputs || []).forEach((inp, idx) => {
                    let lx = -halfW, ly = inp.y || 0, ldx = -1, ldy = 0;
                    if (inp.side === 'bottom') {
                        lx = inp.x || 0;
                        ly = halfH + 10;
                        ldx = 0;
                        ldy = 1;
                    } else if (inp.side === 'top') {
                        lx = inp.x || 0;
                        ly = -halfH - 10;
                        ldx = 0;
                        ldy = -1;
                    }
                    const r = rotateOffset(lx, ly, rot);
                    const d = rotateOffset(ldx, ldy, rot);
                    pins.push({
                        key: pinKey(node.id, inp.pin),
                        nodeId: node.id,
                        nodeKind: 'gate',
                        pin: inp.pin,
                        label: inp.label,
                        side: inp.side || 'left',
                        role: inp.role || 'in',
                        width: Math.max(1, inp.width != null ? inp.width : (node.width || 1)),
                        multiDriver: isMulti || inp.role === 'io',
                        optional: Boolean(inp.optional),
                        defaultVal: inp.defaultVal,
                        index: idx,
                        x: x + r.x,
                        y: y + r.y,
                        dir: { dx: d.x, dy: d.y }
                    });
                });
                (spec.outputs || []).forEach((outp, idx) => {
                    let lx = halfW, ly = outp.y || 0, ldx = 1, ldy = 0;
                    if (outp.side === 'bottom') {
                        lx = outp.x || 0;
                        ly = halfH + 10;
                        ldx = 0;
                        ldy = 1;
                    } else if (outp.side === 'top') {
                        lx = outp.x || 0;
                        ly = -halfH - 10;
                        ldx = 0;
                        ldy = -1;
                    }
                    const outR = rotateOffset(lx, ly, rot);
                    const outD = rotateOffset(ldx, ldy, rot);
                    pins.push({
                        key: pinKey(node.id, outp.pin),
                        nodeId: node.id,
                        nodeKind: 'gate',
                        pin: outp.pin,
                        label: outp.label,
                        side: outp.side || 'right',
                        role: outp.role || 'out',
                        width: Math.max(1, outp.width != null ? outp.width : (node.width || 1)),
                        multiDriver: isMulti || outp.role === 'io',
                        index: idx,
                        x: x + outR.x,
                        y: y + outR.y,
                        dir: { dx: outD.x, dy: outD.y }
                    });
                });
                return pins;
            }

            const fanIn = normalizeFanIn(node.type, node.fanIn, node, doc);
            const ys = gatePinOffsets(fanIn);
            const w = Math.max(1, node.width || 1);
            const isMulti = Boolean(node.outputMode && node.outputMode !== '01');
            const negMask = node.negatedMask || 0;
            const pins = ys.map((ly, idx) => {
                const r = rotateOffset(-48, ly, rot);
                return {
                    key: pinKey(node.id, `in${idx}`),
                    nodeId: node.id,
                    nodeKind: 'gate',
                    pin: `in${idx}`,
                    role: 'in',
                    width: w,
                    negated: Boolean((negMask >>> idx) & 1),
                    index: idx,
                    x: x + r.x,
                    y: y + r.y,
                    dir: { dx: -r.dx, dy: -r.dy }
                };
            });
            const outR = rotateOffset(48, 0, rot);
            pins.push({
                key: pinKey(node.id, 'out'),
                nodeId: node.id,
                nodeKind: 'gate',
                pin: 'out',
                role: 'out',
                width: w,
                multiDriver: isMulti,
                index: 0,
                x: x + outR.x,
                y: y + outR.y,
                dir: { dx: outR.dx, dy: outR.dy }
            });
            return pins;
        }
        return [];
    }

    function allPins(doc) {
        const map = new Map();
        for (const n of (doc?.inputs || [])) for (const p of nodePins(n, 'input', doc)) map.set(p.key, p);
        for (const n of (doc?.consts || [])) for (const p of nodePins(n, 'const', doc)) map.set(p.key, p);
        for (const n of (doc?.gates || [])) for (const p of nodePins(n, 'gate', doc)) map.set(p.key, p);
        for (const n of (doc?.outputs || [])) for (const p of nodePins(n, 'output', doc)) map.set(p.key, p);
        return map;
    }

    function nodeBounds(node, kind, doc = null) {
        const { x, y } = node.position;
        if (kind === 'input' || kind === 'const') {
            return { left: x - 34, right: x + 24, top: y - 18, bottom: y + 18 };
        }
        if (kind === 'output') {
            return { left: x - 24, right: x + 34, top: y - 18, bottom: y + 18 };
        }
        const vertical = Math.abs(Math.sin(((node.rotation || 0) * Math.PI) / 180)) > 0.5;
        const spec = BLOCK_SPECS[node.type] || getBlockSpec(node, doc);
        if (spec) {
            const hw = (vertical ? spec.h : spec.w) / 2 - 8;
            const hh = (vertical ? spec.w : spec.h) / 2 - 4;
            return { left: x - hw, right: x + hw, top: y - hh, bottom: y + hh };
        }
        const fanIn = normalizeFanIn(node.type, node.fanIn, node, doc);
        const baseH = fanIn > 4 ? Math.max(26, Math.round(((fanIn - 1) * 18) / 2) + 12) : 26;
        const hw = vertical ? baseH : 30;
        const hh = vertical ? 30 : baseH;
        return { left: x - hw, right: x + hw, top: y - hh, bottom: y + hh };
    }

    function isPlacementTool(tool) {
        return tool === 'input' || tool === 'output' || tool === 'switch' || tool === 'const1' || tool === 'const0' || isKnownGateType(tool);
    }

    function findNode(doc, nodeId) {
        for (const n of (doc?.inputs || [])) if (n.id === nodeId) return { kind: 'input', node: n };
        for (const n of (doc?.outputs || [])) if (n.id === nodeId) return { kind: 'output', node: n };
        for (const n of (doc?.gates || [])) if (n.id === nodeId) return { kind: 'gate', node: n };
        for (const n of (doc?.consts || [])) if (n.id === nodeId) return { kind: 'const', node: n };
        return null;
    }

    function isPinMultiDriver(doc, pinInfo) {
        if (!pinInfo) return false;
        if (pinInfo.role === 'io' || pinInfo.multiDriver) return true;
        if ((pinInfo.width || 1) > 1) return true;
        const found = findNode(doc, pinInfo.nodeId);
        if (found && found.kind === 'gate') {
            if (MULTI_DRIVER_TYPES.has(found.node.type)) return true;
            if (found.node.outputMode && found.node.outputMode !== '01') return true;
        }
        return false;
    }

    function connectWire(doc, endA, endB, waypoints = [], opts = {}) {
        const pins = allPins(doc);
        const keyA = typeof endA === 'string' ? endA : pinKey(endA.nodeId, endA.pin);
        const keyB = typeof endB === 'string' ? endB : pinKey(endB.nodeId, endB.pin);
        const pinA = pins.get(keyA);
        const pinB = pins.get(keyB);
        if (!pinA || !pinB) return null;
        if (keyA === keyB) return null;

        let fromPin = null;
        let toPin = null;
        if (pinA.role === 'io' || pinB.role === 'io') {
            if (pinA.role === 'out' && pinB.role === 'io') { fromPin = pinA; toPin = pinB; }
            else if (pinB.role === 'out' && pinA.role === 'io') { fromPin = pinB; toPin = pinA; }
            else if (pinA.role === 'io' && pinB.role === 'in') { fromPin = pinA; toPin = pinB; }
            else if (pinB.role === 'io' && pinA.role === 'in') { fromPin = pinB; toPin = pinA; }
            else { fromPin = pinA; toPin = pinB; }
        } else {
            if (pinA.role === pinB.role) return null;
            fromPin = pinA.role === 'out' ? pinA : pinB;
            toPin = pinA.role === 'in' ? pinA : pinB;
        }

        const existingTargetingTo = doc.wires.filter(w => w.to.nodeId === toPin.nodeId && w.to.pin === toPin.pin);
        const existingIsMulti = existingTargetingTo.some(w => {
            const fp = pins.get(pinKey(w.from?.nodeId, w.from?.pin));
            return isPinMultiDriver(doc, fp);
        });
        const allowMulti = Boolean(opts.multiDriver) ||
            isPinMultiDriver(doc, fromPin) ||
            isPinMultiDriver(doc, toPin) ||
            existingIsMulti;

        if (allowMulti) {
            const dup = doc.wires.find(w =>
                w.from.nodeId === fromPin.nodeId && w.from.pin === fromPin.pin &&
                w.to.nodeId === toPin.nodeId && w.to.pin === toPin.pin
            );
            if (dup) {
                dup.waypoints = clone(waypoints || []);
                return dup;
            }
        } else {
            // Single-driver rule: each standard 1-bit scalar input pin accepts at most one incoming wire.
            doc.wires = doc.wires.filter(w => !(w.to.nodeId === toPin.nodeId && w.to.pin === toPin.pin));
        }

        const wire = {
            id: uid('wire'),
            from: { nodeId: fromPin.nodeId, pin: fromPin.pin },
            to: { nodeId: toPin.nodeId, pin: toPin.pin },
            waypoints: clone(waypoints || [])
        };
        doc.wires.push(wire);
        return wire;
    }

    function removeNode(doc, nodeId) {
        doc.inputs = doc.inputs.filter(n => n.id !== nodeId);
        doc.outputs = doc.outputs.filter(n => n.id !== nodeId);
        doc.gates = doc.gates.filter(n => n.id !== nodeId);
        doc.consts = doc.consts.filter(n => n.id !== nodeId);
        doc.wires = doc.wires.filter(w => w.from.nodeId !== nodeId && w.to.nodeId !== nodeId);
    }

    function removeWire(doc, wireId) {
        doc.wires = doc.wires.filter(w => w.id !== wireId);
    }

    function setGateFanIn(doc, gateId, fanIn) {
        const gate = doc.gates.find(g => g.id === gateId);
        if (!gate || BLOCK_SPECS[gate.type]) return false;
        if (EXTENDED_BLOCK_SPECS[gate.type] && gate.type !== 'ODD_PARITY' && gate.type !== 'EVEN_PARITY') return false;
        const next = normalizeFanIn(gate.type, fanIn, gate, doc);
        if (next === gate.fanIn) return false;
        gate.fanIn = next;
        doc.wires = doc.wires.filter(w => {
            if (w.to.nodeId !== gateId) return true;
            const idx = Number(String(w.to.pin).replace('in', ''));
            return Number.isInteger(idx) && idx < next;
        });
        return true;
    }

    function setGateType(doc, gateId, type) {
        const gate = doc.gates.find(g => g.id === gateId);
        const upper = String(type || '').toUpperCase();
        if (!gate || !isKnownGateType(upper)) return false;
        gate.type = upper;
        const spec = BLOCK_SPECS[upper] || getBlockSpec(gate, doc);
        if (spec && spec.stateful && !gate.state) {
            initStatefulGateState(upper, gate);
        }
        const nextFanIn = normalizeFanIn(upper, gate.fanIn, gate, doc);
        gate.fanIn = nextFanIn;
        const validOutPins = new Set(spec ? (spec.outputs || []).map(o => o.pin) : ['out']);
        const validInPins = spec ? new Set((spec.inputs || []).map(i => i.pin)) : null;
        doc.wires = doc.wires.filter(w => {
            if (w.from.nodeId === gateId && !validOutPins.has(w.from.pin) && !(validInPins && validInPins.has(w.from.pin))) return false;
            if (w.to.nodeId !== gateId) return true;
            if (validInPins) return validInPins.has(w.to.pin) || validOutPins.has(w.to.pin);
            const idx = Number(String(w.to.pin).replace('in', ''));
            return Number.isInteger(idx) && idx < nextFanIn;
        });
        return true;
    }

    function repairDocument(doc, _skipSubDefs = false) {
        if (!doc || typeof doc !== 'object' || doc.schemaVersion !== 1) return doc;
        if (!Array.isArray(doc.inputs) || !Array.isArray(doc.outputs) || !Array.isArray(doc.gates) || !Array.isArray(doc.wires)) {
            return doc;
        }
        if (!Array.isArray(doc.consts)) doc.consts = [];

        if (!_skipSubDefs && doc.subcircuits && typeof doc.subcircuits === 'object') {
            for (const sub of Object.values(doc.subcircuits)) {
                if (sub && sub.doc) {
                    const hadOwn = Object.prototype.hasOwnProperty.call(sub.doc, 'subcircuits');
                    const prevSubs = sub.doc.subcircuits;
                    sub.doc.subcircuits = doc.subcircuits;
                    repairDocument(sub.doc, true);
                    if (hadOwn) sub.doc.subcircuits = prevSubs;
                    else delete sub.doc.subcircuits;
                }
            }
        }

        // Normalize gate fanIn against current block specs & basic gate limits
        for (const g of doc.gates) {
            if (!g || typeof g !== 'object') continue;
            if (isKnownGateType(g.type)) {
                g.fanIn = normalizeFanIn(g.type, g.fanIn, g, doc);
            }
        }

        const usedIds = new Set();
        for (const n of [...doc.inputs, ...doc.outputs, ...doc.gates, ...doc.consts]) {
            if (n && typeof n.id === 'string' && n.id) usedIds.add(n.id);
        }
        const pins = allPins(doc);
        const keptWires = [];
        const inputWireIndex = new Map();
        const edgeKeys = new Set();
        for (const w of doc.wires) {
            if (!w || typeof w !== 'object') continue;
            const fk = pinKey(w.from?.nodeId, w.from?.pin);
            const tk = pinKey(w.to?.nodeId, w.to?.pin);
            const fp = pins.get(fk);
            const tp = pins.get(tk);
            if (!fp || !tp) continue;
            const validRoles =
                (fp.role === 'out' && tp.role === 'in') ||
                fp.role === 'io' ||
                tp.role === 'io';
            if (!validRoles) continue;
            if (!w.id || typeof w.id !== 'string' || usedIds.has(w.id)) {
                w.id = uid('wire');
                while (usedIds.has(w.id)) w.id = uid('wire');
            }
            usedIds.add(w.id);

            const isMulti = isPinMultiDriver(doc, fp) || isPinMultiDriver(doc, tp);
            if (isMulti) {
                const ek = `${fk}->${tk}`;
                if (edgeKeys.has(ek)) continue;
                edgeKeys.add(ek);
                keptWires.push(w);
            } else {
                if (inputWireIndex.has(tk)) {
                    keptWires[inputWireIndex.get(tk)] = w;
                } else {
                    inputWireIndex.set(tk, keptWires.length);
                    keptWires.push(w);
                }
            }
        }
        doc.wires = keptWires;
        return doc;
    }

    function validateDocument(doc) {
        const errors = [];
        if (!doc || doc.schemaVersion !== 1) return ['Invalid logic document schemaVersion.'];
        if (!Array.isArray(doc.inputs) || !Array.isArray(doc.outputs) || !Array.isArray(doc.gates) || !Array.isArray(doc.consts) || !Array.isArray(doc.wires)) {
            return ['Document collections must be arrays.'];
        }
        if (doc.inputs.length > 32) errors.push('Maximum of 32 inputs exceeded.');
        if (doc.outputs.length > 32) errors.push('Maximum of 32 outputs exceeded.');

        const ids = new Set();
        const checkId = id => {
            if (!id || typeof id !== 'string' || ids.has(id)) errors.push(`Duplicate or invalid id: ${id}`);
            ids.add(id);
        };
        const inNames = new Set();
        for (const inp of doc.inputs) {
            checkId(inp.id);
            const okInName = INPUT_NAMES.includes(inp.name) || EXTENDED_INPUT_NAMES.includes(inp.name) || isValidSignalName(inp.name);
            if (!okInName || inNames.has(inp.name)) errors.push(`Invalid or duplicate input name: ${inp.name}`);
            inNames.add(inp.name);
        }
        const outNames = new Set();
        for (const out of doc.outputs) {
            checkId(out.id);
            const okOutName = OUTPUT_NAMES.includes(out.name) || EXTENDED_OUTPUT_NAMES.includes(out.name) || isValidSignalName(out.name);
            if (!okOutName || outNames.has(out.name)) errors.push(`Invalid or duplicate output name: ${out.name}`);
            outNames.add(out.name);
        }
        for (const g of doc.gates) {
            checkId(g.id);
            if (!isKnownGateType(g.type)) errors.push(`Invalid gate type: ${g.type}`);
            const legacySpec = BLOCK_SPECS[g.type];
            const extSpec = !legacySpec ? getBlockSpec(g, doc) : null;
            if (legacySpec) {
                if (g.fanIn !== legacySpec.inputs.length) errors.push(`${g.type} must have fanIn ${legacySpec.inputs.length}.`);
            } else if (g.type === 'ODD_PARITY' || g.type === 'EVEN_PARITY') {
                if (g.fanIn < 2 || g.fanIn > 16) errors.push(`${g.type} fanIn must be 2..16.`);
            } else if (extSpec) {
                // Extended block specs have dynamic fanIn depending on props/subcircuit
            } else if (SINGLE_INPUT_GATES.has(g.type)) {
                if (g.fanIn !== 1) errors.push(`${g.type} must have fanIn 1.`);
            } else if (g.fanIn < 2 || g.fanIn > 16) {
                errors.push(`${g.type} fanIn must be 2..16.`);
            }
        }
        for (const c of doc.consts) checkId(c.id);

        const pins = allPins(doc);
        const occupiedScalarInputs = new Set();
        for (const w of doc.wires) {
            checkId(w.id);
            const fk = pinKey(w.from?.nodeId, w.from?.pin);
            const tk = pinKey(w.to?.nodeId, w.to?.pin);
            const fp = pins.get(fk);
            const tp = pins.get(tk);
            if (!fp || (fp.role !== 'out' && fp.role !== 'io')) errors.push(`Wire ${w.id} has invalid source pin ${fk}.`);
            if (!tp || (tp.role !== 'in' && tp.role !== 'io')) errors.push(`Wire ${w.id} has invalid target pin ${tk}.`);
            if (fp && tp && !(isPinMultiDriver(doc, fp) || isPinMultiDriver(doc, tp))) {
                if (occupiedScalarInputs.has(tk)) errors.push(`Multiple wires connected to input pin ${tk}.`);
                occupiedScalarInputs.add(tk);
            }
        }
        return errors;
    }

    class History {
        constructor(initial = blank()) {
            this.current = clone(initial);
            this.undoStack = [];
            this.redoStack = [];
        }
        get doc() {
            return this.current;
        }
        commit(next) {
            const serialized = JSON.stringify(next);
            if (serialized === JSON.stringify(this.current)) return false;
            this.undoStack.push(clone(this.current));
            if (this.undoStack.length > 100) this.undoStack.shift();
            this.current = clone(next);
            this.redoStack.length = 0;
            return true;
        }
        replaceSilent(next) {
            this.current = clone(next);
        }
        undo() {
            if (!this.undoStack.length) return null;
            this.redoStack.push(clone(this.current));
            this.current = this.undoStack.pop();
            return this.current;
        }
        redo() {
            if (!this.redoStack.length) return null;
            this.undoStack.push(clone(this.current));
            this.current = this.redoStack.pop();
            return this.current;
        }
    }

    Object.assign(L, {
        GRID,
        INPUT_NAMES,
        OUTPUT_NAMES,
        EXTENDED_INPUT_NAMES,
        EXTENDED_OUTPUT_NAMES,
        MAX_INPUTS,
        MAX_OUTPUTS,
        GATE_TYPES,
        WIRING_TYPES,
        EXT_GATE_TYPES,
        ARITH_TYPES,
        PLEXER_EXT_TYPES,
        MEMORY_TYPES,
        IO_TYPES,
        SUBCIRCUIT_TYPE,
        EXTENDED_GATE_TYPES,
        ALL_GATE_TYPES,
        BLOCK_TYPES,
        BLOCK_SPECS,
        EXTENDED_BLOCK_SPECS,
        SINGLE_INPUT_GATES,
        INVERTING_GATES,
        MULTI_INPUT_GATES,
        CMOS_TRANSISTORS,
        isExtendedGateType,
        isKnownGateType,
        isValidSignalName,
        getBlockSpec,
        createBlankSubcircuitDoc,
        syncSubcircuitPinLayout,
        createSubcircuitDef,
        resizeSubcircuitPins,
        renameSubcircuitDef,
        wouldCreateSubcircuitCycle,
        addSubcircuitInstance,
        uid,
        clone,
        snapValue,
        snapPoint,
        blank,
        nextInputName,
        nextOutputName,
        createInput,
        createOutput,
        normalizeFanIn,
        createGate,
        createConst,
        createSwitch,
        pinKey,
        gatePinOffsets,
        nodePins,
        allPins,
        nodeBounds,
        isPlacementTool,
        findNode,
        connectWire,
        removeNode,
        removeWire,
        setGateFanIn,
        setGateType,
        repairDocument,
        validateDocument,
        History
    });

    if (typeof module !== 'undefined' && module.exports) {
        module.exports = L;
    }
})(typeof window !== 'undefined' ? window : globalThis);
