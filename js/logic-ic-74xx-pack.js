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
            outputs: [13, 12, 11, 10, 9, 15, 14], gates: []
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
            outputs: [13, 12, 11, 10, 9, 15, 14], gates: []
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
        }
    };

    function evalExtra74xxIC(comp, spec, P, st, isCommit) {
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
                if (biN === 0) mask = 0;
                else if (ltN === 0) mask = 0b1111111;
                else if (val === 0 && rbiN === 0) mask = 0;
                else mask = SEG7_TABLE[val & 0x0f];
                const segPins = [13, 12, 11, 10, 9, 15, 14]; // a..g
                for (let i = 0; i < 7; i++) {
                    const lit = Boolean(mask & (1 << i));
                    outPins.set(segPins[i], activeLow ? (lit ? 0 : 1) : (lit ? 1 : 0));
                }
                summary = biN === 0 ? 'BLANK' : ltN === 0 ? 'LAMP TEST' : `DIGIT=${val <= 9 ? val : 'SYM'}`;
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
                    if (isBcd && cnt > 9) cnt = 9;
                } else if (isCommit && enN === 0 && st.prevClk19x === 0 && clk === 1) {
                    if (dnUp === 0) cnt = cnt >= maxVal ? 0 : cnt + 1; // 0 = UP
                    else cnt = cnt <= 0 ? maxVal : cnt - 1;            // 1 = DOWN
                }
                if (isCommit) { st.cnt19x = cnt; st.prevClk19x = clk; }
                const atLimit = (dnUp === 0 && cnt === maxVal) || (dnUp === 1 && cnt === 0);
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
                let cnt = Math.min(9, Math.max(0, st.cnt192 || 0));
                if (clr === 1) {
                    cnt = 0;
                } else if (ldN === 0) {
                    cnt = Math.min(9, (P(9, 0) << 3) | (P(10, 0) << 2) | (P(1, 0) << 1) | P(15, 0));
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
                outPins.set(15, pGroup ? 0 : 1);       // P' active-low carry propagate
                outPins.set(16, cout ? 0 : 1);         // Cn+4 active-low carry out
                outPins.set(17, gGroup ? 0 : 1);       // G' active-low carry generate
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
                let q = st.q121 ? 1 : 0;
                if (isCommit) {
                    if (st.prevGate121 === 0 && gate === 1) q = 1;
                    else if (gate === 0) q = 0;
                    st.q121 = q;
                    st.prevGate121 = gate;
                }
                outPins.set(6, q);
                outPins.set(1, q ? 0 : 1);
                summary = q ? 'PULSE HIGH' : 'IDLE';
                return { outPins, summary };
            }
            case '74123': {
                const stepOS = (a, b, clr, prevQ, prevG) => {
                    const g = (a === 0 && b === 1 && clr === 1) ? 1 : 0;
                    let q = prevQ;
                    if (clr === 0) q = 0;
                    else if (isCommit) {
                        if (prevG === 0 && g === 1) q = 1;
                        else if (g === 0) q = 0;
                    }
                    return [q, g];
                };
                const [q1, g1] = stepOS(P(1, 1), P(2, 1), P(3, 1), st.q123_1 ? 1 : 0, st.prevG123_1);
                const [q2, g2] = stepOS(P(9, 1), P(10, 1), P(11, 1), st.q123_2 ? 1 : 0, st.prevG123_2);
                if (isCommit) {
                    st.q123_1 = q1; st.prevG123_1 = g1;
                    st.q123_2 = q2; st.prevG123_2 = g2;
                }
                outPins.set(13, q1); outPins.set(4, q1 ? 0 : 1);
                outPins.set(5, q2); outPins.set(12, q2 ? 0 : 1);
                summary = `1Q=${q1} 2Q=${q2}`;
                return { outPins, summary };
            }
            default:
                return null;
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
