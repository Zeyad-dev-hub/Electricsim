# ⚡ Electricsim — Physics Simulations & Virtual Engineering Labs

Electricsim is a zero-dependency, browser-native scientific simulation platform for electrostatics, Gaussian flux, dielectrics & capacitor networks, Drude conductivity, semiconductor physics, digital logic design, 74xx/40xx/NE555 DIP IC benches, 2D breadboard electronics, and DC/AC circuit analysis.

Open [`index.html`](index.html) directly in any modern browser to launch the Hub (**10 modules**: 5 Physics Simulations + 5 Virtual Labs).

---

## 📁 Project Structure

```text
Electricsim/
├── index.html                  # Main Hub landing page (5 Physics Simulations + 5 Virtual Labs)
├── README.md                   # Project overview & directory map
│
├── pages/                      # Standalone HTML pages for each simulation and virtual lab
│   ├── electrostatics.html     # Electrostatics Simulator (point charges, conductors, BEM, RK4 field lines)
│   ├── gauss.html              # Gauss's Law Explorer (3D flux & enclosed charge symmetry)
│   ├── capacitor.html          # Capacitor Physics Explorer (parallel-plate, cylindrical, spherical)
│   ├── capacitor-networks.html # Capacitor Networks Lab (nested series/parallel trees & schematics)
│   ├── conductivity.html       # Conductivity Explorer (Drude electron transport & thermal phonon scattering)
│   ├── semiconductor.html      # Semiconductor Physics Simulation (Si crystal bonds, doping & hole transport)
│   ├── logic.html              # Logic Lab (gates, MSI circuits, Switch, clocks/FFs/4-bit seq, 6-var K-map, QMC/Petrick, Chronogram)
│   ├── logic-ic.html           # Logic IC Lab (113 ICs: 111x 74xx DIP-14/16/20/24 + CD4017 + RC NE555, X-Ray, Open Datasheet, Chronogram)
│   ├── electronics.html        # 2D Electronics Lab (breadboards, AA/9V/PSU/CR2032, 112x 74xx/4017 + NE555/LM741/L293D/7805/LD33V/PC817/TMP36, Open Datasheet, 3-mode export)
│   └── dc-circuit.html         # Circuits Lab (DC/AC MNA solver, RLC transients, diodes/Zeners, dual-channel scope)
│
├── css/                        # Stylesheets & unified dark/light research theme
│   ├── research-theme.css      # Core dark research-lab design system & hub card accents
│   ├── style.css               # Shared base layout & utility styles
│   ├── gauss.css               # Gauss's Law Explorer styles
│   ├── capacitor.css           # Capacitor Physics & Capacitor Networks styles
│   ├── conductivity.css        # Conductivity Explorer styles
│   ├── semiconductor.css       # Semiconductor Lab styles
│   ├── dc-circuit.css          # Circuits Lab & dual-channel oscilloscope styles
│   └── logic.css               # Logic Lab, Logic IC Lab & Electronics Lab responsive workspace & theme styles
│
├── js/                         # Application & physics simulation engines
│   ├── shared-bg.js            # Ambient animated research-grid background canvas
│   ├── hub-search.js           # Hub keyword search & section filter
│   ├── script.js               # Electrostatics Simulator engine (BEM solver, RK4 field lines, marching squares)
│   ├── gauss.js                # Gauss's Law 3D projection & flux engine
│   ├── capacitor.js            # Dual-mode Capacitor Physics & Capacitor Networks engine
│   ├── conductivity.js         # Drude scattering & spatial-hash collision engine
│   ├── semiconductor-model.js  # Headless silicon lattice, doping & mass-action physics model
│   ├── semiconductor.js        # Multi-canvas Semiconductor Lab controller
│   ├── dc-circuit-model.js     # Circuits Lab document schema & component definitions
│   ├── dc-circuit-topology.js  # Union-Find net compiler & branch current recovery
│   ├── dc-circuit-solver.js    # Modified Nodal Analysis (MNA) & Newton-Raphson diode/Zener/transformer solver
│   ├── dc-circuit-analysis.js  # Equivalent resistance & analytical circuit helpers
│   ├── dc-circuit-editor.js    # Grid snapping & obstacle-aware orthogonal wire routing
│   ├── dc-circuit-simulation.js# Transient simulation clock & undo/redo state engine
│   ├── dc-circuit-renderer.js  # Schematic canvas renderer & current flow markers
│   ├── dc-circuit-presets.js   # Built-in DC/AC circuit presets
│   ├── dc-circuit.js           # Circuits Lab UI controller & dual-channel oscilloscope
│   ├── logic-value.js          # 5-state bitvector algebra (0, 1, Z, E, NIL) & radix formatters
│   ├── logic-propagator.js     # Event-driven priority-queue propagator, oscillation detector & Tarjan SCC timing
│   ├── logic-chrono.js         # HiDPI Chronogram recorder & interactive viewer (Δt cursor, auto-follow, Fit/Live, WaveDrom/CSV/PNG)
│   ├── logic-hex.js            # Logisim v2.0/v3.0 hex memory image parser & serializer
│   ├── logic-testvector.js     # Headless Logisim test-vector engine (used by automated test suites)
│   ├── logic-model.js          # Logic Lab schema (8 inputs A–H, 8 outputs Y0–Y7, Switch, gates, MSI, sequential, Advanced Stuff)
│   ├── logic-evaluator.js      # Hybrid 5-state / bitwise / event-driven evaluator & net resolver
│   ├── logic-expression.js     # Boolean AST builder, interactive expression parser & 4 notation printers
│   ├── logic-simplify.js       # Exact Quine-McCluskey + Petrick minimizer (1–6 vars + DCs) & Gray-code K-map builder
│   ├── logic-synthesis.js      # Minimal SOP/POS, multi-level, 2-input & universal NAND/NOR circuit synthesizer
│   ├── logic-editor.js         # Logic schematic editor & obstacle-aware orthogonal wire router
│   ├── logic-renderer.js       # IEEE distinctive-shape gate, MSI trapezoid, Switch & B&W schematic renderer
│   ├── logic-presets.js        # Built-in combinational & sequential logic presets
│   ├── logic.js                # Logic Lab UI controller (Formula Bar, K-map, Chronogram, Ctrl+K OmniSearch)
│   ├── schematic-io.js         # Shared JSON & PNG iTXt save/load/drag-and-drop engine
│   ├── ic-datasheets.js        # Verified 120-IC official manufacturer datasheet URL registry (TI, ST, Sharp, Analog Devices, AllDatasheet)
│   ├── logic-ic-74xx-pack.js   # Complete extended 74xx TTL/CMOS IC library (DIP-14/16/20/24 evaluators & pinouts)
│   ├── logic-ic-classic.js     # Classic Logic IC Lab 113-IC Proteus-style bench, real RC NE555, X-Ray & Chronogram
│   ├── electronics-solver.js   # Unified hybrid analog + digital MNA solver & component overload/corruption physics
│   ├── electronics-components.js # Realistic 2D hardware renderer (breadboards, LEDs, power packs, motors, DIP ICs w/ MSI X-Ray)
│   ├── hardware-renderer.js    # Realistic 2.5D hardware component art (NE555, LM741, L293D, relays, sensors, scope, servo)
│   ├── electronics-export.js   # 3-mode Electronics Lab exporter (JSON, 2D Bench PNG, textbook IEEE B&W Schematic PNG)
│   └── logic-ic-lab.js         # 2D Electronics Lab interactive controller, breadboard snap, wire manager & presets
│
├── tests/                      # Automated Node.js & Playwright verification suites
│   ├── hub-search.test.js
│   ├── semiconductor-model.test.js
│   ├── dc-circuit.test.js
│   ├── dc-circuit.math.test.js
│   ├── dc-circuit.improvements.test.js
│   ├── dc-circuit.interaction.test.js
│   ├── dc-circuit.browser.test.js
│   ├── schematic-io.test.js
│   ├── electronics-lab-2d.test.js
│   ├── logic-ic-lab.test.js
│   ├── logic-engine-upgrade.test.js
│   ├── logic-analysis-tools.test.js
│   ├── ttl-parity-upgrade.test.js
│   └── harsh-stress-5rounds.test.js
│
└── docs/                       # Platform documentation, user guides & design plans
    ├── Documentation.md        # Comprehensive technical architecture & mathematical documentation
    ├── FEATURES_GUIDE.md       # Plain-language user guide for every simulation and virtual lab
    └── plans/                  # Engineering comparison, upgrade & implementation plans
        ├── DC_CIRCUIT_LAB_IMPLEMENTATION_PLAN.md
        ├── DC_CIRCUIT_LAB_REVIEW.md
        ├── LOGIC_SIMULATION_LOGISIM_COMPARISON.md
        ├── LOGIC_SIMULATION_UPGRADE_PLAN.md
        ├── SEMICONDUCTOR_LAB_PLAN.md
        └── SEMICONDUCTOR_RESTRUCTURE_PLAN.md
```

---

## 🧪 Running Verification Tests (Optional)

The simulations run directly in the browser with zero build tools. To run the optional automated mathematical, TTL parity, stress, and UI verification suites with Node.js:

```bash
node tests/semiconductor-model.test.js
node tests/dc-circuit.test.js
node tests/dc-circuit.math.test.js
node tests/dc-circuit.improvements.test.js
node tests/logic-ic-lab.test.js
node tests/logic-engine-upgrade.test.js
node tests/logic-analysis-tools.test.js
node tests/ttl-parity-upgrade.test.js
node tests/harsh-stress-5rounds.test.js
node tests/electronics-lab-2d.test.js
node tests/schematic-io.test.js
```

---

*Developed by Zeyad Mahmoud — Faculty of Engineering at Shoubra.*
