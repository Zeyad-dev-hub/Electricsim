(function (root) {
    'use strict';

    const GRID = 18;
    const SimCore = (typeof module !== 'undefined' && module.exports && typeof require === 'function')
        ? require('./sim-core.js')
        : (root.SimCore || null);
    const PropagatorMod = (typeof module !== 'undefined' && module.exports && typeof require === 'function')
        ? require('./logic-propagator.js')
        : (root.LogicPropagator || null);
    const ChronoMod = (typeof module !== 'undefined' && module.exports && typeof require === 'function')
        ? require('./logic-chrono.js')
        : (root.LogicChrono || null);
    const TestVectorMod = (typeof module !== 'undefined' && module.exports && typeof require === 'function')
        ? require('./logic-testvector.js')
        : (root.LogicTestVector || null);

    // =========================================================================
    // 1. AUTHENTIC 74xx SERIES DIP-14 IC CATALOG
    // =========================================================================
    // Pin numbering on a standard 14-pin DIP package:
    // Bottom row (left to right): Pins 1, 2, 3, 4, 5, 6, 7  (Pin 7 = GND)
    // Top row (right to left):    Pins 8, 9, 10, 11, 12, 13, 14 (Pin 14 = VCC)
    // Pin X offsets for the 7 columns: -108, -72, -36, 0, +36, +72, +108 (pitch = 36px = 2 * GRID)
    // Pin Y offsets: Top row = -72, Bottom row = +72

    function getDipPinLocal(pinNumber, pinCount = 14) {
        const half = pinCount / 2;
        const startX = -((half - 1) * 36) / 2;
        if (pinNumber >= 1 && pinNumber <= half) {
            return {
                pin: pinNumber,
                x: startX + (pinNumber - 1) * 36,
                y: 72,
                innerY: 56,
                row: 'bottom'
            };
        }
        if (pinNumber >= half + 1 && pinNumber <= pinCount) {
            return {
                pin: pinNumber,
                x: startX + (pinCount - pinNumber) * 36,
                y: -72,
                innerY: -56,
                row: 'top'
            };
        }
        return { pin: pinNumber, x: 0, y: 0, innerY: 0, row: 'bottom' };
    }

    function getDip14PinLocal(pinNumber) {
        return getDipPinLocal(pinNumber, 14);
    }

    const QUAD_STD_GATES = type => [
        { id: 'G1', type, inputs: [1, 2], output: 3, gx: -60, gy: 25, dir: 1 },
        { id: 'G2', type, inputs: [4, 5], output: 6, gx: 42, gy: 25, dir: 1 },
        { id: 'G3', type, inputs: [10, 9], output: 8, gx: 68, gy: -25, dir: 1 },
        { id: 'G4', type, inputs: [13, 12], output: 11, gx: -36, gy: -25, dir: 1 }
    ];

    const QUAD_7402_GATES = [
        { id: 'G1', type: 'NOR', inputs: [2, 3], output: 1, gx: -68, gy: 25, dir: -1 },
        { id: 'G2', type: 'NOR', inputs: [5, 6], output: 4, gx: 36, gy: 25, dir: -1 },
        { id: 'G3', type: 'NOR', inputs: [9, 8], output: 10, gx: 68, gy: -25, dir: -1 },
        { id: 'G4', type: 'NOR', inputs: [12, 11], output: 13, gx: -36, gy: -25, dir: -1 }
    ];

    const HEX_7404_GATES = [
        { id: 'G1', type: 'NOT', inputs: [1], output: 2, gx: -90, gy: 26, dir: 1 },
        { id: 'G2', type: 'NOT', inputs: [3], output: 4, gx: -18, gy: 26, dir: 1 },
        { id: 'G3', type: 'NOT', inputs: [5], output: 6, gx: 54, gy: 26, dir: 1 },
        { id: 'G4', type: 'NOT', inputs: [9], output: 8, gx: 90, gy: -26, dir: 1 },
        { id: 'G5', type: 'NOT', inputs: [11], output: 10, gx: 18, gy: -26, dir: 1 },
        { id: 'G6', type: 'NOT', inputs: [13], output: 12, gx: -54, gy: -26, dir: 1 }
    ];

    const TRIPLE_3IN_GATES = type => [
        { id: 'G1', type, inputs: [13, 1, 2], output: 12, gx: -64, gy: -4, dir: 1 },
        { id: 'G2', type, inputs: [3, 4, 5], output: 6, gx: 18, gy: 25, dir: 1 },
        { id: 'G3', type, inputs: [11, 10, 9], output: 8, gx: 56, gy: -25, dir: 1 }
    ];

    const IC_CATALOG = {
        '7404': {
            model: '7404',
            partNumber: 'SN74LS04N',
            description: 'Hex Inverter (6× 1-Input NOT Gates)',
            gateType: 'NOT',
            fanIn: 1,
            pinCount: 14,
            vccPin: 14,
            gndPin: 7,
            iccMa: 6.6,
            tpdNs: 9,
            gates: HEX_7404_GATES
        },
        '7400': {
            model: '7400',
            partNumber: 'SN74LS00N',
            description: 'Quad 2-Input NAND Gate',
            gateType: 'NAND',
            fanIn: 2,
            pinCount: 14,
            vccPin: 14,
            gndPin: 7,
            iccMa: 4.4,
            tpdNs: 9,
            gates: QUAD_STD_GATES('NAND')
        },
        '7402': {
            model: '7402',
            partNumber: 'SN74LS02N',
            description: 'Quad 2-Input NOR Gate (Reversed Pinout)',
            gateType: 'NOR',
            fanIn: 2,
            pinCount: 14,
            vccPin: 14,
            gndPin: 7,
            iccMa: 5.4,
            tpdNs: 10,
            gates: QUAD_7402_GATES
        },
        '7408': {
            model: '7408',
            partNumber: 'SN74LS08N',
            description: 'Quad 2-Input AND Gate',
            gateType: 'AND',
            fanIn: 2,
            pinCount: 14,
            vccPin: 14,
            gndPin: 7,
            iccMa: 8.8,
            tpdNs: 12,
            gates: QUAD_STD_GATES('AND')
        },
        '7432': {
            model: '7432',
            partNumber: 'SN74LS32N',
            description: 'Quad 2-Input OR Gate',
            gateType: 'OR',
            fanIn: 2,
            pinCount: 14,
            vccPin: 14,
            gndPin: 7,
            iccMa: 9.8,
            tpdNs: 14,
            gates: QUAD_STD_GATES('OR')
        },
        '7486': {
            model: '7486',
            partNumber: 'SN74LS86N',
            description: 'Quad 2-Input Exclusive-OR (XOR) Gate',
            gateType: 'XOR',
            fanIn: 2,
            pinCount: 14,
            vccPin: 14,
            gndPin: 7,
            iccMa: 10.0,
            tpdNs: 15,
            gates: QUAD_STD_GATES('XOR')
        },
        '74266': {
            model: '74266',
            partNumber: 'SN74LS266N',
            description: 'Quad 2-Input Exclusive-NOR (XNOR) Gate (Open-Collector)',
            gateType: 'XNOR-OC',
            fanIn: 2,
            pinCount: 14,
            vccPin: 14,
            gndPin: 7,
            iccMa: 10.0,
            tpdNs: 18,
            openCollector: true,
            gates: [
                { id: 'G1', type: 'XNOR', inputs: [1, 2], output: 3, gx: -60, gy: 25, dir: 1 },
                { id: 'G2', type: 'XNOR', inputs: [5, 6], output: 4, gx: 42, gy: 25, dir: -1 },
                { id: 'G3', type: 'XNOR', inputs: [8, 9], output: 10, gx: 68, gy: -25, dir: 1 },
                { id: 'G4', type: 'XNOR', inputs: [12, 13], output: 11, gx: -36, gy: -25, dir: -1 }
            ]
        },
        '7410': {
            model: '7410',
            partNumber: 'SN74LS10N',
            description: 'Triple 3-Input NAND Gate',
            gateType: 'NAND',
            fanIn: 3,
            pinCount: 14,
            vccPin: 14,
            gndPin: 7,
            iccMa: 3.3,
            tpdNs: 9,
            gates: TRIPLE_3IN_GATES('NAND')
        },
        '7411': {
            model: '7411',
            partNumber: 'SN74LS11N',
            description: 'Triple 3-Input AND Gate',
            gateType: 'AND',
            fanIn: 3,
            pinCount: 14,
            vccPin: 14,
            gndPin: 7,
            iccMa: 6.6,
            tpdNs: 12,
            gates: TRIPLE_3IN_GATES('AND')
        },
        '7427': {
            model: '7427',
            partNumber: 'SN74LS27N',
            description: 'Triple 3-Input NOR Gate',
            gateType: 'NOR',
            fanIn: 3,
            pinCount: 14,
            vccPin: 14,
            gndPin: 7,
            iccMa: 6.8,
            tpdNs: 10,
            gates: TRIPLE_3IN_GATES('NOR')
        },
        '7474': {
            model: '7474',
            partNumber: 'SN74LS74AN',
            description: 'Dual Positive-Edge D Flip-Flop w/ Preset & Clear',
            gateType: 'D-FF',
            fanIn: 4,
            pinCount: 14,
            vccPin: 14,
            gndPin: 7,
            iccMa: 8.5,
            tpdNs: 14,
            msi: true,
            pinLabels: {
                1: '1CLR\'', 2: '1D', 3: '1CLK', 4: '1PRE\'', 5: '1Q', 6: '1Q\'', 7: 'GND',
                8: '2Q\'', 9: '2Q', 10: '2PRE\'', 11: '2CLK', 12: '2D', 13: '2CLR\'', 14: 'VCC'
            },
            outputs: [5, 6, 8, 9],
            gates: []
        },
        '7475': {
            model: '7475',
            partNumber: 'SN74LS75N',
            description: '4-Bit Bistable Transparent D-Latch (Pin 5=VCC, 12=GND)',
            gateType: 'D-LATCH',
            fanIn: 2,
            pinCount: 16,
            vccPin: 5,
            gndPin: 12,
            iccMa: 24.0,
            tpdNs: 15,
            msi: true,
            pinLabels: {
                1: '1Q\'', 2: '1D', 3: '2D', 4: 'EN34', 5: 'VCC', 6: '3D', 7: '4D', 8: '4Q\'',
                9: '4Q', 10: '3Q', 11: '3Q\'', 12: 'GND', 13: 'EN12', 14: '2Q\'', 15: '2Q', 16: '1Q'
            },
            outputs: [1, 8, 9, 10, 11, 14, 15, 16],
            gates: []
        },
        '74279': {
            model: '74279',
            partNumber: 'SN74LS279AN',
            description: 'Quad Active-Low S\'-R\' Bistable Latch',
            gateType: 'SR\'-LATCH',
            fanIn: 2,
            pinCount: 16,
            vccPin: 16,
            gndPin: 8,
            iccMa: 12.0,
            tpdNs: 12,
            msi: true,
            pinLabels: {
                1: '1R\'', 2: '1S1\'', 3: '1S2\'', 4: '1Q', 5: '2R\'', 6: '2S\'', 7: '2Q', 8: 'GND',
                9: '3Q', 10: '3R\'', 11: '3S1\'', 12: '3S2\'', 13: '4Q', 14: '4R\'', 15: '4S\'', 16: 'VCC'
            },
            outputs: [4, 7, 9, 13],
            gates: []
        },
        '74283': {
            model: '74283',
            partNumber: 'SN74LS283N',
            description: '4-Bit Binary Full Adder with Fast Carry',
            gateType: '4B-ADD',
            fanIn: 9,
            pinCount: 16,
            vccPin: 16,
            gndPin: 8,
            iccMa: 34.0,
            tpdNs: 15,
            msi: true,
            pinLabels: {
                1: 'Σ2', 2: 'B2', 3: 'A2', 4: 'Σ1', 5: 'A1', 6: 'B1', 7: 'C0', 8: 'GND',
                9: 'C4', 10: 'Σ4', 11: 'B4', 12: 'A4', 13: 'Σ3', 14: 'A3', 15: 'B3', 16: 'VCC'
            },
            outputs: [1, 4, 9, 10, 13],
            gates: []
        },
        '74157': {
            model: '74157',
            partNumber: 'SN74LS157N',
            description: 'Quad 2-to-1 Data Selector / Multiplexer',
            gateType: 'MUX',
            fanIn: 3,
            pinCount: 16,
            vccPin: 16,
            gndPin: 8,
            iccMa: 19.5,
            tpdNs: 9,
            msi: true,
            pinLabels: {
                1: 'SEL', 2: '1A', 3: '1B', 4: '1Y', 5: '2A', 6: '2B', 7: '2Y', 8: 'GND',
                9: '3Y', 10: '3B', 11: '3A', 12: '4Y', 13: '4B', 14: '4A', 15: 'EN\'', 16: 'VCC'
            },
            outputs: [4, 7, 9, 12],
            gates: []
        },
        '74148': {
            model: '74148',
            partNumber: 'SN74LS148N',
            description: '8-to-3 Priority Encoder (Active-Low I0\'–I7\', EI\', A0\'–A2\', GS\', EO\')',
            gateType: 'ENC 8:3',
            fanIn: 9,
            pinCount: 16,
            vccPin: 16,
            gndPin: 8,
            iccMa: 25.0,
            tpdNs: 14,
            msi: true,
            pinLabels: {
                1: 'I4\'', 2: 'I5\'', 3: 'I6\'', 4: 'I7\'', 5: 'EI\'', 6: 'A2\'', 7: 'A1\'', 8: 'GND',
                9: 'A0\'', 10: 'I0\'', 11: 'I1\'', 12: 'I2\'', 13: 'I3\'', 14: 'GS\'', 15: 'EO\'', 16: 'VCC'
            },
            outputs: [6, 7, 9, 14, 15],
            gates: []
        },
        '7493': {
            model: '7493',
            partNumber: 'SN74LS93N',
            description: '4-Bit Binary Ripple Counter (Split ÷2 CKA Pin 14 & ÷8 CKB Pin 1 · Pin 5=VCC, 10=GND)',
            gateType: 'COUNTER',
            fanIn: 4,
            pinCount: 14,
            vccPin: 5,
            gndPin: 10,
            iccMa: 28.0,
            tpdNs: 18,
            msi: true,
            pinLabels: {
                1: 'CKB', 2: 'R01', 3: 'R02', 4: 'NC', 5: 'VCC', 6: 'NC', 7: 'NC',
                8: 'QC', 9: 'QB', 10: 'GND', 11: 'QD', 12: 'QA', 13: 'NC', 14: 'CKA'
            },
            outputs: [8, 9, 11, 12],
            gates: []
        },
        '7476': {
            model: '7476',
            partNumber: 'SN74LS76AN',
            description: 'Dual Negative-Edge J-K Flip-Flop w/ Preset & Clear',
            gateType: 'JK-FF',
            fanIn: 5,
            pinCount: 16,
            vccPin: 5,
            gndPin: 13,
            iccMa: 16.0,
            tpdNs: 15,
            msi: true,
            pinLabels: {
                1: '1CLK', 2: '1PRE\'', 3: '1CLR\'', 4: '1J', 5: 'VCC', 6: '2CLK', 7: '2PRE\'', 8: '2CLR\'',
                9: '2J', 10: '2Q\'', 11: '2Q', 12: '2K', 13: 'GND', 14: '1Q\'', 15: '1Q', 16: '1K'
            },
            outputs: [10, 11, 14, 15],
            gates: []
        },
        '74175': {
            model: '74175',
            partNumber: 'SN74LS175N',
            description: 'Quad D Flip-Flop / 4-Bit Register w/ Common CLK & CLR\'',
            gateType: '4B-REG',
            fanIn: 6,
            pinCount: 16,
            vccPin: 16,
            gndPin: 8,
            iccMa: 18.0,
            tpdNs: 16,
            msi: true,
            pinLabels: {
                1: 'CLR\'', 2: '1Q', 3: '1Q\'', 4: '1D', 5: '2D', 6: '2Q\'', 7: '2Q', 8: 'GND',
                9: 'CLK', 10: '3Q', 11: '3Q\'', 12: '3D', 13: '4D', 14: '4Q\'', 15: '4Q', 16: 'VCC'
            },
            outputs: [2, 3, 6, 7, 10, 11, 14, 15],
            gates: []
        },
        '74161': {
            model: '74161',
            partNumber: 'SN74LS161AN',
            description: 'Synchronous 4-Bit Binary Counter w/ Parallel Load & RCO',
            gateType: 'SYNC-CNT',
            fanIn: 9,
            pinCount: 16,
            vccPin: 16,
            gndPin: 8,
            iccMa: 31.0,
            tpdNs: 14,
            msi: true,
            pinLabels: {
                1: 'CLR\'', 2: 'CLK', 3: 'A', 4: 'B', 5: 'C', 6: 'D', 7: 'ENP', 8: 'GND',
                9: 'LOAD\'', 10: 'ENT', 11: 'QD', 12: 'QC', 13: 'QB', 14: 'QA', 15: 'RCO', 16: 'VCC'
            },
            outputs: [11, 12, 13, 14, 15],
            gates: []
        },
        '74164': {
            model: '74164',
            partNumber: 'SN74LS164N',
            description: '8-Bit Serial-In Parallel-Out (SIPO) Shift Register',
            gateType: '8B-SREG',
            fanIn: 4,
            pinCount: 14,
            vccPin: 14,
            gndPin: 7,
            iccMa: 27.0,
            tpdNs: 18,
            msi: true,
            pinLabels: {
                1: 'DSA', 2: 'DSB', 3: 'Q0', 4: 'Q1', 5: 'Q2', 6: 'Q3', 7: 'GND',
                8: 'CLK', 9: 'CLR\'', 10: 'Q4', 11: 'Q5', 12: 'Q6', 13: 'Q7', 14: 'VCC'
            },
            outputs: [3, 4, 5, 6, 10, 11, 12, 13],
            gates: []
        },
        '74138': {
            model: '74138',
            partNumber: 'SN74LS138N',
            description: '3-to-8 Line Decoder / Demultiplexer (Active-Low Outputs)',
            gateType: 'DEC 3:8',
            fanIn: 6,
            pinCount: 16,
            vccPin: 16,
            gndPin: 8,
            iccMa: 10.0,
            tpdNs: 18,
            msi: true,
            pinLabels: {
                1: 'A0', 2: 'A1', 3: 'A2', 4: 'E1\'', 5: 'E2\'', 6: 'E3', 7: 'Y7\'', 8: 'GND',
                9: 'Y6\'', 10: 'Y5\'', 11: 'Y4\'', 12: 'Y3\'', 13: 'Y2\'', 14: 'Y1\'', 15: 'Y0\'', 16: 'VCC'
            },
            outputs: [15, 14, 13, 12, 11, 10, 9, 7],
            gates: []
        },
        '74151': {
            model: '74151',
            partNumber: 'SN74LS151N',
            description: '8-to-1 Data Selector / Multiplexer w/ Strobe & Y/Y\'',
            gateType: 'MUX 8:1',
            fanIn: 12,
            pinCount: 16,
            vccPin: 16,
            gndPin: 8,
            iccMa: 10.0,
            tpdNs: 14,
            msi: true,
            pinLabels: {
                1: 'D3', 2: 'D2', 3: 'D1', 4: 'D0', 5: 'Y', 6: 'Y\'', 7: 'EN\'', 8: 'GND',
                9: 'S2', 10: 'S1', 11: 'S0', 12: 'D7', 13: 'D6', 14: 'D5', 15: 'D4', 16: 'VCC'
            },
            outputs: [5, 6],
            gates: []
        },
        '7485': {
            model: '7485',
            partNumber: 'SN74LS85N',
            description: '4-Bit Magnitude Comparator (A>B, A=B, A<B w/ Cascade)',
            gateType: '4B-CMP',
            fanIn: 11,
            pinCount: 16,
            vccPin: 16,
            gndPin: 8,
            iccMa: 20.0,
            tpdNs: 20,
            msi: true,
            pinLabels: {
                1: 'B3', 2: 'I<', 3: 'I=', 4: 'I>', 5: 'A>B', 6: 'A=B', 7: 'A<B', 8: 'GND',
                9: 'B0', 10: 'A0', 11: 'B1', 12: 'A1', 13: 'A2', 14: 'B2', 15: 'A3', 16: 'VCC'
            },
            outputs: [5, 6, 7],
            gates: []
        },
        'NE555': {
            model: 'NE555',
            partNumber: 'NE555P',
            description: 'Precision Timer IC (8-Pin DIP · Astable Clock & Monostable/SR Trigger)',
            gateType: '555 TIMER',
            fanIn: 3,
            pinCount: 8,
            vccPin: 8,
            gndPin: 1,
            iccMa: 6.0,
            tpdNs: 100,
            msi: true,
            pinLabels: {
                1: 'GND', 2: 'TRG\'', 3: 'OUT', 4: 'RST\'',
                5: 'CTRL', 6: 'THRS', 7: 'DIS', 8: 'VCC'
            },
            outputs: [3, 7],
            openCollectorPins: [7],
            gates: []
        },
        '74595': {
            model: '74595',
            partNumber: 'SN74HC595N',
            description: '8-Bit SIPO Shift Register with Storage Output Latch & Daisy-Chain QH\'',
            gateType: '8B-SHIFT+LATCH',
            fanIn: 5,
            pinCount: 16,
            vccPin: 16,
            gndPin: 8,
            iccMa: 8.0,
            tpdNs: 16,
            msi: true,
            pinLabels: {
                1: 'QB', 2: 'QC', 3: 'QD', 4: 'QE', 5: 'QF', 6: 'QG', 7: 'QH', 8: 'GND',
                9: 'QH\'', 10: 'CLR\'', 11: 'SCLK', 12: 'RCLK', 13: 'OE\'', 14: 'SER', 15: 'QA', 16: 'VCC'
            },
            outputs: [15, 1, 2, 3, 4, 5, 6, 7, 9],
            gates: []
        },
        '74194': {
            model: '74194',
            partNumber: 'SN74LS194AN',
            description: '4-Bit Bidirectional Universal Shift Register (Hold / Shift-R / Shift-L / Load)',
            gateType: '4B-UNIV-SR',
            fanIn: 10,
            pinCount: 16,
            vccPin: 16,
            gndPin: 8,
            iccMa: 15.0,
            tpdNs: 22,
            msi: true,
            pinLabels: {
                1: 'CLR\'', 2: 'SR', 3: 'A', 4: 'B', 5: 'C', 6: 'D', 7: 'SL', 8: 'GND',
                9: 'S0', 10: 'S1', 11: 'CLK', 12: 'QD', 13: 'QC', 14: 'QB', 15: 'QA', 16: 'VCC'
            },
            outputs: [15, 14, 13, 12],
            gates: []
        },
        '74165': {
            model: '74165',
            partNumber: 'SN74LS165N',
            description: '8-Bit Parallel-In Serial-Out (PISO) Shift Register',
            gateType: '8B-PISO-SR',
            fanIn: 12,
            pinCount: 16,
            vccPin: 16,
            gndPin: 8,
            iccMa: 18.0,
            tpdNs: 21,
            msi: true,
            pinLabels: {
                1: 'SH/LD', 2: 'CLK', 3: 'E', 4: 'F', 5: 'G', 6: 'H', 7: 'QH\'', 8: 'GND',
                9: 'QH', 10: 'SER', 11: 'A', 12: 'B', 13: 'C', 14: 'D', 15: 'INH', 16: 'VCC'
            },
            outputs: [9, 7],
            gates: []
        },
        '74195': {
            model: '74195',
            partNumber: 'SN74LS195AN',
            description: '4-Bit Parallel-Access Shift Register with J/K\' Serial Inputs',
            gateType: '4B-PAR-SR',
            fanIn: 9,
            pinCount: 16,
            vccPin: 16,
            gndPin: 8,
            iccMa: 14.0,
            tpdNs: 19,
            msi: true,
            pinLabels: {
                1: 'CLR\'', 2: 'J', 3: 'K\'', 4: 'A', 5: 'B', 6: 'C', 7: 'D', 8: 'GND',
                9: 'SH/LD', 10: 'CLK', 11: 'QD\'', 12: 'QD', 13: 'QC', 14: 'QB', 15: 'QA', 16: 'VCC'
            },
            outputs: [15, 14, 13, 12, 11],
            gates: []
        },
        '74173': {
            model: '74173',
            partNumber: 'SN74LS173AN',
            description: '4-Bit D-Type Register with Input Clock Enable (G1\'/G2\') & Master Clear',
            gateType: '4B-D-REG',
            fanIn: 8,
            pinCount: 16,
            vccPin: 16,
            gndPin: 8,
            iccMa: 17.0,
            tpdNs: 23,
            msi: true,
            pinLabels: {
                1: 'M', 2: 'N', 3: 'Q0', 4: 'Q1', 5: 'Q2', 6: 'Q3', 7: 'CLK', 8: 'GND',
                9: 'G1\'', 10: 'G2\'', 11: 'D3', 12: 'D2', 13: 'D1', 14: 'D0', 15: 'CLR', 16: 'VCC'
            },
            outputs: [3, 4, 5, 6],
            gates: []
        },
        '74193': {
            model: '74193',
            partNumber: 'SN74LS193N',
            description: '4-Bit Synchronous Up/Down Binary Counter with Load, Clear, Borrow & Carry',
            gateType: '4B-UP/DN',
            fanIn: 8,
            pinCount: 16,
            vccPin: 16,
            gndPin: 8,
            iccMa: 19.0,
            tpdNs: 27,
            msi: true,
            pinLabels: {
                1: 'B', 2: 'QB', 3: 'QA', 4: 'DN', 5: 'UP', 6: 'QC', 7: 'QD', 8: 'GND',
                9: 'D', 10: 'C', 11: 'LD\'', 12: 'CO\'', 13: 'BO\'', 14: 'CLR', 15: 'A', 16: 'VCC'
            },
            outputs: [3, 2, 6, 7, 12, 13],
            gates: []
        },
        '7490': {
            model: '7490',
            partNumber: 'SN74LS90N',
            description: 'BCD Decade Counter (Split ÷2 CKA & ÷5 CKB, Reset-to-0 / Reset-to-9)',
            gateType: 'BCD-CNT',
            fanIn: 6,
            pinCount: 14,
            vccPin: 5,
            gndPin: 10,
            iccMa: 9.0,
            tpdNs: 26,
            msi: true,
            pinLabels: {
                1: 'CKB', 2: 'R01', 3: 'R02', 4: 'NC', 5: 'VCC', 6: 'R91', 7: 'R92',
                8: 'QC', 9: 'QB', 10: 'GND', 11: 'QD', 12: 'QA', 13: 'NC', 14: 'CKA'
            },
            outputs: [12, 9, 8, 11],
            gates: []
        },
        '4017': {
            model: '4017',
            partNumber: 'CD4017BE',
            description: '10-Stage Decoded Johnson Decade Counter / LED Chaser (Q0–Q9 + CO)',
            gateType: 'JOHNSON-10',
            fanIn: 3,
            pinCount: 16,
            vccPin: 16,
            gndPin: 8,
            iccMa: 2.0,
            tpdNs: 35,
            msi: true,
            pinLabels: {
                1: 'Q5', 2: 'Q1', 3: 'Q0', 4: 'Q2', 5: 'Q6', 6: 'Q7', 7: 'Q3', 8: 'GND',
                9: 'Q8', 10: 'Q4', 11: 'Q9', 12: 'CO', 13: 'EN\'', 14: 'CLK', 15: 'RST', 16: 'VCC'
            },
            outputs: [3, 2, 4, 7, 10, 1, 5, 6, 9, 11, 12],
            gates: []
        }
    };

    const extra74xxPack = (typeof module !== 'undefined' && module.exports && typeof require === 'function')
        ? require('./logic-ic-74xx-pack.js')
        : (root.LogicIC74xxPack || null);
    if (extra74xxPack && extra74xxPack.EXTRA_74XX_CATALOG) {
        Object.assign(IC_CATALOG, extra74xxPack.EXTRA_74XX_CATALOG);
    }

    // =========================================================================
    // 2. DOCUMENT MODEL & COMPONENT HELPERS
    // =========================================================================
    let nextUid = 1;
    function uid(prefix) {
        return `${prefix}_${nextUid++}`;
    }

    function syncNextUidFromDoc(doc) {
        if (!doc || typeof doc !== 'object') return;
        const bump = id => {
            if (typeof id !== 'string') return;
            const m = /_(\d+)$/.exec(id);
            if (m) {
                const n = Number(m[1]);
                if (Number.isFinite(n) && n >= nextUid) nextUid = n + 1;
            }
        };
        for (const c of (doc.components || [])) bump(c?.id);
        for (const w of (doc.wires || [])) bump(w?.id);
    }

    function repairDuplicateWireIds(doc) {
        if (!doc || !Array.isArray(doc.wires)) return;
        syncNextUidFromDoc(doc);
        const seen = new Set();
        for (const w of doc.wires) {
            if (!w || typeof w !== 'object') continue;
            if (!w.id || seen.has(w.id)) {
                let fresh = uid('w');
                while (seen.has(fresh)) fresh = uid('w');
                w.id = fresh;
            }
            seen.add(w.id);
        }
    }

    function blankICDoc() {
        return {
            autoPower: false,
            components: [],
            wires: []
        };
    }

    function cloneICDoc(doc) {
        const copy = JSON.parse(JSON.stringify(doc));
        for (const c of (copy.components || [])) {
            delete c._pulseTimer;
            delete c._pressTimer;
        }
        return copy;
    }

    const VALID_BENCH_KINDS = new Set([
        'ic', 'battery', 'vcc', 'switch', 'pushbutton', 'spdt', 'resistor', 'capacitor', 'lamp',
        'buzzer', 'traffic_led', 'gnd', 'clock', 'seg7', 'dip4', 'probe',
        'logic_state', 'pulser', 'hex_input', 'logic_bar'
    ]);

    function validateICDoc(doc) {
        const errors = [];
        if (!doc || typeof doc !== 'object') {
            return ['Document must be a JSON object.'];
        }
        if (!Array.isArray(doc.components)) {
            errors.push('Missing "components" array.');
        }
        if (!Array.isArray(doc.wires)) {
            errors.push('Missing "wires" array.');
        }
        if (errors.length) return errors;

        for (let i = 0; i < doc.components.length; i++) {
            const c = doc.components[i];
            if (!c || typeof c !== 'object') {
                errors.push(`Component at index ${i} is invalid.`);
                break;
            }
            if (typeof c.id !== 'string' || !c.id) {
                errors.push(`Component at index ${i} is missing an id.`);
                break;
            }
            if (!VALID_BENCH_KINDS.has(c.kind)) {
                errors.push(`Unknown component kind "${c.kind}".`);
                break;
            }
            if (c.kind === 'ic' && !IC_CATALOG[c.model]) {
                errors.push(`Unknown 74xx IC model "${c.model}".`);
                break;
            }
            if (!c.position || !Number.isFinite(c.position.x) || !Number.isFinite(c.position.y)) {
                errors.push(`Component "${c.id}" has an invalid position.`);
                break;
            }
        }
        for (let i = 0; i < doc.wires.length; i++) {
            const w = doc.wires[i];
            if (!w || typeof w !== 'object' || typeof w.from !== 'string' || typeof w.to !== 'string') {
                errors.push(`Wire at index ${i} is missing valid endpoints.`);
                break;
            }
        }
        return errors;
    }

    function snapICPoint(pt, snap = true) {
        if (!snap) {
            return { x: Math.round(pt.x), y: Math.round(pt.y) };
        }
        return {
            x: Math.round(pt.x / GRID) * GRID,
            y: Math.round(pt.y / GRID) * GRID
        };
    }

    function rotateLocal(lx, ly, deg = 0) {
        const r = ((deg % 360) + 360) % 360;
        if (r === 90) return { x: -ly, y: lx };
        if (r === 180) return { x: -lx, y: -ly };
        if (r === 270) return { x: ly, y: -lx };
        return { x: lx, y: ly };
    }

    const RESISTOR_PRESETS = {
        100:   { label: '100Ω', bands: ['#a16236', '#18181b', '#a16236', '#f6b944'], names: 'Brown-Black-Brown-Gold' },
        220:   { label: '220Ω', bands: ['#ff5252', '#ff5252', '#a16236', '#f6b944'], names: 'Red-Red-Brown-Gold' },
        330:   { label: '330Ω', bands: ['#fb923c', '#fb923c', '#a16236', '#f6b944'], names: 'Orange-Orange-Brown-Gold' },
        1000:  { label: '1kΩ',  bands: ['#a16236', '#18181b', '#ff5252', '#f6b944'], names: 'Brown-Black-Red-Gold' },
        3300:  { label: '3k3',  bands: ['#fb923c', '#fb923c', '#ff5252', '#f6b944'], names: 'Orange-Orange-Red-Gold' },
        10000: { label: '10kΩ', bands: ['#a16236', '#18181b', '#fb923c', '#f6b944'], names: 'Brown-Black-Orange-Gold' }
    };

    function getResistorMeta(ohms) {
        const n = Number(ohms) || 220;
        if (RESISTOR_PRESETS[n]) return { ohms: n, ...RESISTOR_PRESETS[n] };
        const lbl = n >= 1000 ? `${+(n / 1000).toFixed(2)}kΩ` : `${n}Ω`;
        return { ohms: n, label: lbl, bands: RESISTOR_PRESETS[220].bands, names: '4-Band Carbon Film' };
    }

    const CAPACITOR_PRESETS = [
        { farads: 1e-8,   key: '1e-8',   label: '10nF',  kindLabel: 'Ceramic Disc (103)', polarized: false },
        { farads: 1e-7,   key: '1e-7',   label: '100nF', kindLabel: 'Ceramic Decoupling (104)', polarized: false },
        { farads: 1e-6,   key: '1e-6',   label: '1µF',   kindLabel: 'Film Timing Capacitor', polarized: false },
        { farads: 1e-5,   key: '1e-5',   label: '10µF',  kindLabel: 'Electrolytic RC Timing', polarized: true },
        { farads: 4.7e-5, key: '4.7e-5', label: '47µF',  kindLabel: 'Electrolytic Debounce', polarized: true },
        { farads: 1e-4,   key: '1e-4',   label: '100µF', kindLabel: 'Electrolytic Bulk Filter', polarized: true },
        { farads: 4.7e-4, key: '4.7e-4', label: '470µF', kindLabel: 'Electrolytic Power Rail', polarized: true }
    ];

    function getCapacitorMeta(farads) {
        const val = Number(farads) || 1e-7;
        for (const p of CAPACITOR_PRESETS) {
            if (Math.abs(val - p.farads) / p.farads < 0.05) return p;
        }
        const lbl = val >= 1e-3 ? `${+(val * 1e3).toFixed(2)}mF`
            : val >= 1e-6 ? `${+(val * 1e6).toFixed(2)}µF`
            : val >= 1e-9 ? `${+(val * 1e9).toFixed(1)}nF`
            : `${+(val * 1e12).toFixed(0)}pF`;
        return { farads: val, key: String(val), label: lbl, kindLabel: 'Capacitor', polarized: val >= 1e-5 };
    }

    function createICComponent(kind, x, y, extra = {}) {
        const pos = { x: Math.round(x), y: Math.round(y) };
        const rotation = ((extra.rotation || 0) % 360 + 360) % 360;
        if (IC_CATALOG[kind]) {
            const comp = {
                id: extra.id || uid('ic'),
                kind: 'ic',
                model: kind,
                position: pos,
                rotation,
                label: extra.label || kind
            };
            if (IC_CATALOG[kind].msi) {
                comp.state = extra.state ? JSON.parse(JSON.stringify(extra.state)) : {
                    q: [0, 0, 0, 0],
                    qBar: [1, 1, 1, 1],
                    count: 0,
                    prevClk1: null,
                    prevClk2: null
                };
            }
            return comp;
        }
        if (kind === 'battery') {
            return {
                id: extra.id || uid('bat'),
                kind: 'battery',
                position: pos,
                rotation,
                voltage: 5,
                label: extra.label || '5V DC'
            };
        }
        if (kind === 'switch') {
            return {
                id: extra.id || uid('sw'),
                kind: 'switch',
                position: pos,
                rotation,
                closed: Boolean(extra.closed),
                label: extra.label || 'SW'
            };
        }
        if (kind === 'dip4') {
            return {
                id: extra.id || uid('dip'),
                kind: 'dip4',
                position: pos,
                rotation,
                bits: Array.isArray(extra.bits) ? [...extra.bits] : [0, 0, 0, 0],
                label: extra.label || 'DIP-4'
            };
        }
        if (kind === 'probe') {
            return {
                id: extra.id || uid('prb'),
                kind: 'probe',
                position: pos,
                rotation,
                label: extra.label || 'PROBE'
            };
        }
        if (kind === 'resistor') {
            const rMeta = getResistorMeta(extra.ohms || 220);
            return {
                id: extra.id || uid('res'),
                kind: 'resistor',
                position: pos,
                rotation,
                ohms: rMeta.ohms,
                label: extra.label || rMeta.label
            };
        }
        if (kind === 'capacitor') {
            const cMeta = getCapacitorMeta(extra.farads || 1e-7);
            return {
                id: extra.id || uid('cap'),
                kind: 'capacitor',
                position: pos,
                rotation,
                farads: cMeta.farads,
                label: extra.label || cMeta.label
            };
        }
        if (kind === 'lamp') {
            return {
                id: extra.id || uid('lamp'),
                kind: 'lamp',
                position: pos,
                rotation,
                color: extra.color || 'emerald',
                label: extra.label || 'LED'
            };
        }
        if (kind === 'gnd') {
            return {
                id: extra.id || uid('gnd'),
                kind: 'gnd',
                position: pos,
                rotation,
                label: extra.label || 'GND'
            };
        }
        if (kind === 'clock') {
            return {
                id: extra.id || uid('clk'),
                kind: 'clock',
                position: pos,
                rotation,
                value: extra.value ? 1 : 0,
                running: extra.running !== false,
                freqHz: extra.freqHz || 1,
                label: extra.label || 'CLK'
            };
        }
        if (kind === 'seg7') {
            return {
                id: extra.id || uid('seg'),
                kind: 'seg7',
                position: pos,
                rotation,
                label: extra.label || 'HEX'
            };
        }
        if (kind === 'logic_state') {
            return {
                id: extra.id || uid('ls'),
                kind: 'logic_state',
                position: pos,
                rotation,
                value: extra.value ? 1 : 0,
                label: extra.label || 'IN'
            };
        }
        if (kind === 'pulser') {
            return {
                id: extra.id || uid('pls'),
                kind: 'pulser',
                position: pos,
                rotation,
                value: extra.value ? 1 : 0,
                label: extra.label || 'PULSE'
            };
        }
        if (kind === 'hex_input') {
            return {
                id: extra.id || uid('hex'),
                kind: 'hex_input',
                position: pos,
                rotation,
                value: Number.isFinite(extra.value) ? (extra.value & 0x0F) : 0,
                label: extra.label || 'HEX'
            };
        }
        if (kind === 'logic_bar') {
            return {
                id: extra.id || uid('bar'),
                kind: 'logic_bar',
                position: pos,
                rotation,
                label: extra.label || '8-BIT BUS'
            };
        }
        if (kind === 'pushbutton') {
            return {
                id: extra.id || uid('btn'),
                kind: 'pushbutton',
                position: pos,
                rotation,
                pressed: Boolean(extra.pressed),
                label: extra.label || 'BTN'
            };
        }
        if (kind === 'spdt') {
            return {
                id: extra.id || uid('spdt'),
                kind: 'spdt',
                position: pos,
                rotation,
                throwIndex: extra.throwIndex ? 1 : 0,
                label: extra.label || 'SPDT'
            };
        }
        if (kind === 'vcc') {
            return {
                id: extra.id || uid('vcc'),
                kind: 'vcc',
                position: pos,
                rotation,
                label: extra.label || '+5V'
            };
        }
        if (kind === 'buzzer') {
            return {
                id: extra.id || uid('buz'),
                kind: 'buzzer',
                position: pos,
                rotation,
                label: extra.label || 'BUZZER'
            };
        }
        if (kind === 'traffic_led') {
            return {
                id: extra.id || uid('tled'),
                kind: 'traffic_led',
                position: pos,
                rotation,
                label: extra.label || 'SIGNAL'
            };
        }
        throw new Error(`Unknown IC Lab component kind: ${kind}`);
    }

    function buildPin(comp, pin, lx, ly, ldx, ldy, role, title, extra = {}) {
        const rot = comp.rotation || 0;
        const pRot = rotateLocal(lx, ly, rot);
        const dRot = rotateLocal(ldx, ldy, rot);
        return {
            key: `${comp.id}:${pin}`,
            compId: comp.id,
            pin: String(pin),
            role,
            title,
            x: comp.position.x + pRot.x,
            y: comp.position.y + pRot.y,
            dir: { dx: dRot.x, dy: dRot.y },
            ...extra
        };
    }

    function getComponentPins(comp) {
        if (comp.kind === 'ic') {
            const spec = IC_CATALOG[comp.model];
            const pinCount = spec?.pinCount || 14;
            const vccPin = spec?.vccPin || 14;
            const gndPin = spec?.gndPin || 7;
            const pins = [];
            for (let p = 1; p <= pinCount; p++) {
                const loc = getDipPinLocal(p, pinCount);
                let role = 'io';
                let title = `Pin ${p}`;
                if (p === vccPin) {
                    role = 'vcc';
                    title = `Pin ${p} (VCC +5V)`;
                } else if (p === gndPin) {
                    role = 'gnd';
                    title = `Pin ${p} (GND 0V)`;
                } else if (spec?.msi) {
                    const lbl = spec.pinLabels?.[p] || '';
                    const isOut = Array.isArray(spec.outputs) && spec.outputs.includes(p);
                    role = (spec.pinRoles && spec.pinRoles[p]) ? spec.pinRoles[p] : (isOut ? 'out' : 'in');
                    title = `Pin ${p} (${lbl || spec.gateType} ${role === 'io' ? 'I/O' : isOut ? 'Out' : 'In'})`;
                } else if (spec) {
                    for (let gi = 0; gi < spec.gates.length; gi++) {
                        const g = spec.gates[gi];
                        if (g.output === p) {
                            role = 'out';
                            title = `Pin ${p} (${g.id} ${g.type} Out)`;
                            break;
                        }
                        const inIdx = g.inputs.indexOf(p);
                        if (inIdx !== -1) {
                            role = 'in';
                            title = `Pin ${p} (${g.id} ${g.type} In)`;
                            break;
                        }
                    }
                }
                const ldy = loc.row === 'top' ? -1 : 1;
                pins.push(buildPin(comp, p, loc.x, loc.y, 0, ldy, role, title, { pinNumber: p, row: loc.row }));
            }
            return pins;
        }
        if (comp.kind === 'battery') {
            return [
                buildPin(comp, 'neg', -36, 0, -1, 0, 'gnd', 'Battery − (GND 0V)'),
                buildPin(comp, 'pos', 36, 0, 1, 0, 'vcc', 'Battery + (+5V VCC)')
            ];
        }
        if (comp.kind === 'switch') {
            return [
                buildPin(comp, 'in', -36, 0, -1, 0, 'in', 'Switch Supply Input (+5V)'),
                buildPin(comp, 'out', 36, 0, 1, 0, 'out', 'Switch Output Terminal')
            ];
        }
        if (comp.kind === 'dip4') {
            return [
                buildPin(comp, 'B0', 36, -54, 1, 0, 'out', 'DIP Switch 1 Output (Bit 0)'),
                buildPin(comp, 'B1', 36, -18, 1, 0, 'out', 'DIP Switch 2 Output (Bit 1)'),
                buildPin(comp, 'B2', 36, 18, 1, 0, 'out', 'DIP Switch 3 Output (Bit 2)'),
                buildPin(comp, 'B3', 36, 54, 1, 0, 'out', 'DIP Switch 4 Output (Bit 3)')
            ];
        }
        if (comp.kind === 'probe') {
            return [
                buildPin(comp, 'tip', -36, 0, -1, 0, 'in', 'Logic Probe Test Tip')
            ];
        }
        if (comp.kind === 'resistor') {
            return [
                buildPin(comp, 'a', -36, 0, -1, 0, 'io', 'Resistor Lead A'),
                buildPin(comp, 'b', 36, 0, 1, 0, 'io', 'Resistor Lead B')
            ];
        }
        if (comp.kind === 'capacitor') {
            return [
                buildPin(comp, 'a', -36, 0, -1, 0, 'io', 'Capacitor Plate A (+)'),
                buildPin(comp, 'b', 36, 0, 1, 0, 'io', 'Capacitor Plate B (−)')
            ];
        }
        if (comp.kind === 'lamp') {
            return [
                buildPin(comp, 'anode', -36, 0, -1, 0, 'in', 'Lamp Anode (+ Input)'),
                buildPin(comp, 'cathode', 36, 0, 1, 0, 'gnd', 'Lamp Cathode (− to GND)')
            ];
        }
        if (comp.kind === 'gnd') {
            return [
                buildPin(comp, 'pin', 0, -18, 0, -1, 'gnd', 'Ground Reference (0V)')
            ];
        }
        if (comp.kind === 'clock') {
            return [
                buildPin(comp, 'out', 36, 0, 1, 0, 'out', 'Clock Pulse Output (0 ↔ 1)')
            ];
        }
        if (comp.kind === 'seg7') {
            return [
                buildPin(comp, 'A', -36, -54, -1, 0, 'in', 'BCD Bit 0 (LSB = 1)'),
                buildPin(comp, 'B', -36, -18, -1, 0, 'in', 'BCD Bit 1 (2)'),
                buildPin(comp, 'C', -36, 18, -1, 0, 'in', 'BCD Bit 2 (4)'),
                buildPin(comp, 'D', -36, 54, -1, 0, 'in', 'BCD Bit 3 (MSB = 8)')
            ];
        }
        if (comp.kind === 'logic_state') {
            return [
                buildPin(comp, 'out', 36, 0, 1, 0, 'out', 'LOGICSTATE Strong Digital Output (0 / 1)')
            ];
        }
        if (comp.kind === 'pulser') {
            return [
                buildPin(comp, 'out', 36, 0, 1, 0, 'out', 'Debounced Logic Pulser Output (0 → 1 → 0)')
            ];
        }
        if (comp.kind === 'hex_input') {
            return [
                buildPin(comp, 'B0', 36, -54, 1, 0, 'out', 'Hex Keypad Bit 0 (LSB = 1)'),
                buildPin(comp, 'B1', 36, -18, 1, 0, 'out', 'Hex Keypad Bit 1 (2)'),
                buildPin(comp, 'B2', 36, 18, 1, 0, 'out', 'Hex Keypad Bit 2 (4)'),
                buildPin(comp, 'B3', 36, 54, 1, 0, 'out', 'Hex Keypad Bit 3 (MSB = 8)')
            ];
        }
        if (comp.kind === 'logic_bar') {
            const ys = [-72, -54, -36, -18, 0, 18, 36, 54];
            return ys.map((py, idx) =>
                buildPin(comp, `D${idx}`, -36, py, -1, 0, 'in', `LED Bar Bit D${idx}`)
            );
        }
        if (comp.kind === 'pushbutton') {
            return [
                buildPin(comp, 'in', -36, 0, -1, 0, 'in', 'Push Button Input Terminal'),
                buildPin(comp, 'out', 36, 0, 1, 0, 'out', 'Push Button Output Terminal')
            ];
        }
        if (comp.kind === 'spdt') {
            return [
                buildPin(comp, 'com', -36, 0, -1, 0, 'io', 'SPDT Common Terminal (COM)'),
                buildPin(comp, 't1', 36, -18, 1, 0, 'io', 'SPDT Throw A (Top)'),
                buildPin(comp, 't2', 36, 18, 1, 0, 'io', 'SPDT Throw B (Bottom)')
            ];
        }
        if (comp.kind === 'vcc') {
            return [
                buildPin(comp, 'pin', 0, 18, 0, 1, 'vcc', '+5V VCC Power Rail')
            ];
        }
        if (comp.kind === 'buzzer') {
            return [
                buildPin(comp, 'pos', -36, 0, -1, 0, 'in', 'Buzzer + Input (+5V)'),
                buildPin(comp, 'neg', 36, 0, 1, 0, 'gnd', 'Buzzer − Return (GND)')
            ];
        }
        if (comp.kind === 'traffic_led') {
            return [
                buildPin(comp, 'R', -36, -36, -1, 0, 'in', 'Red Signal LED Input'),
                buildPin(comp, 'Y', -36, 0, -1, 0, 'in', 'Amber Signal LED Input'),
                buildPin(comp, 'G', -36, 36, -1, 0, 'in', 'Green Signal LED Input'),
                buildPin(comp, 'gnd', 0, 72, 0, 1, 'gnd', 'Common Cathode Return (GND)')
            ];
        }
        return [];
    }

    const _allICPinsCache = new WeakMap();

    function buildPinGeomSig(doc) {
        const comps = doc.components;
        let sig = `${comps.length}|`;
        for (let i = 0; i < comps.length; i++) {
            const c = comps[i];
            sig += `${c.id}:${c.kind}:${c.model || ''}:${c.position.x},${c.position.y},${c.rotation || 0};`;
        }
        return sig;
    }

    function allICPins(doc) {
        if (!doc || !Array.isArray(doc.components)) return new Map();
        const sig = buildPinGeomSig(doc);
        const cached = _allICPinsCache.get(doc);
        if (cached && cached.sig === sig) {
            return cached.map;
        }
        const map = new Map();
        for (let i = 0; i < doc.components.length; i++) {
            const pins = getComponentPins(doc.components[i]);
            for (let j = 0; j < pins.length; j++) {
                map.set(pins[j].key, pins[j]);
            }
        }
        _allICPinsCache.set(doc, { sig, map });
        return map;
    }

    function getComponentBounds(comp) {
        const { x, y } = comp.position;
        const rot = ((comp.rotation || 0) % 360 + 360) % 360;
        const swapped = rot === 90 || rot === 270;
        let w = 84, h = 52;
        if (comp.kind === 'ic') {
            const spec = IC_CATALOG[comp.model];
            const half = (spec?.pinCount || 14) / 2;
            w = half * 36 + 12;
            h = 148;
        } else if (comp.kind === 'seg7' || comp.kind === 'dip4' || comp.kind === 'hex_input') {
            w = 88;
            h = 152;
        } else if (comp.kind === 'logic_bar') {
            w = 88;
            h = 180;
        } else if (comp.kind === 'logic_state') {
            w = 78;
            h = 46;
        } else if (comp.kind === 'pulser') {
            w = 84;
            h = 46;
        } else if (comp.kind === 'gnd' || comp.kind === 'vcc') {
            w = 48;
            h = 46;
        } else if (comp.kind === 'traffic_led') {
            w = 64;
            h = 136;
        } else if (comp.kind === 'spdt') {
            w = 84;
            h = 60;
        } else if (comp.kind === 'pushbutton' || comp.kind === 'buzzer') {
            w = 84;
            h = 56;
        }
        const rw = swapped ? h : w;
        const rh = swapped ? w : h;
        return {
            x: x - rw / 2,
            y: y - rh / 2,
            w: rw,
            h: rh,
            left: x - rw / 2,
            right: x + rw / 2,
            top: y - rh / 2,
            bottom: y + rh / 2
        };
    }

    function connectICWire(doc, pinAKey, pinBKey, waypoints = []) {
        if (!pinAKey || !pinBKey || pinAKey === pinBKey) return false;
        const exists = doc.wires.some(
            w => (w.from === pinAKey && w.to === pinBKey) || (w.from === pinBKey && w.to === pinAKey)
        );
        if (exists) return false;
        syncNextUidFromDoc(doc);
        let wireId = uid('w');
        while (doc.wires.some(w => w.id === wireId)) wireId = uid('w');
        doc.wires.push({
            id: wireId,
            from: pinAKey,
            to: pinBKey,
            waypoints
        });
        return true;
    }

    // =========================================================================
    // 3. ELECTRICAL & DIGITAL LOGIC IC SOLVER
    // =========================================================================
    function evalSingleGate(type, vals) {
        if (!vals.length) return null;
        const has0 = vals.some(v => v === 0);
        const has1 = vals.some(v => v === 1);
        const hasE = vals.some(v => v === 'E');
        const allKnown = vals.every(v => v === 0 || v === 1);
        // Logisim-evolution 4-state dominant-input semantics:
        // AND(0, X)=0, NAND(0, X)=1, OR(1, X)=1, NOR(1, X)=0 (enables cross-coupled 7400/7402 SR latches & masks contention 'E'!)
        switch (type) {
            case 'NOT':
                if (hasE) return 'E';
                return allKnown ? (vals[0] === 1 ? 0 : 1) : null;
            case 'BUF':
                if (hasE) return 'E';
                return allKnown ? (vals[0] === 1 ? 1 : 0) : null;
            case 'AND':
                if (has0) return 0;
                if (hasE) return 'E';
                return allKnown ? 1 : null;
            case 'NAND':
                if (has0) return 1;
                if (hasE) return 'E';
                return allKnown ? 0 : null;
            case 'OR':
                if (has1) return 1;
                if (hasE) return 'E';
                return allKnown ? 0 : null;
            case 'NOR':
                if (has1) return 0;
                if (hasE) return 'E';
                return allKnown ? 1 : null;
            case 'XOR':
                if (hasE) return 'E';
                return allKnown ? vals.reduce((a, b) => a ^ b, 0) : null;
            case 'XNOR':
                if (hasE) return 'E';
                return allKnown ? (vals.reduce((a, b) => a ^ b, 0) === 1 ? 0 : 1) : null;
            default:
                return null;
        }
    }

    function evaluateICBench(doc, simOpts = {}) {
        const dt = Math.max(0, Number(simOpts?.dt) || 0);
        const pins = allICPins(doc);
        const adj = new Map();
        const wireConnectedPins = new Set();

        for (const k of pins.keys()) {
            adj.set(k, new Set());
        }

        function addEdge(a, b) {
            if (!adj.has(a)) adj.set(a, new Set());
            if (!adj.has(b)) adj.set(b, new Set());
            adj.get(a).add(b);
            adj.get(b).add(a);
        }

        for (const w of doc.wires) {
            if (pins.has(w.from) && pins.has(w.to)) {
                addEdge(w.from, w.to);
                wireConnectedPins.add(w.from);
                wireConnectedPins.add(w.to);
            }
        }

        // Resistors act as finite-impedance resistive links (never zero-ohm shorts!)
        // Capacitors store charge & form real RC timing networks on NE555 timers!
        // Closed switches conduct between in and out when both terminals are wired in series
        const resistorLinks = [];
        const capacitorLinks = [];
        for (const comp of doc.components) {
            if (comp.kind === 'resistor') {
                resistorLinks.push({
                    aKey: `${comp.id}:a`,
                    bKey: `${comp.id}:b`,
                    ohms: Math.max(1, Number(comp.ohms) || 220)
                });
            } else if (comp.kind === 'capacitor') {
                capacitorLinks.push({
                    comp,
                    aKey: `${comp.id}:a`,
                    bKey: `${comp.id}:b`,
                    farads: Math.max(1e-12, Number(comp.farads) || 1e-7)
                });
            } else if ((comp.kind === 'switch' && comp.closed) || (comp.kind === 'pushbutton' && comp.pressed)) {
                const inKey = `${comp.id}:in`;
                const outKey = `${comp.id}:out`;
                if (wireConnectedPins.has(inKey) && wireConnectedPins.has(outKey)) {
                    addEdge(inKey, outKey);
                }
            } else if (comp.kind === 'spdt') {
                const targetThrow = comp.throwIndex ? `${comp.id}:t2` : `${comp.id}:t1`;
                addEdge(`${comp.id}:com`, targetThrow);
            }
        }

        // Find connected nets via BFS
        const pinToNet = new Map();
        const nets = [];
        for (const k of pins.keys()) {
            if (pinToNet.has(k)) continue;
            const netIdx = nets.length;
            const members = [];
            const queue = [k];
            let qHead = 0;
            pinToNet.set(k, netIdx);
            while (qHead < queue.length) {
                const cur = queue[qHead++];
                members.push(cur);
                const neighbors = adj.get(cur);
                if (!neighbors) continue;
                for (const nb of neighbors) {
                    if (!pinToNet.has(nb)) {
                        pinToNet.set(nb, netIdx);
                        queue.push(nb);
                    }
                }
            }
            nets.push({ id: netIdx, pins: members, value: null, conflict: false, hasTrueGround: false });
        }

        // Track strong vs weak drivers per net
        // Strong drivers: battery pos (1), battery neg (0), gnd (0), clock (0/1), closed standalone switch (1), IC gate outputs (0/1)
        // Weak drivers: open logic switch pull-down (0) so IC gate inputs read LOW (0) without acting as a current sink to ground
        const baseStrongDrivers = new Map(); // pinKey -> 0 | 1
        const baseWeakDrivers = new Map();   // pinKey -> 0 | 1
        const openSeriesSwitches = [];       // { inKey, outKey }

        for (const comp of doc.components) {
            if (comp.kind === 'battery') {
                baseStrongDrivers.set(`${comp.id}:pos`, 1);
                baseStrongDrivers.set(`${comp.id}:neg`, 0);
            } else if (comp.kind === 'vcc') {
                baseStrongDrivers.set(`${comp.id}:pin`, 1);
            } else if (comp.kind === 'gnd') {
                baseStrongDrivers.set(`${comp.id}:pin`, 0);
            } else if (comp.kind === 'clock') {
                baseStrongDrivers.set(`${comp.id}:out`, comp.value ? 1 : 0);
            } else if (comp.kind === 'logic_state' || comp.kind === 'pulser') {
                baseStrongDrivers.set(`${comp.id}:out`, comp.value ? 1 : 0);
            } else if (comp.kind === 'hex_input') {
                const hv = Number.isFinite(comp.value) ? (comp.value & 0x0F) : 0;
                for (let b = 0; b < 4; b++) {
                    baseStrongDrivers.set(`${comp.id}:B${b}`, (hv >> b) & 1);
                }
            } else if (comp.kind === 'dip4') {
                const bits = Array.isArray(comp.bits) ? comp.bits : [0, 0, 0, 0];
                for (let b = 0; b < 4; b++) {
                    const key = `${comp.id}:B${b}`;
                    if (bits[b]) baseStrongDrivers.set(key, 1);
                    else baseWeakDrivers.set(key, 0);
                }
            } else if (comp.kind === 'switch' || comp.kind === 'pushbutton') {
                const isClosed = comp.kind === 'switch' ? Boolean(comp.closed) : Boolean(comp.pressed);
                const inKey = `${comp.id}:in`;
                const outKey = `${comp.id}:out`;
                const inWired = wireConnectedPins.has(inKey);
                const outWired = wireConnectedPins.has(outKey);
                if (inWired && outWired) {
                    if (!isClosed) {
                        openSeriesSwitches.push({ inKey, outKey });
                    }
                } else {
                    // Standalone logic switch/button mode (works whether user wired 'out' or 'in'):
                    const activeKey = (inWired && !outWired) ? inKey : outKey;
                    if (isClosed) {
                        baseStrongDrivers.set(activeKey, 1);
                    } else {
                        baseWeakDrivers.set(activeKey, 0);
                    }
                }
            } else if (comp.kind === 'ic' && doc.autoPower) {
                const spec = IC_CATALOG[comp.model];
                const vccPin = spec?.vccPin || 14;
                const gndPin = spec?.gndPin || 7;
                baseStrongDrivers.set(`${comp.id}:${vccPin}`, 1);
                baseStrongDrivers.set(`${comp.id}:${gndPin}`, 0);
            }
        }

        const icOutputDrivers = new Map(); // pinKey -> 0 | 1 (strong totem-pole or OC sink)
        const icWeakDrivers = new Map();   // pinKey -> 0 | 1 (open-collector released HIGH — conflict-free wired-AND)
        const icErrorDrivers = new Set();  // pinKey -> propagating contention 'E'
        const icStates = new Map();        // compId -> { powered, fault, gates: Map(gateId -> { outVal, inVals }), msiSummary }

        function setICDriver(outKey, outVal, isOC = false) {
            let changed = false;
            if (outVal === 'E') {
                if (icOutputDrivers.delete(outKey)) changed = true;
                if (icWeakDrivers.delete(outKey)) changed = true;
                if (!icErrorDrivers.has(outKey)) {
                    icErrorDrivers.add(outKey);
                    changed = true;
                }
                return changed;
            }
            if (icErrorDrivers.delete(outKey)) changed = true;
            if (outVal === 0) {
                if (icWeakDrivers.delete(outKey)) changed = true;
                if (icOutputDrivers.get(outKey) !== 0) {
                    icOutputDrivers.set(outKey, 0);
                    changed = true;
                }
            } else if (outVal === 1) {
                if (isOC) {
                    if (icOutputDrivers.delete(outKey)) changed = true;
                    if (icWeakDrivers.get(outKey) !== 1) {
                        icWeakDrivers.set(outKey, 1);
                        changed = true;
                    }
                } else {
                    if (icWeakDrivers.delete(outKey)) changed = true;
                    if (icOutputDrivers.get(outKey) !== 1) {
                        icOutputDrivers.set(outKey, 1);
                        changed = true;
                    }
                }
            } else {
                if (icOutputDrivers.delete(outKey)) changed = true;
                if (icWeakDrivers.delete(outKey)) changed = true;
            }
            return changed;
        }

        function isPinOpenCollector(spec, pinNum) {
            return Boolean(spec && (spec.openCollector || (Array.isArray(spec.openCollectorPins) && spec.openCollectorPins.includes(pinNum))));
        }

        // Precompute resistor graph & exact Thévenin RC analyzer for NE555 timers
        const rcResAdj = Array.from({ length: nets.length }, () => []);
        for (const rl of resistorLinks) {
            const na = pinToNet.get(rl.aKey);
            const nb = pinToNet.get(rl.bKey);
            if (na === undefined || nb === undefined || na === nb) continue;
            const g = 1 / rl.ohms;
            rcResAdj[na].push({ nb, g });
            rcResAdj[nb].push({ nb: na, g });
        }
        const ne555Stepped = new Set();
        const ne555RcCache = new Map();

        function solveRcThevenin(targetNet, fixedV) {
            if (targetNet === undefined) return { vTh: null, rTh: Infinity };
            if (fixedV.has(targetNet)) return { vTh: fixedV.get(targetNet), rTh: 15 };
            // Gather reachable nets from targetNet through resistors (stopping at fixed nodes)
            const vis = new Set([targetNet]);
            const queue = [targetNet];
            const freeNodes = [targetNet];
            for (let qi = 0; qi < queue.length; qi++) {
                const u = queue[qi];
                for (const e of rcResAdj[u]) {
                    if (vis.has(e.nb)) continue;
                    vis.add(e.nb);
                    if (!fixedV.has(e.nb)) {
                        freeNodes.push(e.nb);
                        queue.push(e.nb);
                    }
                }
            }
            // Check if any fixed node borders this component
            let touchesFixed = false;
            for (const u of freeNodes) {
                for (const e of rcResAdj[u]) {
                    if (fixedV.has(e.nb)) { touchesFixed = true; break; }
                }
                if (touchesFixed) break;
            }
            if (!touchesFixed) return { vTh: null, rTh: Infinity };

            // 1) Open-circuit voltage V_th via Gauss-Seidel relaxation
            const vOpen = new Map();
            for (const [k, val] of fixedV.entries()) vOpen.set(k, val);
            for (const u of freeNodes) vOpen.set(u, 2.5);
            for (let it = 0; it < 48; it++) {
                let maxD = 0;
                for (const u of freeNodes) {
                    let num = 0, den = 0;
                    for (const e of rcResAdj[u]) {
                        const vn = vOpen.get(e.nb);
                        if (vn !== undefined) { num += e.g * vn; den += e.g; }
                    }
                    if (den > 0) {
                        const nv = num / den;
                        const d = Math.abs(nv - vOpen.get(u));
                        if (d > maxD) maxD = d;
                        vOpen.set(u, nv);
                    }
                }
                if (maxD < 1e-5) break;
            }
            const vTh = vOpen.get(targetNet);

            // 2) Thévenin resistance R_th: zero all fixed sources, drive targetNet = 1.0V, measure I_out
            const vTest = new Map();
            for (const k of fixedV.keys()) vTest.set(k, 0);
            for (const u of freeNodes) vTest.set(u, u === targetNet ? 1.0 : 0.0);
            const otherFree = freeNodes.filter(u => u !== targetNet);
            for (let it = 0; it < 48; it++) {
                let maxD = 0;
                for (const u of otherFree) {
                    let num = 0, den = 0;
                    for (const e of rcResAdj[u]) {
                        const vn = vTest.get(e.nb);
                        if (vn !== undefined) { num += e.g * vn; den += e.g; }
                    }
                    if (den > 0) {
                        const nv = num / den;
                        const d = Math.abs(nv - vTest.get(u));
                        if (d > maxD) maxD = d;
                        vTest.set(u, nv);
                    }
                }
                if (maxD < 1e-5) break;
            }
            let iOut = 0;
            for (const e of rcResAdj[targetNet]) {
                const vn = vTest.get(e.nb);
                if (vn !== undefined) iOut += e.g * (1.0 - vn);
            }
            const rTh = iOut > 1e-12 ? (1 / iOut) : Infinity;
            return { vTh, rTh };
        }

        function analyzeNE555RC(comp) {
            if (ne555RcCache.has(comp.id)) return ne555RcCache.get(comp.id);
            const k1 = `${comp.id}:1`, k2 = `${comp.id}:2`, k3 = `${comp.id}:3`, k5 = `${comp.id}:5`, k6 = `${comp.id}:6`, k7 = `${comp.id}:7`, k8 = `${comp.id}:8`;
            const nGnd = pinToNet.get(k1), nTrig = pinToNet.get(k2), nOut = pinToNet.get(k3);
            const nCtrl = pinToNet.get(k5), nThrs = pinToNet.get(k6), nDis = pinToNet.get(k7), nVcc = pinToNet.get(k8);
            const w2 = wireConnectedPins.has(k2), w6 = wireConnectedPins.has(k6);
            const astableTie = w2 && w6 && nTrig === nThrs;

            // Collect VCC (5V) and GND (0V) rail nets
            const vccNets = new Set();
            const gndNets = new Set();
            if (nVcc !== undefined) vccNets.add(nVcc);
            if (nGnd !== undefined) gndNets.add(nGnd);
            for (const [pk, val] of baseStrongDrivers.entries()) {
                const nid = pinToNet.get(pk);
                if (nid === undefined) continue;
                if (val === 1) vccNets.add(nid);
                else if (val === 0) gndNets.add(nid);
            }

            // Sum timing capacitors tied between nThrs (Pin 6) and GND or VCC
            let capGndF = 0, capVccF = 0;
            if (nThrs !== undefined) {
                for (const cl of capacitorLinks) {
                    const na = pinToNet.get(cl.aKey);
                    const nb = pinToNet.get(cl.bKey);
                    if (na === undefined || nb === undefined || na === nb) continue;
                    const other = na === nThrs ? nb : (nb === nThrs ? na : undefined);
                    if (other === undefined) continue;
                    if (gndNets.has(other)) capGndF += cl.farads;
                    else if (vccNets.has(other)) capVccF += cl.farads;
                }
            }
            const capF = capGndF + capVccF;
            const capToVcc = capVccF > 0 && capGndF === 0;

            // Control voltage thresholds (default 2/3 VCC = 3.333V, 1/3 VCC = 1.667V)
            // Shorting Pin 5 (CTRL) directly to GND collapses comparator threshold to 0V; tying directly to VCC sets 5.0V (halting oscillation).
            const ctrlShortedGnd = wireConnectedPins.has(k5) && nCtrl !== undefined && gndNets.has(nCtrl);
            const ctrlTiedVcc = wireConnectedPins.has(k5) && nCtrl !== undefined && (nCtrl === nVcc || vccNets.has(nCtrl));
            let vHi = (5 * 2) / 3;
            if (ctrlTiedVcc) {
                vHi = 5.0;
            } else if (!ctrlShortedGnd && wireConnectedPins.has(k5) && nCtrl !== undefined && nCtrl !== nGnd) {
                const ctrlFixed = new Map();
                for (const vn of vccNets) ctrlFixed.set(vn, 5);
                for (const gn of gndNets) ctrlFixed.set(gn, 0);
                for (const [pk, bit] of icOutputDrivers.entries()) {
                    const ni = pinToNet.get(pk);
                    if (ni !== undefined && !ctrlFixed.has(ni)) ctrlFixed.set(ni, bit ? 5 : 0);
                }
                if (ctrlFixed.has(nCtrl)) {
                    vHi = Math.max(0.2, Math.min(5.0, ctrlFixed.get(nCtrl)));
                } else {
                    const savedAdj = rcResAdj[nCtrl];
                    if (savedAdj.length > 0) {
                        rcResAdj[nCtrl] = [...savedAdj, { nb: nVcc, g: 1 / 5000 }, { nb: nGnd, g: 1 / 10000 }];
                        const cTh = solveRcThevenin(nCtrl, ctrlFixed);
                        rcResAdj[nCtrl] = savedAdj;
                        if (cTh.vTh !== null && Number.isFinite(cTh.vTh)) {
                            vHi = Math.max(0.5, Math.min(4.95, cTh.vTh));
                        }
                    }
                }
            }
            const vLo = vHi * 0.5;

            let mode = 'BISTABLE';
            let chg = { vTh: null, rTh: Infinity };
            let dis = { vTh: null, rTh: Infinity };
            let tHigh = 0, tLow = 0, freqHz = 0, dutyPct = 50, monoT = 0;

            if (ctrlShortedGnd) {
                mode = 'RC_CTRL_SHORT';
            } else if (capF > 0) {
                // Charge state (q=1): Pin 7 is OPEN (High-Z), Pin 3 = 5V
                const fixedChg = new Map();
                for (const vn of vccNets) fixedChg.set(vn, 5);
                for (const gn of gndNets) fixedChg.set(gn, 0);
                if (nOut !== undefined && !gndNets.has(nOut)) fixedChg.set(nOut, 5);
                chg = solveRcThevenin(nThrs, fixedChg);

                // Discharge state (q=0): Pin 7 sinks to 0V, Pin 3 = 0V
                const fixedDis = new Map();
                for (const vn of vccNets) fixedDis.set(vn, 5);
                for (const gn of gndNets) fixedDis.set(gn, 0);
                if (nDis !== undefined && !vccNets.has(nDis)) fixedDis.set(nDis, 0);
                if (nOut !== undefined && !vccNets.has(nOut)) fixedDis.set(nOut, 0);
                dis = solveRcThevenin(nThrs, fixedDis);

                if (astableTie) {
                    const canChg = chg.vTh !== null && chg.vTh > vHi + 0.05 && Number.isFinite(chg.rTh);
                    const canDis = dis.vTh !== null && dis.vTh < vLo - 0.05 && Number.isFinite(dis.rTh);
                    if (canChg && canDis) {
                        mode = 'RC_ASTABLE';
                        tHigh = chg.rTh * capF * Math.log((chg.vTh - vLo) / (chg.vTh - vHi));
                        tLow = dis.rTh * capF * Math.log((vHi - dis.vTh) / (vLo - dis.vTh));
                        const period = Math.max(1e-9, tHigh + tLow);
                        freqHz = 1 / period;
                        dutyPct = (tHigh / period) * 100;
                    } else {
                        mode = 'RC_INCOMPLETE';
                    }
                } else if (chg.vTh !== null && chg.vTh > vHi + 0.05 && Number.isFinite(chg.rTh)) {
                    mode = 'RC_MONOSTABLE';
                    const v0 = (dis.vTh !== null && Number.isFinite(dis.vTh)) ? dis.vTh : 0;
                    monoT = chg.rTh * capF * Math.log((chg.vTh - v0) / (chg.vTh - vHi));
                } else {
                    mode = 'RC_INCOMPLETE';
                }
            } else if ((!w2 && !w6) || astableTie) {
                mode = 'DIGITAL_ASTABLE';
            } else {
                mode = 'BISTABLE';
            }

            const info = { mode, capF, capToVcc, vHi, vLo, chg, dis, tHigh, tLow, freqHz, dutyPct, monoT, astableTie, w2, w6 };
            ne555RcCache.set(comp.id, info);
            return info;
        }

        function formatFreqShort(hz) {
            if (!Number.isFinite(hz) || hz <= 0) return '—';
            if (hz >= 1e6) return `${(hz / 1e6).toFixed(2)} MHz`;
            if (hz >= 1e3) return `${(hz / 1e3).toFixed(2)} kHz`;
            if (hz >= 10) return `${hz.toFixed(1)} Hz`;
            return `${hz.toFixed(2)} Hz`;
        }

        function evalMsiIC(comp, spec, getPin, phase = 'settle', dtSec = 0, monostableStepped = null) {
            if (!comp.state) {
                comp.state = {
                    q: [0, 0, 0, 0],
                    qBar: [1, 1, 1, 1],
                    count: 0,
                    prevClk1: null,
                    prevClk2: null
                };
            }
            const st = comp.state;
            const isCommit = phase === 'commit';
            const P = (pin, def = 0) => {
                const v = getPin(`${comp.id}:${pin}`);
                return (v === 0 || v === 1) ? v : def;
            };
            const outPins = new Map();
            let summary = '';

            if (comp.model === '7474') {
                // Dual Positive-Edge-Triggered D Flip-Flop w/ Preset & Clear (active-low PRE'/CLR' float HIGH)
                const clr1 = P(1, 1), d1 = P(2, 0), clk1 = P(3, 0), pre1 = P(4, 1);
                const clr2 = P(13, 1), d2 = P(12, 0), clk2 = P(11, 0), pre2 = P(10, 1);

                let q1 = st.q[0] ? 1 : 0;
                let qb1 = st.qBar[0] ? 1 : 0;
                if (pre1 === 0 && clr1 === 0) {
                    q1 = 1; qb1 = 1;
                } else if (pre1 === 0) {
                    q1 = 1; qb1 = 0;
                } else if (clr1 === 0) {
                    q1 = 0; qb1 = 1;
                } else if (isCommit && st.prevClk1 === 0 && clk1 === 1) {
                    q1 = d1; qb1 = d1 ? 0 : 1;
                }

                let q2 = st.q[1] ? 1 : 0;
                let qb2 = st.qBar[1] ? 1 : 0;
                if (pre2 === 0 && clr2 === 0) {
                    q2 = 1; qb2 = 1;
                } else if (pre2 === 0) {
                    q2 = 1; qb2 = 0;
                } else if (clr2 === 0) {
                    q2 = 0; qb2 = 1;
                } else if (isCommit && st.prevClk2 === 0 && clk2 === 1) {
                    q2 = d2; qb2 = d2 ? 0 : 1;
                }

                if (isCommit) {
                    st.q[0] = q1; st.qBar[0] = qb1; st.prevClk1 = clk1;
                    st.q[1] = q2; st.qBar[1] = qb2; st.prevClk2 = clk2;
                }
                outPins.set(5, q1); outPins.set(6, qb1);
                outPins.set(9, q2); outPins.set(8, qb2);
                summary = `Q1=${q1} Q2=${q2}`;
            } else if (comp.model === '7475') {
                // Authentic TI SN74LS75N 4-Bit Bistable Transparent D-Latch (Pin 5=VCC, Pin 12=GND)
                // Pin 13=EN12 (latches 1 & 2), Pin 4=EN34 (latches 3 & 4)
                // 1D=2->1Q=16/1Q'=1, 2D=3->2Q=15/2Q'=14, 3D=6->3Q=10/3Q'=11, 4D=7->4Q=9/4Q'=8
                const d1 = P(2, 0), d2 = P(3, 0), en12 = P(13, 0);
                const d3 = P(6, 0), d4 = P(7, 0), en34 = P(4, 0);
                const q = [...(st.q || [0, 0, 0, 0])];
                if (en12 === 1) { q[0] = d1; q[1] = d2; }
                if (en34 === 1) { q[2] = d3; q[3] = d4; }
                if (isCommit) {
                    st.q = q;
                    st.qBar = q.map(b => (b ? 0 : 1));
                }
                outPins.set(16, q[0]); outPins.set(1, q[0] ? 0 : 1);
                outPins.set(15, q[1]); outPins.set(14, q[1] ? 0 : 1);
                outPins.set(10, q[2]); outPins.set(11, q[2] ? 0 : 1);
                outPins.set(9, q[3]); outPins.set(8, q[3] ? 0 : 1);
                summary = `Q=${q[3]}${q[2]}${q[1]}${q[0]}`;
            } else if (comp.model === '74279') {
                // Authentic TI SN74LS279AN Quad Active-Low S'-R' Latch (Latches 1 & 3 have dual S1'/S2')
                // 1: R'=1, S1'=2, S2'=3 -> Q=4; 2: R'=5, S'=6 -> Q=7; 3: R'=10, S1'=11, S2'=12 -> Q=9; 4: R'=14, S'=15 -> Q=13
                const latches = [
                    { rN: P(1, 1), sN: (P(2, 1) === 0 || P(3, 1) === 0) ? 0 : 1, qPin: 4, idx: 0 },
                    { rN: P(5, 1), sN: P(6, 1), qPin: 7, idx: 1 },
                    { rN: P(10, 1), sN: (P(11, 1) === 0 || P(12, 1) === 0) ? 0 : 1, qPin: 9, idx: 2 },
                    { rN: P(14, 1), sN: P(15, 1), qPin: 13, idx: 3 }
                ];
                const q = [...(st.q || [0, 0, 0, 0])];
                for (const l of latches) {
                    if (l.sN === 0 && l.rN === 1) q[l.idx] = 1;
                    else if (l.sN === 1 && l.rN === 0) q[l.idx] = 0;
                    else if (l.sN === 0 && l.rN === 0) q[l.idx] = 1; // TI SN74LS279A: S'=R'=L forces Q=H
                    outPins.set(l.qPin, q[l.idx]);
                }
                if (isCommit) { st.q = q; st.qBar = q.map(b => (b ? 0 : 1)); }
                summary = `Q=${q[3]}${q[2]}${q[1]}${q[0]}`;
            } else if (comp.model === '74283') {
                // 4-Bit Binary Full Adder with Fast Carry
                const a = (P(12, 0) << 3) | (P(14, 0) << 2) | (P(3, 0) << 1) | P(5, 0);
                const b = (P(11, 0) << 3) | (P(15, 0) << 2) | (P(2, 0) << 1) | P(6, 0);
                const c0 = P(7, 0);
                const sum = a + b + c0;
                outPins.set(4, (sum >> 0) & 1);
                outPins.set(1, (sum >> 1) & 1);
                outPins.set(13, (sum >> 2) & 1);
                outPins.set(10, (sum >> 3) & 1);
                outPins.set(9, (sum >> 4) & 1);
                summary = `${a}+${b}+${c0}=${sum}`;
            } else if (comp.model === '74157') {
                // Quad 2-to-1 Data Multiplexer (Pin 1 = SEL, Pin 15 = EN' active-low)
                const sel = P(1, 0);
                const enBar = P(15, 0);
                if (enBar === 1) {
                    outPins.set(4, 0); outPins.set(7, 0); outPins.set(9, 0); outPins.set(12, 0);
                    summary = 'DISABLED';
                } else {
                    const y1 = sel ? P(3, 0) : P(2, 0);
                    const y2 = sel ? P(6, 0) : P(5, 0);
                    const y3 = sel ? P(10, 0) : P(11, 0);
                    const y4 = sel ? P(13, 0) : P(14, 0);
                    outPins.set(4, y1); outPins.set(7, y2); outPins.set(9, y3); outPins.set(12, y4);
                    summary = `SEL=${sel ? 'B' : 'A'} Y=${y4}${y3}${y2}${y1}`;
                }
            } else if (comp.model === '74148') {
                // Authentic TI SN74LS148N 8-to-3 Active-Low Priority Encoder (Logisim-evolution Ttl74148)
                // Inputs I0'..I7' on pins 10,11,12,13,1,2,3,4; Pin 5 = EI'; Outputs A0'=9, A1'=7, A2'=6, GS'=14, EO'=15
                const eiN = P(5, 0);
                if (eiN === 1) {
                    outPins.set(9, 1); outPins.set(7, 1); outPins.set(6, 1);
                    outPins.set(14, 1); outPins.set(15, 1);
                    summary = 'DISABLED (EI\'=1)';
                } else {
                    const inPins = [10, 11, 12, 13, 1, 2, 3, 4];
                    let pri = -1;
                    for (let i = 7; i >= 0; i--) {
                        if (P(inPins[i], 1) === 0) { pri = i; break; }
                    }
                    const valid = pri >= 0;
                    const code = valid ? pri : 0;
                    outPins.set(9, valid ? (((code >> 0) & 1) ^ 1) : 1);
                    outPins.set(7, valid ? (((code >> 1) & 1) ^ 1) : 1);
                    outPins.set(6, valid ? (((code >> 2) & 1) ^ 1) : 1);
                    outPins.set(14, valid ? 0 : 1);
                    outPins.set(15, valid ? 1 : 0);
                    summary = valid ? `PRI=I${pri}' (${code})` : 'IDLE (EO\'=0)';
                }
            } else if (comp.model === '7493') {
                // Authentic TI SN74LS93N 4-Bit Binary Ripple Counter (Logisim-evolution Ttl7493)
                // Split ÷2 (Pin 14=CKA -> Pin 12=QA) & ÷8 (Pin 1=CKB -> Pin 9=QB, Pin 8=QC, Pin 11=QD); Reset: R01=2 & R02=3
                const cka = P(14, 0), ckb = P(1, 0);
                const r0 = P(2, 0) === 1 && P(3, 0) === 1;
                let qa = st.qa93 ? 1 : 0;
                let mod8 = (st.mod8_93 || 0) & 0x07;
                if (r0) {
                    qa = 0; mod8 = 0;
                } else if (isCommit) {
                    if (st.prevCka93 === 1 && cka === 0) qa = qa ? 0 : 1;
                    if (st.prevCkb93 === 1 && ckb === 0) mod8 = (mod8 + 1) & 0x07;
                }
                if (isCommit) {
                    st.qa93 = qa; st.mod8_93 = mod8;
                    st.prevCka93 = cka; st.prevCkb93 = ckb;
                    st.count = (mod8 << 1) | qa;
                }
                const cnt = (mod8 << 1) | qa;
                outPins.set(12, qa);
                outPins.set(9, (mod8 >> 0) & 1);
                outPins.set(8, (mod8 >> 1) & 1);
                outPins.set(11, (mod8 >> 2) & 1);
                summary = `CNT=${cnt} (0x${cnt.toString(16).toUpperCase()})`;
            } else if (comp.model === '7476') {
                // Dual Negative-Edge J-K Flip-Flop w/ Async Preset' & Clear'
                const clk1 = P(1, 0), pre1 = P(2, 1), clr1 = P(3, 1), j1 = P(4, 0), k1 = P(16, 0);
                const clk2 = P(6, 0), pre2 = P(7, 1), clr2 = P(8, 1), j2 = P(9, 0), k2 = P(12, 0);

                let q1 = st.q[0] ? 1 : 0;
                let qb1 = st.qBar[0] ? 1 : 0;
                if (pre1 === 0 && clr1 === 0) {
                    q1 = 1; qb1 = 1;
                } else if (pre1 === 0) {
                    q1 = 1; qb1 = 0;
                } else if (clr1 === 0) {
                    q1 = 0; qb1 = 1;
                } else if (isCommit) {
                    if (st.prevClk76_1 === undefined) {
                        st.prevClk76_1 = clk1;
                    } else if (st.prevClk76_1 === 1 && clk1 === 0) {
                        if (j1 === 1 && k1 === 0) { q1 = 1; qb1 = 0; }
                        else if (j1 === 0 && k1 === 1) { q1 = 0; qb1 = 1; }
                        else if (j1 === 1 && k1 === 1) { q1 = q1 ? 0 : 1; qb1 = q1 ? 0 : 1; }
                    }
                }

                let q2 = st.q[1] ? 1 : 0;
                let qb2 = st.qBar[1] ? 1 : 0;
                if (pre2 === 0 && clr2 === 0) {
                    q2 = 1; qb2 = 1;
                } else if (pre2 === 0) {
                    q2 = 1; qb2 = 0;
                } else if (clr2 === 0) {
                    q2 = 0; qb2 = 1;
                } else if (isCommit) {
                    if (st.prevClk76_2 === undefined) {
                        st.prevClk76_2 = clk2;
                    } else if (st.prevClk76_2 === 1 && clk2 === 0) {
                        if (j2 === 1 && k2 === 0) { q2 = 1; qb2 = 0; }
                        else if (j2 === 0 && k2 === 1) { q2 = 0; qb2 = 1; }
                        else if (j2 === 1 && k2 === 1) { q2 = q2 ? 0 : 1; qb2 = q2 ? 0 : 1; }
                    }
                }

                if (isCommit) {
                    st.q[0] = q1; st.qBar[0] = qb1; st.prevClk76_1 = clk1;
                    st.q[1] = q2; st.qBar[1] = qb2; st.prevClk76_2 = clk2;
                }
                outPins.set(15, q1); outPins.set(14, qb1);
                outPins.set(11, q2); outPins.set(10, qb2);
                summary = `Q1=${q1} Q2=${q2}`;
            } else if (comp.model === '74175') {
                // Quad Positive-Edge D Flip-Flop / 4-Bit Register
                const clr = P(1, 1), clk = P(9, 0);
                const d = [P(4, 0), P(5, 0), P(12, 0), P(13, 0)];
                const q = [...(st.q || [0, 0, 0, 0])];
                if (clr === 0) {
                    q[0] = 0; q[1] = 0; q[2] = 0; q[3] = 0;
                } else if (isCommit && st.prevClk175 === 0 && clk === 1) {
                    q[0] = d[0]; q[1] = d[1]; q[2] = d[2]; q[3] = d[3];
                }
                if (isCommit) {
                    st.q = q;
                    st.qBar = q.map(b => (b ? 0 : 1));
                    st.prevClk175 = clk;
                }
                outPins.set(2, q[0]); outPins.set(3, q[0] ? 0 : 1);
                outPins.set(7, q[1]); outPins.set(6, q[1] ? 0 : 1);
                outPins.set(10, q[2]); outPins.set(11, q[2] ? 0 : 1);
                outPins.set(15, q[3]); outPins.set(14, q[3] ? 0 : 1);
                summary = `REG=${q[3]}${q[2]}${q[1]}${q[0]}`;
            } else if (comp.model === '74161') {
                // Synchronous 4-Bit Binary Counter w/ Async CLR', Sync LOAD', ENP, ENT & RCO
                const clr = P(1, 1), clk = P(2, 0), enp = P(7, 1), loadBar = P(9, 1), ent = P(10, 1);
                const loadVal = (P(6, 0) << 3) | (P(5, 0) << 2) | (P(4, 0) << 1) | P(3, 0);
                let cnt = st.count || 0;
                if (clr === 0) {
                    cnt = 0;
                } else if (isCommit && st.prevClk161 === 0 && clk === 1) {
                    if (loadBar === 0) {
                        cnt = loadVal;
                    } else if (enp === 1 && ent === 1) {
                        cnt = (cnt + 1) & 0x0F;
                    }
                }
                if (isCommit) {
                    st.count = cnt;
                    st.prevClk161 = clk;
                }
                const rco = (cnt === 15 && ent === 1) ? 1 : 0;
                outPins.set(14, (cnt >> 0) & 1);
                outPins.set(13, (cnt >> 1) & 1);
                outPins.set(12, (cnt >> 2) & 1);
                outPins.set(11, (cnt >> 3) & 1);
                outPins.set(15, rco);
                summary = `CNT=${cnt} (0x${cnt.toString(16).toUpperCase()})${rco ? ' RCO' : ''}`;
            } else if (comp.model === '74164') {
                // 8-Bit SIPO Shift Register (Pin 1 = DSA, Pin 2 = DSB, Pin 8 = CLK, Pin 9 = CLR')
                // TTL AND-gated serial inputs: if only one of DSA/DSB is wired, the unconnected one floats HIGH (1)
                const rawA = getPin(`${comp.id}:1`);
                const rawB = getPin(`${comp.id}:2`);
                const dsa = (rawA === 0 || rawA === 1) ? rawA : ((rawB === 0 || rawB === 1) ? 1 : 0);
                const dsb = (rawB === 0 || rawB === 1) ? rawB : ((rawA === 0 || rawA === 1) ? 1 : 0);
                const clk = P(8, 0), clr = P(9, 1);
                let bits = st.shiftReg || 0;
                if (clr === 0) {
                    bits = 0;
                } else if (isCommit && st.prevClk164 === 0 && clk === 1) {
                    const din = (dsa === 1 && dsb === 1) ? 1 : 0;
                    bits = ((bits << 1) | din) & 0xFF;
                }
                if (isCommit) {
                    st.shiftReg = bits;
                    st.prevClk164 = clk;
                }
                const qPins = [3, 4, 5, 6, 10, 11, 12, 13];
                for (let i = 0; i < 8; i++) {
                    outPins.set(qPins[i], (bits >> i) & 1);
                }
                summary = `SR=0x${bits.toString(16).toUpperCase().padStart(2, '0')} (${bits.toString(2).padStart(8, '0')})`;
            } else if (comp.model === '74138') {
                // 3-to-8 Line Decoder / Demultiplexer (Active-Low Y0'..Y7')
                const addr = (P(3, 0) << 2) | (P(2, 0) << 1) | P(1, 0);
                const enabled = P(4, 0) === 0 && P(5, 0) === 0 && P(6, 1) === 1;
                const yPins = [15, 14, 13, 12, 11, 10, 9, 7];
                for (let i = 0; i < 8; i++) {
                    outPins.set(yPins[i], (enabled && i === addr) ? 0 : 1);
                }
                summary = enabled ? `SEL=Y${addr}' (A=${addr})` : 'DISABLED';
            } else if (comp.model === '74151') {
                // 8-to-1 Data Multiplexer (D0..D7 on 4,3,2,1,15,14,13,12; S0..S2 on 11,10,9; EN'=7; Y=5, Y'=6)
                const enBar = P(7, 0);
                const sel = (P(9, 0) << 2) | (P(10, 0) << 1) | P(11, 0);
                const dPins = [4, 3, 2, 1, 15, 14, 13, 12];
                if (enBar === 1) {
                    outPins.set(5, 0);
                    outPins.set(6, 1);
                    summary = 'DISABLED';
                } else {
                    const y = P(dPins[sel], 0);
                    outPins.set(5, y);
                    outPins.set(6, y ? 0 : 1);
                    summary = `S=${sel} → Y=${y}`;
                }
            } else if (comp.model === '7485') {
                // 4-Bit Magnitude Comparator (A3..A0 = 15,13,12,10; B3..B0 = 1,14,11,9; I<=2, I==3, I>=4; O>=5, O==6, O<=7)
                const a = (P(15, 0) << 3) | (P(13, 0) << 2) | (P(12, 0) << 1) | P(10, 0);
                const b = (P(1, 0) << 3) | (P(14, 0) << 2) | (P(11, 0) << 1) | P(9, 0);
                let gt = 0, eq = 0, lt = 0;
                if (a > b) {
                    gt = 1;
                } else if (a < b) {
                    lt = 1;
                } else {
                    const iLt = P(2, 0), iEq = P(3, 1), iGt = P(4, 0);
                    if (iEq === 1) { eq = 1; }
                    else if (iGt === 1 && iLt === 0) { gt = 1; }
                    else if (iLt === 1 && iGt === 0) { lt = 1; }
                    else if (iGt === 0 && iLt === 0) { gt = 1; lt = 1; }
                }
                outPins.set(5, gt);
                outPins.set(6, eq);
                outPins.set(7, lt);
                const sym = gt && !lt ? '>' : lt && !gt ? '<' : '=';
                summary = `A(${a}) ${sym} B(${b})`;
            } else if (comp.model === 'NE555') {
                // NE555P 8-Pin Timer IC (2=TRIG', 3=OUT, 4=RST', 6=THRS, 7=DIS open-collector)
                const trig = P(2, 1), rst = P(4, 1), thrs = P(6, 0);
                const rc = analyzeNE555RC(comp);
                st.mode555 = rc.mode;
                st.rcInfo555 = rc;

                let out = st.q555 === undefined ? (rc.mode === 'RC_MONOSTABLE' ? 0 : 0) : (st.q555 ? 1 : 0);
                if (st.vc555 === undefined || !Number.isFinite(st.vc555)) {
                    st.vc555 = rc.capToVcc ? 5.0 : 0.0;
                }
                let vc = st.vc555;

                if (rst === 0) {
                    out = 0;
                    if (isCommit) {
                        st.q555 = 0;
                        if (rc.capF > 0) st.vc555 = rc.capToVcc ? 5.0 : 0.0;
                    }
                } else if (rc.mode === 'RC_ASTABLE') {
                    // Preserve explicit state on static dt=0 evaluations (and clicks); advance analytical exponential RC when dt > 0!
                    if (isCommit && dt > 0 && !ne555Stepped.has(comp.id)) {
                        ne555Stepped.add(comp.id);
                        const period = Math.max(1e-9, rc.tHigh + rc.tLow);
                        const startOut = out;
                        let rem = dt;
                        // For high-frequency RC (period < dt), modulo-advance in O(1)
                        if (rem > 2 * period) {
                            rem = rem % period;
                        }
                        let guard = 0;
                        while (rem > 1e-9 && guard++ < 32) {
                            if (out === 1) {
                                const tau = rc.chg.rTh * rc.capF;
                                const vTarget = rc.chg.vTh;
                                if (vc >= rc.vHi - 1e-5) {
                                    vc = rc.vHi; out = 0;
                                } else if (vTarget > rc.vHi + 1e-4) {
                                    const tHit = -tau * Math.log((vTarget - rc.vHi) / Math.max(1e-9, vTarget - vc));
                                    if (rem >= tHit) {
                                        rem -= tHit; vc = rc.vHi; out = 0;
                                    } else {
                                        vc = vTarget - (vTarget - vc) * Math.exp(-rem / tau);
                                        rem = 0;
                                    }
                                } else {
                                    vc = vTarget - (vTarget - vc) * Math.exp(-rem / tau);
                                    rem = 0;
                                }
                            } else {
                                const tau = rc.dis.rTh * rc.capF;
                                const vTarget = rc.dis.vTh;
                                if (vc <= rc.vLo + 1e-5) {
                                    vc = rc.vLo; out = 1;
                                } else if (vTarget < rc.vLo - 1e-4) {
                                    const tHit = -tau * Math.log((rc.vLo - vTarget) / Math.max(1e-9, vc - vTarget));
                                    if (rem >= tHit) {
                                        rem -= tHit; vc = rc.vLo; out = 1;
                                    } else {
                                        vc = vTarget + (vc - vTarget) * Math.exp(-rem / tau);
                                        rem = 0;
                                    }
                                } else {
                                    vc = vTarget + (vc - vTarget) * Math.exp(-rem / tau);
                                    rem = 0;
                                }
                            }
                        }
                        // Prevent Nyquist aliasing freeze when frequency > 1/dt (multiple real cycles elapsed in dt)
                        if (period < dt && out === startOut) {
                            out = startOut ? 0 : 1;
                            vc = out ? rc.vLo : rc.vHi;
                        }
                        st.q555 = out;
                        st.vc555 = vc;
                    } else if (isCommit) {
                        st.q555 = out;
                    }
                } else if (rc.mode === 'RC_MONOSTABLE') {
                    // Monostable One-Shot: TRIG'=0 sets OUT=1; capacitor charges 0 -> 2/3 VCC in T = 1.1*R*C, then auto-resets!
                    if (trig === 0) {
                        out = 1;
                    }
                    if (isCommit && dt > 0 && !ne555Stepped.has(comp.id)) {
                        ne555Stepped.add(comp.id);
                        if (out === 1) {
                            const tau = rc.chg.rTh * rc.capF;
                            const vTarget = rc.chg.vTh;
                            vc = vTarget - (vTarget - vc) * Math.exp(-dt / Math.max(1e-9, tau));
                            if (vc >= rc.vHi) {
                                vc = rc.vHi;
                                if (trig !== 0) {
                                    out = 0;
                                }
                            }
                        } else {
                            const rDis = Number.isFinite(rc.dis.rTh) ? rc.dis.rTh : 15;
                            const vDis = rc.dis.vTh !== null ? rc.dis.vTh : 0;
                            const tau = rDis * rc.capF;
                            vc = vDis + (vc - vDis) * Math.exp(-dt / Math.max(1e-9, tau));
                        }
                        st.q555 = out;
                        st.vc555 = vc;
                    } else if (isCommit) {
                        st.q555 = out;
                    }
                } else if (rc.mode === 'DIGITAL_ASTABLE') {
                    if (isCommit) st.q555 = out;
                } else if (rc.mode === 'RC_CTRL_SHORT') {
                    // Pin 5 (CTRL) shorted straight to GND collapses threshold to 0V -> clamps OUT=0!
                    out = 0;
                    if (isCommit) st.q555 = 0;
                } else if (rc.mode === 'RC_INCOMPLETE') {
                    // Capacitor wired without complete charge/discharge path
                    if (trig === 0) out = 1;
                    if (isCommit) st.q555 = out;
                } else {
                    // Pure Bistable / Comparator SR mode
                    if (trig === 0) out = 1;
                    else if (thrs === 1) out = 0;
                    if (isCommit) st.q555 = out;
                }

                outPins.set(3, out);
                outPins.set(7, out); // Pin 7 is marked openCollectorPins:[7]: 0=strong sink to GND, 1=High-Z release!
                if (rst === 0) {
                    summary = 'RESET (0)';
                } else if (rc.mode === 'RC_ASTABLE') {
                    summary = `RC ${formatFreqShort(rc.freqHz)} · ${Math.round(rc.dutyPct)}% · Vc=${(st.vc555 || 0).toFixed(1)}V`;
                } else if (rc.mode === 'RC_MONOSTABLE') {
                    const tMs = rc.monoT >= 1 ? `${rc.monoT.toFixed(2)}s` : `${(rc.monoT * 1000).toFixed(0)}ms`;
                    summary = `MONO T=${tMs} · ${out ? 'PULSE' : 'IDLE'} · Vc=${(st.vc555 || 0).toFixed(1)}V`;
                } else if (rc.mode === 'RC_CTRL_SHORT') {
                    summary = 'CTRL→GND (REMOVE!)';
                } else if (rc.mode === 'RC_INCOMPLETE') {
                    summary = 'CHECK R1/R2/C WIRING';
                } else if (rc.mode === 'DIGITAL_ASTABLE') {
                    summary = `ASTABLE (${out ? 'HI' : 'LO'})`;
                } else {
                    summary = `OUT=${out ? 'HIGH' : 'LOW'}`;
                }
            } else if (comp.model === '74595') {
                // SN74HC595N 8-Bit Shift Register + Output Storage Latch
                // 14=SER, 11=SRCLK, 12=RCLK, 10=SRCLR', 13=OE', 15,1..7=QA..QH, 9=QH'
                const ser = P(14, 0), srclk = P(11, 0), rclk = P(12, 0), srclr = P(10, 1), oeN = P(13, 0);
                const prevShift = (st.shift595 || 0) & 0xFF;
                let shift = prevShift;
                let latch = (st.latch595 || 0) & 0xFF;
                if (srclr === 0) {
                    shift = 0;
                } else if (isCommit && st.prevSrClk595 === 0 && srclk === 1) {
                    shift = ((shift << 1) | ser) & 0xFF;
                }
                if (isCommit && st.prevRClk595 === 0 && rclk === 1) {
                    // Authentic TI SN74HC595N behavior: simultaneous SRCLK+RCLK latches pre-edge shift register
                    latch = srclr === 0 ? 0 : prevShift;
                }
                if (isCommit) {
                    st.shift595 = shift;
                    st.latch595 = latch;
                    st.prevSrClk595 = srclk;
                    st.prevRClk595 = rclk;
                }
                const qPins = [15, 1, 2, 3, 4, 5, 6, 7];
                if (oeN === 0) {
                    for (let i = 0; i < 8; i++) outPins.set(qPins[i], (latch >> i) & 1);
                }
                outPins.set(9, (shift >> 7) & 1); // QH' always active for daisy-chaining
                summary = `SR=0x${shift.toString(16).toUpperCase().padStart(2, '0')} LAT=0x${latch.toString(16).toUpperCase().padStart(2, '0')}`;
            } else if (comp.model === '74194') {
                // SN74LS194AN 4-Bit Bidirectional Universal Shift Register
                // 1=CLR', 2=SR, 3..6=A..D, 7=SL, 9=S0, 10=S1, 11=CLK, 15..12=QA..QD
                const clr = P(1, 1), sr = P(2, 0), sl = P(7, 0), s0 = P(9, 0), s1 = P(10, 0), clk = P(11, 0);
                const d = [P(3, 0), P(4, 0), P(5, 0), P(6, 0)];
                let q = Array.isArray(st.q194) ? st.q194.slice(0, 4) : [0, 0, 0, 0];
                let mode = st.mode194 || 'HOLD';
                if (clr === 0) {
                    q = [0, 0, 0, 0]; mode = 'CLR';
                } else if (isCommit && st.prevClk194 === 0 && clk === 1) {
                    const sel = (s1 << 1) | s0;
                    if (sel === 1) { q = [sr, q[0], q[1], q[2]]; mode = 'SH-R'; }
                    else if (sel === 2) { q = [q[1], q[2], q[3], sl]; mode = 'SH-L'; }
                    else if (sel === 3) { q = d; mode = 'LOAD'; }
                    else { mode = 'HOLD'; }
                }
                if (isCommit) { st.q194 = q; st.prevClk194 = clk; st.mode194 = mode; }
                outPins.set(15, q[0]); outPins.set(14, q[1]); outPins.set(13, q[2]); outPins.set(12, q[3]);
                summary = `${mode} [${q.join('')}]`;
            } else if (comp.model === '74165') {
                // SN74LS165N 8-Bit PISO Shift Register (authentic OR-gated CLK | CLK_INH)
                // 1=SH/LD', 2=CLK, 15=INH, 10=SER, 11..14=A..D, 3..6=E..H, 9=QH, 7=QH'
                const shLd = P(1, 1), clk = P(2, 0), inh = P(15, 0), ser = P(10, 0);
                const effClk = (clk === 1 || inh === 1) ? 1 : 0;
                let bits = (st.bits165 || 0) & 0xFF;
                if (shLd === 0) {
                    const dPins = [11, 12, 13, 14, 3, 4, 5, 6];
                    bits = 0;
                    for (let i = 0; i < 8; i++) {
                        if (P(dPins[i], 0)) bits |= (1 << i);
                    }
                } else if (isCommit && st.prevClk165 === 0 && effClk === 1) {
                    bits = ((bits << 1) | ser) & 0xFF;
                }
                if (isCommit) { st.bits165 = bits; st.prevClk165 = effClk; }
                const qh = (bits >> 7) & 1;
                outPins.set(9, qh);
                outPins.set(7, qh ? 0 : 1);
                summary = `${shLd === 0 ? 'LOAD' : 'PISO'} 0x${bits.toString(16).toUpperCase().padStart(2, '0')} QH=${qh}`;
            } else if (comp.model === '74195') {
                // SN74LS195AN 4-Bit Parallel-Access Shift Register
                // 1=CLR', 2=J, 3=K', 4..7=A..D, 9=SH/LD', 10=CLK, 15..12=QA..QD, 11=QD'
                const clr = P(1, 1), j = P(2, 0), kBar = P(3, 1), shLd = P(9, 1), clk = P(10, 0);
                const d = [P(4, 0), P(5, 0), P(6, 0), P(7, 0)];
                let q = Array.isArray(st.q195) ? st.q195.slice(0, 4) : [0, 0, 0, 0];
                if (clr === 0) {
                    q = [0, 0, 0, 0];
                } else if (isCommit && st.prevClk195 === 0 && clk === 1) {
                    if (shLd === 0) {
                        q = d;
                    } else {
                        let nextQA = q[0];
                        if (j === 1 && kBar === 1) nextQA = 1;
                        else if (j === 0 && kBar === 0) nextQA = 0;
                        else if (j === 1 && kBar === 0) nextQA = q[0] ? 0 : 1;
                        q = [nextQA, q[0], q[1], q[2]];
                    }
                }
                if (isCommit) { st.q195 = q; st.prevClk195 = clk; }
                outPins.set(15, q[0]); outPins.set(14, q[1]); outPins.set(13, q[2]); outPins.set(12, q[3]);
                outPins.set(11, q[3] ? 0 : 1);
                summary = `Q=[${q.join('')}]`;
            } else if (comp.model === '74173') {
                // SN74LS173AN 4-Bit D-Type Register with Clock Enable (G1', G2') & Active-High CLR
                // 1=M, 2=N, 3..6=Q0..Q3, 7=CLK, 9=G1', 10=G2', 11..14=D3..D0, 15=CLR
                const m = P(1, 0), n = P(2, 0), clk = P(7, 0), g1 = P(9, 0), g2 = P(10, 0), clr = P(15, 0);
                const d = [P(14, 0), P(13, 0), P(12, 0), P(11, 0)];
                let q = Array.isArray(st.q173) ? st.q173.slice(0, 4) : [0, 0, 0, 0];
                if (clr === 1) {
                    q = [0, 0, 0, 0];
                } else if (isCommit && g1 === 0 && g2 === 0 && st.prevClk173 === 0 && clk === 1) {
                    q = d;
                }
                if (isCommit) { st.q173 = q; st.prevClk173 = clk; }
                if (m === 0 && n === 0) {
                    outPins.set(3, q[0]); outPins.set(4, q[1]); outPins.set(5, q[2]); outPins.set(6, q[3]);
                }
                summary = `REG=[${q[3]}${q[2]}${q[1]}${q[0]}]`;
            } else if (comp.model === '74193') {
                // SN74LS193N 4-Bit Synchronous Up/Down Binary Counter
                // 15=A, 1=B, 10=C, 9=D; 5=UP, 4=DN, 11=LD', 14=CLR; 3=QA, 2=QB, 6=QC, 7=QD, 12=CO', 13=BO'
                const up = P(5, 1), dn = P(4, 1), ldN = P(11, 1), clr = P(14, 0);
                let cnt = (st.cnt193 || 0) & 0x0F;
                if (clr === 1) {
                    cnt = 0;
                } else if (ldN === 0) {
                    cnt = (P(9, 0) << 3) | (P(10, 0) << 2) | (P(1, 0) << 1) | P(15, 0);
                } else if (isCommit) {
                    if (st.prevUp193 === 0 && up === 1 && dn === 1) cnt = (cnt + 1) & 0x0F;
                    else if (st.prevDn193 === 0 && dn === 1 && up === 1) cnt = (cnt - 1) & 0x0F;
                }
                if (isCommit) { st.cnt193 = cnt; st.prevUp193 = up; st.prevDn193 = dn; }
                outPins.set(3, (cnt >> 0) & 1);
                outPins.set(2, (cnt >> 1) & 1);
                outPins.set(6, (cnt >> 2) & 1);
                outPins.set(7, (cnt >> 3) & 1);
                outPins.set(12, (cnt === 15 && up === 0) ? 0 : 1);
                outPins.set(13, (cnt === 0 && dn === 0) ? 0 : 1);
                summary = `UP/DN=${cnt} (0x${cnt.toString(16).toUpperCase()})`;
            } else if (comp.model === '7490') {
                // SN74LS90N BCD Decade Counter (14=CKA ÷2 -> 12=QA; 1=CKB ÷5 -> 9=QB, 8=QC, 11=QD; R01=2,R02=3; R91=6,R92=7)
                const cka = P(14, 0), ckb = P(1, 0);
                const r0 = P(2, 0) === 1 && P(3, 0) === 1;
                const r9 = P(6, 0) === 1 && P(7, 0) === 1;
                let qa = st.qa90 ? 1 : 0;
                let mod5 = (st.mod5_90 || 0) % 5;
                if (r9) {
                    qa = 1; mod5 = 4; // BCD 9 = 1001 (QD=1, QC=0, QB=0, QA=1)
                } else if (r0) {
                    qa = 0; mod5 = 0;
                } else if (isCommit) {
                    if (st.prevCka90 === 1 && cka === 0) qa = qa ? 0 : 1;
                    if (st.prevCkb90 === 1 && ckb === 0) mod5 = (mod5 + 1) % 5;
                }
                if (isCommit) { st.qa90 = qa; st.mod5_90 = mod5; st.prevCka90 = cka; st.prevCkb90 = ckb; }
                const qb = mod5 & 1, qc = (mod5 >> 1) & 1, qd = (mod5 >> 2) & 1;
                const bcdVal = (qd << 3) | (qc << 2) | (qb << 1) | qa;
                outPins.set(12, qa); outPins.set(9, qb); outPins.set(8, qc); outPins.set(11, qd);
                summary = `BCD=${bcdVal}`;
            } else if (comp.model === '4017') {
                // CD4017BE 10-Stage Johnson Decade Counter (14=CLK, 13=EN', 15=RST; Q0..Q9 decoded + 12=CO)
                const clk = P(14, 0), enN = P(13, 0), rst = P(15, 0);
                let step = (st.step4017 || 0) % 10;
                const clkRise = st.prevClk4017 === 0 && clk === 1 && enN === 0;
                const enFall = st.prevEn4017 === 1 && enN === 0 && clk === 1;
                if (rst === 1) {
                    step = 0;
                } else if (isCommit && (clkRise || enFall)) {
                    step = (step + 1) % 10;
                }
                if (isCommit) { st.step4017 = step; st.prevClk4017 = clk; st.prevEn4017 = enN; }
                const qPins = [3, 2, 4, 7, 10, 1, 5, 6, 9, 11];
                for (let i = 0; i < 10; i++) outPins.set(qPins[i], i === step ? 1 : 0);
                outPins.set(12, step < 5 ? 1 : 0);
                summary = `ACTIVE=Q${step}`;
            } else if (extra74xxPack && typeof extra74xxPack.evalExtra74xxIC === 'function') {
                const extraRes = extra74xxPack.evalExtra74xxIC(comp, spec, P, st, isCommit, dtSec, monostableStepped);
                if (extraRes) return extraRes;
            }

            return { outPins, summary };
        }

        // Persistent IslandNodalSolver cache within this evaluation:
        // When only digital driver 0/1 boundary voltages change (same strong-boundary set),
        // conductances G stay identical so island LU factors are reused in O(k²) via RHS-only solves!
        let _passiveSig = '';
        let _passiveSolver = null;
        let _passiveNodes = null;
        let _passiveNetToLocal = null;
        let _passiveTouched = null;
        let _passiveCapMeta = null;
        let _passiveFactorTotal = 0;
        let _passiveSolveTotal = 0;

        function resolveNets() {
            const netState = nets.map(net => {
                let hasStrong1 = false;
                let hasStrong0 = false;
                let hasWeak1 = false;
                let hasWeak0 = false;
                let hasErr = false;

                for (const pk of net.pins) {
                    if (icErrorDrivers.has(pk)) {
                        hasErr = true;
                    }
                    if (baseStrongDrivers.has(pk)) {
                        const v = baseStrongDrivers.get(pk);
                        if (v === 1) hasStrong1 = true;
                        if (v === 0) hasStrong0 = true;
                    }
                    if (icOutputDrivers.has(pk)) {
                        const v = icOutputDrivers.get(pk);
                        if (v === 1) hasStrong1 = true;
                        if (v === 0) hasStrong0 = true;
                    }
                    if (baseWeakDrivers.has(pk)) {
                        const v = baseWeakDrivers.get(pk);
                        if (v === 1) hasWeak1 = true;
                        if (v === 0) hasWeak0 = true;
                    }
                    if (icWeakDrivers.has(pk)) {
                        const v = icWeakDrivers.get(pk);
                        if (v === 1) hasWeak1 = true;
                        if (v === 0) hasWeak0 = true;
                    }
                }
                return { hasStrong1, hasStrong0, hasWeak1, hasWeak0, hasErr };
            });

            // Open series switches/pushbuttons:
            // - +5V on one side -> weak logic-0 pull-down on load side (not a true ground sink)
            // - GND on one side -> weak logic-1 pull-up on IC-input load side (supports active-low buttons without powering lamps/ICs!)
            const isGroundReturnLoadNet = nid => nets[nid].pins.some(pk => {
                const p = pins.get(pk);
                return p && (p.role === 'gnd' || p.pin === 'cathode' || p.pin === 'neg');
            });
            for (const sw of openSeriesSwitches) {
                const netA = pinToNet.get(sw.inKey);
                const netB = pinToNet.get(sw.outKey);
                if (netA === undefined || netB === undefined) continue;
                const stA = netState[netA];
                const stB = netState[netB];
                if (stA.hasStrong1 && !stB.hasStrong1 && !stB.hasStrong0) {
                    stB.hasWeak0 = true;
                } else if (stB.hasStrong1 && !stA.hasStrong1 && !stA.hasStrong0) {
                    stA.hasWeak0 = true;
                } else if (stA.hasStrong0 && !stB.hasStrong1 && !stB.hasStrong0 && !isGroundReturnLoadNet(netB)) {
                    stB.hasWeak1 = true;
                } else if (stB.hasStrong0 && !stA.hasStrong1 && !stA.hasStrong0 && !isGroundReturnLoadNet(netA)) {
                    stA.hasWeak1 = true;
                }
            }

            // Conductance-weighted resistive voltage relaxation across all resistors:
            // Exact Island-Partitioned Nodal Solve via SimCore when Resistors or Capacitors are present!
            // - Supports pull-ups, pull-downs, arbitrary voltage dividers, RC debouncers & Schmitt RC oscillators
            // - Contended ('E') nets NEVER leak fake +5V across resistors
            // - True ground requires <= 1 kOhm total path impedance (10k resistor won't falsely power an IC GND pin!)
            const netV = new Array(nets.length).fill(null);
            const hasStrong = new Array(nets.length).fill(false);
            const hasResGnd = new Array(nets.length).fill(false);
            const hasPassive = new Array(nets.length).fill(false);

            // Identify NE555 timing caps (already integrated analytically by NE555) so we don't double-stamp them
            const ne555CapIds = new Set();
            for (const c of doc.components) {
                if (c.kind === 'ic' && c.model === 'NE555') {
                    const nTh = pinToNet.get(`${c.id}:6`);
                    if (nTh !== undefined) {
                        for (const cl of capacitorLinks) {
                            const na = pinToNet.get(cl.aKey), nb = pinToNet.get(cl.bKey);
                            if (na === nTh || nb === nTh) ne555CapIds.add(cl.comp.id);
                        }
                    }
                }
            }
            const activeCaps = dt > 0 ? capacitorLinks.filter(cl => !ne555CapIds.has(cl.comp.id)) : [];

            for (let i = 0; i < nets.length; i++) {
                const st = netState[i];
                if (st.hasStrong1 && st.hasStrong0) {
                    hasStrong[i] = true;
                    netV[i] = null; // Contended net: do NOT inject fake +5V into resistor neighbors!
                } else if (st.hasStrong1) {
                    hasStrong[i] = true;
                    netV[i] = 5;
                } else if (st.hasStrong0) {
                    hasStrong[i] = true;
                    netV[i] = 0;
                    hasResGnd[i] = true;
                }
            }

            if (resistorLinks.length > 0 || activeCaps.length > 0) {
                const passiveNodes = [];
                const netToLocal = new Map();
                for (const rl of resistorLinks) {
                    const na = pinToNet.get(rl.aKey), nb = pinToNet.get(rl.bKey);
                    if (na === undefined || nb === undefined || na === nb) continue;
                    hasPassive[na] = true; hasPassive[nb] = true;
                    if (!hasStrong[na] && !netToLocal.has(na)) { netToLocal.set(na, passiveNodes.length); passiveNodes.push(na); }
                    if (!hasStrong[nb] && !netToLocal.has(nb)) { netToLocal.set(nb, passiveNodes.length); passiveNodes.push(nb); }
                }
                for (const cl of activeCaps) {
                    const na = pinToNet.get(cl.aKey), nb = pinToNet.get(cl.bKey);
                    if (na === undefined || nb === undefined || na === nb) continue;
                    hasPassive[na] = true; hasPassive[nb] = true;
                    if (!hasStrong[na] && !netToLocal.has(na)) { netToLocal.set(na, passiveNodes.length); passiveNodes.push(na); }
                    if (!hasStrong[nb] && !netToLocal.has(nb)) { netToLocal.set(nb, passiveNodes.length); passiveNodes.push(nb); }
                }

                if (passiveNodes.length > 0 && SimCore) {
                    // Build structural signature of conductances (independent of boundary 0V vs 5V RHS values!)
                    let sig = `${dt}|`;
                    for (let li = 0; li < passiveNodes.length; li++) {
                        const nid = passiveNodes[li];
                        const st = netState[nid];
                        sig += `${nid}:${(st.hasWeak0 && !st.hasWeak1) ? 1 : 0},`;
                    }
                    sig += '|';
                    for (const rl of resistorLinks) {
                        const na = pinToNet.get(rl.aKey), nb = pinToNet.get(rl.bKey);
                        if (na === undefined || nb === undefined || na === nb) continue;
                        const sa = hasStrong[na] ? (netV[na] === null ? 'E' : 'S') : 'P';
                        const sb = hasStrong[nb] ? (netV[nb] === null ? 'E' : 'S') : 'P';
                        sig += `${sa}${sb}`;
                    }
                    for (const cl of activeCaps) {
                        const na = pinToNet.get(cl.aKey), nb = pinToNet.get(cl.bKey);
                        if (na === undefined || nb === undefined || na === nb) continue;
                        const dtJumped = Number.isFinite(cl.comp._lastDt) && cl.comp._lastDt > 0 && Math.abs(dt - cl.comp._lastDt) / Math.max(dt, 1e-6) > 0.25;
                        if (dtJumped || dt <= 0) cl.comp._trapReady = false;
                        const sa = hasStrong[na] ? (netV[na] === null ? 'E' : 'S') : 'P';
                        const sb = hasStrong[nb] ? (netV[nb] === null ? 'E' : 'S') : 'P';
                        sig += `${sa}${sb}${cl.comp._trapReady ? 'T' : 'B'}`;
                    }

                    if (sig !== _passiveSig || !_passiveSolver) {
                        const solver = new SimCore.IslandNodalSolver(passiveNodes.length);
                        const touched = new Uint8Array(passiveNodes.length);
                        const capMeta = new Map();

                        const stampGOnly = (na, nb, g) => {
                            const la = netToLocal.has(na) ? netToLocal.get(na) : -1;
                            const lb = netToLocal.has(nb) ? netToLocal.get(nb) : -1;
                            const vaFixed = hasStrong[na] ? netV[na] : null;
                            const vbFixed = hasStrong[nb] ? netV[nb] : null;
                            if ((hasStrong[na] && vaFixed === null) || (hasStrong[nb] && vbFixed === null)) return;
                            if (la >= 0 && lb >= 0) {
                                solver.stampG(la, lb, g);
                            } else if (la >= 0 && vbFixed !== null) {
                                solver.stampG(la, -1, g);
                                touched[la] = 1;
                            } else if (lb >= 0 && vaFixed !== null) {
                                solver.stampG(lb, -1, g);
                                touched[lb] = 1;
                            }
                        };

                        for (const rl of resistorLinks) {
                            const na = pinToNet.get(rl.aKey), nb = pinToNet.get(rl.bKey);
                            if (na === undefined || nb === undefined || na === nb) continue;
                            stampGOnly(na, nb, 1 / Math.max(1e-3, rl.ohms));
                        }
                        for (const cl of activeCaps) {
                            const na = pinToNet.get(cl.aKey), nb = pinToNet.get(cl.bKey);
                            if (na === undefined || nb === undefined || na === nb) continue;
                            const vPrev = Number.isFinite(cl.comp._vc) ? cl.comp._vc : 0;
                            const useTrap = Boolean(cl.comp._trapReady && Number.isFinite(cl.comp._iCap));
                            const cmp = useTrap
                                ? SimCore.ReactiveCompanion.capCompanionTrap(cl.farads, dt, vPrev, cl.comp._iCap, 0.5)
                                : SimCore.ReactiveCompanion.capCompanionBE(cl.farads, dt, vPrev, 0.5);
                            capMeta.set(cl.comp.id, { cmp, useTrap });
                            stampGOnly(na, nb, cmp.gEq);
                            if (netToLocal.has(na)) touched[netToLocal.get(na)] = 1;
                            if (netToLocal.has(nb)) touched[netToLocal.get(nb)] = 1;
                        }

                        // Propagate reachability to fixed/energized sources so completely floating resistor islands stay null
                        const resReach = Array.from({ length: passiveNodes.length }, () => []);
                        for (const rl of resistorLinks) {
                            const la = netToLocal.get(pinToNet.get(rl.aKey));
                            const lb = netToLocal.get(pinToNet.get(rl.bKey));
                            if (la !== undefined && lb !== undefined) { resReach[la].push(lb); resReach[lb].push(la); }
                        }
                        for (const cl of activeCaps) {
                            const la = netToLocal.get(pinToNet.get(cl.aKey));
                            const lb = netToLocal.get(pinToNet.get(cl.bKey));
                            if (la !== undefined && lb !== undefined) { resReach[la].push(lb); resReach[lb].push(la); }
                        }
                        for (let li = 0; li < passiveNodes.length; li++) {
                            const st = netState[passiveNodes[li]];
                            if (st.hasWeak0 && !st.hasWeak1) { solver.stampG(li, -1, 1e-6); touched[li] = 1; }
                        }
                        const q = [];
                        for (let li = 0; li < passiveNodes.length; li++) if (touched[li]) q.push(li);
                        for (let qi = 0; qi < q.length; qi++) {
                            for (const nb of resReach[q[qi]]) {
                                if (!touched[nb]) { touched[nb] = 1; q.push(nb); }
                            }
                        }
                        solver.snapshotStatic();
                        _passiveSig = sig;
                        _passiveSolver = solver;
                        _passiveNodes = passiveNodes;
                        _passiveNetToLocal = netToLocal;
                        _passiveTouched = touched;
                        _passiveCapMeta = capMeta;
                    } else {
                        _passiveSolver.restoreStaticRHSOnly();
                    }

                    // Stamp ONLY RHS currents (boundary voltages + capacitor history iEq) — ZERO LU refactor!
                    const solver = _passiveSolver;
                    const locMap = _passiveNetToLocal;
                    const stampRhsTwo = (na, nb, g, iEq = 0) => {
                        const la = locMap.has(na) ? locMap.get(na) : -1;
                        const lb = locMap.has(nb) ? locMap.get(nb) : -1;
                        const vaFixed = hasStrong[na] ? netV[na] : null;
                        const vbFixed = hasStrong[nb] ? netV[nb] : null;
                        if ((hasStrong[na] && vaFixed === null) || (hasStrong[nb] && vbFixed === null)) return;
                        if (la >= 0 && lb >= 0) {
                            if (iEq !== 0) solver.stampI(la, lb, iEq);
                        } else if (la >= 0 && vbFixed !== null) {
                            solver.stampI(la, -1, g * vbFixed + iEq);
                        } else if (lb >= 0 && vaFixed !== null) {
                            solver.stampI(lb, -1, g * vaFixed - iEq);
                        }
                    };
                    for (const rl of resistorLinks) {
                        const na = pinToNet.get(rl.aKey), nb = pinToNet.get(rl.bKey);
                        if (na === undefined || nb === undefined || na === nb) continue;
                        stampRhsTwo(na, nb, 1 / Math.max(1e-3, rl.ohms), 0);
                    }
                    for (const cl of activeCaps) {
                        const na = pinToNet.get(cl.aKey), nb = pinToNet.get(cl.bKey);
                        if (na === undefined || nb === undefined || na === nb) continue;
                        const meta = _passiveCapMeta.get(cl.comp.id);
                        if (meta) stampRhsTwo(na, nb, meta.cmp.gEq, meta.cmp.iEq);
                    }

                    const prevF = solver.factorCount;
                    const sol = solver.solve();
                    _passiveFactorTotal += (solver.factorCount - prevF);
                    _passiveSolveTotal++;
                    for (let li = 0; li < _passiveNodes.length; li++) {
                        if (_passiveTouched[li]) netV[_passiveNodes[li]] = sol[li];
                    }
                }

                // True ground return propagation through low-resistance paths (<= 1 kOhm) only
                let gndChanged = true;
                while (gndChanged) {
                    gndChanged = false;
                    for (const rl of resistorLinks) {
                        if (rl.ohms > 1000) continue;
                        const na = pinToNet.get(rl.aKey), nb = pinToNet.get(rl.bKey);
                        if (na === undefined || nb === undefined) continue;
                        if (hasResGnd[na] && !hasStrong[nb] && !hasResGnd[nb]) { hasResGnd[nb] = true; gndChanged = true; }
                        if (hasResGnd[nb] && !hasStrong[na] && !hasResGnd[na]) { hasResGnd[na] = true; gndChanged = true; }
                    }
                }
            }

            for (let i = 0; i < nets.length; i++) {
                const net = nets[i];
                const { hasStrong1, hasStrong0, hasWeak1, hasWeak0, hasErr } = netState[i];
                net.voltage = netV[i];
                net.conflict = (hasStrong1 && hasStrong0) || hasErr;
                if (net.conflict) {
                    net.value = 'E'; // 4-state contention / ERROR value
                    net.hasTrueGround = false;
                } else if (hasStrong1) {
                    net.value = 1;
                    net.hasTrueGround = false;
                } else if (hasStrong0) {
                    net.value = 0;
                    net.hasTrueGround = true;
                } else if (netV[i] !== null) {
                    net.value = netV[i] >= 2.0 ? 1 : 0;
                    net.hasTrueGround = Boolean(net.value === 0 && hasResGnd[i]);
                } else if (hasWeak1 && !hasPassive[i]) {
                    // Open-collector unloaded gentle weak HIGH (when a resistor IS wired, resistor network governs!)
                    net.value = 1;
                    net.hasTrueGround = false;
                } else if (hasWeak0) {
                    net.value = 0;
                    net.hasTrueGround = false;
                } else {
                    net.value = null;
                    net.hasTrueGround = false;
                }
            }
        }

        function getPinValue(pinKey) {
            const netIdx = pinToNet.get(pinKey);
            if (netIdx === undefined) return null;
            return nets[netIdx].value;
        }

        // Seed previous settled gate outputs (Logisim-evolution CircuitState persistence)
        // so gate-level SR/D latches built from 7400 NAND or 7402 NOR hold memory across clicks!
        for (const comp of doc.components) {
            if (comp.kind !== 'ic' || !comp._gateOut) continue;
            const spec = IC_CATALOG[comp.model];
            if (!spec || spec.msi || !Array.isArray(spec.gates)) continue;
            for (const g of spec.gates) {
                const prevVal = comp._gateOut[g.id];
                if (prevVal === 0 || prevVal === 1) {
                    setICDriver(`${comp.id}:${g.output}`, prevVal, isPinOpenCollector(spec, g.output));
                }
            }
        }

        resolveNets();

        const SEQ_MSI_MODELS = new Set([
            '7473', '7474', '7475', '7476', '7490', '7492', '7493', '74107', '74109', '74112',
            '74121', '74123', '74160', '74161', '74162', '74163', '74164', '74165', '74166',
            '74173', '74174', '74175', '74190', '74191', '74192', '74193', '74194', '74195',
            '74259', '74273', '74279', '74299', '74373', '74374', '74377', '74390', '74393',
            '74594', '74595', '74670', '744060', '744094', '4017', 'NE555'
        ]);

        let isOscillating = false;
        const oscPointsSet = new Set();

        function runCombinationalSettle(maxIter = 256, combOnly = false) {
            let settled = false;
            for (let iter = 0; iter < maxIter; iter++) {
                let changed = false;
                const trackOsc = !combOnly && iter >= maxIter - 2;

                for (const comp of doc.components) {
                    if (comp.kind !== 'ic') continue;
                    const spec = IC_CATALOG[comp.model];
                    if (!spec) continue;
                    if (combOnly && spec.msi && SEQ_MSI_MODELS.has(comp.model)) continue;

                    const vccPinKey = `${comp.id}:${spec.vccPin}`;
                    const gndPinKey = `${comp.id}:${spec.gndPin}`;
                    const vccVal = doc.autoPower ? 1 : getPinValue(vccPinKey);
                    const gndVal = doc.autoPower ? 0 : getPinValue(gndPinKey);
                    const gndNet = nets[pinToNet.get(gndPinKey)];
                    const hasTrueGnd = doc.autoPower ? true : Boolean(gndNet && gndNet.hasTrueGround);

                    const reversePower = (vccVal === 0 && gndVal === 1);
                    const powered = (vccVal === 1 && gndVal === 0 && hasTrueGnd);

                    if (spec.msi) {
                        const outList = spec.outputs || [];
                        if (!powered) {
                            for (const p of outList) {
                                const k = `${comp.id}:${p}`;
                                if (setICDriver(k, null, false)) { changed = true; if (trackOsc) oscPointsSet.add(k); }
                            }
                            icStates.set(comp.id, {
                                powered,
                                reversePower,
                                vccVal,
                                gndVal,
                                gates: new Map(),
                                msiSummary: 'OFF'
                            });
                            continue;
                        }

                        const { outPins, summary } = evalMsiIC(comp, spec, getPinValue, 'settle', 0, null);
                        for (const p of outList) {
                            if (!outPins.has(p)) {
                                const k = `${comp.id}:${p}`;
                                if (setICDriver(k, null, false)) { changed = true; if (trackOsc) oscPointsSet.add(k); }
                            }
                        }
                        for (const [p, outVal] of outPins.entries()) {
                            const k = `${comp.id}:${p}`;
                            if (setICDriver(k, outVal, isPinOpenCollector(spec, p))) { changed = true; if (trackOsc) oscPointsSet.add(k); }
                        }
                        icStates.set(comp.id, {
                            powered,
                            reversePower,
                            vccVal,
                            gndVal,
                            gates: new Map(),
                            msiSummary: summary
                        });
                        continue;
                    }

                    const gateResults = new Map();
                    if (!powered && comp._gateOut) comp._gateOut = {};
                    if (!powered && comp._schmittIn) comp._schmittIn = null;
                    const family = SimCore ? SimCore.MixedSignalBridge.getFamily(comp.model, spec) : null;
                    const getGatePinVal = pinKey => {
                        if (family && family.schmitt) {
                            const netIdx = pinToNet.get(pinKey);
                            const net = netIdx !== undefined ? nets[netIdx] : null;
                            if (net && net.conflict) return 'E';
                            if (net && Number.isFinite(net.voltage)) {
                                const prevBit = comp._schmittIn ? comp._schmittIn[pinKey] : null;
                                const bit = SimCore.MixedSignalBridge.classifyVoltage(net.voltage, prevBit, family, 5.0, true);
                                if (bit === 0 || bit === 1) {
                                    if (!comp._schmittIn) comp._schmittIn = {};
                                    comp._schmittIn[pinKey] = bit;
                                    return bit;
                                }
                            }
                        }
                        return getPinValue(pinKey);
                    };
                    for (const g of spec.gates) {
                        const outKey = `${comp.id}:${g.output}`;
                        if (!powered) {
                            if (setICDriver(outKey, null, false)) { changed = true; if (trackOsc) oscPointsSet.add(outKey); }
                            gateResults.set(g.id, { outVal: null, inVals: g.inputs.map(p => getPinValue(`${comp.id}:${p}`)) });
                            continue;
                        }

                        const inVals = g.inputs.map(p => getGatePinVal(`${comp.id}:${p}`));
                        const outVal = evalSingleGate(g.type, inVals);
                        gateResults.set(g.id, { outVal, inVals });

                        if (setICDriver(outKey, outVal, isPinOpenCollector(spec, g.output))) {
                            changed = true;
                            if (trackOsc) oscPointsSet.add(outKey);
                        }
                    }

                    icStates.set(comp.id, {
                        powered,
                        reversePower,
                        vccVal,
                        gndVal,
                        gates: gateResults
                    });
                }

                resolveNets();
                if (!changed) {
                    settled = true;
                    break;
                }
            }
            if (!settled && !combOnly) {
                isOscillating = true;
            }
        }

        // Phase A: Pre-edge combinational & latch settle (supports deep 200+ gate chains)
        runCombinationalSettle(256);

        // Phase B: Synchronous master-slave edge sample & commit (up to 16 ripple-clock cascade passes;
        // synchronous FFs sharing a clock never shoot-through because prevClk already updated on pass 0,
        // while deep asynchronous ripple cascades like 12-bit/16-bit counters propagate on the exact same tick!)
        const monostableStepped = new Set();
        for (let ripplePass = 0; ripplePass < 16; ripplePass++) {
            const preEdgeNetValues = nets.map(n => n.value);
            const getPreEdgePinValue = pinKey => {
                const netIdx = pinToNet.get(pinKey);
                if (netIdx === undefined) return null;
                return preEdgeNetValues[netIdx];
            };

            let edgeChanged = false;
            for (const comp of doc.components) {
                if (comp.kind !== 'ic') continue;
                const spec = IC_CATALOG[comp.model];
                if (!spec || !spec.msi) continue;
                const st = icStates.get(comp.id);
                if (!st || !st.powered) {
                    if (ripplePass === 0 && comp.state) comp.state = null;
                    continue;
                }

                const { outPins, summary } = evalMsiIC(comp, spec, getPreEdgePinValue, 'commit', dt, monostableStepped);
                st.msiSummary = summary;
                const commitOutList = spec.outputs || [];
                for (const p of commitOutList) {
                    if (!outPins.has(p)) {
                        if (setICDriver(`${comp.id}:${p}`, null, false)) edgeChanged = true;
                    }
                }
                for (const [p, outVal] of outPins.entries()) {
                    if (setICDriver(`${comp.id}:${p}`, outVal, isPinOpenCollector(spec, p))) edgeChanged = true;
                }
            }

            if (!edgeChanged) break;
            if (ripplePass === 15) isOscillating = true;
            resolveNets();
            runCombinationalSettle(128, true);
        }

        // Update stored voltages on non-NE555 general capacitors after transient settle (enables RC debouncers & Schmitt oscillators!)
        if (dt > 0 && capacitorLinks.length > 0 && SimCore) {
            const ne555Caps = new Set();
            for (const c of doc.components) {
                if (c.kind === 'ic' && c.model === 'NE555') {
                    const nTh = pinToNet.get(`${c.id}:6`);
                    if (nTh !== undefined) {
                        for (const cl of capacitorLinks) {
                            if (pinToNet.get(cl.aKey) === nTh || pinToNet.get(cl.bKey) === nTh) ne555Caps.add(cl.comp.id);
                        }
                    }
                }
            }
            for (const cl of capacitorLinks) {
                if (ne555Caps.has(cl.comp.id)) continue;
                const na = pinToNet.get(cl.aKey), nb = pinToNet.get(cl.bKey);
                if (na === undefined || nb === undefined) continue;
                const va = nets[na]?.voltage, vb = nets[nb]?.voltage;
                if (Number.isFinite(va) && Number.isFinite(vb)) {
                    const vPrev = Number.isFinite(cl.comp._vc) ? cl.comp._vc : 0;
                    const meta = _passiveCapMeta && _passiveCapMeta.get(cl.comp.id);
                    if (meta && meta.useTrap) {
                        const upd = SimCore.ReactiveCompanion.updateCapVoltageTrap(vPrev, cl.comp._iCap, va - vb, cl.farads, dt, 0.5);
                        cl.comp._vc = upd.vCap;
                        cl.comp._iCap = upd.iBranch;
                    } else {
                        const upd = SimCore.ReactiveCompanion.updateCapVoltage(vPrev, va - vb, cl.farads, dt, 0.5);
                        cl.comp._vc = upd.vCap;
                        cl.comp._iCap = upd.iBranch;
                    }
                    cl.comp._vc = Number.isFinite(cl.comp._vc) ? Math.max(-500, Math.min(500, cl.comp._vc)) : 0;
                    cl.comp._lastDt = dt;
                    cl.comp._trapReady = true;
                } else {
                    cl.comp._trapReady = false;
                }
            }
        }

        // Persist settled basic-gate outputs for cross-coupled latch memory on subsequent ticks
        for (const comp of doc.components) {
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

        // Evaluate lamps, 7-seg displays, logic probes, 8-bit LED bars, buzzers, and traffic LED stacks
        const lampStates = new Map();
        const segStates = new Map();
        const probeStates = new Map();
        const barStates = new Map();
        const buzzerStates = new Map();
        const trafficStates = new Map();

        for (const comp of doc.components) {
            if (comp.kind === 'lamp') {
                const anodeKey = `${comp.id}:anode`;
                const cathodeKey = `${comp.id}:cathode`;
                const anodeVal = getPinValue(anodeKey);
                const cathodeVal = getPinValue(cathodeKey);
                const anodeWired = wireConnectedPins.has(anodeKey);
                const cathodeWired = wireConnectedPins.has(cathodeKey);
                const cathodeNet = nets[pinToNet.get(cathodeKey)];
                const cathodeTrueGnd = Boolean(cathodeWired && cathodeVal === 0 && cathodeNet && cathodeNet.hasTrueGround);

                // Physical circuit rule: An LED/Lamp MUST have a complete, closed circuit to a true ground sink.
                // It CANNOT light up if the cathode is floating/open, behind an open switch, or ungrounded.
                let lit = false;
                let reason = 'off';

                if (anodeVal === 1 && cathodeTrueGnd) {
                    lit = true;
                    reason = 'lit';
                } else if (anodeVal === 1 && (!cathodeWired || cathodeVal === null || !cathodeTrueGnd) && cathodeVal !== 1) {
                    reason = 'open_cathode';
                } else if (cathodeTrueGnd && (!anodeWired || anodeVal === null)) {
                    reason = 'open_anode';
                } else if (!anodeWired && !cathodeWired) {
                    reason = 'unconnected';
                } else if (anodeVal === 1 && cathodeVal === 1) {
                    reason = 'no_diff_high';
                } else if (anodeVal === 0 && cathodeVal === 1) {
                    reason = 'reverse_bias';
                } else if (anodeVal === 0 && cathodeVal === 0) {
                    reason = 'low_input';
                } else {
                    reason = 'off';
                }

                lampStates.set(comp.id, {
                    lit,
                    anodeVal,
                    cathodeVal,
                    anodeWired,
                    cathodeWired,
                    reason
                });
            } else if (comp.kind === 'seg7') {
                const a = getPinValue(`${comp.id}:A`);
                const b = getPinValue(`${comp.id}:B`);
                const c = getPinValue(`${comp.id}:C`);
                const d = getPinValue(`${comp.id}:D`);
                const anyConnected = [a, b, c, d].some(v => v === 0 || v === 1);
                const val = anyConnected
                    ? ((d === 1 ? 8 : 0) | (c === 1 ? 4 : 0) | (b === 1 ? 2 : 0) | (a === 1 ? 1 : 0))
                    : null;
                segStates.set(comp.id, { value: val, bits: [a, b, c, d] });
            } else if (comp.kind === 'probe') {
                const tipKey = `${comp.id}:tip`;
                const val = getPinValue(tipKey);
                const netIdx = pinToNet.get(tipKey);
                const conflict = Boolean(netIdx !== undefined && nets[netIdx]?.conflict);
                probeStates.set(comp.id, { value: val, val, conflict });
            } else if (comp.kind === 'logic_bar') {
                const bits = [];
                let byte = 0;
                let anyConnected = false;
                for (let i = 0; i < 8; i++) {
                    const v = getPinValue(`${comp.id}:D${i}`);
                    bits.push(v);
                    if (v === 0 || v === 1) anyConnected = true;
                    if (v === 1) byte |= (1 << i);
                }
                barStates.set(comp.id, { bits, byte, connected: anyConnected });
            } else if (comp.kind === 'buzzer') {
                const posKey = `${comp.id}:pos`;
                const negKey = `${comp.id}:neg`;
                const posVal = getPinValue(posKey);
                const negVal = getPinValue(negKey);
                const negWired = wireConnectedPins.has(negKey);
                const negNet = nets[pinToNet.get(negKey)];
                const negTrueGnd = Boolean(negWired && negVal === 0 && negNet && negNet.hasTrueGround);
                const active = Boolean(posVal === 1 && negTrueGnd);
                const reason = active ? 'sounding' : (posVal === 1 && !negTrueGnd ? 'open_neg' : 'silent');
                buzzerStates.set(comp.id, { active, posVal, negVal, reason });
            } else if (comp.kind === 'traffic_led') {
                const gndKey = `${comp.id}:gnd`;
                const gndVal = getPinValue(gndKey);
                const gndWired = wireConnectedPins.has(gndKey);
                const gndNet = nets[pinToNet.get(gndKey)];
                const gndTrue = Boolean(gndWired && gndVal === 0 && gndNet && gndNet.hasTrueGround);
                const gndOk = gndWired ? gndTrue : Boolean(doc.autoPower);
                const r = Boolean(gndOk && getPinValue(`${comp.id}:R`) === 1);
                const y = Boolean(gndOk && getPinValue(`${comp.id}:Y`) === 1);
                const g = Boolean(gndOk && getPinValue(`${comp.id}:G`) === 1);
                trafficStates.set(comp.id, { r, y, g, gndOk });
            }
        }

        const pinValues = new Map();
        const pinConflicts = new Map();
        for (const k of pins.keys()) {
            const netIdx = pinToNet.get(k);
            const net = nets[netIdx];
            pinValues.set(k, net ? net.value : null);
            pinConflicts.set(k, Boolean(net && net.conflict));
        }

        const anyShort = nets.some(n => n.conflict);
        const anyReverse = [...icStates.values()].some(s => s.reversePower);

        // Compute realistic electrical & topological critical-path timing telemetry
        let iccMa = 0;
        let maxDelayNs = 0;
        const poweredIcIds = [];
        const poweredIcMap = new Map();
        for (const comp of doc.components) {
            if (comp.kind === 'ic') {
                const st = icStates.get(comp.id);
                const spec = IC_CATALOG[comp.model];
                if (st?.powered && spec) {
                    iccMa += spec.iccMa || 8.0;
                    poweredIcIds.push(comp.id);
                    poweredIcMap.set(comp.id, { comp, spec });
                }
            } else if (comp.kind === 'lamp') {
                if (lampStates.get(comp.id)?.lit) {
                    iccMa += 14.0;
                }
            } else if (comp.kind === 'seg7') {
                if (segStates.get(comp.id)?.value !== null) {
                    iccMa += 28.0;
                }
            } else if (comp.kind === 'logic_bar') {
                const bst = barStates.get(comp.id);
                if (bst) {
                    const litBits = bst.bits.filter(v => v === 1).length;
                    iccMa += litBits * 8.0;
                }
            } else if (comp.kind === 'buzzer') {
                if (buzzerStates.get(comp.id)?.active) iccMa += 18.0;
            } else if (comp.kind === 'traffic_led') {
                const tst = trafficStates.get(comp.id);
                if (tst) iccMa += ((tst.r ? 1 : 0) + (tst.y ? 1 : 0) + (tst.g ? 1 : 0)) * 12.0;
            }
        }
        if (poweredIcIds.length > 0) {
            if (PropagatorMod && typeof PropagatorMod.computeSccCriticalPath === 'function') {
                const netDrivers = new Map();
                for (const id of poweredIcIds) {
                    const { spec } = poweredIcMap.get(id);
                    const outs = spec.msi ? (spec.outputs || []) : (spec.gates || []).map(g => g.output);
                    for (const pNum of outs) {
                        const nid = pinToNet.get(`${id}:${pNum}`);
                        if (nid === undefined) continue;
                        if (!netDrivers.has(nid)) netDrivers.set(nid, []);
                        netDrivers.get(nid).push(id);
                    }
                }
                const edges = [];
                for (const id of poweredIcIds) {
                    const { spec } = poweredIcMap.get(id);
                    const vccPin = spec.vccPin || 14;
                    const gndPin = spec.gndPin || 7;
                    const outSet = new Set(spec.msi ? (spec.outputs || []) : (spec.gates || []).map(g => g.output));
                    const pinCount = spec.pinCount || 14;
                    for (let p = 1; p <= pinCount; p++) {
                        if (p === vccPin || p === gndPin) continue;
                        const role = spec.pinRoles && spec.pinRoles[p];
                        if (outSet.has(p) && role !== 'io') continue;
                        const nid = pinToNet.get(`${id}:${p}`);
                        const drivers = netDrivers.get(nid);
                        if (!drivers) continue;
                        for (const srcId of drivers) {
                            if (srcId !== id) edges.push([srcId, id]);
                        }
                    }
                }
                const resCrit = PropagatorMod.computeSccCriticalPath(
                    poweredIcIds,
                    edges,
                    id => poweredIcMap.get(id)?.spec.tpdNs || 10
                );
                maxDelayNs = resCrit.criticalDelay;
            } else {
                for (const id of poweredIcIds) {
                    maxDelayNs = Math.max(maxDelayNs, poweredIcMap.get(id)?.spec.tpdNs || 10);
                }
            }
        }
        if (anyShort) iccMa += 250.0;
        const powerMw = Math.round(iccMa * 5.0 * 10) / 10;
        iccMa = Math.round(iccMa * 10) / 10;
        const oscPoints = [...oscPointsSet];

        return {
            pins,
            pinToNet,
            pinValues,
            pinConflicts,
            icStates,
            lampStates,
            segStates,
            probeStates,
            barStates,
            buzzerStates,
            trafficStates,
            anyShort,
            anyReverse,
            isOscillating,
            oscPoints,
            passiveSolverStats: { factorCount: _passiveFactorTotal, solveCount: _passiveSolveTotal },
            telemetry: {
                iccMa,
                powerMw,
                propagationDelayNs: maxDelayNs
            }
        };
    }

    // =========================================================================
    // 4. SMART OBSTACLE-AVOIDING WIRE ROUTER, LANE SHIFT & INTERSECTION HOPS
    // =========================================================================
    function simplifyPath(points) {
        if (!points.length) return [];
        const dedup = [points[0]];
        for (let i = 1; i < points.length; i++) {
            const prev = dedup[dedup.length - 1];
            const cur = points[i];
            if (Math.hypot(cur.x - prev.x, cur.y - prev.y) > 1e-4) {
                dedup.push(cur);
            }
        }
        if (dedup.length <= 2) return dedup;
        const out = [dedup[0]];
        for (let i = 1; i < dedup.length - 1; i++) {
            const a = out[out.length - 1];
            const b = dedup[i];
            const c = dedup[i + 1];
            const colX = Math.abs(a.x - b.x) < 1e-4 && Math.abs(b.x - c.x) < 1e-4;
            const colY = Math.abs(a.y - b.y) < 1e-4 && Math.abs(b.y - c.y) < 1e-4;
            const sameDirX = (b.x - a.x) * (c.x - b.x) >= -1e-4;
            const sameDirY = (b.y - a.y) * (c.y - b.y) >= -1e-4;
            if (!((colX && sameDirY) || (colY && sameDirX))) out.push(b);
        }
        out.push(dedup[dedup.length - 1]);
        return out;
    }

    function orthogonalPath(anchors, verticalFirst = false) {
        if (!anchors.length) return [];
        const path = [{ x: anchors[0].x, y: anchors[0].y }];
        let vf = verticalFirst;
        for (let i = 1; i < anchors.length; i++) {
            const a = path[path.length - 1];
            const b = anchors[i];
            if (Math.abs(a.x - b.x) > 1e-4 && Math.abs(a.y - b.y) > 1e-4) {
                path.push(vf ? { x: a.x, y: b.y } : { x: b.x, y: a.y });
            }
            if (Math.hypot(path[path.length - 1].x - b.x, path[path.length - 1].y - b.y) > 1e-4) {
                path.push({ x: b.x, y: b.y });
            }
            if (path.length > 1) {
                const p1 = path[path.length - 1];
                const p0 = path[path.length - 2];
                vf = Math.abs(p1.x - p0.x) < 1e-4;
            }
        }
        return simplifyPath(path);
    }

    function pinStub(pin, stubLen = 18) {
        const dx = pin.dir?.dx ?? 0;
        const dy = pin.dir?.dy ?? 0;
        if (dx === 0 && dy === 0) return { x: pin.x, y: pin.y };
        return {
            x: pin.x + dx * stubLen,
            y: pin.y + dy * stubLen
        };
    }

    function segmentHitsBoxes(p, q, boxes) {
        let hits = 0;
        if (Math.abs(p.x - q.x) < 1e-4) {
            const minY = Math.min(p.y, q.y);
            const maxY = Math.max(p.y, q.y);
            for (const box of boxes) {
                if (p.x > box.left + 2 && p.x < box.right - 2 && maxY > box.top + 2 && minY < box.bottom - 2) {
                    hits++;
                }
            }
        } else if (Math.abs(p.y - q.y) < 1e-4) {
            const minX = Math.min(p.x, q.x);
            const maxX = Math.max(p.x, q.x);
            for (const box of boxes) {
                if (p.y > box.top + 2 && p.y < box.bottom - 2 && maxX > box.left + 2 && minX < box.right - 2) {
                    hits++;
                }
            }
        }
        return hits;
    }

    const BOX_CELL = 144;
    const LANE_BUCKET = 6;
    const WIRE_CELL = 128;

    function spatialKey(cx, cy) {
        return (cx + 32768) * 65536 + (cy + 32768);
    }

    function buildPrecomputedBoxes(doc) {
        if (!doc || !doc.components) return [];
        const out = new Array(doc.components.length);
        for (let i = 0; i < doc.components.length; i++) {
            const c = doc.components[i];
            const b = getComponentBounds(c);
            out[i] = {
                idx: i,
                id: c.id,
                left: b.left,
                right: b.right,
                top: b.top,
                bottom: b.bottom,
                sLeft: b.left + 10,
                sRight: b.right - 10,
                sTop: b.top + 12,
                sBottom: b.bottom - 12
            };
        }
        return out;
    }

    function buildBoxIndex(doc) {
        const boxes = buildPrecomputedBoxes(doc);
        const cells = new Map();
        for (let i = 0; i < boxes.length; i++) {
            const box = boxes[i];
            const cx1 = Math.floor(box.left / BOX_CELL);
            const cx2 = Math.floor(box.right / BOX_CELL);
            const cy1 = Math.floor(box.top / BOX_CELL);
            const cy2 = Math.floor(box.bottom / BOX_CELL);
            for (let cx = cx1; cx <= cx2; cx++) {
                for (let cy = cy1; cy <= cy2; cy++) {
                    const k = spatialKey(cx, cy);
                    let list = cells.get(k);
                    if (!list) {
                        list = [];
                        cells.set(k, list);
                    }
                    list.push(i);
                }
            }
        }
        return {
            isBoxIndex: true,
            boxes,
            cells,
            stamps: new Uint32Array(boxes.length),
            stamp: 0
        };
    }

    function nextBoxStamp(boxIndex) {
        if (boxIndex.stamp >= 0x7ffffff0) {
            boxIndex.stamps.fill(0);
            boxIndex.stamp = 0;
        }
        return ++boxIndex.stamp;
    }

    function segmentHitsPrecomputedBoxes(p, q, allBoxesOrIndex, skipId1, skipId2) {
        if (!allBoxesOrIndex) return 0;
        if (allBoxesOrIndex.isBoxIndex) {
            const { boxes, cells, stamps } = allBoxesOrIndex;
            if (!boxes.length) return 0;
            let hits = 0;
            const s = nextBoxStamp(allBoxesOrIndex);
            if (Math.abs(p.x - q.x) < 1e-4) {
                const minY = Math.min(p.y, q.y);
                const maxY = Math.max(p.y, q.y);
                const px = p.x;
                const cx = Math.floor(px / BOX_CELL);
                const cy1 = Math.floor(minY / BOX_CELL);
                const cy2 = Math.floor(maxY / BOX_CELL);
                for (let cy = cy1; cy <= cy2; cy++) {
                    const list = cells.get(spatialKey(cx, cy));
                    if (!list) continue;
                    for (let j = 0; j < list.length; j++) {
                        const bi = list[j];
                        if (stamps[bi] === s) continue;
                        stamps[bi] = s;
                        const box = boxes[bi];
                        const isEnd = box.id === skipId1 || box.id === skipId2;
                        const l = isEnd ? box.sLeft : box.left;
                        const r = isEnd ? box.sRight : box.right;
                        const t = isEnd ? box.sTop : box.top;
                        const b = isEnd ? box.sBottom : box.bottom;
                        if (px > l + 2 && px < r - 2 && maxY > t + 2 && minY < b - 2) {
                            hits++;
                        }
                    }
                }
            } else if (Math.abs(p.y - q.y) < 1e-4) {
                const minX = Math.min(p.x, q.x);
                const maxX = Math.max(p.x, q.x);
                const py = p.y;
                const cy = Math.floor(py / BOX_CELL);
                const cx1 = Math.floor(minX / BOX_CELL);
                const cx2 = Math.floor(maxX / BOX_CELL);
                for (let cx = cx1; cx <= cx2; cx++) {
                    const list = cells.get(spatialKey(cx, cy));
                    if (!list) continue;
                    for (let j = 0; j < list.length; j++) {
                        const bi = list[j];
                        if (stamps[bi] === s) continue;
                        stamps[bi] = s;
                        const box = boxes[bi];
                        const isEnd = box.id === skipId1 || box.id === skipId2;
                        const l = isEnd ? box.sLeft : box.left;
                        const r = isEnd ? box.sRight : box.right;
                        const t = isEnd ? box.sTop : box.top;
                        const b = isEnd ? box.sBottom : box.bottom;
                        if (py > t + 2 && py < b - 2 && maxX > l + 2 && minX < r - 2) {
                            hits++;
                        }
                    }
                }
            }
            return hits;
        }

        const allBoxes = allBoxesOrIndex;
        let hits = 0;
        if (Math.abs(p.x - q.x) < 1e-4) {
            const minY = Math.min(p.y, q.y);
            const maxY = Math.max(p.y, q.y);
            const px = p.x;
            for (let i = 0; i < allBoxes.length; i++) {
                const box = allBoxes[i];
                const isEnd = box.id === skipId1 || box.id === skipId2;
                const l = isEnd ? box.sLeft : box.left;
                const r = isEnd ? box.sRight : box.right;
                const t = isEnd ? box.sTop : box.top;
                const b = isEnd ? box.sBottom : box.bottom;
                if (px > l + 2 && px < r - 2 && maxY > t + 2 && minY < b - 2) {
                    hits++;
                }
            }
        } else if (Math.abs(p.y - q.y) < 1e-4) {
            const minX = Math.min(p.x, q.x);
            const maxX = Math.max(p.x, q.x);
            const py = p.y;
            for (let i = 0; i < allBoxes.length; i++) {
                const box = allBoxes[i];
                const isEnd = box.id === skipId1 || box.id === skipId2;
                const l = isEnd ? box.sLeft : box.left;
                const r = isEnd ? box.sRight : box.right;
                const t = isEnd ? box.sTop : box.top;
                const b = isEnd ? box.sBottom : box.bottom;
                if (py > t + 2 && py < b - 2 && maxX > l + 2 && minX < r - 2) {
                    hits++;
                }
            }
        }
        return hits;
    }

    function routeICWire(p1, p2, waypoints = [], doc = null, laneShift = 0, precomputedBoxes = null) {
        if (!p1 || !p2) return [];
        const s1 = pinStub(p1, 18);
        const s2 = pinStub(p2, 18);
        const p1Vert = Math.abs(p1.dir?.dy || 0) > 0.5;
        const p2Vert = Math.abs(p2.dir?.dy || 0) > 0.5;

        if (waypoints && waypoints.length) {
            return orthogonalPath([
                { x: p1.x, y: p1.y },
                s1,
                ...waypoints,
                s2,
                { x: p2.x, y: p2.y }
            ], p1Vert);
        }

        const boxRef = precomputedBoxes || buildBoxIndex(doc);
        const boxCount = boxRef.isBoxIndex ? boxRef.boxes.length : boxRef.length;
        const skip1 = p1.compId;
        const skip2 = p2.compId;

        if (Math.abs(p1.x - p2.x) < 1 && (!p1Vert || (p1.y < p2.y ? (p1.dir?.dy || 0) >= 0 : (p1.dir?.dy || 0) <= 0))) {
            const direct = [{ x: p1.x, y: p1.y }, { x: p2.x, y: p2.y }];
            if (!boxCount || segmentHitsPrecomputedBoxes(direct[0], direct[1], boxRef, skip1, skip2) === 0) {
                return direct;
            }
        }
        if (Math.abs(p1.y - p2.y) < 1 && !p1Vert && !p2Vert) {
            const direct = [{ x: p1.x, y: p1.y }, { x: p2.x, y: p2.y }];
            if (!boxCount || segmentHitsPrecomputedBoxes(direct[0], direct[1], boxRef, skip1, skip2) === 0) {
                return direct;
            }
        }

        const midX = Math.round(((s1.x + s2.x) / 2) / GRID) * GRID + laneShift;
        const midY = Math.round(((s1.y + s2.y) / 2) / GRID) * GRID + laneShift;

        const baseCandidates = [
            orthogonalPath([s1, { x: s1.x, y: midY }, { x: s2.x, y: midY }, s2], true),
            orthogonalPath([s1, { x: midX, y: s1.y }, { x: midX, y: s2.y }, s2], false),
            orthogonalPath([s1, s2], p1Vert),
            orthogonalPath([s1, s2], !p1Vert)
        ];

        function evalCandidate(inner, idx) {
            const full = simplifyPath([{ x: p1.x, y: p1.y }, ...inner, { x: p2.x, y: p2.y }]);
            let len = 0;
            let hits = 0;
            for (let i = 1; i < full.length; i++) {
                len += Math.abs(full[i].x - full[i - 1].x) + Math.abs(full[i].y - full[i - 1].y);
                if (boxCount) {
                    hits += segmentHitsPrecomputedBoxes(full[i - 1], full[i], boxRef, skip1, skip2);
                }
            }
            const bends = Math.max(0, full.length - 2);
            return { full, hits, score: hits * 1e7 + len + bends * 18 + idx * 0.5 };
        }

        let best = evalCandidate(baseCandidates[0], 0);
        for (let i = 1; i < baseCandidates.length; i++) {
            const ev = evalCandidate(baseCandidates[i], i);
            if (ev.score < best.score) best = ev;
        }

        // Fast path: if a base candidate already has 0 component collisions, or if this is a lane-shift retry
        // (detours around box edges don't depend on laneShift), skip redundant detour generation!
        if (best.hits === 0 || laneShift !== 0 || !boxCount) {
            return best.full;
        }

        // Only detour around boxes inside the wire's corridor (+ padding) via spatial index
        const minX = Math.min(p1.x, p2.x, s1.x, s2.x) - 96;
        const maxX = Math.max(p1.x, p2.x, s1.x, s2.x) + 96;
        const minY = Math.min(p1.y, p2.y, s1.y, s2.y) - 96;
        const maxY = Math.max(p1.y, p2.y, s1.y, s2.y) + 96;
        let candIdx = baseCandidates.length;

        const testBoxDetours = box => {
            if (box.right < minX || box.left > maxX || box.bottom < minY || box.top > maxY) return;
            const ys = [box.top - 18, box.bottom + 18];
            for (let yi = 0; yi < 2; yi++) {
                const y = ys[yi];
                const ev = evalCandidate(orthogonalPath([s1, { x: s1.x, y }, { x: s2.x, y }, s2], true), candIdx++);
                if (ev.score < best.score) best = ev;
            }
            const xs = [box.left - 18, box.right + 18];
            for (let xi = 0; xi < 2; xi++) {
                const x = xs[xi];
                const ev = evalCandidate(orthogonalPath([s1, { x, y: s1.y }, { x, y: s2.y }, s2], false), candIdx++);
                if (ev.score < best.score) best = ev;
            }
        };

        if (boxRef.isBoxIndex) {
            const corridorBoxes = [];
            const seen = new Set();
            const cx1 = Math.floor(minX / BOX_CELL);
            const cx2 = Math.floor(maxX / BOX_CELL);
            const cy1 = Math.floor(minY / BOX_CELL);
            const cy2 = Math.floor(maxY / BOX_CELL);
            for (let cx = cx1; cx <= cx2; cx++) {
                for (let cy = cy1; cy <= cy2; cy++) {
                    const list = boxRef.cells.get(spatialKey(cx, cy));
                    if (!list) continue;
                    for (let j = 0; j < list.length; j++) {
                        const bi = list[j];
                        if (!seen.has(bi)) {
                            seen.add(bi);
                            corridorBoxes.push(boxRef.boxes[bi]);
                        }
                    }
                }
            }
            for (let i = 0; i < corridorBoxes.length; i++) {
                testBoxDetours(corridorBoxes[i]);
            }
        } else {
            for (let bi = 0; bi < boxRef.length; bi++) {
                testBoxDetours(boxRef[bi]);
            }
        }

        return best.full;
    }

    function buildICCompGeomKey(doc) {
        let key = `${doc.components.length}|`;
        for (let i = 0; i < doc.components.length; i++) {
            const c = doc.components[i];
            key += `${c.id}:${c.position.x},${c.position.y},${c.rotation || 0}`;
            if (c.kind === 'switch') key += c.closed ? '1;' : '0;';
            else if (c.kind === 'pushbutton') key += c.pressed ? '1;' : '0;';
            else if (c.kind === 'spdt') key += c.throwIndex ? '1;' : '0;';
            else key += ';';
        }
        return key;
    }

    function buildICWireSig(w) {
        let s = `${w.from}>${w.to}`;
        if (w.waypoints && w.waypoints.length) {
            for (let j = 0; j < w.waypoints.length; j++) {
                s += `@${w.waypoints[j].x},${w.waypoints[j].y}`;
            }
        }
        return s;
    }

    function buildICWireGeomKey(doc) {
        let key = `${buildICCompGeomKey(doc)}|${doc.wires.length}#`;
        for (let i = 0; i < doc.wires.length; i++) {
            const w = doc.wires[i];
            key += `${w.id}:${buildICWireSig(w)};`;
        }
        return key;
    }

    const IC_LANE_SHIFTS = [0, 18, -18, 36, -36, 54, -54, 72, -72, 90, -90, 108, -108];

    function hasBucketedLaneOverlap(tryPts, netId, vertBuckets, horizBuckets) {
        for (let i = 1; i < tryPts.length - 1; i++) {
            const a = tryPts[i - 1];
            const b = tryPts[i];
            if (Math.abs(a.x - b.x) < 1e-4 && Math.abs(a.y - b.y) > 4) {
                const minY = Math.min(a.y, b.y);
                const maxY = Math.max(a.y, b.y);
                const bx = Math.round(a.x / LANE_BUCKET);
                for (let dx = -1; dx <= 1; dx++) {
                    const list = vertBuckets.get(bx + dx);
                    if (!list) continue;
                    for (let vi = 0; vi < list.length; vi++) {
                        const v = list[vi];
                        if (v.netId !== netId && Math.abs(v.x - a.x) < 4 && Math.min(maxY, v.y2) - Math.max(minY, v.y1) > 4) {
                            return true;
                        }
                    }
                }
            } else if (Math.abs(a.y - b.y) < 1e-4 && Math.abs(a.x - b.x) > 4) {
                const minX = Math.min(a.x, b.x);
                const maxX = Math.max(a.x, b.x);
                const by = Math.round(a.y / LANE_BUCKET);
                for (let dy = -1; dy <= 1; dy++) {
                    const list = horizBuckets.get(by + dy);
                    if (!list) continue;
                    for (let hi = 0; hi < list.length; hi++) {
                        const h = list[hi];
                        if (h.netId !== netId && Math.abs(h.y - a.y) < 4 && Math.min(maxX, h.x2) - Math.max(minX, h.x1) > 4) {
                            return true;
                        }
                    }
                }
            }
        }
        return false;
    }

    function indexWireInGrid(wireId, pts, wireBBoxes, wireGrid, wireCellsByWire) {
        if (!pts || !pts.length) return;
        let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
        const touchedCells = [];
        const cellSeen = new Set();
        for (let i = 0; i < pts.length; i++) {
            const p = pts[i];
            if (p.x < minX) minX = p.x;
            if (p.x > maxX) maxX = p.x;
            if (p.y < minY) minY = p.y;
            if (p.y > maxY) maxY = p.y;
            if (i > 0) {
                const a = pts[i - 1];
                const b = pts[i];
                const cx1 = Math.floor(Math.min(a.x, b.x) / WIRE_CELL);
                const cx2 = Math.floor(Math.max(a.x, b.x) / WIRE_CELL);
                const cy1 = Math.floor(Math.min(a.y, b.y) / WIRE_CELL);
                const cy2 = Math.floor(Math.max(a.y, b.y) / WIRE_CELL);
                for (let cx = cx1; cx <= cx2; cx++) {
                    for (let cy = cy1; cy <= cy2; cy++) {
                        const ck = spatialKey(cx, cy);
                        if (cellSeen.has(ck)) continue;
                        cellSeen.add(ck);
                        touchedCells.push(ck);
                        let list = wireGrid.get(ck);
                        if (!list) {
                            list = [];
                            wireGrid.set(ck, list);
                        }
                        list.push(wireId);
                    }
                }
            }
        }
        wireBBoxes.set(wireId, { minX, maxX, minY, maxY });
        wireCellsByWire.set(wireId, touchedCells);
    }

    function addWireToGeom(geom, w, pins, pinToNet, doc) {
        const p1 = pins.get(w.from);
        const p2 = pins.get(w.to);
        const netId = pinToNet ? pinToNet.get(w.from) : w.from;
        let pts = routeICWire(p1, p2, w.waypoints, doc, 0, geom.boxIndex);

        // Auto-separate overlapping parallel lanes on different nets in O(1) via spatial buckets
        if (!w.waypoints || !w.waypoints.length) {
            for (let si = 0; si < IC_LANE_SHIFTS.length; si++) {
                const sh = IC_LANE_SHIFTS[si];
                const tryPts = sh === 0 ? pts : routeICWire(p1, p2, null, doc, sh, geom.boxIndex);
                if (!hasBucketedLaneOverlap(tryPts, netId, geom.vertBuckets, geom.horizBuckets)) {
                    pts = tryPts;
                    break;
                }
            }
        }

        geom.routes.set(w.id, pts);
        geom.wireSigs.set(w.id, buildICWireSig(w));
        indexWireInGrid(w.id, pts, geom.wireBBoxes, geom.wireGrid, geom.wireCellsByWire);

        const wHoriz = [];
        const wVert = [];
        for (let i = 1; i < pts.length; i++) {
            const a = pts[i - 1];
            const b = pts[i];
            if (Math.abs(a.y - b.y) < 1e-4 && Math.abs(a.x - b.x) > 1) {
                const seg = {
                    wireId: w.id,
                    pinKey: w.from,
                    netId,
                    segIndex: i - 1,
                    a,
                    b,
                    y: a.y,
                    x1: Math.min(a.x, b.x),
                    x2: Math.max(a.x, b.x)
                };
                geom.horizSegs.push(seg);
                wHoriz.push(seg);
                const by = Math.round(seg.y / LANE_BUCKET);
                let bucket = geom.horizBuckets.get(by);
                if (!bucket) {
                    bucket = [];
                    geom.horizBuckets.set(by, bucket);
                }
                bucket.push(seg);
            } else if (Math.abs(a.x - b.x) < 1e-4 && Math.abs(a.y - b.y) > 1) {
                const seg = {
                    wireId: w.id,
                    pinKey: w.from,
                    netId,
                    segIndex: i - 1,
                    a,
                    b,
                    x: a.x,
                    y1: Math.min(a.y, b.y),
                    y2: Math.max(a.y, b.y)
                };
                geom.vertSegs.push(seg);
                wVert.push(seg);
                const bx = Math.round(seg.x / LANE_BUCKET);
                let bucket = geom.vertBuckets.get(bx);
                if (!bucket) {
                    bucket = [];
                    geom.vertBuckets.set(bx, bucket);
                }
                bucket.push(seg);
            }
        }
        geom.wireSegsByWire.set(w.id, { h: wHoriz, v: wVert });
    }

    function removeWiresFromGeom(geom, removeIdSet) {
        if (!removeIdSet.size) return;
        for (const wid of removeIdSet) {
            geom.routes.delete(wid);
            geom.wireSigs.delete(wid);
            geom.wireBBoxes.delete(wid);
            const cells = geom.wireCellsByWire.get(wid);
            if (cells) {
                for (let i = 0; i < cells.length; i++) {
                    const list = geom.wireGrid.get(cells[i]);
                    if (list) {
                        const idx = list.indexOf(wid);
                        if (idx >= 0) list.splice(idx, 1);
                    }
                }
                geom.wireCellsByWire.delete(wid);
            }
            const segRec = geom.wireSegsByWire.get(wid);
            if (segRec) {
                for (let i = 0; i < segRec.h.length; i++) {
                    const seg = segRec.h[i];
                    const bucket = geom.horizBuckets.get(Math.round(seg.y / LANE_BUCKET));
                    if (bucket) {
                        const idx = bucket.indexOf(seg);
                        if (idx >= 0) bucket.splice(idx, 1);
                    }
                }
                for (let i = 0; i < segRec.v.length; i++) {
                    const seg = segRec.v[i];
                    const bucket = geom.vertBuckets.get(Math.round(seg.x / LANE_BUCKET));
                    if (bucket) {
                        const idx = bucket.indexOf(seg);
                        if (idx >= 0) bucket.splice(idx, 1);
                    }
                }
                geom.wireSegsByWire.delete(wid);
            }
        }
        geom.horizSegs = geom.horizSegs.filter(s => !removeIdSet.has(s.wireId));
        geom.vertSegs = geom.vertSegs.filter(s => !removeIdSet.has(s.wireId));
    }

    function computeCrossingsAndJunctions(horizSegs, vertSegs) {
        const crossingsByWire = new Map();
        const junctions = [];
        const junctionSeen = new Set();

        function addJunction(x, y, netId, pinKey) {
            const k = `${Math.round(x)},${Math.round(y)}`;
            if (junctionSeen.has(k)) return;
            junctionSeen.add(k);
            junctions.push({ x, y, netId, pinKey });
        }

        // Sort vertical segments by X once so every horizontal segment binary-searches only [h.x1 - 1 .. h.x2 + 1]
        const sortedV = vertSegs.slice().sort((a, b) => a.x - b.x);
        const vLen = sortedV.length;

        for (let hi = 0; hi < horizSegs.length; hi++) {
            const h = horizSegs[hi];
            const minX = h.x1 - 1;
            const maxX = h.x2 + 1;
            let lo = 0;
            let hiIdx = vLen;
            while (lo < hiIdx) {
                const mid = (lo + hiIdx) >>> 1;
                if (sortedV[mid].x < minX) lo = mid + 1;
                else hiIdx = mid;
            }
            for (let vi = lo; vi < vLen; vi++) {
                const v = sortedV[vi];
                if (v.x > maxX) break;
                if (h.wireId === v.wireId) continue;
                const sameNet = h.netId !== undefined && h.netId === v.netId;
                if (!sameNet) {
                    if (v.x > h.x1 + 7 && v.x < h.x2 - 7 && h.y > v.y1 + 4 && h.y < v.y2 - 4) {
                        let cList = crossingsByWire.get(h.wireId);
                        if (!cList) {
                            cList = [];
                            crossingsByWire.set(h.wireId, cList);
                        }
                        cList.push({
                            x: v.x,
                            y: h.y,
                            segIndex: h.segIndex
                        });
                    }
                } else {
                    if (v.x >= h.x1 - 1 && v.x <= h.x2 + 1 && h.y >= v.y1 - 1 && h.y <= v.y2 + 1) {
                        const atEndH = Math.abs(v.x - h.x1) < 2 || Math.abs(v.x - h.x2) < 2;
                        const atEndV = Math.abs(h.y - v.y1) < 2 || Math.abs(h.y - v.y2) < 2;
                        if (!(atEndH && atEndV)) {
                            addJunction(v.x, h.y, h.netId, h.pinKey);
                        }
                    }
                }
            }
        }

        return { crossingsByWire, junctions };
    }

    function computeICWireGeometry(doc, pins, pinToNet = null) {
        const geom = {
            routes: new Map(),
            crossingsByWire: new Map(),
            junctions: [],
            horizSegs: [],
            vertSegs: [],
            boxIndex: buildBoxIndex(doc),
            vertBuckets: new Map(),
            horizBuckets: new Map(),
            wireBBoxes: new Map(),
            wireGrid: new Map(),
            wireCellsByWire: new Map(),
            wireSegsByWire: new Map(),
            wireSigs: new Map()
        };

        for (let i = 0; i < doc.wires.length; i++) {
            addWireToGeom(geom, doc.wires[i], pins, pinToNet, doc);
        }

        const cj = computeCrossingsAndJunctions(geom.horizSegs, geom.vertSegs);
        geom.crossingsByWire = cj.crossingsByWire;
        geom.junctions = cj.junctions;
        return geom;
    }

    function patchICWireGeometry(geom, doc, pins, pinToNet = null) {
        const nextIds = new Set();
        const toAdd = [];
        const toRemove = new Set();

        for (let i = 0; i < doc.wires.length; i++) {
            const w = doc.wires[i];
            nextIds.add(w.id);
            const sig = buildICWireSig(w);
            const prevSig = geom.wireSigs.get(w.id);
            if (prevSig === undefined) {
                toAdd.push(w);
            } else if (prevSig !== sig) {
                toRemove.add(w.id);
                toAdd.push(w);
            }
        }
        for (const wid of geom.wireSigs.keys()) {
            if (!nextIds.has(wid)) toRemove.add(wid);
        }

        if (toRemove.size) {
            removeWiresFromGeom(geom, toRemove);
        }
        for (let i = 0; i < toAdd.length; i++) {
            addWireToGeom(geom, toAdd[i], pins, pinToNet, doc);
        }

        // Refresh netId on existing segments in case adding/removing a wire merged or split nets
        if (pinToNet) {
            for (let i = 0; i < geom.horizSegs.length; i++) {
                geom.horizSegs[i].netId = pinToNet.get(geom.horizSegs[i].pinKey);
            }
            for (let i = 0; i < geom.vertSegs.length; i++) {
                geom.vertSegs[i].netId = pinToNet.get(geom.vertSegs[i].pinKey);
            }
        }

        const cj = computeCrossingsAndJunctions(geom.horizSegs, geom.vertSegs);
        geom.crossingsByWire = cj.crossingsByWire;
        geom.junctions = cj.junctions;
        return geom;
    }

    // =========================================================================
    // 5. CURATED 74xx IC BENCH PRESETS
    // =========================================================================
    const IC_PRESETS = {
        ic_7408_bench: {
            title: '7408 — Quad 2-Input AND Bench (Battery + Switches + Resistor + Lamp)',
            description: '5V Battery powers Pin 14 (VCC) and Pin 7 (GND) of a 7408 IC. Two switches feed Gate 1 (Pins 1 & 2), and Output Pin 3 drives an LED Lamp through a 220Ω resistor.',
            build() {
                const doc = blankICDoc();
                const bat = createICComponent('battery', -288, -72, { id: 'bat1', label: '5V Supply' });
                const swA = createICComponent('switch', -252, 54, { id: 'swA', closed: true, label: 'SW A' });
                const swB = createICComponent('switch', -252, 126, { id: 'swB', closed: true, label: 'SW B' });
                const ic = createICComponent('7408', 0, 0, { id: 'ic7408', label: '7408' });
                const res = createICComponent('resistor', 180, 108, { id: 'r1', label: '220Ω' });
                const lamp = createICComponent('lamp', 306, 108, { id: 'lamp1', color: 'emerald', label: 'OUT LED' });
                const gnd = createICComponent('gnd', 378, 162, { id: 'gnd1' });

                doc.components.push(bat, swA, swB, ic, res, lamp, gnd);

                // Power: Battery + to Pin 14 (VCC), Battery - to Pin 7 (GND)
                connectICWire(doc, 'bat1:pos', 'ic7408:14', [{ x: -252, y: -108 }, { x: -108, y: -108 }]);
                connectICWire(doc, 'bat1:neg', 'ic7408:7', [{ x: -324, y: 180 }, { x: 108, y: 180 }]);

                // Switches powered from Battery +5V
                connectICWire(doc, 'bat1:pos', 'swA:in', [{ x: -288, y: 54 }]);
                connectICWire(doc, 'bat1:pos', 'swB:in', [{ x: -288, y: 126 }]);

                // Switch outputs to 7408 Gate 1 inputs (Pin 1 and Pin 2)
                connectICWire(doc, 'swA:out', 'ic7408:1', [{ x: -108, y: 54 }]);
                connectICWire(doc, 'swB:out', 'ic7408:2', [{ x: -72, y: 126 }]);

                // 7408 Gate 1 Output (Pin 3) -> 220Ω Resistor -> Lamp Anode -> Lamp Cathode -> GND
                connectICWire(doc, 'ic7408:3', 'r1:a', [{ x: -36, y: 108 }]);
                connectICWire(doc, 'r1:b', 'lamp1:anode');
                connectICWire(doc, 'lamp1:cathode', 'gnd1:pin', [{ x: 378, y: 108 }]);

                return doc;
            }
        },
        ic_half_adder: {
            title: '7486 + 7408 — 74xx Half Adder Breadboard (Sum & Carry Lamps)',
            description: 'Combines a 7486 (XOR) IC for Sum and a 7408 (AND) IC for Carry, driven by shared Switches A & B and powered from a 5V Battery.',
            build() {
                const doc = blankICDoc();
                const bat = createICComponent('battery', -360, -108, { id: 'bat1', label: '5V DC' });
                const swA = createICComponent('switch', -360, 0, { id: 'swA', closed: true, label: 'Input A' });
                const swB = createICComponent('switch', -360, 72, { id: 'swB', closed: true, label: 'Input B' });
                const icXor = createICComponent('7486', -72, -90, { id: 'ic7486' });
                const icAnd = createICComponent('7408', -72, 126, { id: 'ic7408' });
                const resSum = createICComponent('resistor', 162, -18, { id: 'rSum', label: '220Ω' });
                const lampSum = createICComponent('lamp', 288, -18, { id: 'lampSum', color: 'cyan', label: 'SUM (S)' });
                const resCar = createICComponent('resistor', 162, 198, { id: 'rCar', label: '220Ω' });
                const lampCar = createICComponent('lamp', 288, 198, { id: 'lampCar', color: 'amber', label: 'CARRY (C)' });
                const gndSum = createICComponent('gnd', 360, 36, { id: 'gnd1' });
                const gndCar = createICComponent('gnd', 360, 252, { id: 'gnd2' });

                doc.components.push(bat, swA, swB, icXor, icAnd, resSum, lampSum, resCar, lampCar, gndSum, gndCar);

                // Power both ICs
                connectICWire(doc, 'bat1:pos', 'ic7486:14', [{ x: -324, y: -180 }, { x: -180, y: -180 }]);
                connectICWire(doc, 'ic7486:14', 'ic7408:14', [{ x: -234, y: -162 }, { x: -234, y: 54 }, { x: -180, y: 54 }]);
                connectICWire(doc, 'bat1:neg', 'ic7486:7', [{ x: -396, y: -108 }, { x: -396, y: 18 }, { x: 36, y: 18 }]);
                connectICWire(doc, 'ic7486:7', 'ic7408:7', [{ x: 36, y: 234 }]);

                // Inputs A & B to both ICs (Pins 1 & 2)
                connectICWire(doc, 'swA:out', 'ic7486:1', [{ x: -180, y: 0 }]);
                connectICWire(doc, 'swA:out', 'ic7408:1', [{ x: -270, y: 0 }, { x: -270, y: 216 }, { x: -180, y: 216 }]);
                connectICWire(doc, 'swB:out', 'ic7486:2', [{ x: -144, y: 72 }, { x: -144, y: 0 }]);
                connectICWire(doc, 'swB:out', 'ic7408:2', [{ x: -252, y: 72 }, { x: -252, y: 234 }, { x: -144, y: 234 }]);

                // Outputs (Pin 3 of each IC) -> Resistor -> Lamp -> GND
                connectICWire(doc, 'ic7486:3', 'rSum:a');
                connectICWire(doc, 'rSum:b', 'lampSum:anode');
                connectICWire(doc, 'lampSum:cathode', 'gnd1:pin', [{ x: 360, y: -18 }]);

                connectICWire(doc, 'ic7408:3', 'rCar:a');
                connectICWire(doc, 'rCar:b', 'lampCar:anode');
                connectICWire(doc, 'lampCar:cathode', 'gnd2:pin', [{ x: 360, y: 198 }]);

                return doc;
            }
        },
        ic_7411_3input: {
            title: '7411 + 7404 — 3-Input Majority/All-High Detector & Inverter',
            description: 'Demonstrates the 3-input 7411 AND IC (Gate 2 on Pins 3, 4, 5 → Out Pin 6) feeding both an active Lamp and a 7404 Inverter (Pin 1 → Out Pin 2).',
            build() {
                const doc = blankICDoc();
                doc.autoPower = true;
                const sw1 = createICComponent('switch', -306, -36, { id: 'sw1', closed: true, label: 'IN 1' });
                const sw2 = createICComponent('switch', -306, 36, { id: 'sw2', closed: true, label: 'IN 2' });
                const sw3 = createICComponent('switch', -306, 108, { id: 'sw3', closed: true, label: 'IN 3' });
                const ic11 = createICComponent('7411', -54, -18, { id: 'ic7411' });
                const ic04 = createICComponent('7404', 252, -18, { id: 'ic7404' });
                const lampHigh = createICComponent('lamp', 90, 144, { id: 'lampHi', color: 'emerald', label: 'ALL HIGH' });
                const lampLow = createICComponent('lamp', 342, 144, { id: 'lampLo', color: 'red', label: 'INVERTED' });
                const gndHi = createICComponent('gnd', 126, 216, { id: 'gndHi' });
                const gndLo = createICComponent('gnd', 378, 216, { id: 'gndLo' });

                doc.components.push(sw1, sw2, sw3, ic11, ic04, lampHigh, lampLow, gndHi, gndLo);

                // Wire 3 switches to 7411 Gate 2 inputs (Pins 3, 4, 5)
                connectICWire(doc, 'sw1:out', 'ic7411:3', [{ x: -216, y: -36 }, { x: -216, y: 90 }, { x: -90, y: 90 }]);
                connectICWire(doc, 'sw2:out', 'ic7411:4', [{ x: -234, y: 36 }, { x: -234, y: 108 }, { x: -54, y: 108 }]);
                connectICWire(doc, 'sw3:out', 'ic7411:5', [{ x: -18, y: 108 }]);

                // 7411 Output Pin 6 -> ALL HIGH Lamp and 7404 Input Pin 1
                connectICWire(doc, 'ic7411:6', 'lampHi:anode', [{ x: 18, y: 144 }]);
                connectICWire(doc, 'lampHi:cathode', 'gndHi:pin', [{ x: 126, y: 180 }]);
                connectICWire(doc, 'ic7411:6', 'ic7404:1', [{ x: 18, y: 90 }, { x: 144, y: 90 }]);
                connectICWire(doc, 'ic7404:2', 'lampLo:anode', [{ x: 180, y: 144 }]);
                connectICWire(doc, 'lampLo:cathode', 'gndLo:pin', [{ x: 378, y: 180 }]);

                return doc;
            }
        },
        ic_7400_counter: {
            title: '7400 + 7-Seg — Quad NAND Logic Decoder & Clock Bench',
            description: 'Uses a 1Hz Clock and switches with a 7400 Quad NAND IC driving both an Indicator Lamp and a BCD 7-Segment Display.',
            build() {
                const doc = blankICDoc();
                doc.autoPower = true;
                const clk = createICComponent('clock', -288, -36, { id: 'clk1', value: 1, label: '1Hz CLK' });
                const sw = createICComponent('switch', -288, 54, { id: 'sw1', closed: true, label: 'ENABLE' });
                const ic00 = createICComponent('7400', -36, 0, { id: 'ic7400' });
                const lamp = createICComponent('lamp', 216, 108, { id: 'lamp1', color: 'cyan', label: 'NAND OUT' });
                const seg = createICComponent('seg7', 252, -36, { id: 'seg1' });
                const gnd1 = createICComponent('gnd', 252, 180, { id: 'gnd1' });

                doc.components.push(clk, sw, ic00, lamp, seg, gnd1);

                connectICWire(doc, 'clk1:out', 'ic7400:1', [{ x: -198, y: -36 }, { x: -198, y: 72 }, { x: -144, y: 72 }]);
                connectICWire(doc, 'sw1:out', 'ic7400:2', [{ x: -108, y: 54 }]);
                connectICWire(doc, 'ic7400:3', 'lamp1:anode', [{ x: -72, y: 108 }]);
                connectICWire(doc, 'lamp1:cathode', 'gnd1:pin', [{ x: 252, y: 144 }]);
                connectICWire(doc, 'clk1:out', 'seg1:A', [{ x: -198, y: -36 }, { x: -198, y: -108 }, { x: 180, y: -108 }, { x: 180, y: -90 }]);
                connectICWire(doc, 'ic7400:3', 'seg1:B', [{ x: -72, y: 108 }, { x: 144, y: 108 }, { x: 144, y: -54 }]);

                return doc;
            }
        },
        ic_mux_2to1: {
            title: '7404 + 7408 + 7432 — 2-to-1 Data Multiplexer Bench (D0, D1, Select)',
            description: 'Select switch S chooses between Data D0 (when S=0) and Data D1 (when S=1) using a 7404 Inverter, 7408 Quad AND, and 7432 Quad OR driving an indicator lamp.',
            build() {
                const doc = blankICDoc();
                doc.autoPower = true;
                const swD0 = createICComponent('switch', -378, -72, { id: 'swD0', closed: true, label: 'DATA D0' });
                const swD1 = createICComponent('switch', -378, 18, { id: 'swD1', closed: false, label: 'DATA D1' });
                const swSel = createICComponent('switch', -378, 108, { id: 'swSel', closed: false, label: 'SELECT S' });

                const ic04 = createICComponent('7404', -162, 126, { id: 'ic7404' });
                const ic08 = createICComponent('7408', -18, -36, { id: 'ic7408' });
                const ic32 = createICComponent('7432', 234, -36, { id: 'ic7432' });

                const res = createICComponent('resistor', 342, 126, { id: 'rMux', label: '220Ω' });
                const lamp = createICComponent('lamp', 450, 126, { id: 'lampMux', color: 'emerald', label: 'MUX OUT' });
                const gnd = createICComponent('gnd', 504, 198, { id: 'gndMux' });

                doc.components.push(swD0, swD1, swSel, ic04, ic08, ic32, res, lamp, gnd);

                // Select S -> 7404 Pin 1 (invert to S' on Pin 2) and 7408 Gate 2 Pin 5
                connectICWire(doc, 'swSel:out', 'ic7404:1', [{ x: -270, y: 108 }, { x: -270, y: 198 }]);
                connectICWire(doc, 'swSel:out', 'ic7408:5', [{ x: -270, y: 108 }, { x: 18, y: 108 }]);

                // Gate 1 of 7408 (Pins 1, 2 -> Out 3): D0 · S'
                connectICWire(doc, 'swD0:out', 'ic7408:1', [{ x: -126, y: -72 }, { x: -126, y: 36 }]);
                connectICWire(doc, 'ic7404:2', 'ic7408:2', [{ x: -234, y: 216 }, { x: -90, y: 216 }]);

                // Gate 2 of 7408 (Pins 4, 5 -> Out 6): D1 · S
                connectICWire(doc, 'swD1:out', 'ic7408:4', [{ x: -18, y: 18 }]);

                // Combine in 7432 OR Gate 1 (Pins 1, 2 -> Out 3)
                connectICWire(doc, 'ic7408:3', 'ic7432:1', [{ x: -54, y: 72 }, { x: 126, y: 72 }]);
                connectICWire(doc, 'ic7408:6', 'ic7432:2', [{ x: 54, y: 72 }, { x: 162, y: 72 }]);

                // Output Pin 3 of 7432 -> Resistor -> Lamp -> GND
                connectICWire(doc, 'ic7432:3', 'rMux:a', [{ x: 198, y: 126 }]);
                connectICWire(doc, 'rMux:b', 'lampMux:anode');
                connectICWire(doc, 'lampMux:cathode', 'gndMux:pin', [{ x: 504, y: 126 }]);

                return doc;
            }
        },
        ic_comparator_xnor: {
            title: '747266 + 7408 — 2-Bit Equality Comparator Bench (A = B Detector)',
            description: 'Compares two 2-bit binary numbers A(A1,A0) and B(B1,B0) using a 747266 Quad XNOR IC and a 7408 Quad AND IC. The EQUAL lamp illuminates when A1=B1 and A0=B0.',
            build() {
                const doc = blankICDoc();
                doc.autoPower = true;
                const swA0 = createICComponent('switch', -360, -90, { id: 'swA0', closed: true, label: 'A0' });
                const swB0 = createICComponent('switch', -360, -18, { id: 'swB0', closed: true, label: 'B0' });
                const swA1 = createICComponent('switch', -360, 54, { id: 'swA1', closed: false, label: 'A1' });
                const swB1 = createICComponent('switch', -360, 126, { id: 'swB1', closed: false, label: 'B1' });

                const icXnor = createICComponent('747266', -90, 0, { id: 'ic74266' });
                const icAnd = createICComponent('7408', 180, 0, { id: 'ic7408' });
                const lampEq = createICComponent('lamp', 360, 126, { id: 'lampEq', color: 'cyan', label: 'A = B' });
                const gndEq = createICComponent('gnd', 414, 198, { id: 'gndEq' });

                doc.components.push(swA0, swB0, swA1, swB1, icXnor, icAnd, lampEq, gndEq);

                // Bit 0 equality on 74266 Gate 1 (Pins 1, 2 -> Out 3)
                connectICWire(doc, 'swA0:out', 'ic74266:1', [{ x: -198, y: -90 }, { x: -198, y: 72 }]);
                connectICWire(doc, 'swB0:out', 'ic74266:2', [{ x: -162, y: -18 }, { x: -162, y: 72 }]);

                // Bit 1 equality on 74266 Gate 2 (Pins 4, 5 -> Out 6)
                connectICWire(doc, 'swA1:out', 'ic74266:4', [{ x: -90, y: 54 }]);
                connectICWire(doc, 'swB1:out', 'ic74266:5', [{ x: -54, y: 126 }]);

                // Combine both XNOR outputs in 7408 Gate 1 (Pins 1, 2 -> Out 3)
                connectICWire(doc, 'ic74266:3', 'ic7408:1', [{ x: -126, y: 108 }, { x: 72, y: 108 }]);
                connectICWire(doc, 'ic74266:6', 'ic7408:2', [{ x: -18, y: 90 }, { x: 108, y: 90 }]);

                // 7408 Out Pin 3 -> Lamp -> GND
                connectICWire(doc, 'ic7408:3', 'lampEq:anode', [{ x: 144, y: 126 }]);
                connectICWire(doc, 'lampEq:cathode', 'gndEq:pin', [{ x: 414, y: 126 }]);

                return doc;
            }
        },
        ic_74283_adder4: {
            title: '74283 + DIP-4 + 7-Seg — 4-Bit Binary Full Adder ALU Bench',
            description: 'Uses a 16-pin 74283 4-Bit Binary Full Adder IC driven by two 4-Channel DIP Switch Banks (A[3:0] and B[3:0]). Sum Σ[3:0] drives a Hex 7-Segment Display and Carry-Out (Pin 9) drives an Overflow Lamp.',
            build() {
                const doc = blankICDoc();
                doc.autoPower = true;
                const dipA = createICComponent('dip4', -324, -72, { id: 'dipA', bits: [1, 1, 0, 1], label: 'BUS A (11)' });
                const dipB = createICComponent('dip4', -324, 90, { id: 'dipB', bits: [1, 0, 1, 0], label: 'BUS B (5)' });
                const ic283 = createICComponent('74283', 0, 0, { id: 'ic74283' });
                const seg = createICComponent('seg7', 288, -36, { id: 'segSum' });
                const lampCout = createICComponent('lamp', 288, 126, { id: 'lampCout', color: 'amber', label: 'CARRY C4' });
                const gndCout = createICComponent('gnd', 342, 198, { id: 'gndCout' });
                const gndCin = createICComponent('gnd', 72, 144, { id: 'gndCin' });

                doc.components.push(dipA, dipB, ic283, seg, lampCout, gndCout, gndCin);

                // Tie C0 (Pin 7) to GND (0)
                connectICWire(doc, 'ic74283:7', 'gndCin:pin');

                // Bus A -> 74283 A1(5), A2(3), A3(14), A4(12)
                connectICWire(doc, 'dipA:B0', 'ic74283:5');
                connectICWire(doc, 'dipA:B1', 'ic74283:3');
                connectICWire(doc, 'dipA:B2', 'ic74283:14');
                connectICWire(doc, 'dipA:B3', 'ic74283:12');

                // Bus B -> 74283 B1(6), B2(2), B3(15), B4(11)
                connectICWire(doc, 'dipB:B0', 'ic74283:6');
                connectICWire(doc, 'dipB:B1', 'ic74283:2');
                connectICWire(doc, 'dipB:B2', 'ic74283:15');
                connectICWire(doc, 'dipB:B3', 'ic74283:11');

                // Sum outputs Σ1(4), Σ2(1), Σ3(13), Σ4(10) -> 7-Seg A, B, C, D
                connectICWire(doc, 'ic74283:4', 'segSum:A');
                connectICWire(doc, 'ic74283:1', 'segSum:B');
                connectICWire(doc, 'ic74283:13', 'segSum:C');
                connectICWire(doc, 'ic74283:10', 'segSum:D');

                // Carry Out C4 (Pin 9) -> Lamp -> GND
                connectICWire(doc, 'ic74283:9', 'lampCout:anode');
                connectICWire(doc, 'lampCout:cathode', 'gndCout:pin');

                return doc;
            }
        },
        ic_7493_counter: {
            title: '7493 + Clock + 7-Seg — 4-Bit Binary Ripple Counter Bench (0–F)',
            description: 'A 1 Hz Clock drives a 7493 4-Bit Binary Ripple Counter IC (CKA on Pin 14, QA Pin 12 → CKB Pin 1, Master Reset on Pins 2 & 3) connected to a 7-Segment Display and MSB Lamp.',
            build() {
                const doc = blankICDoc();
                doc.autoPower = true;
                const clk = createICComponent('clock', -306, -36, { id: 'clk1', value: 1, label: '1Hz CLK' });
                const swClr = createICComponent('switch', -306, 72, { id: 'swClr', closed: false, label: 'MASTER RESET' });
                const ic93 = createICComponent('7493', -18, 0, { id: 'ic7493' });
                const seg = createICComponent('seg7', 270, -18, { id: 'segCnt' });
                const lampMsb = createICComponent('lamp', 252, 126, { id: 'lampMsb', color: 'cyan', label: 'QD (MSB)' });
                const gndMsb = createICComponent('gnd', 306, 198, { id: 'gndMsb' });

                doc.components.push(clk, swClr, ic93, seg, lampMsb, gndMsb);

                // Clock -> CKA (Pin 14), and ripple QA (Pin 12) -> CKB (Pin 1) for authentic 4-bit mod-16 counting!
                connectICWire(doc, 'clk1:out', 'ic7493:14');
                connectICWire(doc, 'ic7493:12', 'ic7493:1');
                // Master Reset switch -> R0(1) Pin 2 and R0(2) Pin 3
                connectICWire(doc, 'swClr:out', 'ic7493:2');
                connectICWire(doc, 'swClr:out', 'ic7493:3');

                // Outputs QA(12), QB(9), QC(8), QD(11) -> 7-Seg A, B, C, D
                connectICWire(doc, 'ic7493:12', 'segCnt:A');
                connectICWire(doc, 'ic7493:9', 'segCnt:B');
                connectICWire(doc, 'ic7493:8', 'segCnt:C');
                connectICWire(doc, 'ic7493:11', 'segCnt:D');

                // QD (Pin 11) -> MSB Lamp -> GND
                connectICWire(doc, 'ic7493:11', 'lampMsb:anode');
                connectICWire(doc, 'lampMsb:cathode', 'gndMsb:pin');

                return doc;
            }
        },
        ic_7474_register: {
            title: '7474 — Dual D Flip-Flop Shift Register & Toggle Divider Bench',
            description: 'Demonstrates the 7474 Dual Positive-Edge-Triggered D Flip-Flop IC with active-low Preset/Clear, clocked by a 1 Hz Clock and driving Q1 & Q2 state lamps.',
            build() {
                const doc = blankICDoc();
                doc.autoPower = true;
                const swD = createICComponent('switch', -324, -54, { id: 'swD', closed: true, label: 'DATA D1' });
                const clk = createICComponent('clock', -324, 36, { id: 'clk1', value: 1, label: '1Hz CLK' });
                const ic74 = createICComponent('7474', -18, 0, { id: 'ic7474' });
                const lampQ1 = createICComponent('lamp', 252, 108, { id: 'lampQ1', color: 'emerald', label: 'FF1 Q' });
                const lampQ2 = createICComponent('lamp', 252, -108, { id: 'lampQ2', color: 'cyan', label: 'FF2 Q' });
                const gnd1 = createICComponent('gnd', 306, 180, { id: 'gnd1' });
                const gnd2 = createICComponent('gnd', 306, -36, { id: 'gnd2' });
                const probe1 = createICComponent('probe', -216, 126, { id: 'prb1', label: 'Q1 PROBE' });

                doc.components.push(swD, clk, ic74, lampQ1, lampQ2, gnd1, gnd2, probe1);

                // FF1 Data (Pin 2) & Clock (Pin 3)
                connectICWire(doc, 'swD:out', 'ic7474:2');
                connectICWire(doc, 'clk1:out', 'ic7474:3');
                // Cascade FF1 Q (Pin 5) -> FF2 D (Pin 12), shared Clock -> FF2 CLK (Pin 11)
                connectICWire(doc, 'ic7474:5', 'ic7474:12');
                connectICWire(doc, 'clk1:out', 'ic7474:11');

                // FF1 Q (Pin 5) -> Lamp Q1 & Logic Probe
                connectICWire(doc, 'ic7474:5', 'lampQ1:anode');
                connectICWire(doc, 'lampQ1:cathode', 'gnd1:pin');
                connectICWire(doc, 'ic7474:5', 'prb1:tip');

                // FF2 Q (Pin 9) -> Lamp Q2
                connectICWire(doc, 'ic7474:9', 'lampQ2:anode');
                connectICWire(doc, 'lampQ2:cathode', 'gnd2:pin');

                return doc;
            }
        },
        ic_7476_jk_divider: {
            title: '7476 — Dual JK Flip-Flop Toggle Frequency Divider (÷2 & ÷4)',
            description: 'Proteus-style workbench: LOGICSTATE ties J=K=1 for toggle mode on a 7476 Dual JK Flip-Flop. FF1 divides the Clock by 2 (Q1 → FF2 CLK) and FF2 divides by 4, monitored by Logic Probes.',
            build() {
                const doc = blankICDoc();
                doc.autoPower = true;
                const clk = createICComponent('clock', -324, -72, { id: 'clk1', value: 1, label: '1Hz CLK' });
                const lsJK = createICComponent('logic_state', -324, 18, { id: 'lsJK', value: 1, label: 'J=K=1' });
                const lsClr = createICComponent('logic_state', -324, 108, { id: 'lsClr', value: 1, label: 'CLR\'' });
                const ic76 = createICComponent('7476', 0, 0, { id: 'ic7476' });
                const prb1 = createICComponent('probe', 288, -54, { id: 'prb1', label: '÷2 Q1' });
                const prb2 = createICComponent('probe', 288, 54, { id: 'prb2', label: '÷4 Q2' });

                doc.components.push(clk, lsJK, lsClr, ic76, prb1, prb2);

                // Clock -> 1CLK (Pin 1)
                connectICWire(doc, 'clk1:out', 'ic7476:1');
                // J=K=1 -> 1J(4), 1K(16), 2J(9), 2K(12)
                connectICWire(doc, 'lsJK:out', 'ic7476:4');
                connectICWire(doc, 'lsJK:out', 'ic7476:16');
                connectICWire(doc, 'lsJK:out', 'ic7476:9');
                connectICWire(doc, 'lsJK:out', 'ic7476:12');
                // CLR' -> 1CLR'(3), 2CLR'(8)
                connectICWire(doc, 'lsClr:out', 'ic7476:3');
                connectICWire(doc, 'lsClr:out', 'ic7476:8');
                // Cascade 1Q (Pin 15) -> 2CLK (Pin 6) & Probe 1
                connectICWire(doc, 'ic7476:15', 'ic7476:6');
                connectICWire(doc, 'ic7476:15', 'prb1:tip');
                // 2Q (Pin 11) -> Probe 2
                connectICWire(doc, 'ic7476:11', 'prb2:tip');

                return doc;
            }
        },
        ic_74161_sync_counter: {
            title: '74161 — Synchronous 4-Bit Counter w/ Hex Parallel Load & 7-Seg',
            description: 'Synchronous 74161 4-bit counter clocked at 1 Hz with a Proteus Hex 0–F Keypad wired to parallel load inputs (A–D), LOAD\'/CLR\' LOGICSTATE controls, 7-Segment Display, and RCO carry probe.',
            build() {
                const doc = blankICDoc();
                doc.autoPower = true;
                const clk = createICComponent('clock', -342, -108, { id: 'clk1', value: 1, label: '1Hz CLK' });
                const lsLoad = createICComponent('logic_state', -342, -36, { id: 'lsLoad', value: 1, label: 'LOAD\'' });
                const hexIn = createICComponent('hex_input', -342, 90, { id: 'hexLoad', value: 5, label: 'PRESET' });
                const ic161 = createICComponent('74161', 0, 0, { id: 'ic74161' });
                const seg = createICComponent('seg7', 288, -18, { id: 'segCnt' });
                const prbRco = createICComponent('probe', 288, 126, { id: 'prbRco', label: 'RCO (15)' });

                doc.components.push(clk, lsLoad, hexIn, ic161, seg, prbRco);

                connectICWire(doc, 'clk1:out', 'ic74161:2');
                connectICWire(doc, 'lsLoad:out', 'ic74161:9');
                connectICWire(doc, 'hexLoad:B0', 'ic74161:3');
                connectICWire(doc, 'hexLoad:B1', 'ic74161:4');
                connectICWire(doc, 'hexLoad:B2', 'ic74161:5');
                connectICWire(doc, 'hexLoad:B3', 'ic74161:6');

                connectICWire(doc, 'ic74161:14', 'segCnt:A');
                connectICWire(doc, 'ic74161:13', 'segCnt:B');
                connectICWire(doc, 'ic74161:12', 'segCnt:C');
                connectICWire(doc, 'ic74161:11', 'segCnt:D');
                connectICWire(doc, 'ic74161:15', 'prbRco:tip');

                return doc;
            }
        },
        ic_74164_shift_bar: {
            title: '74164 — 8-Bit SIPO Shift Register + 8-Bit LED Bus Bar',
            description: 'Toggle DATA IN (LOGICSTATE) between 1 and 0 as the Clock shifts serial bits into a 74164 8-Bit Shift Register driving a live Proteus 8-Bit LED Bar monitor.',
            build() {
                const doc = blankICDoc();
                doc.autoPower = true;
                const lsData = createICComponent('logic_state', -324, -72, { id: 'lsData', value: 1, label: 'DATA IN' });
                const clk = createICComponent('clock', -324, 18, { id: 'clk1', value: 1, label: 'SHIFT CLK' });
                const lsClr = createICComponent('logic_state', -324, 108, { id: 'lsClr', value: 1, label: 'CLR\'' });
                const ic164 = createICComponent('74164', -18, 0, { id: 'ic74164' });
                const bar = createICComponent('logic_bar', 270, 9, { id: 'bar1', label: 'Q0–Q7' });

                doc.components.push(lsData, clk, lsClr, ic164, bar);

                connectICWire(doc, 'lsData:out', 'ic74164:1');
                connectICWire(doc, 'clk1:out', 'ic74164:8');
                connectICWire(doc, 'lsClr:out', 'ic74164:9');

                const qPins = [3, 4, 5, 6, 10, 11, 12, 13];
                qPins.forEach((p, idx) => {
                    connectICWire(doc, `ic74164:${p}`, `bar1:D${idx}`);
                });

                return doc;
            }
        },
        ic_74138_decoder_hex: {
            title: '74138 — 3-to-8 Line Decoder + Hex Keypad + 8-Bit LED Bar',
            description: 'Click + / − on the Proteus Hex Keypad (0–7) to steer the active-low selected channel (Y0\'–Y7\') of a 74138 3-to-8 Line Decoder across an 8-Bit LED Bar.',
            build() {
                const doc = blankICDoc();
                doc.autoPower = true;
                const hexAddr = createICComponent('hex_input', -324, -18, { id: 'hexAddr', value: 2, label: 'ADDR' });
                const lsEn = createICComponent('logic_state', -324, 108, { id: 'lsEn', value: 1, label: 'ENABLE' });
                const ic138 = createICComponent('74138', 0, 0, { id: 'ic74138' });
                const bar = createICComponent('logic_bar', 288, 9, { id: 'barOut', label: 'Y0\'–Y7\'' });

                doc.components.push(hexAddr, lsEn, ic138, bar);

                connectICWire(doc, 'hexAddr:B0', 'ic74138:1');
                connectICWire(doc, 'hexAddr:B1', 'ic74138:2');
                connectICWire(doc, 'hexAddr:B2', 'ic74138:3');
                connectICWire(doc, 'lsEn:out', 'ic74138:6');

                const yPins = [15, 14, 13, 12, 11, 10, 9, 7];
                yPins.forEach((p, idx) => {
                    connectICWire(doc, `ic74138:${p}`, `barOut:D${idx}`);
                });

                return doc;
            }
        },
        ic_74595_shift_latch: {
            title: '74595 — 8-Bit Shift & Storage Latch Register + 8-Bit LED Bar',
            description: 'Classic SN74HC595N serial-to-parallel shift register: SRCLK shifts DATA IN through the 8-bit shift stage, while RCLK latches the byte cleanly onto the 8-Bit LED Bar.',
            build() {
                const doc = blankICDoc();
                doc.autoPower = true;
                const lsData = createICComponent('logic_state', -342, -90, { id: 'lsSer', value: 1, label: 'SER' });
                const clk = createICComponent('clock', -342, 0, { id: 'clk595', value: 1, label: 'SRCLK+RCLK' });
                const lsClr = createICComponent('logic_state', -342, 90, { id: 'lsClr', value: 1, label: 'SRCLR\'' });
                const ic595 = createICComponent('74595', -18, 0, { id: 'ic74595' });
                const bar = createICComponent('logic_bar', 288, 9, { id: 'bar595', label: 'QA–QH' });

                doc.components.push(lsData, clk, lsClr, ic595, bar);

                connectICWire(doc, 'lsSer:out', 'ic74595:14');
                connectICWire(doc, 'clk595:out', 'ic74595:11');
                connectICWire(doc, 'clk595:out', 'ic74595:12');
                connectICWire(doc, 'lsClr:out', 'ic74595:10');

                const qPins = [15, 1, 2, 3, 4, 5, 6, 7];
                qPins.forEach((p, idx) => {
                    connectICWire(doc, `ic74595:${p}`, `bar595:D${idx}`);
                });

                return doc;
            }
        },
        ic_4017_555_chaser: {
            title: 'NE555 + CD4017 — 10-Stage Johnson Decade LED Chaser',
            description: 'An 8-Pin NE555P Timer clocks a 16-Pin CD4017BE Johnson Decade Counter, stepping a single active HIGH pulse across outputs Q0–Q7 on the 8-Bit LED Bar.',
            build() {
                const doc = blankICDoc();
                doc.autoPower = true;
                const ic555 = createICComponent('NE555', -306, -18, { id: 'ic555' });
                const ic4017 = createICComponent('4017', 0, 0, { id: 'ic4017' });
                const bar = createICComponent('logic_bar', 306, 9, { id: 'bar4017', label: 'Q0–Q7' });

                doc.components.push(ic555, ic4017, bar);

                connectICWire(doc, 'ic555:3', 'ic4017:14');
                const qPins = [3, 2, 4, 7, 10, 1, 5, 6];
                qPins.forEach((p, idx) => {
                    connectICWire(doc, `ic4017:${p}`, `bar4017:D${idx}`);
                });

                return doc;
            }
        },
        ic_proteus_button_traffic: {
            title: 'Proteus Bench — Push Button + SPDT + NE555 + CD4017 + Traffic LEDs & Buzzer',
            description: 'Flip the SPDT switch to pick Auto NE555 clock (Top) or Manual Momentary Push Button (Bottom), stepping a CD4017 across Red/Amber/Green Traffic LEDs and a Piezo Buzzer!',
            build() {
                const doc = blankICDoc();
                doc.autoPower = true;
                const vcc = createICComponent('vcc', -468, 36, { id: 'vcc1', label: '+5V' });
                const btn = createICComponent('pushbutton', -378, 72, { id: 'btnStep', label: 'STEP' });
                const ic555 = createICComponent('NE555', -378, -72, { id: 'u555' });
                const spdt = createICComponent('spdt', -216, 0, { id: 'swMode', throwIndex: 0, label: 'AUTO/MAN', rotation: 180 });
                const ic4017 = createICComponent('4017', 18, 0, { id: 'u4017' });
                const tled = createICComponent('traffic_led', 270, -36, { id: 'sig1', label: 'TRAFFIC' });
                const buz = createICComponent('buzzer', 270, 90, { id: 'buz1', label: 'ALERT' });
                const gnd = createICComponent('gnd', 360, 126, { id: 'gnd1' });

                doc.components.push(vcc, btn, ic555, spdt, ic4017, tled, buz, gnd);

                // SPDT rotated 180 deg: t2 is top-left (-36,-18), t1 is bottom-left (-36,+18), com is right (+36,0)
                connectICWire(doc, 'vcc1:pin', 'btnStep:in');
                connectICWire(doc, 'u555:3', 'swMode:t2');
                connectICWire(doc, 'btnStep:out', 'swMode:t1');
                connectICWire(doc, 'swMode:com', 'u4017:14');

                // Q0=Red, Q1=Amber, Q2=Green, Q3=Buzzer, Q4->Reset so it cycles cleanly R->Y->G->BEEP!
                connectICWire(doc, 'u4017:3', 'sig1:R');
                connectICWire(doc, 'u4017:2', 'sig1:Y');
                connectICWire(doc, 'u4017:4', 'sig1:G');
                connectICWire(doc, 'u4017:7', 'buz1:pos');
                connectICWire(doc, 'u4017:10', 'u4017:15');
                connectICWire(doc, 'sig1:gnd', 'gnd1:pin');
                connectICWire(doc, 'buz1:neg', 'gnd1:pin');

                return doc;
            }
        }
    };

    // =========================================================================
    // 6. CANVAS RENDERER (X-RAY DATASHEET IC OVERLAY & BENCH COMPONENTS)
    // =========================================================================
    const DARK_COLORS = {
        bg: '#06070b',
        gridDot: 'rgba(255, 255, 255, 0.08)',
        wire0: '#59677f',
        wire1: '#3dd9ff',
        wire1Glow: 'rgba(61, 217, 255, 0.24)',
        wireFloat: '#6c788e',
        wireShort: '#ff5a52',
        icBodyXray: 'rgba(13, 19, 31, 0.84)',
        icBodyOpaque: '#10141f',
        icStroke: '#9fb0c7',
        icStrokePowered: '#3dd9ff',
        icStrokeFault: '#ff5a52',
        icNotchFill: '#06070b',
        icCoreFill: 'rgba(19, 31, 51, 0.90)',
        icCoreFillOff: 'rgba(15, 20, 32, 0.85)',
        compFill: '#10141f',
        compFillAlt: '#151c2c',
        compStroke: '#9fb0c7',
        selected: '#8b9dff',
        text: '#e8eef7',
        muted: '#8fa0b5',
        vcc: '#ff6b6b',
        gnd: '#7d92b0',
        emerald: '#37e0a1',
        cyan: '#3dd9ff',
        amber: '#f6b944',
        red: '#ff5a52'
    };

    const LIGHT_COLORS = {
        bg: '#f4f6fa',
        gridDot: 'rgba(15, 23, 42, 0.14)',
        wire0: '#64748b',
        wire1: '#0284c7',
        wire1Glow: 'rgba(2, 132, 199, 0.22)',
        wireFloat: '#94a3b8',
        wireShort: '#dc2626',
        icBodyXray: 'rgba(24, 32, 48, 0.93)',
        icBodyOpaque: '#1e2636',
        icStroke: '#334155',
        icStrokePowered: '#0284c7',
        icStrokeFault: '#dc2626',
        icNotchFill: '#f4f6fa',
        icCoreFill: 'rgba(15, 23, 42, 0.94)',
        icCoreFillOff: 'rgba(20, 27, 40, 0.90)',
        compFill: '#ffffff',
        compFillAlt: '#eef2f7',
        compStroke: '#334155',
        selected: '#2563eb',
        text: '#0f172a',
        muted: '#475569',
        vcc: '#dc2626',
        gnd: '#475569',
        emerald: '#059669',
        cyan: '#0284c7',
        amber: '#d97706',
        red: '#dc2626'
    };

    function isLightTheme() {
        return typeof document !== 'undefined' && document.documentElement.dataset.theme === 'light';
    }

    const COLORS = new Proxy(DARK_COLORS, {
        get(target, prop) {
            return (isLightTheme() ? LIGHT_COLORS : DARK_COLORS)[prop];
        }
    });

    function roundedRect(ctx, x, y, w, h, r) {
        const radius = Math.min(r, w / 2, h / 2);
        ctx.beginPath();
        ctx.moveTo(x + radius, y);
        ctx.arcTo(x + w, y, x + w, y + h, radius);
        ctx.arcTo(x + w, y + h, x, y + h, radius);
        ctx.arcTo(x, y + h, x, y, radius);
        ctx.arcTo(x, y, x + w, y, radius);
        ctx.closePath();
    }

    function beginUprightText(ctx, rotDeg) {
        const rot = ((rotDeg || 0) % 360 + 360) % 360;
        if (rot === 0) return () => {};
        const origFillText = ctx.fillText;
        const rad = (-rot * Math.PI) / 180;
        const flipAlign = rot === 180;
        ctx.fillText = function (text, x, y, maxWidth) {
            ctx.save();
            ctx.translate(x, y);
            ctx.rotate(rad);
            if (flipAlign) {
                if (ctx.textAlign === 'left') ctx.textAlign = 'right';
                else if (ctx.textAlign === 'right') ctx.textAlign = 'left';
            }
            if (maxWidth !== undefined) origFillText.call(ctx, text, 0, 0, maxWidth);
            else origFillText.call(ctx, text, 0, 0);
            ctx.restore();
        };
        return () => {
            ctx.fillText = origFillText;
        };
    }

    function drawMiniGateShape(ctx, type, s = 1) {
        ctx.beginPath();
        if (type === 'AND' || type === 'NAND') {
            ctx.moveTo(-12 * s, -10 * s);
            ctx.lineTo(0, -10 * s);
            ctx.arc(0, 0, 10 * s, -Math.PI / 2, Math.PI / 2, false);
            ctx.lineTo(-12 * s, 10 * s);
            ctx.closePath();
        } else if (type === 'OR' || type === 'NOR' || type === 'XOR' || type === 'XNOR') {
            const bx = (type === 'XOR' || type === 'XNOR') ? -11 * s : -12 * s;
            ctx.moveTo(bx, -10 * s);
            ctx.quadraticCurveTo(3 * s, -10 * s, 12 * s, 0);
            ctx.quadraticCurveTo(3 * s, 10 * s, bx, 10 * s);
            ctx.quadraticCurveTo(bx + 5 * s, 0, bx, -10 * s);
            ctx.closePath();
        } else {
            // NOT or BUF
            ctx.moveTo(-10 * s, -9 * s);
            ctx.lineTo(9 * s, 0);
            ctx.lineTo(-10 * s, 9 * s);
            ctx.closePath();
        }
    }

    class ICRenderer {
        constructor(canvas, options = {}) {
            this.canvas = canvas;
            this.ctx = canvas.getContext('2d');
            this.offscreen = Boolean(options.offscreen);
            this.bw = Boolean(options.bw);
            this.view = { panX: 0, panY: 0, zoom: 1 };
            this.width = 0;
            this.height = 0;
            this.dpr = 1;
            this.xrayMode = options.xrayMode !== undefined ? Boolean(options.xrayMode) : true;
            this.onResize = () => {};
            this._wireGeomCacheKey = null;
            this._wireGeomCache = null;

            if (!this.offscreen) {
                if (typeof ResizeObserver !== 'undefined') {
                    new ResizeObserver(() => {
                        this.resize();
                        this.onResize();
                    }).observe(canvas);
                }
                this.resize();
            }
        }

        resize() {
            const rect = this.canvas.getBoundingClientRect();
            const dpr = Math.min((typeof window !== 'undefined' && window.devicePixelRatio) || 1, 2);
            const w = Math.max(1, Math.round(rect.width || 700));
            const h = Math.max(1, Math.round(rect.height || 480));
            const cw = Math.round(w * dpr);
            const ch = Math.round(h * dpr);
            if (this.width === w && this.height === h && this.dpr === dpr && this.canvas.width === cw && this.canvas.height === ch) {
                return;
            }
            this.width = w;
            this.height = h;
            this.dpr = dpr;
            this.canvas.width = cw;
            this.canvas.height = ch;
        }

        world(clientX, clientY) {
            const rect = this.canvas.getBoundingClientRect();
            return {
                x: (clientX - rect.left - this.width / 2 - this.view.panX) / this.view.zoom,
                y: (clientY - rect.top - this.height / 2 - this.view.panY) / this.view.zoom
            };
        }

        fit(doc) {
            if (!doc.components.length) {
                this.view = { panX: 0, panY: 0, zoom: 1 };
                return;
            }
            let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
            for (const c of doc.components) {
                const b = getComponentBounds(c);
                minX = Math.min(minX, b.x);
                maxX = Math.max(maxX, b.x + b.w);
                minY = Math.min(minY, b.y);
                maxY = Math.max(maxY, b.y + b.h);
            }
            minX -= 80;
            maxX += 80;
            minY -= 70;
            maxY += 70;
            const zoom = Math.max(0.4, Math.min(1.25, this.width / Math.max(240, maxX - minX), this.height / Math.max(200, maxY - minY)));
            this.view = {
                zoom,
                panX: -((minX + maxX) / 2) * zoom,
                panY: -((minY + maxY) / 2) * zoom
            };
        }

        drawGrid() {
            const ctx = this.ctx;
            const { panX, panY, zoom } = this.view;
            ctx.save();
            ctx.translate(this.width / 2 + panX, this.height / 2 + panY);
            ctx.scale(zoom, zoom);

            const left = (-this.width / 2 - panX) / zoom;
            const right = (this.width / 2 - panX) / zoom;
            const top = (-this.height / 2 - panY) / zoom;
            const bottom = (this.height / 2 - panY) / zoom;
            const step = zoom < 0.5 ? GRID * 2 : GRID;

            ctx.fillStyle = COLORS.gridDot;
            ctx.beginPath();
            const r = Math.max(0.8 / zoom, 0.6);
            for (let x = Math.floor(left / step) * step; x <= right; x += step) {
                for (let y = Math.floor(top / step) * step; y <= bottom; y += step) {
                    ctx.moveTo(x + r, y);
                    ctx.arc(x, y, r, 0, Math.PI * 2);
                }
            }
            ctx.fill();
            ctx.restore();
        }

        traceWireWithHops(points, crossings = []) {
            const ctx = this.ctx;
            const n = points.length;
            if (n < 2) return [];
            const hopR = 6.0;
            const rCorner = new Array(n).fill(0);
            for (let i = 1; i < n - 1; i++) {
                const len1 = Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
                const len2 = Math.hypot(points[i + 1].x - points[i].x, points[i + 1].y - points[i].y);
                if (len1 > 4 && len2 > 4) {
                    rCorner[i] = Math.min(6, len1 * 0.35, len2 * 0.35);
                }
            }

            if (crossings && crossings.length) {
                for (let i = 1; i < n; i++) {
                    const pA = points[i - 1];
                    const pB = points[i];
                    if (Math.abs(pA.y - pB.y) < 1e-4 && Math.abs(pB.x - pA.x) > 1e-4) {
                        const segIndex = i - 1;
                        const y = pA.y;
                        for (const c of crossings) {
                            if (c.segIndex === segIndex || Math.abs(c.y - y) < 1e-3) {
                                const dStart = Math.abs(c.x - pA.x);
                                const dEnd = Math.abs(c.x - pB.x);
                                rCorner[i - 1] = Math.min(rCorner[i - 1], Math.max(0, dStart - hopR - 1));
                                rCorner[i] = Math.min(rCorner[i], Math.max(0, dEnd - hopR - 1));
                            }
                        }
                    }
                }
            }

            const renderedArcs = [];
            ctx.beginPath();
            ctx.moveTo(points[0].x, points[0].y);

            for (let i = 1; i < n; i++) {
                const pA = points[i - 1];
                const pB = points[i];
                const segIndex = i - 1;
                const dx = pB.x - pA.x;
                const dy = pB.y - pA.y;
                const len = Math.hypot(dx, dy);
                if (len < 1e-4) continue;

                const ux = dx / len;
                const uy = dy / len;
                const segStart = {
                    x: pA.x + ux * rCorner[i - 1],
                    y: pA.y + uy * rCorner[i - 1]
                };
                const segEnd = {
                    x: pB.x - ux * rCorner[i],
                    y: pB.y - uy * rCorner[i]
                };

                const isHoriz = Math.abs(uy) < 1e-4 && Math.abs(ux) > 0.5;
                if (isHoriz && crossings && crossings.length) {
                    const dirX = ux > 0 ? 1 : -1;
                    const y = pA.y;
                    const minX = Math.min(segStart.x, segEnd.x) + hopR + 0.5;
                    const maxX = Math.max(segStart.x, segEnd.x) - hopR - 0.5;
                    const xs = crossings
                        .filter(c => (c.segIndex === segIndex || Math.abs(c.y - y) < 1e-3) && c.x >= minX && c.x <= maxX)
                        .map(c => c.x)
                        .sort((a, b) => (a - b) * dirX);

                    const spans = [];
                    for (const cx of xs) {
                        if (!spans.length) {
                            spans.push({ centerX: cx, radius: hopR });
                        } else {
                            const prev = spans[spans.length - 1];
                            const dist = Math.abs(cx - prev.centerX);
                            if (dist < 1.5) continue;
                            if (dist < prev.radius + hopR + 2) {
                                const leftEdge = prev.centerX - dirX * prev.radius;
                                const rightEdge = cx + dirX * hopR;
                                prev.centerX = (leftEdge + rightEdge) / 2;
                                prev.radius = Math.min(11, Math.abs(rightEdge - leftEdge) / 2);
                            } else {
                                spans.push({ centerX: cx, radius: hopR });
                            }
                        }
                    }

                    for (const span of spans) {
                        ctx.lineTo(span.centerX - dirX * span.radius, y);
                        ctx.arc(span.centerX, y, span.radius, dirX > 0 ? Math.PI : 0, dirX > 0 ? 0 : Math.PI, dirX < 0);
                        renderedArcs.push({
                            centerX: span.centerX,
                            y,
                            radius: span.radius,
                            dirX
                        });
                    }
                }
                ctx.lineTo(segEnd.x, segEnd.y);
                if (i < n - 1 && rCorner[i] > 0) {
                    const pNext = points[i + 1];
                    ctx.arcTo(pB.x, pB.y, pNext.x, pNext.y, rCorner[i]);
                }
            }
            return renderedArcs;
        }

        drawWire(points, state = {}) {
            if (!points || points.length < 2) return;
            const ctx = this.ctx;
            const { value, conflict, selected, crossings = [], preview = false } = state;

            if (!this.bw && value === 1 && !preview && !conflict) {
                ctx.save();
                ctx.strokeStyle = COLORS.wire1Glow;
                ctx.lineWidth = selected ? 9 : 6.5;
                ctx.lineCap = 'round';
                ctx.lineJoin = 'round';
                this.traceWireWithHops(points, crossings);
                ctx.stroke();
                ctx.restore();
            }

            let strokeColor = this.bw ? '#000000' : COLORS.wireFloat;
            if (!this.bw) {
                if (preview) {
                    strokeColor = COLORS.cyan;
                } else if (conflict) {
                    strokeColor = COLORS.wireShort;
                } else if (selected) {
                    strokeColor = COLORS.selected;
                } else if (value === 1) {
                    strokeColor = COLORS.wire1;
                } else if (value === 0) {
                    strokeColor = COLORS.wire0;
                }
            }
            const mainWidth = this.bw ? 2.1 : (selected ? 3.4 : value === 1 ? 2.6 : 2.1);

            ctx.save();
            if (!this.bw) {
                if (preview) {
                    ctx.setLineDash([6, 5]);
                } else if (value === null && !conflict && !selected) {
                    // Open / floating wire: clean dashed pattern to clearly distinguish open from grounded 0V
                    ctx.setLineDash([5, 4]);
                }
            }
            ctx.strokeStyle = strokeColor;
            ctx.lineWidth = mainWidth;
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            const arcs = this.traceWireWithHops(points, crossings);
            ctx.stroke();

            if (!preview && arcs && arcs.length) {
                for (const a of arcs) {
                    ctx.beginPath();
                    ctx.arc(a.centerX, a.y, a.radius, a.dirX > 0 ? Math.PI : 0, a.dirX > 0 ? 0 : Math.PI, a.dirX < 0);
                    ctx.strokeStyle = this.bw ? '#ffffff' : COLORS.bg;
                    ctx.lineWidth = mainWidth + 4.0;
                    ctx.stroke();

                    ctx.beginPath();
                    ctx.arc(a.centerX, a.y, a.radius, a.dirX > 0 ? Math.PI : 0, a.dirX > 0 ? 0 : Math.PI, a.dirX < 0);
                    ctx.strokeStyle = strokeColor;
                    ctx.lineWidth = mainWidth;
                    ctx.stroke();
                }
            }
            ctx.restore();
        }

        drawICPackage(comp, evalData, isSelected, autoPower) {
            const ctx = this.ctx;
            const spec = IC_CATALOG[comp.model];
            if (!spec) return;
            const icState = evalData.icStates.get(comp.id);
            const powered = Boolean(icState && icState.powered);
            const reversePower = Boolean(icState && icState.reversePower);
            const pinCount = spec.pinCount || 14;
            const vccPin = spec.vccPin || 14;
            const gndPin = spec.gndPin || 7;

            ctx.save();
            ctx.translate(comp.position.x, comp.position.y);
            if (comp.rotation) {
                ctx.rotate((comp.rotation * Math.PI) / 180);
            }
            const endUpright = beginUprightText(ctx, comp.rotation);

            const bodyW = (pinCount / 2) * 36 + 8;
            const bodyH = 114;
            const halfW = bodyW / 2;
            const halfH = bodyH / 2;

            // 1. Metallic DIP legs & pin numbers
            for (let p = 1; p <= pinCount; p++) {
                const loc = getDipPinLocal(p, pinCount);
                const pinKey = `${comp.id}:${p}`;
                const val = evalData.pinValues.get(pinKey);
                const isTop = loc.row === 'top';
                const legY0 = isTop ? -halfH : halfH;
                const legY1 = loc.y;

                // Metallic shoulder & leg
                ctx.strokeStyle = this.bw ? '#000000' : (val === 1 ? COLORS.cyan : (p === vccPin && powered) ? COLORS.vcc : '#8c9bb3');
                ctx.lineWidth = this.bw ? 4.2 : 5;
                ctx.beginPath();
                ctx.moveTo(loc.x, legY0);
                ctx.lineTo(loc.x, legY1);
                ctx.stroke();

                // Auto-power mini rail badge on VCC & GND pins (high contrast in both Dark & Light themes)
                if (autoPower && (p === vccPin || p === gndPin)) {
                    const light = isLightTheme();
                    ctx.fillStyle = this.bw
                        ? '#ffffff'
                        : p === vccPin
                        ? (light ? 'rgba(220, 38, 38, 0.16)' : 'rgba(255, 107, 107, 0.22)')
                        : (light ? 'rgba(51, 65, 85, 0.15)' : 'rgba(125, 146, 176, 0.22)');
                    roundedRect(ctx, loc.x - 14, isTop ? legY1 - 19 : legY1 + 5, 28, 14, 2);
                    ctx.fill();
                    ctx.strokeStyle = this.bw
                        ? '#000000'
                        : p === vccPin
                        ? (light ? 'rgba(185, 28, 28, 0.45)' : 'rgba(255, 107, 107, 0.4)')
                        : (light ? 'rgba(51, 65, 85, 0.35)' : 'rgba(148, 163, 184, 0.3)');
                    ctx.lineWidth = this.bw ? 1.1 : 0.8;
                    ctx.stroke();
                    ctx.fillStyle = this.bw
                        ? '#000000'
                        : p === vccPin
                        ? (light ? '#b91c1c' : '#ff8b8b')
                        : (light ? '#1e293b' : '#b8c6db');
                    ctx.font = '800 8.5px "JetBrains Mono", monospace';
                    ctx.textAlign = 'center';
                    ctx.textBaseline = 'middle';
                    ctx.fillText(p === vccPin ? '+5V' : 'GND', loc.x, isTop ? legY1 - 12 : legY1 + 12);
                }
            }

            // 2. DIP Package Body — crisp engineering sharp corners (r = 2) + inner bevel rim
            roundedRect(ctx, -halfW, -halfH, bodyW, bodyH, 2);
            ctx.fillStyle = this.bw ? '#ffffff' : (this.xrayMode ? COLORS.icBodyXray : COLORS.icBodyOpaque);
            ctx.fill();

            ctx.lineWidth = this.bw ? 2.2 : (isSelected ? 2.6 : 1.8);
            ctx.strokeStyle = this.bw
                ? '#000000'
                : reversePower
                ? COLORS.icStrokeFault
                : isSelected
                ? COLORS.selected
                : powered
                ? 'rgba(61, 217, 255, 0.72)'
                : COLORS.icStroke;
            ctx.stroke();

            // Crisp machined inner bevel hairline
            ctx.save();
            ctx.strokeStyle = this.bw ? 'rgba(0, 0, 0, 0.28)' : 'rgba(255, 255, 255, 0.10)';
            ctx.lineWidth = 1;
            ctx.strokeRect(-halfW + 3.5, -halfH + 3.5, bodyW - 7, bodyH - 7);
            ctx.restore();

            // Left orientation half-moon notch
            ctx.beginPath();
            ctx.arc(-halfW, 0, 11, -Math.PI / 2, Math.PI / 2, false);
            ctx.fillStyle = this.bw ? '#ffffff' : COLORS.icNotchFill;
            ctx.fill();
            ctx.stroke();

            // Pin 1 orientation dot
            ctx.beginPath();
            ctx.arc(-halfW + 16, halfH - 14, 3.2, 0, Math.PI * 2);
            ctx.fillStyle = this.bw ? '#000000' : 'rgba(255, 255, 255, 0.45)';
            ctx.fill();

            // 3. Pin Labels inside package rim (1..pinCount, VCC, GND, or MSI functional pin labels)
            ctx.font = '700 8.8px "JetBrains Mono", Consolas, monospace';
            ctx.textAlign = 'center';
            for (let p = 1; p <= pinCount; p++) {
                const loc = getDipPinLocal(p, pinCount);
                const isTop = loc.row === 'top';
                const labelY = isTop ? -halfH + 10 : halfH - 10;
                const customLbl = spec.pinLabels && spec.pinLabels[p];
                if (p === vccPin) {
                    ctx.fillStyle = this.bw ? '#000000' : '#ff8080';
                    ctx.fillText(`${p}·VCC`, loc.x, labelY);
                } else if (p === gndPin) {
                    ctx.fillStyle = this.bw ? '#000000' : '#9db2ce';
                    ctx.fillText(`${p}·GND`, loc.x, labelY);
                } else if (customLbl && this.xrayMode) {
                    ctx.fillStyle = this.bw ? '#000000' : (customLbl === 'NC' ? 'rgba(148, 163, 184, 0.44)' : 'rgba(230, 238, 248, 0.86)');
                    ctx.fillText(`${p}·${customLbl}`, loc.x, labelY);
                } else {
                    ctx.fillStyle = this.bw ? '#000000' : 'rgba(230, 238, 248, 0.78)';
                    ctx.fillText(String(p), loc.x, labelY);
                }
            }

            // 4. Semi-Transparent Datasheet Internal Diagram (when X-Ray is ON)
            if (this.xrayMode) {
                if (spec.msi) {
                    // MSI / Sequential Functional Core Block Diagram inside X-Ray package (sharp textbook box)
                    const coreW = Math.max(96, bodyW - (pinCount <= 8 ? 34 : 68));
                    const coreH = 52;
                    roundedRect(ctx, -coreW / 2, -coreH / 2, coreW, coreH, 1.5);
                    ctx.fillStyle = this.bw ? '#ffffff' : (powered ? 'rgba(19, 31, 51, 0.90)' : 'rgba(15, 20, 32, 0.85)');
                    ctx.fill();
                    ctx.lineWidth = this.bw ? 1.5 : 1.4;
                    ctx.strokeStyle = this.bw ? '#000000' : (powered ? 'rgba(61, 217, 255, 0.7)' : 'rgba(159, 176, 199, 0.45)');
                    ctx.stroke();

                    // Micro-traces from each connected signal pin (excluding VCC, GND, and NC no-connect pins) to the MSI core
                    for (let p = 1; p <= pinCount; p++) {
                        if (p === vccPin || p === gndPin) continue;
                        if (spec.pinLabels && spec.pinLabels[p] === 'NC') continue;
                        const loc = getDipPinLocal(p, pinCount);
                        const isTop = loc.row === 'top';
                        const startY = isTop ? -halfH + 16 : halfH - 16;
                        const endY = isTop ? -coreH / 2 : coreH / 2;
                        const pinVal = evalData.pinValues.get(`${comp.id}:${p}`);
                        const isOut = (spec.outputs || []).includes(p);

                        ctx.beginPath();
                        ctx.moveTo(loc.x, startY);
                        ctx.lineTo(loc.x, endY);
                        ctx.strokeStyle = this.bw
                            ? '#000000'
                            : pinVal === 1
                            ? '#3dd9ff'
                            : pinVal === 0
                            ? 'rgba(143, 160, 181, 0.58)'
                            : 'rgba(255, 255, 255, 0.22)';
                        ctx.lineWidth = this.bw ? 1.2 : (isOut && pinVal === 1 ? 2.0 : 1.3);
                        ctx.stroke();
                    }

                    // MSI Header & Static/Live Telemetry (B&W prints pure datasheet title with NO live state values!)
                    ctx.fillStyle = this.bw ? '#000000' : (powered ? '#3dd9ff' : '#c5d3e8');
                    ctx.font = '800 11px "JetBrains Mono", Consolas, monospace';
                    ctx.textAlign = 'center';
                    ctx.textBaseline = 'middle';
                    ctx.fillText(`${spec.partNumber} · ${spec.gateType}`, 0, this.bw ? -6 : -11);

                    if (this.bw) {
                        ctx.fillStyle = '#000000';
                        ctx.font = '600 9.5px "Inter", sans-serif';
                        ctx.fillText(`${pinCount}-Pin DIP`, 0, 11);
                    } else {
                        ctx.fillStyle = powered ? '#37e0a1' : '#8fa0b5';
                        ctx.font = '700 10.5px "JetBrains Mono", Consolas, monospace';
                        const summaryText = powered
                            ? (icState?.msiSummary || spec.gateType || spec.description)
                            : `UNPOWERED (Wire Pin ${vccPin} & ${gndPin})`;
                        ctx.fillText(summaryText, 0, 9);
                    }
                } else {
                    // Subtle center watermark of IC model
                    if (!this.bw) {
                        ctx.save();
                        ctx.font = '800 22px "JetBrains Mono", Consolas, monospace';
                        ctx.fillStyle = powered ? 'rgba(61, 217, 255, 0.11)' : 'rgba(255, 255, 255, 0.06)';
                        ctx.textAlign = 'center';
                        ctx.textBaseline = 'middle';
                        ctx.fillText(comp.model, 0, 0);
                        ctx.restore();
                    }

                    for (const g of spec.gates) {
                        const gState = icState?.gates?.get(g.id);
                        const outVal = gState ? gState.outVal : null;
                        const activeHigh = !this.bw && powered && outVal === 1;
                        const activeLow = !this.bw && powered && outVal === 0;

                        const dir = g.dir || 1;
                        const gx = g.gx;
                        const gy = g.gy;
                        const scale = spec.fanIn === 1 ? 0.78 : 0.88;

                        // Draw micro-traces from each input pin to the miniature gate input side
                        const numIn = g.inputs.length;
                        g.inputs.forEach((inPin, idx) => {
                            const pLoc = getDipPinLocal(inPin, pinCount);
                            const pinVal = evalData.pinValues.get(`${comp.id}:${inPin}`);
                            const offsetSpan = numIn === 1 ? 0 : numIn === 2 ? 4.5 : numIn <= 4 ? 6.8 : 8.5;
                            const targetY = gy + (numIn === 1 ? 0 : -offsetSpan + (idx / (numIn - 1)) * (offsetSpan * 2));
                            const targetX = gx - dir * 11 * scale;
                            const startY = pLoc.row === 'top' ? -halfH + 17 : halfH - 17;

                            ctx.beginPath();
                            ctx.moveTo(pLoc.x, startY);
                            const midY = (startY + targetY) / 2;
                            ctx.lineTo(pLoc.x, midY);
                            ctx.lineTo(targetX, midY);
                            ctx.lineTo(targetX, targetY);
                            ctx.strokeStyle = this.bw
                                ? '#000000'
                                : pinVal === 1
                                ? 'rgba(61, 217, 255, 0.85)'
                                : pinVal === 0
                                ? 'rgba(130, 150, 180, 0.52)'
                                : 'rgba(255, 255, 255, 0.22)';
                            ctx.lineWidth = this.bw ? 1.15 : (pinVal === 1 ? 1.5 : 1.15);
                            ctx.stroke();
                        });

                        // Draw micro-trace from miniature gate output to the output pin
                        const outLoc = getDipPinLocal(g.output, pinCount);
                        const hasBubble = g.type === 'NAND' || g.type === 'NOR' || g.type === 'XNOR' || g.type === 'NOT';
                        const outTipX = gx + dir * ((hasBubble ? 14.5 : 11.5) * scale);
                        const outEndY = outLoc.row === 'top' ? -halfH + 17 : halfH - 17;

                        ctx.beginPath();
                        ctx.moveTo(outTipX, gy);
                        ctx.lineTo(outLoc.x, gy);
                        ctx.lineTo(outLoc.x, outEndY);
                        ctx.strokeStyle = this.bw
                            ? '#000000'
                            : activeHigh
                            ? '#3dd9ff'
                            : activeLow
                            ? 'rgba(143, 160, 181, 0.65)'
                            : 'rgba(255, 255, 255, 0.25)';
                        ctx.lineWidth = this.bw ? 1.2 : (activeHigh ? 1.8 : 1.25);
                        ctx.stroke();

                        // Draw the miniature gate symbol itself
                        ctx.save();
                        ctx.translate(gx, gy);
                        if (dir < 0) ctx.scale(-1, 1);

                        drawMiniGateShape(ctx, g.type, scale);
                        ctx.fillStyle = this.bw ? '#ffffff' : (activeHigh ? 'rgba(61, 217, 255, 0.20)' : 'rgba(17, 24, 39, 0.92)');
                        ctx.fill();
                        ctx.lineWidth = 1.4;
                        ctx.strokeStyle = this.bw ? '#000000' : (activeHigh ? '#3dd9ff' : powered ? '#c5d3e8' : '#6e7d94');
                        ctx.stroke();

                        if (g.type === 'XOR' || g.type === 'XNOR') {
                            ctx.beginPath();
                            ctx.moveTo(-14.5 * scale, -10 * scale);
                            ctx.quadraticCurveTo(-9.5 * scale, 0, -14.5 * scale, 10 * scale);
                            ctx.stroke();
                        }

                        if (hasBubble) {
                            const bx = (g.type === 'NOT' ? 11.8 : 13.8) * scale;
                            ctx.beginPath();
                            ctx.arc(bx, 0, 2.3 * scale, 0, Math.PI * 2);
                            ctx.fillStyle = this.bw ? '#ffffff' : (activeHigh ? '#3dd9ff' : '#10141f');
                            ctx.fill();
                            ctx.stroke();
                        }
                        ctx.restore();
                    }

                    // Model badge on left side near notch
                    ctx.fillStyle = this.bw ? '#000000' : (powered ? '#3dd9ff' : '#d5dfed');
                    ctx.font = '700 11px "JetBrains Mono", Consolas, monospace';
                    ctx.textAlign = 'left';
                    ctx.textBaseline = 'middle';
                    ctx.fillText(comp.model, -halfW + 16, 0);
                }
            } else {
                // Opaque Black-Box Mode (for testing datasheet knowledge!)
                ctx.fillStyle = this.bw ? '#000000' : '#e8eef7';
                ctx.font = '700 18px "JetBrains Mono", Consolas, monospace';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText(spec.partNumber, 0, -6);
                ctx.fillStyle = this.bw ? '#000000' : '#8fa0b5';
                ctx.font = '600 11px "Inter", sans-serif';
                ctx.fillText(`Model ${comp.model} · ${pinCount}-Pin DIP`, 0, 14);
            }

            // Status / Fault pill on top border of IC (hidden in B&W print)
            if (!this.bw && reversePower) {
                ctx.fillStyle = 'rgba(255, 90, 82, 0.92)';
                roundedRect(ctx, -64, -8, 128, 16, 4);
                ctx.fill();
                ctx.fillStyle = '#fff';
                ctx.font = '700 9.5px "Inter", sans-serif';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText('⚠ REVERSE POWER!', 0, 0);
            }

            endUpright();
            ctx.restore();
        }

        drawBenchComponentBW(comp) {
            const ctx = this.ctx;
            ctx.save();
            ctx.translate(comp.position.x, comp.position.y);
            if (comp.rotation) {
                ctx.rotate((comp.rotation * Math.PI) / 180);
            }
            const endUpright = beginUprightText(ctx, comp.rotation);
            ctx.lineJoin = 'miter';
            ctx.miterLimit = 6;

            if (comp.kind === 'battery') {
                ctx.strokeStyle = '#000000';
                ctx.lineWidth = 2.2;
                ctx.beginPath();
                ctx.moveTo(-36, 0); ctx.lineTo(-24, 0);
                ctx.moveTo(24, 0); ctx.lineTo(36, 0);
                ctx.stroke();

                roundedRect(ctx, -24, -18, 48, 36, 4);
                ctx.fillStyle = '#ffffff';
                ctx.fill();
                ctx.lineWidth = 1.9;
                ctx.stroke();

                roundedRect(ctx, 24, -7, 4, 14, 1);
                ctx.fillStyle = '#000000';
                ctx.fill();

                ctx.fillStyle = '#000000';
                ctx.font = '700 10.5px "JetBrains Mono", monospace';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText('−', -15, -7);
                ctx.fillText('+', 15, -7);
                ctx.font = '700 10px "Inter", sans-serif';
                ctx.fillText('5V DC', -2, 8);
            } else if (comp.kind === 'switch') {
                roundedRect(ctx, -26, -18, 52, 36, 2);
                ctx.fillStyle = '#ffffff';
                ctx.fill();
                ctx.lineWidth = 1.9;
                ctx.strokeStyle = '#000000';
                ctx.stroke();

                ctx.beginPath();
                ctx.moveTo(-36, 0); ctx.lineTo(-14, 0);
                ctx.moveTo(14, 0); ctx.lineTo(36, 0);
                ctx.lineWidth = 2.2;
                ctx.stroke();

                // Neutral open schematic switch blade (no live ON/OFF state)
                ctx.beginPath();
                ctx.moveTo(-14, 0);
                ctx.lineTo(11, -11);
                ctx.lineWidth = 2.4;
                ctx.lineCap = 'round';
                ctx.stroke();

                ctx.fillStyle = '#000000';
                ctx.beginPath();
                ctx.arc(-14, 0, 2.8, 0, Math.PI * 2);
                ctx.arc(14, 0, 2.8, 0, Math.PI * 2);
                ctx.fill();

                ctx.font = '700 9.5px "Inter", sans-serif';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText(comp.label || 'SW', 0, 28);
            } else if (comp.kind === 'resistor') {
                ctx.strokeStyle = '#000000';
                ctx.lineWidth = 2.2;
                ctx.beginPath();
                ctx.moveTo(-36, 0); ctx.lineTo(-20, 0);
                ctx.moveTo(20, 0); ctx.lineTo(36, 0);
                ctx.stroke();

                roundedRect(ctx, -20, -9, 40, 18, 3);
                ctx.fillStyle = '#ffffff';
                ctx.fill();
                ctx.lineWidth = 1.8;
                ctx.stroke();

                ctx.fillStyle = '#000000';
                ctx.font = '600 9.5px "JetBrains Mono", monospace';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText(comp.label || getResistorMeta(comp.ohms).label, 0, 20);
            } else if (comp.kind === 'capacitor') {
                const cMeta = getCapacitorMeta(comp.farads);
                ctx.strokeStyle = '#000000';
                ctx.lineWidth = 2.2;
                ctx.beginPath();
                ctx.moveTo(-36, 0); ctx.lineTo(-6, 0);
                ctx.moveTo(6, 0); ctx.lineTo(36, 0);
                ctx.moveTo(-6, -15); ctx.lineTo(-6, 15);
                ctx.stroke();

                ctx.beginPath();
                if (cMeta.polarized) {
                    ctx.moveTo(8, -15);
                    ctx.quadraticCurveTo(3, 0, 8, 15);
                } else {
                    ctx.moveTo(6, -15);
                    ctx.lineTo(6, 15);
                }
                ctx.stroke();

                if (cMeta.polarized) {
                    ctx.fillStyle = '#000000';
                    ctx.font = '700 9px "JetBrains Mono", monospace';
                    ctx.textAlign = 'center';
                    ctx.textBaseline = 'middle';
                    ctx.fillText('+', -16, -9);
                }
                ctx.fillStyle = '#000000';
                ctx.font = '600 9.5px "JetBrains Mono", monospace';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText(comp.label || cMeta.label, 0, 24);
            } else if (comp.kind === 'lamp') {
                ctx.strokeStyle = '#000000';
                ctx.lineWidth = 2.2;
                ctx.beginPath();
                ctx.moveTo(-36, 0); ctx.lineTo(-18, 0);
                ctx.moveTo(18, 0); ctx.lineTo(36, 0);
                ctx.stroke();

                ctx.beginPath();
                ctx.arc(0, 0, 18, 0, Math.PI * 2);
                ctx.fillStyle = '#ffffff';
                ctx.fill();
                ctx.lineWidth = 1.9;
                ctx.stroke();

                // Classic textbook indicator cross (×) inside circle (no live lit state)
                const d = 12.2;
                ctx.beginPath();
                ctx.moveTo(-d, -d); ctx.lineTo(d, d);
                ctx.moveTo(-d, d); ctx.lineTo(d, -d);
                ctx.lineWidth = 1.5;
                ctx.stroke();

                ctx.fillStyle = '#000000';
                ctx.font = '700 9px "JetBrains Mono", monospace';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText('+', -25, -8);
                ctx.fillText('−', 25, -8);
                ctx.font = '700 9.5px "Inter", sans-serif';
                ctx.fillText(comp.label || 'LED', 0, 29);
            } else if (comp.kind === 'gnd') {
                ctx.strokeStyle = '#000000';
                ctx.lineWidth = 2.1;
                ctx.beginPath();
                ctx.moveTo(0, -18); ctx.lineTo(0, 0);
                ctx.moveTo(-14, 0); ctx.lineTo(14, 0);
                ctx.moveTo(-9, 6); ctx.lineTo(9, 6);
                ctx.moveTo(-4, 12); ctx.lineTo(4, 12);
                ctx.stroke();

                ctx.fillStyle = '#000000';
                ctx.font = '700 9px "JetBrains Mono", monospace';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText('GND', 0, 23);
            } else if (comp.kind === 'clock') {
                roundedRect(ctx, -28, -18, 56, 36, 2);
                ctx.fillStyle = '#ffffff';
                ctx.fill();
                ctx.lineWidth = 1.9;
                ctx.strokeStyle = '#000000';
                ctx.stroke();

                ctx.beginPath();
                ctx.moveTo(28, 0); ctx.lineTo(36, 0);
                ctx.lineWidth = 2.2;
                ctx.stroke();

                ctx.beginPath();
                ctx.moveTo(-18, 4); ctx.lineTo(-12, 4);
                ctx.lineTo(-12, -6); ctx.lineTo(-2, -6);
                ctx.lineTo(-2, 4); ctx.lineTo(8, 4);
                ctx.lineTo(8, -6); ctx.lineTo(16, -6);
                ctx.lineWidth = 1.8;
                ctx.stroke();

                ctx.fillStyle = '#000000';
                ctx.font = '700 9px "JetBrains Mono", monospace';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText('CLK', 0, 12);
            } else if (comp.kind === 'seg7') {
                roundedRect(ctx, -26, -64, 64, 128, 2);
                ctx.fillStyle = '#ffffff';
                ctx.fill();
                ctx.lineWidth = 1.9;
                ctx.strokeStyle = '#000000';
                ctx.stroke();

                const labels = ['A', 'B', 'C', 'D'];
                const ys = [-54, -18, 18, 54];
                ctx.font = '700 9px "JetBrains Mono", monospace';
                ctx.textAlign = 'left';
                ctx.textBaseline = 'middle';
                for (let i = 0; i < 4; i++) {
                    ctx.beginPath();
                    ctx.moveTo(-36, ys[i]); ctx.lineTo(-26, ys[i]);
                    ctx.strokeStyle = '#000000';
                    ctx.lineWidth = 2.1;
                    ctx.stroke();
                    ctx.fillStyle = '#000000';
                    ctx.fillText(labels[i], -21, ys[i]);
                }

                // Unlit neutral 7-segment wireframe outline (no live hex value)
                const segs = [
                    { x1: -2, y1: -36, x2: 20, y2: -36 },
                    { x1: 20, y1: -36, x2: 20, y2: 0 },
                    { x1: 20, y1: 0, x2: 20, y2: 36 },
                    { x1: -2, y1: 36, x2: 20, y2: 36 },
                    { x1: -2, y1: 0, x2: -2, y2: 36 },
                    { x1: -2, y1: -36, x2: -2, y2: 0 },
                    { x1: -2, y1: 0, x2: 20, y2: 0 }
                ];
                ctx.lineCap = 'round';
                ctx.strokeStyle = '#b8b8b8';
                ctx.lineWidth = 2.6;
                for (const s of segs) {
                    ctx.beginPath();
                    ctx.moveTo(s.x1, s.y1); ctx.lineTo(s.x2, s.y2);
                    ctx.stroke();
                }
            } else if (comp.kind === 'dip4') {
                roundedRect(ctx, -32, -64, 60, 128, 2);
                ctx.fillStyle = '#ffffff';
                ctx.fill();
                ctx.lineWidth = 1.9;
                ctx.strokeStyle = '#000000';
                ctx.stroke();

                const ys = [-54, -18, 18, 54];
                for (let i = 0; i < 4; i++) {
                    const y = ys[i];
                    ctx.beginPath();
                    ctx.moveTo(28, y); ctx.lineTo(36, y);
                    ctx.strokeStyle = '#000000';
                    ctx.lineWidth = 2.1;
                    ctx.stroke();

                    ctx.fillStyle = '#ffffff';
                    ctx.strokeStyle = '#000000';
                    ctx.lineWidth = 1.2;
                    ctx.fillRect(-22, y - 8, 34, 16);
                    ctx.strokeRect(-22, y - 8, 34, 16);

                    ctx.fillStyle = '#000000';
                    ctx.font = '700 8.5px "JetBrains Mono", monospace';
                    ctx.textAlign = 'left';
                    ctx.textBaseline = 'middle';
                    ctx.fillText(`B${i}`, 15, y);
                }

                ctx.fillStyle = '#000000';
                ctx.font = '700 9.5px "JetBrains Mono", monospace';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText(comp.label || 'DIP-4', -2, 76);
            } else if (comp.kind === 'probe') {
                ctx.beginPath();
                ctx.moveTo(-36, 0); ctx.lineTo(-18, 0);
                ctx.strokeStyle = '#000000';
                ctx.lineWidth = 2.2;
                ctx.stroke();

                roundedRect(ctx, -18, -16, 52, 32, 3);
                ctx.fillStyle = '#ffffff';
                ctx.fill();
                ctx.lineWidth = 1.9;
                ctx.stroke();

                ctx.fillStyle = '#000000';
                ctx.font = '700 10px "JetBrains Mono", monospace';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText(comp.label || 'PROBE', 8, 0);
            } else if (comp.kind === 'logic_state') {
                ctx.beginPath();
                ctx.moveTo(20, 0); ctx.lineTo(36, 0);
                ctx.strokeStyle = '#000000';
                ctx.lineWidth = 2.2;
                ctx.stroke();

                roundedRect(ctx, -26, -18, 46, 36, 1.5);
                ctx.fillStyle = '#ffffff';
                ctx.fill();
                ctx.lineWidth = 1.9;
                ctx.stroke();

                // Pure symbol label centered inside box — NO 0 or 1 value in B&W print!
                ctx.fillStyle = '#000000';
                ctx.font = '700 11.5px "JetBrains Mono", Consolas, monospace';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText(comp.label || 'IN', -3, 0.5, 40);
            } else if (comp.kind === 'pulser') {
                ctx.beginPath();
                ctx.moveTo(22, 0); ctx.lineTo(36, 0);
                ctx.strokeStyle = '#000000';
                ctx.lineWidth = 2.2;
                ctx.stroke();

                roundedRect(ctx, -28, -18, 50, 36, 1.5);
                ctx.fillStyle = '#ffffff';
                ctx.fill();
                ctx.lineWidth = 1.9;
                ctx.stroke();

                ctx.beginPath();
                ctx.moveTo(-15, 5); ctx.lineTo(-9, 5);
                ctx.lineTo(-9, -5); ctx.lineTo(3, -5);
                ctx.lineTo(3, 5); ctx.lineTo(9, 5);
                ctx.lineWidth = 1.8;
                ctx.stroke();

                ctx.fillStyle = '#000000';
                ctx.font = '700 9px "JetBrains Mono", monospace';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText(comp.label || 'PULSE', -3, 27);
            } else if (comp.kind === 'hex_input') {
                roundedRect(ctx, -32, -64, 60, 128, 1.5);
                ctx.fillStyle = '#ffffff';
                ctx.fill();
                ctx.lineWidth = 1.9;
                ctx.strokeStyle = '#000000';
                ctx.stroke();

                const ys = [-54, -18, 18, 54];
                ctx.font = '700 8.5px "JetBrains Mono", monospace';
                ctx.textAlign = 'right';
                ctx.textBaseline = 'middle';
                for (let i = 0; i < 4; i++) {
                    ctx.beginPath();
                    ctx.moveTo(28, ys[i]); ctx.lineTo(36, ys[i]);
                    ctx.strokeStyle = '#000000';
                    ctx.lineWidth = 2.1;
                    ctx.stroke();
                    ctx.fillStyle = '#000000';
                    ctx.fillText(`B${i}`, 24, ys[i]);
                }

                ctx.fillStyle = '#000000';
                ctx.font = '800 12px "JetBrains Mono", monospace';
                ctx.textAlign = 'center';
                ctx.fillText('HEX', -8, -4);
                ctx.font = '700 8.5px "JetBrains Mono", monospace';
                ctx.fillText('0–F', -8, 12);
                ctx.font = '700 9px "JetBrains Mono", monospace';
                ctx.fillText(comp.label || 'HEX', -2, 76);
            } else if (comp.kind === 'logic_bar') {
                roundedRect(ctx, -28, -82, 64, 164, 1.5);
                ctx.fillStyle = '#ffffff';
                ctx.fill();
                ctx.lineWidth = 1.9;
                ctx.strokeStyle = '#000000';
                ctx.stroke();

                const ys = [-72, -54, -36, -18, 0, 18, 36, 54];
                for (let i = 0; i < 8; i++) {
                    const py = ys[i];
                    ctx.beginPath();
                    ctx.moveTo(-36, py); ctx.lineTo(-28, py);
                    ctx.strokeStyle = '#000000';
                    ctx.lineWidth = 2.1;
                    ctx.stroke();

                    ctx.fillStyle = '#000000';
                    ctx.font = '700 8px "JetBrains Mono", monospace';
                    ctx.textAlign = 'left';
                    ctx.textBaseline = 'middle';
                    ctx.fillText(`D${i}`, -24, py);

                    // Clean unlit LED bar cell (no live 0/1/Z value)
                    ctx.fillStyle = '#ffffff';
                    ctx.strokeStyle = '#000000';
                    ctx.lineWidth = 1.1;
                    ctx.fillRect(-8, py - 5.5, 38, 11);
                    ctx.strokeRect(-8, py - 5.5, 38, 11);
                }

                ctx.fillStyle = '#000000';
                ctx.font = '700 9px "JetBrains Mono", monospace';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText(comp.label || '8-BIT BUS', 4, 92);
            } else if (comp.kind === 'pushbutton') {
                ctx.strokeStyle = '#000000';
                ctx.lineWidth = 2.1;
                ctx.beginPath();
                ctx.moveTo(-36, 0); ctx.lineTo(-14, 0);
                ctx.moveTo(14, 0); ctx.lineTo(36, 0);
                ctx.stroke();

                roundedRect(ctx, -24, -18, 48, 36, 2);
                ctx.fillStyle = '#ffffff';
                ctx.fill();
                ctx.lineWidth = 1.8;
                ctx.stroke();

                // Classic IEC normally-open momentary push button bridge symbol
                ctx.beginPath();
                ctx.moveTo(-14, -6); ctx.lineTo(14, -6);
                ctx.moveTo(0, -6); ctx.lineTo(0, -14);
                ctx.moveTo(-6, -14); ctx.lineTo(6, -14);
                ctx.lineWidth = 2.0;
                ctx.stroke();

                ctx.fillStyle = '#000000';
                ctx.beginPath();
                ctx.arc(-14, 0, 2.6, 0, Math.PI * 2);
                ctx.arc(14, 0, 2.6, 0, Math.PI * 2);
                ctx.fill();

                ctx.font = '700 9px "Inter", sans-serif';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText(comp.label || 'BTN', 0, 28);
            } else if (comp.kind === 'spdt') {
                roundedRect(ctx, -24, -24, 48, 48, 2);
                ctx.fillStyle = '#ffffff';
                ctx.fill();
                ctx.lineWidth = 1.8;
                ctx.strokeStyle = '#000000';
                ctx.stroke();

                ctx.beginPath();
                ctx.moveTo(-36, 0); ctx.lineTo(-14, 0);
                ctx.moveTo(14, -18); ctx.lineTo(36, -18);
                ctx.moveTo(14, 18); ctx.lineTo(36, 18);
                ctx.lineWidth = 2.1;
                ctx.stroke();

                // Neutral schematic SPDT blade
                ctx.beginPath();
                ctx.moveTo(-14, 0); ctx.lineTo(14, -15);
                ctx.lineWidth = 2.3;
                ctx.stroke();

                ctx.fillStyle = '#000000';
                for (const [cx, cy] of [[-14, 0], [14, -18], [14, 18]]) {
                    ctx.beginPath();
                    ctx.arc(cx, cy, 2.6, 0, Math.PI * 2);
                    ctx.fill();
                }

                ctx.font = '700 9px "Inter", sans-serif';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText(comp.label || 'SPDT', 0, 34);
            } else if (comp.kind === 'vcc') {
                ctx.strokeStyle = '#000000';
                ctx.lineWidth = 2.1;
                ctx.beginPath();
                ctx.moveTo(0, 18); ctx.lineTo(0, -4);
                ctx.moveTo(-12, -4); ctx.lineTo(12, -4);
                ctx.stroke();

                ctx.fillStyle = '#000000';
                ctx.font = '800 10px "JetBrains Mono", monospace';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText(comp.label || '+5V', 0, -14);
            } else if (comp.kind === 'buzzer') {
                ctx.strokeStyle = '#000000';
                ctx.lineWidth = 2.1;
                ctx.beginPath();
                ctx.moveTo(-36, 0); ctx.lineTo(-18, 0);
                ctx.moveTo(18, 0); ctx.lineTo(36, 0);
                ctx.stroke();

                ctx.beginPath();
                ctx.arc(0, 0, 18, 0, Math.PI * 2);
                ctx.fillStyle = '#ffffff';
                ctx.fill();
                ctx.lineWidth = 1.9;
                ctx.stroke();

                ctx.beginPath();
                ctx.arc(0, 0, 9, 0, Math.PI * 2);
                ctx.lineWidth = 1.2;
                ctx.stroke();

                ctx.fillStyle = '#000000';
                ctx.font = '700 9px "JetBrains Mono", monospace';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText('+', -25, -8);
                ctx.fillText('−', 25, -8);
                ctx.font = '700 9px "Inter", sans-serif';
                ctx.fillText(comp.label || 'BUZZER', 0, 29);
            } else if (comp.kind === 'traffic_led') {
                roundedRect(ctx, -22, -56, 44, 112, 3);
                ctx.fillStyle = '#ffffff';
                ctx.fill();
                ctx.lineWidth = 1.9;
                ctx.strokeStyle = '#000000';
                ctx.stroke();

                const lenses = [
                    { y: -36, lbl: 'R' },
                    { y: 0, lbl: 'Y' },
                    { y: 36, lbl: 'G' }
                ];
                ctx.lineWidth = 2.0;
                ctx.beginPath();
                ctx.moveTo(0, 56); ctx.lineTo(0, 72);
                ctx.stroke();

                for (const l of lenses) {
                    ctx.beginPath();
                    ctx.moveTo(-36, l.y); ctx.lineTo(-22, l.y);
                    ctx.stroke();

                    ctx.beginPath();
                    ctx.arc(2, l.y, 12, 0, Math.PI * 2);
                    ctx.fillStyle = '#ffffff';
                    ctx.fill();
                    ctx.lineWidth = 1.5;
                    ctx.stroke();

                    ctx.fillStyle = '#000000';
                    ctx.font = '700 8.5px "JetBrains Mono", monospace';
                    ctx.textAlign = 'center';
                    ctx.textBaseline = 'middle';
                    ctx.fillText(l.lbl, 2, l.y + 0.5);
                }

                ctx.fillStyle = '#000000';
                ctx.font = '700 8.5px "Inter", sans-serif';
                ctx.textAlign = 'center';
                ctx.fillText(comp.label || 'SIGNAL', 0, -66);
            }

            endUpright();
            ctx.restore();
        }

        drawBenchComponent(comp, evalData, isSelected) {
            if (this.bw) {
                this.drawBenchComponentBW(comp);
                return;
            }
            const ctx = this.ctx;
            ctx.save();
            ctx.translate(comp.position.x, comp.position.y);
            if (comp.rotation) {
                ctx.rotate((comp.rotation * Math.PI) / 180);
            }
            const endUpright = beginUprightText(ctx, comp.rotation);

            if (comp.kind === 'battery') {
                // Leads to -36 and +36
                ctx.strokeStyle = '#7d92b0';
                ctx.lineWidth = 3;
                ctx.beginPath();
                ctx.moveTo(-36, 0);
                ctx.lineTo(-24, 0);
                ctx.stroke();

                ctx.strokeStyle = '#ff6b6b';
                ctx.beginPath();
                ctx.moveTo(24, 0);
                ctx.lineTo(36, 0);
                ctx.stroke();

                // Battery body: dark slate negative side + copper/amber positive cap
                roundedRect(ctx, -24, -18, 48, 36, 6);
                ctx.fillStyle = '#121722';
                ctx.fill();

                ctx.save();
                ctx.beginPath();
                ctx.rect(6, -18, 18, 36);
                ctx.clip();
                roundedRect(ctx, -24, -18, 48, 36, 6);
                ctx.fillStyle = 'rgba(255, 107, 107, 0.28)';
                ctx.fill();
                ctx.restore();

                ctx.lineWidth = isSelected ? 2.4 : 1.6;
                ctx.strokeStyle = isSelected ? COLORS.selected : '#b9c6da';
                roundedRect(ctx, -24, -18, 48, 36, 6);
                ctx.stroke();

                // Positive nub
                roundedRect(ctx, 24, -7, 4, 14, 2);
                ctx.fillStyle = '#ff6b6b';
                ctx.fill();

                // Labels
                ctx.font = '700 10.5px "JetBrains Mono", monospace';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillStyle = '#9db2ce';
                ctx.fillText('−', -15, -7);
                ctx.fillStyle = '#ff8080';
                ctx.fillText('+', 15, -7);
                ctx.fillStyle = '#f4f7fb';
                ctx.font = '700 10px "Inter", sans-serif';
                ctx.fillText('5V DC', -2, 8);
            } else if (comp.kind === 'switch') {
                const outVal = evalData.pinValues.get(`${comp.id}:out`);
                roundedRect(ctx, -26, -18, 52, 36, 2);
                ctx.fillStyle = comp.closed ? (isLightTheme() ? 'rgba(2, 132, 199, 0.14)' : 'rgba(61, 217, 255, 0.12)') : COLORS.compFill;
                ctx.fill();
                ctx.lineWidth = isSelected ? 2.4 : 1.7;
                ctx.strokeStyle = isSelected ? COLORS.selected : comp.closed ? COLORS.cyan : COLORS.compStroke;
                ctx.stroke();

                // Leads
                ctx.beginPath();
                ctx.moveTo(-36, 0);
                ctx.lineTo(-14, 0);
                ctx.moveTo(14, 0);
                ctx.lineTo(36, 0);
                ctx.strokeStyle = outVal === 1 ? COLORS.cyan : COLORS.wire0;
                ctx.lineWidth = 2.4;
                ctx.stroke();

                // Switch blade
                ctx.beginPath();
                ctx.moveTo(-14, 0);
                if (comp.closed) {
                    ctx.lineTo(14, 0);
                } else {
                    ctx.lineTo(11, -11);
                }
                ctx.strokeStyle = comp.closed ? COLORS.cyan : COLORS.amber;
                ctx.lineWidth = 3;
                ctx.lineCap = 'round';
                ctx.stroke();

                // Contact terminals
                ctx.fillStyle = COLORS.text;
                ctx.beginPath();
                ctx.arc(-14, 0, 3, 0, Math.PI * 2);
                ctx.arc(14, 0, 3, 0, Math.PI * 2);
                ctx.fill();

                // Label below
                ctx.fillStyle = comp.closed ? COLORS.cyan : COLORS.muted;
                ctx.font = '700 9.5px "Inter", sans-serif';
                ctx.textAlign = 'center';
                ctx.fillText(`${comp.label || 'SW'}: ${comp.closed ? 'ON (1)' : 'OFF (0)'}`, 0, 28);
            } else if (comp.kind === 'resistor') {
                const valA = evalData.pinValues.get(`${comp.id}:a`);
                const valB = evalData.pinValues.get(`${comp.id}:b`);
                const rMeta = getResistorMeta(comp.ohms);
                // Leads (colored independently per terminal so pull-ups/pull-downs show live side state)
                ctx.lineWidth = 2.4;
                ctx.beginPath();
                ctx.moveTo(-36, 0);
                ctx.lineTo(-20, 0);
                ctx.strokeStyle = valA === 1 ? '#3dd9ff' : valA === 0 ? '#64748b' : '#9fb0c7';
                ctx.stroke();

                ctx.beginPath();
                ctx.moveTo(20, 0);
                ctx.lineTo(36, 0);
                ctx.strokeStyle = valB === 1 ? '#3dd9ff' : valB === 0 ? '#64748b' : '#9fb0c7';
                ctx.stroke();

                // Axial resistor body
                roundedRect(ctx, -20, -9, 40, 18, 5);
                ctx.fillStyle = '#2a241b';
                ctx.fill();
                ctx.lineWidth = isSelected ? 2.3 : 1.5;
                ctx.strokeStyle = isSelected ? COLORS.selected : '#d1b894';
                ctx.stroke();

                // Authentic 4-band EIA color code for selected resistance
                const bandXs = [-11, -4, 3, 11];
                for (let bi = 0; bi < 4; bi++) {
                    ctx.fillStyle = rMeta.bands[bi];
                    ctx.fillRect(bandXs[bi], -8, 3, 16);
                }

                ctx.fillStyle = COLORS.muted;
                ctx.font = '600 9.5px "JetBrains Mono", monospace';
                ctx.textAlign = 'center';
                ctx.fillText(comp.label || rMeta.label, 0, 20);
            } else if (comp.kind === 'capacitor') {
                const valA = evalData.pinValues.get(`${comp.id}:a`);
                const valB = evalData.pinValues.get(`${comp.id}:b`);
                const cMeta = getCapacitorMeta(comp.farads);
                const charged = valA !== null && valB !== null && valA !== valB;

                // Leads colored independently per plate
                ctx.lineWidth = 2.4;
                ctx.beginPath();
                ctx.moveTo(-36, 0); ctx.lineTo(-6, 0);
                ctx.strokeStyle = valA === 1 ? '#3dd9ff' : valA === 0 ? '#64748b' : '#9fb0c7';
                ctx.stroke();

                ctx.beginPath();
                ctx.moveTo(6, 0); ctx.lineTo(36, 0);
                ctx.strokeStyle = valB === 1 ? '#3dd9ff' : valB === 0 ? '#64748b' : '#9fb0c7';
                ctx.stroke();

                // Subtle dielectric field glow when holding 5V across plates
                if (charged) {
                    ctx.fillStyle = 'rgba(61, 217, 255, 0.18)';
                    ctx.fillRect(-5, -13, 10, 26);
                }

                // Parallel plates (curved cathode plate for electrolytic >= 10µF)
                ctx.strokeStyle = isSelected ? COLORS.selected : (cMeta.polarized ? '#60a5fa' : '#f59e0b');
                ctx.lineWidth = 3;
                ctx.beginPath();
                ctx.moveTo(-6, -15); ctx.lineTo(-6, 15);
                ctx.stroke();

                ctx.beginPath();
                if (cMeta.polarized) {
                    ctx.moveTo(8, -15);
                    ctx.quadraticCurveTo(3, 0, 8, 15);
                } else {
                    ctx.moveTo(6, -15);
                    ctx.lineTo(6, 15);
                }
                ctx.stroke();

                if (cMeta.polarized) {
                    ctx.fillStyle = '#ff6b6b';
                    ctx.font = '700 9px "JetBrains Mono", monospace';
                    ctx.textAlign = 'center';
                    ctx.textBaseline = 'middle';
                    ctx.fillText('+', -16, -9);
                }

                ctx.fillStyle = charged ? COLORS.cyan : COLORS.muted;
                ctx.font = '600 9.5px "JetBrains Mono", monospace';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText(comp.label || cMeta.label, 0, 24);
            } else if (comp.kind === 'lamp') {
                const lState = evalData.lampStates.get(comp.id);
                const lit = Boolean(lState && lState.lit);
                const lampColor = COLORS[comp.color] || COLORS.emerald;

                // Leads (-36 Anode, +36 Cathode)
                ctx.beginPath();
                ctx.moveTo(-36, 0);
                ctx.lineTo(-18, 0);
                ctx.strokeStyle = lit ? lampColor : lState?.anodeVal === 1 ? COLORS.wire1 : '#8fa0b5';
                ctx.lineWidth = 2.4;
                ctx.stroke();

                ctx.beginPath();
                ctx.moveTo(18, 0);
                ctx.lineTo(36, 0);
                ctx.strokeStyle = lit ? lampColor : lState?.reason === 'open_cathode' ? '#f6b944' : lState?.cathodeVal === 0 ? COLORS.wire0 : '#8fa0b5';
                ctx.lineWidth = 2.4;
                ctx.stroke();

                // Outer radial glow when ON
                if (lit) {
                    const grad = ctx.createRadialGradient(0, 0, 4, 0, 0, 34);
                    grad.addColorStop(0, lampColor);
                    grad.addColorStop(0.45, lampColor + '55');
                    grad.addColorStop(1, 'rgba(0,0,0,0)');
                    ctx.fillStyle = grad;
                    ctx.beginPath();
                    ctx.arc(0, 0, 34, 0, Math.PI * 2);
                    ctx.fill();
                }

                // Lamp housing & lens
                ctx.beginPath();
                ctx.arc(0, 0, 18, 0, Math.PI * 2);
                ctx.fillStyle = lit ? lampColor : '#121722';
                ctx.fill();
                ctx.lineWidth = isSelected ? 2.5 : 1.8;
                ctx.strokeStyle = isSelected ? COLORS.selected : lit ? '#ffffff' : lState?.reason === 'open_cathode' ? '#f6b944' : '#9fb0c7';
                ctx.stroke();

                // Filament / LED inner dome reflection
                ctx.beginPath();
                ctx.arc(-5, -5, 5, 0, Math.PI * 2);
                ctx.fillStyle = lit ? 'rgba(255, 255, 255, 0.65)' : 'rgba(255, 255, 255, 0.08)';
                ctx.fill();

                // Polarity markers (+ / -)
                ctx.font = '700 9px "JetBrains Mono", monospace';
                ctx.textAlign = 'center';
                ctx.fillStyle = '#ff9c95';
                ctx.fillText('+', -25, -8);
                ctx.fillStyle = lState?.reason === 'open_cathode' ? '#f6b944' : '#9db2ce';
                ctx.fillText('−', 25, -8);

                let statusLabel = 'OFF';
                let statusColor = COLORS.muted;
                if (lit) {
                    statusLabel = 'ON';
                    statusColor = COLORS.text;
                } else if (lState?.reason === 'open_cathode') {
                    statusLabel = 'NO GND';
                    statusColor = COLORS.amber;
                } else if (lState?.reason === 'open_anode') {
                    statusLabel = 'OPEN +';
                    statusColor = COLORS.amber;
                } else if (lState?.reason === 'reverse_bias') {
                    statusLabel = 'REV POL';
                    statusColor = COLORS.red;
                } else if (lState?.reason === 'no_diff_high') {
                    statusLabel = 'NO DIFF';
                    statusColor = COLORS.muted;
                }

                ctx.fillStyle = statusColor;
                ctx.font = '700 9.5px "Inter", sans-serif';
                ctx.fillText(`${comp.label || 'LED'}: ${statusLabel}`, 0, 29);
            } else if (comp.kind === 'gnd') {
                ctx.strokeStyle = isSelected ? COLORS.selected : COLORS.gnd;
                ctx.lineWidth = 2.2;
                ctx.beginPath();
                ctx.moveTo(0, -18);
                ctx.lineTo(0, 0);
                ctx.moveTo(-14, 0);
                ctx.lineTo(14, 0);
                ctx.moveTo(-9, 6);
                ctx.lineTo(9, 6);
                ctx.moveTo(-4, 12);
                ctx.lineTo(4, 12);
                ctx.stroke();

                ctx.fillStyle = COLORS.muted;
                ctx.font = '700 9px "JetBrains Mono", monospace';
                ctx.textAlign = 'center';
                ctx.fillText('GND', 0, 23);
            } else if (comp.kind === 'clock') {
                const isHigh = comp.value === 1;
                roundedRect(ctx, -28, -18, 56, 36, 2);
                ctx.fillStyle = isHigh ? (isLightTheme() ? 'rgba(2, 132, 199, 0.14)' : 'rgba(61, 217, 255, 0.16)') : COLORS.compFill;
                ctx.fill();
                ctx.lineWidth = isSelected ? 2.4 : 1.7;
                ctx.strokeStyle = isSelected ? COLORS.selected : isHigh ? COLORS.cyan : COLORS.compStroke;
                ctx.stroke();

                // Lead to +36
                ctx.beginPath();
                ctx.moveTo(28, 0);
                ctx.lineTo(36, 0);
                ctx.strokeStyle = isHigh ? COLORS.cyan : COLORS.wire0;
                ctx.lineWidth = 2.4;
                ctx.stroke();

                // Square wave icon
                ctx.beginPath();
                ctx.moveTo(-18, 4);
                ctx.lineTo(-12, 4);
                ctx.lineTo(-12, -6);
                ctx.lineTo(-2, -6);
                ctx.lineTo(-2, 4);
                ctx.lineTo(8, 4);
                ctx.lineTo(8, -6);
                ctx.lineTo(16, -6);
                ctx.strokeStyle = isHigh ? COLORS.cyan : COLORS.text;
                ctx.lineWidth = 1.8;
                ctx.stroke();

                ctx.fillStyle = isHigh ? COLORS.cyan : COLORS.muted;
                ctx.font = '700 9px "JetBrains Mono", monospace';
                ctx.textAlign = 'center';
                ctx.fillText(`CLK:${comp.value}`, 0, 12);
            } else if (comp.kind === 'seg7') {
                const segState = evalData.segStates.get(comp.id);
                const val = segState ? segState.value : null;

                roundedRect(ctx, -26, -64, 64, 128, 2);
                ctx.fillStyle = '#0c0f17';
                ctx.fill();
                ctx.lineWidth = isSelected ? 2.4 : 1.7;
                ctx.strokeStyle = isSelected ? COLORS.selected : '#9fb0c7';
                ctx.stroke();

                // Input leads & labels A, B, C, D
                const labels = ['A', 'B', 'C', 'D'];
                const ys = [-54, -18, 18, 54];
                ctx.font = '700 9px "JetBrains Mono", monospace';
                ctx.textAlign = 'left';
                ctx.textBaseline = 'middle';
                for (let i = 0; i < 4; i++) {
                    const bVal = segState?.bits?.[i];
                    ctx.beginPath();
                    ctx.moveTo(-36, ys[i]);
                    ctx.lineTo(-26, ys[i]);
                    ctx.strokeStyle = bVal === 1 ? '#3dd9ff' : '#7d92b0';
                    ctx.lineWidth = 2.2;
                    ctx.stroke();
                    ctx.fillStyle = bVal === 1 ? '#3dd9ff' : '#96a5ba';
                    ctx.fillText(labels[i], -21, ys[i]);
                }

                // 7-segment bars centered at x = 10, y = 0
                const MASKS = [
                    0b0111111, // 0
                    0b0000110, // 1
                    0b1011011, // 2
                    0b1001111, // 3
                    0b1100110, // 4
                    0b1101101, // 5
                    0b1111101, // 6
                    0b0000111, // 7
                    0b1111111, // 8
                    0b1101111, // 9
                    0b1110111, // A
                    0b1111100, // b
                    0b0111001, // C
                    0b1011110, // d
                    0b1111001, // E
                    0b1110001  // F
                ];
                const mask = val !== null ? MASKS[val & 0x0f] : 0;
                const segs = [
                    { bit: 0, x1: -2, y1: -36, x2: 20, y2: -36 }, // a (top)
                    { bit: 1, x1: 20, y1: -36, x2: 20, y2: 0 },   // b (top-right)
                    { bit: 2, x1: 20, y1: 0, x2: 20, y2: 36 },    // c (bot-right)
                    { bit: 3, x1: -2, y1: 36, x2: 20, y2: 36 },   // d (bottom)
                    { bit: 4, x1: -2, y1: 0, x2: -2, y2: 36 },    // e (bot-left)
                    { bit: 5, x1: -2, y1: -36, x2: -2, y2: 0 },   // f (top-left)
                    { bit: 6, x1: -2, y1: 0, x2: 20, y2: 0 }      // g (middle)
                ];
                ctx.lineCap = 'round';
                for (const s of segs) {
                    const on = Boolean(mask & (1 << s.bit));
                    ctx.beginPath();
                    ctx.moveTo(s.x1, s.y1);
                    ctx.lineTo(s.x2, s.y2);
                    ctx.strokeStyle = on ? '#3dd9ff' : 'rgba(255,255,255,0.08)';
                    ctx.lineWidth = on ? 4.2 : 3;
                    ctx.stroke();
                }
            } else if (comp.kind === 'dip4') {
                const bits = Array.isArray(comp.bits) && comp.bits.length === 4 ? comp.bits : [0, 0, 0, 0];
                const hexVal = (bits[0] ? 1 : 0) | (bits[1] ? 2 : 0) | (bits[2] ? 4 : 0) | (bits[3] ? 8 : 0);

                roundedRect(ctx, -32, -64, 60, 128, 7);
                ctx.fillStyle = '#151c2c';
                ctx.fill();
                ctx.lineWidth = isSelected ? 2.4 : 1.7;
                ctx.strokeStyle = isSelected ? COLORS.selected : '#9fb0c7';
                ctx.stroke();

                const ys = [-54, -18, 18, 54];
                for (let i = 0; i < 4; i++) {
                    const on = Boolean(bits[i]);
                    const y = ys[i];
                    // Output lead to +36
                    ctx.beginPath();
                    ctx.moveTo(28, y);
                    ctx.lineTo(36, y);
                    ctx.strokeStyle = on ? '#3dd9ff' : '#7d92b0';
                    ctx.lineWidth = 2.4;
                    ctx.stroke();

                    // Slide rocker track
                    roundedRect(ctx, -22, y - 9, 36, 18, 4);
                    ctx.fillStyle = on ? 'rgba(61, 217, 255, 0.20)' : '#0b0e17';
                    ctx.fill();
                    ctx.strokeStyle = on ? '#3dd9ff' : '#59677f';
                    ctx.lineWidth = 1.2;
                    ctx.stroke();

                    // Rocker thumb
                    roundedRect(ctx, on ? -2 : -20, y - 7, 14, 14, 3);
                    ctx.fillStyle = on ? '#3dd9ff' : '#8fa0b5';
                    ctx.fill();

                    // Bit label
                    ctx.fillStyle = on ? '#e8eef7' : '#8fa0b5';
                    ctx.font = '700 8.5px "JetBrains Mono", monospace';
                    ctx.textAlign = 'left';
                    ctx.textBaseline = 'middle';
                    ctx.fillText(`B${i}`, 17, y);
                }

                ctx.fillStyle = '#3dd9ff';
                ctx.font = '700 9.5px "JetBrains Mono", monospace';
                ctx.textAlign = 'center';
                ctx.fillText(`${comp.label || 'DIP-4'} (${hexVal})`, -2, 76);
            } else if (comp.kind === 'probe') {
                const pst = evalData.probeStates ? evalData.probeStates.get(comp.id) : null;
                const val = pst ? pst.val : null;
                const conflict = pst ? pst.conflict : false;

                // Probe needle lead from -36 to -18
                ctx.beginPath();
                ctx.moveTo(-36, 0);
                ctx.lineTo(-18, 0);
                ctx.strokeStyle = conflict ? '#ff5a52' : val === 1 ? '#3dd9ff' : val === 0 ? '#37e0a1' : '#f6b944';
                ctx.lineWidth = 2.8;
                ctx.stroke();

                roundedRect(ctx, -18, -16, 52, 32, 7);
                ctx.fillStyle = '#0e1422';
                ctx.fill();
                ctx.lineWidth = isSelected ? 2.4 : 1.7;
                ctx.strokeStyle = isSelected
                    ? COLORS.selected
                    : conflict
                    ? '#ff5a52'
                    : val === 1
                    ? '#3dd9ff'
                    : val === 0
                    ? '#37e0a1'
                    : '#f6b944';
                ctx.stroke();

                ctx.font = '800 10px "JetBrains Mono", monospace';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillStyle = conflict ? '#ff5a52' : val === 1 ? '#3dd9ff' : val === 0 ? '#37e0a1' : '#f6b944';
                ctx.fillText(conflict ? 'SHORT' : val === 1 ? 'HI 5V' : val === 0 ? 'LO 0V' : 'Hi-Z', 8, 0);
            } else if (comp.kind === 'logic_state') {
                // Proteus-style LOGICSTATE sharp clickable 0/1 tile
                const isHigh = comp.value === 1;
                const light = isLightTheme();
                // Output lead to +36
                ctx.beginPath();
                ctx.moveTo(20, 0);
                ctx.lineTo(36, 0);
                ctx.strokeStyle = isHigh ? COLORS.cyan : COLORS.wire0;
                ctx.lineWidth = 2.6;
                ctx.stroke();

                // Sharp 44x36 Proteus tile
                roundedRect(ctx, -26, -18, 46, 36, 1.5);
                ctx.fillStyle = isHigh
                    ? (light ? 'rgba(2, 132, 199, 0.14)' : 'rgba(61, 217, 255, 0.18)')
                    : COLORS.compFill;
                ctx.fill();
                ctx.lineWidth = isSelected ? 2.4 : 1.9;
                ctx.strokeStyle = isSelected ? COLORS.selected : isHigh ? COLORS.cyan : COLORS.compStroke;
                ctx.stroke();

                // Left accent indicator bar
                ctx.fillStyle = isHigh ? COLORS.cyan : COLORS.wire0;
                ctx.fillRect(-25, -17, 4, 34);

                // Large bold 0 / 1 digit
                ctx.font = '800 20px "JetBrains Mono", Consolas, monospace';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillStyle = isHigh ? COLORS.cyan : COLORS.muted;
                ctx.fillText(isHigh ? '1' : '0', -1, 1);

                // Label below
                ctx.fillStyle = isHigh ? COLORS.cyan : COLORS.muted;
                ctx.font = '700 9px "JetBrains Mono", monospace';
                ctx.fillText(comp.label || 'IN', -3, 27);
            } else if (comp.kind === 'pulser') {
                // Proteus-style Debounced Logic Pulser (single-edge 0->1->0)
                const isHigh = comp.value === 1;
                const light = isLightTheme();
                ctx.beginPath();
                ctx.moveTo(22, 0);
                ctx.lineTo(36, 0);
                ctx.strokeStyle = isHigh ? COLORS.amber : COLORS.wire0;
                ctx.lineWidth = 2.6;
                ctx.stroke();

                roundedRect(ctx, -28, -18, 50, 36, 1.5);
                ctx.fillStyle = isHigh
                    ? (light ? 'rgba(217, 119, 6, 0.18)' : 'rgba(246, 185, 68, 0.24)')
                    : COLORS.compFill;
                ctx.fill();
                ctx.lineWidth = isSelected ? 2.4 : 1.9;
                ctx.strokeStyle = isSelected ? COLORS.selected : isHigh ? COLORS.amber : COLORS.compStroke;
                ctx.stroke();

                // Tactile push button cap + single rising/falling pulse glyph
                roundedRect(ctx, -22, -12, 38, 24, 1.5);
                ctx.fillStyle = isHigh ? COLORS.amber : (light ? '#e2e8f0' : '#1b2436');
                ctx.fill();

                ctx.beginPath();
                ctx.moveTo(-15, 5);
                ctx.lineTo(-9, 5);
                ctx.lineTo(-9, -5);
                ctx.lineTo(3, -5);
                ctx.lineTo(3, 5);
                ctx.lineTo(9, 5);
                ctx.strokeStyle = isHigh ? '#06070b' : COLORS.cyan;
                ctx.lineWidth = 2.0;
                ctx.stroke();

                ctx.fillStyle = isHigh ? COLORS.amber : COLORS.muted;
                ctx.font = '700 9px "JetBrains Mono", monospace';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText(comp.label || 'PULSE', -3, 27);
            } else if (comp.kind === 'hex_input') {
                // Proteus-style 4-Bit Hex Thumbwheel Keypad (0–F)
                const hv = Number.isFinite(comp.value) ? (comp.value & 0x0F) : 0;
                const hexChar = hv.toString(16).toUpperCase();
                const light = isLightTheme();

                roundedRect(ctx, -32, -64, 60, 128, 1.5);
                ctx.fillStyle = COLORS.compFillAlt;
                ctx.fill();
                ctx.lineWidth = isSelected ? 2.4 : 1.8;
                ctx.strokeStyle = isSelected ? COLORS.selected : COLORS.compStroke;
                ctx.stroke();

                // Output leads B0..B3 to +36
                const ys = [-54, -18, 18, 54];
                for (let i = 0; i < 4; i++) {
                    const bit = (hv >> i) & 1;
                    ctx.beginPath();
                    ctx.moveTo(28, ys[i]);
                    ctx.lineTo(36, ys[i]);
                    ctx.strokeStyle = bit ? COLORS.cyan : COLORS.wire0;
                    ctx.lineWidth = 2.4;
                    ctx.stroke();
                }

                // Top '+' button bar
                ctx.fillStyle = light ? '#dbeafe' : 'rgba(61, 217, 255, 0.14)';
                ctx.fillRect(-27, -59, 50, 22);
                ctx.strokeStyle = COLORS.cyan;
                ctx.lineWidth = 1.1;
                ctx.strokeRect(-27, -59, 50, 22);
                ctx.fillStyle = COLORS.cyan;
                ctx.font = '800 14px "JetBrains Mono", monospace';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText('+', -2, -48);

                // Center Hex Readout Window
                ctx.fillStyle = light ? '#0f172a' : '#080c14';
                ctx.fillRect(-27, -31, 50, 62);
                ctx.strokeStyle = COLORS.compStroke;
                ctx.lineWidth = 1;
                ctx.strokeRect(-27, -31, 50, 62);

                ctx.fillStyle = '#3dd9ff';
                ctx.font = '800 28px "JetBrains Mono", Consolas, monospace';
                ctx.fillText(hexChar, -2, -5);

                // 4 mini binary bit indicators inside window
                const binStr = hv.toString(2).padStart(4, '0');
                ctx.font = '700 9.5px "JetBrains Mono", monospace';
                ctx.fillStyle = '#37e0a1';
                ctx.fillText(binStr, -2, 20);

                // Bottom '-' button bar
                ctx.fillStyle = light ? '#e2e8f0' : 'rgba(148, 163, 184, 0.12)';
                ctx.fillRect(-27, 37, 50, 22);
                ctx.strokeStyle = COLORS.compStroke;
                ctx.lineWidth = 1.1;
                ctx.strokeRect(-27, 37, 50, 22);
                ctx.fillStyle = COLORS.text;
                ctx.font = '800 15px "JetBrains Mono", monospace';
                ctx.fillText('−', -2, 48);

                // Label below
                ctx.fillStyle = COLORS.cyan;
                ctx.font = '700 9px "JetBrains Mono", monospace';
                ctx.fillText(`${comp.label || 'HEX'} (0x${hexChar})`, -2, 76);
            } else if (comp.kind === 'logic_bar') {
                // Proteus-style 8-Bit Digital Bus LED Bar Monitor
                const bst = evalData.barStates ? evalData.barStates.get(comp.id) : null;
                const bits = bst ? bst.bits : [null, null, null, null, null, null, null, null];
                const byteVal = bst ? bst.byte : 0;
                const light = isLightTheme();

                roundedRect(ctx, -28, -82, 64, 164, 1.5);
                ctx.fillStyle = light ? '#111827' : '#0b0f19';
                ctx.fill();
                ctx.lineWidth = isSelected ? 2.4 : 1.8;
                ctx.strokeStyle = isSelected ? COLORS.selected : COLORS.compStroke;
                ctx.stroke();

                const ys = [-72, -54, -36, -18, 0, 18, 36, 54];
                for (let i = 0; i < 8; i++) {
                    const v = bits[i];
                    const py = ys[i];
                    // Input lead from -36 to -28
                    ctx.beginPath();
                    ctx.moveTo(-36, py);
                    ctx.lineTo(-28, py);
                    ctx.strokeStyle = v === 1 ? '#3dd9ff' : v === 0 ? '#64748b' : '#475569';
                    ctx.lineWidth = 2.2;
                    ctx.stroke();

                    // Bit index label
                    ctx.fillStyle = v === 1 ? '#3dd9ff' : '#94a3b8';
                    ctx.font = '700 8px "JetBrains Mono", monospace';
                    ctx.textAlign = 'left';
                    ctx.textBaseline = 'middle';
                    ctx.fillText(`D${i}`, -24, py);

                    // Rectangular LED bar segment
                    ctx.fillStyle = v === 1
                        ? '#37e0a1'
                        : v === 0
                        ? '#1e293b'
                        : 'rgba(246, 185, 68, 0.25)';
                    ctx.fillRect(-8, py - 5.5, 38, 11);
                    ctx.strokeStyle = v === 1 ? '#a7f3d0' : '#334155';
                    ctx.lineWidth = 1;
                    ctx.strokeRect(-8, py - 5.5, 38, 11);

                    // Bit value inside bar
                    ctx.fillStyle = v === 1 ? '#052e16' : v === 0 ? '#64748b' : '#f6b944';
                    ctx.font = '800 8.5px "JetBrains Mono", monospace';
                    ctx.textAlign = 'center';
                    ctx.fillText(v === 1 ? '1' : v === 0 ? '0' : 'Z', 11, py + 0.5);
                }

                // Bottom Hex Bus Readout
                ctx.fillStyle = '#3dd9ff';
                ctx.font = '800 10px "JetBrains Mono", monospace';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                const hexOut = bst?.connected ? `0x${byteVal.toString(16).toUpperCase().padStart(2, '0')}` : '0x--';
                ctx.fillText(hexOut, 4, 71);

                // Label below
                ctx.fillStyle = COLORS.muted;
                ctx.font = '700 9px "JetBrains Mono", monospace';
                ctx.fillText(comp.label || '8-BIT BUS', 4, 92);
            } else if (comp.kind === 'pushbutton') {
                // Realistic Tactile Momentary Push Button (NO · Hold to Close)
                const pressed = Boolean(comp.pressed);
                const outVal = evalData.pinValues.get(`${comp.id}:out`);
                const light = isLightTheme();

                // Metallic terminal leads
                ctx.beginPath();
                ctx.moveTo(-36, 0); ctx.lineTo(-22, 0);
                ctx.moveTo(22, 0); ctx.lineTo(36, 0);
                ctx.strokeStyle = pressed || outVal === 1 ? COLORS.cyan : COLORS.wire0;
                ctx.lineWidth = 2.8;
                ctx.stroke();

                // Square machined tactile housing
                roundedRect(ctx, -22, -20, 44, 40, 4);
                ctx.fillStyle = light ? '#cbd5e1' : '#1e293b';
                ctx.fill();
                ctx.lineWidth = isSelected ? 2.5 : 1.8;
                ctx.strokeStyle = isSelected ? COLORS.selected : pressed ? COLORS.cyan : COLORS.compStroke;
                ctx.stroke();

                // 4 corner metal mounting rivets
                ctx.fillStyle = light ? '#64748b' : '#94a3b8';
                for (const [rx, ry] of [[-16, -14], [16, -14], [-16, 14], [16, 14]]) {
                    ctx.beginPath();
                    ctx.arc(rx, ry, 2.2, 0, Math.PI * 2);
                    ctx.fill();
                }

                // Recessed actuator collar
                ctx.beginPath();
                ctx.arc(0, 0, 13.5, 0, Math.PI * 2);
                ctx.fillStyle = light ? '#94a3b8' : '#0f172a';
                ctx.fill();

                // Glossy tactile plunger dome (depresses & lights cyan/crimson when held)
                const plungerR = pressed ? 9.6 : 11.2;
                if (pressed) {
                    ctx.save();
                    ctx.beginPath();
                    ctx.arc(0, 0, 17, 0, Math.PI * 2);
                    ctx.fillStyle = 'rgba(61, 217, 255, 0.28)';
                    ctx.fill();
                    ctx.restore();
                }
                const btnGrad = ctx.createRadialGradient(-3, -3, 1.5, 0, 0, plungerR);
                if (pressed) {
                    btnGrad.addColorStop(0, '#7df0ff');
                    btnGrad.addColorStop(1, '#0284c7');
                } else {
                    btnGrad.addColorStop(0, '#f87171');
                    btnGrad.addColorStop(1, '#b91c1c');
                }
                ctx.beginPath();
                ctx.arc(0, 0, plungerR, 0, Math.PI * 2);
                ctx.fillStyle = btnGrad;
                ctx.fill();
                ctx.lineWidth = 1.3;
                ctx.strokeStyle = pressed ? '#ffffff' : 'rgba(255,255,255,0.35)';
                ctx.stroke();

                // Label below
                ctx.fillStyle = pressed ? COLORS.cyan : COLORS.muted;
                ctx.font = '700 9px "Inter", sans-serif';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText(`${comp.label || 'BTN'}${pressed ? ' · HELD' : ''}`, 0, 29);
            } else if (comp.kind === 'spdt') {
                // Realistic Proteus SPDT Selector Switch (COM <-> T1 / T2)
                const isB = Boolean(comp.throwIndex);
                const comVal = evalData.pinValues.get(`${comp.id}:com`);
                const t1Val = evalData.pinValues.get(`${comp.id}:t1`);
                const t2Val = evalData.pinValues.get(`${comp.id}:t2`);

                roundedRect(ctx, -24, -24, 48, 48, 3);
                ctx.fillStyle = COLORS.compFill;
                ctx.fill();
                ctx.lineWidth = isSelected ? 2.4 : 1.7;
                ctx.strokeStyle = isSelected ? COLORS.selected : COLORS.compStroke;
                ctx.stroke();

                // Terminal leads
                ctx.lineWidth = 2.4;
                ctx.beginPath();
                ctx.moveTo(-36, 0); ctx.lineTo(-14, 0);
                ctx.strokeStyle = comVal === 1 ? COLORS.cyan : COLORS.wire0;
                ctx.stroke();

                ctx.beginPath();
                ctx.moveTo(14, -18); ctx.lineTo(36, -18);
                ctx.strokeStyle = t1Val === 1 ? COLORS.cyan : COLORS.wire0;
                ctx.stroke();

                ctx.beginPath();
                ctx.moveTo(14, 18); ctx.lineTo(36, 18);
                ctx.strokeStyle = t2Val === 1 ? COLORS.cyan : COLORS.wire0;
                ctx.stroke();

                // Brass contact blade
                ctx.beginPath();
                ctx.moveTo(-14, 0);
                ctx.lineTo(14, isB ? 18 : -18);
                ctx.strokeStyle = comVal === 1 ? COLORS.cyan : COLORS.amber;
                ctx.lineWidth = 3.2;
                ctx.lineCap = 'round';
                ctx.stroke();

                // Contact rivets
                ctx.fillStyle = COLORS.text;
                for (const [cx, cy] of [[-14, 0], [14, -18], [14, 18]]) {
                    ctx.beginPath();
                    ctx.arc(cx, cy, 3.0, 0, Math.PI * 2);
                    ctx.fill();
                }

                // Throw labels (upright via beginUprightText)
                ctx.font = '700 8px "JetBrains Mono", monospace';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                for (const [lx, ly, txt, active] of [[2, -16, 'A', !isB], [2, 16, 'B', isB]]) {
                    ctx.fillStyle = active ? COLORS.cyan : COLORS.muted;
                    ctx.fillText(txt, lx, ly);
                }

                ctx.fillStyle = COLORS.muted;
                ctx.font = '700 9px "Inter", sans-serif';
                ctx.fillText(`${comp.label || 'SPDT'}: ${isB ? 'B' : 'A'}`, 0, 34);
            } else if (comp.kind === 'vcc') {
                // Classic Proteus +5V VCC Rail Terminal
                ctx.strokeStyle = isSelected ? COLORS.selected : COLORS.vcc;
                ctx.lineWidth = 2.4;
                ctx.beginPath();
                ctx.moveTo(0, 18); ctx.lineTo(0, -4);
                ctx.moveTo(-12, -4); ctx.lineTo(12, -4);
                ctx.stroke();

                ctx.fillStyle = COLORS.vcc;
                ctx.beginPath();
                ctx.moveTo(0, -11);
                ctx.lineTo(-5, -4);
                ctx.lineTo(5, -4);
                ctx.closePath();
                ctx.fill();

                ctx.font = '800 9.5px "JetBrains Mono", monospace';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText(comp.label || '+5V', 0, -19);
            } else if (comp.kind === 'buzzer') {
                // Realistic Piezo Digital Buzzer / Sounder
                const bst = evalData.buzzerStates ? evalData.buzzerStates.get(comp.id) : null;
                const active = Boolean(bst && bst.active);

                ctx.lineWidth = 2.4;
                ctx.beginPath();
                ctx.moveTo(-36, 0); ctx.lineTo(-19, 0);
                ctx.strokeStyle = active ? COLORS.amber : bst?.posVal === 1 ? COLORS.cyan : COLORS.wire0;
                ctx.stroke();

                ctx.beginPath();
                ctx.moveTo(19, 0); ctx.lineTo(36, 0);
                ctx.strokeStyle = active ? COLORS.amber : bst?.negVal === 0 ? COLORS.wire0 : '#8fa0b5';
                ctx.stroke();

                // Animated acoustic wave arcs when sounding!
                if (active) {
                    ctx.save();
                    ctx.strokeStyle = COLORS.amber;
                    ctx.lineWidth = 1.8;
                    for (const rad of [23, 28, 33]) {
                        ctx.globalAlpha = rad === 23 ? 0.9 : rad === 28 ? 0.55 : 0.28;
                        ctx.beginPath();
                        ctx.arc(0, 0, rad, -0.75 * Math.PI, -0.25 * Math.PI);
                        ctx.stroke();
                    }
                    ctx.restore();
                }

                // Matte piezo transducer housing
                ctx.beginPath();
                ctx.arc(0, 0, 19, 0, Math.PI * 2);
                ctx.fillStyle = '#0f141e';
                ctx.fill();
                ctx.lineWidth = isSelected ? 2.5 : 1.9;
                ctx.strokeStyle = isSelected ? COLORS.selected : active ? COLORS.amber : COLORS.compStroke;
                ctx.stroke();

                // Acoustic aperture & brass piezo element
                ctx.beginPath();
                ctx.arc(0, 0, 11, 0, Math.PI * 2);
                ctx.strokeStyle = active ? 'rgba(246, 185, 68, 0.7)' : 'rgba(148, 163, 184, 0.35)';
                ctx.lineWidth = 1.2;
                ctx.stroke();

                ctx.beginPath();
                ctx.arc(0, 0, 4.5, 0, Math.PI * 2);
                ctx.fillStyle = active ? COLORS.amber : '#b4904b';
                ctx.fill();

                ctx.font = '700 9px "JetBrains Mono", monospace';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillStyle = '#ff9c95';
                ctx.fillText('+', -26, -8);
                ctx.fillStyle = '#9db2ce';
                ctx.fillText('−', 26, -8);

                ctx.fillStyle = active ? COLORS.amber : bst?.reason === 'open_neg' ? COLORS.amber : COLORS.muted;
                ctx.font = '700 9px "Inter", sans-serif';
                ctx.fillText(`${comp.label || 'BUZZER'}: ${active ? 'BEEP ♪' : bst?.reason === 'open_neg' ? 'NO GND' : 'OFF'}`, 0, 29);
            } else if (comp.kind === 'traffic_led') {
                // Realistic 3-LED Industrial Traffic / Status Signal Tower (R / Y / G)
                const tst = evalData.trafficStates ? evalData.trafficStates.get(comp.id) : null;
                const lenses = [
                    { key: 'R', y: -36, on: Boolean(tst?.r), onCol: '#ff4d4f', dimCol: '#381316', lbl: 'R' },
                    { key: 'Y', y: 0,   on: Boolean(tst?.y), onCol: '#fbbf24', dimCol: '#382b0c', lbl: 'Y' },
                    { key: 'G', y: 36,  on: Boolean(tst?.g), onCol: '#22c55e', dimCol: '#0f2e1a', lbl: 'G' }
                ];

                // Bottom GND lead
                ctx.beginPath();
                ctx.moveTo(0, 56); ctx.lineTo(0, 72);
                ctx.strokeStyle = tst?.gndOk ? COLORS.wire0 : '#8fa0b5';
                ctx.lineWidth = 2.4;
                ctx.stroke();

                // Left input leads
                for (const l of lenses) {
                    const pinV = evalData.pinValues.get(`${comp.id}:${l.key}`);
                    ctx.beginPath();
                    ctx.moveTo(-36, l.y); ctx.lineTo(-22, l.y);
                    ctx.strokeStyle = l.on ? l.onCol : pinV === 1 ? COLORS.cyan : COLORS.wire0;
                    ctx.lineWidth = 2.4;
                    ctx.stroke();
                }

                // Anodized dark signal tower body
                roundedRect(ctx, -22, -56, 44, 112, 4);
                ctx.fillStyle = '#0e131d';
                ctx.fill();
                ctx.lineWidth = isSelected ? 2.5 : 1.8;
                ctx.strokeStyle = isSelected ? COLORS.selected : COLORS.compStroke;
                ctx.stroke();

                for (const l of lenses) {
                    if (l.on) {
                        const g = ctx.createRadialGradient(2, l.y, 2, 2, l.y, 24);
                        g.addColorStop(0, l.onCol);
                        g.addColorStop(0.5, l.onCol + '55');
                        g.addColorStop(1, 'rgba(0,0,0,0)');
                        ctx.fillStyle = g;
                        ctx.beginPath();
                        ctx.arc(2, l.y, 24, 0, Math.PI * 2);
                        ctx.fill();
                    }
                    ctx.beginPath();
                    ctx.arc(2, l.y, 12.5, 0, Math.PI * 2);
                    ctx.fillStyle = l.on ? l.onCol : l.dimCol;
                    ctx.fill();
                    ctx.lineWidth = 1.4;
                    ctx.strokeStyle = l.on ? '#ffffff' : '#475569';
                    ctx.stroke();

                    // Lens specular highlight
                    ctx.beginPath();
                    ctx.arc(-2, l.y - 4, 3.2, 0, Math.PI * 2);
                    ctx.fillStyle = l.on ? 'rgba(255,255,255,0.68)' : 'rgba(255,255,255,0.12)';
                    ctx.fill();

                    ctx.fillStyle = l.on ? l.onCol : COLORS.muted;
                    ctx.font = '700 7.5px "JetBrains Mono", monospace';
                    ctx.textAlign = 'left';
                    ctx.textBaseline = 'middle';
                    ctx.fillText(l.lbl, -19, l.y);
                }

                ctx.fillStyle = COLORS.muted;
                ctx.font = '700 8.5px "JetBrains Mono", monospace';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText(comp.label || 'SIGNAL', 0, -66);
            }

            endUpright();
            ctx.restore();
        }

        drawPinPad(pin, val, isHovered, isWireStart, conflict = false) {
            const ctx = this.ctx;
            if (this.bw) {
                ctx.beginPath();
                ctx.arc(pin.x, pin.y, 2.8, 0, Math.PI * 2);
                ctx.fillStyle = '#ffffff';
                ctx.fill();
                ctx.lineWidth = 1.4;
                ctx.strokeStyle = '#000000';
                ctx.stroke();
                return;
            }
            // Proteus-style crisp square logic state pin pad (HIGH = bright cyan, LOW = Proteus blue, Conflict = red, Open = slate)
            const half = isHovered || isWireStart ? 5.2 : 3.8;
            ctx.fillStyle = isHovered || isWireStart
                ? '#f6b944'
                : conflict
                ? '#ff5a52'
                : val === 1
                ? '#3dd9ff'
                : val === 0
                ? '#2563eb'
                : '#1e293b';
            ctx.strokeStyle = isHovered || isWireStart
                ? '#ffffff'
                : conflict
                ? '#fecaca'
                : val === 1
                ? '#e0faff'
                : val === 0
                ? '#93c5fd'
                : '#64748b';
            ctx.lineWidth = isHovered || isWireStart ? 1.8 : 1.3;
            ctx.fillRect(pin.x - half, pin.y - half, half * 2, half * 2);
            ctx.strokeRect(pin.x - half, pin.y - half, half * 2, half * 2);
        }

        getWireGeometry(doc, evalData) {
            if (!doc || !evalData) {
                return { routes: new Map(), crossingsByWire: new Map(), junctions: [], horizSegs: [], vertSegs: [] };
            }
            const compKey = buildICCompGeomKey(doc);
            let wireKey = `${doc.wires.length}#`;
            for (let i = 0; i < doc.wires.length; i++) {
                const w = doc.wires[i];
                wireKey += `${w.id}:${buildICWireSig(w)};`;
            }
            const fullKey = `${compKey}|${wireKey}`;
            if (this._wireGeomCache && this._wireGeomCacheKey === fullKey) {
                return this._wireGeomCache;
            }
            // Incremental wire patch fast path: when components didn't move and <= 16 wires changed,
            // route ONLY the added/modified wires instead of re-routing all 256-512+ wires!
            if (
                this._wireGeomCache &&
                this._wireGeomCompKey === compKey &&
                this._wireGeomCache.wireSigs &&
                Math.abs(doc.wires.length - this._wireGeomCache.wireSigs.size) <= 16
            ) {
                const geom = patchICWireGeometry(this._wireGeomCache, doc, evalData.pins, evalData.pinToNet);
                this._wireGeomCacheKey = fullKey;
                return geom;
            }
            const geom = computeICWireGeometry(doc, evalData.pins, evalData.pinToNet);
            this._wireGeomCompKey = compKey;
            this._wireGeomCacheKey = fullKey;
            this._wireGeomCache = geom;
            return geom;
        }

        render(doc, evalData, uiState = {}) {
            if (!this.offscreen) this.resize();
            if (this.width <= 0 || this.height <= 0 || !this.canvas.width || !this.canvas.height) return;
            const ctx = this.ctx;
            ctx.save();
            ctx.setTransform(1, 0, 0, 1, 0, 0);
            ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
            ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
            ctx.fillStyle = this.bw ? '#ffffff' : COLORS.bg;
            ctx.fillRect(0, 0, this.width, this.height);

            if (!this.bw) this.drawGrid();

            ctx.save();
            ctx.translate(this.width / 2 + this.view.panX, this.height / 2 + this.view.panY);
            ctx.scale(this.view.zoom, this.view.zoom);

            // Viewport frustum culling bounds in world coordinates (skipped during B&W full-sheet export)
            const cull = !this.bw;
            const invZoom = 1 / Math.max(0.05, this.view.zoom);
            const cullPad = 140;
            const vLeft = (-this.width / 2 - this.view.panX) * invZoom - cullPad;
            const vRight = (this.width / 2 - this.view.panX) * invZoom + cullPad;
            const vTop = (-this.height / 2 - this.view.panY) * invZoom - cullPad;
            const vBottom = (this.height / 2 - this.view.panY) * invZoom + cullPad;

            // 1. Draw wires with smooth curved jump-overs at crossings (cached O(1) across ticks/hover!)
            const wireGeom = this.getWireGeometry(doc, evalData);
            const wireBBoxes = wireGeom.wireBBoxes;
            for (const w of doc.wires) {
                if (cull && wireBBoxes) {
                    const bb = wireBBoxes.get(w.id);
                    if (bb && (bb.maxX < vLeft || bb.minX > vRight || bb.maxY < vTop || bb.minY > vBottom)) {
                        continue;
                    }
                }
                const pts = wireGeom.routes.get(w.id);
                const crossings = wireGeom.crossingsByWire.get(w.id) || [];
                const val = evalData.pinValues.get(w.from);
                const conflict = evalData.pinConflicts.get(w.from);
                const isSelected = !this.bw && uiState.selected && uiState.selected.kind === 'wire' && uiState.selected.id === w.id;
                this.drawWire(pts, { value: val, conflict, selected: isSelected, crossings });
            }

            // Draw T-junction dots where same-net wires branch (colored by actual live net state!)
            if (wireGeom.junctions && wireGeom.junctions.length) {
                ctx.save();
                ctx.lineWidth = 1.2;
                ctx.strokeStyle = this.bw ? '#ffffff' : COLORS.bg;
                const jr = this.bw ? 3.5 : 4.0;
                for (let ji = 0; ji < wireGeom.junctions.length; ji++) {
                    const j = wireGeom.junctions[ji];
                    if (cull && (j.x < vLeft || j.x > vRight || j.y < vTop || j.y > vBottom)) continue;
                    const jVal = j.pinKey ? evalData.pinValues.get(j.pinKey) : null;
                    const jConflict = j.pinKey ? evalData.pinConflicts.get(j.pinKey) : false;
                    ctx.beginPath();
                    ctx.arc(j.x, j.y, jr, 0, Math.PI * 2);
                    ctx.fillStyle = this.bw
                        ? '#000000'
                        : jConflict
                        ? COLORS.danger
                        : jVal === 1
                        ? COLORS.wire1
                        : jVal === 0
                        ? COLORS.wire0
                        : COLORS.wireOpen;
                    ctx.fill();
                    ctx.stroke();
                }
                ctx.restore();
            }

            // Selected wire draggable joint handles
            if (!this.bw && uiState.selected && uiState.selected.kind === 'wire') {
                const selWire = doc.wires.find(w => w.id === uiState.selected.id);
                if (selWire && selWire.waypoints && selWire.waypoints.length) {
                    ctx.save();
                    for (const pt of selWire.waypoints) {
                        ctx.beginPath();
                        ctx.arc(pt.x, pt.y, 7.5, 0, Math.PI * 2);
                        ctx.fillStyle = 'rgba(246, 185, 68, 0.24)';
                        ctx.fill();
                        ctx.beginPath();
                        ctx.arc(pt.x, pt.y, 4.2, 0, Math.PI * 2);
                        ctx.fillStyle = '#ffffff';
                        ctx.strokeStyle = COLORS.selected;
                        ctx.lineWidth = 2;
                        ctx.fill();
                        ctx.stroke();
                    }
                    ctx.restore();
                }
            }

            // Active wire drag preview (supports multi-bend click-on-space draft joints!)
            if (!this.bw && uiState.wireStartPin && uiState.cursorWorld) {
                const endTarget = (uiState.hoverPinKey && evalData.pins.get(uiState.hoverPinKey)) || uiState.cursorWorld;
                const draftJoints = uiState.wireDraftJoints || [];
                const previewPts = routeICWire(uiState.wireStartPin, endTarget, draftJoints, doc, 0, wireGeom.boxIndex || null);
                this.drawWire(previewPts, { preview: true });
                if (draftJoints.length) {
                    ctx.save();
                    for (const pt of draftJoints) {
                        ctx.beginPath();
                        ctx.arc(pt.x, pt.y, 7.2, 0, Math.PI * 2);
                        ctx.fillStyle = 'rgba(61, 217, 255, 0.24)';
                        ctx.fill();
                        ctx.beginPath();
                        ctx.arc(pt.x, pt.y, 3.8, 0, Math.PI * 2);
                        ctx.fillStyle = '#ffffff';
                        ctx.strokeStyle = COLORS.cyan;
                        ctx.lineWidth = 2;
                        ctx.fill();
                        ctx.stroke();
                    }
                    ctx.restore();
                }
            }

            // 2. Draw components (with viewport frustum culling)
            for (const comp of doc.components) {
                if (cull) {
                    const b = getComponentBounds(comp);
                    if (b.right < vLeft || b.left > vRight || b.bottom < vTop || b.top > vBottom) {
                        continue;
                    }
                }
                const isSelected = !this.bw && uiState.selected && uiState.selected.kind === 'comp' && uiState.selected.id === comp.id;
                if (comp.kind === 'ic') {
                    this.drawICPackage(comp, evalData, isSelected, doc.autoPower);
                } else {
                    this.drawBenchComponent(comp, evalData, isSelected);
                }
            }

            // Ghost placement preview when a component/IC tool is selected
            if (!this.bw && uiState.ghostComp) {
                ctx.save();
                ctx.globalAlpha = 0.55;
                if (uiState.ghostComp.kind === 'ic') {
                    this.drawICPackage(uiState.ghostComp, evalData, false, doc.autoPower);
                } else {
                    this.drawBenchComponent(uiState.ghostComp, evalData, false);
                }
                ctx.restore();
            }

            // 3. Draw pin connection pads (batched save/restore + frustum culled)
            ctx.save();
            for (const [key, pin] of evalData.pins.entries()) {
                if (cull && (pin.x < vLeft || pin.x > vRight || pin.y < vTop || pin.y > vBottom)) {
                    continue;
                }
                const val = evalData.pinValues.get(key);
                const conflict = evalData.pinConflicts.get(key);
                const isHovered = !this.bw && uiState.hoverPinKey === key;
                const isStart = !this.bw && uiState.wireStartPin && uiState.wireStartPin.key === key;
                this.drawPinPad(pin, val, isHovered, isStart, conflict);
            }
            ctx.restore();

            // 4. Hover pin tooltip on canvas
            if (!this.bw && uiState.hoverPinKey && evalData.pins.has(uiState.hoverPinKey)) {
                const hp = evalData.pins.get(uiState.hoverPinKey);
                const v = evalData.pinValues.get(uiState.hoverPinKey);
                const stateStr = v === 1 ? 'HIGH (+5V)' : v === 0 ? 'LOW (0V GND)' : 'OPEN (Floating)';
                const label = `${hp.title} · ${stateStr}`;
                ctx.font = '600 11px "Inter", sans-serif';
                const tw = ctx.measureText(label).width + 14;
                const tx = hp.x - tw / 2;
                const ty = hp.y - 30;
                roundedRect(ctx, tx, ty, tw, 20, 5);
                ctx.fillStyle = 'rgba(10, 14, 24, 0.94)';
                ctx.fill();
                ctx.strokeStyle = 'rgba(61, 217, 255, 0.55)';
                ctx.lineWidth = 1;
                ctx.stroke();
                ctx.fillStyle = '#f4f7fb';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText(label, hp.x, ty + 10);
            }

            ctx.restore();
            ctx.restore();
        }

        renderBWCanvas(doc, evalData) {
            if (!doc || !doc.components || !doc.components.length) {
                return null;
            }
            const ev = evalData || evaluateICBench(doc);
            const wireGeom = computeICWireGeometry(doc, ev.pins, ev.pinToNet);
            const xs = [];
            const ys = [];
            const pushPt = (x, y) => {
                if (Number.isFinite(x) && Number.isFinite(y)) {
                    xs.push(x);
                    ys.push(y);
                }
            };
            for (const c of doc.components) {
                const b = getComponentBounds(c);
                pushPt(b.x, b.y);
                pushPt(b.x + b.w, b.y + b.h + 24);
            }
            for (const pin of ev.pins.values()) {
                pushPt(pin.x, pin.y);
            }
            for (const pts of wireGeom.routes.values()) {
                for (const pt of pts) pushPt(pt.x, pt.y);
            }
            if (!xs.length) return null;

            const pad = 56;
            const minX = Math.min(...xs) - pad;
            const maxX = Math.max(...xs) + pad;
            const minY = Math.min(...ys) - pad;
            const maxY = Math.max(...ys) + pad;
            const w = Math.max(520, Math.ceil(maxX - minX));
            const h = Math.max(300, Math.ceil(maxY - minY));
            const dpr = Math.max(1, Math.min(2.5, 3400 / Math.max(w, h)));

            const off = document.createElement('canvas');
            off.width = Math.round(w * dpr);
            off.height = Math.round(h * dpr);
            const bwRen = new ICRenderer(off, { offscreen: true, bw: true, xrayMode: this.xrayMode });
            bwRen.width = w;
            bwRen.height = h;
            bwRen.dpr = dpr;
            bwRen.view = {
                zoom: 1,
                panX: -((minX + maxX) / 2),
                panY: -((minY + maxY) / 2)
            };
            bwRen.render(doc, ev, {});
            return off;
        }
    }

    // =========================================================================
    // 7. INTERACTIVE UI CONTROLLER (WHEN RUNNING IN BROWSER)
    // =========================================================================
    function initICLabBrowser() {
        if (typeof document === 'undefined') return;
        const $ = id => document.getElementById(id);
        const canvas = $('icCanvas');
        if (!canvas) return;

        // Mode Switcher between Logic Gates Simulator & Logic IC Lab
        const btnGates = $('btnModeGates');
        const btnIC = $('btnModeIC');
        const gatesMain = $('gatesMain');
        const icMain = $('icMain');
        const gatesTopControls = $('gatesTopControls');
        const icTopControls = $('icTopControls');

        const renderer = new ICRenderer(canvas);
        let currentDoc = blankICDoc();
        const undoStack = [];
        const redoStack = [];

        let tool = 'select';
        let placementRotation = 0;
        let selected = null; // { kind: 'comp' | 'wire', id }
        let wireStartPin = null;
        let wireDraftJoints = [];
        let hoverPinKey = null;
        let cursorWorld = null;
        let dragState = null;
        let pinchState = null;
        const activePointers = new Map();
        let evalData = evaluateICBench(currentDoc);
        let frameScheduled = false;

        function clearWireDraft() {
            wireStartPin = null;
            wireDraftJoints = [];
        }

        function scheduleRender() {
            if (frameScheduled) return;
            frameScheduled = true;
            requestAnimationFrame(() => {
                frameScheduled = false;
                let ghostComp = null;
                if (cursorWorld && isPlacementTool(tool)) {
                    const snap = $('icSnapToggle')?.checked;
                    const pos = snapICPoint(cursorWorld, snap);
                    ghostComp = createICComponent(tool, pos.x, pos.y, {
                        id: '__ghost__',
                        rotation: placementRotation
                    });
                }
                renderer.render(currentDoc, evalData, {
                    selected,
                    wireStartPin,
                    wireDraftJoints,
                    hoverPinKey,
                    cursorWorld,
                    ghostComp
                });
            });
        }

        function setHint(msg, isWarn = false) {
            const el = $('icToolHint');
            if (!el) return;
            el.textContent = msg;
            el.style.color = isWarn ? '#f6b944' : '#96a5ba';
        }

        function autoConnectDroppedComponent(doc, compId) {
            const comp = doc.components.find(c => c.id === compId);
            if (!comp) return;
            const myPins = getComponentPins(comp);
            const all = allICPins(doc);
            for (const mp of myPins) {
                for (const op of all.values()) {
                    if (op.compId === compId) continue;
                    if (Math.hypot(mp.x - op.x, mp.y - op.y) <= 2) {
                        connectICWire(doc, mp.key, op.key);
                    }
                }
            }
        }

        function commitDoc(nextDoc) {
            undoStack.push(cloneICDoc(currentDoc));
            if (undoStack.length > 50) undoStack.shift();
            redoStack.length = 0;
            repairDuplicateWireIds(nextDoc);
            currentDoc = nextDoc;
            syncNextUidFromDoc(currentDoc);
            recompute();
        }

        function recompute(opts = {}) {
            const signalOnly = Boolean(opts && opts.signalOnly);
            const dt = Number(opts && opts.dt) || 0;
            evalData = evaluateICBench(currentDoc, dt > 0 ? { dt } : undefined);
            if (!signalOnly) {
                $('icUndoBtn').disabled = undoStack.length === 0;
                $('icRedoBtn').disabled = redoStack.length === 0;
                $('icAutoPowerToggle').checked = Boolean(currentDoc.autoPower);
                const rotBtn = $('icRotatePlacementBtn');
                if (rotBtn) rotBtn.hidden = !isPlacementTool(tool);
            }
            if (typeof recordChronoSample === 'function') recordChronoSample(false, dt);
            syncInspector(signalOnly);
            syncSidebarSummary(signalOnly);
            syncFooter();
            scheduleRender();
        }

        function setTool(nextTool) {
            tool = nextTool;
            clearWireDraft();
            document.querySelectorAll('#icToolsNav button[data-ic-tool]').forEach(btn => {
                btn.setAttribute('aria-pressed', String(btn.dataset.icTool === tool));
            });
            const rotBtn = $('icRotatePlacementBtn');
            if (rotBtn) rotBtn.hidden = !isPlacementTool(tool);
            if (IC_CATALOG[tool]) {
                const sp = IC_CATALOG[tool];
                setHint(`Click on the bench to place IC ${tool} (${sp.partNumber} · ${sp.pinCount || 14}-Pin DIP · Pin ${sp.vccPin || 14} = VCC, Pin ${sp.gndPin || 7} = GND).`);
            } else if (tool === 'battery') {
                setHint('Click on the bench to place a 5V DC Battery (+5V and GND terminals · Press R to rotate).');
            } else if (tool === 'vcc') {
                setHint('Click on the bench to place a +5V VCC Power Rail terminal.');
            } else if (tool === 'pushbutton') {
                setHint('Click on the bench to place a Momentary Push Button (NO). Hold it down on the bench to close the contact!');
            } else if (tool === 'spdt') {
                setHint('Click on the bench to place an SPDT Selector Switch (COM ↔ Throw A / B · Press R to rotate).');
            } else if (tool === 'switch') {
                setHint('Click on the bench to place a Toggle Switch (Press R to rotate). Click any placed switch to flip it ON/OFF.');
            } else if (tool === 'dip4') {
                setHint('Click on the bench to place a 4-Channel DIP Switch Bank (B0–B3). Click individual rockers on the bank to toggle bits.');
            } else if (tool === 'probe') {
                setHint('Click on the bench to place a Digital Logic Probe (HI 5V / LO 0V / Hi-Z / SHORT).');
            } else if (tool === 'logic_state') {
                setHint('Click on the bench to place a Proteus LOGICSTATE tile. Click any placed tile to toggle strong 0 ↔ 1.');
            } else if (tool === 'pulser') {
                setHint('Click on the bench to place a Debounced Logic Pulser. Click it to fire a clean 0 → 1 → 0 clock edge.');
            } else if (tool === 'hex_input') {
                setHint('Click on the bench to place a 4-Bit Hex Keypad (0–F). Click + / − on the keypad to step B0–B3.');
            } else if (tool === 'logic_bar') {
                setHint('Click on the bench to place an 8-Bit LED Bus Bar (D0–D7) with live hexadecimal readout.');
            } else if (tool === 'buzzer') {
                setHint('Click on the bench to place a Piezo Digital Buzzer (+5V → GND emits acoustic beep waves).');
            } else if (tool === 'traffic_led') {
                setHint('Click on the bench to place a 3-LED Traffic / Status Signal Stack (Red, Amber, Green + GND).');
            } else if (tool === 'resistor') {
                setHint('Click on the bench to place a Resistor (100Ω–10kΩ selectable in Inspector · Press R to rotate).');
            } else if (tool === 'capacitor') {
                setHint('Click on the bench to place a Capacitor (10nF–470µF selectable in Inspector · Press R to rotate).');
            } else if (tool === 'lamp') {
                setHint('Click on the bench to place an Indicator Lamp / LED (Press R to rotate).');
            } else if (tool === 'wire') {
                setHint('Click any pin to start wiring, click empty space to add bend joints, click a target pin to connect (Backspace undoes bend, Esc cancels).');
            } else {
                setHint('Hold Push Buttons, click Switches/LOGICSTATE tiles, click pins + empty space to route bent wires, or press R to rotate.');
            }
            scheduleRender();
        }

        // Populate IC Presets dropdown
        const presetSelect = $('icExampleSelect');
        if (presetSelect) {
            for (const [id, p] of Object.entries(IC_PRESETS)) {
                const opt = document.createElement('option');
                opt.value = id;
                opt.textContent = p.title;
                presetSelect.appendChild(opt);
            }
            presetSelect.addEventListener('change', () => {
                const id = presetSelect.value;
                if (!id || !IC_PRESETS[id]) return;
                commitDoc(IC_PRESETS[id].build());
                selected = null;
                wireStartPin = null;
                renderer.fit(currentDoc);
                recompute();
                setHint(IC_PRESETS[id].description);
            });
        }

        // Mode switcher handlers (only when embedded alongside Gates mode)
        function switchMode(mode) {
            if (!btnGates || !btnIC || !gatesMain || !icMain) return;
            const isIC = mode === 'ic';
            btnGates.classList.toggle('active', !isIC);
            btnGates.setAttribute('aria-selected', String(!isIC));
            btnIC.classList.toggle('active', isIC);
            btnIC.setAttribute('aria-selected', String(isIC));

            gatesMain.hidden = isIC;
            icMain.hidden = !isIC;
            if (gatesTopControls) gatesTopControls.hidden = isIC;
            if (icTopControls) icTopControls.hidden = !isIC;

            if (isIC) {
                renderer.resize();
                recompute();
            } else if (root.LogicLab && typeof root.LogicLab.onGatesModeShown === 'function') {
                root.LogicLab.onGatesModeShown();
            }
        }

        if (btnGates && btnIC) {
            btnGates.addEventListener('click', () => switchMode('gates'));
            btnIC.addEventListener('click', () => switchMode('ic'));
        } else {
            renderer.resize();
        }

        // Top controls
        $('icUndoBtn')?.addEventListener('click', () => {
            if (!undoStack.length) return;
            redoStack.push(cloneICDoc(currentDoc));
            currentDoc = undoStack.pop();
            selected = null;
            recompute();
        });

        $('icRedoBtn')?.addEventListener('click', () => {
            if (!redoStack.length) return;
            undoStack.push(cloneICDoc(currentDoc));
            currentDoc = redoStack.pop();
            selected = null;
            recompute();
        });

        $('icClearBtn')?.addEventListener('click', () => {
            commitDoc(blankICDoc());
            selected = null;
            wireStartPin = null;
            if (presetSelect) presetSelect.value = '';
            renderer.fit(currentDoc);
            recompute();
            setHint('IC Bench cleared. Place a 74xx IC, 5V Battery, Switches, Resistor, and Lamp.');
        });

        // Save / Open / B&W Schematic Image Export + Drag-and-Drop (matching Logic Lab & Circuits Lab)
        const IO = root.ElectricsimIO;
        function loadSavedICDoc(loadedDoc, meta) {
            const clean = cloneICDoc(loadedDoc);
            clean.autoPower = Boolean(clean.autoPower);
            for (const c of (clean.components || [])) {
                if (c.kind === 'pushbutton') c.pressed = false;
                if (c.kind === 'pulser') c.value = 0;
                if (c.kind === 'clock') c.running = true;
            }
            syncNextUidFromDoc(clean);
            repairDuplicateWireIds(clean);
            commitDoc(clean);
            selected = null;
            wireStartPin = null;
            if (presetSelect) presetSelect.value = '';
            const autoPowerEl = $('icAutoPowerToggle');
            if (autoPowerEl) autoPowerEl.checked = Boolean(clean.autoPower);
            clockRunning = true;
            const playBtn = $('icClkPlayPauseBtn');
            if (playBtn) {
                playBtn.textContent = '⏸ Pause';
                playBtn.setAttribute('aria-pressed', 'false');
            }
            restartClockInterval();
            renderer.fit(currentDoc);
            recompute();
            const label = (meta && (meta.sourceFilename || meta.name)) || 'saved Logic IC bench';
            setHint(`Loaded "${label}"${meta && meta.sourceKind === 'png' ? ' (from B&W PNG)' : ''}.`);
        }

        function saveICFile() {
            if (!IO) return;
            const filename = IO.downloadSavedJson('logic-ic', cloneICDoc(currentDoc));
            setHint(`Saved "${filename}" — drag & drop it back here anytime to restore.`);
        }

        async function exportICBWImage() {
            if (!IO) return;
            const bwCanvas = renderer.renderBWCanvas(currentDoc, evalData);
            if (!bwCanvas) {
                setHint('Place at least one 74xx IC or component before exporting a B&W schematic image.');
                return;
            }
            try {
                const filename = await IO.downloadBWImage(bwCanvas, 'logic-ic', cloneICDoc(currentDoc));
                setHint(`Exported B&W schematic "${filename}" (drag & drop this PNG back anytime to reload).`);
            } catch (err) {
                setHint(`Could not export B&W schematic: ${err.message}`);
            }
        }

        $('icSaveBtn')?.addEventListener('click', saveICFile);
        $('icExportBwBtn')?.addEventListener('click', exportICBWImage);
        if ($('icOpenBtn') && $('icOpenFileInput')) {
            $('icOpenBtn').addEventListener('click', () => {
                $('icOpenFileInput').value = '';
                $('icOpenFileInput').click();
            });
            $('icOpenFileInput').addEventListener('change', async () => {
                const file = $('icOpenFileInput').files && $('icOpenFileInput').files[0];
                if (!file || !IO) return;
                const res = await IO.readImportedFile(file, 'logic-ic', validateICDoc);
                if (res.ok) loadSavedICDoc(res.doc, res.meta);
                else {
                    setHint(`⚠ ${res.error}`, true);
                    if (typeof IO.showNotice === 'function') IO.showNotice(`⚠ ${res.error}`, true);
                }
            });
        }
        if (IO) {
            IO.attachDropZone({
                expectedLab: 'logic-ic',
                labTitle: 'Logic IC Lab',
                validateFn: validateICDoc,
                onLoad: loadSavedICDoc,
                onError: err => {
                    setHint(`⚠ ${err}`, true);
                    if (typeof IO.showNotice === 'function') IO.showNotice(`⚠ ${err}`, true);
                }
            });
        }

        // Subbar toggles
        $('icXrayToggle')?.addEventListener('change', e => {
            renderer.xrayMode = e.target.checked;
            scheduleRender();
        });

        $('icAutoPowerToggle')?.addEventListener('change', e => {
            const next = cloneICDoc(currentDoc);
            next.autoPower = e.target.checked;
            commitDoc(next);
        });

        // Zoom controls
        const zoomBy = factor => {
            const nextZoom = Math.max(0.35, Math.min(2.2, renderer.view.zoom * factor));
            const ratio = nextZoom / renderer.view.zoom;
            renderer.view.panX *= ratio;
            renderer.view.panY *= ratio;
            renderer.view.zoom = nextZoom;
            scheduleRender();
        };
        $('icZoomInBtn')?.addEventListener('click', () => zoomBy(1.2));
        $('icZoomOutBtn')?.addEventListener('click', () => zoomBy(1 / 1.2));
        $('icFitBtn')?.addEventListener('click', () => {
            renderer.fit(currentDoc);
            scheduleRender();
        });

        // Tool buttons (support both click-to-select and drag-to-canvas)
        document.querySelectorAll('#icToolsNav button[data-ic-tool]').forEach(btn => {
            btn.addEventListener('click', () => setTool(btn.dataset.icTool));
            btn.addEventListener('pointerdown', e => {
                if (e.button !== 0 && e.pointerType === 'mouse') return;
                const nextTool = btn.dataset.icTool;
                if (!isPlacementTool(nextTool)) return;
                setTool(nextTool);
                dragState = {
                    type: 'toolbarDrag',
                    tool: nextTool,
                    startClientX: e.clientX,
                    startClientY: e.clientY
                };
            });
        });

        const clearStaleToolbarDrag = () => {
            if (dragState && dragState.type === 'toolbarDrag') {
                dragState = null;
                cursorWorld = null;
                scheduleRender();
            }
        };
        window.addEventListener('pointercancel', clearStaleToolbarDrag);
        window.addEventListener('blur', () => {
            activePointers.clear();
            pinchState = null;
            if (dragState) {
                if (dragState.heldButton) {
                    const btn = currentDoc.components.find(c => c.id === dragState.id);
                    if (btn && btn.pressed) {
                        btn.pressed = false;
                        recompute({ signalOnly: true });
                    }
                }
                dragState = null;
                scheduleRender();
            }
        });

        window.addEventListener('pointermove', e => {
            if (!dragState || dragState.type !== 'toolbarDrag') return;
            const rect = canvas.getBoundingClientRect();
            const over = e.clientX >= rect.left && e.clientX <= rect.right && e.clientY >= rect.top && e.clientY <= rect.bottom;
            cursorWorld = over ? renderer.world(e.clientX, e.clientY) : null;
            scheduleRender();
        });

        window.addEventListener('pointerup', e => {
            if (!dragState || dragState.type !== 'toolbarDrag') return;
            const rect = canvas.getBoundingClientRect();
            const over = e.clientX >= rect.left && e.clientX <= rect.right && e.clientY >= rect.top && e.clientY <= rect.bottom;
            const dist = Math.hypot(e.clientX - dragState.startClientX, e.clientY - dragState.startClientY);
            const activeTool = dragState.tool;
            dragState = null;
            if (over && dist > 12 && isPlacementTool(activeTool)) {
                const worldPt = renderer.world(e.clientX, e.clientY);
                const snap = $('icSnapToggle')?.checked && !e.shiftKey;
                const pos = snapICPoint(worldPt, snap);
                const next = cloneICDoc(currentDoc);
                const comp = createICComponent(activeTool, pos.x, pos.y, { rotation: placementRotation });
                next.components.push(comp);
                autoConnectDroppedComponent(next, comp.id);
                commitDoc(next);
                selected = { kind: 'comp', id: comp.id };
                if (!$('icRepeatToggle')?.checked) {
                    setTool('select');
                }
                recompute();
            }
        });

        $('icRotatePlacementBtn')?.addEventListener('click', () => {
            placementRotation = (placementRotation + 90) % 360;
            scheduleRender();
        });

        function rotateSelectedComponent() {
            if (!selected || selected.kind !== 'comp') return false;
            const next = cloneICDoc(currentDoc);
            const comp = next.components.find(c => c.id === selected.id);
            if (!comp) return false;
            comp.rotation = ((comp.rotation || 0) + 90) % 360;
            commitDoc(next);
            return true;
        }

        $('icRotateBtn')?.addEventListener('click', rotateSelectedComponent);

        // Quick-reference table rows click to select IC tool
        document.querySelectorAll('#icCatalogTableBody tr[data-ic-ref]').forEach(row => {
            row.addEventListener('click', () => {
                setTool(row.dataset.icRef);
            });
        });

        // Inspector controls
        $('icCloseInspectorBtn')?.addEventListener('click', () => {
            selected = null;
            syncInspector();
            scheduleRender();
        });

        function firePulser(comp) {
            if (!comp || comp.kind !== 'pulser') return;
            if (comp._pulseTimer) {
                clearTimeout(comp._pulseTimer);
                comp._pulseTimer = null;
            }
            comp.value = 1;
            recompute();
            comp._pulseTimer = setTimeout(() => {
                comp._pulseTimer = null;
                const live = currentDoc.components.find(c => c.id === comp.id);
                if (live && live.kind === 'pulser') {
                    live.value = 0;
                    recompute();
                }
            }, 180);
        }

        function pulsePushButton(comp) {
            if (!comp || comp.kind !== 'pushbutton') return;
            if (comp._pressTimer) {
                clearTimeout(comp._pressTimer);
                comp._pressTimer = null;
            }
            comp.pressed = true;
            recompute();
            comp._pressTimer = setTimeout(() => {
                comp._pressTimer = null;
                const live = currentDoc.components.find(c => c.id === comp.id);
                if (live && live.kind === 'pushbutton') {
                    live.pressed = false;
                    recompute();
                }
            }, 220);
        }

        $('icToggleSelectedBtn')?.addEventListener('click', () => {
            if (!selected) return;
            if (selected.kind === 'wire') {
                const next = cloneICDoc(currentDoc);
                const w = next.wires.find(x => x.id === selected.id);
                if (w && w.waypoints && w.waypoints.length) {
                    w.waypoints = [];
                    commitDoc(next);
                    setHint('Wire bends reset to obstacle-avoiding auto-route.');
                }
                return;
            }
            if (selected.kind !== 'comp') return;
            const comp = currentDoc.components.find(c => c.id === selected.id);
            if (!comp) return;
            if (comp.kind === 'switch') {
                comp.closed = !comp.closed;
                recompute();
            } else if (comp.kind === 'pushbutton') {
                pulsePushButton(comp);
            } else if (comp.kind === 'spdt') {
                comp.throwIndex = comp.throwIndex ? 0 : 1;
                recompute();
            } else if (comp.kind === 'clock' || comp.kind === 'logic_state') {
                comp.value = comp.value ? 0 : 1;
                recompute();
            } else if (comp.kind === 'pulser') {
                firePulser(comp);
            } else if (comp.kind === 'hex_input') {
                comp.value = ((comp.value || 0) + 1) & 0x0f;
                recompute();
            } else if (comp.kind === 'dip4') {
                const cur = (((comp.bits?.[0] ? 1 : 0) | (comp.bits?.[1] ? 2 : 0) | (comp.bits?.[2] ? 4 : 0) | (comp.bits?.[3] ? 8 : 0)) + 1) & 0x0f;
                comp.bits = [cur & 1, (cur >> 1) & 1, (cur >> 2) & 1, (cur >> 3) & 1];
                recompute();
            }
        });

        $('icLampColorSelect')?.addEventListener('change', e => {
            if (!selected || selected.kind !== 'comp') return;
            const next = cloneICDoc(currentDoc);
            const comp = next.components.find(c => c.id === selected.id);
            if (comp && comp.kind === 'lamp') {
                comp.color = e.target.value;
                commitDoc(next);
            }
        });

        $('icResistorOhmsSelect')?.addEventListener('change', e => {
            if (!selected || selected.kind !== 'comp') return;
            const next = cloneICDoc(currentDoc);
            const comp = next.components.find(c => c.id === selected.id);
            if (comp && comp.kind === 'resistor') {
                const rMeta = getResistorMeta(Number(e.target.value));
                comp.ohms = rMeta.ohms;
                comp.label = rMeta.label;
                commitDoc(next);
            }
        });

        $('icCapacitorFaradsSelect')?.addEventListener('change', e => {
            if (!selected || selected.kind !== 'comp') return;
            const next = cloneICDoc(currentDoc);
            const comp = next.components.find(c => c.id === selected.id);
            if (comp && comp.kind === 'capacitor') {
                const cMeta = getCapacitorMeta(Number(e.target.value));
                comp.farads = cMeta.farads;
                comp.label = cMeta.label;
                commitDoc(next);
            }
        });

        $('icDuplicateBtn')?.addEventListener('click', () => {
            if (!selected || selected.kind !== 'comp') return;
            const orig = currentDoc.components.find(c => c.id === selected.id);
            if (!orig) return;
            const next = cloneICDoc(currentDoc);
            const copy = cloneICDoc(orig);
            copy.id = uid(orig.kind);
            copy.position = { x: orig.position.x + 36, y: orig.position.y + 36 };
            next.components.push(copy);
            commitDoc(next);
            selected = { kind: 'comp', id: copy.id };
            recompute();
        });

        function deleteSelected() {
            if (!selected) return;
            const next = cloneICDoc(currentDoc);
            if (selected.kind === 'wire') {
                next.wires = next.wires.filter(w => w.id !== selected.id);
            } else if (selected.kind === 'comp') {
                const cid = selected.id;
                next.components = next.components.filter(c => c.id !== cid);
                next.wires = next.wires.filter(w => !w.from.startsWith(cid + ':') && !w.to.startsWith(cid + ':'));
            }
            selected = null;
            commitDoc(next);
        }

        $('icDeleteBtn')?.addEventListener('click', deleteSelected);

        function syncInspector(signalOnly = false) {
            const card = $('icInspectorCard');
            if (!card) return;
            // Avoid clobbering an open dropdown menu during 33ms background timer updates
            if (signalOnly && document.activeElement && card.contains(document.activeElement) && document.activeElement.tagName === 'SELECT') {
                return;
            }
            if (!selected) {
                card.hidden = true;
                return;
            }

            if (selected.kind === 'wire') {
                const w = currentDoc.wires.find(x => x.id === selected.id);
                if (!w) {
                    selected = null;
                    card.hidden = true;
                    return;
                }
                card.hidden = false;
                const bendCount = w.waypoints ? w.waypoints.length : 0;
                $('icInspectorTitle').textContent = bendCount ? `Selected Bench Wire (${bendCount} joint${bendCount === 1 ? '' : 's'})` : 'Selected Bench Wire';
                const v = evalData.pinValues.get(w.from);
                $('icInspectorMeta').textContent = `Connects ${w.from} ↔ ${w.to} · Signal: ${v === 1 ? 'HIGH (+5V)' : v === 0 ? 'LOW (0V)' : 'OPEN'}. Drag any joint handle or wire segment to reroute.`;
                $('icLampColorWrap').hidden = true;
                if ($('icDatasheetLink')) $('icDatasheetLink').hidden = true;
                if ($('icResistorWrap')) $('icResistorWrap').hidden = true;
                if ($('icCapacitorWrap')) $('icCapacitorWrap').hidden = true;
                if (bendCount > 0) {
                    $('icToggleSelectedBtn').hidden = false;
                    $('icToggleSelectedBtn').textContent = '↺ Reset Wire Bends (Auto-Route)';
                } else {
                    $('icToggleSelectedBtn').hidden = true;
                }
                $('icPinTableWrap').hidden = true;
                $('icDuplicateBtn').hidden = true;
                if ($('icRotateBtn')) $('icRotateBtn').hidden = true;
                return;
            }

            const comp = currentDoc.components.find(c => c.id === selected.id);
            if (!comp) {
                selected = null;
                card.hidden = true;
                return;
            }

            card.hidden = false;
            $('icDuplicateBtn').hidden = false;
            if ($('icRotateBtn')) $('icRotateBtn').hidden = false;
            $('icLampColorWrap').hidden = comp.kind !== 'lamp';
            if ($('icResistorWrap')) $('icResistorWrap').hidden = comp.kind !== 'resistor';
            if ($('icCapacitorWrap')) $('icCapacitorWrap').hidden = comp.kind !== 'capacitor';
            $('icToggleSelectedBtn').hidden = !['switch', 'pushbutton', 'spdt', 'clock', 'dip4', 'logic_state', 'pulser', 'hex_input'].includes(comp.kind);
            $('icPinTableWrap').hidden = comp.kind !== 'ic';
            const dsLink = $('icDatasheetLink');
            if (dsLink) dsLink.hidden = true;

            if (comp.kind === 'ic') {
                const spec = IC_CATALOG[comp.model];
                const dsApi = root.LogicICDatasheets;
                const dsInfo = dsApi && typeof dsApi.getDatasheetInfo === 'function'
                    ? dsApi.getDatasheetInfo(comp.model, spec)
                    : null;
                if (dsLink && dsInfo) {
                    dsLink.href = dsInfo.url;
                    dsLink.textContent = `📄 Open Datasheet (${dsInfo.part}) ↗`;
                    dsLink.title = `Open ${dsInfo.source} datasheet for ${dsInfo.part} in a new tab`;
                    dsLink.hidden = false;
                }
                const st = evalData.icStates.get(comp.id);
                const vccPin = spec.vccPin || 14;
                const gndPin = spec.gndPin || 7;
                const pinCount = spec.pinCount || 14;
                $('icInspectorTitle').textContent = `IC ${spec.model} (${spec.partNumber} · ${pinCount}-Pin DIP)`;
                const live555 = (comp.model === 'NE555' && st?.powered && st.msiSummary) ? ` · Live: ${st.msiSummary}` : '';
                $('icInspectorMeta').textContent = `${spec.description} · Pin ${vccPin} = VCC (+5V), Pin ${gndPin} = GND (0V) · Icc ≈ ${spec.iccMa || 8} mA, tpd ≈ ${spec.tpdNs || 10} ns${live555}.`;

                const badge = $('icPowerBadge');
                if (st?.reversePower) {
                    badge.textContent = '⚠ REVERSE POWER';
                    badge.style.color = '#ff5a52';
                } else if (st?.powered) {
                    badge.textContent = '✓ POWERED (5V)';
                    badge.style.color = '#37e0a1';
                } else {
                    badge.textContent = `UNPOWERED (Wire ${vccPin} & ${gndPin})`;
                    badge.style.color = '#f6b944';
                }

                const grid = $('icPinoutGrid');
                const pins = getComponentPins(comp);
                const reusePills = grid.dataset.compId === comp.id && grid.children.length === pins.length;
                if (!reusePills) {
                    grid.replaceChildren();
                    grid.dataset.compId = comp.id;
                }
                for (let pi = 0; pi < pins.length; pi++) {
                    const p = pins[pi];
                    const v = evalData.pinValues.get(p.key);
                    const cls = 'ic-pin-pill'
                        + (v === 1 ? ' is-high' : v === 0 ? ' is-low' : ' is-open')
                        + (p.pinNumber === vccPin ? ' is-vcc' : '')
                        + (p.pinNumber === gndPin ? ' is-gnd' : '');
                    const rightText = p.pinNumber === vccPin
                        ? `VCC (${v === 1 ? '5V' : v === 0 ? '0V' : 'OPEN'})`
                        : p.pinNumber === gndPin
                        ? `GND (${v === 0 ? '0V' : v === 1 ? '5V' : 'OPEN'})`
                        : v === 1
                        ? '1 (5V)'
                        : v === 0
                        ? '0 (0V)'
                        : 'OPEN';
                    if (reusePills) {
                        const pill = grid.children[pi];
                        if (pill.className !== cls) pill.className = cls;
                        const right = pill.lastElementChild;
                        if (right && right.textContent !== rightText) right.textContent = rightText;
                    } else {
                        const pill = document.createElement('div');
                        pill.className = cls;
                        const left = document.createElement('span');
                        const pinLbl = spec.pinLabels && spec.pinLabels[p.pinNumber];
                        left.textContent = pinLbl ? `Pin ${p.pinNumber} (${pinLbl})` : `Pin ${p.pinNumber}`;
                        const right = document.createElement('strong');
                        right.textContent = rightText;
                        pill.append(left, right);
                        grid.appendChild(pill);
                    }
                }
            } else if (comp.kind === 'battery') {
                $('icInspectorTitle').textContent = '5V DC Bench Battery';
                $('icInspectorMeta').textContent = 'Supplies +5V (Logic 1) on the right red (+) terminal and 0V GND (Logic 0) on the left (−) terminal. Connect (+) to IC Pin 14/16 and (−) to IC Pin 7/8.';
            } else if (comp.kind === 'switch') {
                $('icInspectorTitle').textContent = `Toggle Switch (${comp.closed ? 'CLOSED / ON' : 'OPEN / OFF'})`;
                $('icInspectorMeta').textContent = 'Click directly on the switch on the bench (or press Space) to flip between HIGH (1) and LOW (0).';
                $('icToggleSelectedBtn').textContent = comp.closed ? 'Flip Switch → OFF (0)' : 'Flip Switch → ON (1)';
            } else if (comp.kind === 'dip4') {
                const b = comp.bits || [0, 0, 0, 0];
                const val = (b[0] ? 1 : 0) | (b[1] ? 2 : 0) | (b[2] ? 4 : 0) | (b[3] ? 8 : 0);
                $('icInspectorTitle').textContent = `4-Channel DIP Switch Bank (Value: ${val} / 0x${val.toString(16).toUpperCase()})`;
                $('icInspectorMeta').textContent = `Click individual rockers B0–B3 on the bench to toggle bits [${b[3]},${b[2]},${b[1]},${b[0]}], or press Space to increment the 4-bit binary word.`;
                $('icToggleSelectedBtn').textContent = `Increment 4-Bit Word (${val} → ${(val + 1) & 15})`;
            } else if (comp.kind === 'probe') {
                const pst = evalData.probeStates?.get(comp.id);
                const status = pst?.conflict ? 'SHORT CONFLICT' : pst?.val === 1 ? 'HIGH (+5V)' : pst?.val === 0 ? 'LOW (0V GND)' : 'Hi-Z (Floating)';
                $('icInspectorTitle').textContent = `Digital Logic Probe (${status})`;
                $('icInspectorMeta').textContent = 'High-impedance logic test probe that measures live TTL voltage levels without loading the circuit.';
            } else if (comp.kind === 'resistor') {
                const rMeta = getResistorMeta(comp.ohms);
                const valA = evalData.pinValues.get(`${comp.id}:a`);
                const valB = evalData.pinValues.get(`${comp.id}:b`);
                const fmtPin = v => (v === 1 ? 'HIGH (+5V)' : v === 0 ? 'LOW (0V)' : 'OPEN');
                const iMa = (valA !== null && valB !== null && valA !== valB) ? (5000 / rMeta.ohms) : 0;
                const iStr = iMa > 0 ? ` · Current ≈ ${iMa >= 1 ? iMa.toFixed(1) : iMa.toFixed(2)} mA` : '';
                $('icInspectorTitle').textContent = `${rMeta.label} Resistor`;
                $('icInspectorMeta').textContent = `${rMeta.names} · Lead A: ${fmtPin(valA)}, Lead B: ${fmtPin(valB)}${iStr}. Safe for LED current limiting, pull-ups, pull-downs, and voltage dividers.`;
                if ($('icResistorOhmsSelect')) $('icResistorOhmsSelect').value = String(rMeta.ohms);
            } else if (comp.kind === 'capacitor') {
                const cMeta = getCapacitorMeta(comp.farads);
                const valA = evalData.pinValues.get(`${comp.id}:a`);
                const valB = evalData.pinValues.get(`${comp.id}:b`);
                const fmtPin = v => (v === 1 ? 'HIGH (+5V)' : v === 0 ? 'LOW (0V)' : 'OPEN');
                const charged = valA !== null && valB !== null && valA !== valB;
                const qUc = charged ? (cMeta.farads * 5 * 1e6) : 0;
                const qStr = charged ? ` · Charged 5.0V (Q = ${qUc >= 1 ? qUc.toFixed(1) + ' µC' : (qUc * 1e3).toFixed(0) + ' nC'})` : ' · 0V (Discharged)';
                $('icInspectorTitle').textContent = `${cMeta.label} Capacitor`;
                $('icInspectorMeta').textContent = `${cMeta.kindLabel} · Plate A: ${fmtPin(valA)}, Plate B: ${fmtPin(valB)}${qStr}. DC-blocking for decoupling, debounce, and RC timing.`;
                if ($('icCapacitorFaradsSelect')) $('icCapacitorFaradsSelect').value = cMeta.key;
            } else if (comp.kind === 'lamp') {
                const lst = evalData.lampStates.get(comp.id);
                if (lst?.lit) {
                    $('icInspectorTitle').textContent = `Indicator Lamp (${comp.label || 'LED'} — ILLUMINATED · 5V → GND)`;
                    $('icInspectorMeta').textContent = '✓ Closed Circuit Conducting: Anode (+) receives +5V (Logic 1) and Cathode (−) is connected to 0V GND.';
                } else if (lst?.reason === 'open_cathode') {
                    $('icInspectorTitle').textContent = `Indicator Lamp (${comp.label || 'LED'} — OFF: OPEN GND)`;
                    $('icInspectorMeta').textContent = '⚠ Open Circuit: Anode (+) is HIGH (+5V), but Cathode (−) is NOT grounded! A lamp cannot work without connecting its negative terminal to GND (0V) or Battery (−).';
                } else if (lst?.reason === 'open_anode') {
                    $('icInspectorTitle').textContent = `Indicator Lamp (${comp.label || 'LED'} — OFF: OPEN ANODE)`;
                    $('icInspectorMeta').textContent = '⚠ Open Circuit: Cathode (−) is connected to GND, but Anode (+) is left floating. Connect Anode (+) to an IC output pin or +5V.';
                } else if (lst?.reason === 'reverse_bias') {
                    $('icInspectorTitle').textContent = `Indicator Lamp (${comp.label || 'LED'} — OFF: REVERSED)`;
                    $('icInspectorMeta').textContent = '⚠ Reverse Polarity: Cathode (−) is at +5V while Anode (+) is at 0V. The diode blocks reverse current.';
                } else if (lst?.reason === 'no_diff_high') {
                    $('icInspectorTitle').textContent = `Indicator Lamp (${comp.label || 'LED'} — OFF: 0V DROP)`;
                    $('icInspectorMeta').textContent = 'Both Anode (+) and Cathode (−) are at +5V. Current requires a potential difference to flow.';
                } else if (lst?.reason === 'low_input') {
                    $('icInspectorTitle').textContent = `Indicator Lamp (${comp.label || 'LED'} — OFF: LOGIC 0)`;
                    $('icInspectorMeta').textContent = 'Cathode (−) is grounded, but Anode (+) is driven LOW (0V). The lamp will turn ON when the driving gate outputs HIGH (+5V).';
                } else {
                    $('icInspectorTitle').textContent = `Indicator Lamp (${comp.label || 'LED'} — OFF)`;
                    $('icInspectorMeta').textContent = 'Lights up when Anode (+) is driven HIGH (5V) and Cathode (−) returns to GND (0V) or Battery (−).';
                }
                $('icLampColorSelect').value = comp.color || 'emerald';
            } else if (comp.kind === 'gnd') {
                $('icInspectorTitle').textContent = 'Ground Terminal (0V)';
                $('icInspectorMeta').textContent = 'Provides a 0V (Logic 0) ground return path for IC Pin 7 and Lamp cathodes.';
            } else if (comp.kind === 'clock') {
                $('icInspectorTitle').textContent = '1 Hz Clock Pulse Generator';
                $('icInspectorMeta').textContent = 'Automatically oscillates between LOW (0V) and HIGH (+5V) every 0.5 seconds.';
                $('icToggleSelectedBtn').textContent = 'Step Clock Pulse (0 ↔ 1)';
            } else if (comp.kind === 'seg7') {
                const sst = evalData.segStates.get(comp.id);
                const hex = sst?.value !== null && sst?.value !== undefined ? sst.value.toString(16).toUpperCase() : '—';
                $('icInspectorTitle').textContent = `BCD 7-Segment Display (Showing: ${hex})`;
                $('icInspectorMeta').textContent = 'Decodes 4 binary inputs A (Bit 0), B (Bit 1), C (Bit 2), D (Bit 3) into hexadecimal digits 0–F.';
            } else if (comp.kind === 'logic_state') {
                const v = comp.value ? 1 : 0;
                $('icInspectorTitle').textContent = `LOGICSTATE Source (${v === 1 ? 'HIGH · 1' : 'LOW · 0'})`;
                $('icInspectorMeta').textContent = 'Proteus-style interactive digital logic source. Drives strong 5V (1) or strong 0V (0) directly with zero pull-down wiring.';
                $('icToggleSelectedBtn').textContent = v === 1 ? 'Toggle State → 0 (LOW)' : 'Toggle State → 1 (HIGH)';
            } else if (comp.kind === 'pulser') {
                $('icInspectorTitle').textContent = `Debounced Logic Pulser (${comp.value ? 'HIGH' : 'IDLE 0'})`;
                $('icInspectorMeta').textContent = 'Click directly on the pulser (or press Space) to emit a clean single 0 → 1 → 0 clock edge for flip-flops, counters, and shift registers.';
                $('icToggleSelectedBtn').textContent = 'Fire Single Clock Pulse (0 → 1 → 0)';
            } else if (comp.kind === 'hex_input') {
                const hv = (comp.value || 0) & 0x0f;
                const hx = hv.toString(16).toUpperCase();
                $('icInspectorTitle').textContent = `Hex 0–F Keypad (0x${hx} · ${hv.toString(2).padStart(4, '0')})`;
                $('icInspectorMeta').textContent = 'Click + or − directly on the keypad to drive 4-bit binary outputs B0 (LSB) through B3 (MSB).';
                $('icToggleSelectedBtn').textContent = `Increment Hex (0x${hx} → 0x${((hv + 1) & 15).toString(16).toUpperCase()})`;
            } else if (comp.kind === 'logic_bar') {
                const bst = evalData.barStates?.get(comp.id);
                const hexStr = bst?.connected ? `0x${bst.byte.toString(16).toUpperCase().padStart(2, '0')} (${bst.byte})` : 'Unconnected';
                $('icInspectorTitle').textContent = `8-Bit LED Bus Bar (${hexStr})`;
                $('icInspectorMeta').textContent = 'Monitors up to 8 digital lines D0–D7 simultaneously with individual LED bars and live hexadecimal bus value.';
            } else if (comp.kind === 'pushbutton') {
                $('icInspectorTitle').textContent = `Momentary Push Button (${comp.pressed ? 'PRESSED' : 'OPEN'})`;
                $('icInspectorMeta').textContent = 'Normally-open tactile push button. Press and hold directly on the bench to close the contact, or press Space to pulse.';
                $('icToggleSelectedBtn').textContent = 'Press & Pulse Button (NO)';
            } else if (comp.kind === 'spdt') {
                const isB = Boolean(comp.throwIndex);
                $('icInspectorTitle').textContent = `SPDT Selector Switch (Throw ${isB ? 'B' : 'A'})`;
                $('icInspectorMeta').textContent = 'Single-Pole Double-Throw selector switch. Connects Common (COM) to either Throw A (top) or Throw B (bottom).';
                $('icToggleSelectedBtn').textContent = isB ? 'Flip Selector → Throw A' : 'Flip Selector → Throw B';
            } else if (comp.kind === 'vcc') {
                $('icInspectorTitle').textContent = '+5V VCC Power Rail Terminal';
                $('icInspectorMeta').textContent = 'Supplies a strong regulated +5V (Logic 1) rail for IC VCC pins, switches, push buttons, and active-low tie-ups.';
            } else if (comp.kind === 'buzzer') {
                const bst = evalData.buzzerStates?.get(comp.id);
                $('icInspectorTitle').textContent = `Piezo Digital Buzzer (${bst?.active ? 'SOUNDING ♪' : bst?.reason === 'open_neg' ? 'OFF · NO GND' : 'SILENT'})`;
                $('icInspectorMeta').textContent = 'Activates with visual acoustic rings when (+) is driven HIGH (+5V) and (−) returns to 0V GND.';
            } else if (comp.kind === 'traffic_led') {
                const tst = evalData.trafficStates?.get(comp.id);
                const activeList = [tst?.r ? 'RED' : null, tst?.y ? 'AMBER' : null, tst?.g ? 'GREEN' : null].filter(Boolean);
                $('icInspectorTitle').textContent = `3-LED Signal Tower (${activeList.length ? activeList.join(' + ') : 'ALL OFF'})`;
                $('icInspectorMeta').textContent = 'Three independent status LEDs (Red R, Amber Y, Green G) sharing a common cathode GND pin at the base.';
            }
        }

        let _summaryKey = '';
        let _summaryRows = [];

        function syncSidebarSummary(signalOnly = false) {
            const wrap = $('icActiveSummaryList');
            const badge = $('icBenchStatusBadge');
            if (!wrap || !badge) return;

            const ics = currentDoc.components.filter(c => c.kind === 'ic');
            const lamps = currentDoc.components.filter(c => c.kind === 'lamp');

            if (evalData.anyReverse) {
                badge.textContent = '⚠ Reverse Polarity';
                badge.style.color = '#ff5a52';
            } else if (evalData.anyShort) {
                badge.textContent = '⚠ +5V/GND Short';
                badge.style.color = '#ff5a52';
            } else if (ics.length > 0 && ics.every(c => evalData.icStates.get(c.id)?.powered)) {
                badge.textContent = '✓ All ICs Powered';
                badge.style.color = '#37e0a1';
            } else if (ics.length > 0) {
                badge.textContent = '⚡ Unpowered IC';
                badge.style.color = '#f6b944';
            } else {
                badge.textContent = 'Bench Ready';
                badge.style.color = '#3dd9ff';
            }

            const nextKey = `${ics.map(c => c.id + ':' + c.model).join(',')}|${lamps.map(c => c.id + ':' + (c.label || '')).join(',')}`;
            if (signalOnly && nextKey === _summaryKey && _summaryRows.length === ics.length + lamps.length) {
                let idx = 0;
                for (let i = 0; i < ics.length; i++, idx++) {
                    const ic = ics[i];
                    const spec = IC_CATALOG[ic.model];
                    const st = evalData.icStates.get(ic.id);
                    const el = _summaryRows[idx];
                    const txt = st?.reversePower
                        ? '⚠ Reverse VCC/GND'
                        : st?.powered
                        ? `✓ ${st.msiSummary || 'Powered (5V)'}`
                        : `Unpowered (Pin ${spec.vccPin || 14}/${spec.gndPin || 7})`;
                    const col = st?.reversePower ? '#ff5a52' : st?.powered ? '#37e0a1' : '#f6b944';
                    if (el.textContent !== txt) el.textContent = txt;
                    if (el.style.color !== col) el.style.color = col;
                }
                for (let i = 0; i < lamps.length; i++, idx++) {
                    const lamp = lamps[i];
                    const lst = evalData.lampStates.get(lamp.id);
                    const el = _summaryRows[idx];
                    const txt = lst?.lit
                        ? '✓ ON (5V → GND)'
                        : lst?.reason === 'open_cathode'
                        ? '⚠ Open Cathode (No GND)'
                        : lst?.reason === 'reverse_bias'
                        ? '⚠ Reverse Bias'
                        : 'OFF (0V)';
                    const col = lst?.lit ? '#37e0a1' : lst?.reason === 'open_cathode' ? '#f6b944' : lst?.reason === 'reverse_bias' ? '#ff5a52' : '#8fa0b5';
                    if (el.textContent !== txt) el.textContent = txt;
                    if (el.style.color !== col) el.style.color = col;
                }
                return;
            }

            wrap.replaceChildren();
            _summaryKey = nextKey;
            _summaryRows = [];

            if (!ics.length && !lamps.length) {
                const empty = document.createElement('div');
                empty.className = 'ic-summary-item';
                empty.innerHTML = '<span>No ICs placed yet</span><small style="color:#8fa0b5;">Pick a 74xx IC or Preset above</small>';
                wrap.appendChild(empty);
                return;
            }

            for (const ic of ics) {
                const spec = IC_CATALOG[ic.model];
                const st = evalData.icStates.get(ic.id);
                const row = document.createElement('div');
                row.className = 'ic-summary-item';
                const left = document.createElement('span');
                const metaTag = spec.msi ? spec.gateType : `${spec.gateType} (${spec.fanIn}-in)`;
                left.innerHTML = `<strong>${ic.model}</strong> · <small style="color:#96a5ba;">${metaTag}</small>`;
                const right = document.createElement('strong');
                right.textContent = st?.reversePower
                    ? '⚠ Reverse VCC/GND'
                    : st?.powered
                    ? `✓ ${st.msiSummary || 'Powered (5V)'}`
                    : `Unpowered (Pin ${spec.vccPin || 14}/${spec.gndPin || 7})`;
                right.style.color = st?.reversePower ? '#ff5a52' : st?.powered ? '#37e0a1' : '#f6b944';
                row.append(left, right);
                row.style.cursor = 'pointer';
                row.addEventListener('click', () => {
                    selected = { kind: 'comp', id: ic.id };
                    syncInspector();
                    scheduleRender();
                });
                wrap.appendChild(row);
                _summaryRows.push(right);
            }

            for (const lamp of lamps) {
                const lst = evalData.lampStates.get(lamp.id);
                const row = document.createElement('div');
                row.className = 'ic-summary-item';
                const left = document.createElement('span');
                left.innerHTML = `<strong>${lamp.label || 'LED'}</strong> · <small style="color:#96a5ba;">Indicator</small>`;
                const right = document.createElement('strong');
                right.textContent = lst?.lit
                    ? '✓ ON (5V → GND)'
                    : lst?.reason === 'open_cathode'
                    ? '⚠ Open Cathode (No GND)'
                    : lst?.reason === 'reverse_bias'
                    ? '⚠ Reverse Bias'
                    : 'OFF (0V)';
                right.style.color = lst?.lit ? '#37e0a1' : lst?.reason === 'open_cathode' ? '#f6b944' : lst?.reason === 'reverse_bias' ? '#ff5a52' : '#8fa0b5';
                row.append(left, right);
                row.style.cursor = 'pointer';
                row.addEventListener('click', () => {
                    selected = { kind: 'comp', id: lamp.id };
                    syncInspector();
                    scheduleRender();
                });
                wrap.appendChild(row);
                _summaryRows.push(right);
            }
        }

        function syncFooter() {
            const ics = currentDoc.components.filter(c => c.kind === 'ic');
            const poweredCount = ics.filter(c => evalData.icStates.get(c.id)?.powered).length;
            const switches = currentDoc.components.filter(c => ['switch', 'pushbutton', 'spdt', 'dip4', 'logic_state', 'pulser', 'hex_input'].includes(c.kind));
            const lampsLit = currentDoc.components.filter(c => c.kind === 'lamp' && evalData.lampStates.get(c.id)?.lit).length
                + currentDoc.components.filter(c => c.kind === 'traffic_led').reduce((acc, c) => {
                    const t = evalData.trafficStates?.get(c.id);
                    return acc + (t ? (t.r ? 1 : 0) + (t.y ? 1 : 0) + (t.g ? 1 : 0) : 0);
                }, 0);

            $('icStatChips').textContent = String(ics.length);
            $('icStatPowered').textContent = `${poweredCount}/${ics.length}`;
            $('icStatSwitches').textContent = String(switches.length);
            $('icStatLamps').textContent = String(lampsLit);
            $('icStatWires').textContent = String(currentDoc.wires.length);
            if ($('icStatCurrent') && evalData.telemetry) {
                $('icStatCurrent').textContent = `${evalData.telemetry.iccMa.toFixed(1)} mA`;
            }
            if ($('icStatPower') && evalData.telemetry) {
                $('icStatPower').textContent = `${evalData.telemetry.powerMw.toFixed(0)} mW`;
            }
            if ($('icStatDelay') && evalData.telemetry) {
                $('icStatDelay').textContent = `${evalData.telemetry.propagationDelayNs} ns`;
            }

            const statusEl = $('icStatStatus');
            if (evalData.anyReverse) {
                statusEl.className = 'logic-status-err';
                statusEl.textContent = '⚠ Fault: VCC/GND Reverse Polarity';
            } else if (evalData.anyShort) {
                statusEl.className = 'logic-status-err';
                statusEl.textContent = '⚠ Fault: +5V shorted to GND';
            } else if (evalData.isOscillating) {
                statusEl.className = 'logic-status-warn';
                statusEl.textContent = '⚠ Apparent Oscillation Detected';
            } else if (ics.length > 0 && poweredCount < ics.length) {
                statusEl.className = 'logic-status-warn';
                statusEl.textContent = '⚡ Connect VCC → +5V & GND → 0V (or enable Auto-Power)';
            } else {
                statusEl.className = 'logic-status-ok';
                statusEl.textContent = '✓ Bench Ready';
            }
        }

        // Spatial-indexed O(1) hit-testing helpers (smooth at 256-512+ wires & 1000+ pins!)
        const PIN_CELL = 64;
        let _pinGridRef = null;
        let _pinGridMap = null;
        let _wireMapDocRef = null;
        let _wireMapLen = -1;
        let _wireMapCache = null;

        function getPinSpatialGrid() {
            if (_pinGridRef === evalData.pins && _pinGridMap) return _pinGridMap;
            const grid = new Map();
            for (const p of evalData.pins.values()) {
                const ck = spatialKey(Math.floor(p.x / PIN_CELL), Math.floor(p.y / PIN_CELL));
                let list = grid.get(ck);
                if (!list) {
                    list = [];
                    grid.set(ck, list);
                }
                list.push(p);
            }
            _pinGridRef = evalData.pins;
            _pinGridMap = grid;
            return grid;
        }

        function getWireLookupMap() {
            if (_wireMapDocRef === currentDoc.wires && _wireMapLen === currentDoc.wires.length && _wireMapCache) {
                return _wireMapCache;
            }
            const map = new Map();
            for (let i = 0; i < currentDoc.wires.length; i++) {
                map.set(currentDoc.wires[i].id, currentDoc.wires[i]);
            }
            _wireMapDocRef = currentDoc.wires;
            _wireMapLen = currentDoc.wires.length;
            _wireMapCache = map;
            return map;
        }

        function findNearestPin(worldPt, maxDist = 16 / renderer.view.zoom) {
            const grid = getPinSpatialGrid();
            const r = Math.max(1, maxDist);
            const cx1 = Math.floor((worldPt.x - r) / PIN_CELL);
            const cx2 = Math.floor((worldPt.x + r) / PIN_CELL);
            const cy1 = Math.floor((worldPt.y - r) / PIN_CELL);
            const cy2 = Math.floor((worldPt.y + r) / PIN_CELL);
            let best = null;
            let bestDist = maxDist;
            for (let cx = cx1; cx <= cx2; cx++) {
                for (let cy = cy1; cy <= cy2; cy++) {
                    const list = grid.get(spatialKey(cx, cy));
                    if (!list) continue;
                    for (let i = 0; i < list.length; i++) {
                        const p = list[i];
                        const d = Math.hypot(p.x - worldPt.x, p.y - worldPt.y);
                        if (d < bestDist) {
                            bestDist = d;
                            best = p;
                        }
                    }
                }
            }
            return best;
        }

        function findHitComponent(worldPt) {
            for (let i = currentDoc.components.length - 1; i >= 0; i--) {
                const c = currentDoc.components[i];
                const b = getComponentBounds(c);
                if (worldPt.x >= b.x && worldPt.x <= b.x + b.w && worldPt.y >= b.y && worldPt.y <= b.y + b.h) {
                    return c;
                }
            }
            return null;
        }

        function distToSegment(pt, a, b) {
            const dx = b.x - a.x;
            const dy = b.y - a.y;
            const len2 = dx * dx + dy * dy;
            if (len2 < 1e-6) return Math.hypot(pt.x - a.x, pt.y - a.y);
            const t = Math.max(0, Math.min(1, ((pt.x - a.x) * dx + (pt.y - a.y) * dy) / len2));
            return Math.hypot(pt.x - (a.x + t * dx), pt.y - (a.y + t * dy));
        }

        function findHitWire(worldPt, tol = Math.min(10, 7 / renderer.view.zoom)) {
            const wireGeom = renderer.getWireGeometry(currentDoc, evalData);
            if (wireGeom.wireGrid) {
                const wireById = getWireLookupMap();
                const seen = new Set();
                const cx1 = Math.floor((worldPt.x - tol) / WIRE_CELL);
                const cx2 = Math.floor((worldPt.x + tol) / WIRE_CELL);
                const cy1 = Math.floor((worldPt.y - tol) / WIRE_CELL);
                const cy2 = Math.floor((worldPt.y + tol) / WIRE_CELL);
                for (let cx = cx1; cx <= cx2; cx++) {
                    for (let cy = cy1; cy <= cy2; cy++) {
                        const ids = wireGeom.wireGrid.get(spatialKey(cx, cy));
                        if (!ids) continue;
                        for (let k = 0; k < ids.length; k++) {
                            const wid = ids[k];
                            if (seen.has(wid)) continue;
                            seen.add(wid);
                            const w = wireById.get(wid);
                            if (!w) continue;
                            const pts = wireGeom.routes.get(wid) || [];
                            for (let i = 1; i < pts.length; i++) {
                                const a = pts[i - 1];
                                const b = pts[i];
                                if (distToSegment(worldPt, a, b) <= tol) {
                                    return {
                                        wire: w,
                                        segA: { ...a },
                                        segB: { ...b },
                                        verticalSegment: Math.abs(a.x - b.x) < 1e-4
                                    };
                                }
                            }
                        }
                    }
                }
                return null;
            }
            for (const w of currentDoc.wires) {
                const pts = wireGeom.routes.get(w.id) || [];
                for (let i = 1; i < pts.length; i++) {
                    const a = pts[i - 1];
                    const b = pts[i];
                    if (distToSegment(worldPt, a, b) <= tol) {
                        const isVert = Math.abs(a.x - b.x) < 1e-4;
                        return {
                            wire: w,
                            segA: { ...a },
                            segB: { ...b },
                            verticalSegment: isVert
                        };
                    }
                }
            }
            return null;
        }

        const isPlacementTool = t => Boolean(IC_CATALOG[t] || [
            'battery', 'vcc', 'switch', 'pushbutton', 'spdt', 'dip4', 'probe', 'resistor', 'capacitor', 'lamp',
            'buzzer', 'traffic_led', 'gnd', 'clock', 'seg7', 'logic_state', 'pulser', 'hex_input', 'logic_bar'
        ].includes(t));

        // Canvas Pointer Interactions
        canvas.addEventListener('pointerdown', e => {
            if (e.button !== 0 && e.pointerType === 'mouse') {
                if (e.button === 2) {
                    clearWireDraft();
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
                clearWireDraft();
                scheduleRender();
                return;
            }

            const worldPt = renderer.world(e.clientX, e.clientY);
            cursorWorld = worldPt;

            if (tool === 'pan') {
                dragState = {
                    type: 'pan',
                    startClientX: e.clientX,
                    startClientY: e.clientY,
                    startPanX: renderer.view.panX,
                    startPanY: renderer.view.panY
                };
                return;
            }

            if (isPlacementTool(tool)) {
                const snap = $('icSnapToggle')?.checked && !e.shiftKey;
                const pos = snapICPoint(worldPt, snap);
                const next = cloneICDoc(currentDoc);
                const comp = createICComponent(tool, pos.x, pos.y, { rotation: placementRotation });
                next.components.push(comp);
                autoConnectDroppedComponent(next, comp.id);
                commitDoc(next);
                selected = { kind: 'comp', id: comp.id };
                if (!$('icRepeatToggle')?.checked) {
                    setTool('select');
                }
                recompute();
                return;
            }

            // Check draggable joint handle on currently selected wire first (when not mid-wiring)
            if (!wireStartPin && selected && selected.kind === 'wire') {
                const selWire = currentDoc.wires.find(w => w.id === selected.id);
                if (selWire && selWire.waypoints && selWire.waypoints.length) {
                    const handleTol = (e.pointerType === 'touch' ? 18 : 11) / renderer.view.zoom;
                    let hitIdx = -1;
                    let bestD = handleTol;
                    selWire.waypoints.forEach((pt, idx) => {
                        const d = Math.hypot(worldPt.x - pt.x, worldPt.y - pt.y);
                        if (d <= bestD) {
                            bestD = d;
                            hitIdx = idx;
                        }
                    });
                    if (hitIdx !== -1) {
                        dragState = {
                            type: 'moveWireJoint',
                            id: selWire.id,
                            jointIndex: hitIdx,
                            startClientX: e.clientX,
                            startClientY: e.clientY,
                            baseDoc: cloneICDoc(currentDoc),
                            moved: false
                        };
                        scheduleRender();
                        return;
                    }
                }
            }

            // Check pin hit first (for wiring in both 'select' and 'wire' tools)
            const pinRadius = ((tool === 'wire' || wireStartPin)
                ? (e.pointerType === 'touch' ? 24 : 16)
                : (e.pointerType === 'touch' ? 16 : 11)) / renderer.view.zoom;
            const wireRadius = (e.pointerType === 'touch' ? 14 : 8) / renderer.view.zoom;
            const hitPin = findNearestPin(worldPt, pinRadius);
            if (hitPin) {
                if (wireStartPin && wireStartPin.key !== hitPin.key) {
                    const next = cloneICDoc(currentDoc);
                    if (connectICWire(next, wireStartPin.key, hitPin.key, [...wireDraftJoints])) {
                        commitDoc(next);
                    }
                    clearWireDraft();
                    recompute();
                    return;
                }
                selected = null;
                wireStartPin = hitPin;
                wireDraftJoints = [];
                dragState = {
                    type: 'wireDrag',
                    startPin: hitPin,
                    startClientX: e.clientX,
                    startClientY: e.clientY
                };
                setHint('Click empty space to place bend joints, or click a target pin/wire to connect (Backspace undoes bend, Esc cancels).');
                scheduleRender();
                return;
            }

            const hitW = findHitWire(worldPt, wireRadius);
            const hitComp = findHitComponent(worldPt);

            // If actively wiring: clicking empty space ALWAYS places a bend joint (never silently shorts
            // onto passing wires like CLK!). Hold Shift+Click on an existing wire to intentionally tap it.
            if (wireStartPin) {
                if (e.shiftKey && hitW) {
                    const targetKey = hitW.wire.from !== wireStartPin.key ? hitW.wire.from : hitW.wire.to;
                    if (targetKey && targetKey !== wireStartPin.key) {
                        const next = cloneICDoc(currentDoc);
                        const jPt = hitW.verticalSegment
                            ? { x: hitW.segA.x, y: Math.round(worldPt.y / GRID) * GRID }
                            : { x: Math.round(worldPt.x / GRID) * GRID, y: hitW.segA.y };
                        if (connectICWire(next, wireStartPin.key, targetKey, [...wireDraftJoints, jPt])) {
                            commitDoc(next);
                        }
                        clearWireDraft();
                        recompute();
                        return;
                    }
                }
                if (!hitComp) {
                    const snap = $('icSnapToggle')?.checked && !e.shiftKey;
                    const joint = snapICPoint(worldPt, snap);
                    const last = wireDraftJoints[wireDraftJoints.length - 1];
                    if (!last || Math.hypot(joint.x - last.x, joint.y - last.y) >= 2) {
                        wireDraftJoints.push({ x: joint.x, y: joint.y });
                    }
                    setHint(`Joint #${wireDraftJoints.length} placed · Click space to bend again, click a pin to connect (Shift+Click wire to tap), Backspace undoes, Esc cancels.`);
                    scheduleRender();
                    return;
                }
                if (tool === 'wire' || wireDraftJoints.length > 0) {
                    setHint('Click a pin pad to finish wiring, click empty space to bend around the component, or Esc/Right-click to cancel.');
                    scheduleRender();
                    return;
                }
                clearWireDraft();
            }

            // Check component hit (with instant press-and-hold on Momentary Push Buttons!)
            if (hitComp) {
                selected = { kind: 'comp', id: hitComp.id };
                const heldButton = hitComp.kind === 'pushbutton';
                if (heldButton) {
                    hitComp.pressed = true;
                    recompute({ signalOnly: true });
                }
                dragState = {
                    type: 'moveComp',
                    id: hitComp.id,
                    heldButton,
                    startClientX: e.clientX,
                    startClientY: e.clientY,
                    origPos: { ...hitComp.position },
                    baseDoc: cloneICDoc(currentDoc),
                    moved: false
                };
                if (heldButton) {
                    const baseBtn = dragState.baseDoc.components.find(c => c.id === hitComp.id);
                    if (baseBtn) baseBtn.pressed = false;
                }
                syncInspector();
                scheduleRender();
                return;
            }

            // Check wire hit (select and allow dragging the wire segment to reroute!)
            if (hitW) {
                selected = { kind: 'wire', id: hitW.wire.id };
                dragState = {
                    type: 'moveWire',
                    id: hitW.wire.id,
                    startClientX: e.clientX,
                    startClientY: e.clientY,
                    segA: hitW.segA,
                    segB: hitW.segB,
                    verticalSegment: hitW.verticalSegment,
                    baseDoc: cloneICDoc(currentDoc),
                    moved: false
                };
                syncInspector();
                scheduleRender();
                return;
            }

            // Empty canvas drag = pan
            selected = null;
            syncInspector();
            dragState = {
                type: 'pan',
                startClientX: e.clientX,
                startClientY: e.clientY,
                startPanX: renderer.view.panX,
                startPanY: renderer.view.panY
            };
            scheduleRender();
        });

        canvas.addEventListener('pointermove', e => {
            if (activePointers.has(e.pointerId)) {
                activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
            }
            if (pinchState && activePointers.size >= 2) {
                const pts = [...activePointers.values()];
                const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y) || 1;
                const midX = (pts[0].x + pts[1].x) / 2;
                const midY = (pts[0].y + pts[1].y) / 2;
                const nextZoom = Math.max(0.35, Math.min(2.2, pinchState.zoom * (dist / pinchState.dist)));
                const ratio = nextZoom / pinchState.zoom;
                const rect = canvas.getBoundingClientRect();
                const cx = pinchState.midX - rect.left - renderer.width / 2;
                const cy = pinchState.midY - rect.top - renderer.height / 2;
                renderer.view.zoom = nextZoom;
                renderer.view.panX = cx - (cx - pinchState.panX) * ratio + (midX - pinchState.midX);
                renderer.view.panY = cy - (cy - pinchState.panY) * ratio + (midY - pinchState.midY);
                scheduleRender();
                return;
            }

            const worldPt = renderer.world(e.clientX, e.clientY);
            cursorWorld = worldPt;

            if (!dragState) {
                const hp = findNearestPin(worldPt);
                const nextKey = hp ? hp.key : null;
                const hitW = (!hp && !wireStartPin) ? findHitWire(worldPt) : null;
                canvas.style.cursor = (hp || wireStartPin)
                    ? 'crosshair'
                    : hitW
                    ? (hitW.verticalSegment ? 'ew-resize' : 'ns-resize')
                    : 'default';
                if (nextKey !== hoverPinKey) {
                    hoverPinKey = nextKey;
                    scheduleRender();
                } else if (wireStartPin || isPlacementTool(tool)) {
                    scheduleRender();
                }
                return;
            }

            if (dragState.type === 'pan') {
                renderer.view.panX = dragState.startPanX + (e.clientX - dragState.startClientX);
                renderer.view.panY = dragState.startPanY + (e.clientY - dragState.startClientY);
                scheduleRender();
                return;
            }

            if (dragState.type === 'wireDrag') {
                const hp = findNearestPin(worldPt);
                hoverPinKey = hp ? hp.key : null;
                scheduleRender();
                return;
            }

            if (dragState.type === 'moveComp') {
                const distPx = Math.hypot(e.clientX - dragState.startClientX, e.clientY - dragState.startClientY);
                if (distPx > 6) dragState.moved = true;
                if (!dragState.moved) return;

                const dx = (e.clientX - dragState.startClientX) / renderer.view.zoom;
                const dy = (e.clientY - dragState.startClientY) / renderer.view.zoom;
                const snap = $('icSnapToggle')?.checked && !e.shiftKey;
                const nextPos = snapICPoint({ x: dragState.origPos.x + dx, y: dragState.origPos.y + dy }, snap);
                const comp = currentDoc.components.find(c => c.id === dragState.id);
                if (comp && (comp.position.x !== nextPos.x || comp.position.y !== nextPos.y)) {
                    if (dragState.heldButton && comp.pressed) comp.pressed = false;
                    comp.position = nextPos;
                    // Update pin coordinates in place without re-running sequential IC commits on every drag pixel!
                    evalData.pins = allICPins(currentDoc);
                    scheduleRender();
                }
                return;
            }

            if (dragState.type === 'moveWireJoint') {
                const distPx = Math.hypot(e.clientX - dragState.startClientX, e.clientY - dragState.startClientY);
                if (distPx > 3) dragState.moved = true;
                if (!dragState.moved) return;

                const snap = $('icSnapToggle')?.checked && !e.shiftKey;
                const snapped = snapICPoint(worldPt, snap);
                const w = currentDoc.wires.find(x => x.id === dragState.id);
                if (w && w.waypoints && dragState.jointIndex < w.waypoints.length) {
                    w.waypoints[dragState.jointIndex] = { x: snapped.x, y: snapped.y };
                    scheduleRender();
                }
                return;
            }

            if (dragState.type === 'moveWire') {
                const distPx = Math.hypot(e.clientX - dragState.startClientX, e.clientY - dragState.startClientY);
                if (distPx > 4) dragState.moved = true;
                if (!dragState.moved) return;

                const snap = $('icSnapToggle')?.checked && !e.shiftKey;
                const snapped = snapICPoint(worldPt, snap);
                const w = currentDoc.wires.find(x => x.id === dragState.id);
                if (!w) return;
                if (dragState.verticalSegment) {
                    w.waypoints = [
                        { x: snapped.x, y: dragState.segA.y },
                        { x: snapped.x, y: dragState.segB.y }
                    ];
                } else {
                    w.waypoints = [
                        { x: dragState.segA.x, y: snapped.y },
                        { x: dragState.segB.x, y: snapped.y }
                    ];
                }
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

            if (action.type === 'wireDrag') {
                const pinRadius = (e.pointerType === 'touch' ? 24 : 16) / renderer.view.zoom;
                const endPin = findNearestPin(worldPt, pinRadius);
                if (endPin && endPin.key !== action.startPin.key) {
                    const next = cloneICDoc(currentDoc);
                    if (connectICWire(next, action.startPin.key, endPin.key, [...wireDraftJoints])) {
                        commitDoc(next);
                        clearWireDraft();
                        recompute();
                        return;
                    }
                }
                // Dragging from a pin onto empty space ALWAYS drops Joint #1 (never silently splices onto a passing wire!)
                const distPx = Math.hypot(e.clientX - action.startClientX, e.clientY - action.startClientY);
                if (distPx > 14) {
                    const hitC = findHitComponent(worldPt);
                    if (!hitC) {
                        const snap = $('icSnapToggle')?.checked && !e.shiftKey;
                        const joint = snapICPoint(worldPt, snap);
                        wireDraftJoints.push({ x: joint.x, y: joint.y });
                        setHint(`Joint #${wireDraftJoints.length} placed · Click space to bend again, click a pin to connect (Shift+Click wire to tap), Backspace undoes, Esc cancels.`);
                    } else {
                        clearWireDraft();
                    }
                }
                scheduleRender();
                return;
            }

            if (action.type === 'moveComp') {
                if (action.moved) {
                    const comp = currentDoc.components.find(c => c.id === action.id);
                    if (comp && comp.kind === 'pushbutton') comp.pressed = false;
                    autoConnectDroppedComponent(currentDoc, action.id);
                    const movedDoc = cloneICDoc(currentDoc);
                    currentDoc = action.baseDoc;
                    commitDoc(movedDoc);
                } else {
                    const comp = currentDoc.components.find(c => c.id === action.id);
                    if (comp && comp.kind === 'pushbutton') {
                        comp.pressed = false;
                        recompute();
                    } else if (comp && comp.kind === 'spdt') {
                        comp.throwIndex = comp.throwIndex ? 0 : 1;
                        recompute();
                    } else if (comp && comp.kind === 'switch') {
                        comp.closed = !comp.closed;
                        recompute();
                    } else if (comp && comp.kind === 'clock') {
                        comp.value = comp.value ? 0 : 1;
                        recompute();
                    } else if (comp && comp.kind === 'logic_state') {
                        comp.value = comp.value ? 0 : 1;
                        recompute();
                    } else if (comp && comp.kind === 'pulser') {
                        firePulser(comp);
                    } else if (comp && comp.kind === 'hex_input') {
                        const dx = worldPt.x - comp.position.x;
                        const dy = worldPt.y - comp.position.y;
                        const rot = ((comp.rotation || 0) % 360 + 360) % 360;
                        const rad = (-rot * Math.PI) / 180;
                        const localY = dx * Math.sin(rad) + dy * Math.cos(rad);
                        const delta = localY > 22 ? -1 : 1;
                        comp.value = ((comp.value || 0) + delta + 16) & 0x0f;
                        recompute();
                    } else if (comp && comp.kind === 'dip4') {
                        if (!Array.isArray(comp.bits) || comp.bits.length !== 4) comp.bits = [0, 0, 0, 0];
                        const dx = worldPt.x - comp.position.x;
                        const dy = worldPt.y - comp.position.y;
                        const rot = ((comp.rotation || 0) % 360 + 360) % 360;
                        const rad = (-rot * Math.PI) / 180;
                        const localY = dx * Math.sin(rad) + dy * Math.cos(rad);
                        const idx = localY < -36 ? 0 : localY < 0 ? 1 : localY < 36 ? 2 : 3;
                        comp.bits[idx] = comp.bits[idx] ? 0 : 1;
                        recompute();
                    }
                }
                return;
            }

            if (action.type === 'moveWire' || action.type === 'moveWireJoint') {
                if (action.moved) {
                    const movedDoc = cloneICDoc(currentDoc);
                    currentDoc = action.baseDoc;
                    commitDoc(movedDoc);
                }
            }
        }

        function abandonCanvasDrag() {
            activePointers.clear();
            pinchState = null;
            if (dragState) {
                if (dragState.heldButton) {
                    const comp = currentDoc.components.find(c => c.id === dragState.id);
                    if (comp && comp.kind === 'pushbutton' && comp.pressed) {
                        comp.pressed = false;
                        recompute({ signalOnly: true });
                    }
                }
                dragState = null;
                scheduleRender();
            }
        }
        canvas.addEventListener('pointerup', finishPointer);
        window.addEventListener('pointerup', e => {
            if (dragState && dragState.type !== 'toolbarDrag') finishPointer(e);
        });
        canvas.addEventListener('pointercancel', abandonCanvasDrag);
        canvas.addEventListener('lostpointercapture', abandonCanvasDrag);
        canvas.addEventListener('dblclick', e => {
            const worldPt = renderer.world(e.clientX, e.clientY);
            const hitW = findHitWire(worldPt);
            if (hitW && hitW.wire.waypoints && hitW.wire.waypoints.length) {
                const next = cloneICDoc(currentDoc);
                const w = next.wires.find(x => x.id === hitW.wire.id);
                if (w) {
                    w.waypoints = [];
                    commitDoc(next);
                }
            }
        });

        canvas.addEventListener('pointerleave', () => {
            if (!dragState) {
                cursorWorld = null;
                hoverPinKey = null;
                scheduleRender();
            }
        });
        canvas.addEventListener('contextmenu', e => e.preventDefault());

        canvas.addEventListener('wheel', e => {
            e.preventDefault();
            const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
            const nextZoom = Math.max(0.35, Math.min(2.2, renderer.view.zoom * factor));
            const ratio = nextZoom / renderer.view.zoom;
            const rect = canvas.getBoundingClientRect();
            const cx = e.clientX - rect.left - renderer.width / 2;
            const cy = e.clientY - rect.top - renderer.height / 2;
            renderer.view.panX = cx - (cx - renderer.view.panX) * ratio;
            renderer.view.panY = cy - (cy - renderer.view.panY) * ratio;
            renderer.view.zoom = nextZoom;
            scheduleRender();
        }, { passive: false });

        // Keyboard shortcuts when IC mode is active (matching Circuits Lab & Logic Gates Simulator)
        window.addEventListener('keydown', e => {
            if (icMain.hidden) return;
            const tag = document.activeElement?.tagName;
            if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;

            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
                e.preventDefault();
                if (e.shiftKey) {
                    $('icRedoBtn')?.click();
                } else {
                    $('icUndoBtn')?.click();
                }
                return;
            }
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
                e.preventDefault();
                $('icRedoBtn')?.click();
                return;
            }
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
                e.preventDefault();
                saveICFile();
                return;
            }
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {
                if (selected && selected.kind === 'comp') {
                    e.preventDefault();
                    $('icDuplicateBtn')?.click();
                }
                return;
            }
            if (e.key.toLowerCase() === 'r' && !e.ctrlKey && !e.metaKey) {
                e.preventDefault();
                if (isPlacementTool(tool)) {
                    placementRotation = (placementRotation + 90) % 360;
                    scheduleRender();
                } else if (selected && selected.kind === 'comp') {
                    rotateSelectedComponent();
                }
                return;
            }
            if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'ArrowUp' || e.key === 'ArrowDown') && selected && selected.kind === 'comp') {
                const next = cloneICDoc(currentDoc);
                const comp = next.components.find(c => c.id === selected.id);
                if (comp) {
                    e.preventDefault();
                    const step = e.shiftKey ? 2 : GRID;
                    const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
                    const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
                    comp.position = {
                        x: comp.position.x + dx,
                        y: comp.position.y + dy
                    };
                    autoConnectDroppedComponent(next, comp.id);
                    commitDoc(next);
                }
                return;
            }
            if (e.key === '[' || e.key === ']') {
                const list = currentDoc.components;
                if (!list.length) return;
                e.preventDefault();
                const curIdx = (selected && selected.kind === 'comp') ? list.findIndex(c => c.id === selected.id) : -1;
                const dir = e.key === ']' ? 1 : -1;
                const nextIdx = (curIdx + dir + list.length) % list.length;
                selected = { kind: 'comp', id: list[nextIdx].id };
                syncInspector();
                scheduleRender();
                return;
            }
            if (e.key === 'Enter' && isPlacementTool(tool)) {
                e.preventDefault();
                const center = {
                    x: -renderer.view.panX / renderer.view.zoom,
                    y: -renderer.view.panY / renderer.view.zoom
                };
                const pos = snapICPoint(center, $('icSnapToggle')?.checked);
                const next = cloneICDoc(currentDoc);
                const comp = createICComponent(tool, pos.x, pos.y, { rotation: placementRotation });
                next.components.push(comp);
                autoConnectDroppedComponent(next, comp.id);
                commitDoc(next);
                selected = { kind: 'comp', id: comp.id };
                if (!$('icRepeatToggle')?.checked) setTool('select');
                recompute();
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
            if (e.key === 'Escape') {
                clearWireDraft();
                if (tool !== 'select') setTool('select');
                scheduleRender();
                return;
            }
            if (e.key === ' ' && selected && selected.kind === 'comp') {
                e.preventDefault();
                $('icToggleSelectedBtn')?.click();
            }
        });

        // Proteus Clock Transport Controls (Run/Pause, Single Step, Frequency)
        let clockRunning = true;
        let clockFreqHz = 1;
        let clockTimerId = null;

        function tickBenchClocks() {
            // Only pause clocks while actively dragging a component/wire — never when holding push buttons or clicking controls!
            if (dragState && dragState.moved) return;
            const clocks = currentDoc.components.filter(c => c.kind === 'clock' && c.running !== false);
            const timers555 = currentDoc.components.filter(c => {
                if (c.kind !== 'ic' || c.model !== 'NE555') return false;
                if (evalData && !evalData.icStates?.get(c.id)?.powered) return false;
                if (evalData && evalData.pinValues?.get(`${c.id}:4`) === 0) return false; // RST' held LOW
                // RC-wired NE555 timers (with capacitor + resistor) run on their true real-time RC physics loop below!
                const m = c.state?.mode555;
                if (m === 'RC_ASTABLE' || m === 'RC_MONOSTABLE' || m === 'RC_INCOMPLETE' || m === 'RC_CTRL_SHORT' || m === 'BISTABLE') return false;
                const k2 = `${c.id}:2`, k6 = `${c.id}:6`;
                const w2 = currentDoc.wires.some(w => w.from === k2 || w.to === k2);
                const w6 = currentDoc.wires.some(w => w.from === k6 || w.to === k6);
                if (!w2 && !w6) return true; // default digital astable mode (presets)
                if (w2 && w6 && evalData?.pinToNet && evalData.pinToNet.get(k2) === evalData.pinToNet.get(k6)) {
                    return true;
                }
                return false;
            });
            if (!clocks.length && !timers555.length) return;
            for (const clk of clocks) {
                clk.value = clk.value ? 0 : 1;
            }
            for (const t of timers555) {
                if (!t.state) t.state = {};
                t.state.q555 = t.state.q555 ? 0 : 1;
            }
            recompute({ signalOnly: true });
        }

        // Smooth real-time RC physics loop (~30 Hz) for NE555 timers and active 74121/74123 monostable one-shots!
        let lastRc555Ts = performance.now();
        setInterval(() => {
            if (icMain.hidden || document.hidden || !clockRunning) {
                lastRc555Ts = performance.now();
                return;
            }
            if (dragState && dragState.moved) {
                lastRc555Ts = performance.now();
                return;
            }
            const now = performance.now();
            const dtSec = Math.min(0.06, Math.max(0.005, (now - lastRc555Ts) / 1000));
            lastRc555Ts = now;
            const hasTransientIc = currentDoc.components.some(c => {
                if (c.kind === 'capacitor' || c.kind === 'capacitor_elec') return true;
                if (c.kind !== 'ic') return false;
                if (evalData && !evalData.icStates?.get(c.id)?.powered) return false;
                if (c.model === 'NE555') {
                    const m = c.state?.mode555;
                    return m === 'RC_ASTABLE' || m === 'RC_MONOSTABLE';
                }
                if (c.model === '74121' || c.model === '74123') {
                    return (c.state?.pulseRemainingS || 0) > 0;
                }
                return false;
            });
            if (!hasTransientIc) return;
            const hasBenchCap = currentDoc.components.some(c => c.kind === 'capacitor' || c.kind === 'capacitor_elec');
            const has555 = currentDoc.components.some(c => c.kind === 'ic' && c.model === 'NE555');
            if (hasBenchCap && !has555 && window.SimCore && window.SimCore.NE555Core) {
                let minCapF = Infinity, minResOhms = Infinity;
                for (const c of currentDoc.components) {
                    if (c.kind === 'capacitor' || c.kind === 'capacitor_elec') {
                        const cf = Number(c.farads) || 10e-6;
                        if (cf > 0 && cf < minCapF) minCapF = cf;
                    } else if (c.kind === 'resistor') {
                        const ro = Number(c.ohms) || 1000;
                        if (ro >= 100 && ro < minResOhms) minResOhms = ro;
                    }
                }
                const nSub = (Number.isFinite(minCapF) && Number.isFinite(minResOhms))
                    ? Math.max(1, window.SimCore.NE555Core.recommendedSubsteps(dtSec, minResOhms, minCapF, 12))
                    : 1;
                if (nSub > 1) {
                    const subDt = dtSec / nSub;
                    for (let si = 0; si < nSub - 1; si++) {
                        evalData = evaluateICBench(currentDoc, { dt: subDt });
                    }
                    recompute({ signalOnly: true, dt: subDt });
                    return;
                }
            }
            recompute({ signalOnly: true, dt: dtSec });
        }, 33);

        function restartClockInterval() {
            if (clockTimerId) {
                clearInterval(clockTimerId);
                clockTimerId = null;
            }
            if (!clockRunning) return;
            const halfPeriodMs = Math.max(100, Math.round(500 / clockFreqHz));
            clockTimerId = setInterval(() => {
                if (icMain.hidden || document.hidden) return;
                tickBenchClocks();
            }, halfPeriodMs);
        }

        const clkPlayBtn = $('icClkPlayPauseBtn');
        if (clkPlayBtn) {
            clkPlayBtn.addEventListener('click', () => {
                clockRunning = !clockRunning;
                clkPlayBtn.textContent = clockRunning ? '⏸ Pause' : '▶ Run';
                clkPlayBtn.setAttribute('aria-pressed', String(!clockRunning));
                restartClockInterval();
            });
        }
        $('icClkStepBtn')?.addEventListener('click', () => {
            const clocks = currentDoc.components.filter(c => c.kind === 'clock');
            const timers555 = currentDoc.components.filter(c => c.kind === 'ic' && c.model === 'NE555');
            if (!clocks.length && !timers555.length) return;
            for (const clk of clocks) {
                clk.value = clk.value ? 0 : 1;
            }
            let anyRc = currentDoc.components.some(c => c.kind === 'capacitor' || c.kind === 'capacitor_elec');
            for (const t of timers555) {
                if (evalData && !evalData.icStates?.get(t.id)?.powered) continue;
                if (evalData && evalData.pinValues?.get(`${t.id}:4`) === 0) continue; // RST' held LOW
                if (!t.state) t.state = {};
                const m = t.state.mode555;
                if (m === 'RC_ASTABLE' || m === 'RC_MONOSTABLE') {
                    anyRc = true;
                } else if (m === 'DIGITAL_ASTABLE') {
                    t.state.q555 = t.state.q555 ? 0 : 1;
                }
            }
            recompute({ signalOnly: true, dt: anyRc ? 0.05 : 0 });
        });
        const clkFreqEl = $('icClkFreqSelect');
        if (clkFreqEl) {
            clkFreqEl.addEventListener('change', () => {
                clockFreqHz = Math.max(0.25, Math.min(8, Number(clkFreqEl.value) || 1));
                restartClockInterval();
            });
        }
        restartClockInterval();

        // Proteus Palette Search Filter
        const searchInput = $('icPaletteSearch');
        if (searchInput) {
            searchInput.addEventListener('input', () => {
                const q = searchInput.value.trim().toLowerCase();
                document.querySelectorAll('#icToolsNav .palette-section').forEach(sec => {
                    let anyVisible = false;
                    sec.querySelectorAll('button[data-ic-tool]').forEach(btn => {
                        const hay = `${btn.textContent} ${btn.title || ''} ${btn.dataset.keywords || ''} ${btn.dataset.icTool || ''}`.toLowerCase();
                        const show = !q || hay.includes(q);
                        btn.style.display = show ? '' : 'none';
                        if (show) anyVisible = true;
                    });
                    sec.style.display = anyVisible ? '' : 'none';
                    if (sec.tagName === 'DETAILS' && q && anyVisible) {
                        sec.open = true;
                    }
                });
            });
        }

        // Chronogram Timing Analyzer Drawer
        const chronoDrawer = $('icChronoDrawer');
        const chronoCanvas = $('icChronoCanvas');
        let chronoRecorder = null;
        let chronoViewer = null;
        let chronoRecording = false;
        let chronoTick = 0;
        let chronoLastSigKey = '';

        function buildChronoSignals() {
            const sigs = [];
            const seenNames = new Set();
            const uniqName = base => {
                let n = String(base || 'SIG').replace(/\s+/g, '_');
                if (!seenNames.has(n)) { seenNames.add(n); return n; }
                let idx = 2;
                while (seenNames.has(`${n}_${idx}`)) idx++;
                const u = `${n}_${idx}`;
                seenNames.add(u);
                return u;
            };
            for (const c of (currentDoc.components || [])) {
                if (c.kind === 'clock') {
                    sigs.push({ id: `${c.id}:out`, name: uniqName(c.label || 'CLK'), width: 1, kind: 'clock', compId: c.id });
                } else if (c.kind === 'ic' && c.model === 'NE555') {
                    sigs.push({ id: `${c.id}:3`, name: uniqName(c.label || 'NE555_OUT'), width: 1, kind: 'ne555', compId: c.id });
                } else if (c.kind === 'logic_state' || c.kind === 'pulser') {
                    sigs.push({ id: `${c.id}:out`, name: uniqName(c.label || c.id), width: 1, kind: c.kind, compId: c.id });
                } else if (c.kind === 'switch' || c.kind === 'pushbutton') {
                    sigs.push({ id: `ctrl:${c.id}`, name: uniqName(c.label || (c.kind === 'switch' ? 'SW' : 'BTN')), width: 1, kind: c.kind, compId: c.id });
                } else if (c.kind === 'dip4') {
                    sigs.push({ id: `bus:${c.id}`, name: uniqName(c.label || 'DIP4'), width: 4, radix: 'hex', kind: 'dip4', compId: c.id });
                } else if (c.kind === 'probe') {
                    sigs.push({ id: `${c.id}:tip`, name: uniqName(c.label || c.id), width: 1, kind: 'probe', compId: c.id });
                } else if (c.kind === 'lamp') {
                    sigs.push({ id: `${c.id}:anode`, name: uniqName(c.label || c.id), width: 1, kind: 'lamp', compId: c.id });
                } else if (c.kind === 'hex_input' || c.kind === 'seg7') {
                    sigs.push({ id: `bus:${c.id}`, name: uniqName(c.label || c.id), width: 4, radix: 'hex', kind: c.kind, compId: c.id });
                } else if (c.kind === 'logic_bar') {
                    sigs.push({ id: `bus:${c.id}`, name: uniqName(c.label || c.id), width: 8, radix: 'hex', kind: 'logic_bar', compId: c.id });
                }
            }
            return sigs;
        }

        function recordChronoSample(forceRecord = false, dtSec = 0) {
            if (!chronoRecorder || !chronoRecording || !evalData) return;
            if (dtSec > 0) chronoTick += Math.max(0.01, dtSec * 30);
            const sigs = buildChronoSignals();
            if (!sigs.length) return;
            const sigKey = sigs.map(s => `${s.id}:${s.name}:${s.width}`).join('|');
            const sigsChanged = sigKey !== chronoLastSigKey;
            if (sigsChanged) {
                chronoLastSigKey = sigKey;
                chronoRecorder.setSignals(sigs.map(s => ({ id: s.id, name: s.name, width: s.width, radix: s.radix || 'bin' })));
            }
            const vals = {};
            let clkVal = undefined;
            for (const s of sigs) {
                if (s.kind === 'hex_input') {
                    const comp = currentDoc.components.find(c => c.id === s.compId);
                    vals[s.id] = comp ? (Number(comp.value) & 0x0F) : 0;
                } else if (s.kind === 'dip4') {
                    const comp = currentDoc.components.find(c => c.id === s.compId);
                    const b = comp?.bits || [0, 0, 0, 0];
                    vals[s.id] = (b[0] ? 1 : 0) | (b[1] ? 2 : 0) | (b[2] ? 4 : 0) | (b[3] ? 8 : 0);
                } else if (s.kind === 'switch') {
                    const comp = currentDoc.components.find(c => c.id === s.compId);
                    vals[s.id] = comp?.closed ? 1 : 0;
                } else if (s.kind === 'pushbutton') {
                    const comp = currentDoc.components.find(c => c.id === s.compId);
                    vals[s.id] = comp?.pressed ? 1 : 0;
                } else if (s.kind === 'lamp') {
                    const st = evalData.lampStates?.get(s.compId);
                    vals[s.id] = st?.lit ? 1 : 0;
                } else if (s.kind === 'seg7') {
                    const st = evalData.segStates?.get(s.compId);
                    vals[s.id] = (st && st.value !== null) ? st.value : 'X';
                } else if (s.kind === 'logic_bar') {
                    const st = evalData.barStates?.get(s.compId);
                    vals[s.id] = (st && st.connected) ? st.byte : 'X';
                } else {
                    const v = evalData.pinValues?.get(s.id);
                    const hasConflict = evalData.pinConflicts?.get(s.id);
                    vals[s.id] = hasConflict ? 'E' : (v === 0 || v === 1 || v === 'E') ? v : 'X';
                    if ((s.kind === 'clock' || s.kind === 'ne555') && clkVal === undefined) clkVal = vals[s.id];
                }
            }
            const changed = forceRecord || sigsChanged || chronoRecorder.getDuration() === 0
                || (typeof chronoRecorder.hasValuesChanged === 'function' ? chronoRecorder.hasValuesChanged(vals) : true);
            if (!changed) return;
            const sampleTime = dtSec > 0 ? chronoTick : (++chronoTick);
            chronoRecorder.recordSample(sampleTime, vals, clkVal);
            if (chronoViewer && chronoDrawer && !chronoDrawer.hidden) chronoViewer.render();
        }

        if (ChronoMod && chronoCanvas) {
            const initialTheme = document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
            chronoRecorder = new ChronoMod.ChronoRecorder({ maxTransitions: 2048, title: 'Logic IC Lab Chronogram' });
            chronoViewer = new ChronoMod.ChronoViewer(chronoCanvas, chronoRecorder, { theme: initialTheme, autoFollow: true });
            if (typeof chronoViewer.attachInteractions === 'function') {
                chronoViewer.attachInteractions();
            }
            const syncChronoRecBtn = () => {
                const recBtn = $('icChronoRecordBtn');
                if (recBtn) {
                    recBtn.textContent = chronoRecording ? '⏸ Pause Rec' : '● Record';
                    recBtn.setAttribute('aria-pressed', String(chronoRecording));
                }
            };
            $('icChronoToggleBtn')?.addEventListener('click', () => {
                if (!chronoDrawer) return;
                chronoDrawer.hidden = !chronoDrawer.hidden;
                if (!chronoDrawer.hidden) {
                    chronoRecording = true;
                    syncChronoRecBtn();
                    recordChronoSample(true);
                    chronoViewer.render();
                }
            });
            $('icChronoCloseBtn')?.addEventListener('click', () => {
                if (chronoDrawer) chronoDrawer.hidden = true;
            });
            $('icChronoRecordBtn')?.addEventListener('click', () => {
                chronoRecording = !chronoRecording;
                syncChronoRecBtn();
                if (chronoRecording) recordChronoSample(true);
            });
            $('icChronoClearBtn')?.addEventListener('click', () => {
                chronoRecorder.clear();
                chronoLastSigKey = '';
                chronoTick = 0;
                chronoViewer.cursorTime = null;
                chronoViewer.refCursorTime = null;
                chronoViewer.autoFollow = true;
                recordChronoSample(true);
                chronoViewer.render();
            });
            $('icChronoFitBtn')?.addEventListener('click', () => chronoViewer.fitAll());
            $('icChronoLiveBtn')?.addEventListener('click', () => chronoViewer.jumpToLive());
            $('icChronoZoomInBtn')?.addEventListener('click', () => chronoViewer.zoomIn());
            $('icChronoZoomOutBtn')?.addEventListener('click', () => chronoViewer.zoomOut());
            $('icChronoWaveDromBtn')?.addEventListener('click', () => {
                const json = JSON.stringify(chronoRecorder.exportWaveDrom(), null, 2);
                const blob = new Blob([json], { type: 'application/json' });
                const a = document.createElement('a');
                a.href = URL.createObjectURL(blob);
                a.download = `electricsim-chronogram-${Date.now()}.json`;
                a.click();
                setTimeout(() => URL.revokeObjectURL(a.href), 1000);
            });
            $('icChronoCsvBtn')?.addEventListener('click', () => {
                const csv = chronoRecorder.exportCsv();
                const blob = new Blob([csv], { type: 'text/csv' });
                const a = document.createElement('a');
                a.href = URL.createObjectURL(blob);
                a.download = `electricsim-chronogram-${Date.now()}.csv`;
                a.click();
                setTimeout(() => URL.revokeObjectURL(a.href), 1000);
            });
            $('icChronoPngBtn')?.addEventListener('click', () => {
                const url = chronoViewer.exportPngDataUrl();
                if (!url) return;
                const a = document.createElement('a');
                a.href = url;
                a.download = `electricsim-chronogram-${Date.now()}.png`;
                a.click();
            });
            window.addEventListener('resize', () => {
                if (chronoViewer && chronoDrawer && !chronoDrawer.hidden) chronoViewer.render();
            });
        }

        // Test Vector Runner Modal / Panel
        const vecModal = $('icVectorModal');
        if (TestVectorMod && vecModal) {
            const vecText = $('icVectorText');
            const vecResults = $('icVectorResults');
            $('icVectorToggleBtn')?.addEventListener('click', () => {
                vecModal.hidden = !vecModal.hidden;
                if (!vecModal.hidden && vecText && !vecText.value.trim()) {
                    $('icVectorGenTemplateBtn')?.click();
                }
            });
            $('icVectorCloseBtn')?.addEventListener('click', () => { vecModal.hidden = true; });
            $('icVectorGenTemplateBtn')?.addEventListener('click', () => {
                if (!vecText) return;
                const cols = [];
                const sampleRow = [];
                for (const c of (currentDoc.components || [])) {
                    const lbl = (c.label || c.id).replace(/\s+/g, '_');
                    if (c.kind === 'clock') {
                        cols.push(lbl); sampleRow.push('<clk>');
                    } else if (c.kind === 'logic_state' || c.kind === 'switch' || c.kind === 'pushbutton' || c.kind === 'pulser') {
                        cols.push(lbl); sampleRow.push('0');
                    } else if (c.kind === 'hex_input') {
                        cols.push(`${lbl}[4]`); sampleRow.push('0');
                    } else if (c.kind === 'probe' || c.kind === 'lamp') {
                        cols.push(lbl); sampleRow.push('X');
                    } else if (c.kind === 'seg7') {
                        cols.push(`${lbl}[4]`); sampleRow.push('X');
                    } else if (c.kind === 'logic_bar') {
                        cols.push(`${lbl}[8]`); sampleRow.push('X');
                    }
                }
                if (!cols.length) {
                    vecText.value = '# Label switches/inputs and probes/lamps on the bench, or use id:pin headers (e.g. sw1 u1:3)\nA B F\n0 0 0\n0 1 1\n1 0 1\n1 1 0\n';
                } else {
                    vecText.value = `# Test Vectors for current IC Bench (0, 1, X, Z, <clk>=clock)\n${cols.join(' ')}\n${sampleRow.join(' ')}\n`;
                }
            });
            $('icVectorRunBtn')?.addEventListener('click', () => {
                if (!vecText || !vecResults) return;
                const escHtml = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
                const parsed = TestVectorMod.parse(vecText.value);
                if (parsed.errors && parsed.errors.length) {
                    vecResults.innerHTML = `<div class="ic-vec-err">Parse Errors:<br>${parsed.errors.map(e => `Line ${e.line}: ${escHtml(e.message)}`).join('<br>')}</div>`;
                    return;
                }
                let testDoc = cloneICDoc(currentDoc);
                let testEv = evaluateICBench(testDoc);
                const findByColName = name => {
                    const norm = String(name).trim();
                    return testDoc.components.find(c => {
                        const lbl = (c.label || '').replace(/\s+/g, '_');
                        return c.id === norm || lbl === norm || (c.label || '').trim() === norm;
                    });
                };
                const adapter = {
                    reset() {
                        testDoc = cloneICDoc(currentDoc);
                        testEv = evaluateICBench(testDoc);
                    },
                    stepClock(row) {
                        const clkComps = [];
                        for (let ci = 0; ci < parsed.headers.length; ci++) {
                            if (!row?.clockFlags?.[ci]) continue;
                            const hdr = parsed.headers[ci];
                            const c = findByColName(hdr.name);
                            if (c) {
                                clkComps.push(c);
                            } else if (hdr.isClock) {
                                for (const comp of (testDoc.components || [])) {
                                    if (comp.kind === 'clock') clkComps.push(comp);
                                }
                            }
                        }
                        if (!clkComps.length) return;
                        for (const c of clkComps) {
                            if (c.kind === 'clock' || c.kind === 'logic_state' || c.kind === 'pulser') c.value = 0;
                            else if (c.kind === 'switch') c.closed = false;
                            else if (c.kind === 'pushbutton') c.pressed = false;
                        }
                        testEv = evaluateICBench(testDoc);
                        for (const c of clkComps) {
                            if (c.kind === 'clock' || c.kind === 'logic_state' || c.kind === 'pulser') c.value = 1;
                            else if (c.kind === 'switch') c.closed = true;
                            else if (c.kind === 'pushbutton') c.pressed = true;
                        }
                    },
                    setInputs(valuesByName, row) {
                        const skipClockCols = new Set();
                        if (row && Array.isArray(row.clockFlags)) {
                            for (let ci = 0; ci < parsed.headers.length; ci++) {
                                if (row.clockFlags[ci]) skipClockCols.add(parsed.headers[ci].name);
                            }
                        }
                        for (const [name, lv] of Object.entries(valuesByName)) {
                            if (skipClockCols.has(name)) continue;
                            const c = findByColName(name);
                            if (!c) continue;
                            const num = lv && typeof lv.toInt === 'function' ? lv.toInt() : null;
                            const bit = (num !== null && num !== 0) ? 1 : 0;
                            if (c.kind === 'logic_state' || c.kind === 'pulser' || c.kind === 'clock') c.value = bit;
                            else if (c.kind === 'switch') c.closed = Boolean(bit);
                            else if (c.kind === 'pushbutton') c.pressed = Boolean(bit);
                            else if (c.kind === 'hex_input' && num !== null) c.value = num & 0x0F;
                            else if (c.kind === 'dip4' && num !== null) c.bits = [num & 1, (num >> 1) & 1, (num >> 2) & 1, (num >> 3) & 1];
                        }
                    },
                    propagate() {
                        testEv = evaluateICBench(testDoc);
                        return { isOscillating: Boolean(testEv.isOscillating) };
                    },
                    readOutputs(names) {
                        const out = {};
                        for (const name of names) {
                            if (name.includes(':')) {
                                const v = testEv.pinValues.get(name);
                                out[name] = v === null || v === undefined ? 'Z' : v;
                                continue;
                            }
                            const c = findByColName(name);
                            if (!c) continue;
                            if (c.kind === 'probe') {
                                const st = testEv.probeStates.get(c.id);
                                out[name] = st?.conflict ? 'E' : (st?.val === null || st?.val === undefined ? 'Z' : st.val);
                            } else if (c.kind === 'lamp') {
                                out[name] = testEv.lampStates.get(c.id)?.lit ? 1 : 0;
                            } else if (c.kind === 'seg7') {
                                const v = testEv.segStates.get(c.id)?.value;
                                out[name] = (v === null || v === undefined) ? 'X' : v;
                            } else if (c.kind === 'logic_bar') {
                                const st = testEv.barStates.get(c.id);
                                out[name] = st?.connected ? st.byte : 'X';
                            } else if (c.kind === 'clock' || c.kind === 'logic_state' || c.kind === 'pulser') {
                                out[name] = c.value ? 1 : 0;
                            } else if (c.kind === 'switch') {
                                out[name] = c.closed ? 1 : 0;
                            } else if (c.kind === 'pushbutton') {
                                out[name] = c.pressed ? 1 : 0;
                            } else if (c.kind === 'hex_input') {
                                out[name] = Number(c.value) & 0x0F;
                            }
                        }
                        return out;
                    }
                };
                const res = TestVectorMod.run(parsed, adapter);
                const hdr = `<div class="ic-vec-summary ${res.failed ? 'fail' : 'pass'}">Vectors: ${res.passed}/${res.total} passed${res.oscillating ? ' · ⚠ Oscillation' : ''}</div>`;
                const rowsHtml = res.results.slice(0, 64).map(r => {
                    const diffTxt = r.diffs.map(d => `${d.name}: exp ${d.expected}, got ${d.actual}`).join('; ');
                    const detailTxt = r.error || diffTxt || (r.pass ? 'OK' : 'FAIL');
                    return `<tr class="${r.pass ? 'pass' : 'fail'}"><td>#${r.lineNumber}</td><td>${r.pass ? 'PASS' : 'FAIL'}</td><td>${escHtml(detailTxt)}</td></tr>`;
                }).join('');
                vecResults.innerHTML = `${hdr}<table class="ic-vec-table"><thead><tr><th>Row</th><th>Status</th><th>Details</th></tr></thead><tbody>${rowsHtml}</tbody></table>`;
            });
        }

        // Persistent Dark / Light Theme Toggle (matches Electricsim Logic Lab)
        const themeBtn = $('themeToggleBtn');
        const applyTheme = theme => {
            const isLight = theme === 'light';
            document.documentElement.dataset.theme = isLight ? 'light' : 'dark';
            if (themeBtn) {
                themeBtn.textContent = isLight ? '☾ Dark' : '☀ Light';
                themeBtn.setAttribute('aria-pressed', String(isLight));
            }
            if (chronoViewer && typeof chronoViewer.setTheme === 'function') {
                chronoViewer.setTheme(isLight ? 'light' : 'dark');
            }
            try { localStorage.setItem('electricsim-theme', isLight ? 'light' : 'dark'); } catch (_) {}
            scheduleRender();
        };
        try {
            const savedTheme = localStorage.getItem('electricsim-theme');
            if (savedTheme === 'light' || savedTheme === 'dark') {
                applyTheme(savedTheme);
            }
        } catch (_) {}
        themeBtn?.addEventListener('click', () => {
            applyTheme(document.documentElement.dataset.theme === 'light' ? 'dark' : 'light');
        });

        renderer.onResize = () => scheduleRender();
        recompute();
    }

    if (typeof document !== 'undefined') {
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', initICLabBrowser);
        } else {
            initICLabBrowser();
        }
    }

    const exported = {
        GRID,
        IC_CATALOG,
        IC_PRESETS,
        blankICDoc,
        cloneICDoc,
        syncNextUidFromDoc,
        repairDuplicateWireIds,
        validateICDoc,
        createICComponent,
        getComponentPins,
        getComponentBounds,
        connectICWire,
        routeICWire,
        computeICWireGeometry,
        patchICWireGeometry,
        evaluateICBench,
        ICRenderer
    };

    if (root.LogicLab) {
        Object.assign(root.LogicLab, exported);
    } else {
        root.LogicICLab = exported;
    }

    if (typeof module !== 'undefined' && module.exports) {
        module.exports = exported;
    }
})(typeof window !== 'undefined' ? window : globalThis);
