# Logic Simulation Architecture & Feature Comparison: Logisim-evolution vs. Electricsim

**Date:** 2026-12-06  
**Scope:** Comprehensive codebase audit comparing `Logisim-evolution-main` (`src/main/java/com/cburch/logisim/`) against `Electricsim` (`js/`, `pages/`, `css/`) across simulation engines, component libraries, 74xx TTL ICs, combinational analysis/synthesis, verification/inspection tools, and peripheral subsystems.

---

## 1. Simulation Engine, Value Algebra, Propagation & Connectivity

### 1.1 Architecture Overview

Electricsim operates **three** distinct digital/mixed-signal simulation pipelines across two user-facing labs, whereas Logisim-evolution unifies all digital simulation under a single event-driven hierarchical engine:

| Dimension | Logisim-evolution (`circuit/`, `data/`) | Electricsim Logic Gate Lab (`logic-model.js`, `logic-evaluator.js`, `logic.js`) | Electricsim Logic IC Lab & Electronics Lab (`logic-ic-classic.js`, `logic-ic-lab.js`, `electronics-solver.js`) |
| :--- | :--- | :--- | :--- |
| **Execution Model** | Single unified discrete-event priority-queue `Propagator` (`Propagator.java:56-330`) | Full-graph Kahn topological sort + 16-pass Gauss-Seidel feedback relaxation (`logic-evaluator.js:653-1076`) | Global fixed-point loop (`256` digital passes in classic; `16` outer MNA × `128` inner digital passes in hybrid) + `16`-pass `ripplePass` |
| **Signal Algebra** | **5-state packed bitmasks** `(width, error, unknown, value)` (`Value.java:21-49, 289-325`): `FALSE`, `TRUE`, `UNKNOWN` (Hi-Z), `ERROR` (conflict), `NIL` (`0..64` bits) | **2-state scalar** (`0 \| 1`) + node booleans `{ valid, floating, loop }` (`logic-evaluator.js:754-921`) + `16`-bit 4-variable truth-mask | **3-state scalar** (`0 \| 1 \| null`) + net `conflict` boolean (`logic-ic-classic.js:2493-2520`, `electronics-solver.js:2193-2220`) |
| **Multi-Bit Buses** | Native `BitWidth` (`1..64`), `WireBundle` union-find width check, `Splitter` via `WireThread` (`CircuitWires.java:596-757`, `Splitter.java:113-151`) | **None** (1-bit scalar pins only; max 12 inputs `A–P`, max 8 outputs `F–V`) | **None** (`logic_bar` & `hex_input` are arrays of independent 1-bit pins; no bus wires or splitters) |
| **Net Topology** | Multi-driver nets via `ValuedBus` & `WireThread`, `Tunnel` aliasing, `PullResistor` (`CircuitWires.java:162-505, 759-829`) | **Strict single-driver** point-to-point wires (`connectWire` deletes prior wire on `toPin`, `logic-model.js:880-881`) | Multi-driver union-find nets across wires, breadboard strips, and auto-snapped pins; strong vs. weak driver maps |
| **Contention Handling** | Bitwise `disagree = (a.val ^ b.val) & ~(a.unk \| b.unk)` sets `ERROR`, propagating `E` downstream (`Value.java:366-417`) | Impossible by construction (single-driver wire filter) | Classic forces `net.value = 1` on `conflict` (`logic-ic-classic.js:2498`); Hybrid sets MNA threshold voltage (`electronics-solver.js:2204`); **neither propagates `ERROR`** |
| **Timing & Delays** | Unit-delay floor (`delay >= 1`, `Propagator.java:254-256`) + optional `simRandomShift` noise (`269-282`) | **Zero-delay** synchronous evaluation; no `tpdNs` or event scheduling | Global `tpdNs` **summed across all powered ICs** (`logic-ic-classic.js:2821`, `electronics-solver.js:2611`), not topological critical path |
| **Oscillation Detection** | Tracks `iters` vs `simLimit`; at `3/4 * simLimit` logs touched points (`oscPoints`); at `simLimit` halts & highlights oscillating locus (`Propagator.java:190-215`, `Simulator.java:579-594`) | Marks non-converging `loopNodeIds` as `loop: true` after 16 passes (`logic-evaluator.js:985-1025`); no cycle breakdown or auto-pause | **None** — odd-inverter rings burn all 256/128 iterations silently and freeze at final parity |
| **Subcircuits / Hierarchy** | Full `SubcircuitFactory` with per-instance `CircuitState` sharing root `Propagator` (`SubcircuitFactory.java:299-413`, `CircuitState.java:562-583`) | **None** (flat single-sheet documents) | **None** (flat single-sheet documents) |
| **Mixed-Signal Physics** | Purely digital (even `PullResistor` and `TransmissionGate` have no voltage/current) | Purely digital | *(Electricsim strength)* Full MNA DC + Backward-Euler RC/RL transient solver (`electronics-solver.js`), LED `Vf`/burnout, BJT/MOSFET/op-amp PWL, NE555 RC physics |

