(function (root) {
    'use strict';

    // =========================================================================
    // COMPLETE 74xx SERIES TTL/CMOS IC EXTENSION PACK FOR LOGIC IC LAB
    // Adds 46 authentic 74xx DIP-14, DIP-16, DIP-20 & DIP-24 ICs (77 total 74xx)
    // =========================================================================

    const QUAD_STD = type => [
        { id: 'G1', type, inputs: [1, 2], output: 3, gx: -60, gy: 25, dir: 1 },
        { id: 'G2', type, inputs: [4, 5], output: 6, gx: 42, gy: 25, dir: 1 },
        { id: 'G3', type, inputs: [10, 9], output: 8, gx: 68, gy: -25, dir: 1 },
        { id: 'G4', type, inputs: [13, 12], output: 11, gx: -36, gy: -25, dir: 1 }
    ];

    const QUAD_REV = type => [
        { id: 'G1', type, inputs: [2, 3], output: 1, gx: -68, gy: 25, dir: -1 },
        { id: 'G2', type, inputs: [5, 6], output: 4, gx: 36, gy: 25, dir: -1 },
        { id: 'G3', type, inputs: [9, 8], output: 10, gx: 68, gy: -25, dir: -1 },
        { id: 'G4', type, inputs: [12, 11], output: 13, gx: -36, gy: -25, dir: -1 }
    ];

    const HEX_GATES = type => [
        { id: 'G1', type, inputs: [1], output: 2, gx: -90, gy: 26, dir: 1 },
        { id: 'G2', type, inputs: [3], output: 4, gx: -18, gy: 26, dir: 1 },
        { id: 'G3', type, inputs: [5], output: 6, gx: 54, gy: 26, dir: 1 },
        { id: 'G4', type, inputs: [9], output: 8, gx: 90, gy: -26, dir: 1 },
        { id: 'G5', type, inputs: [11], output: 10, gx: 18, gy: -26, dir: 1 },
        { id: 'G6', type, inputs: [13], output: 12, gx: -54, gy: -26, dir: 1 }
    ];

    const DUAL_4IN = type => [
        { id: 'G1', type, inputs: [1, 2, 4, 5], output: 6, gx: 0, gy: 24, dir: 1 },
        { id: 'G2', type, inputs: [9, 10, 12, 13], output: 8, gx: 0, gy: -24, dir: 1 }
    ];

    const SINGLE_8IN_NAND = [
        { id: 'G1', type: 'NAND', inputs: [1, 2, 3, 4, 5, 6, 11, 12], output: 8, gx: 10, gy: 0, dir: 1 }
    ];

    const TRIPLE_3IN_OR_4075 = [
        { id: 'G1', type: 'OR', inputs: [3, 4, 5], output: 6, gx: 10, gy: 24, dir: 1 },
        { id: 'G2', type: 'OR', inputs: [1, 2, 8], output: 9, gx: 0, gy: 0, dir: 1 },
        { id: 'G3', type: 'OR', inputs: [11, 12, 13], output: 10, gx: -10, gy: -24, dir: 1 }
    ];

    const TT74190_UP = [1, 2, 3, 4, 5, 6, 7, 8, 9, 0, 9, 4, 9, 0, 9, 0];
    const TT74190_DN = [9, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 3, 4, 5, 6];
    const TT7444_GRAY = [2, 6, 7, 5, 4, 12, 13, 15, 14, 10];

    // Standard BCD-to-7-Segment lookup (bit0=a, bit1=b, bit2=c, bit3=d, bit4=e, bit5=f, bit6=g)
    const SEG7_TABLE = [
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
        0b1011000, // 10 (7447 tail c)
        0b1001100, // 11
        0b1100010, // 12
        0b1101001, // 13
        0b1111000, // 14
        0b0000000  // 15 (blank)
    ];

    const EXTRA_74XX_CATALOG = {
        // ---- Additional Basic, Multi-Input, Schmitt & Buffer Gates ----
        '7401': {
            model: '7401', partNumber: 'SN74LS01N',
            description: 'Quad 2-Input NAND Gate (Open-Collector · Reversed Pinout)',
            gateType: 'NAND-OC', fanIn: 2, pinCount: 14, vccPin: 14, gndPin: 7, iccMa: 4.4, tpdNs: 12,
            openCollector: true,
            gates: QUAD_REV('NAND')
        },
        '7403': {
            model: '7403', partNumber: 'SN74LS03N',
            description: 'Quad 2-Input NAND Gate (Open-Collector · Standard Pinout)',
            gateType: 'NAND-OC', fanIn: 2, pinCount: 14, vccPin: 14, gndPin: 7, iccMa: 4.4, tpdNs: 12,
            openCollector: true,
            gates: QUAD_STD('NAND')
        },
        '7405': {
            model: '7405', partNumber: 'SN74LS05N',
            description: 'Hex Inverter (6× Open-Collector NOT Gates)',
            gateType: 'NOT-OC', fanIn: 1, pinCount: 14, vccPin: 14, gndPin: 7, iccMa: 6.6, tpdNs: 12,
            openCollector: true,
            gates: HEX_GATES('NOT')
        },
        '7406': {
            model: '7406', partNumber: 'SN7406N',
            description: 'Hex Inverting Buffer / High-Voltage Driver (30V OC)',
            gateType: 'INV-DRV', fanIn: 1, pinCount: 14, vccPin: 14, gndPin: 7, iccMa: 18.0, tpdNs: 15,
            openCollector: true,
            gates: HEX_GATES('NOT')
        },
        '7407': {
            model: '7407', partNumber: 'SN7407N',
            description: 'Hex Non-Inverting Buffer / High-Voltage Driver',
            gateType: 'BUF-DRV', fanIn: 1, pinCount: 14, vccPin: 14, gndPin: 7, iccMa: 16.0, tpdNs: 14,
            openCollector: true,
            gates: HEX_GATES('BUF')
        },
        '7414': {
            model: '7414', partNumber: 'SN74LS14N',
            description: 'Hex Schmitt-Trigger Inverter (Noise-Immune Hysteresis)',
            gateType: 'SCHMITT', fanIn: 1, pinCount: 14, vccPin: 14, gndPin: 7, iccMa: 12.0, tpdNs: 15,
            gates: HEX_GATES('NOT')
        },
        '7420': {
            model: '7420', partNumber: 'SN74LS20N',
            description: 'Dual 4-Input NAND Gate',
            gateType: '4-NAND', fanIn: 4, pinCount: 14, vccPin: 14, gndPin: 7, iccMa: 2.2, tpdNs: 10,
            gates: DUAL_4IN('NAND')
        },
        '7421': {
            model: '7421', partNumber: 'SN74LS21N',
            description: 'Dual 4-Input AND Gate',
            gateType: '4-AND', fanIn: 4, pinCount: 14, vccPin: 14, gndPin: 7, iccMa: 3.2, tpdNs: 10,
            gates: DUAL_4IN('AND')
        },
        '7425': {
            model: '7425', partNumber: 'SN7425N',
            description: 'Dual 4-Input NOR Gate with Active-High Strobe (1G, 2G)',
            gateType: '4-NOR-G', fanIn: 5, pinCount: 14, vccPin: 14, gndPin: 7, iccMa: 9.0, tpdNs: 13,
            msi: true,
            pinLabels: {
                1: '1A', 2: '1B', 3: '1G', 4: '1C', 5: '1D', 6: '1Y', 7: 'GND',
                8: '2Y', 9: '2A', 10: '2B', 11: '2G', 12: '2C', 13: '2D', 14: 'VCC'
            },
            outputs: [6, 8], gates: []
        },
        '7430': {
            model: '7430', partNumber: 'SN74LS30N',
            description: 'Single 8-Input Positive NAND Gate',
            gateType: '8-NAND', fanIn: 8, pinCount: 14, vccPin: 14, gndPin: 7, iccMa: 1.5, tpdNs: 13,
            gates: SINGLE_8IN_NAND
        },
        '74132': {
            model: '74132', partNumber: 'SN74LS132N',
            description: 'Quad 2-Input NAND Schmitt Trigger',
            gateType: 'SCH-NAND', fanIn: 2, pinCount: 14, vccPin: 14, gndPin: 7, iccMa: 11.0, tpdNs: 15,
            gates: QUAD_STD('NAND')
        },

        // ---- 3-State Bus Buffers & Transceivers ----
        '74125': {
            model: '74125', partNumber: 'SN74LS125AN',
            description: 'Quad 3-State Bus Buffer (Active-Low Output Enable OE\')',
            gateType: '4×3ST-L', fanIn: 2, pinCount: 14, vccPin: 14, gndPin: 7, iccMa: 16.0, tpdNs: 12,
            msi: true,
            pinLabels: {
                1: '1OE\'', 2: '1A', 3: '1Y', 4: '2OE\'', 5: '2A', 6: '2Y', 7: 'GND',
                8: '3Y', 9: '3A', 10: '3OE\'', 11: '4Y', 12: '4A', 13: '4OE\'', 14: 'VCC'
            },
            outputs: [3, 6, 8, 11], gates: []
        },
        '74126': {
            model: '74126', partNumber: 'SN74LS126AN',
            description: 'Quad 3-State Bus Buffer (Active-High Output Enable OE)',
            gateType: '4×3ST-H', fanIn: 2, pinCount: 14, vccPin: 14, gndPin: 7, iccMa: 16.0, tpdNs: 12,
            msi: true,
            pinLabels: {
                1: '1OE', 2: '1A', 3: '1Y', 4: '2OE', 5: '2A', 6: '2Y', 7: 'GND',
                8: '3Y', 9: '3A', 10: '3OE', 11: '4Y', 12: '4A', 13: '4OE', 14: 'VCC'
            },
            outputs: [3, 6, 8, 11], gates: []
        },
        '74244': {
            model: '74244', partNumber: 'SN74LS244N',
            description: 'Octal 3-State Non-Inverting Bus Buffer / Line Driver (20-Pin)',
            gateType: '8B-BUF', fanIn: 10, pinCount: 20, vccPin: 20, gndPin: 10, iccMa: 27.0, tpdNs: 12,
            msi: true,
            pinLabels: {
                1: '1G\'', 2: '1A1', 3: '2Y4', 4: '1A2', 5: '2Y3', 6: '1A3', 7: '2Y2', 8: '1A4', 9: '2Y1', 10: 'GND',
                11: '2A1', 12: '1Y4', 13: '2A2', 14: '1Y3', 15: '2A3', 16: '1Y2', 17: '2A4', 18: '1Y1', 19: '2G\'', 20: 'VCC'
            },
            outputs: [18, 16, 14, 12, 9, 7, 5, 3], gates: []
        },
        '74245': {
            model: '74245', partNumber: 'SN74LS245N',
            description: 'Octal Bidirectional Bus Transceiver (DIR: 1=A→B, 0=B→A · OE\')',
            gateType: '8B-XCVR', fanIn: 10, pinCount: 20, vccPin: 20, gndPin: 10, iccMa: 42.0, tpdNs: 12,
            msi: true,
            pinLabels: {
                1: 'DIR', 2: 'A0', 3: 'A1', 4: 'A2', 5: 'A3', 6: 'A4', 7: 'A5', 8: 'A6', 9: 'A7', 10: 'GND',
                11: 'B7', 12: 'B6', 13: 'B5', 14: 'B4', 15: 'B3', 16: 'B2', 17: 'B1', 18: 'B0', 19: 'OE\'', 20: 'VCC'
            },
            pinRoles: {
                2: 'io', 3: 'io', 4: 'io', 5: 'io', 6: 'io', 7: 'io', 8: 'io', 9: 'io',
                11: 'io', 12: 'io', 13: 'io', 14: 'io', 15: 'io', 16: 'io', 17: 'io', 18: 'io'
            },
            outputs: [2, 3, 4, 5, 6, 7, 8, 9, 11, 12, 13, 14, 15, 16, 17, 18], gates: []
        },

        // ---- Decoders, 7-Segment Drivers, Encoders & Multiplexers ----
        '7442': {
            model: '7442', partNumber: 'SN74LS42N',
            description: 'BCD-to-Decimal (4-to-10) Line Decoder (Active-Low Y0\'–Y9\')',
            gateType: 'BCD-DEC', fanIn: 4, pinCount: 16, vccPin: 16, gndPin: 8, iccMa: 14.0, tpdNs: 17,
            msi: true,
            pinLabels: {
                1: 'Y0\'', 2: 'Y1\'', 3: 'Y2\'', 4: 'Y3\'', 5: 'Y4\'', 6: 'Y5\'', 7: 'Y6\'', 8: 'GND',
                9: 'Y7\'', 10: 'Y8\'', 11: 'Y9\'', 12: 'D', 13: 'C', 14: 'B', 15: 'A', 16: 'VCC'
            },
            outputs: [1, 2, 3, 4, 5, 6, 7, 9, 10, 11], gates: []
        },
        '7447': {
            model: '7447', partNumber: 'SN74LS47N',
            description: 'BCD-to-7-Segment Decoder/Driver (Active-Low · Common Anode)',
            gateType: 'BCD-7S-L', fanIn: 7, pinCount: 16, vccPin: 16, gndPin: 8, iccMa: 13.0, tpdNs: 35,
            msi: true,
            pinLabels: {
                1: 'B', 2: 'C', 3: 'LT\'', 4: 'BI\'', 5: 'RBI\'', 6: 'D', 7: 'A', 8: 'GND',
                9: 'e\'', 10: 'd\'', 11: 'c\'', 12: 'b\'', 13: 'a\'', 14: 'g\'', 15: 'f\'', 16: 'VCC'
            },
            pinRoles: { 4: 'io' },
            openCollectorPins: [4],
            outputs: [13, 12, 11, 10, 9, 15, 14, 4], gates: []
        },
        '7448': {
            model: '7448', partNumber: 'SN74LS48N',
            description: 'BCD-to-7-Segment Decoder/Driver (Active-High · Common Cathode)',
            gateType: 'BCD-7S-H', fanIn: 7, pinCount: 16, vccPin: 16, gndPin: 8, iccMa: 25.0, tpdNs: 35,
            msi: true,
            pinLabels: {
                1: 'B', 2: 'C', 3: 'LT\'', 4: 'BI\'', 5: 'RBI\'', 6: 'D', 7: 'A', 8: 'GND',
                9: 'e', 10: 'd', 11: 'c', 12: 'b', 13: 'a', 14: 'g', 15: 'f', 16: 'VCC'
            },
            pinRoles: { 4: 'io' },
            openCollectorPins: [4],
            outputs: [13, 12, 11, 10, 9, 15, 14, 4], gates: []
        },
        '74139': {
            model: '74139', partNumber: 'SN74LS139N',
            description: 'Dual 2-to-4 Line Decoder / Demultiplexer (Active-Low)',
            gateType: '2×DEC2:4', fanIn: 6, pinCount: 16, vccPin: 16, gndPin: 8, iccMa: 11.0, tpdNs: 16,
            msi: true,
            pinLabels: {
                1: '1G\'', 2: '1A', 3: '1B', 4: '1Y0\'', 5: '1Y1\'', 6: '1Y2\'', 7: '1Y3\'', 8: 'GND',
                9: '2Y3\'', 10: '2Y2\'', 11: '2Y1\'', 12: '2Y0\'', 13: '2B', 14: '2A', 15: '2G\'', 16: 'VCC'
            },
            outputs: [4, 5, 6, 7, 12, 11, 10, 9], gates: []
        },
        '74147': {
            model: '74147', partNumber: 'SN74LS147N',
            description: '10-to-4 Priority Encoder (Decimal-to-BCD · Active-Low)',
            gateType: 'ENC 10:4', fanIn: 9, pinCount: 16, vccPin: 16, gndPin: 8, iccMa: 12.0, tpdNs: 14,
            msi: true,
            pinLabels: {
                1: 'I4\'', 2: 'I5\'', 3: 'I6\'', 4: 'I7\'', 5: 'I8\'', 6: 'C\'', 7: 'B\'', 8: 'GND',
                9: 'A\'', 10: 'I9\'', 11: 'I1\'', 12: 'I2\'', 13: 'I3\'', 14: 'D\'', 15: 'NC', 16: 'VCC'
            },
            outputs: [9, 7, 6, 14], gates: []
        },
        '74153': {
            model: '74153', partNumber: 'SN74LS153N',
            description: 'Dual 4-to-1 Data Selector / Multiplexer with Strobe',
            gateType: '2×MUX4:1', fanIn: 12, pinCount: 16, vccPin: 16, gndPin: 8, iccMa: 10.0, tpdNs: 14,
            msi: true,
            pinLabels: {
                1: '1G\'', 2: 'S1', 3: '1C3', 4: '1C2', 5: '1C1', 6: '1C0', 7: '1Y', 8: 'GND',
                9: '2Y', 10: '2C0', 11: '2C1', 12: '2C2', 13: '2C3', 14: 'S0', 15: '2G\'', 16: 'VCC'
            },
            outputs: [7, 9], gates: []
        },
        '74154': {
            model: '74154', partNumber: 'SN74LS154N',
            description: '4-to-16 Line Decoder / Demultiplexer (Active-Low · 24-Pin)',
            gateType: 'DEC 4:16', fanIn: 6, pinCount: 24, vccPin: 24, gndPin: 12, iccMa: 14.0, tpdNs: 20,
            msi: true,
            pinLabels: {
                1: 'Y0\'', 2: 'Y1\'', 3: 'Y2\'', 4: 'Y3\'', 5: 'Y4\'', 6: 'Y5\'', 7: 'Y6\'', 8: 'Y7\'',
                9: 'Y8\'', 10: 'Y9\'', 11: 'Y10\'', 12: 'GND', 13: 'Y11\'', 14: 'Y12\'', 15: 'Y13\'', 16: 'Y14\'',
                17: 'Y15\'', 18: 'G1\'', 19: 'G2\'', 20: 'D', 21: 'C', 22: 'B', 23: 'A', 24: 'VCC'
            },
            outputs: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 14, 15, 16, 17], gates: []
        },
        '74155': {
            model: '74155', partNumber: 'SN74LS155N',
            description: 'Dual 2-to-4 Decoder / 3-to-8 Demultiplexer (Active-Low)',
            gateType: '2×DEMUX', fanIn: 6, pinCount: 16, vccPin: 16, gndPin: 8, iccMa: 10.0, tpdNs: 18,
            msi: true,
            pinLabels: {
                1: '1C', 2: '1G\'', 3: 'B', 4: '1Y3\'', 5: '1Y2\'', 6: '1Y1\'', 7: '1Y0\'', 8: 'GND',
                9: '2Y0\'', 10: '2Y1\'', 11: '2Y2\'', 12: '2Y3\'', 13: 'A', 14: '2G\'', 15: '2C\'', 16: 'VCC'
            },
            outputs: [7, 6, 5, 4, 9, 10, 11, 12], gates: []
        },
        '74251': {
            model: '74251', partNumber: 'SN74LS251N',
            description: '8-to-1 Data Multiplexer with 3-State Outputs (Y, Y\')',
            gateType: 'MUX8-3ST', fanIn: 12, pinCount: 16, vccPin: 16, gndPin: 8, iccMa: 10.0, tpdNs: 16,
            msi: true,
            pinLabels: {
                1: 'D3', 2: 'D2', 3: 'D1', 4: 'D0', 5: 'Y', 6: 'Y\'', 7: 'OE\'', 8: 'GND',
                9: 'S2', 10: 'S1', 11: 'S0', 12: 'D7', 13: 'D6', 14: 'D5', 15: 'D4', 16: 'VCC'
            },
            outputs: [5, 6], gates: []
        },

        // ---- Flip-Flops, Octal Registers & Transparent Latches ----
        '7473': {
            model: '7473', partNumber: 'SN74LS73AN',
            description: 'Dual Negative-Edge J-K Flip-Flop w/ Clear (Pin 4=VCC, 11=GND)',
            gateType: '2×JK-FF', fanIn: 8, pinCount: 14, vccPin: 4, gndPin: 11, iccMa: 6.0, tpdNs: 20,
            msi: true,
            pinLabels: {
                1: '1CLK', 2: '1CLR\'', 3: '1K', 4: 'VCC', 5: '2CLK', 6: '2CLR\'', 7: '2J',
                8: '2Q\'', 9: '2Q', 10: '2K', 11: 'GND', 12: '1Q', 13: '1Q\'', 14: '1J'
            },
            outputs: [12, 13, 9, 8], gates: []
        },
        '74107': {
            model: '74107', partNumber: 'SN74LS107AN',
            description: 'Dual Negative-Edge J-K Flip-Flop w/ Clear (Std Pin 14/7 Power)',
            gateType: '2×JK-FF', fanIn: 8, pinCount: 14, vccPin: 14, gndPin: 7, iccMa: 6.0, tpdNs: 20,
            msi: true,
            pinLabels: {
                1: '1J', 2: '1Q\'', 3: '1Q', 4: '1K', 5: '2Q', 6: '2Q\'', 7: 'GND',
                8: '2J', 9: '2CLK', 10: '2CLR\'', 11: '2K', 12: '1CLK', 13: '1CLR\'', 14: 'VCC'
            },
            outputs: [3, 2, 5, 6], gates: []
        },
        '74109': {
            model: '74109', partNumber: 'SN74LS109AN',
            description: 'Dual Positive-Edge J-K\' Flip-Flop w/ Preset & Clear',
            gateType: '2×JK\'-FF', fanIn: 10, pinCount: 16, vccPin: 16, gndPin: 8, iccMa: 6.0, tpdNs: 18,
            msi: true,
            pinLabels: {
                1: '1CLR\'', 2: '1J', 3: '1K\'', 4: '1CLK', 5: '1PRE\'', 6: '1Q', 7: '1Q\'', 8: 'GND',
                9: '2Q\'', 10: '2Q', 11: '2PRE\'', 12: '2CLK', 13: '2K\'', 14: '2J', 15: '2CLR\'', 16: 'VCC'
            },
            outputs: [6, 7, 10, 9], gates: []
        },
        '74112': {
            model: '74112', partNumber: 'SN74LS112AN',
            description: 'Dual Negative-Edge J-K Flip-Flop w/ Preset & Clear (Std Power)',
            gateType: '2×JK-FF', fanIn: 10, pinCount: 16, vccPin: 16, gndPin: 8, iccMa: 6.0, tpdNs: 16,
            msi: true,
            pinLabels: {
                1: '1CLK', 2: '1K', 3: '1J', 4: '1PRE\'', 5: '1Q', 6: '1Q\'', 7: '2Q\'', 8: 'GND',
                9: '2Q', 10: '2PRE\'', 11: '2J', 12: '2K', 13: '2CLK', 14: '2CLR\'', 15: '1CLR\'', 16: 'VCC'
            },
            outputs: [5, 6, 9, 7], gates: []
        },
        '74174': {
            model: '74174', partNumber: 'SN74LS174N',
            description: 'Hex D Flip-Flop (6-Bit Parallel Register w/ Master Clear)',
            gateType: '6B-REG', fanIn: 8, pinCount: 16, vccPin: 16, gndPin: 8, iccMa: 16.0, tpdNs: 20,
            msi: true,
            pinLabels: {
                1: 'CLR\'', 2: 'Q1', 3: 'D1', 4: 'D2', 5: 'Q2', 6: 'D3', 7: 'Q3', 8: 'GND',
                9: 'CLK', 10: 'Q4', 11: 'D4', 12: 'Q5', 13: 'D5', 14: 'D6', 15: 'Q6', 16: 'VCC'
            },
            outputs: [2, 5, 7, 10, 12, 15], gates: []
        },
        '74273': {
            model: '74273', partNumber: 'SN74LS273N',
            description: 'Octal D Flip-Flop (8-Bit Register w/ Async Clear · 20-Pin)',
            gateType: '8B-REG', fanIn: 10, pinCount: 20, vccPin: 20, gndPin: 10, iccMa: 18.0, tpdNs: 18,
            msi: true,
            pinLabels: {
                1: 'CLR\'', 2: 'Q0', 3: 'D0', 4: 'D1', 5: 'Q1', 6: 'Q2', 7: 'D2', 8: 'D3', 9: 'Q3', 10: 'GND',
                11: 'CLK', 12: 'Q4', 13: 'D4', 14: 'D5', 15: 'Q5', 16: 'Q6', 17: 'D6', 18: 'D7', 19: 'Q7', 20: 'VCC'
            },
            outputs: [2, 5, 6, 9, 12, 15, 16, 19], gates: []
        },
        '74373': {
            model: '74373', partNumber: 'SN74LS373N',
            description: 'Octal Transparent D-Type Latch w/ 3-State Outputs (20-Pin)',
            gateType: '8B-LATCH', fanIn: 10, pinCount: 20, vccPin: 20, gndPin: 10, iccMa: 24.0, tpdNs: 18,
            msi: true,
            pinLabels: {
                1: 'OE\'', 2: 'Q0', 3: 'D0', 4: 'D1', 5: 'Q1', 6: 'Q2', 7: 'D2', 8: 'D3', 9: 'Q3', 10: 'GND',
                11: 'LE', 12: 'Q4', 13: 'D4', 14: 'D5', 15: 'Q5', 16: 'Q6', 17: 'D6', 18: 'D7', 19: 'Q7', 20: 'VCC'
            },
            outputs: [2, 5, 6, 9, 12, 15, 16, 19], gates: []
        },
        '74374': {
            model: '74374', partNumber: 'SN74LS374N',
            description: 'Octal Positive-Edge D Flip-Flop w/ 3-State Outputs (20-Pin)',
            gateType: '8B-DFF-3S', fanIn: 10, pinCount: 20, vccPin: 20, gndPin: 10, iccMa: 27.0, tpdNs: 19,
            msi: true,
            pinLabels: {
                1: 'OE\'', 2: 'Q0', 3: 'D0', 4: 'D1', 5: 'Q1', 6: 'Q2', 7: 'D2', 8: 'D3', 9: 'Q3', 10: 'GND',
                11: 'CLK', 12: 'Q4', 13: 'D4', 14: 'D5', 15: 'Q5', 16: 'Q6', 17: 'D6', 18: 'D7', 19: 'Q7', 20: 'VCC'
            },
            outputs: [2, 5, 6, 9, 12, 15, 16, 19], gates: []
        },

        // ---- Counters, Shift Registers, ALU, Parity & Monostables ----
        '7492': {
            model: '7492', partNumber: 'SN74LS92N',
            description: 'Divide-by-12 Counter (Split ÷2 CKA & ÷6 CKB · Digital Clocks)',
            gateType: 'DIV-12', fanIn: 4, pinCount: 14, vccPin: 5, gndPin: 10, iccMa: 9.0, tpdNs: 26,
            msi: true,
            pinLabels: {
                1: 'CKB', 2: 'NC', 3: 'NC', 4: 'NC', 5: 'VCC', 6: 'R01', 7: 'R02',
                8: 'QD', 9: 'QC', 10: 'GND', 11: 'QB', 12: 'QA', 13: 'NC', 14: 'CKA'
            },
            outputs: [12, 11, 9, 8], gates: []
        },
        '74160': {
            model: '74160', partNumber: 'SN74LS160AN',
            description: 'Synchronous 4-Bit BCD Decade Counter w/ Async Clear & Load',
            gateType: 'SYNC-BCD', fanIn: 9, pinCount: 16, vccPin: 16, gndPin: 8, iccMa: 18.0, tpdNs: 16,
            msi: true,
            pinLabels: {
                1: 'CLR\'', 2: 'CLK', 3: 'A', 4: 'B', 5: 'C', 6: 'D', 7: 'ENP', 8: 'GND',
                9: 'LD\'', 10: 'ENT', 11: 'QD', 12: 'QC', 13: 'QB', 14: 'QA', 15: 'RCO', 16: 'VCC'
            },
            outputs: [14, 13, 12, 11, 15], gates: []
        },
        '74162': {
            model: '74162', partNumber: 'SN74LS162AN',
            description: 'Synchronous 4-Bit BCD Decade Counter w/ Sync Clear & Load',
            gateType: 'BCD-SCLR', fanIn: 9, pinCount: 16, vccPin: 16, gndPin: 8, iccMa: 18.0, tpdNs: 16,
            msi: true,
            pinLabels: {
                1: 'CLR\'', 2: 'CLK', 3: 'A', 4: 'B', 5: 'C', 6: 'D', 7: 'ENP', 8: 'GND',
                9: 'LD\'', 10: 'ENT', 11: 'QD', 12: 'QC', 13: 'QB', 14: 'QA', 15: 'RCO', 16: 'VCC'
            },
            outputs: [14, 13, 12, 11, 15], gates: []
        },
        '74163': {
            model: '74163', partNumber: 'SN74LS163AN',
            description: 'Synchronous 4-Bit Binary Counter w/ Synchronous Clear & Load',
            gateType: 'BIN-SCLR', fanIn: 9, pinCount: 16, vccPin: 16, gndPin: 8, iccMa: 18.0, tpdNs: 16,
            msi: true,
            pinLabels: {
                1: 'CLR\'', 2: 'CLK', 3: 'A', 4: 'B', 5: 'C', 6: 'D', 7: 'ENP', 8: 'GND',
                9: 'LD\'', 10: 'ENT', 11: 'QD', 12: 'QC', 13: 'QB', 14: 'QA', 15: 'RCO', 16: 'VCC'
            },
            outputs: [14, 13, 12, 11, 15], gates: []
        },
        '74166': {
            model: '74166', partNumber: 'SN74LS166AN',
            description: '8-Bit Parallel-In Serial-Out Shift Register (Sync Load + Async CLR\')',
            gateType: '8B-PISO-S', fanIn: 13, pinCount: 16, vccPin: 16, gndPin: 8, iccMa: 20.0, tpdNs: 21,
            msi: true,
            pinLabels: {
                1: 'SER', 2: 'A', 3: 'B', 4: 'C', 5: 'D', 6: 'INH', 7: 'CLK', 8: 'GND',
                9: 'CLR\'', 10: 'E', 11: 'F', 12: 'G', 13: 'QH', 14: 'H', 15: 'SH/LD', 16: 'VCC'
            },
            outputs: [13], gates: []
        },
        '74190': {
            model: '74190', partNumber: 'SN74LS190N',
            description: 'Synchronous BCD Up/Down Counter w/ Single Clock & D/U\' Control',
            gateType: 'BCD-U/D', fanIn: 8, pinCount: 16, vccPin: 16, gndPin: 8, iccMa: 20.0, tpdNs: 22,
            msi: true,
            pinLabels: {
                1: 'B', 2: 'QB', 3: 'QA', 4: 'EN\'', 5: 'D/U\'', 6: 'QC', 7: 'QD', 8: 'GND',
                9: 'D', 10: 'C', 11: 'LD\'', 12: 'MAX', 13: 'RCO\'', 14: 'CLK', 15: 'A', 16: 'VCC'
            },
            outputs: [3, 2, 6, 7, 12, 13], gates: []
        },
        '74191': {
            model: '74191', partNumber: 'SN74LS191N',
            description: 'Synchronous 4-Bit Binary Up/Down Counter w/ Single Clock & D/U\'',
            gateType: 'BIN-U/D', fanIn: 8, pinCount: 16, vccPin: 16, gndPin: 8, iccMa: 20.0, tpdNs: 22,
            msi: true,
            pinLabels: {
                1: 'B', 2: 'QB', 3: 'QA', 4: 'EN\'', 5: 'D/U\'', 6: 'QC', 7: 'QD', 8: 'GND',
                9: 'D', 10: 'C', 11: 'LD\'', 12: 'MAX', 13: 'RCO\'', 14: 'CLK', 15: 'A', 16: 'VCC'
            },
            outputs: [3, 2, 6, 7, 12, 13], gates: []
        },
        '74192': {
            model: '74192', partNumber: 'SN74LS192N',
            description: 'Synchronous BCD Up/Down Decade Counter (Dual UP/DN Clocks)',
            gateType: 'BCD-UP/DN', fanIn: 8, pinCount: 16, vccPin: 16, gndPin: 8, iccMa: 19.0, tpdNs: 27,
            msi: true,
            pinLabels: {
                1: 'B', 2: 'QB', 3: 'QA', 4: 'DN', 5: 'UP', 6: 'QC', 7: 'QD', 8: 'GND',
                9: 'D', 10: 'C', 11: 'LD\'', 12: 'CO\'', 13: 'BO\'', 14: 'CLR', 15: 'A', 16: 'VCC'
            },
            outputs: [3, 2, 6, 7, 12, 13], gates: []
        },
        '7483': {
            model: '7483', partNumber: 'SN74LS83AN',
            description: '4-Bit Binary Full Adder w/ Fast Carry (Pin 5=VCC, 12=GND)',
            gateType: '4B-ADD', fanIn: 9, pinCount: 16, vccPin: 5, gndPin: 12, iccMa: 19.0, tpdNs: 16,
            msi: true,
            pinLabels: {
                1: 'A4', 2: 'S3', 3: 'A3', 4: 'B3', 5: 'VCC', 6: 'S2', 7: 'B2', 8: 'A2',
                9: 'S1', 10: 'A1', 11: 'B1', 12: 'GND', 13: 'C0', 14: 'C4', 15: 'S4', 16: 'B4'
            },
            outputs: [9, 6, 2, 15, 14], gates: []
        },
        '74181': {
            model: '74181', partNumber: 'SN74LS181N',
            description: '4-Bit Arithmetic Logic Unit (16 Arithmetic + 16 Logic Ops · 24-Pin)',
            gateType: '4B-ALU', fanIn: 14, pinCount: 24, vccPin: 24, gndPin: 12, iccMa: 25.0, tpdNs: 22,
            msi: true,
            pinLabels: {
                1: 'B0', 2: 'A0', 3: 'S3', 4: 'S2', 5: 'S1', 6: 'S0', 7: 'Cn', 8: 'M',
                9: 'F0', 10: 'F1', 11: 'F2', 12: 'GND', 13: 'F3', 14: 'A=B', 15: 'P\'', 16: 'Cn+4',
                17: 'G\'', 18: 'B3', 19: 'A3', 20: 'B2', 21: 'A2', 22: 'B1', 23: 'A1', 24: 'VCC'
            },
            outputs: [9, 10, 11, 13, 14, 15, 16, 17], openCollectorPins: [14], gates: []
        },
        '74280': {
            model: '74280', partNumber: 'SN74LS280N',
            description: '9-Bit Odd/Even Parity Generator & Checker',
            gateType: 'PARITY-9', fanIn: 9, pinCount: 14, vccPin: 14, gndPin: 7, iccMa: 16.0, tpdNs: 24,
            msi: true,
            pinLabels: {
                1: 'G', 2: 'H', 3: 'NC', 4: 'I', 5: 'EVEN', 6: 'ODD', 7: 'GND',
                8: 'A', 9: 'B', 10: 'C', 11: 'D', 12: 'E', 13: 'F', 14: 'VCC'
            },
            outputs: [5, 6], gates: []
        },
        '74688': {
            model: '74688', partNumber: 'SN74LS688N',
            description: '8-Bit Identity / Magnitude Comparator (Active-Low P=Q\' · 20-Pin)',
            gateType: '8B-EQ', fanIn: 17, pinCount: 20, vccPin: 20, gndPin: 10, iccMa: 40.0, tpdNs: 18,
            msi: true,
            pinLabels: {
                1: 'OE\'', 2: 'P0', 3: 'Q0', 4: 'P1', 5: 'Q1', 6: 'P2', 7: 'Q2', 8: 'P3', 9: 'Q3', 10: 'GND',
                11: 'P4', 12: 'Q4', 13: 'P5', 14: 'Q5', 15: 'P6', 16: 'Q6', 17: 'P7', 18: 'Q7', 19: 'P=Q\'', 20: 'VCC'
            },
            outputs: [19], gates: []
        },
        '74121': {
            model: '74121', partNumber: 'SN74121N',
            description: 'Monostable Multivibrator (One-Shot Trigger Pulse Generator)',
            gateType: '1-SHOT', fanIn: 3, pinCount: 14, vccPin: 14, gndPin: 7, iccMa: 18.0, tpdNs: 35,
            msi: true,
            pinLabels: {
                1: 'Q\'', 2: 'NC', 3: 'A1\'', 4: 'A2\'', 5: 'B', 6: 'Q', 7: 'GND',
                8: 'NC', 9: 'Rint', 10: 'Cext', 11: 'RC', 12: 'NC', 13: 'NC', 14: 'VCC'
            },
            outputs: [6, 1], gates: []
        },
        '74123': {
            model: '74123', partNumber: 'SN74LS123N',
            description: 'Dual Retriggerable Monostable Multivibrator w/ Clear',
            gateType: '2×1-SHOT', fanIn: 6, pinCount: 16, vccPin: 16, gndPin: 8, iccMa: 12.0, tpdNs: 28,
            msi: true,
            pinLabels: {
                1: '1A\'', 2: '1B', 3: '1CLR\'', 4: '1Q\'', 5: '2Q', 6: '2C', 7: '2RC', 8: 'GND',
                9: '2A\'', 10: '2B', 11: '2CLR\'', 12: '2Q\'', 13: '1Q', 14: '1C', 15: '1RC', 16: 'VCC'
            },
            outputs: [13, 4, 5, 12], gates: []
        },
        // ---- 34 Logisim-evolution TTL 74xx Parity Pack ----
        '7413': {
            model: '7413', partNumber: 'SN74LS13N',
            description: 'Dual 4-Input NAND Schmitt Trigger (Pins 3 & 11 NC)',
            gateType: '2×NAND4-ST', fanIn: 4, pinCount: 14, vccPin: 14, gndPin: 7, iccMa: 6.5, tpdNs: 18,
            pinLabels: {
                1: '1A', 2: '1B', 3: 'NC', 4: '1C', 5: '1D', 6: '1Y', 7: 'GND',
                8: '2Y', 9: '2D', 10: '2C', 11: 'NC', 12: '2B', 13: '2A', 14: 'VCC'
            },
            gates: DUAL_4IN('NAND')
        },
        '7418': {
            model: '7418', partNumber: 'SN74LS18N',
            description: 'Dual 4-Input Positive-NAND Schmitt Trigger (Pins 3 & 11 NC)',
            gateType: '2×NAND4-ST', fanIn: 4, pinCount: 14, vccPin: 14, gndPin: 7, iccMa: 6.5, tpdNs: 18,
            pinLabels: {
                1: '1A', 2: '1B', 3: 'NC', 4: '1C', 5: '1D', 6: '1Y', 7: 'GND',
                8: '2Y', 9: '2D', 10: '2C', 11: 'NC', 12: '2B', 13: '2A', 14: 'VCC'
            },
            gates: DUAL_4IN('NAND')
        },
        '7419': {
            model: '7419', partNumber: 'SN74LS19N',
            description: 'Hex Schmitt-Trigger Inverter',
            gateType: '6×INV-ST', fanIn: 1, pinCount: 14, vccPin: 14, gndPin: 7, iccMa: 12.0, tpdNs: 15,
            pinLabels: {
                1: '1A', 2: '1Y', 3: '2A', 4: '2Y', 5: '3A', 6: '3Y', 7: 'GND',
                8: '4Y', 9: '4A', 10: '5Y', 11: '5A', 12: '6Y', 13: '6A', 14: 'VCC'
            },
            gates: HEX_GATES('NOT')
        },
        '7424': {
            model: '7424', partNumber: 'SN74LS24N',
            description: 'Quad 2-Input NAND Schmitt Trigger',
            gateType: '4×NAND-ST', fanIn: 2, pinCount: 14, vccPin: 14, gndPin: 7, iccMa: 9.0, tpdNs: 18,
            pinLabels: {
                1: '1A', 2: '1B', 3: '1Y', 4: '2A', 5: '2B', 6: '2Y', 7: 'GND',
                8: '3Y', 9: '3B', 10: '3A', 11: '4Y', 12: '4B', 13: '4A', 14: 'VCC'
            },
            gates: QUAD_STD('NAND')
        },
        '7434': {
            model: '7434', partNumber: 'SN74LS34N',
            description: 'Hex Non-Inverting Buffer',
            gateType: '6×BUF', fanIn: 1, pinCount: 14, vccPin: 14, gndPin: 7, iccMa: 12.0, tpdNs: 10,
            pinLabels: {
                1: '1A', 2: '1Y', 3: '2A', 4: '2Y', 5: '3A', 6: '3Y', 7: 'GND',
                8: '4Y', 9: '4A', 10: '5Y', 11: '5A', 12: '6Y', 13: '6A', 14: 'VCC'
            },
            gates: HEX_GATES('BUF')
        },
        '7436': {
            model: '7436', partNumber: 'SN7436N',
            description: 'Quad 2-Input Positive-NOR Gate (Standard Pinout)',
            gateType: '4×NOR', fanIn: 2, pinCount: 14, vccPin: 14, gndPin: 7, iccMa: 8.0, tpdNs: 10,
            pinLabels: {
                1: '1A', 2: '1B', 3: '1Y', 4: '2A', 5: '2B', 6: '2Y', 7: 'GND',
                8: '3Y', 9: '3B', 10: '3A', 11: '4Y', 12: '4B', 13: '4A', 14: 'VCC'
            },
            gates: QUAD_STD('NOR')
        },
        '7438': {
            model: '7438', partNumber: 'SN74LS38N',
            description: 'Quad 2-Input NAND Buffer (Open-Collector Outputs)',
            gateType: '4×NAND-OC', fanIn: 2, pinCount: 14, vccPin: 14, gndPin: 7, iccMa: 11.0, tpdNs: 16, openCollector: true,
            pinLabels: {
                1: '1A', 2: '1B', 3: '1Y', 4: '2A', 5: '2B', 6: '2Y', 7: 'GND',
                8: '3Y', 9: '3B', 10: '3A', 11: '4Y', 12: '4B', 13: '4A', 14: 'VCC'
            },
            gates: QUAD_STD('NAND')
        },
        '744075': {
            model: '744075', partNumber: 'CD74HC4075E',
            description: 'Triple 3-Input Positive-OR Gate',
            gateType: '3×OR3', fanIn: 3, pinCount: 14, vccPin: 14, gndPin: 7, iccMa: 4.0, tpdNs: 10,
            pinLabels: {
                1: '2A', 2: '2B', 3: '1A', 4: '1B', 5: '1C', 6: '1Y', 7: 'GND',
                8: '2C', 9: '2Y', 10: '3Y', 11: '3A', 12: '3B', 13: '3C', 14: 'VCC'
            },
            gates: TRIPLE_3IN_OR_4075
        },
        '747266': {
            model: '747266', partNumber: 'CD74HC7266E',
            description: 'Quad 2-Input Exclusive-NOR Gate (Totem-Pole Outputs)',
            gateType: '4×XNOR', fanIn: 2, pinCount: 14, vccPin: 14, gndPin: 7, iccMa: 4.0, tpdNs: 11, openCollector: false,
            pinLabels: {
                1: '1A', 2: '1B', 3: '1Y', 4: '2A', 5: '2B', 6: '2Y', 7: 'GND',
                8: '3Y', 9: '3B', 10: '3A', 11: '4Y', 12: '4B', 13: '4A', 14: 'VCC'
            },
            gates: QUAD_STD('XNOR')
        },
        '7451': {
            model: '7451', partNumber: 'SN74LS51N',
            description: 'Dual 2-Wide 2-Input AND-OR-INVERT Gate',
            gateType: '2×AOI', fanIn: 4, pinCount: 14, vccPin: 14, gndPin: 7, iccMa: 4.5, tpdNs: 13,
            msi: true,
            pinLabels: {
                1: '1A', 2: '2A', 3: '2B', 4: '2C', 5: '2D', 6: '2Y', 7: 'GND',
                8: '1Y', 9: '1C', 10: '1D', 11: 'NC', 12: 'NC', 13: '1B', 14: 'VCC'
            },
            outputs: [6, 8], gates: []
        },
        '7454': {
            model: '7454', partNumber: 'SN74LS54N',
            description: '4-Wide 2-Input AND-OR-INVERT Gate',
            gateType: 'AOI-4×2', fanIn: 8, pinCount: 14, vccPin: 14, gndPin: 7, iccMa: 4.0, tpdNs: 13,
            msi: true,
            pinLabels: {
                1: 'A', 2: 'C', 3: 'D', 4: 'E', 5: 'F', 6: 'NC', 7: 'GND',
                8: 'Y', 9: 'G', 10: 'H', 11: 'NC', 12: 'NC', 13: 'B', 14: 'VCC'
            },
            outputs: [8], gates: []
        },
        '7458': {
            model: '7458', partNumber: 'SN74LS58N',
            description: 'Dual AND-OR Gate (2-Wide 2-In / 3-In)',
            gateType: '2×AO', fanIn: 6, pinCount: 14, vccPin: 14, gndPin: 7, iccMa: 5.0, tpdNs: 13,
            msi: true,
            pinLabels: {
                1: '1A', 2: '2A', 3: '2B', 4: '2C', 5: '2D', 6: '2Y', 7: 'GND',
                8: '1Y', 9: '1D', 10: '1E', 11: '1F', 12: '1B', 13: '1C', 14: 'VCC'
            },
            outputs: [6, 8], gates: []
        },
        '7464': {
            model: '7464', partNumber: 'SN74LS64N',
            description: '4-2-3-2-Input AND-OR-INVERT Gate',
            gateType: 'AOI-4232', fanIn: 11, pinCount: 14, vccPin: 14, gndPin: 7, iccMa: 5.0, tpdNs: 13,
            msi: true,
            pinLabels: {
                1: 'A', 2: 'E', 3: 'F', 4: 'G', 5: 'H', 6: 'I', 7: 'GND',
                8: 'Y', 9: 'J', 10: 'K', 11: 'B', 12: 'C', 13: 'D', 14: 'VCC'
            },
            outputs: [8], gates: []
        },
        '7443': {
            model: '7443', partNumber: 'SN7443AN',
            description: 'Excess-3-to-Decimal Decoder (1-of-10 Active-Low)',
            gateType: 'XS3-DEC', fanIn: 4, pinCount: 16, vccPin: 16, gndPin: 8, iccMa: 28.0, tpdNs: 22,
            msi: true,
            pinLabels: {
                1: 'Y0\'', 2: 'Y1\'', 3: 'Y2\'', 4: 'Y3\'', 5: 'Y4\'', 6: 'Y5\'', 7: 'Y6\'', 8: 'GND',
                9: 'Y7\'', 10: 'Y8\'', 11: 'Y9\'', 12: 'D', 13: 'C', 14: 'B', 15: 'A', 16: 'VCC'
            },
            outputs: [1, 2, 3, 4, 5, 6, 7, 9, 10, 11], gates: []
        },
        '7444': {
            model: '7444', partNumber: 'SN7444AN',
            description: 'Gray-to-Decimal Decoder (1-of-10 Active-Low)',
            gateType: 'GRAY-DEC', fanIn: 4, pinCount: 16, vccPin: 16, gndPin: 8, iccMa: 28.0, tpdNs: 22,
            msi: true,
            pinLabels: {
                1: 'Y0\'', 2: 'Y1\'', 3: 'Y2\'', 4: 'Y3\'', 5: 'Y4\'', 6: 'Y5\'', 7: 'Y6\'', 8: 'GND',
                9: 'Y7\'', 10: 'Y8\'', 11: 'Y9\'', 12: 'D', 13: 'C', 14: 'B', 15: 'A', 16: 'VCC'
            },
            outputs: [1, 2, 3, 4, 5, 6, 7, 9, 10, 11], gates: []
        },
        '7487': {
            model: '7487', partNumber: 'SN74H87N',
            description: '4-Bit True / Complement / Zero / One Element',
            gateType: '4B-T/C', fanIn: 6, pinCount: 14, vccPin: 14, gndPin: 7, iccMa: 18.0, tpdNs: 16,
            msi: true,
            pinLabels: {
                1: 'C', 2: 'A1', 3: 'Y1', 4: 'NC', 5: 'A2', 6: 'Y2', 7: 'GND',
                8: 'B', 9: 'Y3', 10: 'A3', 11: 'NC', 12: 'Y4', 13: 'A4', 14: 'VCC'
            },
            outputs: [3, 6, 9, 12], gates: []
        },
        '74158': {
            model: '74158', partNumber: 'SN74LS158N',
            description: 'Quad 2:1 Data Selector / Multiplexer (Inverted Outputs)',
            gateType: '4×MUX-INV', fanIn: 10, pinCount: 16, vccPin: 16, gndPin: 8, iccMa: 6.5, tpdNs: 12,
            msi: true,
            pinLabels: {
                1: 'S', 2: '1A', 3: '1B', 4: '1Y\'', 5: '2A', 6: '2B', 7: '2Y\'', 8: 'GND',
                9: '3Y\'', 10: '3B', 11: '3A', 12: '4Y\'', 13: '4B', 14: '4A', 15: 'EN\'', 16: 'VCC'
            },
            outputs: [4, 7, 9, 12], gates: []
        },
        '74182': {
            model: '74182', partNumber: 'SN74LS182N',
            description: 'Look-Ahead Carry Generator for 74181 / 74381 ALUs',
            gateType: 'CLA-GEN', fanIn: 9, pinCount: 16, vccPin: 16, gndPin: 8, iccMa: 19.0, tpdNs: 13,
            msi: true,
            pinLabels: {
                1: 'G1\'', 2: 'P1\'', 3: 'G0\'', 4: 'P0\'', 5: 'G3\'', 6: 'P3\'', 7: 'P\'', 8: 'GND',
                9: 'Cn+z', 10: 'G\'', 11: 'Cn+y', 12: 'Cn+x', 13: 'Cn', 14: 'G2\'', 15: 'P2\'', 16: 'VCC'
            },
            outputs: [7, 10, 12, 11, 9], gates: []
        },
        '74240': {
            model: '74240', partNumber: 'SN74LS240N',
            description: 'Octal Inverting Buffer / Line Driver (3-State · 20-Pin)',
            gateType: '8×INV-3S', fanIn: 10, pinCount: 20, vccPin: 20, gndPin: 10, iccMa: 28.0, tpdNs: 12,
            msi: true,
            pinLabels: {
                1: '1G\'', 2: '1A1', 3: '2Y4\'', 4: '1A2', 5: '2Y3\'', 6: '1A3', 7: '2Y2\'', 8: '1A4', 9: '2Y1\'', 10: 'GND',
                11: '2A1', 12: '1Y4\'', 13: '2A2', 14: '1Y3\'', 15: '2A3', 16: '1Y2\'', 17: '2A4', 18: '1Y1\'', 19: '2G\'', 20: 'VCC'
            },
            outputs: [18, 16, 14, 12, 9, 7, 5, 3], gates: []
        },
        '74241': {
            model: '74241', partNumber: 'SN74LS241N',
            description: 'Octal Buffer / Line Driver w/ Complementary Enables (3-State · 20-Pin)',
            gateType: '8×BUF-3S', fanIn: 10, pinCount: 20, vccPin: 20, gndPin: 10, iccMa: 28.0, tpdNs: 12,
            msi: true,
            pinLabels: {
                1: '1G\'', 2: '1A1', 3: '2Y4', 4: '1A2', 5: '2Y3', 6: '1A3', 7: '2Y2', 8: '1A4', 9: '2Y1', 10: 'GND',
                11: '2A1', 12: '1Y4', 13: '2A2', 14: '1Y3', 15: '2A3', 16: '1Y2', 17: '2A4', 18: '1Y1', 19: '2G', 20: 'VCC'
            },
            outputs: [18, 16, 14, 12, 9, 7, 5, 3], gates: []
        },
        '74257': {
            model: '74257', partNumber: 'SN74LS257BN',
            description: 'Quad 2:1 Multiplexer w/ 3-State Outputs',
            gateType: '4×MUX-3S', fanIn: 10, pinCount: 16, vccPin: 16, gndPin: 8, iccMa: 10.0, tpdNs: 15,
            msi: true,
            pinLabels: {
                1: 'S', 2: '1A', 3: '1B', 4: '1Y', 5: '2A', 6: '2B', 7: '2Y', 8: 'GND',
                9: '3Y', 10: '3B', 11: '3A', 12: '4Y', 13: '4B', 14: '4A', 15: 'OE\'', 16: 'VCC'
            },
            outputs: [4, 7, 9, 12], gates: []
        },
        '74259': {
            model: '74259', partNumber: 'SN74LS259BN',
            description: '8-Bit Addressable Latch / 1-of-8 Demultiplexer',
            gateType: '8B-ALATCH', fanIn: 6, pinCount: 16, vccPin: 16, gndPin: 8, iccMa: 22.0, tpdNs: 20,
            msi: true,
            pinLabels: {
                1: 'A0', 2: 'A1', 3: 'A2', 4: 'Q0', 5: 'Q1', 6: 'Q2', 7: 'Q3', 8: 'GND',
                9: 'Q4', 10: 'Q5', 11: 'Q6', 12: 'Q7', 13: 'D', 14: 'LE\'', 15: 'MR\'', 16: 'VCC'
            },
            outputs: [4, 5, 6, 7, 9, 10, 11, 12], gates: []
        },
        '74299': {
            model: '74299', partNumber: 'SN74LS299N',
            description: '8-Bit Universal Shift / Storage Register w/ 3-State I/O (20-Pin)',
            gateType: '8B-USR', fanIn: 14, pinCount: 20, vccPin: 20, gndPin: 10, iccMa: 35.0, tpdNs: 22,
            msi: true,
            pinLabels: {
                1: 'S0', 2: 'OE1\'', 3: 'OE2\'', 4: 'IOG', 5: 'IOE', 6: 'IOC', 7: 'IOA', 8: 'QA', 9: 'CLR\'', 10: 'GND',
                11: 'SR', 12: 'CLK', 13: 'IOB', 14: 'IOD', 15: 'IOF', 16: 'IOH', 17: 'QH', 18: 'SL', 19: 'S1', 20: 'VCC'
            },
            pinRoles: {
                4: 'io', 5: 'io', 6: 'io', 7: 'io', 13: 'io', 14: 'io', 15: 'io', 16: 'io'
            },
            outputs: [8, 17, 7, 13, 6, 14, 5, 15, 4, 16], gates: []
        },
        '74365': {
            model: '74365', partNumber: 'SN74LS365AN',
            description: 'Hex Bus Driver w/ 3-State Outputs (Common OE1\', OE2\')',
            gateType: '6×BUF-3S', fanIn: 8, pinCount: 16, vccPin: 16, gndPin: 8, iccMa: 14.0, tpdNs: 14,
            msi: true,
            pinLabels: {
                1: 'OE1\'', 2: '1A', 3: '1Y', 4: '2A', 5: '2Y', 6: '3A', 7: '3Y', 8: 'GND',
                9: '4Y', 10: '4A', 11: '5Y', 12: '5A', 13: '6Y', 14: '6A', 15: 'OE2\'', 16: 'VCC'
            },
            outputs: [3, 5, 7, 9, 11, 13], gates: []
        },
        '74377': {
            model: '74377', partNumber: 'SN74LS377N',
            description: 'Octal D-Type Flip-Flop w/ Clock Enable (20-Pin)',
            gateType: '8×DFF-EN', fanIn: 10, pinCount: 20, vccPin: 20, gndPin: 10, iccMa: 28.0, tpdNs: 20,
            msi: true,
            pinLabels: {
                1: 'CE\'', 2: 'Q0', 3: 'D0', 4: 'D1', 5: 'Q1', 6: 'Q2', 7: 'D2', 8: 'D3', 9: 'Q3', 10: 'GND',
                11: 'CLK', 12: 'Q4', 13: 'D4', 14: 'D5', 15: 'Q5', 16: 'Q6', 17: 'D6', 18: 'D7', 19: 'Q7', 20: 'VCC'
            },
            outputs: [2, 5, 6, 9, 12, 15, 16, 19], gates: []
        },
        '74381': {
            model: '74381', partNumber: 'SN74LS381AN',
            description: '4-Bit Arithmetic Logic Unit / Function Generator (20-Pin)',
            gateType: '4B-ALU381', fanIn: 12, pinCount: 20, vccPin: 20, gndPin: 10, iccMa: 35.0, tpdNs: 20,
            msi: true,
            pinLabels: {
                1: 'A1', 2: 'B1', 3: 'A0', 4: 'B0', 5: 'S0', 6: 'S1', 7: 'S2', 8: 'F0', 9: 'F1', 10: 'GND',
                11: 'F2', 12: 'F3', 13: 'G\'', 14: 'P\'', 15: 'Cn', 16: 'B3', 17: 'A3', 18: 'B2', 19: 'A2', 20: 'VCC'
            },
            outputs: [8, 9, 11, 12, 14, 13], gates: []
        },
        '74390': {
            model: '74390', partNumber: 'SN74LS390N',
            description: 'Dual 4-Bit Decade Ripple Counter (÷2 + ÷5)',
            gateType: '2×BCD-CNT', fanIn: 6, pinCount: 16, vccPin: 16, gndPin: 8, iccMa: 15.0, tpdNs: 24,
            msi: true,
            pinLabels: {
                1: '1CKA\'', 2: '1CLR', 3: '1QA', 4: '1CKB\'', 5: '1QB', 6: '1QC', 7: '1QD', 8: 'GND',
                9: '2QD', 10: '2QC', 11: '2QB', 12: '2CKB\'', 13: '2QA', 14: '2CLR', 15: '2CKA\'', 16: 'VCC'
            },
            outputs: [3, 5, 6, 7, 9, 10, 11, 13], gates: []
        },
        '74393': {
            model: '74393', partNumber: 'SN74LS393N',
            description: 'Dual 4-Bit Binary Ripple Counter',
            gateType: '2×BIN-CNT', fanIn: 4, pinCount: 14, vccPin: 14, gndPin: 7, iccMa: 15.0, tpdNs: 24,
            msi: true,
            pinLabels: {
                1: '1CLK\'', 2: '1CLR', 3: '1QA', 4: '1QB', 5: '1QC', 6: '1QD', 7: 'GND',
                8: '2QD', 9: '2QC', 10: '2QB', 11: '2QA', 12: '2CLR', 13: '2CLK\'', 14: 'VCC'
            },
            outputs: [3, 4, 5, 6, 8, 9, 10, 11], gates: []
        },
        '74541': {
            model: '74541', partNumber: 'SN74LS541N',
            description: 'Octal Buffer / Line Driver w/ 3-State Outputs (20-Pin)',
            gateType: '8×BUF-3S', fanIn: 10, pinCount: 20, vccPin: 20, gndPin: 10, iccMa: 25.0, tpdNs: 12,
            msi: true,
            pinLabels: {
                1: 'OE1\'', 2: 'A1', 3: 'A2', 4: 'A3', 5: 'A4', 6: 'A5', 7: 'A6', 8: 'A7', 9: 'A8', 10: 'GND',
                11: 'Y8', 12: 'Y7', 13: 'Y6', 14: 'Y5', 15: 'Y4', 16: 'Y3', 17: 'Y2', 18: 'Y1', 19: 'OE2\'', 20: 'VCC'
            },
            outputs: [18, 17, 16, 15, 14, 13, 12, 11], gates: []
        },
        '74594': {
            model: '74594', partNumber: 'SN74HC594N',
            description: '8-Bit Shift Register w/ Output Storage Register (Dual Clear)',
            gateType: '8B-SIPO-R', fanIn: 5, pinCount: 16, vccPin: 16, gndPin: 8, iccMa: 8.0, tpdNs: 18,
            msi: true,
            pinLabels: {
                1: 'QB', 2: 'QC', 3: 'QD', 4: 'QE', 5: 'QF', 6: 'QG', 7: 'QH', 8: 'GND',
                9: 'QH\'', 10: 'SRCLR\'', 11: 'SRCLK', 12: 'RCLK', 13: 'RCLR\'', 14: 'SER', 15: 'QA', 16: 'VCC'
            },
            outputs: [15, 1, 2, 3, 4, 5, 6, 7, 9], gates: []
        },
        '74640': {
            model: '74640', partNumber: 'SN74LS640N',
            description: 'Octal Inverting Bus Transceiver w/ 3-State Outputs (20-Pin)',
            gateType: '8B-XCVR-N', fanIn: 10, pinCount: 20, vccPin: 20, gndPin: 10, iccMa: 42.0, tpdNs: 12,
            msi: true,
            pinLabels: {
                1: 'DIR', 2: 'A1', 3: 'A2', 4: 'A3', 5: 'A4', 6: 'A5', 7: 'A6', 8: 'A7', 9: 'A8', 10: 'GND',
                11: 'B8', 12: 'B7', 13: 'B6', 14: 'B5', 15: 'B4', 16: 'B3', 17: 'B2', 18: 'B1', 19: 'OE\'', 20: 'VCC'
            },
            pinRoles: {
                2: 'io', 3: 'io', 4: 'io', 5: 'io', 6: 'io', 7: 'io', 8: 'io', 9: 'io',
                11: 'io', 12: 'io', 13: 'io', 14: 'io', 15: 'io', 16: 'io', 17: 'io', 18: 'io'
            },
            outputs: [2, 3, 4, 5, 6, 7, 8, 9, 18, 17, 16, 15, 14, 13, 12, 11], gates: []
        },
        '74670': {
            model: '74670', partNumber: 'SN74LS670N',
            description: '4-by-4 Register File w/ 3-State Outputs',
            gateType: '4×4-RF', fanIn: 10, pinCount: 16, vccPin: 16, gndPin: 8, iccMa: 30.0, tpdNs: 22,
            msi: true,
            pinLabels: {
                1: 'D2', 2: 'D3', 3: 'D4', 4: 'RA1', 5: 'RA0', 6: 'Q4', 7: 'Q3', 8: 'GND',
                9: 'Q2', 10: 'Q1', 11: 'RE\'', 12: 'WE\'', 13: 'WA1', 14: 'WA0', 15: 'D1', 16: 'VCC'
            },
            outputs: [10, 9, 7, 6], gates: []
        },
        '744060': {
            model: '744060', partNumber: 'CD74HC4060E',
            description: '14-Stage Binary Ripple Counter (Q4–Q14)',
            gateType: '14B-CNT', fanIn: 2, pinCount: 16, vccPin: 16, gndPin: 8, iccMa: 6.0, tpdNs: 28,
            msi: true,
            pinLabels: {
                1: 'Q12', 2: 'Q13', 3: 'Q14', 4: 'Q6', 5: 'Q5', 6: 'Q7', 7: 'Q4', 8: 'GND',
                9: 'CTC', 10: 'RTC', 11: 'RS', 12: 'MR', 13: 'Q9', 14: 'Q8', 15: 'Q10', 16: 'VCC'
            },
            outputs: [1, 2, 3, 4, 5, 6, 7, 13, 14, 15], gates: []
        },
        '744094': {
            model: '744094', partNumber: 'CD74HC4094E',
            description: '8-Stage Shift-and-Store Bus Register w/ 3-State Outputs',
            gateType: '8B-SSR', fanIn: 4, pinCount: 16, vccPin: 16, gndPin: 8, iccMa: 8.0, tpdNs: 18,
            msi: true,
            pinLabels: {
                1: 'STR', 2: 'D', 3: 'CP', 4: 'QP0', 5: 'QP1', 6: 'QP2', 7: 'QP3', 8: 'GND',
                9: 'QS1', 10: 'QS2', 11: 'QP7', 12: 'QP6', 13: 'QP5', 14: 'QP4', 15: 'OE', 16: 'VCC'
            },
            outputs: [4, 5, 6, 7, 9, 10, 14, 13, 12, 11], gates: []
        }
    };

    function evalExtra74xxIC(comp, spec, P, st, isCommit, dt = 0, monostableStepped = null) {
        const outPins = new Map();
        let summary = '';

        switch (comp.model) {
            case '7425': {
                const g1 = P(3, 1), g2 = P(11, 1);
                const y1 = g1 ? ((P(1, 0) | P(2, 0) | P(4, 0) | P(5, 0)) ? 0 : 1) : 1;
                const y2 = g2 ? ((P(9, 0) | P(10, 0) | P(12, 0) | P(13, 0)) ? 0 : 1) : 1;
                outPins.set(6, y1);
                outPins.set(8, y2);
                summary = `1Y=${y1} 2Y=${y2}`;
                return { outPins, summary };
            }
            case '74125':
            case '74126': {
                const activeHigh = comp.model === '74126';
                const units = [[1, 2, 3], [4, 5, 6], [10, 9, 8], [13, 12, 11]];
                let enCount = 0;
                for (const [oePin, aPin, yPin] of units) {
                    const oe = P(oePin, activeHigh ? 1 : 0);
                    const en = activeHigh ? oe === 1 : oe === 0;
                    if (en) {
                        enCount++;
                        outPins.set(yPin, P(aPin, 0));
                    }
                }
                summary = `EN=${enCount}/4`;
                return { outPins, summary };
            }
            case '74244': {
                const g1 = P(1, 0) === 0;
                const g2 = P(19, 0) === 0;
                const bank1 = [[2, 18], [4, 16], [6, 14], [8, 12]];
                const bank2 = [[11, 9], [13, 7], [15, 5], [17, 3]];
                if (g1) for (const [a, y] of bank1) outPins.set(y, P(a, 0));
                if (g2) for (const [a, y] of bank2) outPins.set(y, P(a, 0));
                summary = `1G:${g1 ? 'ON' : 'Z'} 2G:${g2 ? 'ON' : 'Z'}`;
                return { outPins, summary };
            }
            case '74245': {
                const dir = P(1, 1); // 1 = A->B, 0 = B->A
                const oeN = P(19, 0);
                const aPins = [2, 3, 4, 5, 6, 7, 8, 9];
                const bPins = [18, 17, 16, 15, 14, 13, 12, 11];
                if (oeN === 0) {
                    for (let i = 0; i < 8; i++) {
                        if (dir === 1) outPins.set(bPins[i], P(aPins[i], 0));
                        else outPins.set(aPins[i], P(bPins[i], 0));
                    }
                    summary = dir === 1 ? 'DIR: A → B' : 'DIR: B → A';
                } else {
                    summary = 'HI-Z (OE\'=1)';
                }
                return { outPins, summary };
            }
            case '7442': {
                const bcd = (P(12, 0) << 3) | (P(13, 0) << 2) | (P(14, 0) << 1) | P(15, 0);
                const yPins = [1, 2, 3, 4, 5, 6, 7, 9, 10, 11];
                for (let i = 0; i < 10; i++) outPins.set(yPins[i], i === bcd ? 0 : 1);
                summary = bcd <= 9 ? `DEC=Y${bcd}'` : `INVALID (${bcd})`;
                return { outPins, summary };
            }
            case '7447':
            case '7448': {
                const activeLow = comp.model === '7447';
                const ltN = P(3, 1), biN = P(4, 1), rbiN = P(5, 1);
                const val = (P(6, 0) << 3) | (P(2, 0) << 2) | (P(1, 0) << 1) | P(7, 0);
                let mask = 0;
                const rboBlank = (ltN !== 0 && rbiN === 0 && val === 0);
                if (biN === 0 || rboBlank) mask = 0;
                else if (ltN === 0) mask = 0b1111111;
                else mask = SEG7_TABLE[val & 0x0f];
                const segPins = [13, 12, 11, 10, 9, 15, 14]; // a..g
                for (let i = 0; i < 7; i++) {
                    const lit = Boolean(mask & (1 << i));
                    outPins.set(segPins[i], activeLow ? (lit ? 0 : 1) : (lit ? 1 : 0));
                }
                // Bidirectional Open-Collector BI'/RBO' on Pin 4 (both 7447 & 7448)
                outPins.set(4, rboBlank ? 0 : 1);
                summary = (biN === 0 || rboBlank) ? 'BLANK' : ltN === 0 ? 'LAMP TEST' : `DIGIT=${val <= 9 ? val : 'SYM'}`;
                return { outPins, summary };
            }
            case '74139': {
                const g1 = P(1, 0) === 0, s1 = (P(3, 0) << 1) | P(2, 0);
                const g2 = P(15, 0) === 0, s2 = (P(13, 0) << 1) | P(14, 0);
                const y1 = [4, 5, 6, 7];
                const y2 = [12, 11, 10, 9];
                for (let i = 0; i < 4; i++) {
                    outPins.set(y1[i], (g1 && i === s1) ? 0 : 1);
                    outPins.set(y2[i], (g2 && i === s2) ? 0 : 1);
                }
                summary = `1:${g1 ? 'Y' + s1 + '\'' : 'OFF'} 2:${g2 ? 'Y' + s2 + '\'' : 'OFF'}`;
                return { outPins, summary };
            }
            case '74147': {
                // Active-low decimal 1..9 priority encoder (I9' highest priority)
                const inPins = [null, 11, 12, 13, 1, 2, 3, 4, 5, 10];
                let active = 0;
                for (let d = 9; d >= 1; d--) {
                    if (P(inPins[d], 1) === 0) { active = d; break; }
                }
                // Outputs A', B', C', D' are inverted BCD
                outPins.set(9, (active & 1) ? 0 : 1);
                outPins.set(7, (active & 2) ? 0 : 1);
                outPins.set(6, (active & 4) ? 0 : 1);
                outPins.set(14, (active & 8) ? 0 : 1);
                summary = `PRI=${active}`;
                return { outPins, summary };
            }
            case '74153': {
                const s = (P(2, 0) << 1) | P(14, 0);
                const g1 = P(1, 0) === 0, g2 = P(15, 0) === 0;
                const c1 = [6, 5, 4, 3], c2 = [10, 11, 12, 13];
                const y1 = g1 ? P(c1[s], 0) : 0;
                const y2 = g2 ? P(c2[s], 0) : 0;
                outPins.set(7, y1);
                outPins.set(9, y2);
                summary = `S=${s} 1Y=${y1} 2Y=${y2}`;
                return { outPins, summary };
            }
            case '74154': {
                const en = P(18, 0) === 0 && P(19, 0) === 0;
                const sel = (P(20, 0) << 3) | (P(21, 0) << 2) | (P(22, 0) << 1) | P(23, 0);
                const yPins = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 14, 15, 16, 17];
                for (let i = 0; i < 16; i++) outPins.set(yPins[i], (en && i === sel) ? 0 : 1);
                summary = en ? `SEL=Y${sel}'` : 'DISABLED';
                return { outPins, summary };
            }
            case '74155': {
                const sel = (P(3, 0) << 1) | P(13, 0);
                const en1 = P(2, 0) === 0 && P(1, 1) === 1;
                const en2 = P(14, 0) === 0 && P(15, 0) === 0;
                const y1 = [7, 6, 5, 4], y2 = [9, 10, 11, 12];
                for (let i = 0; i < 4; i++) {
                    outPins.set(y1[i], (en1 && i === sel) ? 0 : 1);
                    outPins.set(y2[i], (en2 && i === sel) ? 0 : 1);
                }
                summary = `S=${sel} 1:${en1 ? 'ON' : 'OFF'} 2:${en2 ? 'ON' : 'OFF'}`;
                return { outPins, summary };
            }
            case '74251': {
                const oeN = P(7, 0);
                const sel = (P(9, 0) << 2) | (P(10, 0) << 1) | P(11, 0);
                const dPins = [4, 3, 2, 1, 15, 14, 13, 12];
                if (oeN === 0) {
                    const y = P(dPins[sel], 0);
                    outPins.set(5, y);
                    outPins.set(6, y ? 0 : 1);
                    summary = `S=${sel} → Y=${y}`;
                } else {
                    summary = 'HI-Z (OE\'=1)';
                }
                return { outPins, summary };
            }
            case '7473':
            case '74107': {
                const is73 = comp.model === '7473';
                const u1 = is73
                    ? { clk: P(1, 0), clr: P(2, 1), j: P(14, 0), k: P(3, 0), qP: 12, qbP: 13 }
                    : { clk: P(12, 0), clr: P(13, 1), j: P(1, 0), k: P(4, 0), qP: 3, qbP: 2 };
                const u2 = is73
                    ? { clk: P(5, 0), clr: P(6, 1), j: P(7, 0), k: P(10, 0), qP: 9, qbP: 8 }
                    : { clk: P(9, 0), clr: P(10, 1), j: P(8, 0), k: P(11, 0), qP: 5, qbP: 6 };
                let q1 = st.q[0] ? 1 : 0, q2 = st.q[1] ? 1 : 0;
                if (u1.clr === 0) q1 = 0;
                else if (isCommit && st.prevClk1 === 1 && u1.clk === 0) {
                    if (u1.j && !u1.k) q1 = 1;
                    else if (!u1.j && u1.k) q1 = 0;
                    else if (u1.j && u1.k) q1 = q1 ? 0 : 1;
                }
                if (u2.clr === 0) q2 = 0;
                else if (isCommit && st.prevClk2 === 1 && u2.clk === 0) {
                    if (u2.j && !u2.k) q2 = 1;
                    else if (!u2.j && u2.k) q2 = 0;
                    else if (u2.j && u2.k) q2 = q2 ? 0 : 1;
                }
                if (isCommit) {
                    st.q[0] = q1; st.q[1] = q2;
                    st.prevClk1 = u1.clk; st.prevClk2 = u2.clk;
                }
                outPins.set(u1.qP, q1); outPins.set(u1.qbP, q1 ? 0 : 1);
                outPins.set(u2.qP, q2); outPins.set(u2.qbP, q2 ? 0 : 1);
                summary = `Q1=${q1} Q2=${q2}`;
                return { outPins, summary };
            }
            case '74109':
            case '74112': {
                const posEdge = comp.model === '74109';
                const u1 = posEdge
                    ? { clr: P(1, 1), pre: P(5, 1), clk: P(4, 0), j: P(2, 0), k: P(3, 1) ? 0 : 1, qP: 6, qbP: 7 }
                    : { clr: P(15, 1), pre: P(4, 1), clk: P(1, 0), j: P(3, 0), k: P(2, 0), qP: 5, qbP: 6 };
                const u2 = posEdge
                    ? { clr: P(15, 1), pre: P(11, 1), clk: P(12, 0), j: P(14, 0), k: P(13, 1) ? 0 : 1, qP: 10, qbP: 9 }
                    : { clr: P(14, 1), pre: P(10, 1), clk: P(13, 0), j: P(11, 0), k: P(12, 0), qP: 9, qbP: 7 };
                const stepFF = (u, prevQ, prevQb, prevClk) => {
                    let q = prevQ, qb = prevQb;
                    if (u.pre === 0 && u.clr === 0) { q = 1; qb = 1; }
                    else if (u.pre === 0) { q = 1; qb = 0; }
                    else if (u.clr === 0) { q = 0; qb = 1; }
                    else if (isCommit && (posEdge ? (prevClk === 0 && u.clk === 1) : (prevClk === 1 && u.clk === 0))) {
                        if (u.j && !u.k) q = 1;
                        else if (!u.j && u.k) q = 0;
                        else if (u.j && u.k) q = q ? 0 : 1;
                        qb = q ? 0 : 1;
                    }
                    return [q, qb];
                };
                const [q1, qb1] = stepFF(u1, st.q[0] ? 1 : 0, st.qBar[0] ? 1 : 0, st.prevClk1);
                const [q2, qb2] = stepFF(u2, st.q[1] ? 1 : 0, st.qBar[1] ? 1 : 0, st.prevClk2);
                if (isCommit) {
                    st.q[0] = q1; st.qBar[0] = qb1; st.q[1] = q2; st.qBar[1] = qb2;
                    st.prevClk1 = u1.clk; st.prevClk2 = u2.clk;
                }
                outPins.set(u1.qP, q1); outPins.set(u1.qbP, qb1);
                outPins.set(u2.qP, q2); outPins.set(u2.qbP, qb2);
                summary = `Q1=${q1} Q2=${q2}`;
                return { outPins, summary };
            }
            case '74174': {
                const clr = P(1, 1), clk = P(9, 0);
                const dPins = [3, 4, 6, 11, 13, 14];
                const qPins = [2, 5, 7, 10, 12, 15];
                let bits = (st.bits174 || 0) & 0x3F;
                if (clr === 0) bits = 0;
                else if (isCommit && st.prevClk174 === 0 && clk === 1) {
                    bits = 0;
                    for (let i = 0; i < 6; i++) if (P(dPins[i], 0)) bits |= (1 << i);
                }
                if (isCommit) { st.bits174 = bits; st.prevClk174 = clk; }
                for (let i = 0; i < 6; i++) outPins.set(qPins[i], (bits >> i) & 1);
                summary = `Q=0x${bits.toString(16).toUpperCase().padStart(2, '0')}`;
                return { outPins, summary };
            }
            case '74273':
            case '74373':
            case '74374': {
                const dPins = [3, 4, 7, 8, 13, 14, 17, 18];
                const qPins = [2, 5, 6, 9, 12, 15, 16, 19];
                let byte = (st.octByte || 0) & 0xFF;
                const readD = () => {
                    let b = 0;
                    for (let i = 0; i < 8; i++) if (P(dPins[i], 0)) b |= (1 << i);
                    return b;
                };
                if (comp.model === '74273') {
                    const clr = P(1, 1), clk = P(11, 0);
                    if (clr === 0) byte = 0;
                    else if (isCommit && st.prevOctClk === 0 && clk === 1) byte = readD();
                    if (isCommit) { st.octByte = byte; st.prevOctClk = clk; }
                    for (let i = 0; i < 8; i++) outPins.set(qPins[i], (byte >> i) & 1);
                    summary = `Q=0x${byte.toString(16).toUpperCase().padStart(2, '0')}`;
                } else if (comp.model === '74373') {
                    const oeN = P(1, 0), le = P(11, 1);
                    if (le === 1) byte = readD();
                    if (isCommit) st.octByte = byte;
                    if (oeN === 0) for (let i = 0; i < 8; i++) outPins.set(qPins[i], (byte >> i) & 1);
                    summary = oeN === 0 ? `LATCH=0x${byte.toString(16).toUpperCase().padStart(2, '0')}` : 'HI-Z';
                } else {
                    const oeN = P(1, 0), clk = P(11, 0);
                    if (isCommit && st.prevOctClk === 0 && clk === 1) byte = readD();
                    if (isCommit) { st.octByte = byte; st.prevOctClk = clk; }
                    if (oeN === 0) for (let i = 0; i < 8; i++) outPins.set(qPins[i], (byte >> i) & 1);
                    summary = oeN === 0 ? `REG=0x${byte.toString(16).toUpperCase().padStart(2, '0')}` : 'HI-Z';
                }
                return { outPins, summary };
            }
            case '7492': {
                const cka = P(14, 0), ckb = P(1, 0);
                const r0 = P(6, 0) === 1 && P(7, 0) === 1;
                let qa = st.qa92 ? 1 : 0;
                let mod6 = (st.mod6_92 || 0) % 6;
                if (r0) { qa = 0; mod6 = 0; }
                else if (isCommit) {
                    if (st.prevCka92 === 1 && cka === 0) qa = qa ? 0 : 1;
                    if (st.prevCkb92 === 1 && ckb === 0) mod6 = (mod6 + 1) % 6;
                }
                if (isCommit) { st.qa92 = qa; st.mod6_92 = mod6; st.prevCka92 = cka; st.prevCkb92 = ckb; }
                const seq6 = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1]];
                const [qb, qc, qd] = seq6[mod6];
                outPins.set(12, qa); outPins.set(11, qb); outPins.set(9, qc); outPins.set(8, qd);
                summary = `÷12=${mod6 * 2 + qa}`;
                return { outPins, summary };
            }
            case '74160':
            case '74162':
            case '74163': {
                const isBcd = comp.model === '74160' || comp.model === '74162';
                const syncClr = comp.model === '74162' || comp.model === '74163';
                const maxVal = isBcd ? 9 : 15;
                const clr = P(1, 1), clk = P(2, 0), enp = P(7, 1), ldN = P(9, 1), ent = P(10, 1);
                let cnt = (st.cnt16x || 0) & 0x0F;
                if (!syncClr && clr === 0) {
                    cnt = 0;
                } else if (isCommit && st.prevClk16x === 0 && clk === 1) {
                    if (syncClr && clr === 0) cnt = 0;
                    else if (ldN === 0) cnt = (P(6, 0) << 3) | (P(5, 0) << 2) | (P(4, 0) << 1) | P(3, 0);
                    else if (enp === 1 && ent === 1) cnt = cnt >= maxVal ? 0 : cnt + 1;
                }
                if (isCommit) { st.cnt16x = cnt; st.prevClk16x = clk; }
                const rco = (ent === 1 && cnt === maxVal) ? 1 : 0;
                outPins.set(14, (cnt >> 0) & 1);
                outPins.set(13, (cnt >> 1) & 1);
                outPins.set(12, (cnt >> 2) & 1);
                outPins.set(11, (cnt >> 3) & 1);
                outPins.set(15, rco);
                summary = `${isBcd ? 'BCD' : 'CNT'}=${cnt}${rco ? ' RCO' : ''}`;
                return { outPins, summary };
            }
            case '74166': {
                const ser = P(1, 0), inh = P(6, 0), clk = P(7, 0), clr = P(9, 1), shLd = P(15, 1);
                const effClk = (clk === 1 || inh === 1) ? 1 : 0; // Authentic TI SN74LS166A OR-gated CLK | CLK_INH
                const dPins = [2, 3, 4, 5, 10, 11, 12, 14];
                let bits = (st.bits166 || 0) & 0xFF;
                if (clr === 0) {
                    bits = 0;
                } else if (isCommit && st.prevClk166 === 0 && effClk === 1) {
                    if (shLd === 0) {
                        bits = 0;
                        for (let i = 0; i < 8; i++) if (P(dPins[i], 0)) bits |= (1 << i);
                    } else {
                        bits = ((bits << 1) | ser) & 0xFF;
                    }
                }
                if (isCommit) { st.bits166 = bits; st.prevClk166 = effClk; }
                const qh = (bits >> 7) & 1;
                outPins.set(13, qh);
                summary = `SR=0x${bits.toString(16).toUpperCase().padStart(2, '0')} QH=${qh}`;
                return { outPins, summary };
            }
            case '74190':
            case '74191': {
                const isBcd = comp.model === '74190';
                const maxVal = isBcd ? 9 : 15;
                const enN = P(4, 0), dnUp = P(5, 0), ldN = P(11, 1), clk = P(14, 0);
                let cnt = (st.cnt19x || 0) & 0x0F;
                if (ldN === 0) {
                    cnt = (P(9, 0) << 3) | (P(10, 0) << 2) | (P(1, 0) << 1) | P(15, 0);
                } else if (isCommit && enN === 0 && st.prevClk19x === 0 && clk === 1) {
                    if (isBcd) {
                        cnt = (dnUp === 1 ? TT74190_DN : TT74190_UP)[cnt & 0x0F];
                    } else {
                        if (dnUp === 0) cnt = cnt >= maxVal ? 0 : cnt + 1; // 0 = UP
                        else cnt = cnt <= 0 ? maxVal : cnt - 1;            // 1 = DOWN
                    }
                }
                if (isCommit) { st.cnt19x = cnt; st.prevClk19x = clk; }
                const atLimit = isBcd
                    ? (dnUp === 1 ? cnt === 0 : (cnt & 0x9) === 0x9)
                    : ((dnUp === 0 && cnt === maxVal) || (dnUp === 1 && cnt === 0));
                // Preserve authentic t_pd setup/hold window on RCO' during pre-edge settle so
                // synchronous cascades (U0:RCO' -> U1:EN' with shared CLK) AND ripple cascades (U0:RCO' -> U1:CLK) both work!
                const rcoClk = (!isCommit && st.prevClk19x === 0 && clk === 1) ? 0 : clk;
                const rcoN = (enN === 0 && atLimit && rcoClk === 0) ? 0 : 1;
                outPins.set(3, (cnt >> 0) & 1);
                outPins.set(2, (cnt >> 1) & 1);
                outPins.set(6, (cnt >> 2) & 1);
                outPins.set(7, (cnt >> 3) & 1);
                outPins.set(12, atLimit ? 1 : 0);
                outPins.set(13, rcoN);
                summary = `${dnUp ? 'DN' : 'UP'}=${cnt}`;
                return { outPins, summary };
            }
            case '74192': {
                const up = P(5, 1), dn = P(4, 1), ldN = P(11, 1), clr = P(14, 0);
                let cnt = (st.cnt192 || 0) & 0x0F;
                if (cnt > 9) cnt = 0;
                if (clr === 1) {
                    cnt = 0;
                } else if (ldN === 0) {
                    const loaded = (P(9, 0) << 3) | (P(10, 0) << 2) | (P(1, 0) << 1) | P(15, 0);
                    cnt = loaded > 9 ? 0 : loaded;
                } else if (isCommit) {
                    if (st.prevUp192 === 0 && up === 1 && dn === 1) cnt = cnt >= 9 ? 0 : cnt + 1;
                    else if (st.prevDn192 === 0 && dn === 1 && up === 1) cnt = cnt <= 0 ? 9 : cnt - 1;
                }
                if (isCommit) { st.cnt192 = cnt; st.prevUp192 = up; st.prevDn192 = dn; }
                outPins.set(3, (cnt >> 0) & 1);
                outPins.set(2, (cnt >> 1) & 1);
                outPins.set(6, (cnt >> 2) & 1);
                outPins.set(7, (cnt >> 3) & 1);
                outPins.set(12, (cnt === 9 && up === 0) ? 0 : 1);
                outPins.set(13, (cnt === 0 && dn === 0) ? 0 : 1);
                summary = `BCD=${cnt}`;
                return { outPins, summary };
            }
            case '7483': {
                const a = (P(1, 0) << 3) | (P(3, 0) << 2) | (P(8, 0) << 1) | P(10, 0);
                const b = (P(16, 0) << 3) | (P(4, 0) << 2) | (P(7, 0) << 1) | P(11, 0);
                const cin = P(13, 0);
                const sum = a + b + cin;
                outPins.set(9, (sum >> 0) & 1);
                outPins.set(6, (sum >> 1) & 1);
                outPins.set(2, (sum >> 2) & 1);
                outPins.set(15, (sum >> 3) & 1);
                outPins.set(14, (sum >> 4) & 1);
                summary = `${a}+${b}${cin ? '+1' : ''}=${sum}`;
                return { outPins, summary };
            }
            case '74181': {
                // Authentic Active-High 4-Bit ALU (M=1 Logic, M=0 Arithmetic w/ active-low Cn!)
                const a = (P(19, 0) << 3) | (P(21, 0) << 2) | (P(23, 0) << 1) | P(2, 0);
                const b = (P(18, 0) << 3) | (P(20, 0) << 2) | (P(22, 0) << 1) | P(1, 0);
                const s = (P(3, 0) << 3) | (P(4, 0) << 2) | (P(5, 0) << 1) | P(6, 0);
                const m = P(8, 0);
                const cin = P(7, 1) === 0 ? 1 : 0; // Cn is active-low carry in!
                const na = (~a) & 0x0F, nb = (~b) & 0x0F;
                let res = 0;
                let cout = 0;
                if (m === 1) {
                    const logicOps = [
                        na, (~(a | b)) & 0xF, na & b, 0,
                        (~(a & b)) & 0xF, nb, a ^ b, a & nb,
                        na | b, (~(a ^ b)) & 0xF, b, a & b,
                        0xF, a | nb, a | b, a
                    ];
                    res = logicOps[s] & 0x0F;
                } else {
                    // Authentic unsigned 4-bit SN74LS181 arithmetic equations so carry/borrow-out (Cn+4')
                    // matches the TI datasheet across all 16 ops (e.g. S=6 A-B-1 = A + ~B + cin).
                    const arithBase = [
                        a, a | b, a | nb, 0x0F,
                        a + (a & nb), (a | b) + (a & nb), a + nb, (a & nb) + 0x0F,
                        a + (a & b), a + b, (a | nb) + (a & b), (a & b) + 0x0F,
                        a + a, (a | b) + a, (a | nb) + a, a + 0x0F
                    ];
                    const full = arithBase[s] + cin;
                    res = full & 0x0F;
                    cout = full >= 16 ? 1 : 0;
                }
                // Authentic gate-level TI SN74LS181N carry-lookahead P' (Pin 15) and G' (Pin 17)
                const s0 = s & 1, s1 = (s >> 1) & 1, s2 = (s >> 2) & 1, s3 = (s >> 3) & 1;
                const pBit = [0, 0, 0, 0];
                const gBit = [0, 0, 0, 0];
                for (let i = 0; i < 4; i++) {
                    const ai = (a >> i) & 1;
                    const bi = (b >> i) & 1;
                    pBit[i] = (ai | (bi & s0) | ((1 - bi) & s1)) & 1;
                    gBit[i] = ((ai & (1 - bi) & s2) | (ai & bi & s3)) & 1;
                }
                const pGroup = pBit[3] & pBit[2] & pBit[1] & pBit[0];
                const gGroup = gBit[3]
                    | (pBit[3] & gBit[2])
                    | (pBit[3] & pBit[2] & gBit[1])
                    | (pBit[3] & pBit[2] & pBit[1] & gBit[0]);
                outPins.set(9, (res >> 0) & 1);
                outPins.set(10, (res >> 1) & 1);
                outPins.set(11, (res >> 2) & 1);
                outPins.set(13, (res >> 3) & 1);
                outPins.set(14, res === 0x0F ? 1 : 0); // A=B open-collector high when F=1111
                if (comp.logisimCarryMode) {
                    // Opt-in literal TI / Logisim gate-level active-low P'/G' & M=1 Cn+4' = !G
                    const cn4 = m === 1 ? (gGroup ? 0 : 1) : (cout ? 0 : 1);
                    outPins.set(15, pGroup ? 0 : 1);
                    outPins.set(16, cn4);
                    outPins.set(17, gGroup ? 0 : 1);
                } else {
                    outPins.set(15, pGroup ? 0 : 1);       // P' active-low carry propagate
                    outPins.set(16, cout ? 0 : 1);         // Cn+4 active-low carry out
                    outPins.set(17, gGroup ? 0 : 1);       // G' active-low carry generate
                }
                summary = `${m ? 'LOG' : 'ALU'} S=${s.toString(16).toUpperCase()} F=0x${res.toString(16).toUpperCase()}`;
                return { outPins, summary };
            }
            case '74280': {
                const inPins = [8, 9, 10, 11, 12, 13, 1, 2, 4];
                let ones = 0;
                for (const p of inPins) if (P(p, 0) === 1) ones++;
                const even = (ones % 2) === 0 ? 1 : 0;
                outPins.set(5, even);
                outPins.set(6, even ? 0 : 1);
                summary = `1s=${ones} (${even ? 'EVEN' : 'ODD'})`;
                return { outPins, summary };
            }
            case '74688': {
                const oeN = P(1, 0);
                const pPins = [2, 4, 6, 8, 11, 13, 15, 17];
                const qPins = [3, 5, 7, 9, 12, 14, 16, 18];
                let pVal = 0, qVal = 0;
                for (let i = 0; i < 8; i++) {
                    if (P(pPins[i], 0)) pVal |= (1 << i);
                    if (P(qPins[i], 0)) qVal |= (1 << i);
                }
                const eq = oeN === 0 && pVal === qVal;
                outPins.set(19, eq ? 0 : 1); // Active-low P=Q'
                summary = oeN === 0 ? (eq ? 'P == Q (0)' : 'P != Q (1)') : 'DISABLED';
                return { outPins, summary };
            }
            case '74121': {
                // Triggers Q=1 on falling A1'/A2' (with B=1) or rising B (with A1'=0 or A2'=0)
                // TTL unconnected inputs float HIGH (1) so leaving A2' open lets A1' trigger cleanly!
                const a1 = P(3, 1), a2 = P(4, 1), b = P(5, 1);
                const gate = ((a1 === 0 || a2 === 0) && b === 1) ? 1 : 0;
                const dur = Math.max(0.01, Number(comp.pulseDurationS) || 0.1);
                let q = st.q121 ? 1 : 0;
                let rem = Number.isFinite(st.pulseRemainingS) ? st.pulseRemainingS : 0;
                if (isCommit) {
                    if (dt > 0 && rem > 0 && !(monostableStepped && monostableStepped.has(comp.id))) {
                        rem = Math.max(0, rem - dt);
                        if (rem === 0) q = 0;
                        if (monostableStepped) monostableStepped.add(comp.id);
                    }
                    if (st.prevGate121 === 0 && gate === 1 && q === 0) {
                        q = 1;
                        rem = dur;
                    }
                    st.q121 = q;
                    st.pulseRemainingS = rem;
                    st.prevGate121 = gate;
                }
                outPins.set(6, q);
                outPins.set(1, q ? 0 : 1);
                summary = q ? `PULSE (${Math.round(rem * 1000)}ms)` : 'IDLE';
                return { outPins, summary };
            }
            case '74123': {
                const dur = Math.max(0.01, Number(comp.pulseDurationS) || 0.1);
                const canStep = !(monostableStepped && monostableStepped.has(comp.id));
                const stepOS = (a, b, clr, prevQ, prevRem, prevG) => {
                    const g = (a === 0 && b === 1 && clr === 1) ? 1 : 0;
                    let q = prevQ;
                    let rem = Number.isFinite(prevRem) ? prevRem : 0;
                    if (clr === 0) {
                        q = 0;
                        rem = 0;
                    } else if (isCommit) {
                        if (dt > 0 && rem > 0 && canStep) {
                            rem = Math.max(0, rem - dt);
                            if (rem === 0) q = 0;
                        }
                        if (prevG === 0 && g === 1) {
                            q = 1;
                            rem = dur;
                        }
                    }
                    return [q, rem, g];
                };
                const [q1, r1, g1] = stepOS(P(1, 1), P(2, 1), P(3, 1), st.q123_1 ? 1 : 0, st.pulseRem123_1, st.prevG123_1);
                const [q2, r2, g2] = stepOS(P(9, 1), P(10, 1), P(11, 1), st.q123_2 ? 1 : 0, st.pulseRem123_2, st.prevG123_2);
                if (isCommit) {
                    if (dt > 0 && canStep && monostableStepped) monostableStepped.add(comp.id);
                    st.q123_1 = q1; st.pulseRem123_1 = r1; st.prevG123_1 = g1;
                    st.q123_2 = q2; st.pulseRem123_2 = r2; st.prevG123_2 = g2;
                    st.pulseRemainingS = Math.max(r1, r2);
                }
                outPins.set(13, q1); outPins.set(4, q1 ? 0 : 1);
                outPins.set(5, q2); outPins.set(12, q2 ? 0 : 1);
                summary = `1Q=${q1} 2Q=${q2}`;
                return { outPins, summary };
            }
            case '7451': {
                const y2 = ((P(2, 0) & P(3, 0)) | (P(4, 0) & P(5, 0))) ? 0 : 1;
                const y1 = ((P(1, 0) & P(13, 0)) | (P(9, 0) & P(10, 0))) ? 0 : 1;
                outPins.set(6, y2);
                outPins.set(8, y1);
                summary = `1Y=${y1} 2Y=${y2}`;
                return { outPins, summary };
            }
            case '7454': {
                const y = ((P(1, 0) & P(13, 0)) | (P(2, 0) & P(3, 0)) | (P(4, 0) & P(5, 0)) | (P(9, 0) & P(10, 0))) ? 0 : 1;
                outPins.set(8, y);
                summary = `Y=${y}`;
                return { outPins, summary };
            }
            case '7458': {
                const y1 = ((P(2, 0) & P(3, 0)) | (P(4, 0) & P(5, 0))) ? 1 : 0;
                const y0 = ((P(1, 0) & P(12, 0) & P(13, 0)) | (P(9, 0) & P(10, 0) & P(11, 0))) ? 1 : 0;
                outPins.set(6, y1);
                outPins.set(8, y0);
                summary = `1Y=${y0} 2Y=${y1}`;
                return { outPins, summary };
            }
            case '7464': {
                const y = ((P(2, 0) & P(3, 0)) | (P(4, 0) & P(5, 0) & P(6, 0)) | (P(9, 0) & P(10, 0)) | (P(1, 0) & P(11, 0) & P(12, 0) & P(13, 0))) ? 0 : 1;
                outPins.set(8, y);
                summary = `Y=${y}`;
                return { outPins, summary };
            }
            case '7443':
            case '7444': {
                const raw = (P(12, 0) << 3) | (P(13, 0) << 2) | (P(14, 0) << 1) | P(15, 0);
                const digit = comp.model === '7443' ? (raw - 3) : TT7444_GRAY.indexOf(raw);
                const yPins = [1, 2, 3, 4, 5, 6, 7, 9, 10, 11];
                for (let i = 0; i < 10; i++) outPins.set(yPins[i], i === digit ? 0 : 1);
                summary = (digit >= 0 && digit <= 9) ? `DEC=Y${digit}'` : `INVALID (${raw})`;
                return { outPins, summary };
            }
            case '7487': {
                const c = P(1, 0), b = P(8, 0);
                const pairs = [[2, 3], [5, 6], [10, 9], [13, 12]];
                for (const [ap, yp] of pairs) {
                    const a = P(ap, 0);
                    const y = b === 0 ? (c === 0 ? (a ? 0 : 1) : a) : (c === 0 ? 1 : 0);
                    outPins.set(yp, y);
                }
                summary = b === 0 ? (c === 0 ? 'COMP (!A)' : 'TRUE (A)') : (c === 0 ? 'ALL 1' : 'ALL 0');
                return { outPins, summary };
            }
            case '74158': {
                const sel = P(1, 0), enN = P(15, 0);
                const pairs = [[2, 3, 4], [5, 6, 7], [11, 10, 9], [14, 13, 12]];
                for (const [ap, bp, yp] of pairs) {
                    const val = enN === 1 ? 0 : (sel === 1 ? P(bp, 0) : P(ap, 0));
                    outPins.set(yp, val ? 0 : 1);
                }
                summary = enN === 1 ? 'STROBE=1 (Y=1)' : (sel === 1 ? 'SEL !B' : 'SEL !A');
                return { outPins, summary };
            }
            case '74182': {
                const p = [P(4, 1) ? 0 : 1, P(2, 1) ? 0 : 1, P(15, 1) ? 0 : 1, P(6, 1) ? 0 : 1];
                const g = [P(3, 1) ? 0 : 1, P(1, 1) ? 0 : 1, P(14, 1) ? 0 : 1, P(5, 1) ? 0 : 1];
                const ci = P(13, 0);
                const po = p[3] & p[2] & p[1] & p[0];
                const go = g[3] | (p[3] & g[2]) | (p[3] & p[2] & g[1]) | (p[3] & p[2] & p[1] & g[0]);
                const cx = g[0] | (p[0] & ci);
                const cy = g[1] | (p[1] & g[0]) | (p[1] & p[0] & ci);
                const cz = g[2] | (p[2] & g[1]) | (p[2] & p[1] & g[0]) | (p[2] & p[1] & p[0] & ci);
                outPins.set(7, po ? 0 : 1);
                outPins.set(10, go ? 0 : 1);
                outPins.set(12, cx ? 1 : 0);
                outPins.set(11, cy ? 1 : 0);
                outPins.set(9, cz ? 1 : 0);
                summary = `P'=${po ? 0 : 1} G'=${go ? 0 : 1}`;
                return { outPins, summary };
            }
            case '74240':
            case '74241': {
                const inv = comp.model === '74240';
                const g1 = P(1, 0) === 0;
                const g2 = comp.model === '74241' ? (P(19, 1) === 1) : (P(19, 0) === 0);
                const bank1 = [[2, 18], [4, 16], [6, 14], [8, 12]];
                const bank2 = [[11, 9], [13, 7], [15, 5], [17, 3]];
                if (g1) for (const [a, y] of bank1) { const v = P(a, 0); outPins.set(y, inv ? (v ? 0 : 1) : v); }
                if (g2) for (const [a, y] of bank2) { const v = P(a, 0); outPins.set(y, inv ? (v ? 0 : 1) : v); }
                summary = `1G:${g1 ? 'ON' : 'Z'} 2G:${g2 ? 'ON' : 'Z'}`;
                return { outPins, summary };
            }
            case '74257': {
                const sel = P(1, 0), oeN = P(15, 0);
                const units = [[2, 3, 4], [5, 6, 7], [11, 10, 9], [14, 13, 12]];
                if (oeN === 0) {
                    for (const [ap, bp, yp] of units) {
                        outPins.set(yp, sel === 1 ? P(bp, 0) : P(ap, 0));
                    }
                    summary = sel === 1 ? 'SEL B' : 'SEL A';
                } else {
                    summary = 'HI-Z (OE\'=1)';
                }
                return { outPins, summary };
            }
            case '74259': {
                const addr = (P(3, 0) << 2) | (P(2, 0) << 1) | P(1, 0);
                const d = P(13, 0), leN = P(14, 1), mrN = P(15, 1);
                let byte = (st.bits259 || 0) & 0xFF;
                if (mrN === 0 && leN === 1) {
                    byte = 0;
                } else if (mrN === 0 && leN === 0) {
                    byte = d ? (1 << addr) : 0;
                } else if (mrN === 1 && leN === 0) {
                    if (d) byte |= (1 << addr);
                    else byte &= ~(1 << addr);
                }
                if (isCommit) st.bits259 = byte;
                const qPins = [4, 5, 6, 7, 9, 10, 11, 12];
                for (let i = 0; i < 8; i++) outPins.set(qPins[i], (byte >> i) & 1);
                summary = `Q=0x${byte.toString(16).toUpperCase().padStart(2, '0')}`;
                return { outPins, summary };
            }
            case '74299': {
                const s0 = P(1, 0), s1 = P(19, 0), oe1 = P(2, 0), oe2 = P(3, 0);
                const clrN = P(9, 1), clk = P(12, 0), sr = P(11, 0), sl = P(18, 0);
                const dataPins = [16, 4, 15, 5, 14, 6, 13, 7]; // IOH..IOA (0..7)
                let reg = Array.isArray(st.reg299) && st.reg299.length === 8 ? st.reg299.slice() : [0, 0, 0, 0, 0, 0, 0, 0];
                const mode = (s1 << 1) | s0;
                if (clrN === 0) {
                    reg = [0, 0, 0, 0, 0, 0, 0, 0];
                } else if (isCommit && st.prevClk299 === 0 && clk === 1) {
                    if (mode === 3) {
                        for (let i = 0; i < 8; i++) reg[i] = P(dataPins[i], 0);
                    } else if (mode === 2) {
                        // SHIFT_LEFT (pushUp SL -> index 0=IOH)
                        for (let i = 7; i > 0; i--) reg[i] = reg[i - 1];
                        reg[0] = sl;
                    } else if (mode === 1) {
                        // SHIFT_RIGHT (pushDown SR -> index 7=IOA)
                        for (let i = 0; i < 7; i++) reg[i] = reg[i + 1];
                        reg[7] = sr;
                    }
                }
                if (isCommit) { st.reg299 = reg; st.prevClk299 = clk; }
                outPins.set(8, reg[7]);  // QA
                outPins.set(17, reg[0]); // QH
                const oe = oe1 === 0 && oe2 === 0 && (s0 === 0 || s1 === 0);
                if (oe) {
                    for (let i = 0; i < 8; i++) outPins.set(dataPins[i], reg[i]);
                }
                const byteVal = reg.reduce((acc, b, i) => acc | ((b & 1) << (7 - i)), 0);
                summary = `0x${byteVal.toString(16).toUpperCase().padStart(2, '0')} ${oe ? 'OUT' : 'Z'}`;
                return { outPins, summary };
            }
            case '74365': {
                const en = P(1, 0) === 0 && P(15, 0) === 0;
                const pairs = [[2, 3], [4, 5], [6, 7], [10, 9], [12, 11], [14, 13]];
                if (en) for (const [ap, yp] of pairs) outPins.set(yp, P(ap, 0));
                summary = en ? 'ENABLED' : 'HI-Z';
                return { outPins, summary };
            }
            case '74377': {
                const ceN = P(1, 0), clk = P(11, 0);
                const dPins = [3, 4, 7, 8, 13, 14, 17, 18];
                const qPins = [2, 5, 6, 9, 12, 15, 16, 19];
                let byte = (st.byte377 || 0) & 0xFF;
                if (isCommit && ceN === 0 && st.prevClk377 === 0 && clk === 1) {
                    byte = 0;
                    for (let i = 0; i < 8; i++) if (P(dPins[i], 0)) byte |= (1 << i);
                }
                if (isCommit) { st.byte377 = byte; st.prevClk377 = clk; }
                for (let i = 0; i < 8; i++) outPins.set(qPins[i], (byte >> i) & 1);
                summary = `Q=0x${byte.toString(16).toUpperCase().padStart(2, '0')}`;
                return { outPins, summary };
            }
            case '74381': {
                const a = [P(3, 0), P(1, 0), P(19, 0), P(17, 0)];
                const b = [P(4, 0), P(2, 0), P(18, 0), P(16, 0)];
                const s = [P(5, 0), P(6, 0), P(7, 0)];
                const ci = P(15, 0);
                const an = a.map(x => x ? 0 : 1), bn = b.map(x => x ? 0 : 1);
                const u = s[0] | s[1], v = s[1] | s[2], w = s[0] | (1 - s[1]);
                const x = (1 - (s[0] & s[1])) | s[2], y = (s[0] & s[1]) | (1 - s[2]), z = (1 - s[2]) & u;
                const l1 = [...a, ...an, ...b, ...bn, y, x, w, v, u];
                const pal = (vec, prods) => {
                    for (let pi = 0; pi < prods.length; pi++) {
                        const prod = prods[pi];
                        let and = true;
                        for (let j = 0; j < vec.length; j++) {
                            if ((prod & (1 << j)) !== 0 && !vec[j]) { and = false; break; }
                        }
                        if (and) return 0; // Active low NOR
                    }
                    return 1;
                };
                const j = [
                    pal(l1, [0x000c1010, 0x00161001, 0x000a0110]),
                    pal(l1, [0x000c2020, 0x00162002, 0x000a0220]),
                    pal(l1, [0x000c4040, 0x00164004, 0x000a0440]),
                    pal(l1, [0x000c8080, 0x00168008, 0x000a0880])
                ];
                const k = [
                    pal(l1, [0x00131010, 0x000c1001, 0x000c0110, 0x00120101]),
                    pal(l1, [0x00132020, 0x000c2002, 0x000c0220, 0x00120202]),
                    pal(l1, [0x00134040, 0x000c4004, 0x000c0440, 0x00120404]),
                    pal(l1, [0x00138080, 0x000c8008, 0x000c0880, 0x00120808])
                ];
                const l2 = [...j, ...k, z, ci];
                const l = [
                    pal(l2, [0x00000300]),
                    pal(l2, [0x00000301, 0x00000111]),
                    pal(l2, [0x00000303, 0x00000113, 0x00000122]),
                    pal(l2, [0x00000307, 0x00000117, 0x00000126, 0x00000144])
                ];
                const pOut = pal(l2, [0x0000000f]);
                const gOut = pal(l2, [0x00000088, 0x0000004c, 0x0000002e, 0x0000001f]);
                const f = [l[0] ^ k[0], l[1] ^ k[1], l[2] ^ k[2], l[3] ^ k[3]];
                outPins.set(8, f[0]); outPins.set(9, f[1]); outPins.set(11, f[2]); outPins.set(12, f[3]);
                outPins.set(14, pOut); outPins.set(13, gOut);
                const fVal = (f[3] << 3) | (f[2] << 2) | (f[1] << 1) | f[0];
                const sVal = (s[2] << 2) | (s[1] << 1) | s[0];
                summary = `S=${sVal} F=0x${fVal.toString(16).toUpperCase()}`;
                return { outPins, summary };
            }
            case '74390': {
                const cp0 = [P(1, 0), P(15, 0)], cp1 = [P(4, 0), P(12, 0)], mr = [P(2, 0), P(14, 0)];
                let q0 = Array.isArray(st.q0_390) ? st.q0_390.slice(0, 2) : [0, 0];
                let mod5 = Array.isArray(st.mod5_390) ? st.mod5_390.slice(0, 2) : [0, 0];
                const prev0 = Array.isArray(st.prevCp0_390) ? st.prevCp0_390 : [undefined, undefined];
                const prev1 = Array.isArray(st.prevCp1_390) ? st.prevCp1_390 : [undefined, undefined];
                for (let h = 0; h < 2; h++) {
                    if (mr[h] === 1) {
                        q0[h] = 0; mod5[h] = 0;
                    } else if (isCommit) {
                        if (prev0[h] === 1 && cp0[h] === 0) q0[h] = q0[h] ? 0 : 1;
                        if (prev1[h] === 1 && cp1[h] === 0) mod5[h] = (mod5[h] + 1) % 5;
                    }
                }
                if (isCommit) {
                    st.q0_390 = q0; st.mod5_390 = mod5;
                    st.prevCp0_390 = cp0; st.prevCp1_390 = cp1;
                }
                outPins.set(3, q0[0]); outPins.set(5, mod5[0] & 1); outPins.set(6, (mod5[0] >> 1) & 1); outPins.set(7, (mod5[0] >> 2) & 1);
                outPins.set(13, q0[1]); outPins.set(11, mod5[1] & 1); outPins.set(10, (mod5[1] >> 1) & 1); outPins.set(9, (mod5[1] >> 2) & 1);
                summary = `1:${(mod5[0] << 1) | q0[0]} 2:${(mod5[1] << 1) | q0[1]}`;
                return { outPins, summary };
            }
            case '74393': {
                const cp = [P(1, 0), P(13, 0)], mr = [P(2, 0), P(12, 0)];
                let cnt = Array.isArray(st.cnt393) ? st.cnt393.slice(0, 2) : [0, 0];
                const prev = Array.isArray(st.prevCp393) ? st.prevCp393 : [undefined, undefined];
                for (let h = 0; h < 2; h++) {
                    if (mr[h] === 1) cnt[h] = 0;
                    else if (isCommit && prev[h] === 1 && cp[h] === 0) cnt[h] = (cnt[h] + 1) & 0x0F;
                }
                if (isCommit) { st.cnt393 = cnt; st.prevCp393 = cp; }
                const qPins = [[3, 4, 5, 6], [11, 10, 9, 8]];
                for (let h = 0; h < 2; h++) {
                    for (let b = 0; b < 4; b++) outPins.set(qPins[h][b], (cnt[h] >> b) & 1);
                }
                summary = `1:0x${cnt[0].toString(16).toUpperCase()} 2:0x${cnt[1].toString(16).toUpperCase()}`;
                return { outPins, summary };
            }
            case '74541': {
                const en = P(1, 0) === 0 && P(19, 0) === 0;
                const inP = [2, 3, 4, 5, 6, 7, 8, 9];
                const outP = [18, 17, 16, 15, 14, 13, 12, 11];
                if (en) for (let i = 0; i < 8; i++) outPins.set(outP[i], P(inP[i], 0));
                summary = en ? 'ENABLED' : 'HI-Z';
                return { outPins, summary };
            }
            case '74594': {
                const srClrN = P(10, 1), srClk = P(11, 0), rClk = P(12, 0), rClrN = P(13, 1), ser = P(14, 0);
                let shift = (st.shift594 || 0) & 0xFF;
                let latch = (st.latch594 || 0) & 0xFF;
                const preShift = shift;
                const shiftEdge = isCommit && st.prevSrClk594 === 0 && srClk === 1;
                const storeEdge = isCommit && st.prevRClk594 === 0 && rClk === 1;
                if (srClrN === 0) shift = 0;
                else if (shiftEdge) shift = ((shift << 1) | ser) & 0xFF;
                if (rClrN === 0) latch = 0;
                else if (storeEdge) latch = (shiftEdge && srClrN !== 0) ? preShift : shift;
                if (isCommit) {
                    st.shift594 = shift; st.latch594 = latch;
                    st.prevSrClk594 = srClk; st.prevRClk594 = rClk;
                }
                const qPins = [15, 1, 2, 3, 4, 5, 6, 7];
                for (let i = 0; i < 8; i++) outPins.set(qPins[i], (latch >> i) & 1);
                outPins.set(9, (shift >> 7) & 1); // QH'
                summary = `OUT=0x${latch.toString(16).toUpperCase().padStart(2, '0')}`;
                return { outPins, summary };
            }
            case '74640': {
                const dir = P(1, 1), oeN = P(19, 0);
                const aPins = [2, 3, 4, 5, 6, 7, 8, 9];
                const bPins = [18, 17, 16, 15, 14, 13, 12, 11];
                if (oeN === 0) {
                    for (let i = 0; i < 8; i++) {
                        if (dir === 1) outPins.set(bPins[i], P(aPins[i], 0) ? 0 : 1);
                        else outPins.set(aPins[i], P(bPins[i], 0) ? 0 : 1);
                    }
                    summary = dir === 1 ? 'DIR: !A → B' : 'DIR: !B → A';
                } else {
                    summary = 'HI-Z (OE\'=1)';
                }
                return { outPins, summary };
            }
            case '74670': {
                const weN = P(12, 1), oeN = P(11, 1);
                const wa = (P(13, 0) << 1) | P(14, 0);
                const ra = (P(4, 0) << 1) | P(5, 0);
                const regs = Array.isArray(st.rf670) && st.rf670.length === 4 ? st.rf670.slice() : [0, 0, 0, 0];
                const dVal = (P(3, 0) << 3) | (P(2, 0) << 2) | (P(1, 0) << 1) | P(15, 0);
                if (weN === 0) regs[wa] = dVal;
                if (isCommit) st.rf670 = regs;
                const readVal = regs[ra];
                if (oeN === 0) {
                    outPins.set(10, (readVal >> 0) & 1);
                    outPins.set(9, (readVal >> 1) & 1);
                    outPins.set(7, (readVal >> 2) & 1);
                    outPins.set(6, (readVal >> 3) & 1);
                }
                summary = `${weN === 0 ? 'WR' : 'RD'} R[${ra}]=0x${readVal.toString(16).toUpperCase()}`;
                return { outPins, summary };
            }
            case '744060': {
                const rs = P(11, 0), mr = P(12, 0);
                let cnt = (st.cnt4060 || 0) & 0x3FFF;
                if (mr === 1) cnt = 0;
                else if (isCommit && st.prevRs4060 === 1 && rs === 0) cnt = (cnt + 1) & 0x3FFF;
                if (isCommit) { st.cnt4060 = cnt; st.prevRs4060 = rs; }
                const outMap = [[7, 3], [5, 4], [4, 5], [6, 6], [14, 7], [13, 8], [15, 9], [1, 11], [2, 12], [3, 13]];
                for (const [pin, bit] of outMap) outPins.set(pin, (cnt >> bit) & 1);
                summary = `CNT=${cnt}`;
                return { outPins, summary };
            }
            case '744094': {
                const str = P(1, 0), d = P(2, 0), cp = P(3, 0), oe = P(15, 1);
                let shift = (st.shift4094 || 0) & 0xFF;
                let store = (st.store4094 || 0) & 0xFF;
                let qs2 = st.qs2_4094 ? 1 : 0;
                if (isCommit && st.prevCp4094 === 0 && cp === 1) {
                    shift = ((shift << 1) | d) & 0xFF;
                }
                if (isCommit && st.prevCp4094 === 1 && cp === 0) {
                    qs2 = (shift >> 7) & 1;
                }
                if (str === 1) store = shift;
                if (isCommit) {
                    st.shift4094 = shift; st.store4094 = store;
                    st.qs2_4094 = qs2; st.prevCp4094 = cp;
                }
                const qPins = [4, 5, 6, 7, 14, 13, 12, 11];
                if (oe === 1) for (let i = 0; i < 8; i++) outPins.set(qPins[i], (store >> i) & 1);
                outPins.set(9, (shift >> 7) & 1); // QS1
                outPins.set(10, qs2);            // QS2
                summary = `0x${store.toString(16).toUpperCase().padStart(2, '0')} ${oe === 1 ? 'OUT' : 'Z'}`;
                return { outPins, summary };
            }
            default:
                return null;
        }
    }

    // Stamp declarative electrical family profiles (SCHMITT / CMOS / TTL) onto catalog specs
    const SCHMITT_SET = new Set(['7413', '7414', '7418', '7419', '7424', '74132']);
    const CMOS_SET = new Set(['4017', '744060', '744094']);
    for (const [model, spec] of Object.entries(EXTRA_74XX_CATALOG)) {
        if (!spec.family) {
            spec.family = SCHMITT_SET.has(model) ? 'SCHMITT' : CMOS_SET.has(model) ? 'CMOS' : 'TTL';
        }
    }

    const pack = {
        EXTRA_74XX_CATALOG,
        evalExtra74xxIC
    };

    root.LogicIC74xxPack = pack;
    if (typeof module !== 'undefined' && module.exports) {
        module.exports = pack;
    }
})(typeof window !== 'undefined' ? window : globalThis);
