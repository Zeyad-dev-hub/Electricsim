(function (root) {
    'use strict';

    const GRID = 18;

    function getSolverMod() {
        if (root.ElectronicsSolver) return root.ElectronicsSolver;
        if (typeof require === 'function') {
            try { return require('./electronics-solver.js'); } catch (_) { return null; }
        }
        return null;
    }

    function getArtMod() {
        if (root.ElectronicsArt) return root.ElectronicsArt;
        if (typeof require === 'function') {
            try { return require('./electronics-components.js'); } catch (_) { return null; }
        }
        return null;
    }

    function getExportMod() {
        if (root.ElectronicsExport) return root.ElectronicsExport;
        if (typeof require === 'function') {
            try { return require('./electronics-export.js'); } catch (_) { return null; }
        }
        return null;
    }

    function getHardwareMod() {
        if (root.HardwareRenderer) return root.HardwareRenderer;
        if (typeof require === 'function') {
            try { return require('./hardware-renderer.js'); } catch (_) { return null; }
        }
        return null;
    }

    function getPropagatorMod() {
        if (root.LogicPropagator) return root.LogicPropagator;
        if (typeof require === 'function') {
            try { return require('./logic-propagator.js'); } catch (_) { return null; }
        }
        return null;
    }

    const WIRE_PALETTE = [
        { id: 'auto',   label: 'Auto',   hex: null },
        { id: 'red',    label: 'Red',    hex: '#ef4444' },
        { id: 'black',  label: 'Black',  hex: '#334155' },
        { id: 'blue',   label: 'Blue',   hex: '#38bdf8' },
        { id: 'green',  label: 'Green',  hex: '#34d399' },
        { id: 'yellow', label: 'Yellow', hex: '#facc15' },
        { id: 'orange', label: 'Orange', hex: '#fb923c' },
        { id: 'purple', label: 'Purple', hex: '#c084fc' },
        { id: 'white',  label: 'White',  hex: '#e2e8f0' }
    ];

    const WIRE_COLOR_HEX = {
        red: '#ef4444',
        black: '#334155',
        blue: '#38bdf8',
        green: '#34d399',
        yellow: '#facc15',
        orange: '#fb923c',
        purple: '#c084fc',
        white: '#e2e8f0'
    };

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
        '74595': {
            model: '74595',
            partNumber: 'SN74HC595N',
            description: '8-Bit SIPO Shift Register with Output Storage Latch & Daisy-Chain QH\'',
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
        ? (() => { try { return require('./logic-ic-74xx-pack.js'); } catch (_) { return null; } })()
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
        return JSON.parse(JSON.stringify(doc));
    }

    const BREADBOARD_PLUGGABLE_KINDS = new Set([
        'lamp', 'rgb_led', 'resistor', 'pushbutton', 'spdt',
        'potentiometer', 'buzzer', 'npn', 'ic', 'seg7_10',
        'diode', 'zener', 'fuse', 'capacitor', 'capacitor_elec', 'inductor',
        'pnp', 'nmos', 'reg7805', 'relay', 'ldr', 'thermistor', 'bulb',
        'ic555', 'opamp',
        'reg33', 'schottky', 'pmos', 'optocoupler', 'dip4_bb', 'tilt',
        'pir', 'tmp36', 'led_bar', 'vib_motor', 'servo', 'l293d'
    ]);

    // Physical body footprint (in component-local coordinates) that covers breadboard
    // holes underneath a placed component, making those holes inaccessible to clicks/wires.
    function getComponentOcclusionLocalRect(comp) {
        if (!comp || comp.kind === 'breadboard') return null;
        if (comp.kind === 'ic') {
            const spec = IC_CATALOG[comp.model];
            const pc = spec?.pinCount || 14;
            const hw = (pc / 2) * 18 + 6;
            return { left: -hw, right: hw, top: -76, bottom: 76 };
        }
        if (comp.kind === 'ic555' || comp.kind === 'opamp' || comp.kind === 'dip4_bb') return { left: -74, right: 74, top: -76, bottom: 76 };
        if (comp.kind === 'led_bar' || comp.kind === 'l293d') return { left: -148, right: 148, top: -76, bottom: 76 };
        if (comp.kind === 'optocoupler') return { left: -34, right: 34, top: -76, bottom: 76 };
        if (comp.kind === 'relay') return { left: -60, right: 60, top: -76, bottom: 76 };
        if (comp.kind === 'seg7_10') return { left: -82, right: 82, top: -112, bottom: 112 };
        if (comp.kind === 'pushbutton') return { left: -40, right: 40, top: -40, bottom: 40 };
        if (comp.kind === 'resistor' || comp.kind === 'diode' || comp.kind === 'zener' || comp.kind === 'schottky' || comp.kind === 'fuse') return { left: -74, right: 74, top: -15, bottom: 15 };
        if (comp.kind === 'inductor') return { left: -74, right: 74, top: -18, bottom: 18 };
        if (comp.kind === 'lamp') return { left: -24, right: 24, top: -84, bottom: 6 };
        if (comp.kind === 'capacitor' || comp.kind === 'thermistor' || comp.kind === 'tilt') return { left: -28, right: 28, top: -64, bottom: 6 };
        if (comp.kind === 'capacitor_elec') return { left: -26, right: 26, top: -80, bottom: 6 };
        if (comp.kind === 'ldr' || comp.kind === 'vib_motor') return { left: -40, right: 40, top: -90, bottom: 6 };
        if (comp.kind === 'bulb') return { left: -38, right: 38, top: -86, bottom: 6 };
        if (comp.kind === 'rgb_led') return { left: -58, right: 58, top: -82, bottom: 40 };
        if (comp.kind === 'spdt') return { left: -56, right: 56, top: -52, bottom: 40 };
        if (comp.kind === 'potentiometer') return { left: -48, right: 48, top: -82, bottom: 40 };
        if (comp.kind === 'buzzer') return { left: -44, right: 44, top: -74, bottom: 40 };
        if (comp.kind === 'npn' || comp.kind === 'pnp' || comp.kind === 'tmp36') return { left: -42, right: 42, top: -60, bottom: 40 };
        if (comp.kind === 'nmos' || comp.kind === 'pmos' || comp.kind === 'reg7805' || comp.kind === 'reg33') return { left: -44, right: 44, top: -86, bottom: 40 };
        if (comp.kind === 'pir') return { left: -56, right: 56, top: -88, bottom: 40 };
        if (comp.kind === 'servo') return { left: -82, right: 82, top: -96, bottom: 40 };
        const b = getComponentBounds(comp);
        const rot = ((comp.rotation || 0) % 360 + 360) % 360;
        const swapped = rot === 90 || rot === 270;
        const hw = (swapped ? b.h : b.w) / 2;
        const hh = (swapped ? b.w : b.h) / 2;
        return { left: -hw, right: hw, top: -hh, bottom: hh };
    }

    function isPointOnComponent(comp, pt, pad = 5) {
        if (!comp || !pt) return false;
        if (comp.kind === 'breadboard') {
            const b = getComponentBounds(comp);
            return pt.x >= b.x && pt.x <= b.x + b.w && pt.y >= b.y && pt.y <= b.y + b.h;
        }
        const rect = getComponentOcclusionLocalRect(comp);
        if (!rect) {
            const b = getComponentBounds(comp);
            return pt.x >= b.x - pad && pt.x <= b.x + b.w + pad && pt.y >= b.y - pad && pt.y <= b.y + b.h + pad;
        }
        const dx = pt.x - comp.position.x;
        const dy = pt.y - comp.position.y;
        const rot = ((comp.rotation || 0) % 360 + 360) % 360;
        const local = rotateLocal(dx, dy, (360 - rot) % 360);
        return (
            local.x >= rect.left - pad &&
            local.x <= rect.right + pad &&
            local.y >= rect.top - pad &&
            local.y <= rect.bottom + pad
        );
    }

    function distToSegmentPt(pt, a, b) {
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const len2 = dx * dx + dy * dy;
        if (len2 < 1e-6) return Math.hypot(pt.x - a.x, pt.y - a.y);
        const t = Math.max(0, Math.min(1, ((pt.x - a.x) * dx + (pt.y - a.y) * dy) / len2));
        return Math.hypot(pt.x - (a.x + t * dx), pt.y - (a.y + t * dy));
    }

    function findClosestWire(doc, evalData, worldPt, tol = 10) {
        if (!doc || !evalData || !Array.isArray(doc.wires) || !doc.wires.length) return null;
        const wireGeom = getCachedICWireGeometry(doc, evalData.pins, evalData.pinToNet);
        let best = null;
        let bestDist = tol;
        const wireBBoxes = wireGeom.wireBBoxes;
        for (const w of doc.wires) {
            if (wireBBoxes) {
                const bb = wireBBoxes.get(w.id);
                if (bb && (worldPt.x < bb.minX - bestDist || worldPt.x > bb.maxX + bestDist || worldPt.y < bb.minY - bestDist || worldPt.y > bb.maxY + bestDist)) {
                    continue;
                }
            }
            const pts = wireGeom.routes.get(w.id) || [];
            for (let i = 1; i < pts.length; i++) {
                const a = pts[i - 1];
                const b = pts[i];
                const d = distToSegmentPt(worldPt, a, b);
                if (d <= bestDist) {
                    bestDist = d;
                    best = {
                        wire: w,
                        segA: { ...a },
                        segB: { ...b },
                        verticalSegment: Math.abs(a.x - b.x) < 1e-4,
                        dist: d
                    };
                }
            }
        }
        return best;
    }

    // Unified visual-Z target picker used by both hover & click handlers (and unit tests):
    // Ensures jumper wires on top of a breadboard are ALWAYS selectable, components are picked by
    // their actual rotated visual footprint (e.g. LED dome, cap cylinder, resistor body), and open
    // breadboard holes never steal clicks from wires or components.
    function pickElectronicsTarget(doc, evalData, worldPt, opts = {}) {
        const zoom = Math.max(0.2, opts.zoom || 1);
        const mode = opts.tool || 'select';
        const activeWire = Boolean(opts.wireStartPin);
        const isTouch = Boolean(opts.isTouch);

        const occupiedHoles = new Set();
        if (evalData && evalData.pluggedPinMap) {
            for (const holeKey of evalData.pluggedPinMap.values()) {
                occupiedHoles.add(holeKey);
            }
        }

        const findBestPin = (maxDist, { includeNonBB = true, includeBB = true } = {}) => {
            const pinMaxDist = Math.min(maxDist, 14);
            const bbMaxDist = Math.min(maxDist, (mode === 'wire' || activeWire) ? 12.5 : 7.5);
            const cursorOverComp = includeBB && isPointUnderComponent(doc, worldPt);

            let bestNonBB = null;
            let bestNonBBDist = pinMaxDist;
            let bestBB = null;
            let bestBBDist = bbMaxDist;

            for (const p of evalData.pins.values()) {
                const d = Math.hypot(p.x - worldPt.x, p.y - worldPt.y);
                if (p.isBreadboardHole) {
                    if (!includeBB || cursorOverComp) continue;
                    if (d >= bestBBDist) continue;
                    if (occupiedHoles.has(p.key)) continue;
                    if (isPointUnderComponent(doc, p)) continue;
                    bestBBDist = d;
                    bestBB = { pin: p, dist: d };
                } else {
                    if (!includeNonBB) continue;
                    if (d >= bestNonBBDist) continue;
                    if (evalData.pluggedPinMap && evalData.pluggedPinMap.has(p.key)) continue;
                    bestNonBBDist = d;
                    bestNonBB = { pin: p, dist: d };
                }
            }
            return bestNonBB || bestBB;
        };

        const pinRadius = ((mode === 'wire' || activeWire)
            ? (isTouch ? 24 : 16)
            : (isTouch ? 16 : 11)) / zoom;
        const wireRadius = Math.max(7, Math.min(22, (isTouch ? 16 : 10) / zoom));

        const hitWire = findClosestWire(doc, evalData, worldPt, wireRadius);

        // In Wire tool or while finishing an active wire drag, pins & open holes take top priority
        if (mode === 'wire' || activeWire) {
            const pinHit = findBestPin(pinRadius, { includeNonBB: true, includeBB: true });
            if (pinHit) return { kind: 'pin', pin: pinHit.pin, dist: pinHit.dist, hitWire };
            if (hitWire) return { kind: 'wire', wireHit: hitWire };
            return null;
        }

        // In Select tool:
        // 1. Free off-breadboard component pins (e.g. Battery/PSU/DMM terminals) when clicked closely
        const freePinHit = findBestPin(pinRadius, { includeNonBB: true, includeBB: false });
        if (freePinHit && (!hitWire || freePinHit.dist <= Math.min(6.5, 6.5 / zoom))) {
            return { kind: 'pin', pin: freePinHit.pin, dist: freePinHit.dist, hitWire };
        }

        // 2. Non-breadboard components (tested against true visual rotated hitbox with grab padding)
        const grabPad = Math.max(4, Math.min(8, 5 / zoom));
        let hitPart = null;
        for (let i = doc.components.length - 1; i >= 0; i--) {
            const c = doc.components[i];
            if (c.kind === 'breadboard') continue;
            if (isPointOnComponent(c, worldPt, grabPad)) {
                hitPart = c;
                break;
            }
        }

        // 3. Jumper wires drawn on top of breadboards & bench ALWAYS win over breadboard holes & breadboard body!
        //    If a wire runs directly across an IC or passive body, clicking dead-center on the wire (<= 4.5px) picks the wire.
        const interactiveKinds = new Set(['pushbutton', 'spdt', 'switch', 'dip4', 'dip4_bb', 'potentiometer', 'tilt', 'pir', 'multimeter']);
        if (hitWire && (!hitPart || (hitWire.dist <= Math.min(4.5, wireRadius * 0.48) && !interactiveKinds.has(hitPart.kind)))) {
            return { kind: 'wire', wireHit: hitWire };
        }

        if (hitPart) {
            return { kind: 'comp', comp: hitPart, hitWire };
        }

        // 4. Open breadboard hole (only when NOT on a wire and NOT on a component!)
        const bbPinHit = findBestPin(pinRadius, { includeNonBB: false, includeBB: true });
        if (bbPinHit) {
            return { kind: 'pin', pin: bbPinHit.pin, dist: bbPinHit.dist, hitWire };
        }

        // 5. Breadboard body underneath everything else
        for (let i = doc.components.length - 1; i >= 0; i--) {
            const c = doc.components[i];
            if (c.kind !== 'breadboard') continue;
            if (isPointOnComponent(c, worldPt, 0)) {
                return { kind: 'comp', comp: c, hitWire };
            }
        }

        return null;
    }

    function isPointUnderComponent(doc, pt, ignoreCompId = null) {
        if (!doc || !pt || !Array.isArray(doc.components)) return false;
        for (const c of doc.components) {
            if (c.kind === 'breadboard' || c.id === ignoreCompId) continue;
            const rect = getComponentOcclusionLocalRect(c);
            if (!rect) continue;
            const dx = pt.x - c.position.x;
            const dy = pt.y - c.position.y;
            const rot = ((c.rotation || 0) % 360 + 360) % 360;
            const local = rotateLocal(dx, dy, (360 - rot) % 360);
            if (local.x >= rect.left && local.x <= rect.right && local.y >= rect.top && local.y <= rect.bottom) {
                return true;
            }
        }
        return false;
    }

    function isBreadboardHoleAccessible(doc, evalData, hole) {
        if (!hole || !hole.isBreadboardHole) return true;
        if (isPointUnderComponent(doc, hole)) return false;
        if (evalData && evalData.pluggedPinMap) {
            for (const holeKey of evalData.pluggedPinMap.values()) {
                if (holeKey === hole.key) return false;
            }
        }
        return true;
    }

    // Tinkercad-style Magnetic Breadboard Pin-to-Hole Snapping!
    // Finds the exact (dx, dy) translation within snapRadius that maximizes the number of
    // component pins landing directly inside open breadboard socket holes (dist <= 2px)
    // without double-stuffing a hole already occupied by another component!
    function snapCompToBreadboard(doc, comp, maxRadius = 44) {
        if (!doc || !comp || !BREADBOARD_PLUGGABLE_KINDS.has(comp.kind)) return null;
        const solverMod = getSolverMod();
        if (!solverMod || typeof solverMod.getBreadboardHoles !== 'function') return null;

        const boards = (doc.components || []).filter(c => c.kind === 'breadboard');
        if (!boards.length) return null;

        const compPins = getComponentPins(comp);
        if (!compPins.length) return null;

        // Track holes already occupied by OTHER placed components so dragging never causes accidental socket collisions!
        const occupiedOtherCoords = new Set();
        for (const other of doc.components) {
            if (other.kind === 'breadboard' || other.id === comp.id) continue;
            for (const op of getComponentPins(other)) {
                occupiedOtherCoords.add(`${Math.round(op.x)},${Math.round(op.y)}`);
            }
        }

        let bestSnap = null;

        for (const bb of boards) {
            const b = getComponentBounds(bb);
            if (
                comp.position.x < b.left - 54 || comp.position.x > b.right + 54 ||
                comp.position.y < b.top - 54 || comp.position.y > b.bottom + 54
            ) continue;

            const holes = solverMod.getBreadboardHoles(bb);
            const holeSet = new Map();
            for (const h of holes) {
                holeSet.set(`${Math.round(h.x)},${Math.round(h.y)}`, h);
            }

            const p0 = compPins[0];
            for (const h of holes) {
                const dx = h.x - p0.x;
                const dy = h.y - p0.y;
                const dist = Math.hypot(dx, dy);
                if (dist > maxRadius) continue;

                // Count how many pins of `comp` land squarely inside valid, unoccupied breadboard holes at this shift
                let matched = 0;
                let collision = false;
                const matchedHoles = [];
                for (const p of compPins) {
                    const coordKey = `${Math.round(p.x + dx)},${Math.round(p.y + dy)}`;
                    if (occupiedOtherCoords.has(coordKey)) {
                        collision = true;
                        break;
                    }
                    const mh = holeSet.get(coordKey);
                    if (mh) {
                        matched++;
                        matchedHoles.push(mh);
                    }
                }
                if (collision || matched < Math.min(2, compPins.length)) continue;

                if (
                    !bestSnap ||
                    matched > bestSnap.matched ||
                    (matched === bestSnap.matched && dist < bestSnap.dist)
                ) {
                    bestSnap = {
                        x: Math.round(comp.position.x + dx),
                        y: Math.round(comp.position.y + dy),
                        matched,
                        total: compPins.length,
                        dist,
                        holes: matchedHoles
                    };
                }
            }
        }
        return bestSnap;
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
            const cells = Math.max(1, Math.min(4, Math.round(extra.cells || (extra.voltage ? extra.voltage / 1.5 : 3))));
            const voltage = Math.round(cells * 1.5 * 10) / 10;
            return {
                id: extra.id || uid('bat'),
                kind: 'battery',
                position: pos,
                rotation,
                cells,
                voltage,
                label: extra.label || `${cells}×AA (${voltage.toFixed(1)}V)`
            };
        }
        if (kind === 'battery9v') {
            return {
                id: extra.id || uid('bat9'),
                kind: 'battery9v',
                position: pos,
                rotation,
                voltage: 9.0,
                label: extra.label || '9V PP3'
            };
        }
        if (kind === 'psu') {
            const voltage = Math.max(0, Math.min(24, Number(extra.voltage !== undefined ? extra.voltage : 5.0)));
            return {
                id: extra.id || uid('psu'),
                kind: 'psu',
                position: pos,
                rotation,
                voltage: Math.round(voltage * 10) / 10,
                enabled: extra.enabled !== false,
                label: extra.label || 'Bench PSU'
            };
        }
        if (kind === 'func_gen') {
            return {
                id: extra.id || uid('fg'),
                kind: 'func_gen',
                position: pos,
                rotation,
                waveform: extra.waveform || 'sine',
                vpp: Math.max(0.2, Math.min(24, Number(extra.vpp !== undefined ? extra.vpp : 10))),
                frequency: Math.max(0.5, Math.min(20000, Number(extra.frequency !== undefined ? extra.frequency : 50))),
                offset: Number(extra.offset || 0),
                enabled: extra.enabled !== false,
                label: extra.label || 'Func Gen'
            };
        }
        if (kind === 'curr_src') {
            return {
                id: extra.id || uid('isrc'),
                kind: 'curr_src',
                position: pos,
                rotation,
                currentMa: Math.max(0.5, Math.min(500, Number(extra.currentMa !== undefined ? extra.currentMa : 10))),
                enabled: extra.enabled !== false,
                label: extra.label || 'Current Src'
            };
        }
        if (kind === 'breadboard' || kind === 'breadboard_mini') {
            const variant = kind === 'breadboard_mini' ? 'mini' : (extra.variant || 'half');
            return {
                id: extra.id || uid('bb'),
                kind: 'breadboard',
                variant,
                position: pos,
                rotation: 0,
                label: extra.label || (variant === 'mini' ? 'Mini Breadboard' : 'Half Breadboard')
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
        if (kind === 'pushbutton') {
            return {
                id: extra.id || uid('btn'),
                kind: 'pushbutton',
                position: pos,
                rotation,
                pressed: Boolean(extra.pressed),
                latched: Boolean(extra.latched),
                label: extra.label || 'BTN'
            };
        }
        if (kind === 'spdt') {
            return {
                id: extra.id || uid('spdt'),
                kind: 'spdt',
                position: pos,
                rotation,
                positionThrow: extra.positionThrow === 'right' ? 'right' : 'left',
                label: extra.label || 'SPDT'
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
            const ohms = Math.max(1, Number(extra.ohms || 220));
            const solverMod = getSolverMod();
            const fmt = solverMod ? solverMod.formatOhms(ohms) : `${ohms}Ω`;
            return {
                id: extra.id || uid('res'),
                kind: 'resistor',
                position: pos,
                rotation,
                ohms,
                maxWatts: extra.maxWatts || 0.25,
                label: extra.label || fmt
            };
        }
        if (kind === 'potentiometer') {
            const ohms = Math.max(10, Number(extra.ohms || 10000));
            const wiper = Math.max(0, Math.min(1, Number(extra.wiper !== undefined ? extra.wiper : 0.5)));
            return {
                id: extra.id || uid('pot'),
                kind: 'potentiometer',
                position: pos,
                rotation,
                ohms,
                wiper,
                maxWatts: extra.maxWatts || 0.5,
                label: extra.label || 'POT'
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
        if (kind === 'rgb_led') {
            return {
                id: extra.id || uid('rgb'),
                kind: 'rgb_led',
                position: pos,
                rotation,
                label: extra.label || 'RGB LED'
            };
        }
        if (kind === 'motor') {
            return {
                id: extra.id || uid('mot'),
                kind: 'motor',
                position: pos,
                rotation,
                ratedV: extra.ratedV || 9,
                maxRpm: extra.maxRpm || 3600,
                ohms: extra.ohms || 30,
                label: extra.label || 'DC Motor'
            };
        }
        if (kind === 'buzzer') {
            return {
                id: extra.id || uid('buz'),
                kind: 'buzzer',
                position: pos,
                rotation,
                freqHz: extra.freqHz || 880,
                label: extra.label || 'Buzzer'
            };
        }
        if (kind === 'npn') {
            return {
                id: extra.id || uid('q'),
                kind: 'npn',
                position: pos,
                rotation,
                model: extra.model || '2N2222',
                label: extra.label || '2N2222'
            };
        }
        if (kind === 'multimeter') {
            return {
                id: extra.id || uid('dmm'),
                kind: 'multimeter',
                position: pos,
                rotation,
                mode: extra.mode || 'V',
                label: extra.label || 'DMM'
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
        if (kind === 'seg7_10') {
            return {
                id: extra.id || uid('seg10'),
                kind: 'seg7_10',
                position: pos,
                rotation,
                label: extra.label || '7-SEG'
            };
        }
        if (kind === 'diode') {
            return {
                id: extra.id || uid('d'),
                kind: 'diode',
                position: pos,
                rotation,
                model: extra.model || '1N4007',
                label: extra.label || '1N4007'
            };
        }
        if (kind === 'zener') {
            return {
                id: extra.id || uid('dz'),
                kind: 'zener',
                position: pos,
                rotation,
                vz: Number(extra.vz) || 5.1,
                label: extra.label || 'Zener'
            };
        }
        if (kind === 'fuse') {
            return {
                id: extra.id || uid('f'),
                kind: 'fuse',
                position: pos,
                rotation,
                ratedMa: Number(extra.ratedMa) || 250,
                blown: Boolean(extra.blown),
                label: extra.label || 'Fuse'
            };
        }
        if (kind === 'capacitor') {
            return {
                id: extra.id || uid('c'),
                kind: 'capacitor',
                position: pos,
                rotation,
                farads: Number(extra.farads) || 100e-9,
                ratedV: Number(extra.ratedV) || 50,
                label: extra.label || 'Cap'
            };
        }
        if (kind === 'capacitor_elec') {
            return {
                id: extra.id || uid('ce'),
                kind: 'capacitor_elec',
                position: pos,
                rotation,
                farads: Number(extra.farads) || 100e-6,
                ratedV: Number(extra.ratedV) || 16,
                label: extra.label || 'C-Elec'
            };
        }
        if (kind === 'inductor') {
            return {
                id: extra.id || uid('l'),
                kind: 'inductor',
                position: pos,
                rotation,
                henrys: Number(extra.henrys) || 0.1,
                rw: Number(extra.rw) || 2.0,
                label: extra.label || 'Inductor'
            };
        }
        if (kind === 'pnp') {
            return {
                id: extra.id || uid('qp'),
                kind: 'pnp',
                position: pos,
                rotation,
                model: extra.model || '2N3906',
                label: extra.label || '2N3906'
            };
        }
        if (kind === 'nmos') {
            return {
                id: extra.id || uid('m'),
                kind: 'nmos',
                position: pos,
                rotation,
                model: extra.model || 'IRF540N',
                vth: Number(extra.vth) || 2.0,
                label: extra.label || 'IRF540N'
            };
        }
        if (kind === 'reg7805') {
            return {
                id: extra.id || uid('reg'),
                kind: 'reg7805',
                position: pos,
                rotation,
                label: extra.label || '7805'
            };
        }
        if (kind === 'relay') {
            return {
                id: extra.id || uid('k'),
                kind: 'relay',
                position: pos,
                rotation,
                label: extra.label || '5V Relay'
            };
        }
        if (kind === 'ldr') {
            return {
                id: extra.id || uid('ldr'),
                kind: 'ldr',
                position: pos,
                rotation,
                lightPct: extra.lightPct !== undefined ? Number(extra.lightPct) : 50,
                label: extra.label || 'LDR'
            };
        }
        if (kind === 'thermistor') {
            return {
                id: extra.id || uid('ntc'),
                kind: 'thermistor',
                position: pos,
                rotation,
                tempC: extra.tempC !== undefined ? Number(extra.tempC) : 25,
                r25: Number(extra.r25) || 10000,
                beta: Number(extra.beta) || 3950,
                label: extra.label || 'NTC 10k'
            };
        }
        if (kind === 'bulb') {
            return {
                id: extra.id || uid('lp'),
                kind: 'bulb',
                position: pos,
                rotation,
                ohms: Number(extra.ohms) || 24,
                label: extra.label || 'Bulb'
            };
        }
        if (kind === 'ic555') {
            return {
                id: extra.id || uid('u555'),
                kind: 'ic555',
                position: pos,
                rotation,
                label: extra.label || 'NE555'
            };
        }
        if (kind === 'opamp') {
            return {
                id: extra.id || uid('u741'),
                kind: 'opamp',
                position: pos,
                rotation,
                label: extra.label || 'LM741'
            };
        }
        if (kind === 'coin3v') {
            return { id: extra.id || uid('coin'), kind: 'coin3v', position: pos, rotation, label: extra.label || 'CR2032 3V' };
        }
        if (kind === 'reg33') {
            return { id: extra.id || uid('u33'), kind: 'reg33', position: pos, rotation, label: extra.label || 'LD33V 3.3V' };
        }
        if (kind === 'schottky') {
            return { id: extra.id || uid('ds'), kind: 'schottky', position: pos, rotation, label: extra.label || '1N5819' };
        }
        if (kind === 'pmos') {
            return { id: extra.id || uid('pm'), kind: 'pmos', position: pos, rotation, vth: Number(extra.vth) || 2.0, model: extra.model || 'IRF9540N', label: extra.label || 'IRF9540N' };
        }
        if (kind === 'optocoupler') {
            return { id: extra.id || uid('ok'), kind: 'optocoupler', position: pos, rotation, label: extra.label || 'PC817' };
        }
        if (kind === 'dip4_bb') {
            return { id: extra.id || uid('dipbb'), kind: 'dip4_bb', position: pos, rotation, bits: Array.isArray(extra.bits) ? extra.bits.slice(0, 4) : [0, 0, 0, 0], label: extra.label || 'DIP-4 SW' };
        }
        if (kind === 'tilt') {
            return { id: extra.id || uid('tilt'), kind: 'tilt', position: pos, rotation, tilted: Boolean(extra.tilted), label: extra.label || 'SW-520D' };
        }
        if (kind === 'pir') {
            return { id: extra.id || uid('pir'), kind: 'pir', position: pos, rotation, motion: Boolean(extra.motion), label: extra.label || 'HC-SR501' };
        }
        if (kind === 'tmp36') {
            return { id: extra.id || uid('tmp'), kind: 'tmp36', position: pos, rotation, tempC: extra.tempC !== undefined ? Number(extra.tempC) : 25, label: extra.label || 'TMP36' };
        }
        if (kind === 'led_bar') {
            return { id: extra.id || uid('bar'), kind: 'led_bar', position: pos, rotation, label: extra.label || '8-LED Bar' };
        }
        if (kind === 'vib_motor') {
            return { id: extra.id || uid('vib'), kind: 'vib_motor', position: pos, rotation, label: extra.label || 'ERM 3V' };
        }
        if (kind === 'servo') {
            return { id: extra.id || uid('srv'), kind: 'servo', position: pos, rotation, angleDeg: extra.angleDeg !== undefined ? Number(extra.angleDeg) : 90, label: extra.label || 'SG90' };
        }
        if (kind === 'l293d') {
            return { id: extra.id || uid('l293'), kind: 'l293d', position: pos, rotation, label: extra.label || 'L293D' };
        }
        if (kind === 'scope_mini') {
            return { id: extra.id || uid('dso'), kind: 'scope_mini', position: pos, rotation, vDiv: Number(extra.vDiv) || 2.0, label: extra.label || 'DSO-Mini' };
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
            const cells = Math.max(1, Math.min(4, Math.round(comp.cells || (comp.voltage ? comp.voltage / 1.5 : 3))));
            const v = (cells * 1.5).toFixed(1);
            return [
                buildPin(comp, 'neg', -216, 0, -1, 0, 'gnd', `AA Pack − (0V Return)`),
                buildPin(comp, 'pos', 216, 0, 1, 0, 'vcc', `AA Pack + (+${v}V · ${cells}×AA)`)
            ];
        }
        if (comp.kind === 'battery9v') {
            return [
                buildPin(comp, 'neg', -36, -180, 0, -1, 'gnd', '9V Battery − Hex Snap Terminal (0V)'),
                buildPin(comp, 'pos', 36, -180, 0, -1, 'vcc', '9V Battery + Round Snap Terminal (+9.0V)')
            ];
        }
        if (comp.kind === 'psu') {
            const v = Number(comp.voltage !== undefined ? comp.voltage : 5).toFixed(1);
            return [
                buildPin(comp, 'neg', -180, 324, 0, 1, 'gnd', 'Bench PSU − (0V Return)'),
                buildPin(comp, 'pos', 180, 324, 0, 1, 'vcc', `Bench PSU + (+${v}V ${comp.enabled === false ? 'OFF' : 'ON'})`)
            ];
        }
        if (comp.kind === 'func_gen') {
            return [
                buildPin(comp, 'neg', -72, 108, 0, 1, 'gnd', 'Function Generator COM (− Return)'),
                buildPin(comp, 'pos', 72, 108, 0, 1, 'vcc', `Function Generator OUT (~ ${comp.vpp ?? 10} Vpp @ ${comp.frequency ?? 50} Hz)`)
            ];
        }
        if (comp.kind === 'curr_src') {
            return [
                buildPin(comp, 'neg', -72, 108, 0, 1, 'gnd', 'DC Current Source Return (−)'),
                buildPin(comp, 'pos', 72, 108, 0, 1, 'vcc', `DC Current Source +OUT (${comp.currentMa ?? 10} mA)`)
            ];
        }
        if (comp.kind === 'breadboard') {
            const solverMod = getSolverMod();
            return solverMod ? solverMod.getBreadboardHoles(comp) : [];
        }
        if (comp.kind === 'switch') {
            return [
                buildPin(comp, 'in', -36, 0, -1, 0, 'in', 'Switch Supply Input'),
                buildPin(comp, 'out', 36, 0, 1, 0, 'out', 'Switch Output Terminal')
            ];
        }
        if (comp.kind === 'pushbutton') {
            return [
                buildPin(comp, 'a1', -36, -36, -1, 0, 'io', 'Push Button A1 (Top-Left)'),
                buildPin(comp, 'b1', 36, -36, 1, 0, 'io', 'Push Button B1 (Top-Right)'),
                buildPin(comp, 'a2', -36, 36, -1, 0, 'io', 'Push Button A2 (Bottom-Left)'),
                buildPin(comp, 'b2', 36, 36, 1, 0, 'io', 'Push Button B2 (Bottom-Right)')
            ];
        }
        if (comp.kind === 'spdt') {
            return [
                buildPin(comp, 't1', -36, 36, 0, 1, 'io', 'SPDT Throw 1 (Left)'),
                buildPin(comp, 'com', 0, 36, 0, 1, 'io', 'SPDT Common (Center)'),
                buildPin(comp, 't2', 36, 36, 0, 1, 'io', 'SPDT Throw 2 (Right)')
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
                buildPin(comp, 'a', -72, 0, -1, 0, 'io', 'Resistor Lead A'),
                buildPin(comp, 'b', 72, 0, 1, 0, 'io', 'Resistor Lead B')
            ];
        }
        if (comp.kind === 'potentiometer') {
            return [
                buildPin(comp, 't1', -36, 36, 0, 1, 'io', 'Potentiometer Terminal 1 (CCW)'),
                buildPin(comp, 'wiper', 0, 36, 0, 1, 'io', 'Potentiometer Wiper (Adjustable)'),
                buildPin(comp, 't2', 36, 36, 0, 1, 'io', 'Potentiometer Terminal 2 (CW)')
            ];
        }
        if (comp.kind === 'lamp') {
            return [
                buildPin(comp, 'anode', -18, 0, -1, 0, 'in', 'LED Anode (+ Long Leg)'),
                buildPin(comp, 'cathode', 18, 0, 1, 0, 'gnd', 'LED Cathode (− Flat Edge)')
            ];
        }
        if (comp.kind === 'rgb_led') {
            return [
                buildPin(comp, 'r', -54, 36, 0, 1, 'in', 'RGB LED Red Anode (R)'),
                buildPin(comp, 'gnd', -18, 36, 0, 1, 'gnd', 'RGB LED Common Cathode (−)'),
                buildPin(comp, 'g', 18, 36, 0, 1, 'in', 'RGB LED Green Anode (G)'),
                buildPin(comp, 'b', 54, 36, 0, 1, 'in', 'RGB LED Blue Anode (B)')
            ];
        }
        if (comp.kind === 'motor') {
            return [
                buildPin(comp, 'pos', -108, -18, -1, 0, 'in', 'DC Motor Terminal + (CW)'),
                buildPin(comp, 'neg', -108, 18, -1, 0, 'gnd', 'DC Motor Terminal − (Return)')
            ];
        }
        if (comp.kind === 'buzzer') {
            return [
                buildPin(comp, 'pos', -36, 36, 0, 1, 'in', 'Piezo Buzzer + (Positive)'),
                buildPin(comp, 'neg', 36, 36, 0, 1, 'gnd', 'Piezo Buzzer − (Return)')
            ];
        }
        if (comp.kind === 'npn') {
            return [
                buildPin(comp, 'e', -36, 36, 0, 1, 'io', 'NPN 2N2222 Emitter (E)'),
                buildPin(comp, 'b', 0, 36, 0, 1, 'in', 'NPN 2N2222 Base (B)'),
                buildPin(comp, 'c', 36, 36, 0, 1, 'io', 'NPN 2N2222 Collector (C)')
            ];
        }
        if (comp.kind === 'multimeter') {
            return [
                buildPin(comp, 'neg', -72, 252, 0, 1, 'gnd', 'Multimeter COM (− Black Probe)'),
                buildPin(comp, 'pos', 72, 252, 0, 1, 'in', 'Multimeter VΩmA (+ Red Probe)')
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
        if (comp.kind === 'seg7_10') {
            // Authentic 10-Pin Common-Cathode 5161AS 7-Segment Pinout (0.1" = 36px breadboard pitch!)
            // Top Row (Row d, y=-108): 10=g, 9=f, 8=COM, 7=a, 6=b
            // Bot Row (Row g, y=+108):  1=e, 2=d, 3=COM, 4=c, 5=dp
            return [
                buildPin(comp, 'g',    -72, -108, 0, -1, 'in',  'Pin 10 · Segment g (Middle)'),
                buildPin(comp, 'f',    -36, -108, 0, -1, 'in',  'Pin 9 · Segment f (Top-Left)'),
                buildPin(comp, 'com1',   0, -108, 0, -1, 'gnd', 'Pin 8 · Common Cathode (−)'),
                buildPin(comp, 'a',     36, -108, 0, -1, 'in',  'Pin 7 · Segment a (Top)'),
                buildPin(comp, 'b',     72, -108, 0, -1, 'in',  'Pin 6 · Segment b (Top-Right)'),
                buildPin(comp, 'e',    -72,  108, 0,  1, 'in',  'Pin 1 · Segment e (Bottom-Left)'),
                buildPin(comp, 'd',    -36,  108, 0,  1, 'in',  'Pin 2 · Segment d (Bottom)'),
                buildPin(comp, 'com2',   0,  108, 0,  1, 'gnd', 'Pin 3 · Common Cathode (−)'),
                buildPin(comp, 'c',     36,  108, 0,  1, 'in',  'Pin 4 · Segment c (Bottom-Right)'),
                buildPin(comp, 'dp',    72,  108, 0,  1, 'in',  'Pin 5 · Decimal Point (dp)')
            ];
        }
        if (comp.kind === 'diode') {
            return [
                buildPin(comp, 'anode', -72, 0, -1, 0, 'io', 'Diode Anode (+)'),
                buildPin(comp, 'cathode', 72, 0, 1, 0, 'io', 'Diode Cathode (− Silver Band)')
            ];
        }
        if (comp.kind === 'zener') {
            const vz = (Number(comp.vz) || 5.1).toFixed(1);
            return [
                buildPin(comp, 'anode', -72, 0, -1, 0, 'io', `Zener ${vz}V Anode`),
                buildPin(comp, 'cathode', 72, 0, 1, 0, 'io', `Zener ${vz}V Cathode (Black Band)`)
            ];
        }
        if (comp.kind === 'fuse') {
            return [
                buildPin(comp, 'a', -72, 0, -1, 0, 'io', 'Fuse Terminal A'),
                buildPin(comp, 'b', 72, 0, 1, 0, 'io', 'Fuse Terminal B')
            ];
        }
        if (comp.kind === 'capacitor') {
            return [
                buildPin(comp, 'a', -18, 0, 0, 1, 'io', 'Ceramic Capacitor Lead A'),
                buildPin(comp, 'b', 18, 0, 0, 1, 'io', 'Ceramic Capacitor Lead B')
            ];
        }
        if (comp.kind === 'capacitor_elec') {
            return [
                buildPin(comp, 'pos', -18, 0, 0, 1, 'in', 'Electrolytic Capacitor + (Anode)'),
                buildPin(comp, 'neg', 18, 0, 0, 1, 'gnd', 'Electrolytic Capacitor − (Stripe)')
            ];
        }
        if (comp.kind === 'inductor') {
            return [
                buildPin(comp, 'a', -72, 0, -1, 0, 'io', 'Inductor Coil Lead A'),
                buildPin(comp, 'b', 72, 0, 1, 0, 'io', 'Inductor Coil Lead B')
            ];
        }
        if (comp.kind === 'pnp') {
            return [
                buildPin(comp, 'e', -36, 36, 0, 1, 'io', 'PNP 2N3906 Emitter (E)'),
                buildPin(comp, 'b', 0, 36, 0, 1, 'in', 'PNP 2N3906 Base (B)'),
                buildPin(comp, 'c', 36, 36, 0, 1, 'io', 'PNP 2N3906 Collector (C)')
            ];
        }
        if (comp.kind === 'nmos') {
            return [
                buildPin(comp, 'g', -36, 36, 0, 1, 'in', 'N-MOSFET Gate (G)'),
                buildPin(comp, 'd', 0, 36, 0, 1, 'io', 'N-MOSFET Drain (D)'),
                buildPin(comp, 's', 36, 36, 0, 1, 'gnd', 'N-MOSFET Source (S)')
            ];
        }
        if (comp.kind === 'reg7805') {
            return [
                buildPin(comp, 'in', -36, 36, 0, 1, 'in', '7805 Input (+7V to +12V)'),
                buildPin(comp, 'gnd', 0, 36, 0, 1, 'gnd', '7805 Ground (0V)'),
                buildPin(comp, 'out', 36, 36, 0, 1, 'vcc', '7805 Regulated Output (+5.0V)')
            ];
        }
        if (comp.kind === 'relay') {
            return [
                buildPin(comp, 'coil1', -36, -72, 0, -1, 'in', '5V Relay Coil + (Pin 1)'),
                buildPin(comp, 'coil2', 36, -72, 0, -1, 'gnd', '5V Relay Coil − (Pin 2)'),
                buildPin(comp, 'nc', -36, 72, 0, 1, 'io', 'Relay Normally Closed (NC)'),
                buildPin(comp, 'com', 0, 72, 0, 1, 'io', 'Relay Common Armature (COM)'),
                buildPin(comp, 'no', 36, 72, 0, 1, 'io', 'Relay Normally Open (NO)')
            ];
        }
        if (comp.kind === 'ldr') {
            return [
                buildPin(comp, 'a', -36, 0, 0, 1, 'io', 'Photoresistor (LDR) Lead A'),
                buildPin(comp, 'b', 36, 0, 0, 1, 'io', 'Photoresistor (LDR) Lead B')
            ];
        }
        if (comp.kind === 'thermistor') {
            return [
                buildPin(comp, 'a', -18, 0, 0, 1, 'io', 'NTC Thermistor Lead A'),
                buildPin(comp, 'b', 18, 0, 0, 1, 'io', 'NTC Thermistor Lead B')
            ];
        }
        if (comp.kind === 'bulb') {
            return [
                buildPin(comp, 'a', -36, 0, 0, 1, 'io', 'Incandescent Bulb Terminal A'),
                buildPin(comp, 'b', 36, 0, 0, 1, 'io', 'Incandescent Bulb Terminal B')
            ];
        }
        if (comp.kind === 'ic555') {
            return [
                buildPin(comp, '1', -54,  72, 0,  1, 'gnd', 'Pin 1 · GND (0V)'),
                buildPin(comp, '2', -18,  72, 0,  1, 'in',  'Pin 2 · TRIG (< 1/3 VCC sets OUT)'),
                buildPin(comp, '3',  18,  72, 0,  1, 'out', 'Pin 3 · OUT (Timer Output)'),
                buildPin(comp, '4',  54,  72, 0,  1, 'in',  'Pin 4 · RESET (Active-Low)'),
                buildPin(comp, '5',  54, -72, 0, -1, 'io',  'Pin 5 · CTRL (2/3 VCC Control)'),
                buildPin(comp, '6',  18, -72, 0, -1, 'in',  'Pin 6 · THRES (> 2/3 VCC resets OUT)'),
                buildPin(comp, '7', -18, -72, 0, -1, 'io',  'Pin 7 · DISCH (Open-Collector Discharge)'),
                buildPin(comp, '8', -54, -72, 0, -1, 'vcc', 'Pin 8 · VCC (+4.5V to +15V)')
            ];
        }
        if (comp.kind === 'opamp') {
            return [
                buildPin(comp, '1', -54,  72, 0,  1, 'io',  'Pin 1 · Offset Null 1'),
                buildPin(comp, '2', -18,  72, 0,  1, 'in',  'Pin 2 · Inverting Input (IN−)'),
                buildPin(comp, '3',  18,  72, 0,  1, 'in',  'Pin 3 · Non-Inverting Input (IN+)'),
                buildPin(comp, '4',  54,  72, 0,  1, 'gnd', 'Pin 4 · V− (Negative Supply / GND)'),
                buildPin(comp, '5',  54, -72, 0, -1, 'io',  'Pin 5 · Offset Null 2'),
                buildPin(comp, '6',  18, -72, 0, -1, 'out', 'Pin 6 · Analog Output (OUT)'),
                buildPin(comp, '7', -18, -72, 0, -1, 'vcc', 'Pin 7 · V+ (Positive Supply)'),
                buildPin(comp, '8', -54, -72, 0, -1, 'io',  'Pin 8 · NC (No Connect)')
            ];
        }
        if (comp.kind === 'coin3v') {
            return [
                buildPin(comp, 'neg', -72, 0, -1, 0, 'gnd', 'CR2032 Negative (− 0V)'),
                buildPin(comp, 'pos',  72, 0,  1, 0, 'vcc', 'CR2032 Positive (+3.0V)')
            ];
        }
        if (comp.kind === 'reg33') {
            return [
                buildPin(comp, 'in',  -36, 36, 0, 1, 'in',  'LD33V Input (+4.4V to +15V)'),
                buildPin(comp, 'gnd',   0, 36, 0, 1, 'gnd', 'LD33V Ground (0V)'),
                buildPin(comp, 'out',  36, 36, 0, 1, 'vcc', 'LD33V Regulated Output (+3.3V)')
            ];
        }
        if (comp.kind === 'schottky') {
            return [
                buildPin(comp, 'anode',   -72, 0, -1, 0, 'io', '1N5819 Schottky Anode (+)'),
                buildPin(comp, 'cathode',  72, 0,  1, 0, 'io', '1N5819 Schottky Cathode (− Gold Band)')
            ];
        }
        if (comp.kind === 'pmos') {
            return [
                buildPin(comp, 'g', -36, 36, 0, 1, 'in', 'IRF9540N P-MOSFET Gate (G)'),
                buildPin(comp, 'd',   0, 36, 0, 1, 'io', 'IRF9540N P-MOSFET Drain (D)'),
                buildPin(comp, 's',  36, 36, 0, 1, 'io', 'IRF9540N P-MOSFET Source (S)')
            ];
        }
        if (comp.kind === 'optocoupler') {
            return [
                buildPin(comp, 'anode',   -18, -72, 0, -1, 'in',  'Pin 1 · IR LED Anode (+)'),
                buildPin(comp, 'cathode',  18, -72, 0, -1, 'gnd', 'Pin 2 · IR LED Cathode (−)'),
                buildPin(comp, 'col',     -18,  72, 0,  1, 'io',  'Pin 4 · Isolated Collector (C)'),
                buildPin(comp, 'emit',     18,  72, 0,  1, 'io',  'Pin 3 · Isolated Emitter (E)')
            ];
        }
        if (comp.kind === 'dip4_bb') {
            const xs = [-54, -18, 18, 54];
            const out = [];
            for (let i = 0; i < 4; i++) {
                out.push(buildPin(comp, `a${i}`, xs[i], -72, 0, -1, 'io', `DIP Switch ${i + 1} Top (A${i})`));
                out.push(buildPin(comp, `b${i}`, xs[i],  72, 0,  1, 'io', `DIP Switch ${i + 1} Bottom (B${i})`));
            }
            return out;
        }
        if (comp.kind === 'tilt') {
            return [
                buildPin(comp, 'a', -18, 0, 0, 1, 'io', 'Tilt Switch Terminal A'),
                buildPin(comp, 'b',  18, 0, 0, 1, 'io', 'Tilt Switch Terminal B')
            ];
        }
        if (comp.kind === 'pir') {
            return [
                buildPin(comp, 'vcc', -36, 36, 0, 1, 'vcc', 'PIR Power VCC (+5V to +12V)'),
                buildPin(comp, 'out',   0, 36, 0, 1, 'out', 'PIR Motion Output (3.3V HIGH / 0V LOW)'),
                buildPin(comp, 'gnd',  36, 36, 0, 1, 'gnd', 'PIR Ground (0V)')
            ];
        }
        if (comp.kind === 'tmp36') {
            return [
                buildPin(comp, 'vcc',  -36, 36, 0, 1, 'vcc', 'TMP36 Supply +Vs (2.7V–5.5V)'),
                buildPin(comp, 'vout',   0, 36, 0, 1, 'out', 'TMP36 Analog Vout (0.5V + 10mV/°C)'),
                buildPin(comp, 'gnd',   36, 36, 0, 1, 'gnd', 'TMP36 Ground (0V)')
            ];
        }
        if (comp.kind === 'led_bar') {
            const xs = [-126, -90, -54, -18, 18, 54, 90, 126];
            const out = [];
            for (let i = 0; i < 8; i++) {
                out.push(buildPin(comp, `a${i}`, xs[i], -72, 0, -1, 'in',  `LED Bar #${i + 1} Anode (+)`));
                out.push(buildPin(comp, `k${i}`, xs[i],  72, 0,  1, 'gnd', `LED Bar #${i + 1} Cathode (−)`));
            }
            return out;
        }
        if (comp.kind === 'vib_motor') {
            return [
                buildPin(comp, 'neg', -36, 0, 0, 1, 'gnd', 'Vibration Motor Negative (−)'),
                buildPin(comp, 'pos',  36, 0, 0, 1, 'in',  'Vibration Motor Positive (+ 3V–5V)')
            ];
        }
        if (comp.kind === 'servo') {
            return [
                buildPin(comp, 'gnd', -36, 36, 0, 1, 'gnd', 'SG90 Servo Ground (Brown 0V)'),
                buildPin(comp, 'vcc',   0, 36, 0, 1, 'vcc', 'SG90 Servo Power (Red +5V)'),
                buildPin(comp, 'sig',  36, 36, 0, 1, 'in',  'SG90 Servo Control Signal (Orange 0–5V → 0°–180°)')
            ];
        }
        if (comp.kind === 'l293d') {
            const xs = [-126, -90, -54, -18, 18, 54, 90, 126];
            return [
                buildPin(comp, '1',  xs[0],  72, 0,  1, 'in',  'Pin 1 · EN1,2 (Enable Channel 1–2)'),
                buildPin(comp, '2',  xs[1],  72, 0,  1, 'in',  'Pin 2 · IN1 (Driver 1 Input)'),
                buildPin(comp, '3',  xs[2],  72, 0,  1, 'out', 'Pin 3 · OUT1 (Motor Terminal A)'),
                buildPin(comp, '4',  xs[3],  72, 0,  1, 'gnd', 'Pin 4 · GND (Common Ground)'),
                buildPin(comp, '5',  xs[4],  72, 0,  1, 'gnd', 'Pin 5 · GND (Common Ground)'),
                buildPin(comp, '6',  xs[5],  72, 0,  1, 'out', 'Pin 6 · OUT2 (Motor Terminal B)'),
                buildPin(comp, '7',  xs[6],  72, 0,  1, 'in',  'Pin 7 · IN2 (Driver 2 Input)'),
                buildPin(comp, '8',  xs[7],  72, 0,  1, 'vcc', 'Pin 8 · VCC2 (Motor Supply 4.5–36V)'),
                buildPin(comp, '9',  xs[7], -72, 0, -1, 'in',  'Pin 9 · EN3,4 (Enable Channel 3–4)'),
                buildPin(comp, '10', xs[6], -72, 0, -1, 'in',  'Pin 10 · IN3 (Driver 3 Input)'),
                buildPin(comp, '11', xs[5], -72, 0, -1, 'out', 'Pin 11 · OUT3 (Motor 2 Terminal A)'),
                buildPin(comp, '12', xs[4], -72, 0, -1, 'gnd', 'Pin 12 · GND (Common Ground)'),
                buildPin(comp, '13', xs[3], -72, 0, -1, 'gnd', 'Pin 13 · GND (Common Ground)'),
                buildPin(comp, '14', xs[2], -72, 0, -1, 'out', 'Pin 14 · OUT4 (Motor 2 Terminal B)'),
                buildPin(comp, '15', xs[1], -72, 0, -1, 'in',  'Pin 15 · IN4 (Driver 4 Input)'),
                buildPin(comp, '16', xs[0], -72, 0, -1, 'vcc', 'Pin 16 · VCC1 (Logic Supply +5V)')
            ];
        }
        if (comp.kind === 'scope_mini') {
            return [
                buildPin(comp, 'neg', -72, 144, 0, 1, 'gnd', 'Oscilloscope Ground Reference (GND)'),
                buildPin(comp, 'pos',  72, 144, 0, 1, 'in',  'Oscilloscope Channel 1 Probe (CH1+)')
            ];
        }
        return [];
    }

    function allICPins(doc) {
        const map = new Map();
        for (const comp of doc.components) {
            for (const p of getComponentPins(comp)) {
                map.set(p.key, p);
            }
        }
        return map;
    }

    function getComponentBounds(comp) {
        const { x, y } = comp.position;
        const rot = ((comp.rotation || 0) % 360 + 360) % 360;
        const swapped = rot === 90 || rot === 270;
        let w = 84, h = 52;
        if (comp.kind === 'ic') {
            const spec = IC_CATALOG[comp.model];
            const pc = spec?.pinCount || 14;
            w = (pc / 2) * 36 + 12;
            h = 148;
        } else if (comp.kind === 'breadboard') {
            const solverMod = getSolverMod();
            const spec = solverMod ? solverMod.getBreadboardSpec(comp.variant || 'half') : { width: 1188, height: 704 };
            w = spec.width;
            h = spec.height;
        } else if (comp.kind === 'battery') {
            const cells = Math.max(1, Math.min(4, Math.round(comp.cells || (comp.voltage ? comp.voltage / 1.5 : 3))));
            w = 456;
            h = Math.max(124, cells * 66 + 48);
        } else if (comp.kind === 'battery9v') {
            w = 204;
            h = 368;
        } else if (comp.kind === 'psu') {
            w = 900;
            h = 668;
        } else if (comp.kind === 'func_gen') {
            w = 310;
            h = 216;
        } else if (comp.kind === 'curr_src') {
            w = 276;
            h = 204;
        } else if (comp.kind === 'resistor' || comp.kind === 'diode' || comp.kind === 'zener' || comp.kind === 'schottky' || comp.kind === 'fuse' || comp.kind === 'inductor') {
            w = 148;
            h = 44;
        } else if (comp.kind === 'coin3v') {
            w = 152;
            h = 104;
        } else if (comp.kind === 'capacitor' || comp.kind === 'thermistor' || comp.kind === 'tilt') {
            w = 64;
            h = 78;
        } else if (comp.kind === 'capacitor_elec') {
            w = 64;
            h = 92;
        } else if (comp.kind === 'ldr') {
            w = 84;
            h = 78;
        } else if (comp.kind === 'vib_motor') {
            w = 104;
            h = 108;
        } else if (comp.kind === 'bulb') {
            w = 84;
            h = 98;
        } else if (comp.kind === 'pnp' || comp.kind === 'tmp36') {
            w = 88;
            h = 104;
        } else if (comp.kind === 'nmos' || comp.kind === 'pmos' || comp.kind === 'reg7805' || comp.kind === 'reg33') {
            w = 96;
            h = 132;
        } else if (comp.kind === 'pir') {
            w = 120;
            h = 136;
        } else if (comp.kind === 'servo') {
            w = 172;
            h = 176;
        } else if (comp.kind === 'relay') {
            w = 128;
            h = 154;
        } else if (comp.kind === 'optocoupler') {
            w = 80;
            h = 152;
        } else if (comp.kind === 'ic555' || comp.kind === 'opamp' || comp.kind === 'dip4_bb') {
            w = 156;
            h = 152;
        } else if (comp.kind === 'led_bar' || comp.kind === 'l293d') {
            w = 304;
            h = 152;
        } else if (comp.kind === 'scope_mini') {
            w = 356;
            h = 276;
        } else if (comp.kind === 'motor') {
            w = 244;
            h = 152;
        } else if (comp.kind === 'multimeter') {
            w = 316;
            h = 524;
        } else if (comp.kind === 'potentiometer') {
            w = 104;
            h = 132;
        } else if (comp.kind === 'pushbutton') {
            w = 82;
            h = 82;
        } else if (comp.kind === 'spdt') {
            w = 112;
            h = 88;
        } else if (comp.kind === 'buzzer') {
            w = 96;
            h = 116;
        } else if (comp.kind === 'rgb_led') {
            w = 120;
            h = 116;
        } else if (comp.kind === 'npn') {
            w = 86;
            h = 96;
        } else if (comp.kind === 'lamp') {
            w = 56;
            h = 98;
        } else if (comp.kind === 'seg7_10') {
            w = 172;
            h = 224;
        } else if (comp.kind === 'seg7' || comp.kind === 'dip4') {
            w = 88;
            h = 152;
        } else if (comp.kind === 'gnd') {
            w = 48;
            h = 46;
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

    function inferWireColor(doc, pinAKey, pinBKey) {
        const checkKey = k => {
            if (!k) return null;
            const [cid, pin] = k.split(':');
            const c = doc?.components?.find(x => x.id === cid);
            if (!c) return null;
            if (c.kind === 'gnd') return 'black';
            if ((c.kind === 'battery' || c.kind === 'battery9v' || c.kind === 'psu' || c.kind === 'func_gen' || c.kind === 'curr_src') && pin === 'pos') return 'red';
            if ((c.kind === 'battery' || c.kind === 'battery9v' || c.kind === 'psu' || c.kind === 'func_gen' || c.kind === 'curr_src') && pin === 'neg') return 'black';
            if (c.kind === 'ic') {
                const sp = IC_CATALOG[c.model];
                if (sp && String(sp.vccPin) === pin) return 'red';
                if (sp && String(sp.gndPin) === pin) return 'black';
            }
            if (c.kind === 'breadboard') {
                if (pin.startsWith('tp') || pin.startsWith('bp')) return 'red';
                if (pin.startsWith('tn') || pin.startsWith('bn')) return 'black';
            }
            return null;
        };
        const a = checkKey(pinAKey);
        const b = checkKey(pinBKey);
        if (a === 'red' || b === 'red') return 'red';
        if (a === 'black' || b === 'black') return 'black';
        return null;
    }

    function connectICWire(doc, pinAKey, pinBKey, waypoints = [], extra = {}) {
        if (!pinAKey || !pinBKey || pinAKey === pinBKey) return false;
        const exists = doc.wires.some(
            w => (w.from === pinAKey && w.to === pinBKey) || (w.from === pinBKey && w.to === pinAKey)
        );
        if (exists) return false;
        const chosenColor = (extra && extra.color && extra.color !== 'auto')
            ? extra.color
            : inferWireColor(doc, pinAKey, pinBKey);
        syncNextUidFromDoc(doc);
        let wireId = (extra && extra.id) || uid('w');
        while (doc.wires.some(w => w.id === wireId)) wireId = uid('w');
        const wireObj = {
            id: wireId,
            from: pinAKey,
            to: pinBKey,
            waypoints: Array.isArray(waypoints) ? waypoints : []
        };
        if (chosenColor) wireObj.color = chosenColor;
        if (extra && extra.label) wireObj.label = extra.label;
        doc.wires.push(wireObj);
        return true;
    }

    function tidyAllWires(doc) {
        if (!doc || !Array.isArray(doc.wires)) return doc;
        for (const w of doc.wires) {
            w.waypoints = [];
            if (!w.color) {
                const inferred = inferWireColor(doc, w.from, w.to);
                if (inferred) w.color = inferred;
            }
        }
        return doc;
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
        // AND(0, X)=0, NAND(0, X)=1, OR(1, X)=1, NOR(1, X)=0 (enables cross-coupled 7400/7402 SR latches & contention masking!)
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
                else if (l.sN === 0 && l.rN === 0) q[l.idx] = 1;
                outPins.set(l.qPin, q[l.idx]);
            }
            if (isCommit) { st.q = q; st.qBar = q.map(b => (b ? 0 : 1)); }
            summary = `Q=${q[3]}${q[2]}${q[1]}${q[0]}`;
        } else if (comp.model === '74283') {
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
            const addr = (P(3, 0) << 2) | (P(2, 0) << 1) | P(1, 0);
            const enabled = P(4, 0) === 0 && P(5, 0) === 0 && P(6, 1) === 1;
            const yPins = [15, 14, 13, 12, 11, 10, 9, 7];
            for (let i = 0; i < 8; i++) {
                outPins.set(yPins[i], (enabled && i === addr) ? 0 : 1);
            }
            summary = enabled ? `SEL=Y${addr}' (A=${addr})` : 'DISABLED';
        } else if (comp.model === '74151') {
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
        } else if (comp.model === '74595') {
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
            outPins.set(9, (shift >> 7) & 1);
            summary = `SR=0x${shift.toString(16).toUpperCase().padStart(2, '0')} LAT=0x${latch.toString(16).toUpperCase().padStart(2, '0')}`;
        } else if (comp.model === '74194') {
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
            const cka = P(14, 0), ckb = P(1, 0);
            const r0 = P(2, 0) === 1 && P(3, 0) === 1;
            const r9 = P(6, 0) === 1 && P(7, 0) === 1;
            let qa = st.qa90 ? 1 : 0;
            let mod5 = (st.mod5_90 || 0) % 5;
            if (r9) {
                qa = 1; mod5 = 4;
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

    function evaluateICBench(doc, simOpts = {}) {
        const solverMod = getSolverMod();
        if (solverMod && typeof solverMod.evaluateHybridBench === 'function') {
            const res = solverMod.evaluateHybridBench(doc, {
                IC_CATALOG,
                evalSingleGate,
                allICPins,
                getComponentPins,
                evalMsiIC
            }, simOpts);
            // Compute per-segment illumination for realistic 10-pin 7-segment displays (seg7_10)
            // directly from the untouched solver's pinVoltages & pinToNet maps!
            const seg7TenStates = new Map();
            const segNames = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'dp'];
            for (const comp of doc.components) {
                if (comp.kind !== 'seg7_10') continue;
                const vCom1 = res.pinVoltages ? res.pinVoltages.get(`${comp.id}:com1`) : null;
                const vCom2 = res.pinVoltages ? res.pinVoltages.get(`${comp.id}:com2`) : null;
                const vCom = (vCom1 !== null && vCom1 !== undefined && Number.isFinite(vCom1))
                    ? vCom1
                    : (vCom2 !== null && vCom2 !== undefined && Number.isFinite(vCom2) ? vCom2 : null);

                // Collect strong voltage source positive net IDs (> 3.6V) to detect direct un-resisted segment shorts
                const highSrcNets = new Set();
                for (const c of doc.components) {
                    if (c.kind === 'battery' || c.kind === 'battery9v' || c.kind === 'psu') {
                        const vp = res.pinVoltages ? res.pinVoltages.get(`${c.id}:pos`) : null;
                        if (vp !== null && vp > 3.6) {
                            const nid = res.pinToNet.get(`${c.id}:pos`);
                            if (nid !== undefined) highSrcNets.add(nid);
                        }
                    }
                }

                const segs = {};
                let litCount = 0;
                let anyOverloaded = false;
                for (const sn of segNames) {
                    const key = `${comp.id}:${sn}`;
                    const vSeg = res.pinVoltages ? res.pinVoltages.get(key) : null;
                    const drop = (vSeg !== null && vSeg !== undefined && vCom !== null) ? (vSeg - vCom) : 0;
                    const iMa = drop > 2.0 ? ((drop - 2.0) / 25) * 1000 : 0;
                    const segNet = res.pinToNet.get(key);
                    const directHigh = (segNet !== undefined && highSrcNets.has(segNet) && drop > 3.6) || iMa > 55;
                    const lit = (drop >= 2.01 && iMa >= 0.4) && !directHigh;
                    if (lit) litCount++;
                    if (directHigh) anyOverloaded = true;
                    segs[sn] = {
                        lit,
                        overloaded: directHigh,
                        voltageDrop: drop,
                        currentMa: iMa,
                        brightness: lit ? Math.max(0.35, Math.min(1, iMa / 15)) : 0
                    };
                }
                if (anyOverloaded && Array.isArray(res.faults)) {
                    res.faults.push({
                        compId: comp.id,
                        label: comp.label || '7-SEG',
                        message: '7-Segment pin connected directly to >3.6V without a 220Ω resistor!'
                    });
                }
                seg7TenStates.set(comp.id, { segs, litCount, overloaded: anyOverloaded });
            }
            res.seg7TenStates = seg7TenStates;
            return res;
        }

        const dt = Math.max(0, Number(simOpts?.dt) || 0);
        const monostableStepped = new Set();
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

        // Resistors conduct logic polarity between leads a and b
        // Closed switches conduct between in and out when both terminals are wired in series
        for (const comp of doc.components) {
            if (comp.kind === 'resistor') {
                addEdge(`${comp.id}:a`, `${comp.id}:b`);
            } else if (comp.kind === 'switch' && comp.closed) {
                const inKey = `${comp.id}:in`;
                const outKey = `${comp.id}:out`;
                if (wireConnectedPins.has(inKey) && wireConnectedPins.has(outKey)) {
                    addEdge(inKey, outKey);
                }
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
            pinToNet.set(k, netIdx);
            while (queue.length) {
                const cur = queue.shift();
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
            } else if (comp.kind === 'gnd') {
                baseStrongDrivers.set(`${comp.id}:pin`, 0);
            } else if (comp.kind === 'clock') {
                baseStrongDrivers.set(`${comp.id}:out`, comp.value ? 1 : 0);
            } else if (comp.kind === 'dip4') {
                const bits = Array.isArray(comp.bits) ? comp.bits : [0, 0, 0, 0];
                for (let b = 0; b < 4; b++) {
                    const key = `${comp.id}:B${b}`;
                    if (bits[b]) baseStrongDrivers.set(key, 1);
                    else baseWeakDrivers.set(key, 0);
                }
            } else if (comp.kind === 'switch') {
                const inKey = `${comp.id}:in`;
                const outKey = `${comp.id}:out`;
                const inWired = wireConnectedPins.has(inKey);
                const outWired = wireConnectedPins.has(outKey);
                if (inWired && outWired) {
                    if (!comp.closed) {
                        openSeriesSwitches.push({ inKey, outKey });
                    }
                } else {
                    // Standalone logic switch mode (works whether user wired 'out' or 'in'):
                    const activeKey = (inWired && !outWired) ? inKey : outKey;
                    if (comp.closed) {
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

        const icOutputDrivers = new Map(); // pinKey -> 0 | 1
        const icStates = new Map();        // compId -> { powered, fault, gates: Map(gateId -> { outVal, inVals }), msiSummary }

        // Uses outer evalMsiIC() (single source of truth for all 14 MSI & sequential 74xx ICs)

        function resolveNets() {
            const netState = nets.map(net => {
                let hasStrong1 = false;
                let hasStrong0 = false;
                let hasWeak1 = false;
                let hasWeak0 = false;

                for (const pk of net.pins) {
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
                }
                return { hasStrong1, hasStrong0, hasWeak1, hasWeak0 };
            });

            // If an open series switch has +5V (strong 1) on one side and no strong driver on the other,
            // provide a weak logic-0 pull-down on the load side for IC logic inputs (not a true ground sink).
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
                }
            }

            for (let i = 0; i < nets.length; i++) {
                const net = nets[i];
                const { hasStrong1, hasStrong0, hasWeak1, hasWeak0 } = netState[i];

                net.conflict = hasStrong1 && hasStrong0;
                net.hasTrueGround = hasStrong0 && !hasStrong1;
                if (net.conflict) {
                    net.value = 1; // energized fault net
                } else if (hasStrong1) {
                    net.value = 1;
                } else if (hasStrong0) {
                    net.value = 0;
                } else if (hasWeak1) {
                    net.value = 1;
                } else if (hasWeak0) {
                    net.value = 0;
                } else {
                    net.value = null;
                }
            }
        }

        function getPinValue(pinKey) {
            const netIdx = pinToNet.get(pinKey);
            if (netIdx === undefined) return null;
            return nets[netIdx].value;
        }

        resolveNets();

        const SEQ_MSI_MODELS = new Set([
            '7473', '7474', '7475', '7476', '7490', '7492', '7493', '74107', '74109', '74112',
            '74121', '74123', '74160', '74161', '74162', '74163', '74164', '74165', '74166',
            '74173', '74174', '74175', '74190', '74191', '74192', '74193', '74194', '74195',
            '74259', '74273', '74279', '74299', '74373', '74374', '74377', '74390', '74393',
            '74594', '74595', '74670', '744060', '744094', '4017', 'NE555'
        ]);

        function runCombinationalSettle(maxIter = 32, combOnly = false) {
            for (let iter = 0; iter < maxIter; iter++) {
                let changed = false;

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
                                const outKey = `${comp.id}:${p}`;
                                if (icOutputDrivers.has(outKey)) {
                                    icOutputDrivers.delete(outKey);
                                    changed = true;
                                }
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
                                const outKey = `${comp.id}:${p}`;
                                if (icOutputDrivers.has(outKey)) {
                                    icOutputDrivers.delete(outKey);
                                    changed = true;
                                }
                            }
                        }
                        for (const [p, outVal] of outPins.entries()) {
                            const outKey = `${comp.id}:${p}`;
                            const prev = icOutputDrivers.get(outKey) ?? null;
                            if (outVal === 0 || outVal === 1) {
                                if (prev !== outVal) {
                                    icOutputDrivers.set(outKey, outVal);
                                    changed = true;
                                }
                            } else if (icOutputDrivers.has(outKey)) {
                                icOutputDrivers.delete(outKey);
                                changed = true;
                            }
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
                    for (const g of spec.gates) {
                        const outKey = `${comp.id}:${g.output}`;
                        if (!powered) {
                            if (icOutputDrivers.has(outKey)) {
                                icOutputDrivers.delete(outKey);
                                changed = true;
                            }
                            gateResults.set(g.id, { outVal: null, inVals: g.inputs.map(p => getPinValue(`${comp.id}:${p}`)) });
                            continue;
                        }

                        const inVals = g.inputs.map(p => getPinValue(`${comp.id}:${p}`));
                        const outVal = evalSingleGate(g.type, inVals);
                        gateResults.set(g.id, { outVal, inVals });

                        const prev = icOutputDrivers.get(outKey) ?? null;
                        if (outVal === 0 || outVal === 1) {
                            if (prev !== outVal) {
                                icOutputDrivers.set(outKey, outVal);
                                changed = true;
                            }
                        } else if (icOutputDrivers.has(outKey)) {
                            icOutputDrivers.delete(outKey);
                            changed = true;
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
                if (!changed) break;
            }
        }

        // Phase A: Pre-edge combinational & latch settle
        runCombinationalSettle(32);

        // Phase B: Synchronous master-slave edge sample & commit using settled pre-edge net values
        // (up to 16 ripple-clock cascade passes + combOnly post-commit combinational settle)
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
                if (!st || !st.powered) continue;

                const { outPins, summary } = evalMsiIC(comp, spec, getPreEdgePinValue, 'commit', dt, monostableStepped);
                st.msiSummary = summary;
                for (const p of (spec.outputs || [])) {
                    if (!outPins.has(p)) {
                        const outKey = `${comp.id}:${p}`;
                        if (icOutputDrivers.has(outKey)) {
                            icOutputDrivers.delete(outKey);
                            edgeChanged = true;
                        }
                    }
                }
                for (const [p, outVal] of outPins.entries()) {
                    const outKey = `${comp.id}:${p}`;
                    const prev = icOutputDrivers.get(outKey) ?? null;
                    if (outVal === 0 || outVal === 1) {
                        if (prev !== outVal) {
                            icOutputDrivers.set(outKey, outVal);
                            edgeChanged = true;
                        }
                    } else if (icOutputDrivers.has(outKey)) {
                        icOutputDrivers.delete(outKey);
                        edgeChanged = true;
                    }
                }
            }

            if (!edgeChanged) break;
            resolveNets();
            runCombinationalSettle(32, true);
        }

        // Evaluate lamps, 7-seg displays, and logic probes
        const lampStates = new Map();
        const segStates = new Map();
        const probeStates = new Map();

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
            }
        }
        if (poweredIcIds.length > 0) {
            const propMod = getPropagatorMod();
            if (propMod && typeof propMod.computeSccCriticalPath === 'function') {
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
                const resCrit = propMod.computeSccCriticalPath(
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

        return {
            pins,
            pinToNet,
            pinValues,
            pinConflicts,
            icStates,
            lampStates,
            segStates,
            probeStates,
            anyShort,
            anyReverse,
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
            if (!colX && !colY) out.push(b);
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

    function routeICWire(p1, p2, waypoints = [], doc = null, laneShift = 0) {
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

        const boxes = doc && doc.components
            ? doc.components.filter(c => c.kind !== 'breadboard').map(c => {
                const b = getComponentBounds(c);
                // Keep inner body of endpoint components protected (so wires exiting a pin cannot cut backwards across their own housing!),
                // and pad non-endpoint components by 12px so wires detour cleanly around them!
                if (c.id === p1.compId || c.id === p2.compId) {
                    return {
                        left: b.left + 12,
                        right: b.right - 12,
                        top: b.top + 12,
                        bottom: b.bottom - 12
                    };
                }
                return {
                    left: b.left - 12,
                    right: b.right + 12,
                    top: b.top - 12,
                    bottom: b.bottom + 12
                };
            })
            : [];

        if (Math.abs(p1.x - p2.x) < 1 && (!p1Vert || (p1.y < p2.y ? (p1.dir?.dy || 0) >= 0 : (p1.dir?.dy || 0) <= 0))) {
            if (!boxes.length || segmentHitsBoxes(p1, p2, boxes) === 0) {
                return [{ x: p1.x, y: p1.y }, { x: p2.x, y: p2.y }];
            }
        }
        if (Math.abs(p1.y - p2.y) < 1 && !p1Vert && !p2Vert) {
            if (!boxes.length || segmentHitsBoxes(p1, p2, boxes) === 0) {
                return [{ x: p1.x, y: p1.y }, { x: p2.x, y: p2.y }];
            }
        }

        const midX = Math.round(((s1.x + s2.x) / 2) / GRID) * GRID + laneShift;
        const midY = Math.round(((s1.y + s2.y) / 2) / GRID) * GRID + laneShift;

        const candidates = [
            orthogonalPath([s1, { x: s1.x, y: midY }, { x: s2.x, y: midY }, s2], true),
            orthogonalPath([s1, { x: midX, y: s1.y }, { x: midX, y: s2.y }, s2], false),
            orthogonalPath([s1, s2], p1Vert),
            orthogonalPath([s1, s2], !p1Vert)
        ];

        if (boxes.length) {
            for (const box of boxes) {
                for (const y of [box.top - 24 + laneShift, box.bottom + 24 + laneShift]) {
                    candidates.push(orthogonalPath([s1, { x: s1.x, y }, { x: s2.x, y }, s2], true));
                }
                for (const x of [box.left - 24 + laneShift, box.right + 24 + laneShift]) {
                    candidates.push(orthogonalPath([s1, { x, y: s1.y }, { x, y: s2.y }, s2], false));
                }
            }
        }

        function scoreCandidate(inner, idx) {
            const full = simplifyPath([{ x: p1.x, y: p1.y }, ...inner, { x: p2.x, y: p2.y }]);
            let len = 0;
            let hits = 0;
            for (let i = 1; i < full.length; i++) {
                len += Math.hypot(full[i].x - full[i - 1].x, full[i].y - full[i - 1].y);
                if (boxes.length) {
                    hits += segmentHitsBoxes(full[i - 1], full[i], boxes);
                }
            }
            const bends = Math.max(0, full.length - 2);
            return hits * 1e7 + len + bends * 18 + idx * 0.5;
        }

        let best = candidates[0];
        let bestScore = scoreCandidate(best, 0);
        for (let i = 1; i < candidates.length; i++) {
            const sc = scoreCandidate(candidates[i], i);
            if (sc < bestScore) {
                bestScore = sc;
                best = candidates[i];
            }
        }

        return simplifyPath([{ x: p1.x, y: p1.y }, ...best, { x: p2.x, y: p2.y }]);
    }

    let _elWireGeomKey = '';
    let _elWireGeomCache = null;

    function buildELWireGeomKey(doc) {
        let key = `${doc.components.length}|${doc.wires.length}|`;
        for (let i = 0; i < doc.components.length; i++) {
            const c = doc.components[i];
            key += `${c.id}:${c.position.x},${c.position.y},${c.rotation || 0};`;
        }
        key += '#';
        for (let i = 0; i < doc.wires.length; i++) {
            const w = doc.wires[i];
            key += `${w.id}:${w.from}>${w.to}`;
            if (w.waypoints && w.waypoints.length) {
                for (let j = 0; j < w.waypoints.length; j++) {
                    key += `@${w.waypoints[j].x},${w.waypoints[j].y}`;
                }
            }
            key += ';';
        }
        return key;
    }

    function getCachedICWireGeometry(doc, pins, pinToNet = null) {
        if (!doc || !pins) {
            return { routes: new Map(), crossingsByWire: new Map(), junctions: [], horizSegs: [], vertSegs: [], wireBBoxes: new Map() };
        }
        const key = buildELWireGeomKey(doc);
        if (_elWireGeomCache && _elWireGeomKey === key) {
            return _elWireGeomCache;
        }
        const geom = computeICWireGeometry(doc, pins, pinToNet);
        _elWireGeomKey = key;
        _elWireGeomCache = geom;
        return geom;
    }

    function computeICWireGeometry(doc, pins, pinToNet = null) {
        const routes = new Map();
        const wireBBoxes = new Map();
        const horizSegs = [];
        const vertSegs = [];
        const vertBuckets = new Map();
        const horizBuckets = new Map();
        const LANE_B = 10;
        const shifts = [0, 14, -14, 28, -28, 42, -42, 56, -56, 70, -70];

        for (const w of doc.wires) {
            const p1 = pins.get(w.from);
            const p2 = pins.get(w.to);
            const netId = pinToNet ? pinToNet.get(w.from) : w.from;
            let pts = routeICWire(p1, p2, w.waypoints, doc, 0);

            // Auto-separate overlapping parallel vertical or horizontal lanes on different nets via O(1) spatial buckets
            if (!w.waypoints || !w.waypoints.length) {
                for (let si = 0; si < shifts.length; si++) {
                    const sh = shifts[si];
                    const tryPts = sh === 0 ? pts : routeICWire(p1, p2, null, doc, sh);
                    let overlap = false;
                    for (let i = 1; i < tryPts.length - 1; i++) {
                        const a = tryPts[i - 1];
                        const b = tryPts[i];
                        if (Math.abs(a.x - b.x) < 1e-4 && Math.abs(a.y - b.y) > 4) {
                            const minY = Math.min(a.y, b.y);
                            const maxY = Math.max(a.y, b.y);
                            const bx = Math.round(a.x / LANE_B);
                            for (let dx = -1; dx <= 1 && !overlap; dx++) {
                                const list = vertBuckets.get(bx + dx);
                                if (!list) continue;
                                for (let vi = 0; vi < list.length; vi++) {
                                    const v = list[vi];
                                    if (v.netId !== netId && Math.abs(v.x - a.x) < 8 && Math.min(maxY, v.y2) - Math.max(minY, v.y1) > 4) {
                                        overlap = true;
                                        break;
                                    }
                                }
                            }
                            if (overlap) break;
                        } else if (Math.abs(a.y - b.y) < 1e-4 && Math.abs(a.x - b.x) > 4) {
                            const minX = Math.min(a.x, b.x);
                            const maxX = Math.max(a.x, b.x);
                            const by = Math.round(a.y / LANE_B);
                            for (let dy = -1; dy <= 1 && !overlap; dy++) {
                                const list = horizBuckets.get(by + dy);
                                if (!list) continue;
                                for (let hi = 0; hi < list.length; hi++) {
                                    const h = list[hi];
                                    if (h.netId !== netId && Math.abs(h.y - a.y) < 8 && Math.min(maxX, h.x2) - Math.max(minX, h.x1) > 4) {
                                        overlap = true;
                                        break;
                                    }
                                }
                            }
                            if (overlap) break;
                        }
                    }
                    if (!overlap) {
                        pts = tryPts;
                        break;
                    }
                }
            }

            routes.set(w.id, pts);
            if (pts && pts.length) {
                let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
                for (let i = 0; i < pts.length; i++) {
                    if (pts[i].x < minX) minX = pts[i].x;
                    if (pts[i].x > maxX) maxX = pts[i].x;
                    if (pts[i].y < minY) minY = pts[i].y;
                    if (pts[i].y > maxY) maxY = pts[i].y;
                }
                wireBBoxes.set(w.id, { minX, maxX, minY, maxY });
            }

            for (let i = 1; i < pts.length; i++) {
                const a = pts[i - 1];
                const b = pts[i];
                if (Math.abs(a.y - b.y) < 1e-4 && Math.abs(a.x - b.x) > 1) {
                    const seg = {
                        wireId: w.id,
                        netId,
                        segIndex: i - 1,
                        a,
                        b,
                        y: a.y,
                        x1: Math.min(a.x, b.x),
                        x2: Math.max(a.x, b.x)
                    };
                    horizSegs.push(seg);
                    const by = Math.round(seg.y / LANE_B);
                    let list = horizBuckets.get(by);
                    if (!list) { list = []; horizBuckets.set(by, list); }
                    list.push(seg);
                } else if (Math.abs(a.x - b.x) < 1e-4 && Math.abs(a.y - b.y) > 1) {
                    const seg = {
                        wireId: w.id,
                        netId,
                        segIndex: i - 1,
                        a,
                        b,
                        x: a.x,
                        y1: Math.min(a.y, b.y),
                        y2: Math.max(a.y, b.y)
                    };
                    vertSegs.push(seg);
                    const bx = Math.round(seg.x / LANE_B);
                    let list = vertBuckets.get(bx);
                    if (!list) { list = []; vertBuckets.set(bx, list); }
                    list.push(seg);
                }
            }
        }

        const crossingsByWire = new Map();
        const junctions = [];
        const junctionSeen = new Set();

        function addJunction(x, y, netId) {
            const k = `${Math.round(x)},${Math.round(y)}`;
            if (junctionSeen.has(k)) return;
            junctionSeen.add(k);
            junctions.push({ x, y, netId });
        }

        // Binary-search crossing/junction pass over X-sorted vertical segments
        const sortedV = vertSegs.slice().sort((a, b) => a.x - b.x);
        const vLen = sortedV.length;
        for (let hi = 0; hi < horizSegs.length; hi++) {
            const h = horizSegs[hi];
            const minX = h.x1 - 1;
            const maxX = h.x2 + 1;
            let lo = 0, hiIdx = vLen;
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
                        if (!crossingsByWire.has(h.wireId)) crossingsByWire.set(h.wireId, []);
                        crossingsByWire.get(h.wireId).push({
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
                            addJunction(v.x, h.y, h.netId);
                        }
                    }
                }
            }
        }

        return { routes, crossingsByWire, junctions, horizSegs, vertSegs, wireBBoxes };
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
            description: 'A 1 Hz Clock drives a 7493 4-Bit Binary Ripple Counter IC (CLK on Pin 1, Master Reset on Pins 2 & 3) connected to a 7-Segment Display and MSB Lamp.',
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
        }
    };

    const BENCH_2D_PRESETS = {
        bb_7408_ic: {
            title: 'Breadboard + 7408 DIP-14 IC — Straddling Center Trough + LED',
            description: '7408 Quad AND DIP-14 IC plugs pin-for-pin across the exact breadboard center trough (Row e & Row f). Powered by 3×AA (4.5V) through the breadboard rails, two tactile buttons drive Gate 1 (Pins 1 & 2) to light a 220Ω-protected 5mm LED!',
            build() {
                const doc = blankICDoc();
                const bb = createICComponent('breadboard', 0, 0, { id: 'bb1', variant: 'half' });
                const bat = createICComponent('battery', -864, -216, { id: 'bat1', cells: 3, label: '3×AA (4.5V)' });
                // 7408 at (36, 0): Top pins 8..14 land in Row e (cols 14..20), Bottom pins 1..7 land in Row f (cols 14..20)!
                const ic = createICComponent('7408', 36, 0, { id: 'ic1', label: '7408' });
                const btnA = createICComponent('pushbutton', -324, 144, { id: 'btnA', latched: true, pressed: true, label: 'IN A' });
                const btnB = createICComponent('pushbutton', -180, 144, { id: 'btnB', latched: true, pressed: true, label: 'IN B' });
                const res = createICComponent('resistor', 288, 144, { id: 'res1', ohms: 220, label: '220Ω' });
                const led = createICComponent('lamp', 378, 180, { id: 'led1', color: 'emerald', label: 'OUT LED' });

                doc.components.push(bb, bat, ic, btnA, btnB, res, led);

                // Supply 3×AA (4.5V) into Top Rails & bridge to Bottom Rails (route negative cleanly below AA pack!)
                connectICWire(doc, 'bat1:pos', 'bb1:tp1', [], { color: 'red', label: '+4.5V' });
                connectICWire(doc, 'bat1:neg', 'bb1:tn1', [{ x: -1080, y: -72 }, { x: -630, y: -72 }, { x: -630, y: -288 }], { color: 'black', label: '0V' });
                connectICWire(doc, 'bb1:tp2', 'bb1:bp2', [], { color: 'red' });
                connectICWire(doc, 'bb1:tn2', 'bb1:bn2', [], { color: 'black' });

                // Power 7408 Pin 14 (e14 = VCC) and Pin 7 (f20 = GND) via straight breadboard jumpers
                connectICWire(doc, 'bb1:tp11', 'bb1:a14', [], { color: 'red' });
                connectICWire(doc, 'bb1:j20', 'bb1:bn16', [], { color: 'black' });

                // Feed Buttons A & B from Bottom + Rail and route outputs into Pin 1 (f14) & Pin 2 (f15)
                connectICWire(doc, 'bb1:bp5', 'bb1:j6', [], { color: 'red' });
                connectICWire(doc, 'bb1:bp8', 'bb1:j10', [], { color: 'red' });
                connectICWire(doc, 'bb1:h8', 'bb1:h14', [], { color: 'blue' });
                connectICWire(doc, 'bb1:i12', 'bb1:i15', [], { color: 'green' });

                // Route Gate 1 Output Pin 3 (f16) -> Resistor (h22..h26) -> 1U LED (i26..i27) -> Bottom − Rail
                connectICWire(doc, 'bb1:j16', 'bb1:j22', [], { color: 'yellow' });
                connectICWire(doc, 'bb1:j27', 'bb1:bn22', [], { color: 'black' });

                return doc;
            }
        },
        bb_wirefree_demo: {
            title: 'Tinkercad Wire-Free Breadboard — SPDT + Pot + NPN + Buzzer + LEDs',
            description: 'Every hardware component is scaled to exact 1U (0.1" = 36 px) Tinkercad breadboard pitch and plugs directly into the breadboard strips WITHOUT inter-component wires! Flip the SPDT switch, twist the Potentiometer, or toggle the Push Button.',
            build() {
                const doc = blankICDoc();
                const bb = createICComponent('breadboard', 0, 0, { id: 'bb1', variant: 'half' });
                const bat = createICComponent('battery', -864, -216, { id: 'bat1', cells: 3, label: '3×AA (4.5V)' });

                // TOP HALF: SPDT Slide Switch (d8,d9,d10) -> 220Ω Resistor (c10..c14) -> 1U Emerald LED (d14..d15) — ZERO WIRES BETWEEN PARTS!
                const spdt = createICComponent('spdt', -252, -144, { id: 'spdt1', positionThrow: 'right', label: 'MODE' });
                const res1 = createICComponent('resistor', -144, -144, { id: 'res1', ohms: 220, label: '220Ω' });
                const led1 = createICComponent('lamp', -54, -108, { id: 'led1', color: 'emerald', label: 'LED 1' });

                // TOP RIGHT: Rotary Potentiometer (d20,d21,d22) -> 220Ω Resistor (c21..c25) -> 1U Cyan LED (d25..d26) — ZERO WIRES BETWEEN PARTS!
                const pot = createICComponent('potentiometer', 180, -144, { id: 'pot1', ohms: 1000, wiper: 0.85, label: 'DIM' });
                const res2 = createICComponent('resistor', 252, -144, { id: 'res2', ohms: 220, label: '220Ω' });
                const led2 = createICComponent('lamp', 342, -108, { id: 'led2', color: 'cyan', label: 'DIM LED' });

                // BOTTOM HALF: Push Button (g6..i8) -> 1kΩ Base Resistor (h8..h12) -> NPN 2N2222 (i11,i12,i13) -> Piezo Buzzer (g13..g15) — ZERO WIRES BETWEEN PARTS!
                const btn = createICComponent('pushbutton', -324, 144, { id: 'btn1', latched: true, pressed: true, label: 'BEEP' });
                const rBase = createICComponent('resistor', -216, 144, { id: 'rBase', ohms: 1000, label: '1kΩ' });
                const q1 = createICComponent('npn', -144, 144, { id: 'q1', model: '2N2222', label: '2N2222' });
                const buz = createICComponent('buzzer', -72, 144, { id: 'buz1', rotation: 180, freqHz: 880, label: 'Buzzer' });

                doc.components.push(bb, bat, spdt, res1, led1, pot, res2, led2, btn, rBase, q1, buz);

                // Only crisp straight power-rail taps (zero wires between the plugged-in components!)
                connectICWire(doc, 'bat1:pos', 'bb1:tp1', [], { color: 'red', label: '+4.5V' });
                connectICWire(doc, 'bat1:neg', 'bb1:tn1', [{ x: -1080, y: -72 }, { x: -630, y: -72 }, { x: -630, y: -288 }], { color: 'black', label: '0V' });
                connectICWire(doc, 'bb1:tp2', 'bb1:bp2', [], { color: 'red' });
                connectICWire(doc, 'bb1:tn2', 'bb1:bn2', [], { color: 'black' });

                // Top-left SPDT COM (col 9) & LED1 cathode (col 15) rail taps
                connectICWire(doc, 'bb1:tp7', 'bb1:a9', [], { color: 'red' });
                connectICWire(doc, 'bb1:a15', 'bb1:tn12', [], { color: 'black' });

                // Top-right Pot T1 (col 20) to −, T2 (col 22) to +, LED2 cathode (col 26) to −
                connectICWire(doc, 'bb1:a20', 'bb1:tn16', [], { color: 'black' });
                connectICWire(doc, 'bb1:tp18', 'bb1:a22', [], { color: 'red' });
                connectICWire(doc, 'bb1:a26', 'bb1:tn21', [], { color: 'black' });

                // Bottom-left Button feed (col 6), NPN Emitter GND (col 11), Buzzer + feed (col 15)
                connectICWire(doc, 'bb1:bp5', 'bb1:j6', [], { color: 'red' });
                connectICWire(doc, 'bb1:j11', 'bb1:bn9', [], { color: 'black' });
                connectICWire(doc, 'bb1:bp12', 'bb1:j15', [], { color: 'red' });

                return doc;
            }
        },
        bb_button_led: {
            title: '2D Breadboard — 3×AA Pack + Push Button + 220Ω + 2-Leg LED',
            description: 'Half-size Breadboard powered by a 3×AA (4.5V) pack. The 6×6mm Push Button, 220Ω 1/4W Resistor, and 1U 5mm LED plug directly into vertical 0.1" breadboard strips with zero wires between them.',
            build() {
                const doc = blankICDoc();
                const bb = createICComponent('breadboard', 0, 0, { id: 'bb1', variant: 'half' });
                const bat = createICComponent('battery', -864, -216, { id: 'bat1', cells: 3, label: '3×AA (4.5V)' });
                // btn1 spans cols 8 & 10 (rows b & d); res1 spans cols 10 & 14 (row c); led1 spans cols 14 & 15 (row d, exact 1U!)
                const btn = createICComponent('pushbutton', -252, -144, { id: 'btn1', latched: true, pressed: true, label: 'BTN' });
                const res = createICComponent('resistor', -144, -144, { id: 'res1', ohms: 220, label: '220Ω' });
                const led = createICComponent('lamp', -54, -108, { id: 'led1', color: 'emerald', label: 'LED' });

                doc.components.push(bb, bat, btn, res, led);

                connectICWire(doc, 'bat1:pos', 'bb1:tp1', [], { color: 'red', label: 'V+' });
                connectICWire(doc, 'bat1:neg', 'bb1:tn1', [{ x: -1080, y: -72 }, { x: -630, y: -72 }, { x: -630, y: -288 }], { color: 'black', label: '−' });
                connectICWire(doc, 'bb1:tp6', 'bb1:a8', [], { color: 'red' });
                connectICWire(doc, 'bb1:a15', 'bb1:tn12', [], { color: 'black' });

                return doc;
            }
        },
        motor_pot_rpm: {
            title: 'DC Motor Speed Control — 9V Battery + Potentiometer + Multimeter',
            description: '9V Battery feeds a 5W rotary Potentiometer controlling a spinning DC Motor (click the Motor to inspect live RPM!) while a Digital Multimeter displays live motor voltage.',
            build() {
                const doc = blankICDoc();
                const bat9 = createICComponent('battery9v', -432, 0, { id: 'bat9', label: '9V PP3' });
                const pot = createICComponent('potentiometer', -108, -72, { id: 'pot1', ohms: 100, wiper: 0.72, maxWatts: 5.0, label: 'SPEED' });
                const mot = createICComponent('motor', 180, -72, { id: 'mot1', ratedV: 9, maxRpm: 3600, label: 'DC Motor' });
                const dmm = createICComponent('multimeter', 540, -36, { id: 'dmm1', mode: 'V', label: 'DMM' });

                doc.components.push(bat9, pot, mot, dmm);

                connectICWire(doc, 'bat9:pos', 'pot1:t2', [{ x: -396, y: -216 }, { x: -18, y: -216 }, { x: -18, y: 36 }, { x: -72, y: 36 }], { color: 'red', label: '+9V' });
                connectICWire(doc, 'bat9:neg', 'pot1:t1', [{ x: -468, y: -252 }, { x: -252, y: -252 }, { x: -252, y: 108 }, { x: -144, y: 108 }], { color: 'black' });
                connectICWire(doc, 'pot1:wiper', 'mot1:pos', [{ x: -108, y: 0 }, { x: 18, y: 0 }, { x: 18, y: -90 }], { color: 'orange', label: 'V_MOT' });
                connectICWire(doc, 'mot1:neg', 'bat9:neg', [{ x: 72, y: 108 }, { x: -252, y: 108 }, { x: -252, y: -252 }, { x: -468, y: -252 }], { color: 'black' });
                connectICWire(doc, 'dmm1:pos', 'mot1:pos', [{ x: 612, y: 270 }, { x: 36, y: 270 }, { x: 36, y: -90 }], { color: 'yellow' });
                connectICWire(doc, 'dmm1:neg', 'mot1:neg', [{ x: 468, y: 216 }, { x: 72, y: 216 }], { color: 'black' });

                return doc;
            }
        },
        overload_9v_demo: {
            title: '9V Overload Protection Demo — SPDT Switch: Bare LED vs 330Ω Protected',
            description: '9V Battery routed through a 3-terminal SPDT Switch (closed loop back to 9V −). Throw Right drives a bare LED directly (triggering 🔥 OVERLOAD!). Click the SPDT switch to throw Left through 330Ω and watch it recover.',
            build() {
                const doc = blankICDoc();
                const bat9 = createICComponent('battery9v', -432, 36, { id: 'bat9', label: '9V PP3' });
                const spdt = createICComponent('spdt', -108, 0, { id: 'spdt1', positionThrow: 'right', label: 'ROUTE' });
                const res = createICComponent('resistor', 108, -108, { id: 'res1', ohms: 330, label: '330Ω' });
                const ledSafe = createICComponent('lamp', 306, -108, { id: 'ledSafe', color: 'emerald', label: 'Safe LED' });
                const ledBare = createICComponent('lamp', 252, 108, { id: 'ledBare', color: 'red', label: 'Bare 9V LED' });

                doc.components.push(bat9, spdt, res, ledSafe, ledBare);

                connectICWire(doc, 'bat9:pos', 'spdt1:com', [{ x: -396, y: -180 }, { x: -216, y: -180 }, { x: -216, y: 90 }, { x: -108, y: 90 }], { color: 'red', label: '+9V' });
                connectICWire(doc, 'spdt1:t1', 'res1:a', [], { color: 'green' });
                connectICWire(doc, 'res1:b', 'ledSafe:anode', [], { color: 'green' });
                connectICWire(doc, 'ledSafe:cathode', 'bat9:neg', [{ x: 324, y: -216 }, { x: -468, y: -216 }], { color: 'black' });
                connectICWire(doc, 'spdt1:t2', 'ledBare:anode', [], { color: 'orange', label: 'NO RES!' });
                connectICWire(doc, 'ledBare:cathode', 'bat9:neg', [{ x: 396, y: 108 }, { x: 396, y: -216 }, { x: -468, y: -216 }], { color: 'black' });

                return doc;
            }
        },
        npn_motor_buzzer: {
            title: 'NPN 2N2222 Transistor Driver — 4.5V Button Switching 9V Motor & Buzzer',
            description: 'Low-voltage 3×AA (4.5V) Push Button drives a 2N2222 NPN Transistor base through 1 kΩ, switching a 9V DC Motor and Piezo Buzzer simultaneously (common negative return to batteries −).',
            build() {
                const doc = blankICDoc();
                const batCtrl = createICComponent('battery', -540, 198, { id: 'batCtrl', cells: 3, label: '3×AA Ctrl' });
                const btn = createICComponent('pushbutton', -180, 198, { id: 'btn1', latched: true, pressed: true, label: 'RUN' });
                const rBase = createICComponent('resistor', 18, 198, { id: 'rBase', ohms: 1000, label: '1kΩ' });
                const q1 = createICComponent('npn', 216, 180, { id: 'q1', model: '2N2222', label: '2N2222' });
                const bat9 = createICComponent('battery9v', -432, -162, { id: 'bat9', label: '9V Load' });
                const mot = createICComponent('motor', 72, -198, { id: 'mot1', ratedV: 9, maxRpm: 3600, label: 'DC Motor' });
                const buz = createICComponent('buzzer', 342, -198, { id: 'buz1', freqHz: 880, label: 'Buzzer' });

                doc.components.push(batCtrl, btn, rBase, q1, bat9, mot, buz);

                connectICWire(doc, 'batCtrl:pos', 'btn1:a1', [], { color: 'blue' });
                connectICWire(doc, 'btn1:b1', 'rBase:a', [], { color: 'blue' });
                connectICWire(doc, 'rBase:b', 'q1:b', [], { color: 'purple', label: 'BASE' });
                connectICWire(doc, 'q1:e', 'batCtrl:neg', [], { color: 'black' });
                connectICWire(doc, 'bat9:neg', 'batCtrl:neg', [{ x: -468, y: -378 }, { x: -792, y: -378 }, { x: -792, y: 198 }], { color: 'black' });
                connectICWire(doc, 'bat9:pos', 'mot1:pos', [{ x: -396, y: -342 }, { x: -108, y: -342 }, { x: -108, y: -216 }], { color: 'red', label: '+9V' });
                connectICWire(doc, 'bat9:pos', 'buz1:pos', [{ x: -396, y: -342 }, { x: 306, y: -342 }], { color: 'red' });
                connectICWire(doc, 'mot1:neg', 'q1:c', [], { color: 'orange', label: 'SINK' });
                connectICWire(doc, 'buz1:neg', 'q1:c', [], { color: 'orange' });

                return doc;
            }
        },
        ne555_blinker: {
            title: 'NE555 Astable LED Blinker — Breadboard + 100µF Electrolytic Cap',
            description: 'Classic NE555P 8-pin DIP astable multivibrator straddling the breadboard center trough. A 100µF electrolytic capacitor charges through 1kΩ+4.7kΩ and discharges through Pin 7, blinking the 5mm LED live at ~1.4 Hz!',
            build() {
                const doc = blankICDoc();
                const bb = createICComponent('breadboard', 0, 0, { id: 'bb1' });
                const psu = createICComponent('psu', -1116, 0, { id: 'psu1', voltage: 5.0, enabled: true, label: '5V Bench PSU' });
                // NE555 centered at x=18, y=0 -> pins snap to cols 15..18 on Row e (-72) & Row f (+72)!
                const u555 = createICComponent('ic555', 18, 0, { id: 'u555' });
                const r1 = createICComponent('resistor', -72, -180, { id: 'r1', ohms: 1000, label: '1kΩ' });
                const r2 = createICComponent('resistor', 72, -144, { id: 'r2', ohms: 4700, label: '4.7kΩ' });
                const c1 = createICComponent('capacitor_elec', 162, -108, { id: 'c1', farads: 100e-6, ratedV: 16, label: '100µF' });
                const rLed = createICComponent('resistor', 216, 144, { id: 'rLed', ohms: 220, label: '220Ω' });
                const led = createICComponent('lamp', 306, 180, { id: 'led1', color: 'emerald', label: 'BLINK' });

                doc.components.push(bb, psu, u555, r1, r2, c1, rLed, led);

                // Cleanly route PSU leads below PSU & outside left edge of breadboard (zero overlap!)
                connectICWire(doc, 'psu1:pos', 'bb1:tp1', [{ x: -936, y: 396 }, { x: -630, y: 396 }, { x: -630, y: -324 }], { color: 'red', label: '+5V' });
                connectICWire(doc, 'psu1:neg', 'bb1:bn1', [{ x: -1296, y: 432 }, { x: -504, y: 432 }], { color: 'black', label: 'GND' });
                connectICWire(doc, 'bb1:tn1', 'bb1:bn1', [{ x: -612, y: -288 }, { x: -612, y: 324 }], { color: 'black' });
                connectICWire(doc, 'bb1:tp1', 'bb1:bp1', [{ x: -630, y: -324 }, { x: -630, y: 288 }], { color: 'red' });

                // Power NE555: Pin 8 (e15) -> +5V, Pin 4 (f18) -> +5V, Pin 1 (f15) -> GND
                connectICWire(doc, 'bb1:tp11', 'bb1:a15', [], { color: 'red' });
                connectICWire(doc, 'bb1:bp13', 'bb1:j18', [], { color: 'red' });
                connectICWire(doc, 'bb1:bn11', 'bb1:j15', [], { color: 'black' });

                // Timing network:
                // r1 spans Col 12 -> Col 16 (DISCH Pin 7), r2 spans Col 16 -> Col 20, c1 spans Col 20 (+) -> Col 21 (−)
                connectICWire(doc, 'bb1:tp8', 'bb1:a12', [], { color: 'red' });
                connectICWire(doc, 'bb1:b20', 'bb1:b17', [], { color: 'yellow', label: 'RC' });
                connectICWire(doc, 'bb1:c17', 'bb1:g16', [], { color: 'yellow' });
                connectICWire(doc, 'bb1:a21', 'bb1:tn18', [], { color: 'black' });

                // Output Pin 3 (f17) -> rLed (Col 20 -> Col 24) -> LED (Col 24 -> Col 25) -> GND
                connectICWire(doc, 'bb1:h17', 'bb1:h20', [], { color: 'green', label: 'OUT' });
                connectICWire(doc, 'bb1:j25', 'bb1:bn21', [], { color: 'black' });

                return doc;
            }
        },
        zener_7805_power: {
            title: '9V → 5V Regulated Supply (Fuse + L7805 + 5.1V Zener + Multimeter)',
            description: 'A 9V Battery protected by a 250 mA Glass Fuse feeds both an L7805CV +5.0V Linear Regulator (safely powering a green LED) and a 5.1V Zener Diode voltage reference measured live by the Fluke Multimeter!',
            build() {
                const doc = blankICDoc();
                const bat9 = createICComponent('battery9v', -468, 36, { id: 'bat9', label: '9V Supply' });
                const fuse = createICComponent('fuse', -216, -144, { id: 'f1', ratedMa: 250, label: '250mA' });
                const reg = createICComponent('reg7805', 36, -108, { id: 'reg1', label: 'L7805CV' });
                const rLed = createICComponent('resistor', 234, -108, { id: 'rLed', ohms: 220, label: '220Ω' });
                const led = createICComponent('lamp', 396, -108, { id: 'led1', color: 'emerald', label: '5V OK' });
                const rZ = createICComponent('resistor', -36, 108, { id: 'rZ', ohms: 220, label: '220Ω' });
                const dz = createICComponent('zener', 198, 108, { id: 'dz1', vz: 5.1, rotation: 180, label: '5.1V' });
                const dmm = createICComponent('multimeter', 648, -36, { id: 'dmm1', mode: 'V', label: 'DMM' });

                doc.components.push(bat9, fuse, reg, rLed, led, rZ, dz, dmm);

                // Clean perimeter wiring (zero wires crossing component bodies!)
                connectICWire(doc, 'bat9:pos', 'f1:a', [{ x: -432, y: -144 }], { color: 'red', label: '+9V' });
                connectICWire(doc, 'f1:b', 'reg1:in', [{ x: -108, y: -144 }, { x: -108, y: -36 }, { x: 0, y: -36 }], { color: 'red' });
                connectICWire(doc, 'f1:b', 'rZ:a', [{ x: -144, y: -144 }, { x: -144, y: 108 }], { color: 'orange' });
                connectICWire(doc, 'reg1:out', 'rLed:a', [{ x: 72, y: -36 }, { x: 126, y: -36 }, { x: 126, y: -108 }], { color: 'green', label: '+5.0V' });
                connectICWire(doc, 'rLed:b', 'led1:anode', [], { color: 'green' });

                // Common GND bus cleanly routed along perimeter
                connectICWire(doc, 'reg1:gnd', 'bat9:neg', [{ x: 36, y: 18 }, { x: -306, y: 18 }, { x: -306, y: -234 }, { x: -504, y: -234 }], { color: 'black' });
                connectICWire(doc, 'led1:cathode', 'bat9:neg', [{ x: 450, y: -108 }, { x: 450, y: -234 }, { x: -504, y: -234 }], { color: 'black' });

                // Zener reverse-biased (rotated 180° -> cathode on left, anode on right)
                connectICWire(doc, 'rZ:b', 'dz1:cathode', [], { color: 'yellow', label: '5.1V' });
                connectICWire(doc, 'dz1:anode', 'bat9:neg', [{ x: 306, y: 108 }, { x: 306, y: 270 }, { x: -594, y: 270 }, { x: -594, y: -234 }, { x: -504, y: -234 }], { color: 'black' });
                connectICWire(doc, 'dmm1:pos', 'dz1:cathode', [{ x: 720, y: 288 }, { x: 108, y: 288 }, { x: 108, y: 108 }], { color: 'red' });
                connectICWire(doc, 'dmm1:neg', 'dz1:anode', [{ x: 576, y: 252 }, { x: 306, y: 252 }, { x: 306, y: 108 }], { color: 'black' });

                return doc;
            }
        },
        ldr_mosfet_relay: {
            title: 'Auto Night-Light & Bulb Switch — LDR + N-MOSFET + 5V Relay + Bulb',
            description: 'Select the LDR Photoresistor and slide Ambient Light toward Dark (0%): its resistance rises, raising the IRF540N N-MOSFET gate above 2.0V, energizing the 5V SPDT Relay and lighting the isolated 9V Incandescent Bulb!',
            build() {
                const doc = blankICDoc();
                const psu = createICComponent('psu', -720, 0, { id: 'psu1', voltage: 5.0, enabled: true, label: '5V Logic' });
                const rPull = createICComponent('resistor', -72, -162, { id: 'rPull', ohms: 10000, label: '10kΩ' });
                const ldr = createICComponent('ldr', -72, 72, { id: 'ldr1', lightPct: 15, label: 'LDR' });
                const mos = createICComponent('nmos', 162, 54, { id: 'm1', vth: 2.0, label: 'IRF540N' });
                const relay = createICComponent('relay', 396, -54, { id: 'k1', label: '5V Relay' });
                const bat9 = createICComponent('battery9v', 666, 162, { id: 'bat9', label: '9V Lamp' });
                const bulb = createICComponent('bulb', 666, -144, { id: 'lp1', ohms: 24, label: 'Bulb' });

                doc.components.push(psu, rPull, ldr, mos, relay, bat9, bulb);

                // Clean perimeter wiring: +5V routes under PSU then up right side of PSU (x=-216) — ZERO overlap with PSU screen!
                connectICWire(doc, 'psu1:pos', 'rPull:a', [{ x: -540, y: 378 }, { x: -216, y: 378 }, { x: -216, y: -162 }], { color: 'red', label: '+5V' });
                connectICWire(doc, 'rPull:a', 'k1:coil1', [{ x: -216, y: -234 }, { x: 360, y: -234 }], { color: 'red' });
                connectICWire(doc, 'rPull:b', 'ldr1:a', [{ x: 36, y: -162 }, { x: 36, y: -36 }, { x: -126, y: -36 }, { x: -126, y: 72 }], { color: 'purple' });
                connectICWire(doc, 'ldr1:a', 'm1:g', [{ x: -108, y: 126 }, { x: 126, y: 126 }], { color: 'purple', label: 'GATE' });
                connectICWire(doc, 'psu1:neg', 'ldr1:b', [{ x: -900, y: 414 }, { x: -36, y: 414 }], { color: 'black' });
                connectICWire(doc, 'm1:s', 'ldr1:b', [{ x: 198, y: 162 }, { x: -36, y: 162 }], { color: 'black' });

                // MOSFET switches 5V relay coil low-side
                connectICWire(doc, 'k1:coil2', 'm1:d', [{ x: 432, y: -180 }, { x: 270, y: -180 }, { x: 270, y: 144 }, { x: 162, y: 144 }], { color: 'blue', label: 'COIL' });

                // Isolated 9V load circuit switched by Relay COM -> NO -> Bulb
                connectICWire(doc, 'bat9:pos', 'k1:com', [{ x: 702, y: -54 }, { x: 522, y: -54 }, { x: 522, y: 72 }, { x: 396, y: 72 }], { color: 'orange', label: '+9V' });
                connectICWire(doc, 'k1:no', 'lp1:a', [{ x: 432, y: 54 }, { x: 558, y: 54 }, { x: 558, y: -144 }], { color: 'yellow', label: 'LAMP' });
                connectICWire(doc, 'lp1:b', 'bat9:neg', [{ x: 738, y: -144 }, { x: 738, y: -90 }, { x: 630, y: -90 }], { color: 'black' });

                return doc;
            }
        },
        l293d_hbridge_motor: {
            title: 'L293D H-Bridge Motor Reverser (DIP-4 + 9V Motor)',
            description: 'Flip SW2 & SW3 on the red 4-Way DIP Switch to reverse the 9V DC Motor CW ↔ CCW via the L293D Dual H-Bridge.',
            build() {
                const doc = blankICDoc();
                doc.autoPower = false;
                const bb = createICComponent('breadboard', 0, 0, { id: 'bb1', variant: 'half' });
                // 5V Bench PSU cleanly to the left of the breadboard
                const psu = createICComponent('psu', -1116, -36, { id: 'psu1', voltage: 5.0, enabled: true, label: '5V Logic' });
                // 9V Battery cleanly to the right of the breadboard
                const bat9 = createICComponent('battery9v', 756, -72, { id: 'bat9', label: '9V Motor' });
                // DC Motor mounted cleanly above the breadboard!
                const mot = createICComponent('motor', 144, -468, { id: 'm1', label: 'DC Motor' });

                // Passive Red 4-Way DIP Switch straddling trough at x = -306 (Cols 6,7,8,9 = -360,-324,-288,-252)
                // SW1 = EN12 (ON), SW2 = IN1 (ON -> CW), SW3 = IN2 (OFF), SW4 = spare
                const dip = createICComponent('dip4_bb', -306, 0, { id: 'dip1', bits: [1, 1, 0, 0], label: 'H-Bridge Ctrl' });
                // L293D Dual H-Bridge straddling trough at x = +18 (Cols 13..20 = -108..+144)
                const l293 = createICComponent('l293d', 18, 0, { id: 'u293', label: 'L293D' });

                // Pull-down 10k resistors plugging directly from L293D IN1 (Col 14 = -72) and IN2 (Col 19 = +108 -> wired to bn15) to GND!
                const rPd1 = createICComponent('resistor', -72, 252, { id: 'rPd1', ohms: 10000, rotation: 90, label: '10k' });
                const rPd2 = createICComponent('resistor', 108, 180, { id: 'rPd2', ohms: 10000, rotation: 90, label: '10k' });

                doc.components.push(bb, psu, bat9, mot, dip, l293, rPd1, rPd2);

                // Power rails: 5V PSU -> Top + rail (tp1 = -504,-324) & Bottom - rail (bn1 = -504,+324)
                connectICWire(doc, 'psu1:pos', 'bb1:tp1', [{ x: -936, y: 360 }, { x: -612, y: 360 }, { x: -612, y: -324 }], { color: 'red', label: '+5V' });
                connectICWire(doc, 'psu1:neg', 'bb1:bn1', [{ x: -1296, y: 396 }, { x: -576, y: 396 }, { x: -576, y: 324 }], { color: 'black', label: 'GND' });
                // Tie bottom GND rail to L293D GND (pin 4 = Col 16 = x:0 -> bn13) and rPd2
                connectICWire(doc, 'bb1:bn13', 'bb1:j16', [], { color: 'black' });
                connectICWire(doc, 'rPd2:b', 'bb1:bn16', [{ x: 108, y: 288 }, { x: 144, y: 288 }], { color: 'black' });

                // L293D Pin 16 (VCC1 = Col 13 top = -108) -> Top +5V rail (tp10 = -144)
                connectICWire(doc, 'bb1:tp10', 'bb1:a13', [{ x: -144, y: -252 }, { x: -108, y: -252 }], { color: 'red' });

                // DIP Switch Top pins (A0..A2 = Cols 6,7,8 top = -360,-324,-288) -> Top +5V rail
                connectICWire(doc, 'bb1:tp5', 'bb1:a6', [], { color: 'red' });
                connectICWire(doc, 'bb1:tp5', 'bb1:a7', [{ x: -360, y: -252 }, { x: -324, y: -252 }], { color: 'red' });
                connectICWire(doc, 'bb1:tp6', 'bb1:a8', [], { color: 'red' });

                // DIP Switch Bottom pins -> L293D EN12 (Col 13), IN1 (Col 14), IN2 (Col 19)
                connectICWire(doc, 'bb1:h6', 'bb1:h13', [{ x: -360, y: 216 }, { x: -108, y: 216 }], { color: 'yellow', label: 'EN12' });
                connectICWire(doc, 'bb1:g7', 'bb1:g14', [{ x: -324, y: 144 }, { x: -72, y: 144 }], { color: 'cyan', label: 'IN1' });
                connectICWire(doc, 'bb1:i8', 'bb1:i19', [{ x: -288, y: 252 }, { x: 108, y: 252 }], { color: 'purple', label: 'IN2' });

                // 9V Motor Supply -> L293D Pin 8 (VCC2 = Col 20 bottom = +144) & Common GND
                connectICWire(doc, 'bat9:pos', 'bb1:j20', [{ x: 792, y: 270 }, { x: 144, y: 270 }], { color: 'orange', label: '+9V' });
                connectICWire(doc, 'bat9:neg', 'bb1:bn21', [{ x: 720, y: 360 }, { x: 360, y: 360 }], { color: 'black' });

                // L293D OUT1 (Col 15 = -36) & OUT2 (Col 18 = +72) -> DC Motor above breadboard!
                connectICWire(doc, 'bb1:i15', 'm1:pos', [{ x: -36, y: 252 }, { x: -36, y: 378 }, { x: 594, y: 378 }, { x: 594, y: -468 }], { color: 'blue', label: 'OUT1' });
                connectICWire(doc, 'bb1:h18', 'm1:neg', [{ x: 72, y: 216 }, { x: 72, y: 342 }, { x: 630, y: 342 }, { x: 630, y: -540 }, { x: 36, y: -540 }], { color: 'green', label: 'OUT2' });

                return doc;
            }
        },
        ne555_scope_servo: {
            title: 'NE555 + Mini Oscilloscope + SG90 Servo & TMP36 Bench',
            description: 'Live NE555 astable square wave plotted on the DSO-Mini Oscilloscope, TMP36 analog temperature readout (0.75 V at 25°C) on the Multimeter, and a Potentiometer steering an SG90 Micro Servo.',
            build() {
                const doc = blankICDoc();
                doc.autoPower = false;
                const bb = createICComponent('breadboard', 0, 0, { id: 'bb1', variant: 'half' });
                const bat = createICComponent('battery', -846, 0, { id: 'bat1', cells: 3, label: '4.5V (3×AA)' });
                const scope = createICComponent('scope_mini', 810, -252, { id: 'dso1', vDiv: 2.0, label: 'DSO-Mini' });
                const dmm = createICComponent('multimeter', 810, 288, { id: 'dmm1', mode: 'V', label: 'TMP36 Vout' });

                // Left half: NE555 astable oscillator at x = -270 (Cols 7,8,9,10 = -324,-288,-252,-216)
                const u555 = createICComponent('ic555', -270, 0, { id: 'u555', label: 'NE555' });
                // rA: horizontal across Col 4 (b4 = -432,-180) to Col 8 (b8 = -288,-180 = Pin 7 DISCH wire-free!)
                const rA = createICComponent('resistor', -360, -180, { id: 'rA', ohms: 2200, rotation: 0, label: '2.2k' });
                // rB: left at -288,-144 (Col 8 c8 = DISCH!), right at -144,-144 (Col 12 c12)
                const rB = createICComponent('resistor', -216, -144, { id: 'rB', ohms: 4700, rotation: 0, label: '4.7k' });
                // cT: pos at -144,+180 (Col 12 i12), neg at -108,+180 (Col 13 i13)
                const cT = createICComponent('capacitor_elec', -126, 180, { id: 'cT', farads: 100e-6, ratedV: 16, label: '100µF' });
                // rLed: a at -72,+144 (Col 14 h14), b at +72,+144 (Col 18 h18)
                const rLed = createICComponent('resistor', 0, 144, { id: 'rLed', ohms: 220, rotation: 0, label: '220Ω' });
                // led: anode at +72,+144 (Col 18 — shares strip with rLed:b wire-free!), cathode at +108,+144 (Col 19)
                const led = createICComponent('lamp', 90, 144, { id: 'led1', color: 'cyan', label: 'OUT' });

                // Right half: TMP36 at x=180 (pins at y=-144: vcc=144 Col20, vout=180 Col21, gnd=216 Col22) — generous room before Servo!
                const tmp = createICComponent('tmp36', 180, -180, { id: 'tmp1', tempC: 25, label: 'TMP36' });
                // Potentiometer (pins at y=+144: t1=360 Col26, wiper=396 Col27, t2=432 Col28)
                const pot = createICComponent('potentiometer', 396, 108, { id: 'pot1', ohms: 10000, wiper: 0.5, label: 'Servo Angle' });
                // SG90 Servo (pins at y=-144: gnd=360 Col26, vcc=396 Col27, sig=432 Col28)
                const srv = createICComponent('servo', 396, -180, { id: 'srv1', label: 'SG90 Servo' });

                doc.components.push(bb, bat, scope, dmm, u555, rA, rB, cT, rLed, led, tmp, pot, srv);

                // Power rails from 3xAA (4.5V)
                connectICWire(doc, 'bat1:pos', 'bb1:tp1', [{ x: -612, y: -324 }], { color: 'red', label: '+4.5V' });
                connectICWire(doc, 'bat1:neg', 'bb1:bn1', [{ x: -612, y: 324 }], { color: 'black', label: 'GND' });

                // NE555 power & reset (Pin 8 = Col 7 top, Pin 1 = Col 7 bot, Pin 4 = Col 10 bot)
                connectICWire(doc, 'bb1:tp5', 'bb1:a7', [{ x: -360, y: -252 }, { x: -324, y: -252 }], { color: 'red' });
                connectICWire(doc, 'bb1:bn5', 'bb1:j7', [{ x: -360, y: 252 }, { x: -324, y: 252 }], { color: 'black' });
                connectICWire(doc, 'bb1:tp8', 'bb1:j10', [{ x: -216, y: -270 }, { x: -180, y: -270 }, { x: -180, y: 234 }, { x: -216, y: 234 }], { color: 'red' });

                // NE555 timing RC: +V -> rA (Col 4..Col 8 = Pin 7 DISCH) -> rB (Col 8..Col 12) -> THRES (Col 9 top) & TRIG (Col 8 bot) -> cT (Col 12..13) -> GND
                connectICWire(doc, 'bb1:tp3', 'bb1:a4', [], { color: 'red' });
                connectICWire(doc, 'bb1:b12', 'bb1:b9', [{ x: -144, y: -180 }, { x: -252, y: -180 }], { color: 'yellow' });
                connectICWire(doc, 'bb1:a12', 'bb1:j12', [{ x: -144, y: -234 }, { x: -108, y: -234 }, { x: -108, y: 234 }, { x: -144, y: 234 }], { color: 'yellow' });
                connectICWire(doc, 'bb1:g12', 'bb1:g8', [{ x: -144, y: 108 }, { x: -288, y: 108 }], { color: 'yellow' });
                connectICWire(doc, 'bb1:j13', 'bb1:bn10', [{ x: -108, y: 252 }, { x: -144, y: 252 }], { color: 'black' });

                // NE555 Pin 3 OUT (Col 9 bot = -252) -> rLed (Col 14..18) -> LED (Col 18..19) -> GND + Mini Oscilloscope CH1!
                connectICWire(doc, 'bb1:i9', 'bb1:i14', [{ x: -252, y: 252 }, { x: -72, y: 252 }], { color: 'cyan', label: '555 OUT' });
                connectICWire(doc, 'bb1:j19', 'bb1:bn15', [{ x: 108, y: 252 }, { x: 72, y: 252 }], { color: 'black' });

                // Mini Oscilloscope probing NE555 Pin 3 OUT!
                connectICWire(doc, 'bb1:j9', 'dso1:pos', [{ x: -252, y: 396 }, { x: 612, y: 396 }, { x: 612, y: -72 }, { x: 882, y: -72 }], { color: 'cyan', label: 'CH1' });
                connectICWire(doc, 'bb1:bn23', 'dso1:neg', [{ x: 432, y: 360 }, { x: 630, y: 360 }, { x: 630, y: -108 }], { color: 'black' });

                // TMP36 Temperature Sensor (Col 20=VCC 144, Col 21=VOUT 180, Col 22=GND 216) -> Multimeter!
                connectICWire(doc, 'bb1:tp16', 'bb1:a20', [], { color: 'red' });
                connectICWire(doc, 'bb1:a22', 'bb1:bn18', [{ x: 216, y: -252 }, { x: 540, y: -252 }, { x: 540, y: 324 }], { color: 'black' });
                connectICWire(doc, 'bb1:a21', 'dmm1:pos', [{ x: 180, y: -414 }, { x: 1026, y: -414 }, { x: 1026, y: 540 }], { color: 'green', label: 'TMP Vout' });
                connectICWire(doc, 'bb1:bn24', 'dmm1:neg', [{ x: 468, y: 540 }], { color: 'black' });

                // Potentiometer (Col 26=t1 GND, Col 27=wiper SIG, Col 28=t2 +V) -> SG90 Micro Servo (Col 26=GND, Col 27=VCC, Col 28=SIG)
                connectICWire(doc, 'bb1:tp22', 'bb1:a27', [], { color: 'red' });
                connectICWire(doc, 'bb1:a26', 'bb1:bn21', [{ x: 360, y: -234 }, { x: 522, y: -234 }, { x: 522, y: 324 }], { color: 'black' });
                connectICWire(doc, 'bb1:tp23', 'bb1:j28', [{ x: 432, y: -270 }, { x: 504, y: -270 }, { x: 504, y: 252 }, { x: 432, y: 252 }], { color: 'red' });
                connectICWire(doc, 'bb1:bn21', 'bb1:j26', [], { color: 'black' });
                connectICWire(doc, 'bb1:j27', 'bb1:b28', [{ x: 396, y: 234 }, { x: 468, y: 234 }, { x: 468, y: -180 }], { color: 'orange', label: 'SERVO SIG' });

                return doc;
            }
        }
    };

    // =========================================================================
    // 6. CANVAS RENDERER (X-RAY DATASHEET IC OVERLAY & BENCH COMPONENTS)
    // =========================================================================
    const COLORS = {
        bg: '#06070b',
        wire0: '#59677f',
        wire1: '#3dd9ff',
        wire1Glow: 'rgba(61, 217, 255, 0.24)',
        wireFloat: '#6c788e',
        wireShort: '#ff5a52',
        icBodyXray: 'rgba(13, 19, 31, 0.80)',
        icBodyOpaque: '#10141f',
        icStroke: '#9fb0c7',
        icStrokePowered: '#3dd9ff',
        icStrokeFault: '#ff5a52',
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
        constructor(canvas) {
            this.canvas = canvas;
            this.ctx = canvas.getContext('2d');
            this.view = { panX: 0, panY: 0, zoom: 1 };
            this.width = 0;
            this.height = 0;
            this.dpr = 1;
            this.xrayMode = true;
            this.showFlow = true;
            this.animTimeSec = 0;
            this.motorAngles = new Map();
            this.onResize = () => {};

            if (typeof ResizeObserver !== 'undefined') {
                new ResizeObserver(() => {
                    this.resize();
                    this.onResize();
                }).observe(canvas);
            }
            this.resize();
        }

        resize() {
            if (this.offscreen) return;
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
            const zoom = Math.max(0.22, Math.min(1.25, this.width / Math.max(240, maxX - minX), this.height / Math.max(200, maxY - minY)));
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

            ctx.fillStyle = 'rgba(255, 255, 255, 0.07)';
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
                    rCorner[i] = Math.min(14, len1 * 0.42, len2 * 0.42);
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
            const {
                value,
                conflict,
                selected,
                crossings = [],
                preview = false,
                color = null,
                label = '',
                dimmed = false,
                focused = false,
                voltage = null,
                currentMa = 0,
                flowDir = 0
            } = state;

            const customHex = color && WIRE_COLOR_HEX[color] ? WIRE_COLOR_HEX[color] : null;

            let strokeColor = customHex || COLORS.wireFloat;
            if (preview) {
                strokeColor = customHex || COLORS.cyan;
            } else if (conflict) {
                strokeColor = COLORS.wireShort;
            } else if (selected) {
                strokeColor = COLORS.selected;
            } else if (!customHex) {
                if (value === 1) strokeColor = COLORS.wire1;
                else if (value === 0) strokeColor = COLORS.wire0;
            }

            const mainWidth = selected ? 5.2 : focused ? 4.8 : (customHex ? 4.3 : (value === 1 ? 4.0 : 3.4));
            const hasActiveFlow = !preview && !conflict && currentMa >= 0.15 && flowDir !== 0;

            ctx.save();
            if (dimmed) ctx.globalAlpha = 0.28;

            // Layer 1 (Glossy 3-Layer Jumper Wire): Offset physical drop shadow so wires float above breadboard & parts
            if (!preview) {
                ctx.save();
                ctx.translate(0, 3.8);
                ctx.strokeStyle = 'rgba(0, 0, 0, 0.44)';
                ctx.lineWidth = mainWidth + 2.4;
                ctx.lineCap = 'round';
                ctx.lineJoin = 'round';
                ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
                ctx.shadowBlur = 5;
                this.traceWireWithHops(points, crossings);
                ctx.stroke();
                ctx.restore();
            }

            // Soft live glow when wire is selected, focused on hover, or carries real closed-loop current
            if (!preview && !conflict && (selected || focused || hasActiveFlow)) {
                ctx.save();
                ctx.strokeStyle = selected
                    ? 'rgba(99, 179, 255, 0.56)'
                    : focused
                    ? 'rgba(56, 189, 248, 0.46)'
                    : (customHex ? customHex + '44' : COLORS.wire1Glow);
                ctx.lineWidth = mainWidth + (selected ? 8.5 : 6.5);
                ctx.lineCap = 'round';
                ctx.lineJoin = 'round';
                this.traceWireWithHops(points, crossings);
                ctx.stroke();
                ctx.restore();
            }

            // Layer 2A: High-contrast outer dark insulation rim (keeps wires crisp on both white breadboards & dark bench!)
            if (!preview) {
                ctx.save();
                if (value === null && !conflict && !selected && !customHex) {
                    ctx.setLineDash([5, 4]);
                }
                ctx.strokeStyle = 'rgba(2, 6, 23, 0.90)';
                ctx.lineWidth = mainWidth + 2.2;
                ctx.lineCap = 'round';
                ctx.lineJoin = 'round';
                this.traceWireWithHops(points, crossings);
                ctx.stroke();
                ctx.restore();
            }

            // Layer 2B: Solid colored PVC jumper jacket
            if (preview) {
                ctx.setLineDash([6, 5]);
            } else if (value === null && !conflict && !selected && !customHex) {
                ctx.setLineDash([5, 4]);
            }
            ctx.strokeStyle = strokeColor;
            ctx.lineWidth = mainWidth;
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            const arcs = this.traceWireWithHops(points, crossings);
            ctx.stroke();

            // Layer 3: Thin semi-transparent white top highlight stripe for glossy 3D PVC tubing
            if (!preview && !conflict && mainWidth >= 3.0) {
                ctx.save();
                ctx.translate(0, -0.75);
                ctx.setLineDash([]);
                ctx.strokeStyle = 'rgba(255, 255, 255, 0.40)';
                ctx.lineWidth = 1.25;
                ctx.lineCap = 'round';
                ctx.lineJoin = 'round';
                this.traceWireWithHops(points, crossings);
                ctx.stroke();
                ctx.restore();
            }

            // Molded DuPont Pin Header Boots at wire start & end terminals
            if (!preview && points.length >= 2) {
                const ends = [
                    { a: points[0], b: points[1] },
                    { a: points[points.length - 1], b: points[points.length - 2] }
                ];
                for (const { a, b } of ends) {
                    if (Math.hypot(b.x - a.x, b.y - a.y) < 1) continue;
                    const ang = Math.atan2(b.y - a.y, b.x - a.x);
                    ctx.save();
                    ctx.translate(a.x, a.y);
                    ctx.rotate(ang);
                    // Molded black polymer pin boot collar
                    roundedRect(ctx, 2, -4.0, 9.5, 8.0, 2.5);
                    ctx.fillStyle = '#0f172a';
                    ctx.fill();
                    ctx.strokeStyle = '#64748b';
                    ctx.lineWidth = 1.0;
                    ctx.stroke();
                    // Shiny nickel contact pin tip inserting into socket
                    ctx.beginPath();
                    ctx.arc(0, 0, 2.5, 0, Math.PI * 2);
                    ctx.fillStyle = '#e2e8f0';
                    ctx.fill();
                    ctx.restore();
                }
            }

            // Animated current flow pulse dashes STRICTLY ONLY when real closed-loop current >= 0.15 mA flows!
            if (hasActiveFlow && this.showFlow) {
                const speed = Math.min(96, Math.max(26, 24 + Math.log10(1 + currentMa) * 26));
                ctx.save();
                ctx.setLineDash([5, 13]);
                ctx.lineDashOffset = -(flowDir * this.animTimeSec * speed);
                ctx.strokeStyle = 'rgba(255, 255, 255, 0.82)';
                ctx.lineWidth = 1.7;
                ctx.lineCap = 'round';
                this.traceWireWithHops(points, crossings);
                ctx.stroke();
                ctx.restore();
            }

            // Crisp bridge arcs at crossings (uses thin dark insulation rim instead of heavy black blotch so white breadboards stay clean!)
            if (!preview && arcs && arcs.length) {
                for (const a of arcs) {
                    const startA = a.dirX > 0 ? Math.PI : 0;
                    const endA = a.dirX > 0 ? 0 : Math.PI;
                    const ccw = a.dirX < 0;
                    ctx.beginPath();
                    ctx.arc(a.centerX, a.y, a.radius, startA, endA, ccw);
                    ctx.strokeStyle = 'rgba(2, 6, 23, 0.88)';
                    ctx.lineWidth = mainWidth + 2.2;
                    ctx.stroke();

                    ctx.beginPath();
                    ctx.arc(a.centerX, a.y, a.radius, startA, endA, ccw);
                    ctx.strokeStyle = strokeColor;
                    ctx.lineWidth = mainWidth;
                    ctx.stroke();

                    ctx.beginPath();
                    ctx.arc(a.centerX, a.y - 0.7, a.radius, startA, endA, ccw);
                    ctx.strokeStyle = 'rgba(255, 255, 255, 0.36)';
                    ctx.lineWidth = 1.1;
                    ctx.stroke();
                }
            }

            // Optional wire label pill — placed cleanly at the midpoint of the LONGEST straight segment (never colliding with bends or terminals!)
            if (!preview && label && points.length >= 2) {
                let bestLen = -1;
                let pA = points[0];
                let pB = points[1];
                for (let i = 1; i < points.length; i++) {
                    const segLen = Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
                    if (segLen > bestLen) {
                        bestLen = segLen;
                        pA = points[i - 1];
                        pB = points[i];
                    }
                }
                const mx = (pA.x + pB.x) / 2;
                const my = (pA.y + pB.y) / 2;
                const isVert = Math.abs(pA.x - pB.x) < 1;
                const pillY = isVert ? my : my - 12;
                ctx.save();
                ctx.setLineDash([]);
                ctx.font = '700 8.5px "JetBrains Mono", monospace';
                const tw = ctx.measureText(label).width + 10;
                roundedRect(ctx, mx - tw / 2, pillY - 7, tw, 14, 4);
                ctx.fillStyle = 'rgba(10, 14, 24, 0.94)';
                ctx.fill();
                ctx.strokeStyle = strokeColor;
                ctx.lineWidth = 1.1;
                ctx.stroke();
                ctx.fillStyle = '#f8fafc';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText(label, mx, pillY + 0.5);
                ctx.restore();
            }

            ctx.restore();
        }

        drawICPackage(comp, evalData, isSelected, autoPower) {
            const art = getArtMod();
            const spec = IC_CATALOG[comp.model];
            if (!spec) return;
            if (art && typeof art.drawRealisticICPackage === 'function') {
                art.drawRealisticICPackage(this.ctx, comp, spec, evalData, isSelected, this.xrayMode, autoPower, {
                    getDipPinLocal,
                    drawMiniGateShape,
                    COLORS
                });
                return;
            }
            const ctx = this.ctx;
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
                ctx.strokeStyle = val === 1 ? COLORS.cyan : (p === vccPin && powered) ? COLORS.vcc : '#8c9bb3';
                ctx.lineWidth = 5;
                ctx.beginPath();
                ctx.moveTo(loc.x, legY0);
                ctx.lineTo(loc.x, legY1);
                ctx.stroke();

                // Auto-power mini rail badge on VCC & GND pins
                if (autoPower && (p === vccPin || p === gndPin)) {
                    ctx.fillStyle = p === vccPin ? 'rgba(255, 107, 107, 0.22)' : 'rgba(125, 146, 176, 0.22)';
                    roundedRect(ctx, loc.x - 13, isTop ? legY1 - 18 : legY1 + 5, 26, 13, 3);
                    ctx.fill();
                    ctx.fillStyle = p === vccPin ? '#ff8b8b' : '#b8c6db';
                    ctx.font = '700 8.5px "JetBrains Mono", monospace';
                    ctx.textAlign = 'center';
                    ctx.textBaseline = 'middle';
                    ctx.fillText(p === vccPin ? '+5V' : 'GND', loc.x, isTop ? legY1 - 11.5 : legY1 + 11.5);
                }
            }

            // 2. DIP Package Body (Crisp sharp corners r = 2)
            roundedRect(ctx, -halfW, -halfH, bodyW, bodyH, 2);
            ctx.fillStyle = this.xrayMode ? COLORS.icBodyXray : COLORS.icBodyOpaque;
            ctx.fill();

            ctx.lineWidth = isSelected ? 2.6 : 1.8;
            ctx.strokeStyle = reversePower
                ? COLORS.icStrokeFault
                : isSelected
                ? COLORS.selected
                : powered
                ? 'rgba(61, 217, 255, 0.65)'
                : COLORS.icStroke;
            ctx.stroke();

            // Left orientation half-moon notch
            ctx.beginPath();
            ctx.arc(-halfW, 0, 11, -Math.PI / 2, Math.PI / 2, false);
            ctx.fillStyle = '#06070b';
            ctx.fill();
            ctx.stroke();

            // Pin 1 orientation dot
            ctx.beginPath();
            ctx.arc(-halfW + 16, halfH - 14, 3.2, 0, Math.PI * 2);
            ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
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
                    ctx.fillStyle = '#ff8080';
                    ctx.fillText(`${p}·VCC`, loc.x, labelY);
                } else if (p === gndPin) {
                    ctx.fillStyle = '#9db2ce';
                    ctx.fillText(`${p}·GND`, loc.x, labelY);
                } else if (customLbl && this.xrayMode) {
                    ctx.fillStyle = customLbl === 'NC' ? 'rgba(148, 163, 184, 0.44)' : 'rgba(230, 238, 248, 0.86)';
                    ctx.fillText(`${p}·${customLbl}`, loc.x, labelY);
                } else {
                    ctx.fillStyle = 'rgba(230, 238, 248, 0.78)';
                    ctx.fillText(String(p), loc.x, labelY);
                }
            }

            // 4. Semi-Transparent Datasheet Internal Diagram (when X-Ray is ON)
            if (this.xrayMode) {
                if (spec.msi) {
                    // MSI / Sequential Functional Core Block Diagram inside X-Ray package
                    const coreW = bodyW - 68;
                    const coreH = 52;
                    roundedRect(ctx, -coreW / 2, -coreH / 2, coreW, coreH, 6);
                    ctx.fillStyle = powered ? 'rgba(19, 31, 51, 0.90)' : 'rgba(15, 20, 32, 0.85)';
                    ctx.fill();
                    ctx.lineWidth = 1.4;
                    ctx.strokeStyle = powered ? 'rgba(61, 217, 255, 0.7)' : 'rgba(159, 176, 199, 0.45)';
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
                        ctx.strokeStyle = pinVal === 1
                            ? '#3dd9ff'
                            : pinVal === 0
                            ? 'rgba(143, 160, 181, 0.58)'
                            : 'rgba(255, 255, 255, 0.22)';
                        ctx.lineWidth = isOut && pinVal === 1 ? 2.0 : 1.3;
                        ctx.stroke();
                    }

                    // MSI Header & Live State Telemetry inside core
                    ctx.fillStyle = powered ? '#3dd9ff' : '#c5d3e8';
                    ctx.font = '800 11px "JetBrains Mono", Consolas, monospace';
                    ctx.textAlign = 'center';
                    ctx.textBaseline = 'middle';
                    ctx.fillText(`${spec.partNumber} · ${spec.gateType}`, 0, -11);

                    ctx.fillStyle = powered ? '#37e0a1' : '#8fa0b5';
                    ctx.font = '700 10.5px "JetBrains Mono", Consolas, monospace';
                    const summaryText = powered
                        ? (icState?.msiSummary || spec.gateType || spec.description)
                        : `UNPOWERED (Wire Pin ${vccPin} & ${gndPin})`;
                    ctx.fillText(summaryText, 0, 9);
                } else {
                    // Subtle center watermark of IC model
                    ctx.save();
                    ctx.font = '800 22px "JetBrains Mono", Consolas, monospace';
                    ctx.fillStyle = powered ? 'rgba(61, 217, 255, 0.11)' : 'rgba(255, 255, 255, 0.06)';
                    ctx.textAlign = 'center';
                    ctx.textBaseline = 'middle';
                    ctx.fillText(comp.model, 0, 0);
                    ctx.restore();

                    for (const g of spec.gates) {
                        const gState = icState?.gates?.get(g.id);
                        const outVal = gState ? gState.outVal : null;
                        const activeHigh = powered && outVal === 1;
                        const activeLow = powered && outVal === 0;

                        const dir = g.dir || 1;
                        const gx = g.gx;
                        const gy = g.gy;
                        const scale = spec.fanIn === 1 ? 0.78 : 0.88;

                        // Draw micro-traces from each input pin to the miniature gate input side
                        const numIn = g.inputs.length;
                        g.inputs.forEach((inPin, idx) => {
                            const pLoc = getDipPinLocal(inPin, pinCount);
                            const pinVal = evalData.pinValues.get(`${comp.id}:${inPin}`);
                            const offsetSpan = numIn === 1 ? 0 : numIn === 2 ? 4.5 : 6.5;
                            const targetY = gy + (numIn === 1 ? 0 : -offsetSpan + (idx / (numIn - 1)) * (offsetSpan * 2));
                            const targetX = gx - dir * 11 * scale;
                            const startY = pLoc.row === 'top' ? -halfH + 17 : halfH - 17;

                            ctx.beginPath();
                            ctx.moveTo(pLoc.x, startY);
                            const midY = (startY + targetY) / 2;
                            ctx.lineTo(pLoc.x, midY);
                            ctx.lineTo(targetX, midY);
                            ctx.lineTo(targetX, targetY);
                            ctx.strokeStyle = pinVal === 1
                                ? 'rgba(61, 217, 255, 0.85)'
                                : pinVal === 0
                                ? 'rgba(130, 150, 180, 0.52)'
                                : 'rgba(255, 255, 255, 0.22)';
                            ctx.lineWidth = pinVal === 1 ? 1.5 : 1.15;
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
                        ctx.strokeStyle = activeHigh
                            ? '#3dd9ff'
                            : activeLow
                            ? 'rgba(143, 160, 181, 0.65)'
                            : 'rgba(255, 255, 255, 0.25)';
                        ctx.lineWidth = activeHigh ? 1.8 : 1.25;
                        ctx.stroke();

                        // Draw the miniature gate symbol itself
                        ctx.save();
                        ctx.translate(gx, gy);
                        if (dir < 0) ctx.scale(-1, 1);

                        drawMiniGateShape(ctx, g.type, scale);
                        ctx.fillStyle = activeHigh ? 'rgba(61, 217, 255, 0.20)' : 'rgba(17, 24, 39, 0.92)';
                        ctx.fill();
                        ctx.lineWidth = 1.4;
                        ctx.strokeStyle = activeHigh ? '#3dd9ff' : powered ? '#c5d3e8' : '#6e7d94';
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
                            ctx.fillStyle = activeHigh ? '#3dd9ff' : '#10141f';
                            ctx.fill();
                            ctx.stroke();
                        }
                        ctx.restore();
                    }

                    // Model badge on left side near notch
                    ctx.fillStyle = powered ? '#3dd9ff' : '#d5dfed';
                    ctx.font = '700 11px "JetBrains Mono", Consolas, monospace';
                    ctx.textAlign = 'left';
                    ctx.textBaseline = 'middle';
                    ctx.fillText(comp.model, -halfW + 16, 0);
                }
            } else {
                // Opaque Black-Box Mode (for testing datasheet knowledge!)
                ctx.fillStyle = '#e8eef7';
                ctx.font = '700 18px "JetBrains Mono", Consolas, monospace';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText(spec.partNumber, 0, -6);
                ctx.fillStyle = '#8fa0b5';
                ctx.font = '600 11px "Inter", sans-serif';
                ctx.fillText(`Model ${comp.model} · ${pinCount}-Pin DIP`, 0, 14);
            }

            // Status / Fault pill on top border of IC
            if (reversePower) {
                ctx.fillStyle = 'rgba(255, 90, 82, 0.92)';
                roundedRect(ctx, -64, -8, 128, 16, 4);
                ctx.fill();
                ctx.fillStyle = '#fff';
                ctx.font = '700 9.5px "Inter", sans-serif';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText('⚠ REVERSE POWER!', 0, 0);
            }

            ctx.restore();
        }

        drawBenchComponent(comp, evalData, isSelected, uiState = {}) {
            const ctx = this.ctx;
            const hw = getHardwareMod();
            const art = getArtMod();
            const solverMod = getSolverMod();
            ctx.save();
            ctx.translate(comp.position.x, comp.position.y);
            if (comp.rotation) {
                ctx.rotate((comp.rotation * Math.PI) / 180);
            }

            // 1. Unified Native-Vector 2.5D Studio Hardware Renderer (zero SVG masking, instant render, safe for offscreen PNG export!)
            if (hw) {
                let drawn = false;
                if (comp.kind === 'breadboard') {
                    const spec = solverMod ? solverMod.getBreadboardSpec(comp.variant || 'half') : null;
                    if (spec) drawn = hw.drawBreadboard(ctx, comp, spec, evalData, isSelected, uiState.hoverStripId || null);
                } else if (comp.kind === 'lamp') {
                    drawn = hw.drawLed(ctx, comp, evalData, isSelected);
                } else if (comp.kind === 'rgb_led') {
                    drawn = hw.drawRgbLed(ctx, comp, evalData, isSelected);
                } else if (comp.kind === 'resistor') {
                    drawn = hw.drawResistor(ctx, comp, evalData, isSelected, solverMod);
                } else if (comp.kind === 'motor') {
                    drawn = hw.drawMotor(ctx, comp, evalData, isSelected, this.motorAngles.get(comp.id) || 0);
                } else if (comp.kind === 'battery9v') {
                    drawn = hw.drawBattery9V(ctx, comp, evalData, isSelected);
                } else if (comp.kind === 'battery') {
                    drawn = hw.drawAAHolder(ctx, comp, evalData, isSelected);
                } else if (comp.kind === 'psu' && typeof hw.drawBenchPSU === 'function') {
                    drawn = hw.drawBenchPSU(ctx, comp, evalData, isSelected);
                } else if (comp.kind === 'func_gen' && typeof hw.drawFunctionGenerator === 'function') {
                    drawn = hw.drawFunctionGenerator(ctx, comp, evalData, isSelected);
                } else if (comp.kind === 'curr_src' && typeof hw.drawCurrentSource === 'function') {
                    drawn = hw.drawCurrentSource(ctx, comp, evalData, isSelected);
                } else if (comp.kind === 'multimeter' && typeof hw.drawMultimeter === 'function') {
                    drawn = hw.drawMultimeter(ctx, comp, evalData, isSelected);
                } else if (comp.kind === 'pushbutton') {
                    drawn = hw.drawPushButton(ctx, comp, evalData, isSelected);
                } else if (comp.kind === 'spdt') {
                    drawn = hw.drawSpdt(ctx, comp, evalData, isSelected);
                } else if (comp.kind === 'potentiometer') {
                    drawn = hw.drawPotentiometer(ctx, comp, evalData, isSelected, solverMod);
                } else if (comp.kind === 'buzzer') {
                    drawn = hw.drawBuzzer(ctx, comp, evalData, isSelected, this.animTimeSec);
                } else if (comp.kind === 'npn') {
                    drawn = hw.drawNpn(ctx, comp, evalData, isSelected);
                } else if (comp.kind === 'seg7_10') {
                    drawn = hw.drawSeg7TenPin(ctx, comp, evalData, isSelected);
                } else if (comp.kind === 'diode') {
                    drawn = hw.drawDiode(ctx, comp, evalData, isSelected);
                } else if (comp.kind === 'zener') {
                    drawn = hw.drawZener(ctx, comp, evalData, isSelected);
                } else if (comp.kind === 'fuse') {
                    drawn = hw.drawFuse(ctx, comp, evalData, isSelected, solverMod);
                } else if (comp.kind === 'capacitor') {
                    drawn = hw.drawCeramicCap(ctx, comp, evalData, isSelected, solverMod);
                } else if (comp.kind === 'capacitor_elec') {
                    drawn = hw.drawElectrolyticCap(ctx, comp, evalData, isSelected, solverMod);
                } else if (comp.kind === 'inductor') {
                    drawn = hw.drawInductor(ctx, comp, evalData, isSelected, solverMod);
                } else if (comp.kind === 'pnp') {
                    drawn = hw.drawPnp(ctx, comp, evalData, isSelected);
                } else if (comp.kind === 'nmos') {
                    drawn = hw.drawNmos(ctx, comp, evalData, isSelected);
                } else if (comp.kind === 'reg7805') {
                    drawn = hw.drawReg7805(ctx, comp, evalData, isSelected);
                } else if (comp.kind === 'relay') {
                    drawn = hw.drawRelay(ctx, comp, evalData, isSelected);
                } else if (comp.kind === 'ldr') {
                    drawn = hw.drawLdr(ctx, comp, evalData, isSelected, solverMod);
                } else if (comp.kind === 'thermistor') {
                    drawn = hw.drawThermistor(ctx, comp, evalData, isSelected, solverMod);
                } else if (comp.kind === 'bulb') {
                    drawn = hw.drawBulb(ctx, comp, evalData, isSelected);
                } else if (comp.kind === 'ic555') {
                    drawn = hw.drawIc555(ctx, comp, evalData, isSelected, this.showXray);
                } else if (comp.kind === 'opamp') {
                    drawn = hw.drawOpAmp(ctx, comp, evalData, isSelected, this.showXray);
                } else if (comp.kind === 'coin3v') {
                    drawn = hw.drawCoin3V(ctx, comp, evalData, isSelected);
                } else if (comp.kind === 'reg33') {
                    drawn = hw.drawReg33(ctx, comp, evalData, isSelected);
                } else if (comp.kind === 'schottky') {
                    drawn = hw.drawSchottky(ctx, comp, evalData, isSelected);
                } else if (comp.kind === 'pmos') {
                    drawn = hw.drawPmos(ctx, comp, evalData, isSelected);
                } else if (comp.kind === 'optocoupler') {
                    drawn = hw.drawOptocoupler(ctx, comp, evalData, isSelected);
                } else if (comp.kind === 'dip4_bb') {
                    drawn = hw.drawDip4BB(ctx, comp, evalData, isSelected);
                } else if (comp.kind === 'tilt') {
                    drawn = hw.drawTiltSwitch(ctx, comp, evalData, isSelected);
                } else if (comp.kind === 'pir') {
                    drawn = hw.drawPirSensor(ctx, comp, evalData, isSelected);
                } else if (comp.kind === 'tmp36') {
                    drawn = hw.drawTmp36(ctx, comp, evalData, isSelected);
                } else if (comp.kind === 'led_bar') {
                    drawn = hw.drawLedBar(ctx, comp, evalData, isSelected);
                } else if (comp.kind === 'vib_motor') {
                    drawn = hw.drawVibMotor(ctx, comp, evalData, isSelected);
                } else if (comp.kind === 'servo') {
                    drawn = hw.drawServo(ctx, comp, evalData, isSelected);
                } else if (comp.kind === 'l293d') {
                    drawn = hw.drawL293D(ctx, comp, evalData, isSelected);
                } else if (comp.kind === 'scope_mini') {
                    drawn = hw.drawScopeMini(ctx, comp, evalData, isSelected);
                }
                if (drawn) {
                    ctx.restore();
                    return;
                }
            }

            if (art) {
                if (comp.kind === 'breadboard') {
                    const spec = solverMod ? solverMod.getBreadboardSpec(comp.variant || 'half') : null;
                    if (spec) {
                        art.drawBreadboard2D(ctx, comp, spec, evalData, isSelected, uiState.hoverStripId || null);
                    }
                    ctx.restore();
                    return;
                }
                if (comp.kind === 'battery') {
                    art.drawAAHolder2D(ctx, comp, evalData, isSelected);
                    ctx.restore();
                    return;
                }
                if (comp.kind === 'battery9v') {
                    art.drawBattery9V2D(ctx, comp, evalData, isSelected);
                    ctx.restore();
                    return;
                }
                if (comp.kind === 'psu') {
                    art.drawBenchPSU2D(ctx, comp, evalData, isSelected);
                    ctx.restore();
                    return;
                }
                if (comp.kind === 'lamp') {
                    art.drawLed2D(ctx, comp, evalData, isSelected);
                    ctx.restore();
                    return;
                }
                if (comp.kind === 'rgb_led') {
                    art.drawRgbLed2D(ctx, comp, evalData, isSelected);
                    ctx.restore();
                    return;
                }
                if (comp.kind === 'resistor') {
                    art.drawResistor2D(ctx, comp, evalData, isSelected, solverMod);
                    ctx.restore();
                    return;
                }
                if (comp.kind === 'potentiometer') {
                    art.drawPotentiometer2D(ctx, comp, evalData, isSelected, solverMod);
                    ctx.restore();
                    return;
                }
                if (comp.kind === 'pushbutton') {
                    art.drawPushButton2D(ctx, comp, evalData, isSelected);
                    ctx.restore();
                    return;
                }
                if (comp.kind === 'spdt') {
                    art.drawSpdtSwitch2D(ctx, comp, evalData, isSelected);
                    ctx.restore();
                    return;
                }
                if (comp.kind === 'motor') {
                    art.drawMotor2D(ctx, comp, evalData, isSelected, this.motorAngles.get(comp.id) || 0);
                    ctx.restore();
                    return;
                }
                if (comp.kind === 'buzzer') {
                    art.drawBuzzer2D(ctx, comp, evalData, isSelected, this.animTimeSec);
                    ctx.restore();
                    return;
                }
                if (comp.kind === 'npn') {
                    art.drawNpn2D(ctx, comp, evalData, isSelected);
                    ctx.restore();
                    return;
                }
                if (comp.kind === 'multimeter') {
                    art.drawMultimeter2D(ctx, comp, evalData, isSelected);
                    ctx.restore();
                    return;
                }
            }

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
                roundedRect(ctx, -26, -18, 52, 36, 7);
                ctx.fillStyle = comp.closed ? 'rgba(61, 217, 255, 0.12)' : '#10141f';
                ctx.fill();
                ctx.lineWidth = isSelected ? 2.4 : 1.6;
                ctx.strokeStyle = isSelected ? COLORS.selected : comp.closed ? '#3dd9ff' : '#9fb0c7';
                ctx.stroke();

                // Leads
                ctx.beginPath();
                ctx.moveTo(-36, 0);
                ctx.lineTo(-14, 0);
                ctx.moveTo(14, 0);
                ctx.lineTo(36, 0);
                ctx.strokeStyle = outVal === 1 ? '#3dd9ff' : '#8fa0b5';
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
                ctx.strokeStyle = comp.closed ? '#3dd9ff' : '#f6b944';
                ctx.lineWidth = 3;
                ctx.lineCap = 'round';
                ctx.stroke();

                // Contact terminals
                ctx.fillStyle = '#e8eef7';
                ctx.beginPath();
                ctx.arc(-14, 0, 3, 0, Math.PI * 2);
                ctx.arc(14, 0, 3, 0, Math.PI * 2);
                ctx.fill();

                // Label below
                ctx.fillStyle = comp.closed ? '#3dd9ff' : '#96a5ba';
                ctx.font = '700 9.5px "Inter", sans-serif';
                ctx.textAlign = 'center';
                ctx.fillText(`${comp.label || 'SW'}: ${comp.closed ? 'ON (1)' : 'OFF (0)'}`, 0, 28);
            } else if (comp.kind === 'resistor') {
                const valA = evalData.pinValues.get(`${comp.id}:a`);
                // Leads
                ctx.beginPath();
                ctx.moveTo(-36, 0);
                ctx.lineTo(-20, 0);
                ctx.moveTo(20, 0);
                ctx.lineTo(36, 0);
                ctx.strokeStyle = valA === 1 ? '#3dd9ff' : '#9fb0c7';
                ctx.lineWidth = 2.4;
                ctx.stroke();

                // Axial resistor body
                roundedRect(ctx, -20, -9, 40, 18, 5);
                ctx.fillStyle = '#2a241b';
                ctx.fill();
                ctx.lineWidth = isSelected ? 2.3 : 1.5;
                ctx.strokeStyle = isSelected ? COLORS.selected : '#d1b894';
                ctx.stroke();

                // 220 Ω Color bands (Red, Red, Brown, Gold)
                const bands = [
                    { x: -11, color: '#ff5252' },
                    { x: -4, color: '#ff5252' },
                    { x: 3, color: '#a16236' },
                    { x: 11, color: '#f6b944' }
                ];
                for (const b of bands) {
                    ctx.fillStyle = b.color;
                    ctx.fillRect(b.x, -8, 3, 16);
                }

                ctx.fillStyle = '#96a5ba';
                ctx.font = '600 9.5px "JetBrains Mono", monospace';
                ctx.textAlign = 'center';
                ctx.fillText(comp.label || '220Ω', 0, 20);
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
                let statusColor = '#96a5ba';
                if (lit) {
                    statusLabel = 'ON';
                    statusColor = '#ffffff';
                } else if (lState?.reason === 'open_cathode') {
                    statusLabel = 'NO GND';
                    statusColor = '#f6b944';
                } else if (lState?.reason === 'open_anode') {
                    statusLabel = 'OPEN +';
                    statusColor = '#f6b944';
                } else if (lState?.reason === 'reverse_bias') {
                    statusLabel = 'REV POL';
                    statusColor = '#ff5a52';
                } else if (lState?.reason === 'no_diff_high') {
                    statusLabel = 'NO DIFF';
                    statusColor = '#96a5ba';
                }

                ctx.fillStyle = statusColor;
                ctx.font = '700 9.5px "Inter", sans-serif';
                ctx.fillText(`${comp.label || 'LED'}: ${statusLabel}`, 0, 29);
            } else if (comp.kind === 'gnd') {
                ctx.strokeStyle = isSelected ? COLORS.selected : '#9db2ce';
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

                ctx.fillStyle = '#8fa0b5';
                ctx.font = '700 9px "JetBrains Mono", monospace';
                ctx.textAlign = 'center';
                ctx.fillText('GND', 0, 23);
            } else if (comp.kind === 'clock') {
                const isHigh = comp.value === 1;
                roundedRect(ctx, -28, -18, 56, 36, 7);
                ctx.fillStyle = isHigh ? 'rgba(61, 217, 255, 0.16)' : '#10141f';
                ctx.fill();
                ctx.lineWidth = isSelected ? 2.4 : 1.7;
                ctx.strokeStyle = isSelected ? COLORS.selected : isHigh ? '#3dd9ff' : '#9fb0c7';
                ctx.stroke();

                // Lead to +36
                ctx.beginPath();
                ctx.moveTo(28, 0);
                ctx.lineTo(36, 0);
                ctx.strokeStyle = isHigh ? '#3dd9ff' : '#8fa0b5';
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
                ctx.strokeStyle = isHigh ? '#3dd9ff' : '#c5d3e8';
                ctx.lineWidth = 1.8;
                ctx.stroke();

                ctx.fillStyle = isHigh ? '#3dd9ff' : '#96a5ba';
                ctx.font = '700 9px "JetBrains Mono", monospace';
                ctx.textAlign = 'center';
                ctx.fillText(`CLK:${comp.value}`, 0, 12);
            } else if (comp.kind === 'seg7') {
                const segState = evalData.segStates.get(comp.id);
                const val = segState ? segState.value : null;

                roundedRect(ctx, -26, -64, 64, 128, 8);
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
            }

            ctx.restore();
        }

        drawPinPad(pin, val, isHovered, isWireStart) {
            const ctx = this.ctx;
            const zoom = this.view.zoom || 1;
            ctx.save();
            ctx.beginPath();
            let r = 4.0;
            if (isHovered || isWireStart) {
                const targetScreenR = 6.5 + Math.min(2.2, zoom * 1.1);
                const maxWorldR = pin.isBreadboardHole ? 9.5 : 18;
                r = Math.max(4.6, Math.min(maxWorldR, targetScreenR / zoom));
            }
            ctx.arc(pin.x, pin.y, r, 0, Math.PI * 2);
            ctx.fillStyle = isHovered || isWireStart
                ? '#f6b944'
                : val === 1
                ? '#3dd9ff'
                : val === 0
                ? '#243247'
                : '#141824';
            ctx.fill();
            ctx.lineWidth = (isHovered || isWireStart) ? Math.max(1.2, Math.min(4.5, 2.0 / zoom)) : 1.6;
            ctx.strokeStyle = isHovered || isWireStart
                ? '#ffffff'
                : val === 1
                ? '#9beeff'
                : val === 0
                ? '#657e9f'
                : '#424f63';
            ctx.stroke();
            ctx.restore();
        }

        render(doc, evalData, uiState = {}) {
            this.resize();
            const ctx = this.ctx;
            ctx.save();
            ctx.scale(this.dpr, this.dpr);
            ctx.fillStyle = COLORS.bg;
            ctx.fillRect(0, 0, this.width, this.height);

            this.drawGrid();

            ctx.save();
            ctx.translate(this.width / 2 + this.view.panX, this.height / 2 + this.view.panY);
            ctx.scale(this.view.zoom, this.view.zoom);

            // Determine hovered breadboard strip ID and hovered wire net for net focus highlight
            let hoverStripId = null;
            if (uiState.hoverPinKey && evalData.pins.has(uiState.hoverPinKey)) {
                const hp = evalData.pins.get(uiState.hoverPinKey);
                if (hp.stripId) hoverStripId = hp.stripId;
            }
            const hoverNetId = uiState.hoverWireNetId !== undefined && uiState.hoverWireNetId !== null
                ? uiState.hoverWireNetId
                : (uiState.hoverPinKey ? evalData.pinToNet.get(uiState.hoverPinKey) : null);

            // 1. Draw Breadboards FIRST (underneath all components & jumper wires)
            for (const comp of doc.components) {
                if (comp.kind !== 'breadboard') continue;
                const isSelected = uiState.selected && uiState.selected.kind === 'comp' && uiState.selected.id === comp.id;
                this.drawBenchComponent(comp, evalData, isSelected, { hoverStripId });
            }

            // 2. Draw non-breadboard 2D Fritzing components & realistic DIP ICs SECOND (underneath jumper wires!)
            for (const comp of doc.components) {
                if (comp.kind === 'breadboard') continue;
                const isSelected = uiState.selected && uiState.selected.kind === 'comp' && uiState.selected.id === comp.id;
                const isHovered = uiState.hoverCompId === comp.id && !isSelected;
                if (isHovered) {
                    const rect = getComponentOcclusionLocalRect(comp);
                    if (rect) {
                        ctx.save();
                        ctx.translate(comp.position.x, comp.position.y);
                        if (comp.rotation) ctx.rotate((comp.rotation * Math.PI) / 180);
                        roundedRect(ctx, rect.left - 5, rect.top - 5, (rect.right - rect.left) + 10, (rect.bottom - rect.top) + 10, 7);
                        ctx.fillStyle = 'rgba(56, 189, 248, 0.08)';
                        ctx.fill();
                        ctx.strokeStyle = 'rgba(56, 189, 248, 0.72)';
                        ctx.lineWidth = 1.6;
                        ctx.setLineDash([5, 3]);
                        ctx.stroke();
                        ctx.restore();
                    }
                }
                if (comp.kind === 'ic') {
                    this.drawICPackage(comp, evalData, isSelected, doc.autoPower);
                } else {
                    this.drawBenchComponent(comp, evalData, isSelected, uiState);
                }
            }

            // 3. Draw Glossy 3-Layer Jumper Wires ON TOP of breadboards & components so wires NEVER hide behind parts!
            const wireGeom = getCachedICWireGeometry(doc, evalData.pins, evalData.pinToNet);
            const wiredPinSet = new Set();
            for (const w of doc.wires) {
                wiredPinSet.add(w.from);
                wiredPinSet.add(w.to);
                const pts = wireGeom.routes.get(w.id);
                const crossings = wireGeom.crossingsByWire.get(w.id) || [];
                const val = evalData.pinValues.get(w.from);
                const voltage = evalData.pinVoltages ? evalData.pinVoltages.get(w.from) : null;
                const conflict = evalData.pinConflicts.get(w.from);
                const isSelected = uiState.selected && uiState.selected.kind === 'wire' && uiState.selected.id === w.id;
                const wNet = evalData.pinToNet.get(w.from);
                const focused = uiState.hoverWireId === w.id || (hoverNetId !== null && hoverNetId !== undefined && wNet === hoverNetId);
                const dimmed = (uiState.hoverWireId != null) && !focused && !isSelected;
                const wc = evalData.wireCurrents ? evalData.wireCurrents.get(w.id) : null;
                this.drawWire(pts, {
                    value: val,
                    voltage,
                    conflict,
                    selected: isSelected,
                    crossings,
                    color: w.color || null,
                    label: w.label || '',
                    focused,
                    dimmed,
                    currentMa: wc ? wc.currentMa : 0,
                    flowDir: wc ? wc.dir : 0
                });
                if (isSelected && pts && pts.length >= 2) {
                    const pStart = pts[0];
                    const pEnd = pts[pts.length - 1];
                    const midIdx = Math.floor(pts.length / 2);
                    const pMid = pts.length > 2
                        ? pts[midIdx]
                        : { x: (pStart.x + pEnd.x) / 2, y: (pStart.y + pEnd.y) / 2 };
                    for (const hp of [pStart, pMid, pEnd]) {
                        ctx.save();
                        ctx.beginPath();
                        ctx.arc(hp.x, hp.y, 4.6, 0, Math.PI * 2);
                        ctx.fillStyle = '#ffffff';
                        ctx.fill();
                        ctx.lineWidth = 2;
                        ctx.strokeStyle = '#38bdf8';
                        ctx.stroke();
                        ctx.restore();
                    }
                }
            }

            // Draw T-junction dots where same-net wires branch
            if (wireGeom.junctions && wireGeom.junctions.length) {
                for (const j of wireGeom.junctions) {
                    ctx.save();
                    ctx.beginPath();
                    ctx.arc(j.x, j.y, 4.4, 0, Math.PI * 2);
                    ctx.fillStyle = COLORS.cyan;
                    ctx.fill();
                    ctx.lineWidth = 1.5;
                    ctx.strokeStyle = COLORS.bg;
                    ctx.stroke();
                    ctx.restore();
                }
            }

            // Active wire drag preview
            if (uiState.wireStartPin && uiState.cursorWorld) {
                const endTarget = (uiState.hoverPinKey && evalData.pins.get(uiState.hoverPinKey)) || uiState.cursorWorld;
                const previewPts = routeICWire(uiState.wireStartPin, endTarget, [], doc);
                this.drawWire(previewPts, { preview: true, color: uiState.activeWireColor || null });
            }

            // Ghost placement preview when a component/IC tool is selected
            if (uiState.ghostComp) {
                const gb = getComponentBounds(uiState.ghostComp);
                ctx.save();
                // Subtle cyan placement reticle behind ghost component
                roundedRect(ctx, gb.left - 8, gb.top - 8, gb.w + 16, gb.h + 16, 10);
                ctx.fillStyle = 'rgba(56, 189, 248, 0.07)';
                ctx.fill();
                ctx.setLineDash([5, 4]);
                ctx.strokeStyle = 'rgba(56, 189, 248, 0.65)';
                ctx.lineWidth = 1.4;
                ctx.stroke();
                ctx.setLineDash([]);

                ctx.globalAlpha = 0.78;
                if (uiState.ghostComp.kind === 'ic') {
                    this.drawICPackage(uiState.ghostComp, evalData, false, doc.autoPower);
                } else {
                    this.drawBenchComponent(uiState.ghostComp, evalData, false, uiState);
                }
                ctx.globalAlpha = 1;

                // Crisp placement hint tag right below ghost preview
                const hintTxt = uiState.ghostComp.kind === 'breadboard'
                    ? 'Click to place breadboard'
                    : 'Click to place · R to rotate';
                ctx.font = '700 10px "Inter", sans-serif';
                const hw = ctx.measureText(hintTxt).width + 14;
                roundedRect(ctx, uiState.ghostComp.position.x - hw / 2, gb.bottom + 10, hw, 18, 9);
                ctx.fillStyle = 'rgba(10, 15, 28, 0.92)';
                ctx.fill();
                ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
                ctx.lineWidth = 1;
                ctx.stroke();
                ctx.fillStyle = '#bae6fd';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText(hintTxt, uiState.ghostComp.position.x, gb.bottom + 19);
                ctx.restore();
            }

            // Tinkercad-style glowing emerald target socket rings when snapping a component into breadboard holes!
            if (Array.isArray(uiState.snapHoles) && uiState.snapHoles.length) {
                for (const h of uiState.snapHoles) {
                    ctx.save();
                    ctx.beginPath();
                    ctx.arc(h.x, h.y, 11, 0, Math.PI * 2);
                    ctx.fillStyle = 'rgba(52, 211, 153, 0.34)';
                    ctx.fill();
                    ctx.strokeStyle = '#34d399';
                    ctx.lineWidth = 2.4;
                    ctx.stroke();
                    ctx.restore();
                }
            }

            // 4. Draw pin connection pads (skip idle/blocked breadboard holes & plugged-in pins hidden inside sockets)
            for (const [key, pin] of evalData.pins.entries()) {
                const isHovered = uiState.hoverPinKey === key;
                const isStart = uiState.wireStartPin && uiState.wireStartPin.key === key;
                if (pin.isBreadboardHole) {
                    if (!isHovered && !isStart && !wiredPinSet.has(key)) continue;
                    if (!isHovered && !isStart && !wiredPinSet.has(key) && isPointUnderComponent(doc, pin)) continue;
                } else if (evalData.pluggedPinMap && evalData.pluggedPinMap.has(key) && !isHovered && !isStart) {
                    // Plugged component legs sit cleanly inside breadboard sockets (shown by subtle cyan socket rings)
                    continue;
                }
                const val = evalData.pinValues.get(key);
                this.drawPinPad(pin, val, isHovered, isStart);
            }

            // Exit world-space zoom/pan transform so hover indicators render at crisp, zoom-compensated screen scale
            ctx.restore();

            // 5. Zoom-scaled, viewport-clamped hover pin or wire indicator (always sharp & legible at any zoom level!)
            const zoom = this.view.zoom || 1;
            const toScreen = (wx, wy) => ({
                x: this.width / 2 + this.view.panX + wx * zoom,
                y: this.height / 2 + this.view.panY + wy * zoom
            });
            const drawScreenTooltip = (anchorX, anchorY, label, fontSpec, borderColor, textColor, pinOffset) => {
                ctx.save();
                ctx.font = fontSpec;
                const padX = 10;
                const tw = Math.ceil(ctx.measureText(label).width) + padX * 2;
                const th = 26;
                const margin = 10;
                const tx = Math.max(margin, Math.min(this.width - margin - tw, anchorX - tw / 2));
                const aboveY = anchorY - pinOffset - th - 7;
                const placeBelow = aboveY < margin;
                const ty = placeBelow
                    ? Math.min(this.height - margin - th, anchorY + pinOffset + 7)
                    : Math.min(this.height - margin - th, aboveY);

                // Subtle drop shadow for crisp contrast over bright breadboard or meter bodies
                ctx.shadowColor = 'rgba(0, 0, 0, 0.48)';
                ctx.shadowBlur = 10;
                ctx.shadowOffsetY = 3;
                roundedRect(ctx, tx, ty, tw, th, 6);
                ctx.fillStyle = 'rgba(9, 14, 24, 0.96)';
                ctx.fill();
                ctx.shadowColor = 'transparent';
                ctx.strokeStyle = borderColor;
                ctx.lineWidth = 1.25;
                ctx.stroke();

                // Small pointer caret aimed at the hovered terminal/wire (seamless join with pill border)
                const caretX = Math.max(tx + 9, Math.min(tx + tw - 9, anchorX));
                ctx.beginPath();
                if (placeBelow) {
                    ctx.moveTo(caretX - 5.5, ty + 1);
                    ctx.lineTo(caretX, ty - 5);
                    ctx.lineTo(caretX + 5.5, ty + 1);
                } else {
                    ctx.moveTo(caretX - 5.5, ty + th - 1);
                    ctx.lineTo(caretX, ty + th + 5);
                    ctx.lineTo(caretX + 5.5, ty + th - 1);
                }
                ctx.fillStyle = 'rgba(9, 14, 24, 0.96)';
                ctx.fill();
                ctx.strokeStyle = borderColor;
                ctx.lineWidth = 1.25;
                ctx.stroke();

                ctx.fillStyle = textColor;
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText(label, tx + tw / 2, ty + th / 2 + 0.5);
                ctx.restore();
            };

            if (uiState.hoverPinKey && evalData.pins.has(uiState.hoverPinKey)) {
                const hp = evalData.pins.get(uiState.hoverPinKey);
                const v = evalData.pinValues.get(uiState.hoverPinKey);
                const volts = evalData.pinVoltages ? evalData.pinVoltages.get(uiState.hoverPinKey) : null;
                const vStr = (volts !== null && volts !== undefined && Number.isFinite(volts))
                    ? `${volts.toFixed(2)} V`
                    : (v === 1 ? 'HIGH' : v === 0 ? 'LOW (0V)' : 'OPEN');
                const pluggedTag = evalData.pluggedPinMap && evalData.pluggedPinMap.has(uiState.hoverPinKey)
                    ? ' · Plugged'
                    : '';
                const label = `${hp.title} · ${vStr}${pluggedTag}`;
                const sp = toScreen(hp.x, hp.y);
                const pinScreenOffset = Math.max(8, Math.min(13, 6.5 + zoom * 1.4));
                drawScreenTooltip(
                    sp.x,
                    sp.y,
                    label,
                    '600 12px "Inter", system-ui, sans-serif',
                    'rgba(61, 217, 255, 0.72)',
                    '#f4f7fb',
                    pinScreenOffset
                );
            } else if (uiState.hoverWireId && uiState.cursorWorld) {
                const hw = doc.wires.find(x => x.id === uiState.hoverWireId);
                if (hw) {
                    const volts = evalData.pinVoltages ? evalData.pinVoltages.get(hw.from) : null;
                    const wc = evalData.wireCurrents ? evalData.wireCurrents.get(hw.id) : null;
                    const vStr = (volts !== null && volts !== undefined && Number.isFinite(volts))
                        ? `${volts.toFixed(2)} V`
                        : 'Floating';
                    const iStr = wc && wc.currentMa >= 0.15 ? ` · ${wc.currentMa.toFixed(1)} mA` : ' · 0 mA (Open)';
                    const tag = hw.label ? `[${hw.label}] ` : '';
                    const label = `${tag}${vStr}${iStr} · Drag to route`;
                    const sp = toScreen(uiState.cursorWorld.x, uiState.cursorWorld.y);
                    drawScreenTooltip(
                        sp.x,
                        sp.y,
                        label,
                        '600 11.5px "JetBrains Mono", ui-monospace, monospace',
                        'rgba(56, 189, 248, 0.65)',
                        '#e2e8f0',
                        10
                    );
                }
            }

            ctx.restore();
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
        let hoverPinKey = null;
        let hoverCompId = null;
        let hoverWireId = null;
        let hoverWireNetId = null;
        let activeWireColor = 'auto';
        let soundEnabled = false;
        let activePushBtnId = null;
        let cursorWorld = null;
        let dragState = null;
        let pinchState = null;
        const activePointers = new Map();
        let evalData = evaluateICBench(currentDoc);
        let frameScheduled = false;

        // Optional Web Audio API synthesizer for Piezo Buzzer (opt-in via Sound toggle)
        let audioCtx = null;
        let buzzerOsc = null;
        let buzzerGain = null;

        function updateBuzzerAudio() {
            const activeBuzzers = [];
            if (evalData && evalData.buzzerStates) {
                for (const c of currentDoc.components) {
                    if (c.kind === 'buzzer') {
                        const st = evalData.buzzerStates.get(c.id);
                        if (st && st.sounding) activeBuzzers.push({ freq: st.freqHz || c.freqHz || 880, intensity: st.intensity || 0.7 });
                    }
                }
            }
            if (!soundEnabled || !activeBuzzers.length || (icMain && icMain.hidden)) {
                if (buzzerGain && audioCtx) {
                    try { buzzerGain.gain.setTargetAtTime(0, audioCtx.currentTime, 0.02); } catch (_) {}
                }
                return;
            }
            try {
                const AudioCtx = window.AudioContext || window.webkitAudioContext;
                if (!AudioCtx) return;
                if (!audioCtx) audioCtx = new AudioCtx();
                if (audioCtx.state === 'suspended') audioCtx.resume();
                if (!buzzerOsc) {
                    buzzerOsc = audioCtx.createOscillator();
                    buzzerGain = audioCtx.createGain();
                    buzzerOsc.type = 'square';
                    buzzerGain.gain.value = 0;
                    buzzerOsc.connect(buzzerGain);
                    buzzerGain.connect(audioCtx.destination);
                    buzzerOsc.start();
                }
                const b = activeBuzzers[0];
                buzzerOsc.frequency.setTargetAtTime(b.freq, audioCtx.currentTime, 0.02);
                buzzerGain.gain.setTargetAtTime(0.05 * Math.max(0.25, b.intensity), audioCtx.currentTime, 0.02);
            } catch (_) {}
        }

        function syncZoomBadge() {
            const fitBtn = $('icFitBtn');
            if (!fitBtn) return;
            const pct = Math.round((renderer.view.zoom || 1) * 100);
            fitBtn.textContent = `Fit (${pct}%)`;
        }

        function scheduleRender() {
            syncZoomBadge();
            if (frameScheduled) return;
            frameScheduled = true;
            requestAnimationFrame(() => {
                frameScheduled = false;
                let ghostComp = null;
                let snapHoles = null;
                if (cursorWorld && isPlacementTool(tool)) {
                    const snap = $('icSnapToggle')?.checked;
                    const pos = snapICPoint(cursorWorld, snap);
                    ghostComp = createICComponent(tool, pos.x, pos.y, {
                        id: '__ghost__',
                        rotation: placementRotation
                    });
                    if (snap) {
                        const bbSnap = snapCompToBreadboard(currentDoc, ghostComp);
                        if (bbSnap) {
                            ghostComp.position = { x: bbSnap.x, y: bbSnap.y };
                            snapHoles = bbSnap.holes;
                        }
                    }
                } else if (dragState && dragState.type === 'moveComp' && dragState.snapHoles) {
                    snapHoles = dragState.snapHoles;
                }
                renderer.render(currentDoc, evalData, {
                    selected,
                    wireStartPin,
                    hoverPinKey,
                    hoverCompId,
                    hoverWireId,
                    hoverWireNetId,
                    activeWireColor,
                    cursorWorld,
                    ghostComp,
                    snapHoles
                });
            });
        }

        // Smooth animation loop for DC Motor rotor, Piezo Buzzer waves, live wire pulses & real-time RC/RL/NE555 transients!
        let lastAnimTs = performance.now();
        let lastTransientHudTs = 0;
        const hasTransientParts = doc => Boolean(doc && Array.isArray(doc.components) && doc.components.some(
            c => c.kind === 'capacitor' || c.kind === 'capacitor_elec' || c.kind === 'inductor' || c.kind === 'ic555' || c.kind === 'scope_mini' || c.kind === 'func_gen'
                || (c.kind === 'ic' && (c.model === '74121' || c.model === '74123') && (c.state?.pulseRemainingS || 0) > 0)
        ));
        let stopwatchRunning = false;
        let stopwatchElapsedS = 0;
        const swReadout = $('icStopwatchReadout');
        const swToggleBtn = $('icStopwatchToggleBtn');
        const swResetBtn = $('icStopwatchResetBtn');
        const renderStopwatch = () => {
            if (swReadout) swReadout.textContent = `${stopwatchElapsedS.toFixed(1)} s`;
            if (swToggleBtn) {
                swToggleBtn.textContent = stopwatchRunning ? '⏸' : '▶';
                swToggleBtn.setAttribute('aria-pressed', String(stopwatchRunning));
            }
        };
        if (swToggleBtn) {
            swToggleBtn.addEventListener('click', () => {
                stopwatchRunning = !stopwatchRunning;
                renderStopwatch();
            });
        }
        if (swResetBtn) {
            swResetBtn.addEventListener('click', () => {
                stopwatchRunning = false;
                stopwatchElapsedS = 0;
                renderStopwatch();
            });
        }
        function animTick(ts) {
            const dt = Math.min(0.04, Math.max(0.001, (ts - lastAnimTs) / 1000));
            lastAnimTs = ts;
            let needsDraw = false;
            if (!icMain || !icMain.hidden) {
                renderer.animTimeSec += dt;
                if (stopwatchRunning && !document.hidden) {
                    stopwatchElapsedS += dt;
                    if (swReadout) swReadout.textContent = `${stopwatchElapsedS.toFixed(1)} s`;
                }
                const isDraggingPart = Boolean(dragState && dragState.moved);
                if (hasTransientParts(currentDoc) && !isDraggingPart && !document.hidden) {
                    // Adaptive substepping: sharper threshold crossings for NE555/Schmitt RC circuits + AC function generator sampling
                    const has555 = currentDoc.components.some(c => c.kind === 'ic555');
                    const maxFgFreq = currentDoc.components.reduce((m, c) => (c.kind === 'func_gen' && c.enabled !== false) ? Math.max(m, Number(c.frequency) || 50) : m, 0);
                    let nSteps = maxFgFreq > 0 ? 16 : 2;
                    if (has555) {
                        let minCapF = Infinity, minResOhms = Infinity;
                        for (const c of currentDoc.components) {
                            if (c.kind === 'capacitor' || c.kind === 'capacitor_elec') {
                                const cf = Number(c.farads) || (c.kind === 'capacitor_elec' ? 100e-6 : 100e-9);
                                if (cf > 0 && cf < minCapF) minCapF = cf;
                            } else if (c.kind === 'resistor') {
                                const ro = Number(c.ohms) || 1000;
                                if (ro >= 100 && ro < minResOhms) minResOhms = ro;
                            }
                        }
                        if (window.SimCore && window.SimCore.NE555Core && Number.isFinite(minCapF) && Number.isFinite(minResOhms)) {
                            nSteps = Math.max(nSteps, 8, window.SimCore.NE555Core.recommendedSubsteps(dt, minResOhms, minCapF, 24));
                        } else {
                            nSteps = Math.max(nSteps, 8);
                        }
                    }
                    // For high-kHz AC function generators, step a representative cycle window so RMS meters & scope read smoothly without aliasing
                    const effSpan = maxFgFreq > 200 ? Math.min(dt, 2 / maxFgFreq) : dt;
                    const subDt = effSpan / nSteps;
                    try {
                        for (let si = 0; si < nSteps; si++) {
                            const rec = maxFgFreq > 0 ? true : (si === nSteps - 1);
                            evalData = evaluateICBench(currentDoc, { dt: subDt, recordWave: rec, waveDt: maxFgFreq > 0 ? subDt : dt });
                        }
                    } catch (err) {
                        console.warn('Electronics bench transient step recovered:', err);
                    }
                    updateBuzzerAudio();
                    if (ts - lastTransientHudTs > 140) {
                        lastTransientHudTs = ts;
                        syncFooter();
                        // Gently update live inspector text without rebuilding active sliders
                        if (selected && selected.kind === 'comp') {
                            const selComp = currentDoc.components.find(c => c.id === selected.id);
                            if (selComp && (selComp.kind === 'capacitor' || selComp.kind === 'capacitor_elec' || selComp.kind === 'inductor' || selComp.kind === 'ic555' || selComp.kind === 'opamp' || selComp.kind === 'multimeter' || selComp.kind === 'scope_mini' || selComp.kind === 'func_gen')) {
                                const liveMeta = $('icInspectorMeta');
                                if (liveMeta && selComp.kind === 'ic555') {
                                    const st5 = evalData.ic555States?.get(selComp.id);
                                    if (st5) {
                                        const fTxt = st5.freqHz > 0.05 ? ` · f ≈ ${st5.freqHz >= 10 ? st5.freqHz.toFixed(0) : st5.freqHz.toFixed(2)} Hz (${Math.round(st5.dutyPct)}% duty)` : '';
                                        liveMeta.textContent = `Pin 3 OUT: ${st5.q ? 'HIGH' : 'LOW'} (${st5.vOut.toFixed(2)}V) · Pin 6 THRES: ${st5.vThres.toFixed(2)}V · Supply: ${st5.supplyV.toFixed(2)}V${fTxt}.`;
                                    }
                                } else if (liveMeta && (selComp.kind === 'capacitor' || selComp.kind === 'capacitor_elec')) {
                                    const stC = evalData.capStates?.get(selComp.id);
                                    if (stC) liveMeta.textContent = `Live Voltage: ${stC.voltage.toFixed(2)} V · Current: ${stC.currentMa.toFixed(2)} mA · Stored Energy: ${stC.energyMj.toFixed(3)} mJ.`;
                                } else if (liveMeta && selComp.kind === 'inductor') {
                                    const stL = evalData.indStates?.get(selComp.id);
                                    if (stL) liveMeta.textContent = `Live Current: ${stL.currentMa.toFixed(2)} mA · Voltage: ${stL.voltage.toFixed(2)} V · Magnetic Energy: ${stL.energyMj.toFixed(3)} mJ.`;
                                } else if (liveMeta && selComp.kind === 'multimeter') {
                                    const mst = evalData.meterStates?.get(selComp.id);
                                    if (mst) liveMeta.textContent = `Live Reading: ${mst.display} · Modes: V⎓ / V~ (RMS) / mA⎓ / mA~ (RMS) / Ω.`;
                                } else if (liveMeta && selComp.kind === 'scope_mini') {
                                    const sst = evalData.scopeStates?.get(selComp.id);
                                    if (sst) liveMeta.textContent = `Live CH1: ${sst.voltage.toFixed(2)} V · Vpp: ${sst.vpp.toFixed(2)} V (${sst.vMin.toFixed(2)}V .. ${sst.vMax.toFixed(2)}V) · Scale: ${sst.vDiv.toFixed(1)} V/div.`;
                                } else if (liveMeta && selComp.kind === 'func_gen') {
                                    const fst = evalData.funcGenStates?.get(selComp.id);
                                    if (fst) liveMeta.textContent = `${fst.waveform.toUpperCase()} · ${fst.vpp.toFixed(1)} Vpp (${fst.vRms.toFixed(2)} Vrms) @ ${fst.frequency >= 1000 ? (fst.frequency / 1000).toFixed(2) + ' kHz' : fst.frequency.toFixed(1) + ' Hz'} · v(t) = ${fst.vInst.toFixed(2)} V.`;
                                }
                            }
                        }
                    }
                    needsDraw = true;
                }
                if (evalData && evalData.vibMotorStates) {
                    for (const c of currentDoc.components) {
                        if (c.kind === 'vib_motor') {
                            const vst = evalData.vibMotorStates.get(c.id);
                            if (vst && vst.vibrating) {
                                c._vibPhase = ((c._vibPhase || 0) + dt * 28) % (Math.PI * 200);
                                needsDraw = true;
                            }
                        }
                    }
                }
                if (evalData && evalData.motorStates) {
                    for (const [mid, mst] of evalData.motorStates.entries()) {
                        if (mst.spinning && mst.rpm > 1) {
                            const radPerSec = (mst.rpm / 60) * Math.PI * 2 * 0.14; // visually crisp rotor speed
                            const dir = mst.direction === 'CCW' ? -1 : 1;
                            const prev = renderer.motorAngles.get(mid) || 0;
                            renderer.motorAngles.set(mid, (prev + dir * radPerSec * dt) % (Math.PI * 2));
                            needsDraw = true;
                        }
                    }
                }
                if (evalData && evalData.buzzerStates) {
                    for (const bst of evalData.buzzerStates.values()) {
                        if (bst.sounding) { needsDraw = true; break; }
                    }
                }
                if (renderer.showFlow && evalData && evalData.wireCurrents) {
                    for (const wc of evalData.wireCurrents.values()) {
                        if (wc.currentMa >= 0.15) { needsDraw = true; break; }
                    }
                }
            }
            if (needsDraw) scheduleRender();
            requestAnimationFrame(animTick);
        }
        requestAnimationFrame(animTick);

        function setHint(msg, isWarn = false) {
            const el = $('icToolHint');
            if (!el) return;
            el.textContent = msg;
            el.title = msg;
            el.style.color = isWarn ? '#f6b944' : '#96a5ba';
        }

        function autoConnectDroppedComponent(doc, compId) {
            const comp = doc.components.find(c => c.id === compId);
            if (!comp || comp.kind === 'breadboard') return;
            // Never auto-generate invisible point-to-point wires if this component is plugged into a breadboard!
            // Breadboard strips already handle electrical continuity cleanly without hidden ghost wires.
            const solverMod = getSolverMod();
            const boards = doc.components.filter(c => c.kind === 'breadboard');
            const bbHoleCoords = new Set();
            if (solverMod && typeof solverMod.getBreadboardHoles === 'function') {
                for (const bb of boards) {
                    for (const h of solverMod.getBreadboardHoles(bb)) {
                        bbHoleCoords.add(`${Math.round(h.x)},${Math.round(h.y)}`);
                    }
                }
            }
            const myPins = getComponentPins(comp);
            if (myPins.some(mp => bbHoleCoords.has(`${Math.round(mp.x)},${Math.round(mp.y)}`))) {
                return;
            }
            const all = allICPins(doc);
            for (const mp of myPins) {
                if (mp.isBreadboardHole) continue;
                for (const op of all.values()) {
                    if (op.compId === compId || op.isBreadboardHole) continue;
                    if (bbHoleCoords.has(`${Math.round(op.x)},${Math.round(op.y)}`)) continue;
                    if (Math.hypot(mp.x - op.x, mp.y - op.y) <= 6) {
                        connectICWire(doc, mp.key, op.key);
                    }
                }
            }
        }

        function commitDoc(nextDoc) {
            undoStack.push(cloneICDoc(currentDoc));
            if (undoStack.length > 60) undoStack.shift();
            redoStack.length = 0;
            repairDuplicateWireIds(nextDoc);
            currentDoc = nextDoc;
            syncNextUidFromDoc(currentDoc);
            recompute();
        }

        function recompute(opts = {}) {
            // Preserve capacitor/inductor/NE555 transient state across clicks & edits instead of jumping to dt=0 DC open-circuit!
            const simOpts = hasTransientParts(currentDoc) ? { dt: 0.0005, recordWave: false } : undefined;
            evalData = evaluateICBench(currentDoc, simOpts);
            $('icUndoBtn').disabled = undoStack.length === 0;
            $('icRedoBtn').disabled = redoStack.length === 0;
            if ($('icAutoPowerToggle')) $('icAutoPowerToggle').checked = Boolean(currentDoc.autoPower);
            const rotBtn = $('icRotatePlacementBtn');
            if (rotBtn) rotBtn.hidden = !isPlacementTool(tool);
            updateBuzzerAudio();
            if (!opts.skipInspectorRebuild) {
                syncInspector();
            }
            syncSidebarSummary();
            syncFooter();
            scheduleRender();
        }

        function setTool(nextTool) {
            tool = nextTool;
            wireStartPin = null;
            document.querySelectorAll('#icToolsNav button[data-ic-tool]').forEach(btn => {
                btn.setAttribute('aria-pressed', String(btn.dataset.icTool === tool));
            });
            const rotBtn = $('icRotatePlacementBtn');
            if (rotBtn) rotBtn.hidden = !isPlacementTool(tool);
            if (IC_CATALOG[tool]) {
                const sp = IC_CATALOG[tool];
                setHint(`Click on the bench to place IC ${tool} (${sp.partNumber} · ${sp.pinCount || 14}-Pin DIP · Safe 4.0–5.5V · Pin ${sp.vccPin || 14}=VCC, Pin ${sp.gndPin || 7}=GND).`);
            } else if (tool === 'breadboard') {
                setHint('Click on the bench to place a Half-Size Breadboard (30 columns + power rails). Drag ICs, LEDs & resistors right onto holes to plug them in!');
            } else if (tool === 'breadboard_mini') {
                setHint('Click on the bench to place a Mini Breadboard (17 columns). Drag parts onto holes for automatic strip continuity.');
            } else if (tool === 'battery') {
                setHint('Click on the bench to place a 1.5V–6.0V AA Battery Holder (1–4 AA cells, customizable in Inspector).');
            } else if (tool === 'battery9v') {
                setHint('Click on the bench to place a 9V PP3 Battery. Watch out: 9V will overload bare LEDs or 74xx ICs without protection!');
            } else if (tool === 'psu') {
                setHint('Click on the bench to place an Adjustable 0–12V Regulated Bench Power Supply.');
            } else if (tool === 'potentiometer') {
                setHint('Click on the bench to place a Rotary Potentiometer (3-terminal variable voltage divider).');
            } else if (tool === 'pushbutton') {
                setHint('Click on the bench to place a 4-Pin Tactile Push Button (press & hold, or switch to Latch mode in Inspector).');
            } else if (tool === 'spdt') {
                setHint('Click on the bench to place a 3-Terminal SPDT Slide Switch (click to route Common between Left & Right throws).');
            } else if (tool === 'motor') {
                setHint('Click on the bench to place a 2D DC Motor. Select it to view live RPM, direction & current telemetry!');
            } else if (tool === 'buzzer') {
                setHint('Click on the bench to place a Piezo Buzzer (enable Sound in the top bar to hear real audio tone).');
            } else if (tool === 'rgb_led') {
                setHint('Click on the bench to place a 4-Leg Common-Cathode RGB LED (R, GND, G, B).');
            } else if (tool === 'npn') {
                setHint('Click on the bench to place a 2N2222 NPN TO-92 Transistor (Emitter, Base, Collector).');
            } else if (tool === 'multimeter') {
                setHint('Click on the bench to place a Handheld Digital Multimeter (click its dial to cycle V / mA / Ω).');
            } else if (tool === 'switch') {
                setHint('Click on the bench to place a Toggle Switch (Press R to rotate). Click any placed switch to flip it ON/OFF.');
            } else if (tool === 'dip4') {
                setHint('Click on the bench to place a 4-Channel DIP Switch Bank (B0–B3). Click individual rockers on the bank to toggle bits.');
            } else if (tool === 'probe') {
                setHint('Click on the bench to place a Digital Logic Probe (HI / LO / Hi-Z / SHORT).');
            } else if (tool === 'resistor') {
                setHint('Click on the bench to place a Variable Axial 4-Band Resistor (edit Ω value live in Inspector!).');
            } else if (tool === 'lamp') {
                setHint('Click on the bench to place a 2-Leg 5mm LED (use a series resistor to prevent overcurrent damage!).');
            } else if (tool === 'seg7_10') {
                setHint('Click on the bench to place a real 10-Pin Common-Cathode 7-Segment Display (g,f,COM,a,b top · e,d,COM,c,dp bottom — plugs directly across breadboard trough!).');
            } else if (tool === 'diode') {
                setHint('Click on the bench to place a 1N4007 Rectifier Diode (0.7V forward drop; silver band = Cathode).');
            } else if (tool === 'zener') {
                setHint('Click on the bench to place a Zener Voltage Regulator Diode (reverse-bias cathode to regulate at Vz!).');
            } else if (tool === 'fuse') {
                setHint('Click on the bench to place a Glass Cartridge Fuse (trips open above rated current; click a blown fuse to replace).');
            } else if (tool === 'capacitor') {
                setHint('Click on the bench to place a Non-Polarized Ceramic Disc Capacitor (real-time RC charging & discharging!).');
            } else if (tool === 'capacitor_elec') {
                setHint('Click on the bench to place a Polarized Electrolytic Capacitor (+ left, − stripe right; watch polarity!).');
            } else if (tool === 'inductor') {
                setHint('Click on the bench to place a Wirewound Inductor Coil (real-time RL current response & magnetic energy!).');
            } else if (tool === 'pnp') {
                setHint('Click on the bench to place a 2N3906 PNP TO-92 Transistor (conducts Emitter → Collector when Base is pulled 0.7V below Emitter).');
            } else if (tool === 'nmos') {
                setHint('Click on the bench to place an IRF540N N-Channel MOSFET (G-D-S; voltage-controlled switch turning ON above Vth).');
            } else if (tool === 'reg7805') {
                setHint('Click on the bench to place an L7805CV +5V Voltage Regulator (IN-GND-OUT; safely steps 9V down to 5.0V for 74xx ICs!).');
            } else if (tool === 'relay') {
                setHint('Click on the bench to place a 5V SPDT Sugar-Cube Relay (straddles breadboard trough; isolated coil switches COM between NC & NO).');
            } else if (tool === 'ldr') {
                setHint('Click on the bench to place a Photoresistor / LDR (select it to smoothly adjust Ambient Light from Dark to Bright!).');
            } else if (tool === 'thermistor') {
                setHint('Click on the bench to place an NTC 10kΩ Thermistor (select it to smoothly adjust Temperature from −10°C to 100°C!).');
            } else if (tool === 'bulb') {
                setHint('Click on the bench to place an Incandescent Light Bulb (warm filament glow proportional to real power; max 12V).');
            } else if (tool === 'ic555') {
                setHint('Click on the bench to place an NE555P 8-Pin Timer IC (straddles breadboard trough; wire RC network for live LED blinkers!).');
            } else if (tool === 'opamp') {
                setHint('Click on the bench to place an LM741 8-Pin Op-Amp IC (straddles breadboard trough; build comparators, followers & amplifiers!).');
            } else if (tool === 'coin3v') {
                setHint('Click on the bench to place a CR2032 3V Lithium Coin Cell (15Ω internal resistance — safely powers LEDs!).');
            } else if (tool === 'reg33') {
                setHint('Click on the bench to place an LD33V +3.3V LDO Voltage Regulator (IN-GND-OUT; steps 5V/9V down to 3.30V!).');
            } else if (tool === 'schottky') {
                setHint('Click on the bench to place a 1N5819 Schottky Barrier Diode (ultra-low 0.30V forward voltage drop; gold band = Cathode).');
            } else if (tool === 'pmos') {
                setHint('Click on the bench to place an IRF9540N P-Channel MOSFET (G-D-S; high-side switch conducting when Gate is pulled below Source).');
            } else if (tool === 'optocoupler') {
                setHint('Click on the bench to place a PC817 4-Pin Optical Isolator (straddles breadboard trough; galvanically isolates input LED from output transistor!).');
            } else if (tool === 'dip4_bb') {
                setHint('Click on the bench to place a Passive 4-Way Breadboard DIP Switch (straddles center trough; click any of the 4 rockers to toggle ON/OFF!).');
            } else if (tool === 'tilt') {
                setHint('Click on the bench to place an SW-520D Tilt Ball Switch (click it on the bench to tilt OPEN ↔ upright CLOSED!).');
            } else if (tool === 'pir') {
                setHint('Click on the bench to place an HC-SR501 PIR Motion Sensor (power 5–12V; click the white Fresnel dome to trigger 3.3V motion output!).');
            } else if (tool === 'tmp36') {
                setHint('Click on the bench to place a TMP36 Analog Temperature Sensor (outputs exact 0.50V + 10mV/°C; 0.75V at 25°C!).');
            } else if (tool === 'led_bar') {
                setHint('Click on the bench to place an 8-LED Bar Graph (4 Green, 2 Amber, 2 Red — DIP-16 straddling the breadboard trough!).');
            } else if (tool === 'vib_motor') {
                setHint('Click on the bench to place a 3V Coin ERM Vibration Motor (energize with 1.5V–5V to vibrate!).');
            } else if (tool === 'servo') {
                setHint('Click on the bench to place an SG90 Micro Servo Motor (power +5V & drive SIG 0–5V to rotate the horn 0°–180°!).');
            } else if (tool === 'l293d') {
                setHint('Click on the bench to place an L293D Dual H-Bridge Motor Driver (DIP-16 straddling trough; drive & reverse DC motors!).');
            } else if (tool === 'scope_mini') {
                setHint('Click on the bench to place a Mini Bench Oscilloscope (connect CH1 & GND to watch live scrolling waveforms!).');
            } else if (tool === 'func_gen') {
                setHint('Click on the bench to place a DDS AC Function Generator (Sine / Square / Triangle · 0.5 Hz–20 kHz · 0.5–24 Vpp).');
            } else if (tool === 'curr_src') {
                setHint('Click on the bench to place a Bench DC Constant Current Source (0.5–500 mA · ideal for Norton equivalent circuits).');
            } else if (tool === 'wire') {
                setHint('Pick a jumper wire color above, then drag from any pin or breadboard hole to another to connect. Click Tidy Wires anytime!');
            } else {
                setHint('Drag parts onto breadboard holes to plug in · Click switches/buttons/DMM to operate · Drag from any pin to wire · Press R to rotate.');
            }
            scheduleRender();
        }

        // Populate Presets dropdown with grouped 2D Hardware & 74xx IC sections
        const presetSelect = $('icExampleSelect');
        if (presetSelect) {
            const allPresets = { ...BENCH_2D_PRESETS, ...IC_PRESETS };
            const grp2d = document.createElement('optgroup');
            grp2d.label = '⚡ 2D Hardware & Breadboard Demos';
            for (const [id, p] of Object.entries(BENCH_2D_PRESETS)) {
                const opt = document.createElement('option');
                opt.value = id;
                opt.textContent = p.title;
                grp2d.appendChild(opt);
            }
            const grpIc = document.createElement('optgroup');
            grpIc.label = '🔲 74xx Digital IC Presets';
            for (const [id, p] of Object.entries(IC_PRESETS)) {
                const opt = document.createElement('option');
                opt.value = id;
                opt.textContent = p.title;
                grpIc.appendChild(opt);
            }
            presetSelect.append(grp2d, grpIc);
            presetSelect.addEventListener('change', () => {
                const id = presetSelect.value;
                if (!id || !allPresets[id]) return;
                commitDoc(allPresets[id].build());
                selected = null;
                wireStartPin = null;
                renderer.fit(currentDoc);
                recompute();
                setHint(allPresets[id].description);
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
            setHint('Workbench cleared. Drag or click any hardware component from the left gallery to start building.');
        });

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

        $('icSoundToggle')?.addEventListener('change', e => {
            soundEnabled = e.target.checked;
            updateBuzzerAudio();
        });

        $('icFlowToggle')?.addEventListener('change', e => {
            renderer.showFlow = e.target.checked;
            scheduleRender();
        });

        // Wire color swatch bar
        function syncWireSwatchUI() {
            document.querySelectorAll('#icWireColorBar button[data-wire-color]').forEach(btn => {
                btn.classList.toggle('is-active', btn.dataset.wireColor === activeWireColor);
            });
        }
        document.querySelectorAll('#icWireColorBar button[data-wire-color]').forEach(btn => {
            btn.addEventListener('click', () => {
                activeWireColor = btn.dataset.wireColor || 'auto';
                syncWireSwatchUI();
                if (selected && selected.kind === 'wire') {
                    const next = cloneICDoc(currentDoc);
                    const w = next.wires.find(x => x.id === selected.id);
                    if (w) {
                        if (activeWireColor === 'auto') delete w.color;
                        else w.color = activeWireColor;
                        commitDoc(next);
                    }
                }
            });
        });
        syncWireSwatchUI();

        // One-click Tidy Wires
        $('icTidyWiresBtn')?.addEventListener('click', () => {
            if (!currentDoc.wires.length) return;
            const next = cloneICDoc(currentDoc);
            tidyAllWires(next);
            commitDoc(next);
            setHint('✨ All jumper wires neatly routed into separated non-overlapping channels!');
        });

        // 3-Mode Save/Export + Open + Drag-and-Drop (JSON + 2D Bench PNG + IEEE B&W Schematic PNG)
        const io = root.ElectricsimIO;
        const expMod = getExportMod();

        const validateDocErrors = docObj => {
            if (!expMod || typeof expMod.validateElectronicsDoc !== 'function') {
                return (docObj && Array.isArray(docObj.components) && Array.isArray(docObj.wires)) ? [] : ['Invalid Electronics Lab document'];
            }
            const res = expMod.validateElectronicsDoc(docObj);
            if (Array.isArray(res)) return res;
            return res && res.ok ? [] : [res?.error || 'Invalid Electronics Lab document'];
        };

        function applyLoadedElectronicsDoc(docObj, meta = {}) {
            const loaded = cloneICDoc(docObj);
            for (const c of (loaded.components || [])) {
                if (c.kind === 'pushbutton' && !c.latched) c.pressed = false;
                if (c.kind === 'clock' && c.running === undefined) c.running = true;
            }
            syncNextUidFromDoc(loaded);
            commitDoc(loaded);
            selected = null;
            wireStartPin = null;
            if (presetSelect) presetSelect.value = '';
            renderer.fit(currentDoc);
            recompute();
            const srcLabel = meta.sourceKind === 'png' ? 'PNG Image' : 'JSON';
            const fname = meta.sourceFilename || 'circuit';
            setHint(`✓ Loaded "${fname}" (${srcLabel}) — ${loaded.components.length} components, ${loaded.wires.length} wires.`);
        }

        async function loadElectronicsFile(file) {
            if (!file || !io) return;
            const res = await io.readImportedFile(file, 'electronics', validateDocErrors);
            if (!res.ok) {
                setHint(`⚠ ${res.error || 'Could not load file.'}`, true);
                return;
            }
            applyLoadedElectronicsDoc(res.doc, res.meta);
        }

        $('icSaveJsonBtn')?.addEventListener('click', () => {
            if (!io) return;
            const fname = io.downloadSavedJson('electronics', currentDoc);
            setHint(`💾 Saved ${fname} — drag & drop it back onto the Electronics Lab anytime to reload!`);
        });

        $('icExportBenchPngBtn')?.addEventListener('click', async () => {
            if (!io || !expMod) return;
            try {
                const benchCanvas = expMod.renderBenchPictureCanvas(currentDoc, evalData, renderer, {
                    getComponentBounds,
                    allICPins,
                    computeICWireGeometry
                });
                if (!benchCanvas) {
                    setHint('⚠ Place at least one component before exporting Bench PNG.', true);
                    return;
                }
                const fname = await io.downloadBWImage(benchCanvas, 'electronics', currentDoc, `electricsim-bench-2d-${io.formatTimestamp()}`);
                setHint(`📷 Exported 2D Bench PNG (${fname}) — drag & drop this PNG back into Electronics Lab to edit!`);
            } catch (err) {
                setHint(`⚠ Bench PNG export failed: ${err?.message || err}`, true);
            }
        });

        $('icExportSchematicPngBtn')?.addEventListener('click', async () => {
            if (!io || !expMod) return;
            try {
                const schCanvas = expMod.renderTrueSchematicCanvas(currentDoc, evalData, {
                    IC_CATALOG,
                    getComponentBounds,
                    getComponentPins,
                    getDipPinLocal,
                    allICPins,
                    computeICWireGeometry,
                    getBreadboardSpec: getSolverMod()?.getBreadboardSpec,
                    formatOhms: getSolverMod()?.formatOhms
                });
                if (!schCanvas) {
                    setHint('⚠ Place at least one component before exporting Schematic PNG.', true);
                    return;
                }
                const fname = await io.downloadBWImage(schCanvas, 'electronics', currentDoc, `electricsim-schematic-bw-${io.formatTimestamp()}`);
                setHint(`📐 Exported IEEE B&W Schematic (${fname}) — drag & drop this PNG back into Electronics Lab to edit!`);
            } catch (err) {
                setHint(`⚠ Schematic PNG export failed: ${err?.message || err}`, true);
            }
        });

        $('icOpenBtn')?.addEventListener('click', () => {
            $('icOpenFileInput')?.click();
        });

        $('icOpenFileInput')?.addEventListener('change', e => {
            const file = e.target.files?.[0];
            if (file) loadElectronicsFile(file);
            e.target.value = '';
        });

        if (io && typeof io.attachDropZone === 'function') {
            io.attachDropZone({
                expectedLab: 'electronics',
                labTitle: 'Electronics Lab',
                validateFn: validateDocErrors,
                onLoad: (docObj, meta) => {
                    if (icMain && icMain.hidden) return;
                    applyLoadedElectronicsDoc(docObj, meta);
                },
                onError: msg => setHint(`⚠ ${msg}`, true)
            });
        }

        // Zoom controls
        const zoomBy = factor => {
            const nextZoom = Math.max(0.22, Math.min(2.2, renderer.view.zoom * factor));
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

        // Render pure-white technical IEEE schematic diagrams seamlessly inside each component card!
        function renderPaletteThumbnails() {
            const hw = getHardwareMod();
            const thumbs = document.querySelectorAll('#icToolsNav canvas.ic-part-thumb[data-thumb-kind]');
            if (!thumbs.length) return;
            for (const c of thumbs) {
                const kind = c.dataset.thumbKind;
                if (hw && typeof hw.drawIEEESymbolPreview === 'function') {
                    hw.drawIEEESymbolPreview(c, kind);
                }
            }
        }
        renderPaletteThumbnails();

        // Live Component Palette Search + Category Filter Pills
        const paletteSearch = $('icPaletteSearch');
        const categoryBar = $('icCategoryBar');
        let activePaletteCat = 'all';

        function applyPaletteFilter() {
            const q = (paletteSearch?.value || '').trim().toLowerCase();
            document.querySelectorAll('#icToolsNav .palette-section').forEach(sec => {
                if (sec.dataset.keepVisible === 'true') return;
                const secCat = sec.dataset.cat || 'other';
                const catMatches = Boolean(q) || activePaletteCat === 'all' || secCat === activePaletteCat;
                let visibleCount = 0;
                sec.querySelectorAll('button[data-ic-tool]').forEach(btn => {
                    const hay = `${btn.textContent} ${btn.title || ''} ${btn.dataset.icTool || ''} ${btn.dataset.keywords || ''}`.toLowerCase();
                    const match = catMatches && (!q || hay.includes(q));
                    btn.hidden = !match;
                    if (match) visibleCount++;
                });
                sec.hidden = visibleCount === 0;
                if (visibleCount > 0 && (q || activePaletteCat !== 'all') && sec.tagName === 'DETAILS') {
                    sec.open = true;
                }
            });
        }

        if (paletteSearch) {
            paletteSearch.addEventListener('input', applyPaletteFilter);
        }
        if (categoryBar) {
            categoryBar.querySelectorAll('button[data-cat]').forEach(btn => {
                btn.addEventListener('click', () => {
                    activePaletteCat = btn.dataset.cat || 'all';
                    categoryBar.querySelectorAll('button[data-cat]').forEach(b => {
                        b.classList.toggle('is-active', b === btn);
                        b.setAttribute('aria-pressed', String(b === btn));
                    });
                    if (paletteSearch && paletteSearch.value) paletteSearch.value = '';
                    applyPaletteFilter();
                    renderPaletteThumbnails();
                });
            });
        }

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
                if (snap) {
                    const bbSnap = snapCompToBreadboard(next, comp);
                    if (bbSnap) comp.position = { x: bbSnap.x, y: bbSnap.y };
                }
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

        $('icToggleSelectedBtn')?.addEventListener('click', () => {
            if (!selected || selected.kind !== 'comp') return;
            const next = cloneICDoc(currentDoc);
            const comp = next.components.find(c => c.id === selected.id);
            if (!comp) return;
            if (comp.kind === 'switch') {
                comp.closed = !comp.closed;
                commitDoc(next);
            } else if (comp.kind === 'spdt') {
                comp.positionThrow = comp.positionThrow === 'right' ? 'left' : 'right';
                commitDoc(next);
            } else if (comp.kind === 'pushbutton') {
                comp.pressed = !comp.pressed;
                commitDoc(next);
            } else if (comp.kind === 'psu' || comp.kind === 'func_gen' || comp.kind === 'curr_src') {
                comp.enabled = !(comp.enabled !== false);
                commitDoc(next);
            } else if (comp.kind === 'multimeter') {
                const modes = ['V', 'V_ac', 'mA', 'mA_ac', 'ohm'];
                comp.mode = modes[(modes.indexOf(comp.mode || 'V') + 1) % modes.length];
                commitDoc(next);
            } else if (comp.kind === 'clock') {
                comp.value = comp.value ? 0 : 1;
                commitDoc(next);
            } else if (comp.kind === 'dip4' || comp.kind === 'dip4_bb') {
                const cur = (((comp.bits?.[0] ? 1 : 0) | (comp.bits?.[1] ? 2 : 0) | (comp.bits?.[2] ? 4 : 0) | (comp.bits?.[3] ? 8 : 0)) + 1) & 0x0f;
                comp.bits = [cur & 1, (cur >> 1) & 1, (cur >> 2) & 1, (cur >> 3) & 1];
                commitDoc(next);
            } else if (comp.kind === 'tilt') {
                comp.tilted = !comp.tilted;
                commitDoc(next);
            } else if (comp.kind === 'pir') {
                comp.motion = !comp.motion;
                commitDoc(next);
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

        function syncInspector() {
            const card = $('icInspectorCard');
            if (!card) return;
            const dynBox = $('icDynamicControls');
            const faultBox = $('icFaultBox');
            if (dynBox) dynBox.replaceChildren();
            if (faultBox) {
                faultBox.hidden = true;
                faultBox.replaceChildren();
            }

            if (!selected) {
                card.hidden = true;
                return;
            }

            const solverMod = getSolverMod();

            function showFaultBanner(msg, severity = 'error') {
                if (!faultBox || !msg) return;
                faultBox.hidden = false;
                faultBox.className = `ic-fault-box is-${severity}`;
                faultBox.textContent = msg;
            }

            if (selected.kind === 'wire') {
                const w = currentDoc.wires.find(x => x.id === selected.id);
                if (!w) {
                    selected = null;
                    card.hidden = true;
                    return;
                }
                card.hidden = false;
                $('icInspectorTitle').textContent = 'Selected Jumper Wire';
                const v = evalData.pinValues.get(w.from);
                const volts = evalData.pinVoltages ? evalData.pinVoltages.get(w.from) : null;
                const vStr = (volts !== null && volts !== undefined && Number.isFinite(volts))
                    ? `${volts.toFixed(2)} V`
                    : (v === 1 ? 'HIGH' : v === 0 ? 'LOW (0V)' : 'OPEN');
                $('icInspectorMeta').textContent = `${w.from} ↔ ${w.to} · Live Net Voltage: ${vStr}. Drag wire segments to route or double-click to reset.`;
                $('icLampColorWrap').hidden = true;
                if ($('icDatasheetLink')) $('icDatasheetLink').hidden = true;
                $('icToggleSelectedBtn').hidden = true;
                $('icPinTableWrap').hidden = true;
                $('icDuplicateBtn').hidden = true;
                if ($('icRotateBtn')) $('icRotateBtn').hidden = true;

                if (dynBox) {
                    const row1 = document.createElement('div');
                    row1.className = 'ic-dyn-row';
                    const lbl = document.createElement('span');
                    lbl.className = 'ic-dyn-label';
                    lbl.textContent = 'Wire Color:';
                    row1.appendChild(lbl);

                    const swWrap = document.createElement('div');
                    swWrap.className = 'ic-wire-swatches';
                    for (const p of WIRE_PALETTE) {
                        const b = document.createElement('button');
                        b.type = 'button';
                        b.className = 'ic-wire-swatch' + ((w.color || 'auto') === p.id ? ' is-active' : '');
                        b.title = p.label;
                        if (p.hex) b.style.background = p.hex;
                        else b.textContent = 'A';
                        b.addEventListener('click', () => {
                            const next = cloneICDoc(currentDoc);
                            const tw = next.wires.find(x => x.id === w.id);
                            if (tw) {
                                if (p.id === 'auto') delete tw.color;
                                else tw.color = p.id;
                                commitDoc(next);
                            }
                        });
                        swWrap.appendChild(b);
                    }
                    row1.appendChild(swWrap);
                    dynBox.appendChild(row1);

                    const row2 = document.createElement('div');
                    row2.className = 'ic-dyn-row';
                    const lbl2 = document.createElement('span');
                    lbl2.className = 'ic-dyn-label';
                    lbl2.textContent = 'Net Tag:';
                    const inp = document.createElement('input');
                    inp.type = 'text';
                    inp.className = 'ic-dyn-input';
                    inp.placeholder = 'e.g. +9V, CLK, MOTOR';
                    inp.value = w.label || '';
                    inp.addEventListener('change', () => {
                        const next = cloneICDoc(currentDoc);
                        const tw = next.wires.find(x => x.id === w.id);
                        if (tw) {
                            tw.label = inp.value.trim().slice(0, 14);
                            commitDoc(next);
                        }
                    });
                    row2.append(lbl2, inp);
                    dynBox.appendChild(row2);
                }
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
            if ($('icRotateBtn')) $('icRotateBtn').hidden = comp.kind === 'breadboard';
            $('icLampColorWrap').hidden = comp.kind !== 'lamp';
            $('icToggleSelectedBtn').hidden = comp.kind !== 'switch' && comp.kind !== 'clock' && comp.kind !== 'dip4' && comp.kind !== 'dip4_bb' && comp.kind !== 'spdt' && comp.kind !== 'pushbutton' && comp.kind !== 'tilt' && comp.kind !== 'pir';
            $('icPinTableWrap').hidden = comp.kind !== 'ic';
            const dsLink = $('icDatasheetLink');
            if (dsLink) {
                const dsApi = root.LogicICDatasheets;
                const dsKey = comp.kind === 'ic' ? comp.model
                    : ['ic555', 'opamp', 'l293d', 'reg7805', 'reg33', 'optocoupler', 'tmp36'].includes(comp.kind) ? comp.kind
                    : null;
                const dsSpec = comp.kind === 'ic' ? IC_CATALOG[comp.model] : null;
                const dsInfo = (dsKey && dsApi && typeof dsApi.getDatasheetInfo === 'function')
                    ? dsApi.getDatasheetInfo(dsKey, dsSpec)
                    : null;
                if (dsInfo) {
                    dsLink.href = dsInfo.url;
                    dsLink.textContent = `📄 Open Datasheet (${dsInfo.part}) ↗`;
                    dsLink.title = `Open ${dsInfo.source} datasheet for ${dsInfo.part} in a new tab`;
                    dsLink.hidden = false;
                } else {
                    dsLink.hidden = true;
                }
            }

            if (comp.kind === 'ic') {
                const spec = IC_CATALOG[comp.model];
                const st = evalData.icStates.get(comp.id);
                const vccPin = spec.vccPin || 14;
                const gndPin = spec.gndPin || 7;
                const pinCount = spec.pinCount || 14;
                $('icInspectorTitle').textContent = `IC ${spec.model} (${spec.partNumber} · ${pinCount}-Pin DIP)`;
                $('icInspectorMeta').textContent = `${spec.description} · Safe VCC: 4.0V–5.5V (Pin ${vccPin}=VCC, Pin ${gndPin}=GND) · Icc ≈ ${spec.iccMa || 8} mA, tpd ≈ ${spec.tpdNs || 10} ns.`;

                const badge = $('icPowerBadge');
                if (st?.corrupted) {
                    badge.textContent = st.reversePower ? '🔥 CORRUPTED (REVERSE)' : `🔥 CORRUPTED (${st.supplyV?.toFixed(1)}V)`;
                    badge.style.color = '#ff5a52';
                    showFaultBanner(st.faultText || 'IC damaged due to supply voltage violation! Lower supply to 4.0–5.5V to recover.', 'error');
                } else if (st?.overVoltageWarn) {
                    badge.textContent = `⚠ OVER-V WARN (${st.supplyV?.toFixed(1)}V)`;
                    badge.style.color = '#f6b944';
                    showFaultBanner(st.faultText || `Supply ${st.supplyV?.toFixed(1)}V exceeds 5.5V spec. Use 3×AA (4.5V) or 5.0V Bench PSU.`, 'warn');
                } else if (st?.powered) {
                    badge.textContent = `✓ POWERED (${(st.supplyV || 5).toFixed(1)}V)`;
                    badge.style.color = '#37e0a1';
                } else if (st?.underVoltage) {
                    badge.textContent = `⚠ LOW V (${st.supplyV?.toFixed(1)}V < 4.0V)`;
                    badge.style.color = '#f6b944';
                    showFaultBanner(`Supply ${st.supplyV?.toFixed(1)}V is below 74xx minimum 4.0V threshold.`, 'warn');
                } else {
                    badge.textContent = `UNPOWERED (Wire ${vccPin} & ${gndPin})`;
                    badge.style.color = '#f6b944';
                }

                const grid = $('icPinoutGrid');
                grid.replaceChildren();
                const pins = getComponentPins(comp);
                for (const p of pins) {
                    const v = evalData.pinValues.get(p.key);
                    const volts = evalData.pinVoltages ? evalData.pinVoltages.get(p.key) : null;
                    const pill = document.createElement('div');
                    pill.className = 'ic-pin-pill'
                        + (v === 1 ? ' is-high' : v === 0 ? ' is-low' : ' is-open')
                        + (p.pinNumber === vccPin ? ' is-vcc' : '')
                        + (p.pinNumber === gndPin ? ' is-gnd' : '');
                    const left = document.createElement('span');
                    const pinLbl = spec.pinLabels && spec.pinLabels[p.pinNumber];
                    left.textContent = pinLbl ? `Pin ${p.pinNumber} (${pinLbl})` : `Pin ${p.pinNumber}`;
                    const right = document.createElement('strong');
                    const vDisp = (volts !== null && volts !== undefined) ? `${volts.toFixed(1)}V` : 'OPEN';
                    right.textContent = p.pinNumber === vccPin
                        ? `VCC (${vDisp})`
                        : p.pinNumber === gndPin
                        ? `GND (${vDisp})`
                        : v === 1
                        ? `1 (${vDisp})`
                        : v === 0
                        ? `0 (${vDisp})`
                        : 'OPEN';
                    pill.append(left, right);
                    grid.appendChild(pill);
                }
            } else if (comp.kind === 'battery') {
                const cells = Math.max(1, Math.min(4, Math.round(comp.cells || (comp.voltage ? comp.voltage / 1.5 : 3))));
                const v = (cells * 1.5).toFixed(1);
                const src = evalData.sourceStates?.get(comp.id);
                $('icInspectorTitle').textContent = `AA Battery Pack (${cells}×AA · ${v}V DC)`;
                $('icInspectorMeta').textContent = `Each AA cell delivers 1.5V (max 4×AA = 6.0V). Current draw: ${(src?.currentMa || 0).toFixed(1)} mA · 3×AA (4.5V) is safe for 74xx ICs; 4×AA (6.0V) triggers IC overvoltage warning.`;
                if (dynBox) {
                    const row = document.createElement('div');
                    row.className = 'ic-dyn-row';
                    const lbl = document.createElement('span');
                    lbl.className = 'ic-dyn-label';
                    lbl.textContent = 'AA Cells:';
                    const btnGroup = document.createElement('div');
                    btnGroup.className = 'ic-chip-group';
                    for (let c = 1; c <= 4; c++) {
                        const b = document.createElement('button');
                        b.type = 'button';
                        b.className = 'ic-dyn-chip' + (c === cells ? ' is-active' : '');
                        b.textContent = `${c}×AA (${(c * 1.5).toFixed(1)}V)`;
                        b.addEventListener('click', () => {
                            const next = cloneICDoc(currentDoc);
                            const tc = next.components.find(x => x.id === comp.id);
                            if (tc) {
                                tc.cells = c;
                                tc.voltage = Math.round(c * 1.5 * 10) / 10;
                                tc.label = `${c}×AA (${tc.voltage.toFixed(1)}V)`;
                                commitDoc(next);
                            }
                        });
                        btnGroup.appendChild(b);
                    }
                    row.append(lbl, btnGroup);
                    dynBox.appendChild(row);
                }
            } else if (comp.kind === 'battery9v') {
                const src = evalData.sourceStates?.get(comp.id);
                $('icInspectorTitle').textContent = '9V PP3 Alkaline Battery (9.0V DC)';
                $('icInspectorMeta').textContent = `Fixed 9.0V supply · Live draw: ${(src?.currentMa || 0).toFixed(1)} mA. Ideal for 9V DC Motors & Buzzers. Warning: Direct 9V will overload bare LEDs (>30mA) and damage 74xx ICs (>6.5V)!`;
            } else if (comp.kind === 'psu') {
                const v = Number(comp.voltage !== undefined ? comp.voltage : 5);
                const on = comp.enabled !== false;
                const src = evalData.sourceStates?.get(comp.id);
                $('icInspectorTitle').textContent = `Bench Power Supply (${on ? `${v.toFixed(1)}V ON` : 'STANDBY OFF'})`;
                $('icInspectorMeta').textContent = `Regulated 0.0–24.0V laboratory supply · Output: ${(src?.currentMa || 0).toFixed(1)} mA (${((src?.currentMa || 0) * v).toFixed(0)} mW).`;
                if (dynBox) {
                    const rowTop = document.createElement('div');
                    rowTop.className = 'ic-dyn-row';
                    const pwrBtn = document.createElement('button');
                    pwrBtn.type = 'button';
                    pwrBtn.className = 'ic-dyn-chip' + (on ? ' is-active' : '');
                    pwrBtn.textContent = on ? '⚡ Output: ON (Click to Turn OFF)' : '⏻ Output: OFF (Click to Turn ON)';
                    pwrBtn.addEventListener('click', () => {
                        const next = cloneICDoc(currentDoc);
                        const tc = next.components.find(x => x.id === comp.id);
                        if (tc) { tc.enabled = !(tc.enabled !== false); commitDoc(next); }
                    });
                    rowTop.appendChild(pwrBtn);
                    dynBox.appendChild(rowTop);

                    const rowSl = document.createElement('div');
                    rowSl.className = 'ic-dyn-row';
                    const lbl = document.createElement('span');
                    lbl.className = 'ic-dyn-label';
                    lbl.textContent = `Voltage: ${v.toFixed(1)} V`;
                    const sl = document.createElement('input');
                    sl.type = 'range';
                    sl.min = '0';
                    sl.max = '24';
                    sl.step = '0.05';
                    sl.value = String(v);
                    sl.className = 'ic-dyn-slider';
                    let preDragDoc = null;
                    sl.addEventListener('pointerdown', e => {
                        e.stopPropagation();
                        preDragDoc = cloneICDoc(currentDoc);
                    });
                    sl.addEventListener('input', () => {
                        const nv = Math.round(parseFloat(sl.value) * 20) / 20;
                        comp.voltage = nv;
                        lbl.textContent = `Voltage: ${nv.toFixed(2)} V`;
                        recompute({ skipInspectorRebuild: true });
                        const liveSrc = evalData.sourceStates?.get(comp.id);
                        const isOn = comp.enabled !== false;
                        $('icInspectorTitle').textContent = `Bench Power Supply (${isOn ? `${nv.toFixed(2)}V ON` : 'STANDBY OFF'})`;
                        $('icInspectorMeta').textContent = `Regulated 0.0–24.0V laboratory supply · Output: ${(liveSrc?.currentMa || 0).toFixed(1)} mA (${((liveSrc?.currentMa || 0) * nv).toFixed(0)} mW).`;
                        presetsRow.querySelectorAll('.ic-dyn-chip').forEach(btn => {
                            const pv = parseFloat(btn.dataset.pv);
                            btn.classList.toggle('is-active', Math.abs(nv - pv) < 0.08);
                        });
                    });
                    sl.addEventListener('change', () => {
                        if (preDragDoc) {
                            undoStack.push(preDragDoc);
                            if (undoStack.length > 60) undoStack.shift();
                            redoStack.length = 0;
                            preDragDoc = null;
                        }
                        recompute();
                    });
                    rowSl.append(lbl, sl);
                    dynBox.appendChild(rowSl);

                    const presetsRow = document.createElement('div');
                    presetsRow.className = 'ic-chip-group';
                    for (const pv of [3.3, 5.0, 9.0, 12.0, 15.0, 20.0, 24.0]) {
                        const b = document.createElement('button');
                        b.type = 'button';
                        b.dataset.pv = String(pv);
                        b.className = 'ic-dyn-chip' + (Math.abs(v - pv) < 0.08 ? ' is-active' : '');
                        b.textContent = `${pv.toFixed(pv % 1 ? 1 : 0)}V`;
                        b.addEventListener('click', () => {
                            const next = cloneICDoc(currentDoc);
                            const tc = next.components.find(x => x.id === comp.id);
                            if (tc) { tc.voltage = pv; tc.enabled = true; commitDoc(next); }
                        });
                        presetsRow.appendChild(b);
                    }
                    dynBox.appendChild(presetsRow);
                }
            } else if (comp.kind === 'func_gen') {
                const on = comp.enabled !== false;
                const waveform = (comp.waveform || 'sine').toLowerCase();
                const vpp = Number(comp.vpp ?? 10);
                const freq = Number(comp.frequency ?? 50);
                const fst = evalData.funcGenStates?.get(comp.id);
                const fTxt = freq >= 1000 ? `${(freq / 1000).toFixed(2)} kHz` : `${freq.toFixed(1)} Hz`;
                $('icInspectorTitle').textContent = `AC Function Generator (${on ? `${waveform.toUpperCase()} · ${fTxt}` : 'STANDBY'})`;
                $('icInspectorMeta').textContent = `50 Ω bench AC source · ${vpp.toFixed(1)} Vpp (${(fst?.vRms || vpp / (2 * Math.SQRT2)).toFixed(2)} Vrms) @ ${fTxt}. Pair with Multimeter V~ / mA~ or Mini Scope!`;
                if (dynBox) {
                    const rowTop = document.createElement('div');
                    rowTop.className = 'ic-chip-group';
                    const pwrBtn = document.createElement('button');
                    pwrBtn.type = 'button';
                    pwrBtn.className = 'ic-dyn-chip' + (on ? ' is-active' : '');
                    pwrBtn.textContent = on ? '⚡ OUT ON' : '⏻ STANDBY';
                    pwrBtn.addEventListener('click', () => {
                        const next = cloneICDoc(currentDoc);
                        const tc = next.components.find(x => x.id === comp.id);
                        if (tc) { tc.enabled = !(tc.enabled !== false); commitDoc(next); }
                    });
                    rowTop.appendChild(pwrBtn);
                    for (const [wf, wLbl] of [['sine', '∿ Sine'], ['square', '⊓ Square'], ['triangle', '△ Triangle']]) {
                        const wb = document.createElement('button');
                        wb.type = 'button';
                        wb.className = 'ic-dyn-chip' + (waveform === wf ? ' is-active' : '');
                        wb.textContent = wLbl;
                        wb.addEventListener('click', () => {
                            const next = cloneICDoc(currentDoc);
                            const tc = next.components.find(x => x.id === comp.id);
                            if (tc) { tc.waveform = wf; commitDoc(next); }
                        });
                        rowTop.appendChild(wb);
                    }
                    dynBox.appendChild(rowTop);

                    const rowV = document.createElement('div');
                    rowV.className = 'ic-dyn-row';
                    const vLbl = document.createElement('span');
                    vLbl.className = 'ic-dyn-label';
                    vLbl.textContent = `Amplitude: ${vpp.toFixed(1)} Vpp`;
                    const vSl = document.createElement('input');
                    vSl.type = 'range'; vSl.min = '0.5'; vSl.max = '24'; vSl.step = '0.5'; vSl.value = String(vpp); vSl.className = 'ic-dyn-slider';
                    vSl.addEventListener('input', () => {
                        const nv = parseFloat(vSl.value);
                        comp.vpp = nv;
                        vLbl.textContent = `Amplitude: ${nv.toFixed(1)} Vpp`;
                        recompute({ skipInspectorRebuild: true });
                    });
                    vSl.addEventListener('change', () => recompute());
                    rowV.append(vLbl, vSl);
                    dynBox.appendChild(rowV);

                    const rowF = document.createElement('div');
                    rowF.className = 'ic-dyn-row';
                    const fLbl = document.createElement('span');
                    fLbl.className = 'ic-dyn-label';
                    fLbl.textContent = `Freq (Hz):`;
                    const fInp = document.createElement('input');
                    fInp.type = 'number'; fInp.min = '0.5'; fInp.max = '20000'; fInp.step = 'any'; fInp.value = String(freq);
                    fInp.style.cssText = 'width:92px;padding:3px 6px;border-radius:6px;border:1px solid #334155;background:#0f172a;color:#e2e8f0;font-family:monospace;';
                    fInp.addEventListener('change', () => {
                        const nf = Math.max(0.5, Math.min(20000, Number(fInp.value) || 50));
                        const next = cloneICDoc(currentDoc);
                        const tc = next.components.find(x => x.id === comp.id);
                        if (tc) { tc.frequency = nf; commitDoc(next); }
                    });
                    rowF.append(fLbl, fInp);
                    dynBox.appendChild(rowF);

                    const fPresets = document.createElement('div');
                    fPresets.className = 'ic-chip-group';
                    for (const [fv, fl] of [[50, '50 Hz'], [100, '100 Hz'], [1000, '1 kHz'], [6400, '6.4 kHz'], [15000, '15 kHz'], [20000, '20 kHz']]) {
                        const fb = document.createElement('button');
                        fb.type = 'button';
                        fb.className = 'ic-dyn-chip' + (Math.abs(freq - fv) < 1 ? ' is-active' : '');
                        fb.textContent = fl;
                        fb.addEventListener('click', () => {
                            const next = cloneICDoc(currentDoc);
                            const tc = next.components.find(x => x.id === comp.id);
                            if (tc) { tc.frequency = fv; commitDoc(next); }
                        });
                        fPresets.appendChild(fb);
                    }
                    dynBox.appendChild(fPresets);
                }
            } else if (comp.kind === 'curr_src') {
                const on = comp.enabled !== false;
                const iMa = Number(comp.currentMa ?? 10);
                const cst = evalData.currSrcStates?.get(comp.id);
                $('icInspectorTitle').textContent = `DC Current Source (${on ? `${iMa.toFixed(1)} mA ON` : 'OFF'})`;
                $('icInspectorMeta').textContent = `Constant DC current source (0.5–500 mA) · V_load = ${(cst?.vTerm || 0).toFixed(2)} V. Ideal for Norton equivalent breadboard benches.`;
                if (dynBox) {
                    const rowTop = document.createElement('div');
                    rowTop.className = 'ic-dyn-row';
                    const pwrBtn = document.createElement('button');
                    pwrBtn.type = 'button';
                    pwrBtn.className = 'ic-dyn-chip' + (on ? ' is-active' : '');
                    pwrBtn.textContent = on ? '⚡ CC Output: ON' : '⏻ CC Output: OFF';
                    pwrBtn.addEventListener('click', () => {
                        const next = cloneICDoc(currentDoc);
                        const tc = next.components.find(x => x.id === comp.id);
                        if (tc) { tc.enabled = !(tc.enabled !== false); commitDoc(next); }
                    });
                    rowTop.appendChild(pwrBtn);
                    dynBox.appendChild(rowTop);

                    const rowI = document.createElement('div');
                    rowI.className = 'ic-dyn-row';
                    const iLbl = document.createElement('span');
                    iLbl.className = 'ic-dyn-label';
                    iLbl.textContent = `Current: ${iMa.toFixed(1)} mA`;
                    const iSl = document.createElement('input');
                    iSl.type = 'range'; iSl.min = '1'; iSl.max = '200'; iSl.step = '1'; iSl.value = String(Math.min(200, iMa)); iSl.className = 'ic-dyn-slider';
                    iSl.addEventListener('input', () => {
                        const ni = parseFloat(iSl.value);
                        comp.currentMa = ni;
                        iLbl.textContent = `Current: ${ni.toFixed(1)} mA`;
                        recompute({ skipInspectorRebuild: true });
                    });
                    iSl.addEventListener('change', () => recompute());
                    rowI.append(iLbl, iSl);
                    dynBox.appendChild(rowI);

                    const iPresets = document.createElement('div');
                    iPresets.className = 'ic-chip-group';
                    for (const iv of [1, 5, 10, 20, 50, 100]) {
                        const ib = document.createElement('button');
                        ib.type = 'button';
                        ib.className = 'ic-dyn-chip' + (Math.abs(iMa - iv) < 0.2 ? ' is-active' : '');
                        ib.textContent = `${iv} mA`;
                        ib.addEventListener('click', () => {
                            const next = cloneICDoc(currentDoc);
                            const tc = next.components.find(x => x.id === comp.id);
                            if (tc) { tc.currentMa = iv; tc.enabled = true; commitDoc(next); }
                        });
                        iPresets.appendChild(ib);
                    }
                    dynBox.appendChild(iPresets);
                }
            } else if (comp.kind === 'resistor') {
                const ohms = comp.ohms || 220;
                const rst = evalData.resistorStates?.get(comp.id);
                const fmt = solverMod ? solverMod.formatOhms(ohms) : `${ohms}Ω`;
                $('icInspectorTitle').textContent = `Variable Resistor (${fmt} · 1/4W)`;
                $('icInspectorMeta').textContent = `Drop: ${(rst?.voltageDrop || 0).toFixed(2)} V · Current: ${(rst?.currentMa || 0).toFixed(1)} mA · Power: ${(rst?.powerMw || 0).toFixed(0)} mW / 250 mW max.`;
                if (rst?.overloaded) {
                    showFaultBanner(rst.faultText || 'Resistor overheating (> 250 mW)! Increase resistance.', 'error');
                }
                if (dynBox) {
                    // Live 4-band EIA color stripe preview
                    if (solverMod) {
                        const bands = solverMod.getResistorBands(ohms);
                        const bandRow = document.createElement('div');
                        bandRow.className = 'ic-res-band-preview';
                        for (const c of bands) {
                            const dot = document.createElement('span');
                            dot.className = 'ic-res-band-dot';
                            dot.style.background = c;
                            bandRow.appendChild(dot);
                        }
                        const txt = document.createElement('small');
                        txt.textContent = `EIA 4-Band · ${fmt} ±5%`;
                        bandRow.appendChild(txt);
                        dynBox.appendChild(bandRow);
                    }

                    // Custom numeric Ω input + unit selector
                    const rowInp = document.createElement('div');
                    rowInp.className = 'ic-dyn-row';
                    let unitMult = 1;
                    let dispVal = ohms;
                    if (ohms >= 1e6) { unitMult = 1e6; dispVal = +(ohms / 1e6).toFixed(2); }
                    else if (ohms >= 1e3) { unitMult = 1e3; dispVal = +(ohms / 1e3).toFixed(2); }

                    const numInp = document.createElement('input');
                    numInp.type = 'number';
                    numInp.min = '1';
                    numInp.max = '9999';
                    numInp.step = 'any';
                    numInp.className = 'ic-dyn-input';
                    numInp.value = String(dispVal);

                    const unitSel = document.createElement('select');
                    unitSel.className = 'ic-dyn-select';
                    [['1', 'Ω'], ['1000', 'kΩ'], ['1000000', 'MΩ']].forEach(([val, txt]) => {
                        const o = document.createElement('option');
                        o.value = val;
                        o.textContent = txt;
                        if (Number(val) === unitMult) o.selected = true;
                        unitSel.appendChild(o);
                    });

                    const applyRes = () => {
                        const vNum = Math.max(1, parseFloat(numInp.value) || 1);
                        const mult = Number(unitSel.value) || 1;
                        const newOhms = Math.min(10e6, Math.max(1, Math.round(vNum * mult)));
                        const next = cloneICDoc(currentDoc);
                        const tc = next.components.find(x => x.id === comp.id);
                        if (tc) {
                            tc.ohms = newOhms;
                            tc.label = solverMod ? solverMod.formatOhms(newOhms) : `${newOhms}Ω`;
                            commitDoc(next);
                        }
                    };
                    numInp.addEventListener('change', applyRes);
                    unitSel.addEventListener('change', applyRes);
                    rowInp.append(numInp, unitSel);
                    dynBox.appendChild(rowInp);

                    // Quick E12 resistance chips
                    const chips = document.createElement('div');
                    chips.className = 'ic-chip-group';
                    for (const val of [100, 220, 330, 470, 1000, 4700, 10000, 100000]) {
                        const b = document.createElement('button');
                        b.type = 'button';
                        b.className = 'ic-dyn-chip' + (ohms === val ? ' is-active' : '');
                        b.textContent = solverMod ? solverMod.formatOhms(val) : `${val}Ω`;
                        b.addEventListener('click', () => {
                            const next = cloneICDoc(currentDoc);
                            const tc = next.components.find(x => x.id === comp.id);
                            if (tc) {
                                tc.ohms = val;
                                tc.label = solverMod ? solverMod.formatOhms(val) : `${val}Ω`;
                                commitDoc(next);
                            }
                        });
                        chips.appendChild(b);
                    }
                    dynBox.appendChild(chips);
                }
            } else if (comp.kind === 'potentiometer') {
                const pst = evalData.potStates?.get(comp.id);
                const wiper = comp.wiper !== undefined ? comp.wiper : 0.5;
                const totalOhms = comp.ohms || 10000;
                const fmt = solverMod ? solverMod.formatOhms(totalOhms) : `${totalOhms}Ω`;
                $('icInspectorTitle').textContent = `Rotary Potentiometer (${fmt} · ${Math.round(wiper * 100)}%)`;
                $('icInspectorMeta').textContent = `Wiper Voltage: ${(pst?.vWiper || 0).toFixed(2)} V · T1–Wiper: ${solverMod ? solverMod.formatOhms(pst?.r1 || 0) : ''} · Wiper–T2: ${solverMod ? solverMod.formatOhms(pst?.r2 || 0) : ''}.`;
                if (dynBox) {
                    const rowSl = document.createElement('div');
                    rowSl.className = 'ic-dyn-row';
                    const lbl = document.createElement('span');
                    lbl.className = 'ic-dyn-label';
                    lbl.textContent = `Knob Position: ${Math.round(wiper * 100)}%`;
                    const sl = document.createElement('input');
                    sl.type = 'range';
                    sl.min = '0';
                    sl.max = '100';
                    sl.step = '0.5';
                    sl.value = String(Math.round(wiper * 1000) / 10);
                    sl.className = 'ic-dyn-slider';
                    let preDragDoc = null;
                    sl.addEventListener('pointerdown', e => {
                        e.stopPropagation();
                        preDragDoc = cloneICDoc(currentDoc);
                    });
                    sl.addEventListener('input', () => {
                        const pct = parseFloat(sl.value);
                        comp.wiper = Math.max(0, Math.min(1, pct / 100));
                        lbl.textContent = `Knob Position: ${Math.round(pct)}%`;
                        recompute({ skipInspectorRebuild: true });
                        const livePst = evalData.potStates?.get(comp.id);
                        $('icInspectorTitle').textContent = `Rotary Potentiometer (${fmt} · ${Math.round(pct)}%)`;
                        $('icInspectorMeta').textContent = `Wiper Voltage: ${(livePst?.vWiper || 0).toFixed(2)} V · T1–Wiper: ${solverMod ? solverMod.formatOhms(livePst?.r1 || 0) : ''} · Wiper–T2: ${solverMod ? solverMod.formatOhms(livePst?.r2 || 0) : ''}.`;
                        pctChips.querySelectorAll('.ic-dyn-chip').forEach(btn => {
                            btn.classList.toggle('is-active', Math.abs(pct - Number(btn.dataset.pct)) < 2);
                        });
                    });
                    sl.addEventListener('change', () => {
                        if (preDragDoc) {
                            undoStack.push(preDragDoc);
                            if (undoStack.length > 60) undoStack.shift();
                            redoStack.length = 0;
                            preDragDoc = null;
                        }
                        recompute();
                    });
                    rowSl.append(lbl, sl);
                    dynBox.appendChild(rowSl);

                    const pctChips = document.createElement('div');
                    pctChips.className = 'ic-chip-group';
                    for (const pVal of [0, 25, 50, 75, 100]) {
                        const b = document.createElement('button');
                        b.type = 'button';
                        b.dataset.pct = String(pVal);
                        b.className = 'ic-dyn-chip' + (Math.abs(Math.round(wiper * 100) - pVal) < 2 ? ' is-active' : '');
                        b.textContent = `${pVal}%`;
                        b.addEventListener('click', () => {
                            const next = cloneICDoc(currentDoc);
                            const tc = next.components.find(x => x.id === comp.id);
                            if (tc) { tc.wiper = pVal / 100; commitDoc(next); }
                        });
                        pctChips.appendChild(b);
                    }
                    dynBox.appendChild(pctChips);

                    const chips = document.createElement('div');
                    chips.className = 'ic-chip-group';
                    for (const val of [100, 1000, 10000, 100000]) {
                        const b = document.createElement('button');
                        b.type = 'button';
                        b.className = 'ic-dyn-chip' + (totalOhms === val ? ' is-active' : '');
                        b.textContent = solverMod ? solverMod.formatOhms(val) : `${val}Ω`;
                        b.addEventListener('click', () => {
                            const next = cloneICDoc(currentDoc);
                            const tc = next.components.find(x => x.id === comp.id);
                            if (tc) { tc.ohms = val; commitDoc(next); }
                        });
                        chips.appendChild(b);
                    }
                    dynBox.appendChild(chips);
                }
            } else if (comp.kind === 'motor') {
                const mst = evalData.motorStates?.get(comp.id) || { rpm: 0, direction: 'IDLE', voltage: 0, currentMa: 0, powerMw: 0 };
                $('icInspectorTitle').textContent = `DC Motor (${mst.rpm} RPM · ${mst.direction})`;
                $('icInspectorMeta').textContent = `Rated ${comp.ratedV || 9}V (Max ${comp.maxRpm || 3600} RPM). Swap +/− polarity to reverse rotation direction (CW ↔ CCW).`;
                if (mst.overloaded) {
                    showFaultBanner(mst.faultText || 'DC Motor over-voltage fault (>12V)! Reduce supply voltage.', 'error');
                }
                if (dynBox) {
                    const cardEl = document.createElement('div');
                    cardEl.className = 'ic-motor-telemetry';
                    cardEl.innerHTML = `
                        <div class="ic-motor-rpm-big">${mst.rpm.toLocaleString()} <span>RPM</span></div>
                        <div class="ic-motor-stats-row">
                            <span>Dir: <strong>${mst.direction}</strong></span>
                            <span>Volt: <strong>${mst.voltage.toFixed(2)} V</strong></span>
                            <span>Draw: <strong>${mst.currentMa.toFixed(0)} mA</strong></span>
                        </div>`;
                    dynBox.appendChild(cardEl);
                }
            } else if (comp.kind === 'pushbutton') {
                $('icInspectorTitle').textContent = `Tactile Push Button (${comp.pressed ? 'PRESSED / CLOSED' : 'RELEASED / OPEN'})`;
                $('icInspectorMeta').textContent = comp.latched
                    ? 'Latched Mode: Click the button cap on the bench (or Space) to toggle CLOSED ↔ OPEN.'
                    : 'Momentary Mode: Press and hold the button cap on the bench to close contacts A1-A2 ↔ B1-B2.';
                $('icToggleSelectedBtn').textContent = comp.pressed ? 'Release Button' : 'Press Button';
                if (dynBox) {
                    const group = document.createElement('div');
                    group.className = 'ic-chip-group';
                    const bMom = document.createElement('button');
                    bMom.type = 'button';
                    bMom.className = 'ic-dyn-chip' + (!comp.latched ? ' is-active' : '');
                    bMom.textContent = 'Momentary (Hold)';
                    bMom.addEventListener('click', () => {
                        const next = cloneICDoc(currentDoc);
                        const tc = next.components.find(x => x.id === comp.id);
                        if (tc) { tc.latched = false; tc.pressed = false; commitDoc(next); }
                    });
                    const bLat = document.createElement('button');
                    bLat.type = 'button';
                    bLat.className = 'ic-dyn-chip' + (comp.latched ? ' is-active' : '');
                    bLat.textContent = 'Latched (Toggle)';
                    bLat.addEventListener('click', () => {
                        const next = cloneICDoc(currentDoc);
                        const tc = next.components.find(x => x.id === comp.id);
                        if (tc) { tc.latched = true; commitDoc(next); }
                    });
                    group.append(bMom, bLat);
                    dynBox.appendChild(group);
                }
            } else if (comp.kind === 'spdt') {
                const isRight = comp.positionThrow === 'right';
                $('icInspectorTitle').textContent = `3-Terminal SPDT Switch (COM → ${isRight ? 'T2 Right' : 'T1 Left'})`;
                $('icInspectorMeta').textContent = 'Single-Pole Double-Throw switch routes center Common (COM) to either Throw 1 (Left) or Throw 2 (Right). Click switch on bench or press Space.';
                $('icToggleSelectedBtn').textContent = isRight ? 'Slide Left (COM → T1)' : 'Slide Right (COM → T2)';
            } else if (comp.kind === 'multimeter') {
                const mst = evalData.meterStates?.get(comp.id) || { mode: comp.mode || 'V', display: '0.00 V' };
                $('icInspectorTitle').textContent = `Digital Multimeter (${mst.display})`;
                $('icInspectorMeta').textContent = 'Connect Red (+) and Black (COM) probes in parallel for DC/AC Volts (V⎓ / V~), in series for DC/AC Current (mA⎓ / mA~), or across unpowered parts for Resistance (Ω).';
                if (dynBox) {
                    const group = document.createElement('div');
                    group.className = 'ic-chip-group';
                    [['V', 'V⎓ (DC V)'], ['V_ac', 'V~ (AC RMS)'], ['mA', 'mA⎓ (DC I)'], ['mA_ac', 'mA~ (AC RMS)'], ['ohm', 'Ω (Ohms)']].forEach(([m, label]) => {
                        const b = document.createElement('button');
                        b.type = 'button';
                        b.className = 'ic-dyn-chip' + ((comp.mode || 'V') === m ? ' is-active' : '');
                        b.textContent = label;
                        b.addEventListener('click', () => {
                            const next = cloneICDoc(currentDoc);
                            const tc = next.components.find(x => x.id === comp.id);
                            if (tc) { tc.mode = m; commitDoc(next); }
                        });
                        group.appendChild(b);
                    });
                    dynBox.appendChild(group);
                }
            } else if (comp.kind === 'buzzer') {
                const bst = evalData.buzzerStates?.get(comp.id) || { sounding: false, voltage: 0, freqHz: comp.freqHz || 880 };
                $('icInspectorTitle').textContent = `Piezo Buzzer (${bst.sounding ? `SOUNDING · ${bst.freqHz} Hz` : 'SILENT'})`;
                $('icInspectorMeta').textContent = `Voltage: ${bst.voltage.toFixed(2)} V · Turn on "🔊 Sound" in the subbar to hear the live piezo tone.`;
                if (dynBox) {
                    const rowSl = document.createElement('div');
                    rowSl.className = 'ic-dyn-row';
                    const lbl = document.createElement('span');
                    lbl.className = 'ic-dyn-label';
                    lbl.textContent = `Pitch: ${comp.freqHz || 880} Hz`;
                    const sl = document.createElement('input');
                    sl.type = 'range';
                    sl.min = '220';
                    sl.max = '2400';
                    sl.step = '10';
                    sl.value = String(comp.freqHz || 880);
                    sl.className = 'ic-dyn-slider';
                    let preDragDoc = null;
                    sl.addEventListener('pointerdown', e => {
                        e.stopPropagation();
                        preDragDoc = cloneICDoc(currentDoc);
                    });
                    sl.addEventListener('input', () => {
                        comp.freqHz = Number(sl.value);
                        lbl.textContent = `Pitch: ${comp.freqHz} Hz`;
                        recompute({ skipInspectorRebuild: true });
                        const liveBst = evalData.buzzerStates?.get(comp.id) || { sounding: false, voltage: 0, freqHz: comp.freqHz };
                        $('icInspectorTitle').textContent = `Piezo Buzzer (${liveBst.sounding ? `SOUNDING · ${comp.freqHz} Hz` : 'SILENT'})`;
                    });
                    sl.addEventListener('change', () => {
                        if (preDragDoc) {
                            undoStack.push(preDragDoc);
                            if (undoStack.length > 60) undoStack.shift();
                            redoStack.length = 0;
                            preDragDoc = null;
                        }
                        recompute();
                    });
                    rowSl.append(lbl, sl);
                    dynBox.appendChild(rowSl);
                }
            } else if (comp.kind === 'npn') {
                const qst = evalData.npnStates?.get(comp.id) || { mode: 'CUTOFF', ibMa: 0, icMa: 0, vbe: 0, vce: 0 };
                $('icInspectorTitle').textContent = `NPN 2N2222 Transistor (${qst.mode})`;
                $('icInspectorMeta').textContent = `Pinout (flat face): E (Left) · B (Center) · C (Right) · Ib = ${qst.ibMa.toFixed(2)} mA · Ic = ${qst.icMa.toFixed(1)} mA · Vbe = ${qst.vbe.toFixed(2)}V · Vce = ${qst.vce.toFixed(2)}V.`;
                if (qst.overloaded) {
                    showFaultBanner(qst.faultText || 'Transistor overcurrent! Add a base resistor (≥ 1 kΩ).', 'error');
                }
            } else if (comp.kind === 'diode') {
                const dst = evalData.diodeStates?.get(comp.id) || { conducting: false, voltage: 0, currentMa: 0 };
                $('icInspectorTitle').textContent = `Rectifier Diode ${comp.model || '1N4007'} (${dst.conducting ? 'CONDUCTING' : 'BLOCKING'})`;
                $('icInspectorMeta').textContent = `Forward drop ≈ 0.7 V (silver band = Cathode). Live V = ${dst.voltage.toFixed(2)} V · I = ${dst.currentMa.toFixed(1)} mA (1.0 A max).`;
                if (dst.overloaded) showFaultBanner(dst.faultText, 'error');
            } else if (comp.kind === 'zener') {
                const vz = Number(comp.vz) || 5.1;
                const zst = evalData.zenerStates?.get(comp.id) || { mode: 'OFF', vReverse: 0, currentMa: 0, powerMw: 0 };
                $('icInspectorTitle').textContent = `Zener Diode (${vz.toFixed(1)}V · ${zst.mode})`;
                $('icInspectorMeta').textContent = `Reverse voltage: ${zst.vReverse.toFixed(2)} V · Current: ${Math.abs(zst.currentMa).toFixed(1)} mA · Power: ${zst.powerMw.toFixed(0)} mW / 500 mW max.`;
                if (zst.overloaded) showFaultBanner(zst.faultText, 'error');
                if (dynBox) {
                    const row = document.createElement('div');
                    row.className = 'ic-dyn-row';
                    const lbl = document.createElement('span'); lbl.className = 'ic-dyn-label'; lbl.textContent = 'Zener Breakdown Vz:';
                    const grp = document.createElement('div'); grp.className = 'ic-chip-group';
                    for (const vOpt of [3.3, 5.1, 6.2, 9.1, 12.0]) {
                        const b = document.createElement('button');
                        b.type = 'button';
                        b.className = 'ic-dyn-chip' + (Math.abs(vz - vOpt) < 0.1 ? ' is-active' : '');
                        b.textContent = `${vOpt.toFixed(1)}V`;
                        b.addEventListener('click', () => {
                            const next = cloneICDoc(currentDoc);
                            const tc = next.components.find(x => x.id === comp.id);
                            if (tc) { tc.vz = vOpt; commitDoc(next); }
                        });
                        grp.appendChild(b);
                    }
                    row.append(lbl, grp);
                    dynBox.appendChild(row);
                }
            } else if (comp.kind === 'fuse') {
                const fst = evalData.fuseStates?.get(comp.id) || { ratedMa: Number(comp.ratedMa) || 250, blown: Boolean(comp.blown), currentMa: 0 };
                $('icInspectorTitle').textContent = `Glass Cartridge Fuse (${fst.blown ? '⚡ BLOWN' : 'INTACT'} · ${solverMod ? solverMod.formatCurrentMa(fst.ratedMa) : fst.ratedMa + ' mA'})`;
                $('icInspectorMeta').textContent = fst.blown
                    ? 'Filament melted due to overcurrent! Fix the short/overload, then click Replace Fuse.'
                    : `Live current: ${fst.currentMa.toFixed(1)} mA / ${solverMod ? solverMod.formatCurrentMa(fst.ratedMa) : fst.ratedMa + ' mA'} rating.`;
                if (fst.blown) showFaultBanner(fst.faultText, 'error');
                if (dynBox) {
                    if (fst.blown) {
                        const repRow = document.createElement('div');
                        repRow.className = 'ic-dyn-row';
                        const repBtn = document.createElement('button');
                        repBtn.type = 'button';
                        repBtn.className = 'ic-dyn-chip is-active';
                        repBtn.textContent = '🔧 Replace Blown Fuse';
                        repBtn.addEventListener('click', () => {
                            const next = cloneICDoc(currentDoc);
                            const tc = next.components.find(x => x.id === comp.id);
                            if (tc) { tc.blown = false; commitDoc(next); }
                        });
                        repRow.appendChild(repBtn);
                        dynBox.appendChild(repRow);
                    }
                    const row = document.createElement('div');
                    row.className = 'ic-dyn-row';
                    const lbl = document.createElement('span'); lbl.className = 'ic-dyn-label'; lbl.textContent = 'Fuse Rating:';
                    const grp = document.createElement('div'); grp.className = 'ic-chip-group';
                    for (const ma of [50, 100, 250, 500, 1000]) {
                        const b = document.createElement('button');
                        b.type = 'button';
                        b.className = 'ic-dyn-chip' + (Math.abs(fst.ratedMa - ma) < 1 ? ' is-active' : '');
                        b.textContent = ma >= 1000 ? '1 A' : `${ma} mA`;
                        b.addEventListener('click', () => {
                            const next = cloneICDoc(currentDoc);
                            const tc = next.components.find(x => x.id === comp.id);
                            if (tc) { tc.ratedMa = ma; tc.blown = false; commitDoc(next); }
                        });
                        grp.appendChild(b);
                    }
                    row.append(lbl, grp);
                    dynBox.appendChild(row);
                }
            } else if (comp.kind === 'capacitor' || comp.kind === 'capacitor_elec') {
                const isElec = comp.kind === 'capacitor_elec';
                const capF = Number(comp.farads) || (isElec ? 100e-6 : 100e-9);
                const cst = evalData.capStates?.get(comp.id) || { voltage: 0, currentMa: 0, energyMj: 0, ratedV: isElec ? 16 : 50 };
                const cTxt = solverMod ? solverMod.formatFarads(capF) : `${capF} F`;
                $('icInspectorTitle').textContent = `${isElec ? 'Electrolytic' : 'Ceramic'} Capacitor (${cTxt})`;
                $('icInspectorMeta').textContent = `Live Voltage: ${cst.voltage.toFixed(2)} V · Current: ${cst.currentMa.toFixed(2)} mA · Stored Energy: ${cst.energyMj.toFixed(3)} mJ.`;
                if (cst.overloaded) showFaultBanner(cst.faultText, 'error');
                if (dynBox) {
                    const row = document.createElement('div');
                    row.className = 'ic-dyn-row';
                    const lbl = document.createElement('span'); lbl.className = 'ic-dyn-label'; lbl.textContent = 'Capacitance:';
                    const grp = document.createElement('div'); grp.className = 'ic-chip-group';
                    const vals = isElec ? [10e-6, 47e-6, 100e-6, 470e-6, 1000e-6] : [10e-9, 100e-9, 1e-6, 10e-6];
                    for (const fv of vals) {
                        const b = document.createElement('button');
                        b.type = 'button';
                        b.className = 'ic-dyn-chip' + (Math.abs(capF - fv) / fv < 0.05 ? ' is-active' : '');
                        b.textContent = solverMod ? solverMod.formatFarads(fv) : String(fv);
                        b.addEventListener('click', () => {
                            const next = cloneICDoc(currentDoc);
                            const tc = next.components.find(x => x.id === comp.id);
                            if (tc) { tc.farads = fv; commitDoc(next); }
                        });
                        grp.appendChild(b);
                    }
                    row.append(lbl, grp);
                    dynBox.appendChild(row);

                    const disRow = document.createElement('div');
                    disRow.className = 'ic-dyn-row';
                    const disBtn = document.createElement('button');
                    disBtn.type = 'button';
                    disBtn.className = 'ic-dyn-chip';
                    disBtn.textContent = '⚡ Discharge Capacitor to 0 V';
                    disBtn.addEventListener('click', () => {
                        comp._vc = 0;
                        recompute();
                    });
                    disRow.appendChild(disBtn);
                    dynBox.appendChild(disRow);
                }
            } else if (comp.kind === 'inductor') {
                const indH = Number(comp.henrys) || 0.1;
                const lst = evalData.indStates?.get(comp.id) || { currentMa: 0, voltage: 0, energyMj: 0 };
                const lTxt = solverMod ? solverMod.formatHenrys(indH) : `${indH} H`;
                $('icInspectorTitle').textContent = `Wirewound Inductor (${lTxt})`;
                $('icInspectorMeta').textContent = `Live Current: ${lst.currentMa.toFixed(2)} mA · Voltage: ${lst.voltage.toFixed(2)} V · Magnetic Energy: ${lst.energyMj.toFixed(3)} mJ.`;
                if (lst.overloaded) showFaultBanner(lst.faultText, 'error');
                if (dynBox) {
                    const row = document.createElement('div');
                    row.className = 'ic-dyn-row';
                    const lbl = document.createElement('span'); lbl.className = 'ic-dyn-label'; lbl.textContent = 'Inductance:';
                    const grp = document.createElement('div'); grp.className = 'ic-chip-group';
                    for (const hv of [1e-3, 10e-3, 100e-3, 0.5, 1.0]) {
                        const b = document.createElement('button');
                        b.type = 'button';
                        b.className = 'ic-dyn-chip' + (Math.abs(indH - hv) / hv < 0.05 ? ' is-active' : '');
                        b.textContent = solverMod ? solverMod.formatHenrys(hv) : `${hv} H`;
                        b.addEventListener('click', () => {
                            const next = cloneICDoc(currentDoc);
                            const tc = next.components.find(x => x.id === comp.id);
                            if (tc) { tc.henrys = hv; commitDoc(next); }
                        });
                        grp.appendChild(b);
                    }
                    row.append(lbl, grp);
                    dynBox.appendChild(row);
                }
            } else if (comp.kind === 'pnp') {
                const qst = evalData.pnpStates?.get(comp.id) || { mode: 'CUTOFF', ibMa: 0, icMa: 0, veb: 0, vec: 0 };
                $('icInspectorTitle').textContent = `PNP 2N3906 Transistor (${qst.mode})`;
                $('icInspectorMeta').textContent = `Pinout: E (Left) · B (Center) · C (Right) · Ib = ${qst.ibMa.toFixed(2)} mA · Ic = ${qst.icMa.toFixed(1)} mA · Veb = ${qst.veb.toFixed(2)}V · Vec = ${qst.vec.toFixed(2)}V.`;
                if (qst.overloaded) showFaultBanner(qst.faultText, 'error');
            } else if (comp.kind === 'nmos') {
                const vth = Number(comp.vth) || 2.0;
                const mst = evalData.nmosStates?.get(comp.id) || { mode: 'CUTOFF', vgs: 0, vds: 0, idMa: 0 };
                $('icInspectorTitle').textContent = `N-MOSFET ${comp.model || 'IRF540N'} (${mst.mode})`;
                $('icInspectorMeta').textContent = `Pinout: G (Left) · D (Center) · S (Right) · Vgs = ${mst.vgs.toFixed(2)}V (Vth ${vth.toFixed(1)}V) · Vds = ${mst.vds.toFixed(2)}V · Id = ${mst.idMa.toFixed(1)} mA.`;
                if (mst.overloaded) showFaultBanner(mst.faultText, 'error');
                if (dynBox) {
                    const rowSl = document.createElement('div');
                    rowSl.className = 'ic-dyn-row';
                    const lbl = document.createElement('span'); lbl.className = 'ic-dyn-label'; lbl.textContent = `Gate Threshold Vth: ${vth.toFixed(1)} V`;
                    const sl = document.createElement('input');
                    sl.type = 'range'; sl.min = '1.0'; sl.max = '4.0'; sl.step = '0.1'; sl.value = String(vth); sl.className = 'ic-dyn-slider';
                    let preDragDoc = null;
                    sl.addEventListener('pointerdown', e => { e.stopPropagation(); preDragDoc = cloneICDoc(currentDoc); });
                    sl.addEventListener('input', () => {
                        const nv = Math.round(parseFloat(sl.value) * 10) / 10;
                        comp.vth = nv;
                        lbl.textContent = `Gate Threshold Vth: ${nv.toFixed(1)} V`;
                        recompute({ skipInspectorRebuild: true });
                        const liveM = evalData.nmosStates?.get(comp.id);
                        if (liveM) {
                            $('icInspectorTitle').textContent = `N-MOSFET ${comp.model || 'IRF540N'} (${liveM.mode})`;
                            $('icInspectorMeta').textContent = `Pinout: G (Left) · D (Center) · S (Right) · Vgs = ${liveM.vgs.toFixed(2)}V (Vth ${nv.toFixed(1)}V) · Vds = ${liveM.vds.toFixed(2)}V · Id = ${liveM.idMa.toFixed(1)} mA.`;
                        }
                    });
                    sl.addEventListener('change', () => { if (preDragDoc) { undoStack.push(preDragDoc); redoStack.length = 0; preDragDoc = null; } recompute(); });
                    rowSl.append(lbl, sl);
                    dynBox.appendChild(rowSl);
                }
            } else if (comp.kind === 'reg7805') {
                const rst = evalData.regStates?.get(comp.id) || { status: 'OFF', vIn: 0, vOut: 0, iOutMa: 0, powerW: 0 };
                $('icInspectorTitle').textContent = `L7805CV +5V Regulator (${rst.status})`;
                $('icInspectorMeta').textContent = `IN = ${rst.vIn.toFixed(2)} V · OUT = ${rst.vOut.toFixed(2)} V · Iout = ${rst.iOutMa.toFixed(1)} mA · Heat = ${(rst.powerW * 1000).toFixed(0)} mW. Ideal for powering 74xx ICs from a 9V Battery!`;
                if (rst.overloaded) showFaultBanner(rst.faultText, 'error');
            } else if (comp.kind === 'relay') {
                const kst = evalData.relayStates?.get(comp.id) || { stateLabel: 'NC CLOSED', vCoil: 0, iCoilMa: 0, engaged: false };
                $('icInspectorTitle').textContent = `5V SPDT Relay (${kst.stateLabel})`;
                $('icInspectorMeta').textContent = `Isolated Coil (C1–C2): ${Math.abs(kst.vCoil).toFixed(2)} V (${Math.abs(kst.iCoilMa).toFixed(1)} mA) · Pull-in ≥ 3.5V, Release < 2.0V. Switches COM ↔ ${kst.engaged ? 'NO' : 'NC'}.`;
                if (kst.overloaded) showFaultBanner(kst.faultText, 'error');
            } else if (comp.kind === 'ldr') {
                const lightPct = Math.max(0, Math.min(100, Number(comp.lightPct ?? 50)));
                const lst = evalData.ldrStates?.get(comp.id) || { lightPct, ohms: 4472, currentMa: 0 };
                const rTxt = solverMod ? solverMod.formatOhms(lst.ohms) : `${Math.round(lst.ohms)} Ω`;
                $('icInspectorTitle').textContent = `Photoresistor / LDR (${Math.round(lightPct)}% Light · ${rTxt})`;
                $('icInspectorMeta').textContent = `Resistance drops from 100 kΩ (dark) to 200 Ω (bright sunlight). Live I = ${lst.currentMa.toFixed(2)} mA.`;
                if (dynBox) {
                    const rowSl = document.createElement('div');
                    rowSl.className = 'ic-dyn-row';
                    const lbl = document.createElement('span'); lbl.className = 'ic-dyn-label'; lbl.textContent = `Ambient Light: ${Math.round(lightPct)}% (${rTxt})`;
                    const sl = document.createElement('input');
                    sl.type = 'range'; sl.min = '0'; sl.max = '100'; sl.step = '1'; sl.value = String(Math.round(lightPct)); sl.className = 'ic-dyn-slider';
                    let preDragDoc = null;
                    sl.addEventListener('pointerdown', e => { e.stopPropagation(); preDragDoc = cloneICDoc(currentDoc); });
                    sl.addEventListener('input', () => {
                        const np = parseFloat(sl.value);
                        comp.lightPct = np;
                        recompute({ skipInspectorRebuild: true });
                        const liveL = evalData.ldrStates?.get(comp.id);
                        const liveR = solverMod && liveL ? solverMod.formatOhms(liveL.ohms) : '';
                        lbl.textContent = `Ambient Light: ${Math.round(np)}% (${liveR})`;
                        $('icInspectorTitle').textContent = `Photoresistor / LDR (${Math.round(np)}% Light · ${liveR})`;
                        if (liveL) $('icInspectorMeta').textContent = `Resistance drops from 100 kΩ (dark) to 200 Ω (bright sunlight). Live I = ${liveL.currentMa.toFixed(2)} mA.`;
                    });
                    sl.addEventListener('change', () => { if (preDragDoc) { undoStack.push(preDragDoc); redoStack.length = 0; preDragDoc = null; } recompute(); });
                    rowSl.append(lbl, sl);
                    dynBox.appendChild(rowSl);
                }
            } else if (comp.kind === 'thermistor') {
                const tempC = Number(comp.tempC ?? 25);
                const tst = evalData.thermistorStates?.get(comp.id) || { tempC, ohms: 10000, currentMa: 0 };
                const rTxt = solverMod ? solverMod.formatOhms(tst.ohms) : `${Math.round(tst.ohms)} Ω`;
                $('icInspectorTitle').textContent = `NTC 10kΩ Thermistor (${Math.round(tempC)}°C · ${rTxt})`;
                $('icInspectorMeta').textContent = `Negative Temperature Coefficient (β = 3950K): resistance decreases as temperature rises. Live I = ${tst.currentMa.toFixed(2)} mA.`;
                if (dynBox) {
                    const rowSl = document.createElement('div');
                    rowSl.className = 'ic-dyn-row';
                    const lbl = document.createElement('span'); lbl.className = 'ic-dyn-label'; lbl.textContent = `Temperature: ${Math.round(tempC)}°C (${rTxt})`;
                    const sl = document.createElement('input');
                    sl.type = 'range'; sl.min = '-10'; sl.max = '100'; sl.step = '1'; sl.value = String(Math.round(tempC)); sl.className = 'ic-dyn-slider';
                    let preDragDoc = null;
                    sl.addEventListener('pointerdown', e => { e.stopPropagation(); preDragDoc = cloneICDoc(currentDoc); });
                    sl.addEventListener('input', () => {
                        const nt = parseFloat(sl.value);
                        comp.tempC = nt;
                        recompute({ skipInspectorRebuild: true });
                        const liveT = evalData.thermistorStates?.get(comp.id);
                        const liveR = solverMod && liveT ? solverMod.formatOhms(liveT.ohms) : '';
                        lbl.textContent = `Temperature: ${Math.round(nt)}°C (${liveR})`;
                        $('icInspectorTitle').textContent = `NTC 10kΩ Thermistor (${Math.round(nt)}°C · ${liveR})`;
                        if (liveT) $('icInspectorMeta').textContent = `Negative Temperature Coefficient (β = 3950K): resistance decreases as temperature rises. Live I = ${liveT.currentMa.toFixed(2)} mA.`;
                    });
                    sl.addEventListener('change', () => { if (preDragDoc) { undoStack.push(preDragDoc); redoStack.length = 0; preDragDoc = null; } recompute(); });
                    rowSl.append(lbl, sl);
                    dynBox.appendChild(rowSl);
                }
            } else if (comp.kind === 'bulb') {
                const bst = evalData.bulbStates?.get(comp.id) || { lit: false, voltage: 0, currentMa: 0, powerW: 0, rEff: 24, tempK: 300 };
                $('icInspectorTitle').textContent = `Incandescent Bulb (${bst.overloaded ? '🔥 BURNED OUT' : bst.lit ? 'GLOWING' : 'OFF'})`;
                const rInfo = comp.ptc ? `PTC R(T) = ${(bst.rEff || 24).toFixed(1)} Ω (${Math.round(bst.tempK || 300)} K)` : `${Number(comp.ohms) || 24} Ω linear filament`;
                $('icInspectorMeta').textContent = `${rInfo} (max 12V) · V = ${Math.abs(bst.voltage).toFixed(2)} V · I = ${bst.currentMa.toFixed(1)} mA · Power = ${bst.powerW.toFixed(2)} W.`;
                if (bst.overloaded) showFaultBanner(bst.faultText, 'error');
                if (dynBox) {
                    const rowPtc = document.createElement('div');
                    rowPtc.className = 'ic-chip-group';
                    const ptcBtn = document.createElement('button');
                    ptcBtn.type = 'button';
                    ptcBtn.className = 'ic-dyn-chip' + (comp.ptc ? ' is-active' : '');
                    ptcBtn.textContent = comp.ptc ? '🔥 Tungsten PTC Filament: ON (Nonlinear V–I)' : 'Tungsten PTC Filament: OFF (Linear 24 Ω)';
                    ptcBtn.addEventListener('click', () => {
                        const next = cloneICDoc(currentDoc);
                        const tc = next.components.find(x => x.id === comp.id);
                        if (tc) { tc.ptc = !tc.ptc; commitDoc(next); }
                    });
                    rowPtc.appendChild(ptcBtn);
                    dynBox.appendChild(rowPtc);
                }
            } else if (comp.kind === 'ic555') {
                const st5 = evalData.ic555States?.get(comp.id) || { powered: false, q: 0, supplyV: 0, vOut: 0, vThres: 0, freqHz: 0, dutyPct: 0 };
                const fTxt = st5.freqHz > 0.05 ? ` · f ≈ ${st5.freqHz >= 10 ? st5.freqHz.toFixed(0) : st5.freqHz.toFixed(2)} Hz (${Math.round(st5.dutyPct)}% duty)` : '';
                $('icInspectorTitle').textContent = `NE555P Timer IC (${st5.powered ? (st5.q ? 'OUT HIGH' : 'OUT LOW') : 'UNPOWERED'})`;
                $('icInspectorMeta').textContent = `Pin 3 OUT: ${st5.q ? 'HIGH' : 'LOW'} (${st5.vOut.toFixed(2)}V) · Pin 6 THRES: ${st5.vThres.toFixed(2)}V · Supply: ${st5.supplyV.toFixed(2)}V (Safe 3.0–15V)${fTxt}.`;
                if (st5.overloaded) showFaultBanner(st5.faultText, 'error');
            } else if (comp.kind === 'opamp') {
                const ost = evalData.opampStates?.get(comp.id) || { powered: false, mode: 'LINEAR', supplyV: 0, vInP: 0, vInN: 0, vOut: 0 };
                $('icInspectorTitle').textContent = `LM741 Op-Amp IC (${ost.powered ? ost.mode : 'UNPOWERED'})`;
                $('icInspectorMeta').textContent = `IN+ = ${ost.vInP.toFixed(2)}V · IN− = ${ost.vInN.toFixed(2)}V · OUT (Pin 6) = ${ost.vOut.toFixed(2)}V · Supply (Pin 7−4) = ${ost.supplyV.toFixed(2)}V.`;
            } else if (comp.kind === 'rgb_led') {
                const rst = evalData.rgbStates?.get(comp.id);
                $('icInspectorTitle').textContent = `4-Leg RGB LED (${rst?.lit ? 'ILLUMINATED' : 'OFF'})`;
                $('icInspectorMeta').textContent = `Common Cathode (2nd leg) · R: ${(rst?.channels?.r?.currentMa || 0).toFixed(1)} mA · G: ${(rst?.channels?.g?.currentMa || 0).toFixed(1)} mA · B: ${(rst?.channels?.b?.currentMa || 0).toFixed(1)} mA.`;
                if (rst?.overloaded) {
                    showFaultBanner(rst.faultText || 'RGB LED channel overcurrent (>30 mA)! Add series resistors.', 'error');
                }
            } else if (comp.kind === 'breadboard') {
                const pluggedCount = evalData.pluggedPinMap
                    ? [...evalData.pluggedPinMap.values()].filter(h => h.startsWith(comp.id + ':')).length
                    : 0;
                $('icInspectorTitle').textContent = comp.variant === 'mini' ? 'Mini Breadboard (17 Columns)' : 'Half-Size Breadboard (30 Cols + Rails)';
                $('icInspectorMeta').textContent = `${pluggedCount} component lead(s) currently plugged into internal spring clips. Hover any hole to highlight its connected copper strip in green! Dragging this breadboard moves plugged-in parts with it.`;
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
                const status = pst?.conflict ? 'SHORT CONFLICT' : pst?.val === 1 ? 'HIGH' : pst?.val === 0 ? 'LOW (0V GND)' : 'Hi-Z (Floating)';
                $('icInspectorTitle').textContent = `Digital Logic Probe (${status})`;
                $('icInspectorMeta').textContent = 'High-impedance logic test probe that measures live TTL voltage levels without loading the circuit.';
            } else if (comp.kind === 'lamp') {
                const lst = evalData.lampStates.get(comp.id);
                const ma = lst?.currentMa !== undefined ? ` · ${lst.currentMa.toFixed(1)} mA` : '';
                if (lst?.overloaded) {
                    $('icInspectorTitle').textContent = `5mm LED (${comp.label || 'LED'} — 🔥 OVERCURRENT${ma})`;
                    $('icInspectorMeta').textContent = 'Too much current is flowing through this LED (> 30 mA max). Insert a 220 Ω–330 Ω series resistor to protect it!';
                    showFaultBanner(lst.faultText || 'LED damaged by excessive current (>30 mA)! Add a series resistor.', 'error');
                } else if (lst?.lit) {
                    $('icInspectorTitle').textContent = `5mm LED (${comp.label || 'LED'} — ILLUMINATED${ma})`;
                    $('icInspectorMeta').textContent = `✓ Conducting safely at ${(lst.voltageDrop || 2.2).toFixed(2)} V forward drop (${(lst.currentMa || 12).toFixed(1)} mA).`;
                } else if (lst?.reason === 'open_cathode') {
                    $('icInspectorTitle').textContent = `5mm LED (${comp.label || 'LED'} — OFF: OPEN GND)`;
                    $('icInspectorMeta').textContent = '⚠ Open Circuit: Anode (+) is energized, but Cathode (−) is NOT grounded! Connect Cathode (−) to GND (0V) or Battery (−).';
                } else if (lst?.reason === 'open_anode') {
                    $('icInspectorTitle').textContent = `5mm LED (${comp.label || 'LED'} — OFF: OPEN ANODE)`;
                    $('icInspectorMeta').textContent = '⚠ Open Circuit: Cathode (−) is grounded, but Anode (+) is floating.';
                } else if (lst?.reason === 'reverse_bias') {
                    $('icInspectorTitle').textContent = `5mm LED (${comp.label || 'LED'} — OFF: REVERSED)`;
                    $('icInspectorMeta').textContent = '⚠ Reverse Polarity: Cathode (−) is at higher voltage than Anode (+). The LED blocks reverse current.';
                } else if (lst?.reason === 'under_vf') {
                    $('icInspectorTitle').textContent = `5mm LED (${comp.label || 'LED'} — OFF: BELOW Vf)`;
                    $('icInspectorMeta').textContent = `Forward voltage (${(lst.voltageDrop || 0).toFixed(2)} V) is below this LED's threshold (~2.0–3.0 V). Increase battery cells or voltage.`;
                } else if (lst?.reason === 'no_diff_high') {
                    $('icInspectorTitle').textContent = `5mm LED (${comp.label || 'LED'} — OFF: 0V DROP)`;
                    $('icInspectorMeta').textContent = 'Both Anode (+) and Cathode (−) are at the same voltage. Current requires a potential difference.';
                } else {
                    $('icInspectorTitle').textContent = `5mm LED (${comp.label || 'LED'} — OFF)`;
                    $('icInspectorMeta').textContent = 'Lights up when Anode (+ long leg) exceeds Cathode (− flat edge) by ~2.0–3.0 V through a current-limiting resistor.';
                }
                $('icLampColorSelect').value = comp.color || 'emerald';
            } else if (comp.kind === 'gnd') {
                $('icInspectorTitle').textContent = 'Ground Terminal (0V)';
                $('icInspectorMeta').textContent = 'Provides a 0V ground return path for ICs, LEDs, Motors, and power supplies.';
            } else if (comp.kind === 'clock') {
                $('icInspectorTitle').textContent = '1 Hz Clock Pulse Generator';
                $('icInspectorMeta').textContent = 'Automatically oscillates between LOW (0V) and HIGH (+5V) every 0.5 seconds.';
                $('icToggleSelectedBtn').textContent = 'Step Clock Pulse (0 ↔ 1)';
            } else if (comp.kind === 'seg7_10') {
                const st = evalData.seg7TenStates?.get(comp.id);
                const litList = st ? Object.entries(st.segs).filter(([, v]) => v.lit).map(([k]) => k.toUpperCase()) : [];
                $('icInspectorTitle').textContent = `10-Pin 7-Segment Display (5161AS · ${litList.length}/8 Lit)`;
                $('icInspectorMeta').textContent = `Authentic 10-pin Common Cathode pinout (Top: g, f, COM, a, b · Bottom: e, d, COM, c, dp). Connect COM (Pin 3 or 8) to 0V and drive segments via 220Ω resistors. Active: ${litList.length ? litList.join(', ') : 'None'}.`;
                if (st?.overloaded) {
                    showFaultBanner('Segment connected directly to >3.6V without a 220Ω series resistor!', 'error');
                }
            } else if (comp.kind === 'seg7') {
                const sst = evalData.segStates.get(comp.id);
                const hex = sst?.value !== null && sst?.value !== undefined ? sst.value.toString(16).toUpperCase() : '—';
                $('icInspectorTitle').textContent = `BCD 7-Segment Display (Showing: ${hex})`;
                $('icInspectorMeta').textContent = 'Decodes 4 binary inputs A (Bit 0), B (Bit 1), C (Bit 2), D (Bit 3) into hexadecimal digits 0–F.';
            } else if (comp.kind === 'coin3v') {
                const src = evalData.sourceStates?.get(comp.id);
                $('icInspectorTitle').textContent = `CR2032 3V Coin Cell (${(src?.voltage ?? 3.0).toFixed(2)}V · ${(src?.currentMa || 0).toFixed(1)} mA)`;
                $('icInspectorMeta').textContent = '3.0V Lithium coin cell with authentic 15 Ω internal resistance — safely powers LEDs without excessive surge current.';
                if (src?.shorted) showFaultBanner('CR2032 Coin Cell shorted directly across + and −!', 'error');
            } else if (comp.kind === 'reg33') {
                const rst = evalData.regStates?.get(comp.id) || { status: 'OFF', vIn: 0, vOut: 0, iOutMa: 0, powerW: 0 };
                $('icInspectorTitle').textContent = `LD33V +3.3V LDO Regulator (${rst.status})`;
                $('icInspectorMeta').textContent = `IN = ${rst.vIn.toFixed(2)} V · OUT = ${rst.vOut.toFixed(2)} V · Iout = ${rst.iOutMa.toFixed(1)} mA · Dropout 1.1V (regulates +3.30V from 4.4V–15V).`;
                if (rst.overloaded) showFaultBanner(rst.faultText, 'error');
            } else if (comp.kind === 'schottky') {
                const dst = evalData.diodeStates?.get(comp.id) || { conducting: false, voltage: 0, currentMa: 0 };
                $('icInspectorTitle').textContent = `1N5819 Schottky Diode (${dst.conducting ? 'CONDUCTING' : 'BLOCKING'})`;
                $('icInspectorMeta').textContent = `Ultra-low 0.30V forward drop · V_AK = ${dst.voltage.toFixed(2)} V · I = ${dst.currentMa.toFixed(1)} mA · Gold band marks Cathode (−).`;
                if (dst.overloaded) showFaultBanner(dst.faultText, 'error');
            } else if (comp.kind === 'pmos') {
                const vth = Number(comp.vth) || 2.0;
                const mst = evalData.pmosStates?.get(comp.id) || { mode: 'CUTOFF', vsg: 0, vsd: 0, idMa: 0 };
                $('icInspectorTitle').textContent = `P-MOSFET IRF9540N (${mst.mode})`;
                $('icInspectorMeta').textContent = `Pinout: G (Left) · D (Center) · S (Right) · Vsg = ${mst.vsg.toFixed(2)}V (|Vth| ${vth.toFixed(1)}V) · Vsd = ${mst.vsd.toFixed(2)}V · Id = ${mst.idMa.toFixed(1)} mA.`;
                if (mst.overloaded) showFaultBanner(mst.faultText, 'error');
                if (dynBox) {
                    const rowSl = document.createElement('div'); rowSl.className = 'ic-dyn-row';
                    const lbl = document.createElement('span'); lbl.className = 'ic-dyn-label'; lbl.textContent = `Threshold |Vth|: ${vth.toFixed(1)} V`;
                    const sl = document.createElement('input');
                    sl.type = 'range'; sl.min = '1.0'; sl.max = '4.0'; sl.step = '0.1'; sl.value = String(vth); sl.className = 'ic-dyn-slider';
                    let preDragDoc = null;
                    sl.addEventListener('pointerdown', e => { e.stopPropagation(); preDragDoc = cloneICDoc(currentDoc); });
                    sl.addEventListener('input', () => {
                        const nv = Math.round(parseFloat(sl.value) * 10) / 10; comp.vth = nv;
                        lbl.textContent = `Threshold |Vth|: ${nv.toFixed(1)} V`;
                        recompute({ skipInspectorRebuild: true });
                        const lm = evalData.pmosStates?.get(comp.id);
                        if (lm) {
                            $('icInspectorTitle').textContent = `P-MOSFET IRF9540N (${lm.mode})`;
                            $('icInspectorMeta').textContent = `Pinout: G (Left) · D (Center) · S (Right) · Vsg = ${lm.vsg.toFixed(2)}V (|Vth| ${nv.toFixed(1)}V) · Vsd = ${lm.vsd.toFixed(2)}V · Id = ${lm.idMa.toFixed(1)} mA.`;
                        }
                    });
                    sl.addEventListener('change', () => { if (preDragDoc) { undoStack.push(preDragDoc); redoStack.length = 0; preDragDoc = null; } recompute(); });
                    rowSl.append(lbl, sl); dynBox.appendChild(rowSl);
                }
            } else if (comp.kind === 'optocoupler') {
                const ost = evalData.optocouplerStates?.get(comp.id) || { ledOn: false, iLedMa: 0, vce: 0, icMa: 0, conducting: false };
                $('icInspectorTitle').textContent = `PC817 Optocoupler (${ost.conducting ? 'OPTICALLY ON' : 'ISOLATED OFF'})`;
                $('icInspectorMeta').textContent = `Input IR LED (A+ / K−): ${ost.iLedMa.toFixed(1)} mA · Isolated Phototransistor (C / E): Ic = ${ost.icMa.toFixed(1)} mA, Vce = ${ost.vce.toFixed(2)} V.`;
                if (ost.overloaded) showFaultBanner(ost.faultText, 'error');
            } else if (comp.kind === 'dip4_bb') {
                const bits = Array.isArray(comp.bits) ? comp.bits : [0, 0, 0, 0];
                $('icInspectorTitle').textContent = `4-Way Breadboard DIP Switch [${bits.map(b => b ? '1' : '0').join('')}]`;
                $('icInspectorMeta').textContent = '4 independent passive SPST switches (A0↔B0 .. A3↔B3) straddling the breadboard trough. Click any rocker directly on the bench or below!';
                $('icToggleSelectedBtn').textContent = 'Cycle DIP Switch Pattern';
                if (dynBox) {
                    const grp = document.createElement('div'); grp.className = 'ic-chip-group';
                    for (let i = 0; i < 4; i++) {
                        const b = document.createElement('button');
                        b.type = 'button';
                        b.className = 'ic-dyn-chip' + (bits[i] ? ' is-active' : '');
                        b.textContent = `SW${i + 1}: ${bits[i] ? 'ON' : 'OFF'}`;
                        b.addEventListener('click', () => {
                            const next = cloneICDoc(currentDoc);
                            const tc = next.components.find(x => x.id === comp.id);
                            if (tc) {
                                if (!Array.isArray(tc.bits)) tc.bits = [0, 0, 0, 0];
                                tc.bits[i] = tc.bits[i] ? 0 : 1;
                                commitDoc(next);
                            }
                        });
                        grp.appendChild(b);
                    }
                    dynBox.appendChild(grp);
                }
            } else if (comp.kind === 'tilt') {
                $('icInspectorTitle').textContent = `SW-520D Tilt Ball Switch (${comp.tilted ? 'TILTED / OPEN' : 'UPRIGHT / CLOSED'})`;
                $('icInspectorMeta').textContent = 'Click directly on the brass cylinder (or button below) to tilt OPEN vs upright CLOSED.';
                $('icToggleSelectedBtn').textContent = comp.tilted ? 'Set Upright (CLOSED)' : 'Tilt Switch (OPEN)';
            } else if (comp.kind === 'pir') {
                const pst = evalData.pirStates?.get(comp.id) || { powered: false, motion: Boolean(comp.motion), supplyV: 0, vOut: 0 };
                $('icInspectorTitle').textContent = `HC-SR501 PIR Sensor (${comp.motion ? 'MOTION DETECTED' : 'IDLE'})`;
                $('icInspectorMeta').textContent = `Supply: ${pst.supplyV.toFixed(1)}V (${pst.powered ? 'Powered' : 'Needs 5–12V'}) · OUT: ${pst.vOut.toFixed(2)}V. Click the white Fresnel dome to trigger motion!`;
                $('icToggleSelectedBtn').textContent = comp.motion ? 'Clear Motion (OUT → 0V)' : 'Trigger Motion (OUT → 3.3V)';
                if (pst.overloaded) showFaultBanner(pst.faultText, 'error');
            } else if (comp.kind === 'tmp36') {
                const tempC = Math.max(-40, Math.min(125, Number(comp.tempC ?? 25)));
                const tst = evalData.tmp36States?.get(comp.id) || { powered: false, supplyV: 0, vOut: 0.75 };
                $('icInspectorTitle').textContent = `TMP36 Temp Sensor (${Math.round(tempC)}°C · ${tst.vOut.toFixed(2)}V)`;
                $('icInspectorMeta').textContent = `Supply: ${tst.supplyV.toFixed(1)}V (${tst.powered ? 'Active' : 'Needs 2.7–5.5V'}) · Linear Output = 0.50V + 10mV/°C.`;
                if (tst.overloaded) showFaultBanner(tst.faultText, 'error');
                if (dynBox) {
                    const rowSl = document.createElement('div'); rowSl.className = 'ic-dyn-row';
                    const lbl = document.createElement('span'); lbl.className = 'ic-dyn-label'; lbl.textContent = `Temperature: ${Math.round(tempC)} °C`;
                    const sl = document.createElement('input');
                    sl.type = 'range'; sl.min = '-40'; sl.max = '125'; sl.step = '1'; sl.value = String(Math.round(tempC)); sl.className = 'ic-dyn-slider';
                    let preDragDoc = null;
                    sl.addEventListener('pointerdown', e => { e.stopPropagation(); preDragDoc = cloneICDoc(currentDoc); });
                    sl.addEventListener('input', () => {
                        const nt = parseFloat(sl.value); comp.tempC = nt;
                        recompute({ skipInspectorRebuild: true });
                        const lt = evalData.tmp36States?.get(comp.id);
                        lbl.textContent = `Temperature: ${Math.round(nt)} °C`;
                        $('icInspectorTitle').textContent = `TMP36 Temp Sensor (${Math.round(nt)}°C · ${(lt?.vOut ?? (0.5 + 0.01 * nt)).toFixed(2)}V)`;
                    });
                    sl.addEventListener('change', () => { if (preDragDoc) { undoStack.push(preDragDoc); redoStack.length = 0; preDragDoc = null; } recompute(); });
                    rowSl.append(lbl, sl); dynBox.appendChild(rowSl);
                }
            } else if (comp.kind === 'led_bar') {
                const bst = evalData.ledBarStates?.get(comp.id) || { litCount: 0, segments: [] };
                $('icInspectorTitle').textContent = `8-Segment LED Bar Graph (${bst.litCount}/8 Lit)`;
                $('icInspectorMeta').textContent = 'DIP-16 bar graph (4 Green, 2 Amber, 2 Red). Top pins = Anodes (A0–A7), Bottom pins = Cathodes (K0–K7). Use 220 Ω–330 Ω limiting resistors!';
                if (bst.overloaded) showFaultBanner(bst.faultText, 'error');
            } else if (comp.kind === 'vib_motor') {
                const vst = evalData.vibMotorStates?.get(comp.id) || { voltage: 0, currentMa: 0, vibrating: false };
                $('icInspectorTitle').textContent = `Coin Vibration Motor (${vst.vibrating ? 'VIBRATING' : 'IDLE'})`;
                $('icInspectorMeta').textContent = `30 Ω ERM coil · V = ${Math.abs(vst.voltage).toFixed(2)} V · I = ${vst.currentMa.toFixed(1)} mA · Operating range 1.5V–5.0V (Max 6V).`;
                if (vst.overloaded) showFaultBanner(vst.faultText, 'error');
            } else if (comp.kind === 'servo') {
                const sst = evalData.servoStates?.get(comp.id) || { powered: false, supplyV: 0, vSig: 0, angleDeg: 90, sigConnected: false };
                $('icInspectorTitle').textContent = `SG90 Micro Servo (${Math.round(sst.angleDeg)}° · ${sst.powered ? 'POWERED' : 'UNPOWERED'})`;
                $('icInspectorMeta').textContent = `Supply: ${sst.supplyV.toFixed(1)}V (4.0–6.5V) · SIG: ${sst.vSig.toFixed(2)}V → ${Math.round(sst.angleDeg)}° (0V=0°, 2.5V=90°, 5V=180°).`;
                if (sst.overloaded) showFaultBanner(sst.faultText, 'error');
                if (dynBox && !sst.sigConnected) {
                    const rowSl = document.createElement('div'); rowSl.className = 'ic-dyn-row';
                    const lbl = document.createElement('span'); lbl.className = 'ic-dyn-label'; lbl.textContent = `Manual Test Angle: ${Math.round(comp.angleDeg ?? 90)}°`;
                    const sl = document.createElement('input');
                    sl.type = 'range'; sl.min = '0'; sl.max = '180'; sl.step = '1'; sl.value = String(Math.round(comp.angleDeg ?? 90)); sl.className = 'ic-dyn-slider';
                    let preDragDoc = null;
                    sl.addEventListener('pointerdown', e => { e.stopPropagation(); preDragDoc = cloneICDoc(currentDoc); });
                    sl.addEventListener('input', () => {
                        const na = parseFloat(sl.value); comp.angleDeg = na;
                        lbl.textContent = `Manual Test Angle: ${Math.round(na)}°`;
                        recompute({ skipInspectorRebuild: true });
                    });
                    sl.addEventListener('change', () => { if (preDragDoc) { undoStack.push(preDragDoc); redoStack.length = 0; preDragDoc = null; } recompute(); });
                    rowSl.append(lbl, sl); dynBox.appendChild(rowSl);
                }
            } else if (comp.kind === 'l293d') {
                const hst = evalData.l293dStates?.get(comp.id) || { powered: false, vVcc1: 0, vVcc2: 0, en12: false, en34: false, outs: [null, null, null, null] };
                const fmtO = v => v === 1 ? 'HI' : (v === 0 ? 'LO' : 'Z');
                $('icInspectorTitle').textContent = `L293D Dual H-Bridge (${hst.powered ? 'ACTIVE' : 'UNPOWERED'})`;
                $('icInspectorMeta').textContent = `VCC1 (Logic): ${hst.vVcc1.toFixed(1)}V · VCC2 (Motor): ${hst.vVcc2.toFixed(1)}V · EN12:${hst.en12 ? 'ON' : 'OFF'} [OUT1=${fmtO(hst.outs[0])}, OUT2=${fmtO(hst.outs[1])}] · EN34:${hst.en34 ? 'ON' : 'OFF'} [OUT3=${fmtO(hst.outs[2])}, OUT4=${fmtO(hst.outs[3])}].`;
                if (hst.overloaded) showFaultBanner(hst.faultText, 'error');
            } else if (comp.kind === 'scope_mini') {
                const sst = evalData.scopeStates?.get(comp.id) || { connected: false, voltage: 0, vMin: 0, vMax: 0, vpp: 0, vDiv: Number(comp.vDiv) || 2.0 };
                $('icInspectorTitle').textContent = `DSO-Mini Oscilloscope (${sst.voltage.toFixed(2)}V · Vpp ${sst.vpp.toFixed(2)}V)`;
                $('icInspectorMeta').textContent = `Live CH1: ${sst.voltage.toFixed(2)} V · Vpp: ${sst.vpp.toFixed(2)} V (${sst.vMin.toFixed(2)}V .. ${sst.vMax.toFixed(2)}V) · Scale: ${sst.vDiv.toFixed(1)} V/div.`;
                if (dynBox) {
                    const grp = document.createElement('div'); grp.className = 'ic-chip-group';
                    for (const vd of [1.0, 2.0, 5.0]) {
                        const b = document.createElement('button');
                        b.type = 'button';
                        b.className = 'ic-dyn-chip' + (Math.abs((Number(comp.vDiv) || 2.0) - vd) < 0.05 ? ' is-active' : '');
                        b.textContent = `${vd.toFixed(0)}V/div`;
                        b.addEventListener('click', () => {
                            const next = cloneICDoc(currentDoc);
                            const tc = next.components.find(x => x.id === comp.id);
                            if (tc) { tc.vDiv = vd; commitDoc(next); }
                        });
                        grp.appendChild(b);
                    }
                    const clr = document.createElement('button');
                    clr.type = 'button'; clr.className = 'ic-dyn-chip'; clr.textContent = 'Clear Trace';
                    clr.addEventListener('click', () => { comp._wave = []; recompute(); });
                    grp.appendChild(clr);
                    dynBox.appendChild(grp);
                }
            }
        }

        function syncSidebarSummary() {
            const wrap = $('icActiveSummaryList');
            const badge = $('icBenchStatusBadge');
            if (!wrap || !badge) return;
            wrap.replaceChildren();

            const ics = currentDoc.components.filter(c => c.kind === 'ic');
            const lamps = currentDoc.components.filter(c => c.kind === 'lamp');
            const motors = currentDoc.components.filter(c => c.kind === 'motor');
            const faults = evalData.faults || [];
            const warnings = evalData.warnings || [];

            if (faults.length > 0) {
                badge.textContent = `🔥 ${faults.length} Fault${faults.length > 1 ? 's' : ''}!`;
                badge.style.color = '#ff5a52';
            } else if (evalData.anyReverse) {
                badge.textContent = '⚠ Reverse Polarity';
                badge.style.color = '#ff5a52';
            } else if (evalData.anyShort) {
                badge.textContent = '⚠ Power/GND Short';
                badge.style.color = '#ff5a52';
            } else if (warnings.length > 0) {
                badge.textContent = `⚠ ${warnings.length} Warning${warnings.length > 1 ? 's' : ''}`;
                badge.style.color = '#f6b944';
            } else if (ics.length > 0 && ics.every(c => evalData.icStates.get(c.id)?.powered)) {
                badge.textContent = '✓ All ICs Powered';
                badge.style.color = '#37e0a1';
            } else if (ics.length > 0) {
                badge.textContent = '⚡ Unpowered IC';
                badge.style.color = '#f6b944';
            } else {
                badge.textContent = '✓ Bench Ready';
                badge.style.color = '#3dd9ff';
            }

            // Show active component faults right at the top of the sidebar summary!
            for (const f of faults) {
                const row = document.createElement('div');
                row.className = 'ic-summary-item is-fault';
                row.innerHTML = `<span style="color:#fca5a5;"><strong>🔥 ${f.label || f.compId}</strong></span><strong style="color:#ff5a52;font-size:11px;">${f.message}</strong>`;
                row.style.cursor = 'pointer';
                row.addEventListener('click', () => {
                    selected = { kind: 'comp', id: f.compId };
                    syncInspector();
                    scheduleRender();
                });
                wrap.appendChild(row);
            }

            if (!ics.length && !lamps.length && !motors.length && !faults.length) {
                const empty = document.createElement('div');
                empty.className = 'ic-summary-item';
                empty.innerHTML = '<span>Empty Workbench</span><small style="color:#8fa0b5;">Place a Breadboard, 2D Part, IC, or Preset above</small>';
                wrap.appendChild(empty);
                return;
            }

            for (const mot of motors) {
                const mst = evalData.motorStates?.get(mot.id);
                const row = document.createElement('div');
                row.className = 'ic-summary-item';
                const statusHtml = mst?.overloaded
                    ? `<strong style="color:#ff5a52;">🔥 OVER-V (${mst.voltage.toFixed(1)}V)</strong>`
                    : mst?.spinning
                    ? `<strong style="color:#38bdf8;">⚙ ${mst.rpm} RPM (${mst.direction})</strong>`
                    : '<strong style="color:#8fa0b5;">0 RPM (IDLE)</strong>';
                row.innerHTML = `<span><strong>${mot.label || 'DC Motor'}</strong> · <small style="color:#96a5ba;">Actuator</small></span>${statusHtml}`;
                row.style.cursor = 'pointer';
                row.addEventListener('click', () => {
                    selected = { kind: 'comp', id: mot.id };
                    syncInspector();
                    scheduleRender();
                });
                wrap.appendChild(row);
            }

            for (const ic of ics) {
                const spec = IC_CATALOG[ic.model];
                const st = evalData.icStates.get(ic.id);
                const row = document.createElement('div');
                row.className = 'ic-summary-item';
                const statusText = st?.corrupted
                    ? `<strong style="color:#ff5a52;">🔥 ${st.reversePower ? 'Reverse Power' : `${st.supplyV?.toFixed(1)}V Fried`}</strong>`
                    : st?.overVoltageWarn
                    ? `<strong style="color:#f6b944;">⚠ ${st.supplyV?.toFixed(1)}V (>5.5V)</strong>`
                    : st?.powered
                    ? `<strong style="color:#37e0a1;">✓ ${st.msiSummary || `Powered (${(st.supplyV || 5).toFixed(1)}V)`}</strong>`
                    : `<strong style="color:#f6b944;">Unpowered (Pin ${spec.vccPin || 14}/${spec.gndPin || 7})</strong>`;
                const metaTag = spec.msi ? spec.gateType : `${spec.gateType} (${spec.fanIn}-in)`;
                row.innerHTML = `<span><strong>${ic.model}</strong> · <small style="color:#96a5ba;">${metaTag}</small></span>${statusText}`;
                row.style.cursor = 'pointer';
                row.addEventListener('click', () => {
                    selected = { kind: 'comp', id: ic.id };
                    syncInspector();
                    scheduleRender();
                });
                wrap.appendChild(row);
            }

            for (const lamp of lamps) {
                const lst = evalData.lampStates.get(lamp.id);
                const row = document.createElement('div');
                row.className = 'ic-summary-item';
                const statusHtml = lst?.overloaded
                    ? `<strong style="color:#ff5a52;">🔥 POP (${lst.currentMa?.toFixed(0)}mA)</strong>`
                    : lst?.lit
                    ? `<strong style="color:#37e0a1;">✓ ON (${(lst.currentMa || 12).toFixed(1)}mA)</strong>`
                    : lst?.reason === 'open_cathode'
                    ? '<strong style="color:#f6b944;">⚠ Open Cathode</strong>'
                    : lst?.reason === 'reverse_bias'
                    ? '<strong style="color:#ff5a52;">⚠ Reversed</strong>'
                    : '<strong style="color:#8fa0b5;">OFF</strong>';
                row.innerHTML = `<span><strong>${lamp.label || 'LED'}</strong> · <small style="color:#96a5ba;">5mm LED</small></span>${statusHtml}`;
                row.style.cursor = 'pointer';
                row.addEventListener('click', () => {
                    selected = { kind: 'comp', id: lamp.id };
                    syncInspector();
                    scheduleRender();
                });
                wrap.appendChild(row);
            }
        }

        function syncFooter() {
            const ics = currentDoc.components.filter(c => c.kind === 'ic');
            const poweredCount = ics.filter(c => evalData.icStates.get(c.id)?.powered).length;
            const switches = currentDoc.components.filter(c => ['switch', 'dip4', 'pushbutton', 'spdt'].includes(c.kind));
            const lampsLit = currentDoc.components.filter(c => (c.kind === 'lamp' && evalData.lampStates.get(c.id)?.lit) || (c.kind === 'rgb_led' && evalData.rgbStates?.get(c.id)?.lit)).length;

            if ($('icStatChips')) $('icStatChips').textContent = String(ics.length);
            if ($('icStatPowered')) $('icStatPowered').textContent = `${poweredCount}/${ics.length}`;
            if ($('icStatSwitches')) $('icStatSwitches').textContent = String(switches.length);
            if ($('icStatLamps')) $('icStatLamps').textContent = String(lampsLit);
            if ($('icStatWires')) $('icStatWires').textContent = String(currentDoc.wires.length);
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
            const faults = evalData.faults || [];
            const warnings = evalData.warnings || [];
            if (faults.length > 0) {
                statusEl.className = 'logic-status-err';
                statusEl.textContent = `🔥 Fault: ${faults[0].message}`;
            } else if (evalData.anyReverse) {
                statusEl.className = 'logic-status-err';
                statusEl.textContent = '⚠ Fault: VCC/GND Reverse Polarity';
            } else if (evalData.anyShort) {
                statusEl.className = 'logic-status-err';
                statusEl.textContent = '⚠ Fault: Power rail shorted to GND';
            } else if (warnings.length > 0) {
                statusEl.className = 'logic-status-warn';
                statusEl.textContent = `⚠ ${warnings[0].message}`;
            } else if (ics.length > 0 && poweredCount < ics.length) {
                statusEl.className = 'logic-status-warn';
                statusEl.textContent = '⚡ Connect VCC (4.0–5.5V) & GND (or enable Auto-Power)';
            } else {
                statusEl.className = 'logic-status-ok';
                statusEl.textContent = '✓ Bench Healthy';
            }
        }

        // Hit-testing helpers — strictly blocks breadboard holes covered by components or occupied by plugged legs!
        function findNearestPin(worldPt, maxDist = 14 / renderer.view.zoom) {
            // Build fast set of holes currently occupied by plugged-in component legs
            const occupiedHoles = new Set();
            if (evalData && evalData.pluggedPinMap) {
                for (const holeKey of evalData.pluggedPinMap.values()) {
                    occupiedHoles.add(holeKey);
                }
            }

            // Clamp world-space radii strictly below half of breadboard pitch (18px) so adjacent holes NEVER overlap!
            const pinMaxDist = Math.min(maxDist, 14);
            const bbMaxDist = Math.min(maxDist, (tool === 'wire' || wireStartPin) ? 12.5 : 10.5);

            // If cursor is directly over a non-breadboard component's body, NEVER grab a hidden breadboard hole underneath it!
            const cursorOverComp = isPointUnderComponent(currentDoc, worldPt);

            let bestNonBB = null;
            let bestNonBBDist = pinMaxDist;
            let bestBB = null;
            let bestBBDist = bbMaxDist;

            for (const p of evalData.pins.values()) {
                const d = Math.hypot(p.x - worldPt.x, p.y - worldPt.y);
                if (p.isBreadboardHole) {
                    if (cursorOverComp) continue;
                    if (d >= bestBBDist) continue;
                    if (occupiedHoles.has(p.key)) continue;
                    if (isPointUnderComponent(currentDoc, p)) continue;
                    bestBBDist = d;
                    bestBB = p;
                } else {
                    if (d >= bestNonBBDist) continue;
                    // Once a component pin is plugged into a breadboard socket, wire via the open holes of its strip!
                    // Prevents accidental wire grabs when trying to click/toggle/drag components on a breadboard.
                    if (evalData.pluggedPinMap && evalData.pluggedPinMap.has(p.key)) continue;
                    bestNonBBDist = d;
                    bestNonBB = p;
                }
            }
            return bestNonBB || bestBB;
        }

        function findHitComponent(worldPt) {
            const grabPad = Math.max(4, Math.min(8, 5 / (renderer.view.zoom || 1)));
            // Check non-breadboard components FIRST using their actual rotated visual footprint!
            for (let i = currentDoc.components.length - 1; i >= 0; i--) {
                const c = currentDoc.components[i];
                if (c.kind === 'breadboard') continue;
                if (isPointOnComponent(c, worldPt, grabPad)) return c;
            }
            // Then check breadboards underneath
            for (let i = currentDoc.components.length - 1; i >= 0; i--) {
                const c = currentDoc.components[i];
                if (c.kind !== 'breadboard') continue;
                if (isPointOnComponent(c, worldPt, 0)) return c;
            }
            return null;
        }

        function findHitWire(worldPt, tol = Math.max(7, Math.min(22, 10 / (renderer.view.zoom || 1)))) {
            return findClosestWire(currentDoc, evalData, worldPt, tol);
        }

        const isPlacementTool = t => Boolean(
            IC_CATALOG[t] || [
                'battery', 'battery9v', 'psu', 'breadboard', 'breadboard_mini',
                'switch', 'pushbutton', 'spdt', 'dip4', 'probe',
                'resistor', 'potentiometer', 'lamp', 'rgb_led',
                'motor', 'buzzer', 'npn', 'multimeter',
                'gnd', 'clock', 'seg7', 'seg7_10',
                'diode', 'zener', 'fuse', 'capacitor', 'capacitor_elec', 'inductor',
                'pnp', 'nmos', 'reg7805', 'relay', 'ldr', 'thermistor', 'bulb',
                'ic555', 'opamp',
                'coin3v', 'reg33', 'schottky', 'pmos', 'optocoupler',
                'dip4_bb', 'tilt', 'pir', 'tmp36', 'led_bar',
                'vib_motor', 'servo', 'l293d', 'scope_mini', 'func_gen', 'curr_src'
            ].includes(t)
        );

        // Canvas Pointer Interactions
        canvas.addEventListener('pointerdown', e => {
            if (e.button !== 0 && e.pointerType === 'mouse') {
                if (e.button === 2) {
                    wireStartPin = null;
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
                wireStartPin = null;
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
                if (snap) {
                    const bbSnap = snapCompToBreadboard(next, comp);
                    if (bbSnap) comp.position = { x: bbSnap.x, y: bbSnap.y };
                }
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

            // Unified visual-Z picking: wires on top of a breadboard are ALWAYS selectable,
            // components use their true rotated visual hitboxes, and open breadboard holes never steal wire/part clicks!
            const picked = pickElectronicsTarget(currentDoc, evalData, worldPt, {
                zoom: renderer.view.zoom,
                tool,
                wireStartPin,
                isTouch: e.pointerType === 'touch'
            });

            if (picked && picked.kind === 'pin') {
                const hitPin = picked.pin;
                if (wireStartPin && wireStartPin.key !== hitPin.key) {
                    const next = cloneICDoc(currentDoc);
                    if (connectICWire(next, wireStartPin.key, hitPin.key, [], { color: activeWireColor })) {
                        commitDoc(next);
                    }
                    wireStartPin = null;
                    recompute();
                    return;
                }
                wireStartPin = hitPin;
                dragState = {
                    type: 'wireDrag',
                    startPin: hitPin,
                    startClientX: e.clientX,
                    startClientY: e.clientY
                };
                scheduleRender();
                return;
            }

            // If we already have a wireStartPin and clicked on an existing wire, branch from that wire (T-junction)!
            if (wireStartPin && picked && picked.kind === 'wire') {
                const hitW = picked.wireHit;
                const targetKey = hitW.wire.from !== wireStartPin.key ? hitW.wire.from : hitW.wire.to;
                if (targetKey && targetKey !== wireStartPin.key) {
                    const next = cloneICDoc(currentDoc);
                    const jPt = hitW.verticalSegment
                        ? { x: hitW.segA.x, y: Math.round(worldPt.y / GRID) * GRID }
                        : { x: Math.round(worldPt.x / GRID) * GRID, y: hitW.segA.y };
                    if (connectICWire(next, wireStartPin.key, targetKey, [jPt], { color: activeWireColor })) {
                        commitDoc(next);
                    }
                    wireStartPin = null;
                    recompute();
                    return;
                }
            }

            wireStartPin = null;

            // In Wire mode, clicking empty space or a blocked hole under a component cancels wire drawing
            // instead of accidentally dragging the breadboard or toggling switches underneath!
            if (tool === 'wire') {
                scheduleRender();
                return;
            }

            // Wire hit (works even when the wire lies directly over a breadboard and its holes!)
            if (picked && picked.kind === 'wire') {
                const hitW = picked.wireHit;
                selected = { kind: 'wire', id: hitW.wire.id };
                hoverWireId = hitW.wire.id;
                hoverPinKey = null;
                hoverCompId = null;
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

            // Component hit (non-breadboard parts first, breadboard body last!)
            if (picked && picked.kind === 'comp') {
                const hitComp = picked.comp;
                selected = { kind: 'comp', id: hitComp.id };
                hoverCompId = hitComp.kind === 'breadboard' ? null : hitComp.id;
                canvas.style.cursor = 'grabbing';

                // Momentary Push Button press-and-hold!
                if (hitComp.kind === 'pushbutton' && !hitComp.latched) {
                    hitComp.pressed = true;
                    activePushBtnId = hitComp.id;
                    recompute();
                }

                // If dragging a breadboard, capture plugged-in child components so they travel smoothly with it!
                let pluggedChildren = [];
                if (hitComp.kind === 'breadboard' && evalData.pluggedPinMap) {
                    const childIds = new Set();
                    for (const [compPinKey, bbHoleKey] of evalData.pluggedPinMap.entries()) {
                        if (bbHoleKey.startsWith(hitComp.id + ':')) {
                            const cid = compPinKey.split(':')[0];
                            if (cid && cid !== hitComp.id) childIds.add(cid);
                        }
                    }
                    pluggedChildren = [...childIds]
                        .map(cid => currentDoc.components.find(c => c.id === cid))
                        .filter(Boolean)
                        .map(c => ({ id: c.id, origPos: { ...c.position } }));
                }

                dragState = {
                    type: 'moveComp',
                    id: hitComp.id,
                    isBreadboard: hitComp.kind === 'breadboard',
                    startClientX: e.clientX,
                    startClientY: e.clientY,
                    origPos: { ...hitComp.position },
                    pluggedChildren,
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
                const nextZoom = Math.max(0.22, Math.min(2.2, pinchState.zoom * (dist / pinchState.dist)));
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
                const picked = pickElectronicsTarget(currentDoc, evalData, worldPt, {
                    zoom: renderer.view.zoom,
                    tool,
                    wireStartPin,
                    isTouch: e.pointerType === 'touch'
                });
                const nextKey = (picked && picked.kind === 'pin') ? picked.pin.key : null;
                const hitW = (picked && picked.kind === 'wire') ? picked.wireHit : null;
                const nextWireId = hitW ? hitW.wire.id : null;
                const nextWireNet = hitW ? evalData.pinToNet.get(hitW.wire.from) : null;
                const nextCompId = (picked && picked.kind === 'comp' && picked.comp.kind !== 'breadboard')
                    ? picked.comp.id
                    : null;

                canvas.style.cursor = nextKey
                    ? 'crosshair'
                    : hitW
                    ? (hitW.verticalSegment ? 'ew-resize' : 'ns-resize')
                    : nextCompId
                    ? 'grab'
                    : 'default';

                if (nextKey !== hoverPinKey || nextWireId !== hoverWireId || nextCompId !== hoverCompId) {
                    hoverPinKey = nextKey;
                    hoverWireId = nextWireId;
                    hoverWireNetId = nextWireNet !== undefined ? nextWireNet : null;
                    hoverCompId = nextCompId;
                    scheduleRender();
                } else if (wireStartPin || isPlacementTool(tool) || hoverWireId) {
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
                const deadzone = dragState.isBreadboard ? 8 : 4;
                if (distPx > deadzone) {
                    dragState.moved = true;
                    if (activePushBtnId) {
                        const pb = currentDoc.components.find(c => c.id === activePushBtnId);
                        if (pb && !pb.latched) pb.pressed = false;
                        activePushBtnId = null;
                    }
                }
                if (!dragState.moved) return;

                const dx = (e.clientX - dragState.startClientX) / renderer.view.zoom;
                const dy = (e.clientY - dragState.startClientY) / renderer.view.zoom;
                const snap = $('icSnapToggle')?.checked && !e.shiftKey;
                const rawPos = { x: dragState.origPos.x + dx, y: dragState.origPos.y + dy };
                const nextPos = snapICPoint(rawPos, snap);
                const comp = currentDoc.components.find(c => c.id === dragState.id);
                if (comp) {
                    comp.position = nextPos;
                    dragState.snapHoles = null;
                    if (snap && comp.kind !== 'breadboard') {
                        // Use raw cursor-tracked position with a balanced 28px magnetic radius so sliding
                        // 1 breadboard hole over or pulling off the breadboard feels smooth and never sticky!
                        comp.position = { x: Math.round(rawPos.x), y: Math.round(rawPos.y) };
                        const bbSnap = snapCompToBreadboard(currentDoc, comp, 28);
                        if (bbSnap) {
                            comp.position = { x: bbSnap.x, y: bbSnap.y };
                            dragState.snapHoles = bbSnap.holes;
                        } else {
                            comp.position = nextPos;
                        }
                    }
                    const deltaX = comp.position.x - dragState.origPos.x;
                    const deltaY = comp.position.y - dragState.origPos.y;
                    if (dragState.pluggedChildren && dragState.pluggedChildren.length) {
                        for (const ch of dragState.pluggedChildren) {
                            const childComp = currentDoc.components.find(c => c.id === ch.id);
                            if (childComp) {
                                childComp.position = {
                                    x: ch.origPos.x + deltaX,
                                    y: ch.origPos.y + deltaY
                                };
                            }
                        }
                    }
                    evalData = evaluateICBench(currentDoc, hasTransientParts(currentDoc) ? { dt: 0.0005, recordWave: false } : undefined);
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

            if (activePushBtnId) {
                const pb = currentDoc.components.find(c => c.id === activePushBtnId);
                activePushBtnId = null;
                if (pb && !pb.latched && pb.pressed) {
                    pb.pressed = false;
                    recompute();
                }
            }

            if (!dragState) return;
            const action = dragState;
            dragState = null;
            const worldPt = renderer.world(e.clientX, e.clientY);

            if (action.type === 'wireDrag') {
                const pinRadius = (e.pointerType === 'touch' ? 24 : 16) / renderer.view.zoom;
                const wireRadius = (e.pointerType === 'touch' ? 14 : 8) / renderer.view.zoom;
                const endPin = findNearestPin(worldPt, pinRadius);
                if (endPin && endPin.key !== action.startPin.key) {
                    const next = cloneICDoc(currentDoc);
                    if (connectICWire(next, action.startPin.key, endPin.key, [], { color: activeWireColor })) {
                        commitDoc(next);
                        wireStartPin = null;
                        recompute();
                        return;
                    }
                }
                // Check if user dropped the wire onto an existing wire to create a T-junction branch!
                const hitW = findHitWire(worldPt, wireRadius);
                if (hitW) {
                    const targetKey = hitW.wire.from !== action.startPin.key ? hitW.wire.from : hitW.wire.to;
                    if (targetKey && targetKey !== action.startPin.key) {
                        const next = cloneICDoc(currentDoc);
                        const jPt = hitW.verticalSegment
                            ? { x: hitW.segA.x, y: Math.round(worldPt.y / GRID) * GRID }
                            : { x: Math.round(worldPt.x / GRID) * GRID, y: hitW.segA.y };
                        if (connectICWire(next, action.startPin.key, targetKey, [jPt], { color: activeWireColor })) {
                            commitDoc(next);
                            wireStartPin = null;
                            recompute();
                            return;
                        }
                    }
                }
                const distPx = Math.hypot(e.clientX - action.startClientX, e.clientY - action.startClientY);
                if (distPx > 10) {
                    wireStartPin = null;
                }
                scheduleRender();
                return;
            }

            if (action.type === 'moveComp') {
                if (action.moved) {
                    autoConnectDroppedComponent(currentDoc, action.id);
                    const movedDoc = cloneICDoc(currentDoc);
                    currentDoc = action.baseDoc;
                    commitDoc(movedDoc);
                } else {
                    const comp = currentDoc.components.find(c => c.id === action.id);
                    if (comp && comp.kind === 'switch') {
                        const next = cloneICDoc(currentDoc);
                        const tc = next.components.find(c => c.id === action.id);
                        if (tc) { tc.closed = !tc.closed; commitDoc(next); }
                    } else if (comp && comp.kind === 'spdt') {
                        const next = cloneICDoc(currentDoc);
                        const tc = next.components.find(c => c.id === action.id);
                        if (tc) { tc.positionThrow = tc.positionThrow === 'right' ? 'left' : 'right'; commitDoc(next); }
                    } else if (comp && comp.kind === 'pushbutton' && comp.latched) {
                        const next = cloneICDoc(currentDoc);
                        const tc = next.components.find(c => c.id === action.id);
                        if (tc) { tc.pressed = !tc.pressed; commitDoc(next); }
                    } else if (comp && comp.kind === 'fuse' && comp.blown) {
                        const next = cloneICDoc(currentDoc);
                        const tc = next.components.find(c => c.id === action.id);
                        if (tc) { tc.blown = false; commitDoc(next); }
                    } else if (comp && comp.kind === 'multimeter') {
                        const next = cloneICDoc(currentDoc);
                        const tc = next.components.find(c => c.id === action.id);
                        if (tc) {
                            const modes = ['V', 'V_ac', 'mA', 'mA_ac', 'ohm'];
                            tc.mode = modes[(modes.indexOf(tc.mode || 'V') + 1) % modes.length];
                            commitDoc(next);
                        }
                    } else if (comp && comp.kind === 'psu') {
                        // Direct on-bench clicks on the PSU front panel:
                        //   • OUTPUT ON / STANDBY switch (x=136..364, y=-3..+59)
                        //   • M1 (5.0V), M2 (12.0V), M3 (15.0V), M4 (24.0V) preset memory keys (y=-54..-18)
                        const dx = worldPt.x - comp.position.x;
                        const dy = worldPt.y - comp.position.y;
                        const rot = ((comp.rotation || 0) % 360 + 360) % 360;
                        const rad = (-rot * Math.PI) / 180;
                        const lx = dx * Math.cos(rad) - dy * Math.sin(rad);
                        const ly = dx * Math.sin(rad) + dy * Math.cos(rad);
                        if (lx >= 136 && lx <= 364 && ly >= -3 && ly <= 59) {
                            const next = cloneICDoc(currentDoc);
                            const tc = next.components.find(c => c.id === action.id);
                            if (tc) { tc.enabled = !(tc.enabled !== false); commitDoc(next); }
                        } else if (ly >= -54 && ly <= -18) {
                            const memKeys = [[151, 5.0], [217, 12.0], [283, 15.0], [349, 24.0]];
                            for (const [mx, mv] of memKeys) {
                                if (Math.abs(lx - mx) <= 29) {
                                    const next = cloneICDoc(currentDoc);
                                    const tc = next.components.find(c => c.id === action.id);
                                    if (tc) { tc.voltage = mv; tc.enabled = true; commitDoc(next); }
                                    break;
                                }
                            }
                        }
                    } else if (comp && comp.kind === 'clock') {
                        const next = cloneICDoc(currentDoc);
                        const tc = next.components.find(c => c.id === action.id);
                        if (tc) { tc.value = tc.value ? 0 : 1; commitDoc(next); }
                    } else if (comp && comp.kind === 'dip4') {
                        const next = cloneICDoc(currentDoc);
                        const tc = next.components.find(c => c.id === action.id);
                        if (tc) {
                            if (!Array.isArray(tc.bits) || tc.bits.length !== 4) tc.bits = [0, 0, 0, 0];
                            const dx = worldPt.x - comp.position.x;
                            const dy = worldPt.y - comp.position.y;
                            const rot = ((comp.rotation || 0) % 360 + 360) % 360;
                            const rad = (-rot * Math.PI) / 180;
                            const localY = dx * Math.sin(rad) + dy * Math.cos(rad);
                            const idx = localY < -36 ? 0 : localY < 0 ? 1 : localY < 36 ? 2 : 3;
                            tc.bits[idx] = tc.bits[idx] ? 0 : 1;
                            commitDoc(next);
                        }
                    } else if (comp && comp.kind === 'dip4_bb') {
                        const next = cloneICDoc(currentDoc);
                        const tc = next.components.find(c => c.id === action.id);
                        if (tc) {
                            if (!Array.isArray(tc.bits) || tc.bits.length !== 4) tc.bits = [0, 0, 0, 0];
                            const dx = worldPt.x - comp.position.x;
                            const dy = worldPt.y - comp.position.y;
                            const rot = ((comp.rotation || 0) % 360 + 360) % 360;
                            const rad = (-rot * Math.PI) / 180;
                            const localX = dx * Math.cos(rad) - dy * Math.sin(rad);
                            const idx = localX < -36 ? 0 : localX < 0 ? 1 : localX < 36 ? 2 : 3;
                            tc.bits[idx] = tc.bits[idx] ? 0 : 1;
                            commitDoc(next);
                        }
                    } else if (comp && comp.kind === 'tilt') {
                        const next = cloneICDoc(currentDoc);
                        const tc = next.components.find(c => c.id === action.id);
                        if (tc) { tc.tilted = !tc.tilted; commitDoc(next); }
                    } else if (comp && comp.kind === 'pir') {
                        const next = cloneICDoc(currentDoc);
                        const tc = next.components.find(c => c.id === action.id);
                        if (tc) { tc.motion = !tc.motion; commitDoc(next); }
                    }
                }
                return;
            }

            if (action.type === 'moveWire') {
                if (action.moved) {
                    const movedDoc = cloneICDoc(currentDoc);
                    currentDoc = action.baseDoc;
                    commitDoc(movedDoc);
                }
            }
        }

        const abandonELDrag = () => {
            activePointers.clear();
            pinchState = null;
            if (activePushBtnId) {
                const pb = currentDoc.components.find(c => c.id === activePushBtnId);
                activePushBtnId = null;
                if (pb && pb.pressed) {
                    pb.pressed = false;
                    recompute({ signalOnly: true });
                }
            }
            if (dragState) {
                dragState = null;
                scheduleRender();
            }
        };
        canvas.addEventListener('pointerup', finishPointer);
        window.addEventListener('pointerup', e => {
            if (dragState && dragState.type !== 'toolbarDrag') finishPointer(e);
        });
        canvas.addEventListener('pointercancel', abandonELDrag);
        canvas.addEventListener('lostpointercapture', abandonELDrag);
        window.addEventListener('pointercancel', abandonELDrag);
        window.addEventListener('blur', abandonELDrag);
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
                hoverCompId = null;
                hoverWireId = null;
                hoverWireNetId = null;
                scheduleRender();
            }
        });
        canvas.addEventListener('contextmenu', e => e.preventDefault());

        canvas.addEventListener('wheel', e => {
            e.preventDefault();
            const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
            const nextZoom = Math.max(0.22, Math.min(2.2, renderer.view.zoom * factor));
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

            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
                e.preventDefault();
                $('icSaveJsonBtn')?.click();
                return;
            }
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
            if (e.key === 'Delete' || e.key === 'Backspace') {
                if (selected) {
                    e.preventDefault();
                    deleteSelected();
                }
                return;
            }
            if (e.key === 'Escape') {
                wireStartPin = null;
                if (tool !== 'select') setTool('select');
                scheduleRender();
                return;
            }
            if (e.key === ' ' && selected && selected.kind === 'comp') {
                e.preventDefault();
                $('icToggleSelectedBtn')?.click();
            }
        });

        // Unified Clock Rate Interval (0.5–4 Hz)
        let elClockFreqHz = Math.max(0.5, Math.min(4, Number($('icClkFreqSelect')?.value) || 1));
        let elClockTimerId = null;
        function restartElClockInterval() {
            if (elClockTimerId) {
                clearInterval(elClockTimerId);
                elClockTimerId = null;
            }
            const halfPeriodMs = Math.max(100, Math.round(500 / elClockFreqHz));
            elClockTimerId = setInterval(() => {
                if (document.hidden) return;
                if (icMain.hidden || (dragState && dragState.moved)) return;
                const clocks = currentDoc.components.filter(c => c.kind === 'clock' && c.running !== false);
                if (!clocks.length) return;
                for (const clk of clocks) {
                    clk.value = clk.value ? 0 : 1;
                }
                recompute({ skipInspectorRebuild: true });
            }, halfPeriodMs);
        }
        $('icClkFreqSelect')?.addEventListener('change', e => {
            elClockFreqHz = Math.max(0.5, Math.min(4, Number(e.target.value) || 1));
            restartElClockInterval();
        });
        restartElClockInterval();

        renderer.onResize = () => {
            renderPaletteThumbnails();
            scheduleRender();
        };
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
        BENCH_2D_PRESETS,
        WIRE_PALETTE,
        blankICDoc,
        cloneICDoc,
        syncNextUidFromDoc,
        createICComponent,
        getComponentPins,
        getComponentBounds,
        getComponentOcclusionLocalRect,
        isPointOnComponent,
        isPointUnderComponent,
        isBreadboardHoleAccessible,
        findClosestWire,
        pickElectronicsTarget,
        snapCompToBreadboard,
        connectICWire,
        tidyAllWires,
        routeICWire,
        computeICWireGeometry,
        evaluateICBench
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