### 1.2 Critical Engine Behavioral Findings

1. **Dominant-Input Semantics (`AND(0, Z) = 0`, `OR(1, Z) = 1`):**
   - Logisim (`Value.java:327-343, 516-542`, `GateFunctions.java:14-66`) implements 4-state dominant-value logic on `AND`, `NAND`, `OR`, `NOR` so a known `0` on `AND` or known `1` on `OR` overrides an `UNKNOWN` (`Z`) or `ERROR` (`E`) sibling input.
   - Electricsim's **IC Lab** (`evalSingleGate`, `logic-ic-classic.js:1305-1336`, `logic-ic-lab.js:2162-2193`) *already implements* this dominant-input rule, enabling gate-level `7400`/`7402` cross-coupled latches.
   - Electricsim's **Logic Gate Lab** (`logic-evaluator.js:789-837`), however, aborts the entire gate to `{ valid: false, floating: true, live: null }` whenever any non-optional input pin is unconnected.
2. **Conflation of Hi-Z, Floating, and Indeterminate Voltage (`null`) in IC Lab:**
   - In IC Lab (`logic-ic-classic.js:2517`, `electronics-solver.js:2204`), Hi-Z (`74125`/`74244`/`74245`/`74373`/`74374` with `OE'=1`), unconnected wires, and mid-threshold voltages (`0.8 V < V < 2.0 V`) all collapse to `null`.
   - When an MSI IC reads a `null` input, `P(pin, def)` (`logic-ic-classic.js:1742-1745`) silently substitutes a hardcoded default `0` or `1` instead of distinguishing `UNKNOWN` (`Z`) from `ERROR` (`E`).
3. **Clock Scheduler Divergence Between Classic & Electronics Lab:**
   - `logic-ic-classic.js` (`8444-8546`) runs a configurable `0.5–4 Hz` clock transport plus `33 ms` NE555 RC stepping.
   - `logic-ic-lab.js` (`6182-6230, 8962-8971`) runs a `requestAnimationFrame` transient loop (`5` substeps/frame for `ic555`) alongside a **hardcoded `setInterval(..., 500)` (1 Hz)** clock loop with no frequency selector.
4. **MNA Performance Bottleneck in `electronics-solver.js`:**
   - `evaluateHybridBench` (`electronics-solver.js:321-3612`) rebuilds union-find nets, breadboard pin maps, and solves a dense $M \times M$ `Float64Array` Gaussian elimination across *every* substep (`5` substeps/frame × up to `16` outer + `16×12` inner passes), without caching static topology or partitioning disconnected resistive islands.

---

## 2. Logic Gate Lab Components vs. Logisim-evolution Standard Libraries

Electricsim Gate Lab currently provides **33** gate/block types (`logic-model.js:8-22`) plus `input`, `output`, `const0`, and `const1` — all strictly 1-bit scalar. Logisim-evolution provides **~69** distinct factories across `gates/`, `plexers/`, `arith/`, `bfh/`, `memory/`, `wiring/`, and `io/`.

### 2.1 `std/gates/` (Logisim: 13 tools vs. Electricsim: 8 gates)

| Component | Logisim-evolution | Electricsim Gate Lab | Discrepancies & Missing Features |
| :--- | :--- | :--- | :--- |
| **NOT / Buffer** | `NotGate.java`, `Buffer.java` | `NOT`, `BUF` | Missing `1..64`-bit width, narrow/wide size, and `OUTPUT_01` / `OUTPUT_0Z` (open-drain) / `OUTPUT_Z1` (open-source) attributes. |
| **AND / OR / NAND / NOR** | `AndGate.java`, `OrGate.java`, `NandGate.java`, `NorGate.java` | `AND`, `OR`, `NAND`, `NOR` | Electricsim clamps `fanIn` to `2..4` (vs. `2..64`), lacks per-input negation bubbles (`NegateAttribute`), multi-bit width, `0Z`/`Z1` output modes, and dominant-input evaluation when one pin is floating. |
| **XOR / XNOR** | `XorGate.java`, `XnorGate.java` | `XOR`, `XNOR` | **Semantic mismatch on 3+ inputs:** Logisim defaults to `XOR_ONE` (exactly one `1` input) with an attribute toggle to `XOR_ODD` (odd parity); Electricsim hardcodes odd parity (`XOR_ODD`). |
| **Odd / Even Parity** | `OddParityGate.java`, `EvenParityGate.java` | *Missing* | Dedicated IEC rectangular parity gates (`2k+1`, `2k`), configurable inputs & bus width. |
| **Controlled Buffer / Inverter** | `ControlledBuffer.java` | *Missing* | Tri-state buffer/inverter (`Z` when `C=0`, `A`/`~A` when `C=1`, `E` when `C=E`). |
| **PLA** | `Pla.java`, `PlaTable.java` | *Missing* | Programmable Logic Array (configurable `inWidth`/`outWidth` + SOP table editor). |

### 2.2 `std/plexers/` (Logisim: 5 tools vs. Electricsim: 5 fixed 1-bit blocks)

| Component | Logisim-evolution | Electricsim Gate Lab | Discrepancies & Missing Features |
| :--- | :--- | :--- | :--- |
| **Multiplexer** | `Multiplexer.java` | `MUX2`, `MUX4` | Missing `8:1`, `16:1`, `32:1` (`selectBits = 1..5`), multi-bit data width, optional `EN` pin, and `DISABLED_FLOATING` (`Z`) vs `DISABLED_ZERO` (`0`). |
| **Demultiplexer** | `Demultiplexer.java` | `DEMUX4` | Missing `1:2`, `1:8`, `1:16`, `1:32`, multi-bit width, optional `EN`, and `Z` vs `0` disabled mode. |
| **Decoder** | `Decoder.java` | `DEC24` | Missing `1:2`, `3:8`, `4:16`, `5:32`, optional `EN`, and `Z` vs `0` disabled mode. |
| **Priority Encoder** | `PriorityEncoder.java` | `ENC42` | Missing `8:3`, `16:4`, `32:5`, `EI` (Enable In) / `EO` (Enable Out) cascade pins, and `Z` vs `0` disabled mode. |
| **Bit Selector** | `BitSelector.java` | *Missing* | Slices a `groupWidth`-bit chunk out of a multi-bit bus via select index. |

### 2.3 `std/arith/` & `std/bfh/` (Logisim: 15 tools vs. Electricsim: 3 fixed 1-bit blocks)

| Component | Logisim-evolution | Electricsim Gate Lab | Discrepancies & Missing Features |
| :--- | :--- | :--- | :--- |
| **Adder** | `Adder.java` (`1..64`-bit) | `HA`, `FA` (1-bit) | Missing configurable N-bit ripple/bus `Adder(width)`. |
| **Comparator** | `Comparator.java` (`1..64`-bit, Signed/Unsigned) | `COMP2` (1-bit) | `COMP2` is 1-bit only; missing N-bit Signed/Unsigned `Comparator`. |
| **Subtractor, Multiplier, Divider, Negator** | `Subtractor`, `Multiplier`, `Divider`, `Negator` | *Missing* | Essential multi-bit datapath arithmetic blocks. |
| **Shifter, BitAdder, BitFinder** | `Shifter`, `BitAdder`, `BitFinder` | *Missing* | Logical/Arithmetic/Rotate barrel shifter, popcount, LSB/MSB `0`/`1` scanner. |
| **Absolute, MinMax, Sqrt, Exp** | `Absolute`, `MinMax`, `SquareRoot`, `Exponentiator` | *Missing* | Extended unsigned/signed arithmetic blocks. |
| **BinToBcd, BcdTo7Seg** | `bfh/BinToBcd`, `bfh/BcdToSevenSegmentDisplay` | *Missing in Gate Lab* | Double-dabble binary-to-BCD and BCD-to-7-seg decoder. |

### 2.4 `std/memory/` (Logisim: 11 tools vs. Electricsim: 15 fixed blocks)

| Component | Logisim-evolution | Electricsim Gate Lab | Discrepancies & Missing Features |
| :--- | :--- | :--- | :--- |
| **Flip-Flops & Latches** | `SRFlipFlop`, `DFlipFlop`, `JKFlipFlop`, `TFlipFlop` | `SR_LATCH`, `D_LATCH`, `SR_FF`, `D_FF`, `JK_FF`, `T_FF` | Electricsim FFs lack active `PRE` (Preset) input (except `CLR'` on `D_FF`/`JK_FF`/`T_FF`), lack configurable trigger (`RISING`/`FALLING`/`HIGH`/`LOW`), and `SR_FF` `S=1,R=1` outputs `{q:0,qBar:0}` instead of `ERROR`. |
| **Register** | `Register.java` (`1..64`-bit) | `REG4` (fixed 4-bit) | Fixed 4-bit scalar pins, rising-edge only, no configurable bit width or inline hex editing. |
| **Counter** | `Counter.java` (`1..64`-bit, `max`, `wrap`/`stay`, `Load`/`Count`/`UpDown`) | `CNT4`, `BCD_CNT`, `RING4`, `JOHN4` | `CNT4`/`BCD_CNT` lack parallel load (`LD`) and configurable bit width/max. (`RING4` and `JOHN4` are Electricsim strengths to retain!) |
| **Shift Register** | `ShiftRegister.java` (`1..64` stages × `1..64` width) | `SREG4`, `SISO4`, `PISO4`, `USR4` | Split into 4 fixed 4-bit blocks; `PISO4` uses async `SH/LD'` and shifts `0` instead of a `SI` pin. |
| **RAM / Dual-Port RAM / ROM / Random** | `Ram.java`, `DualRam.java`, `Rom.java`, `Random.java` | *Missing* | **Major Gap** — no addressable memory arrays or PRNG exist in Electricsim. |

### 2.5 `std/wiring/` & `std/io/`

- **Missing in Gate Lab (`std/wiring/`):** `Splitter`, `Tunnel`, `PullResistor`, `BitExtender`, `DoNotConnect`, `PowerOnReset`, `Transistor`, `TransmissionGate`.
- **Missing in Gate Lab (`std/io/`):** `Button`, `DipSwitch`, `LED`, `LedBar`, `RgbLed`, `SevenSegment`, `HexDigit`, `DotMatrix`, `MatrixKeypad`, `Joystick`, `TTY`, `Keyboard`, `RealTimeClock`, `PortIo`, `ReptarLocalBus`, `Telnet`, `Video`, `Buzzer`, `Probe` (several already exist in IC Lab, none in Gate Lab).
- **Electricsim-Only Strength:** `TIMER555` (`logic-model.js:518-537`) provides an interactive 555 behavioral block directly in Gate Lab (note: `DIS` currently mirrors `q` rather than open-collector pull-down).

---

## 3. Logic IC Lab & Electronics Lab: Complete 74xx TTL Library Comparison

- **Logisim-evolution `std/ttl/`**: **85** IC models (`TtlLibrary.java:31-117`) across 126 Java files (including 31 `*HdlGenerator` files and 10 shared helpers).
- **Electricsim**: **79** IC models in `logic-ic-classic.js` + `logic-ic-74xx-pack.js` (**77** `74xx` + `4017` + `NE555`; `logic-ic-lab.js` exposes **78**, omitting `NE555` in favor of analog `ic555`).

### 3.1 Inventory Breakdown (85 Logisim vs. 79 Electricsim)

1. **50 Shared ICs + `4017` ↔ `744017`:**
   `7400`, `7402`, `7404`, `7405`, `7408`, `7410`, `7411`, `7414`, `7420`, `7421`, `7427`, `7430`, `7432`, `7442`, `7447`, `7474`, `7476`, `7485`, `7486`, `7493`, `74107`, `74123`, `74125`, `74132`, `74138`, `74139`, `74148`, `74151`, `74153`, `74157`, `74161`, `74163`, `74164`, `74165`, `74166`, `74173`, `74175`, `74181`, `74190`, `74192`, `74193`, `74194`, `74244`, `74245`, `74266`, `74273`, `74283`, `74374`, `74595`, `74688` (plus `4017` ↔ `744017`).

2. **34 Logisim TTL ICs Absent from Electricsim:**
   - **Gates & Schmitt (10):** `7413` (Dual 4-NAND Schmitt, NC 3/11), `7418` (Dual 4-NAND Schmitt), `7419` (Hex Schmitt INV), `7424` (Quad 2-NAND Schmitt), `7434` (Hex non-inv buffer), `7436` (Quad 2-NOR std pinout), `7438` (Quad 2-NAND OC buffer), `7451` (Dual 2-wide AOI), `7454` (4-wide AOI), `7458` (Dual 2-wide AO), `7464` (4-2-3-2 AOI), `744075` (Triple 3-OR CMOS pinout) — *(12 gate ICs total)*.
   - **Decoders / MUX / Arithmetic / ALU (6):** `7443` (Excess-3 to dec), `7444` (Gray to dec), `7487` (4-bit True/Comp/0/1), `74158` (Quad 2:1 MUX inv), `74182` (Look-ahead carry gen), `74381` (4-bit ALU 20-pin).
   - **3-State Buffers / Transceivers (4):** `74240` (Octal inv 3-state buf), `74241` (Octal non-inv 3-state buf `1G', 2G`), `74257` (Quad 2:1 3-state MUX), `74365` (Hex 3-state buf), `74541` (Octal flow-through 3-state buf), `74640` (Octal inv bidir transceiver) — *(6 buffer/mux/xcvr ICs total)*.
   - **Latches / Registers / Register File (5):** `74259` (8-bit addressable latch), `74299` (8-bit universal bidir shift/storage reg w/ 3-state I/O), `74377` (Octal D-FF w/ `EN'`), `74594` (8-bit shift + storage reg w/ `RCLR'`), `74670` (4×4 register file, independent R/W ports, 3-state), `744094` (8-bit shift-and-store bus reg).
   - **Counters (3):** `74390` (Dual 4-bit decade ripple counter), `74393` (Dual 4-bit binary ripple counter), `744060` (14-stage binary ripple counter).
   *(Total: 12 + 6 + 6 + 6 + 3 = 33 + 1? Let's count carefully: `7413, 7418, 7419, 7424, 7434, 7436, 7438, 7443, 7444, 7451, 7454, 7458, 7464, 7487, 74158, 74182, 74240, 74241, 74257, 74259, 74299, 74365, 74377, 74381, 74390, 74393, 74541, 74594, 74640, 74670, 744060, 744075, 744094, 747266` = **34** distinct ICs + `744017` = 35).*

3. **29 Electricsim-Only ICs (Keep!):**
   `NE555`, `4017`, `7401`, `7403`, `7406`, `7407`, `7425`, `7448`, `7473`, `7475`, `7483`, `7490`, `7492`, `74109`, `74112`, `74121`, `74126`, `74147`, `74154`, `74155`, `74160`, `74162`, `74174`, `74191`, `74195`, `74251`, `74279`, `74280`, `74373`.

### 3.2 Behavioral & Pinout Discrepancies on Shared ICs

1. **`74266` (Quad 2-Input XNOR) — Pinout & Open-Collector Bug:**
   - **Logisim (`Ttl74266.java`):** Authentic SN74LS266N outputs are `{3, 4, 10, 11}` (gates `{1,2->3, 5,6->4, 8,9->10, 12,13->11}`) with **open-collector** outputs; totem-pole `{3, 6, 8, 11}` is `Ttl747266`.
   - **Electricsim (`logic-ic-classic.js:151-163`, `logic-ic-lab.js:206-218`):** Currently assigns `QUAD_STD_GATES('XNOR')` (`{3, 6, 8, 11}`) without `openCollector: true`, and lacks `747266`.
2. **`74121` & `74123` (Monostable Multivibrators) — Missing Timed Pulse / RC Duration:**
   - **Logisim (`Ttl74123.java`):** Models configurable `Rext`/`Cext`, holds `Q=1` for computed `K * Rext * Cext` simulated ticks, supports retriggering and `CLR'`.
   - **Electricsim (`logic-ic-74xx-pack.js:1007-1045`):** Drops `Q` back to `0` immediately when the trigger input returns to idle (`else if (g === 0) q = 0`), producing no sustained one-shot pulse on momentary button/edge triggers.
3. **`7447` (BCD-to-7-Segment Decoder) — Missing Bidirectional `BI'/RBO'`:**
   - **Logisim (`Ttl7447.java:78-96`):** Pin 4 (`BI'/RBO'`) drives LOW (`FALSE`) when `RBI'=0`, `LT'=1`, `ABCD=0` for cascaded leading-zero blanking.
   - **Electricsim (`logic-ic-74xx-pack.js:599-616`):** Treats Pin 4 strictly as input `BI'` and never drives `RBO'`.
4. **`74190` & `74192` — Illegal BCD Parallel Load Handling:**
   - **Logisim (`Ttl74190.java:69-72, 323-354`, `Ttl74192.java:207`):** `74190` loads raw `0..15` and follows TI Figure 3 (`COUNT_UP`/`COUNT_DOWN`) recovery; `74192` resets illegal loaded BCD `> 9` to `0`.
   - **Electricsim (`logic-ic-74xx-pack.js:870-899`):** Clamps loaded BCD `> 9` to `9` on both `74190` and `74192`.
5. **`4017` vs. `744017` — Missing `CP1'` Falling-Edge Clock:**
   - **Logisim (`Ttl744017.java:142-145`):** Advances either on rising `CP0` (pin 14) with `CP1'=0` **or** falling `CP1'` (pin 13) with `CP0=1`.
   - **Electricsim (`logic-ic-classic.js:2351`):** Clocks only on rising `CLK` (pin 14) with `EN'=0`.
6. **`74181` (4-Bit ALU) — `P'`/`G'` Lookahead Convention & `M=1` `Cn+4'`:**
   - **Logisim (`Ttl74181.java:236-251`):** Uses Active-Low operand `P'`/`G'` convention (`P'`/`G'` swapped vs Active-High) and `Co = !g` when `M=1`.
   - **Electricsim (`logic-ic-74xx-pack.js:926-982`):** Uses Active-High `P'`/`G'` equations (explicitly verified by `tests/logic-ic-lab.test.js:2688-2710`) and forces `Cn+4'=1` when `M=1`.
7. **Electricsim Authentic Strengths to Preserve:**
   - `7474` / `7476` `PRE'=0 && CLR'=0` drives `Q=1, Q'=1` per SN74LS74A/76A datasheet (more accurate than Logisim's `UNKNOWN`).
   - `74192` / `74193` combinational `CO'`/`BO'` and `74166` `CLK | INH` OR-gate gating match TI silicon accurately.
   - `NE555` / `ic555` real Thévenin RC & MNA transient solver (`logic-ic-classic.js:1610-1720`, `electronics-solver.js`), X-Ray internal gate visualization, and breadboard physical straddling.

---

## 4. Combinational Analysis, Verification Tools & Remaining Subsystems

### 4.1 Combinational Analysis, Minimization & Synthesis (`analyze/`, `std/gates/CircuitBuilder.java`)

| Capability | Logisim-evolution | Electricsim (`logic-expression.js`, `logic-simplify.js`, `logic-synthesis.js`) |
| :--- | :--- | :--- |
| **Boolean Expression Parser** | Full 15-tier precedence lexer/parser (`Parser.java`) supporting multi-char identifiers, bus subscripts (`foo[2]`), implicit AND (`A B`), postfix `'`, prefix `~`/`!`/`¬`, `OUT = expr`, and offset error highlighting. | **None** — `logic-expression.js` is an AST-to-text/DOM formatter only. |
| **Truth Table** | Up to **20 inputs** (`1M` rows), **256 outputs**, multi-bit bus vars, row compaction with `-`, live cell editing (`0`/`1`/`-`), CSV/TXT/LaTeX export. | Up to **12 inputs** (`A–P`), **8 outputs** (`F–V`), displays max **6 inputs (64 rows)**, read-only (`0`, `1`, `↻`, `?`), no don't-care `-`. |
| **Boolean Minimizer** | Quine-McCluskey + Petrick's Method (`Implicant.java`) supporting don't-care `-`, SOP & POS; auto up to **6 inputs**, background job up to **20 inputs**. | Exact `3^k` cube enumeration + branch-and-bound (`logic-simplify.js`); strictly **≤4 inputs** (projects >4 inputs onto current slice of `5..N`), **no don't-care `-`**. |
| **Karnaugh Map** | **2–6 variables** (`KarnaughMapPanel.java`), Numbered & Lined headers, translucent colored rounded-loop overlays, hover group expression, click cell to cycle `0 → 1 → x`. | **1–4 variables**, HTML `<table>` cells, clickable PI group chips highlighting cells, click cell drives schematic inputs (read-only). |
| **Circuit Synthesis** | Multi-level factored AST (`CircuitDetermination.java`), optional 2-input decomposition, NAND-only (when XOR-free), multi-bit `Splitter` generation. | Two-level SOP/POS/NAND/NOR (`logic-synthesis.js`), chunks >4 inputs, shares inverters & term gates, self-verifies `mask16`. Uniquely supports **NOR-only** and **XOR→NAND/NOR**. |
| **Circuit Extraction** | Symbolic gate extraction (`Analyze.java`) + `2^k` simulation fallback. | Symbolic extraction **including MSI blocks** (`HA`, `FA`, `MUX2/4`, `DEC24`, `ENC42`, `COMP2`, latches) + interactive AST-to-gate hover highlight! *(Note: `DEMUX4` falls through to generic).* |

### 4.2 Simulation Inspection, Verification & Memory Tools

| Tool | Logisim-evolution | Electricsim |
| :--- | :--- | :--- |
| **Chronogram / Timing Diagram** | `LogFrame` / `ChronoPanel` / `Signal.java`: Step, Real-Time, and Clocked (`RISING`/`FALLING`/`HIGH`/`LOW`/`DUAL`) capture; coarse vs fine (gate-delay) granularity; multi-bit bus envelopes (`hex`/`dec`/`bin`), `E`/`X` shading, red time cursor, horizontal zoom, PNG & **WaveDrom JSON export**. | **Missing** in both Logic Lab and Logic IC Lab (`electronics.html` has only a 1-channel `scope_mini` analog DSO). |
| **Automated Test Vector Runner** | `TestVector.java` / `TestVectorEvaluator.java` / `TestFrame.java`: `.txt` whitespace format with `#` comments, `name[w]`, `<set>`/`<seq>` sequential columns, `<DC>`, `<FLOAT>`, `<clk>`, Pass/Fail table, `Show` replay, CLI runner. | **Missing.** |
| **Hex Memory Editor** | `HexEditor.java` / `HexFile.java`: Virtualized hex grid, range selection, clipboard, go-to-address, **11 formats** (`v2.0 raw` RLE, `v3.0 hex words/bytes`, Binary, ASCII) with auto-detection. | **Missing** (no RAM/ROM components exist yet). |
| **Circuit Statistics & Delay** | `FileStatistics.java`: BOM table with Simple, Unique, and Recursive counts across subcircuit hierarchy. No static `tpdNs`. | Logic Lab tracks `depth` & `CMOS_TRANSISTORS`; IC Lab tracks `Icc`, `Power`, and sums `tpdNs` globally instead of computing topological critical path. |

### 4.3 Peripheral Logisim Subsystems (`fpga/`, `verilog/`, `vhdl/`, `tcl/`, `soc/`, `appear/`)

- **FPGA Synthesis & Board Commander (`fpga/`, 87 files):** Depends on native OS `ProcessBuilder` invoking vendor toolchains (Vivado, Quartus, Diamond, nextpnr) and proprietary USB/JTAG programmers — impossible to execute hardware downloads directly in browser JS (only pure-JS DRC checks and downloadable `.vhd`/`.v` HDL export are feasible).
- **Verilog Import (`verilog/`, 9 files):** Spawns native `yosys` binary to generate `YosysJson` (`yosys -p "read_verilog ...; write_json"`). Native `yosys` binary cannot run directly in vanilla JS, though pre-compiled Yosys JSON import (and optional lazy WASM `@yowasp/yosys`) is feasible.
- **VHDL Simulation (`vhdl/`, 23 files) & `std/hdl/` (17 files):** `VhdlSimulatorTop` uses TCP sockets to QuestaSim/ModelSim (infeasible in browser); `BlifParser` + `DenseLogicCircuit` is pure algorithmic gate/LUT simulation (feasible).
- **TCL External Co-Sim (`std/tcl/`, 11 files):** Spawns `tclsh` over loopback TCP (infeasible in browser).
- **SoC Co-Simulation (`soc/`, 92 files):** Pure-Java RV32IM / Nios II interpreters, assemblers, ELF loader, bus/DMA/VGA/TTY — zero OS dependencies (technically feasible in JS, but very large 92-file scope).
- **Subcircuit Appearance Editor (`gui/appear/`, 18 files):** Custom vector symbol editor per subcircuit — feasible in vanilla Canvas + JSON.

---

## 5. Summary: Electricsim Weak Points vs. Logisim-evolution Strongest Points

1. **No Multi-State Signal Algebra (`Z` / `E`) or Dominant-Gate Evaluation in Gate Lab:** Floating inputs abort Gate Lab gates (`logic-evaluator.js:799`); IC Lab conflates Hi-Z, floating, and mid-rail voltage into `null` and fails to propagate `ERROR` contention downstream.
2. **No Multi-Bit Buses, Splitters, Tunnels, or Subcircuits:** Both labs are flat, 1-bit scalar schematics; Gate Lab caps inputs at 12 and outputs at 8, preventing datapath/CPU/register-file design.
3. **No Event-Driven Propagator, Per-Gate Delays, or Oscillation Diagnostics:** Full-graph re-evaluation + silent fixed iteration caps (`16`/`128`/`256`) and summed `tpdNs` telemetry lack causal timing accuracy and hang/freeze silently on unstable rings.
4. **No Memory (`RAM`/`ROM`) or Extended Multi-Bit Arithmetic/Plexer/I/O Primitives in Gate Lab:** Missing configurable `Adder(N)`, `Subtractor`, `Multiplier`, `Divider`, `Shifter`, `Comparator(N)`, `ControlledBuffer`, `Parity`, `PLA`, `RAM`, `DualRam`, `Rom`, `Random`, and visual I/O (`7-Seg`, `HexDigit`, `LedMatrix`, `Button`, `DipSwitch`, `TTY`).
5. **Combinational Analysis & Verification Tooling Gaps:** Missing Boolean expression parser, don't-care (`-`) QMC+Petrick minimization, 5–6 variable K-maps with graphical loop overlays and cell editing, multi-level factored synthesis, Chronogram/waveform viewer (with WaveDrom export), Test Vector runner, and Hex Memory Editor.
6. **34 Missing Logisim 74xx TTL ICs & 6 Shared IC Bugs:** Missing key CPU/bus ICs (`74182`, `74240`, `74241`, `74257`, `74259`, `74299`, `74377`, `74381`, `74390`, `74393`, `74541`, `74640`, `74670`, `747266`, etc.) and behavioral bugs on `74266`, `74121`/`74123`, `7447` `RBO'`, `74190`/`74192`, and `4017` `CP1'`.
7. **Where Electricsim Already Leads (Preserve & Build On):** Realistic MNA analog/mixed-signal bench (`electronics-solver.js`), breadboard physical snap & strip conduction, LED/fuse/component overvoltage physics, symbolic MSI expansion in formula extraction, X-Ray internal DIP gate visualization, `NE555` RC physics, NOR-only & XOR-to-NAND/NOR synthesis, and B&W schematic PNG `iTXt` round-trip.
