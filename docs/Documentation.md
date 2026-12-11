# Electricsim Platform: Scientific Research Simulation Suite & Comprehensive Documentation

Welcome to the definitive architectural and user-facing documentation for the **Electricsim Platform**. Electricsim is a zero-dependency, high-fidelity physics research simulation suite built with vanilla JavaScript (ES6+), HTML5 Canvas 2D, and CSS3, engineered with a unified dark research-laboratory design system (`research-theme.css`).

This document provides a three-dimensional view of the entire codebase and platform:
1. **Repository & Laboratory Hierarchical Tree**: Every lab, sublab, support system, engine, test suite, and module file organized systematically.
2. **Technical Documentation & Architecture**: Deep-dive code specifications, mathematical foundations, data models, rendering pipelines, state engines, numerical solvers, and cross-file relationships for every lab and sublab.
3. **Non-Technical & Visual Explanation**: Direct, intuitive guides describing what users see on screen, visual cues, colors, animations, step-by-step interactive controls, and the pedagogical mission of each laboratory.

---

## 1. Repository & Laboratory Hierarchical Tree

```text
Electricsim/ (Workspace Root)
│
├── index.html                               # Central research hub (Simulations [5] & Virtual Labs [5] sections, compact colored cards)
├── README.md                                # Quick-start overview & directory structure map
│
├── pages/ (Standalone Simulation & Virtual Lab HTML Pages)
│   ├── electrostatics.html                  # Lab 1: Electrostatics Simulator viewport, HUD overlays & modals
│   ├── gauss.html                           # Lab 2: Gauss's Law Explorer 3D-perspective canvas & flux HUD
│   ├── capacitor.html                       # Lab 3: Capacitor Physics Explorer (`data-cap-mode="physics"`)
│   ├── conductivity.html                    # Lab 4: Conductivity & Resistivity Explorer lattice & multimeter HUD
│   ├── semiconductor.html                   # Lab 5: Semiconductor Physics Simulation crystal, closeup & band diagrams
│   ├── capacitor-networks.html              # Virtual Lab 1: Capacitor Networks (`data-cap-mode="network"`)
│   ├── logic.html                           # Virtual Lab 2: Logic Lab (gates, MSI circuits, Switch, clocks/FFs/4-bit seq, K-map, QMC, Chronogram)
│   ├── logic-ic.html                        # Virtual Lab 3: Logic IC Lab (113 DIP ICs, X-Ray, Open Datasheet, real RC NE555, Chronogram)
│   ├── electronics.html                     # Virtual Lab 4: 2D Electronics Lab (breadboards, hybrid MNA, 112x 74xx/4017 + analog/driver ICs, Open Datasheet)
│   └── dc-circuit.html                      # Virtual Lab 5: Circuits Lab (DC/AC workspace & dual-channel oscilloscope)
│
├── css/ (Stylesheets & Unified Research Design System)
│   ├── research-theme.css                   # Unified dark research design system (colors, glass panels, colored gradient card titles)
│   ├── style.css                            # Core utility styles and shared structural base styles
│   ├── gauss.css                            # Specialized CSS styling for Gaussian geometry controls and HUD metrics
│   ├── capacitor.css                        # Styling for geometry controls, dielectric selector, tree inspector & mobile header
│   ├── conductivity.css                     # Custom styling for thermal gradients, lattice viewport, and material pickers
│   ├── semiconductor.css                    # Grid styling, carrier legend indicators, and transfer state animators
│   ├── dc-circuit.css                       # Viewport flex/grid styling, 3-column mobile tool grid, jitter-free scope telemetry chips
│   └── logic.css                            # Shared 100dvh desktop layout & compact mobile horizontal-scroll palette bar (`<= 980px`)
│
├── js/ (Simulation Engines, Mathematical Solvers & UI Controllers)
│   ├── shared-bg.js                         # Shared dynamic background engine (ambient animated grid & particle glow)
│   ├── hub-search.js                        # Instant search & keyword filtering hiding empty sections dynamically
│   ├── script.js                            # Electrostatics Simulator engine (BEM solver, RK4 field lines, marching squares)
│   ├── gauss.js                             # Gauss's Law analytical flux solver & pseudo-3D vector renderer
│   ├── capacitor.js                         # Dual-mode Capacitor Physics & Capacitor Networks recursive tree engine
│   ├── conductivity.js                      # Microscopic Drude electron transport & spatial-hash collision engine
│   ├── semiconductor-model.js               # Headless silicon lattice, mass-action equilibrium & discrete carrier hop model
│   ├── semiconductor.js                     # Multi-canvas Semiconductor Lab synchronization controller
│   ├── dc-circuit-model.js                  # Circuits Lab document schema v1, inductors, LEDs, Zeners & validation checks
│   ├── dc-circuit-topology.js               # Union-Find net compiler, reference domains & wire-current balance recovery
│   ├── dc-circuit-solver.js                 # Modified Nodal Analysis (MNA) solver, adaptive backward Euler, diodes, Zeners & transformers
│   ├── dc-circuit-analysis.js               # Series-parallel resistor reduction helpers and RC time-constant analysis
│   ├── dc-circuit-editor.js                 # Grid snapping (24px), obstacle-aware orthogonal A* routing & route splitting
│   ├── dc-circuit-simulation.js             # Simulation clock, state lifecycle, undo/redo history & transient time budgeting
│   ├── dc-circuit-renderer.js               # Path2D schematic rendering, IEEE/IEC glyphs, current markers & optical/thermal glow
│   ├── dc-circuit-presets.js                # Built-in educational circuits (rectifiers, ripple filter, Zeners, RLC ringing, transformers)
│   ├── dc-circuit.js                        # Controller, dual-channel oscilloscope engine, pointer/touch gestures & 1 µA auto calibration
│   ├── logic-value.js                       # 5-state bitvector algebra (0, 1, Z, E, NIL), contention & radix formatters
│   ├── logic-propagator.js                  # Event-driven min-heap propagator, oscillation detector & Tarjan SCC critical path
│   ├── logic-chrono.js                      # HiDPI Chronogram recorder & interactive viewer (auto-follow, Δt cursor, Fit/Live, WaveDrom/CSV/PNG)
│   ├── logic-hex.js                         # Logisim v2.0/v3.0 hex memory image parser & serializer
│   ├── logic-testvector.js                  # Headless Logisim test-vector verification runner
│   ├── logic-model.js                       # Logic Lab schema (8 inputs A–H, 8 outputs Y0–Y7, Switch, gates, MSI, sequential, Advanced Stuff)
│   ├── logic-evaluator.js                   # Hybrid 5-state / bitwise / event-driven evaluator & net resolver
│   ├── logic-expression.js                  # Gate-to-AST builder, Boolean expression parser & 4 notation printers
│   ├── logic-simplify.js                    # Exact Quine-McCluskey + Petrick minimizer (1–6 vars + don't-cares) & Gray-code K-map builder
│   ├── logic-synthesis.js                   # Deterministic synthesizer (Minimal SOP/POS, multi-level, 2-input & Universal NAND/NOR)
│   ├── logic-editor.js                      # 24px grid snapping, pin hit-testing & obstacle-aware orthogonal wire router
│   ├── logic-renderer.js                    # Canvas 2D renderer with IEEE gates, MSI trapezoids, Switch & B&W schematic export
│   ├── logic-presets.js                     # Curated combinational, MSI & sequential presets
│   ├── logic.js                             # Logic Lab UI controller (Formula Bar, K-map, Chronogram, Ctrl+K OmniSearch)
│   ├── schematic-io.js                      # Shared JSON & PNG iTXt save/load/drag-and-drop engine
│   ├── ic-datasheets.js                     # Verified 120-IC official datasheet URL registry (TI, ST, Sharp, Analog Devices, AllDatasheet)
│   ├── logic-ic-74xx-pack.js                # Extended 74xx TTL/CMOS IC pack (DIP-14/16/20/24 specs & evaluators)
│   ├── logic-ic-classic.js                  # Classic Logic IC Lab (113 ICs, real RC NE555, datasheet X-Ray, Open Datasheet & Chronogram)
│   ├── electronics-solver.js                # Hybrid analog + digital MNA solver, Backward-Euler RC/RL & overload/corruption physics
│   ├── electronics-components.js            # Realistic 2D hardware renderer (breadboards, power packs, LEDs, motors, DIP ICs w/ MSI X-Ray)
│   ├── hardware-renderer.js                 # Realistic 2.5D part renderers (NE555, LM741, L293D, relays, sensors, servo, scope)
│   ├── electronics-export.js                # 3-mode Electronics Lab exporter (JSON, 2D Bench PNG, textbook IEEE B&W Schematic PNG)
│   └── logic-ic-lab.js                      # 2D Electronics Lab controller (112x 74xx/4017 + analog/power ICs, breadboard snap & Open Datasheet)
│
├── docs/ (Platform Documentation, Guides & Plans)
│   ├── Documentation.md                     # Central architectural specification and comprehensive platform reference
│   ├── FEATURES_GUIDE.md                    # Concise user-facing feature catalog covering all 10 simulations & virtual labs
│   └── plans/                               # Engineering comparison, upgrade & implementation plans
│       ├── DC_CIRCUIT_LAB_IMPLEMENTATION_PLAN.md
│       ├── DC_CIRCUIT_LAB_REVIEW.md
│       ├── LOGIC_SIMULATION_LOGISIM_COMPARISON.md
│       ├── LOGIC_SIMULATION_UPGRADE_PLAN.md
│       ├── SEMICONDUCTOR_LAB_PLAN.md
│       └── SEMICONDUCTOR_RESTRUCTURE_PLAN.md
│
└── tests/ (Supplementary Verification Scripts)
    ├── hub-search.test.js                   # Verifies hub search filtering, cards, sections & ARIA attributes
    ├── semiconductor-model.test.js          # Verifies carrier equilibrium, mass-action law, and doping calculations
    ├── dc-circuit.test.js                   # Verifies KVL/KCL, series/parallel reductions, and RC curves
    ├── dc-circuit.math.test.js              # Verifies MNA matrix solver accuracy across 360 circuit meshes
    ├── dc-circuit.improvements.test.js      # Verifies undo/redo state preservation and wire current calculations
    ├── dc-circuit.interaction.test.js       # Verifies component placement previews and drag interactions
    ├── dc-circuit.browser.test.js           # Verifies interactive circuit editing and mobile responsiveness
    ├── schematic-io.test.js                 # Verifies JSON & PNG iTXt round-trip save/load and cross-lab drop protection
    ├── electronics-lab-2d.test.js           # Verifies 34 2D Electronics Lab physics, breadboard snap, RC/RL, NE555 & 74xx checks
    ├── logic-ic-lab.test.js                 # Verifies Logic IC Lab 113-IC physics, MSI, routing, NE555 & 120-IC datasheet registry
    ├── logic-engine-upgrade.test.js         # Verifies 5-state LogicValue, event-driven Propagator, Switch, DEMUX2/8 & MSI blocks
    ├── logic-analysis-tools.test.js         # Verifies 4-notation parser, 1–6 var QMC/Petrick, K-map, HexMemory & Chronogram
    ├── ttl-parity-upgrade.test.js           # Verifies Logisim-evolution TTL parity across 74xx counters, latches & shift registers
    └── harsh-stress-5rounds.test.js         # 5-round deep-cascade & edge-case stress suite across all 3 digital/electronics labs
```

---

## 2. Technical Documentation & Architecture

This section details the inner architecture, computational algorithms, data structures, and mathematical pipelines powering each laboratory.

```
                           +-------------------------------------------+
                           |           Electricsim Platform            |
                           |   (Vanilla ES6+, Canvas 2D, Zero Deps)    |
                           +-------------------------------------------+
                                                 |
                 +-------------------------------+-------------------------------+
                 |                                                               |
                 v                                                               v
   [ SIMULATIONS (5 Interactive Explorers) ]                       [ VIRTUAL LABS (5 Workbenches) ]
   +----------------------------------------+                      +----------------------------------------+
   | 1. Electrostatics (- RK4 / MarchSq/BEM)|                      | 6. Capacitor Networks (- Series/Parallel|
   | 2. Conductivity (- Drude / Phonon Hash)|                      |       Reduction & Transient RC Solver) |
   | 3. Gauss's Law (- 3D Proj / Analyt. E) |                      | 7. Logic Lab (- 4-State / MSI / K-Map  |
   | 4. Capacitor Physics (- Dielectric/Geom)|                     |       / QMC / HiDPI Live Chronogram)   |
   | 5. Semiconductor (- Mass Action / Bond)|                      | 8. Logic IC Lab (- 113 DIP ICs / X-Ray |
   +----------------------------------------+                      |       / Datasheets / Real RC NE555)    |
                                                                   | 9. Electronics Lab (- Hybrid MNA /   |
                                                                   |       112+7 ICs / Breadboard / Scope)|
                                                                   | 10. Circuits Lab (- MNA LU / Euler / |
                                                                   |       Dual-Ch Oscilloscope & Analysis)|
                                                                   +----------------------------------------+
```

### Lab 1: Electrostatics Simulator (`electrostatics.html`, `script.js`)

#### 1. System Architecture & Numerical Foundations
The electrostatics engine solves classical Poisson and Laplace electrostatic boundary-value problems on a continuous 2D plane:
$$\nabla^2 V = -\frac{\rho}{\varepsilon_0}, \quad \mathbf{E} = -\nabla V, \quad \mathbf{F}_{ij} = \frac{1}{4\pi\varepsilon_0} \frac{q_i q_j}{r_{ij}^2} \hat{\mathbf{r}}_{ij}$$

- **Point Charge Primitive (`PointCharge`)**: Contains 2D spatial coordinates $(x, y)$, scalar charge $q$, visual radius, and kinematics flags.
- **Rigid Bodies (`RigidBody`)**: Composite objects modeling distributed charge geometries:
  - `point`: Single concentrated charge.
  - `line`: Linear array of discrete charge segments parameterized along length $L$.
  - `ring`: Circumferential ring distribution with radius $R$ and uniform angular charge elements.
  - `sphere_conduct`: Conducting sphere maintaining equipotential surfaces.
  - `sphere_dielectric`: Polarizable dielectric sphere with bound surface charge distribution.

#### 2. Induced Charge Solver (Boundary Element Method)
When conducting bodies are introduced into an external electric field $\mathbf{E}_{\text{ext}}$, mobile electrons redistribute until the internal field vanishes and the conductor surface forms a single equipotential $V_0$:
$$V(\mathbf{r}_i) = \sum_{j=1}^M A_{ij} \sigma_j + V_{\text{ext}}(\mathbf{r}_i) = V_0$$
The engine discretizes the conductor perimeter into $M$ boundary elements. It constructs an $M \times M$ influence coefficient matrix $A_{ij}$ and solves for the unknown surface charge density distribution $\sigma_j$ using a Gaussian elimination solver with partial pivoting (`solveLinearSystem`). This guarantees numerical stability against matrix singularity during tight proximity interactions.

#### 3. RK4 Electric Field Line Tracing
Rather than naive Euler forward marching, field lines are traced using a 4th-order Runge-Kutta numerical integration scheme (`rk4Step`):
$$\mathbf{k}_1 = \mathbf{E}(\mathbf{x}_n), \quad \mathbf{k}_2 = \mathbf{E}\left(\mathbf{x}_n + \frac{h}{2}\frac{\mathbf{k}_1}{\|\mathbf{k}_1\|}\right), \quad \mathbf{k}_3 = \mathbf{E}\left(\mathbf{x}_n + \frac{h}{2}\frac{\mathbf{k}_2}{\|\mathbf{k}_2\|}\right), \quad \mathbf{k}_4 = \mathbf{E}\left(\mathbf{x}_n + h\frac{\mathbf{k}_3}{\|\mathbf{k}_3\|}\right)$$
$$\mathbf{x}_{n+1} = \mathbf{x}_n + \frac{h}{6}\left(\frac{\mathbf{k}_1}{\|\mathbf{k}_1\|} + 2\frac{\mathbf{k}_2}{\|\mathbf{k}_2\|} + 2\frac{\mathbf{k}_3}{\|\mathbf{k}_3\|} + \frac{\mathbf{k}_4}{\|\mathbf{k}_4\|}\right)$$
Seed points are distributed radially around each positive charge with an angular density proportional to charge magnitude $|q|$. Step size $h$ adapts dynamically based on local field gradient $\|\nabla \mathbf{E}\|$ to avoid numerical divergence near point charges.

#### 4. Equipotential Contour Generation (Marching Squares)
Scalar potential values $V(x, y) = \sum \frac{k q_i}{r_i}$ are sampled over a uniform 2D grid. The Marching Squares algorithm evaluates 16 topological cell configurations, performing linear interpolation along cell edges to extract zero-crossing coordinates and assemble smooth, closed iso-potential contour paths.

---

### Lab 2: Gauss's Law Explorer (`gauss.html`, `gauss.js`, `gauss.css`)

#### 1. Core Physics & Analytical Formulations
Gauss's Law relates net electric flux $\Phi_E$ through any closed surface to the net enclosed charge $Q_{\text{enc}}$:
$$\Phi_E = \oint_{\mathcal{S}} \mathbf{E} \cdot d\mathbf{A} = \frac{Q_{\text{enc}}}{\varepsilon_0}$$
The engine analytically evaluates electric field $\mathbf{E}$, surface area $A$, and enclosed flux across five canonical geometries:
- **Point Charge**: Spherical Gaussian surface of radius $r$.
  $$E(r) = \frac{1}{4\pi\varepsilon_0} \frac{Q}{r^2}, \quad A = 4\pi r^2, \quad \Phi_E = E \cdot A = \frac{Q}{\varepsilon_0}$$
- **Infinite Line Charge**: Gaussian coaxial cylinder of radius $r$ and length $L$.
  $$\lambda = \frac{Q}{L_{\text{ref}}}, \quad Q_{\text{enc}} = \lambda L, \quad E(r) = \frac{\lambda}{2\pi\varepsilon_0 r}, \quad A_{\text{side}} = 2\pi r L, \quad \Phi_E = E \cdot A_{\text{side}}$$
- **Infinite Plane Charge**: Cylindrical Gaussian pillbox of cross-sectional area $A_{\text{box}}$ bisecting the charged sheet.
  $$\sigma = \frac{Q}{A_{\text{ref}}}, \quad Q_{\text{enc}} = \sigma A_{\text{box}}, \quad E = \frac{\sigma}{2\varepsilon_0}, \quad A_{\text{caps}} = 2 A_{\text{box}}, \quad \Phi_E = 2 E A_{\text{box}}$$
- **Conducting Sphere**: Sphere of radius $R$. Charge resides entirely on the outer surface ($r = R$).
  $$E(r < R) = 0, \quad Q_{\text{enc}}(r < R) = 0; \quad E(r \ge R) = \frac{Q}{4\pi\varepsilon_0 r^2}, \quad Q_{\text{enc}}(r \ge R) = Q$$
- **Non-Conducting Uniform Solid Sphere**: Uniform volume charge density $\rho = \frac{Q}{\frac{4}{3}\pi R^3}$.
  $$Q_{\text{enc}}(r < R) = Q \left(\frac{r}{R}\right)^3, \quad E(r < R) = \frac{Q r}{4\pi\varepsilon_0 R^3}; \quad E(r \ge R) = \frac{Q}{4\pi\varepsilon_0 r^2}$$

#### 2. Graphics Pipeline & Pseudo-3D Orthographic Projection
The visualization maps 3D spatial manifolds onto a 2D Canvas context:
- Cylindrical surfaces are projected as axonometric hulls with elliptical endcaps rendered via parametric arc functions.
- Flowing chevron indicators are distributed along field vectors, with phase coordinates $\phi(t) = (x + v t) \pmod \lambda$ driven by `requestAnimationFrame`.
- Outward normal vectors $\hat{\mathbf{n}}$ and differential area elements $d\mathbf{A}$ are rendered as emerald vectors, verifying $\mathbf{E} \cdot \hat{\mathbf{n}} > 0$ (positive flux) and $\mathbf{E} \cdot \hat{\mathbf{n}} < 0$ (negative flux).

---

### Simulation 4 & Virtual Lab 6: Capacitor Suite (`capacitor.html`, `capacitor-networks.html`, `capacitor.js`, `capacitor.css`)

Both standalone pages share the unified `capacitor.js` engine and `capacitor.css` stylesheet, booting into their dedicated workspace via `document.body.dataset.capMode` (`"physics"` on `capacitor.html`, `"network"` on `capacitor-networks.html`) with no mode switcher.

#### Capacitor Physics Explorer (`capacitor.html`)
1. **Geometry Solvers**:
   - **Parallel Plate**: $C = \frac{\kappa \varepsilon_0 A}{d}$, $E = \frac{V}{d}$, $U = \frac{1}{2} C V^2$, $u_E = \frac{1}{2} \varepsilon E^2$.
   - **Coaxial Cylinders**: $C = \frac{2\pi \kappa \varepsilon_0 L}{\ln(b / a)}$, $E(r) = \frac{V}{r \ln(b / a)}$.
   - **Concentric Spheres**: $C = 4\pi \kappa \varepsilon_0 \left(\frac{a b}{b - a}\right)$, $E(r) = \frac{V a b}{(b - a) r^2}$.
2. **Dielectric Materials Database**:
   - Vacuum ($\kappa = 1.0$), Air ($\kappa = 1.00059$), Paper ($\kappa = 3.5$), Glass ($\kappa = 7.0$), Mica ($\kappa = 6.0$), Strontium Titanate ($\kappa = 310$).
3. **Transient Circuit Dynamics**:
   - Implements a charging/discharging state engine with animated switch controls:
     $$V_C(t) = V_{\text{batt}} \left(1 - e^{-t / RC}\right) \quad \text{(charging)}, \qquad V_C(t) = V_0 e^{-t / RC} \quad \text{(discharging)}$$
   - Particle flow along connecting leads simulates real-time electron transport into plate boundaries.

#### Capacitor Networks (`capacitor-networks.html`)
1. **Hierarchical Tree Representation**:
   Complex networks are modeled as recursive N-ary trees:
   - Leaf Node: Individual capacitor entity with unique identifier and base capacitance $C$.
   - Group Node: Composite container with combination type (`series` or `parallel`) and an array of child nodes.
2. **Recursive Bottom-Up Reduction Engine (`computeCapacitance`)**:
   $$C_{\text{eq, parallel}} = \sum_{i=1}^k C_i, \qquad \frac{1}{C_{\text{eq, series}}} = \sum_{i=1}^k \frac{1}{C_i} \implies C_{\text{eq, series}} = \left(\sum_{i=1}^k C_i^{-1}\right)^{-1}$$
3. **Top-Down Voltage & Charge Distribution (`distributeVoltageCharge`)**:
   Given root supply voltage $V_{\text{total}}$:
   - If group is **Parallel**: Each branch receives identical potential difference $V_i = V_{\text{parent}}$, and charge splits according to branch capacitance: $Q_i = C_i V_{\text{parent}}$.
   - If group is **Series**: Total branch charge is conserved: $Q_{\text{branch}} = C_{\text{eq}} V_{\text{parent}}$. Each child node receives identical charge $Q_i = Q_{\text{branch}}$, and voltage drops divide inversely: $V_i = \frac{Q_{\text{branch}}}{C_i}$.
4. **Schematic Graph Generator**:
   The renderer performs depth-first bounding box layout calculations, routing orthogonal wire traces, terminal connector nodes, and voltage/charge callout badges.

---

### Lab 4: Conductivity & Resistivity Explorer (`conductivity.html`, `conductivity.js`, `conductivity.css`)

#### 1. Classical Drude Electron Transport
The engine models conduction electrons as a classical Fermi gas undergoing stochastic lattice scattering:
- **Acceleration**: Under applied electric field $E = \frac{V}{L}$, each electron accelerates:
  $$\mathbf{a} = \frac{e E}{m_e} \hat{\mathbf{x}}$$
- **Random Thermal Velocity**: Superimposed on drift motion is 2D Maxwell-Boltzmann thermal velocity:
  $$v_{\text{th}} = \sqrt{\frac{2 k_B T}{m_e}}$$
- **Collision Dynamics & Relaxation Time $\tau$**:
  Electrons collide with vibrating lattice ions. After each collision event, drift momentum resets to a randomized isotropic scattering angle:
  $$v_d = \frac{e E \tau}{m_e} = \mu E, \quad I = n e A v_d$$

#### 2. High-Performance Spatial Hash Collision Grid
To simulate hundreds of electrons colliding with a dense crystal lattice at 60 FPS:
- The wire canvas is partitioned into a uniform spatial grid of bucket size `GRID_CELL_SIZE = 30px`.
- Lattice ions register into their corresponding hash cells: $\text{key} = \lfloor x / 30 \rfloor + \lfloor y / 30 \rfloor \times W_{\text{grid}}$.
- Electron collision queries execute in $O(1)$ constant time by only checking adjacent neighboring buckets.

#### 3. Temperature Dependence & Phonon Scattering
Lattice ions undergo harmonic displacement representing thermal phonon vibrations:
$$r_{\text{vib}}(T) \propto \sqrt{T}$$
Higher temperatures expand effective scattering cross-sections, shortening mean free time $\tau$. Macroscopic temperature dependence follows empirical linear coefficients:
$$\rho(T) = \rho_0 \left[1 + \alpha (T - T_0)\right], \quad R = \frac{\rho(T) \cdot L}{A}, \quad P = I^2 R = \frac{V^2}{R}$$
Materials with negative temperature coefficients (e.g., Carbon $\alpha = -0.0005$) properly demonstrate thermal resistance reduction.

---

### Lab 5: Semiconductor Physics Simulation (`semiconductor.html`, `semiconductor-model.js`, `semiconductor.js`)

#### 1. Pure Multi-Device Physics Engine (`semiconductor-model.js`)
The zero-DOM physics module powers three full semiconductor device models (plus retains the legacy `Crystal` model for unit-test compatibility):
- **Multi-Material Bulk Transport (`solve`)**: Models **Silicon** ($E_g = 1.12\,\text{eV}$), **Germanium** ($E_g = 0.67\,\text{eV}$), and **Gallium Arsenide** ($E_g = 1.42\,\text{eV}$) using mass-action equilibrium ($n \cdot p = n_i^2$), smooth dopant freeze-out, temperature- and impurity-limited mobilities ($\mu_n, \mu_p$), conductivity $\sigma = q(n\mu_n + p\mu_p)$, Fermi shift $E_F - E_i$, and drift velocities.
- **PN Junction Diode Solver (`solveDiode`, `sampleDiodeIV`)**:
  - Built-in potential $V_{bi} = V_T \ln(N_A N_D / n_i^2)$ and material-scaled saturation current $I_S(T, N_A, N_D)$.
  - Self-consistent Shockley + series resistance $R_s$ + smooth Zener/avalanche reverse breakdown ($-V_{BR}$) solved via strictly monotonic bisection ($V_a = V_j + I_D R_s$).
  - Exact abrupt depletion-layer geometry: $W = \sqrt{\frac{2\varepsilon_s}{q}(\frac{1}{N_A}+\frac{1}{N_D})(V_{bi}-V_j)}$, asymmetric penetrations $x_p = W \frac{N_D}{N_A+N_D}$ and $x_n = W \frac{N_A}{N_A+N_D}$ satisfying $N_A x_p = N_D x_n$, peak field $E_{\max} = 2(V_{bi}-V_j)/W$, and junction capacitance $C_j = \varepsilon_s A / W$.
- **Bipolar Junction Transistor Solver (`solveBJT`, `sampleBJTOutputCurves`)**:
  - Supports **NPN** (default primary) and **PNP** polarities.
  - Geometry- and doping-coupled forward gain $\beta_F(W_B, N_E/N_B)$, common-base gain $\alpha_F = \beta_F/(\beta_F+1)$, and low reverse gain $\beta_R$.
  - Coupled Ebers–Moll nonlinear equations with Early voltage $V_A$ and terminal resistances ($R_b, R_c, R_e$) solved via damped 2D Newton–Raphson, guaranteeing exact KCL ($I_E = I_B + I_C$) across **Cutoff**, **Forward-Active**, **Saturation**, and **Reverse-Active** regimes.
  - Dual dynamic depletion widths ($W_{EB}$, $W_{BC}$) and Early-effect neutral base width modulation $W_{B,\text{eff}}$.

#### 2. High-Speed 60 FPS Conductivity-Style Rendering & Dual Scientific Plots (`semiconductor.js`)
- Pre-cached offscreen radial-gradient sprites for glowing cyan electrons (`e⁻`), amber hollow-ring holes (`h⁺`), vibrating crystal atoms, and fixed `P⁺`/`B⁻` ions eliminate per-frame gradient allocations for smooth 60 FPS continuous streams with quadratic-Bezier motion trails and thermal heat glow.
- Synchronized three-canvas layout: main device cross-section (`#simCanvas`) plus two mode-specific live plots (`#plotCanvasA`, `#plotCanvasB`): Bulk Energy Bands & Log Carrier Concentrations; Diode Spatial Band Bending & Live I–V Curve; BJT 5-Curve $I_C$–$V_{CE}$ Output Characteristics & E–B–C Energy Band Profile.

---

### Lab 6: Circuits Lab (`dc-circuit.html`, `dc-circuit-*.js`)

```
+---------------------------------------------------------------------------------------+
|                                  Circuits Lab Stack                                   |
+---------------------------------------------------------------------------------------+
|  dc-circuit.js            UI Controller, Pointer/Touch Dragging, Pan/Zoom, Inspector  |
+---------------------------------------------------------------------------------------+
|  dc-circuit-editor.js     Orthogonal A* Wire Router, 24px Grid Snapping, Bend Split   |
+---------------------------------------------------------------------------------------+
|  dc-circuit-simulation.js Discrete Timeline, Event Loop, Undo/Redo Stacks, Backlog   |
+---------------------------------------------------------------------------------------+
|  dc-circuit-topology.js   Union-Find Net Compiler, Reference Domains, Wire Current Rec|
+---------------------------------------------------------------------------------------+
|  dc-circuit-solver.js     Modified Nodal Analysis (MNA), Backward Euler, Diode & Xfmr|
+---------------------------------------------------------------------------------------+
|  dc-circuit-renderer.js   Path2D Canvas Glyphs, IEEE/IEC Symbols, Heat Glow, Markers  |
+---------------------------------------------------------------------------------------+
|  dc-circuit-model.js      Schema v1 Specification, Component Data Models, Validation  |
+---------------------------------------------------------------------------------------+
```

#### 1. Mathematical Solver Engine: Modified Nodal Analysis (`dc-circuit-solver.js`)
Circuits Lab solves arbitrary electrical networks by constructing and solving the standard MNA linear-algebraic matrix system:
$$\begin{bmatrix} \mathbf{G} & \mathbf{B} \\ \mathbf{C} & \mathbf{D} \end{bmatrix} \begin{bmatrix} \mathbf{v} \\ \mathbf{j} \end{bmatrix} = \begin{bmatrix} \mathbf{i} \\ \mathbf{e} \end{bmatrix}$$
- $\mathbf{G} \in \mathbb{R}^{N \times N}$: Conductance matrix from linear resistors, lamps, and conductance companions.
- $\mathbf{B} \in \mathbb{R}^{N \times M}$ and $\mathbf{C} \in \mathbb{R}^{M \times N}$: Incidence matrices enforcing terminal voltage constraints for independent voltage sources, capacitors, and transformers.
- $\mathbf{D} \in \mathbb{R}^{M \times M}$: Inter-source dependencies (e.g., ideal transformer coupling ratios).
- $\mathbf{v}$: Unknown node potential vector; $\mathbf{j}$: Unknown branch current vector through constrained elements.

The solver performs row/column scaling followed by LU decomposition with partial pivoting (`linearSolve`).

#### 2. Transient Analysis: Adaptive Backward Euler with Step Doubling
Dynamic components (capacitors and transformers) are discretized across time steps $h$:
- **Capacitor Companion Model**: Companion conductance $G_C = \frac{C}{h}$ in parallel with history current source $I_{\text{eq}} = \frac{C}{h} v_C(t_n)$.
- **Step Doubling Error Control**: The solver calculates trial solutions at full step $h$ and two half-steps $h/2$. If local truncation error exceeds tolerance, step size adapts dynamically.
- **8ms Simulation Budgeting**: Simulation time advances incrementally. If numerical calculations exceed 8ms in a single animation frame, computation yields back to the browser event loop, accumulating unsimulated time in a visible backlog queue without blocking UI interaction.

#### 3. Nonlinear Elements: Practical Diodes & Ideal Transformers
- **Piecewise Linear Diode Model**: Diodes switch between forward conducting state ($V_D \ge 0.7\text{ V}, R_{\text{on}} = 10^{-3}\,\Omega$) and reverse blocking state ($V_D < 0.7\text{ V}, G_{\text{off}} = 10^{-12}\text{ S}$). Convergence is obtained via Newton-Raphson iteration.
- **Ideal AC Transformer Model**: Enforces turns ratio $N_p : N_s$:
  $$\frac{v_{\text{sec}}}{v_{\text{pri}}} = \frac{N_s}{N_p} = n, \quad i_{\text{pri}} = -n \cdot i_{\text{sec}}$$
  Includes magnetizing inductance $L_m = 10\text{ H}$ and winding resistance $R_w = 1\text{ m}\Omega$ to handle open-circuit and DC conditions gracefully.

#### 4. Topological Compilation & Current Recovery (`dc-circuit-topology.js`)
- **Union-Find Equivalence**: Wires and closed switches are collapsed into discrete electrical nets using a disjoint-set data structure.
- **Independent Reference Domains**: Disconnected circuit islands operate with independent floating reference nodes without introducing artificial cross-coupling.
- **Wire Current Recovery**: Solved component terminal currents are injected into junction graph nodes. A breadth-first spanning tree recovery resolves individual wire segment currents while flagging cyclic wire loops where segment currents are mathematically indeterminate.

#### 5. Obstacle-Aware Routing & Visual Engine (`dc-circuit-editor.js`, `dc-circuit-renderer.js`)
- **Collision-Aware Routing**: Wire paths evaluate outward terminal stubs, candidate bounding box lanes, and orthogonal A* waypoints to bypass component symbols.
- **Junction Splitting**: Clicking an existing wire segment splits it cleanly, inserting a junction and maintaining existing waypoint geometry.
- **Current Motion Integration**: Phase markers integrate signed distance $s(t) = \int I(t)\,dt$, guaranteeing that visual speed directly reflects current magnitude and reverses smoothly with alternating current.

#### 6. Virtual Dual-Channel Oscilloscope, Flow Scale & Topology Analysis (`dc-circuit-analysis.js`, `dc-circuit.html`, `dc-circuit.css`)
- **Oscilloscope Measurement Fidelity**: Samples true simulated node voltages (`CH1`) and component currents (`CH2`) across `scopeTargetSelect`, with `scopeTimebaseSelect`, `scopeZoomRippleBtn` (AC ripple magnification), `scopeInvertBtn`, `scopeClearBtn`, and real-time trigger stability matching physical scope measurements.
- **Fixed-Geometry Telemetry Readout (`.dc-scope-stats`)**: Uses a locked 7-cell CSS Grid (`minmax(0, 1fr)` / 2-column grid on mobile) with constant cell dimensions and monospace alignment (`font-variant-numeric: tabular-nums`) so rapidly updating `CH1 V(t)`, `Vrms`, `Vdc`, `Vpp`, `Freq`, `CH2 I(t)`, and `Energy` chips remain rock-steady with zero vertical jumping.
- **Default `1 µA` Flow Calibration**: `#flowScale` defaults automatically to `1 µA` (`value="0.000001"` `selected`) and calls `calibrate()` on initialization so sub-milliamp micro-currents animate smoothly on first launch without manual scaling.
- **Series-Parallel & RC Reduction Helper (`dc-circuit-analysis.js`)**: Provides symbolic series-parallel equivalent resistance ($R_\text{eq}$) graph reduction and $RC$ time constant ($\tau = R_\text{Th} C$) validation alongside the MNA matrix engine.

---

### Virtual Lab 7: Logic Lab (`logic.html`, `logic-value.js` – `logic.js`)

**Logic Lab** is a standalone schematic digital logic simulator (`data-logic-mode="gates"`) combining a clean 1-bit educational interface with a Logisim-evolution–grade 5-state discrete-event simulation core, exact 1–6 variable Quine-McCluskey + Petrick minimization, and an interactive HiDPI Chronogram.

```
+---------------------------------------------------------------------------------------+
|                          Logic Lab Architecture (Standalone)                          |
+---------------------------------------------------------------------------------------+
| logic.js            UI, Formula Bar, K-Map, OmniSearch & HiDPI Chronogram Drawer      |
| logic-chrono.js     RLE ChronoRecorder (history-preserving) & Interactive Viewer (Δt) |
| logic-editor.js     Grid Workspace, Undo/Redo, Selection & 90° Wire Router            |
| logic-renderer.js   IEEE Gates, MSI Trapezoids, Switch, B&W Export & Live Wire Glow   |
| logic-synthesis.js  Minimal SOP / POS / Multi-Level / 2-Input / Universal NAND & NOR  |
| logic-simplify.js   Exact 1–6 Var Quine-McCluskey + Petrick & Gray-Code K-Map Builder |
| logic-expression.js AST Builder, Interactive Expression Parser & 4 Notation Printers  |
| logic-evaluator.js  5-State Bitwise + Event-Driven Propagator + NetResolver           |
| logic-propagator.js Min-Heap Discrete-Event Queue, Oscillation Detector & Tarjan SCC  |
| logic-value.js      5-State Bitvector Algebra (0, 1, Z, E, NIL) & Contention Rules    |
| logic-model.js      Schema v1, 8 Inputs (A–H), 8 Outputs (Y0–Y7), Switch, MSI & Seq   |
+---------------------------------------------------------------------------------------+
```

#### 1. 5-State Algebra, Event-Driven Propagator & Hybrid Evaluator (`logic-value.js`, `logic-propagator.js`, `logic-evaluator.js`)
- **5-State Signal Algebra (`LogicValue`)**: Models `0`, `1`, `Z` (floating/high-impedance), `E` (error/contention), and `NIL` with normalization priority (`E > Z > 0/1`), dominant-input gate resolution (`0 & Z = 0`, `1 | Z = 1`), and multi-driver wire contention detection.
- **Event-Driven Min-Heap Propagator**: Schedules gate evaluations ordered by `(time, serial)` with unit-delay floors, optional random delay jitter (`simRandomShift`) to break symmetric races, and Logisim-style oscillation detection (`simLimit`, flagging unstable feedback loops cleanly with `oscPoints`).
- **Clean 1-Bit Schematic I/O & Standalone `Switch`**: UI limits inputs to **8 (`A–H`)** and outputs to **8 (`Y0–Y7`)**; standalone **Switch** nodes live in `doc.consts` (`isSwitch: true`), render as widened letterless `0/1` toggle boxes labeled `Switch`, toggle on single click, and are strictly excluded from Truth Tables, K-Maps, and input caps.
- **MSI Circuits & Sequential Blocks**: Every MSI block in the palette (`HA`, `FA`, `MUX2`/`MUX4`/`MUX8`, `DEMUX2`/`DEMUX4`/`DEMUX8`, `DEC24`/`DEC38`, `ENC42`/`PRI_ENC83`, `COMP2`, `BIN2BCD`, `BCD2SEG`) uses clean individual 1-bit pins; sequential blocks cover `CLOCK`, `TIMER555`, `SR_LATCH`, `D_LATCH`, `SR_FF`, `D_FF`, `JK_FF`, `T_FF`, `REG4`, `SREG4`, `SISO4`, `PISO4`, `USR4`, `CNT4`, `BCD_CNT`, `RING4`, and `JOHN4`, while advanced arithmetic/memory/PLA/tri-state blocks live in the collapsed **Advanced Stuff** section.

#### 2. Expression Parser, 1–6 Variable QMC/Petrick Minimizer & Synthesis (`logic-expression.js`, `logic-simplify.js`, `logic-synthesis.js`)
- **Bidirectional Equation Editor**: Parses all 4 notations (**Engineering**, **Textbook Overbar**, **Symbolic**, **Code**) with exact syntax diagnostics and bidirectional gate-hover highlighting.
- **Exact Quine-McCluskey + Petrick's Method**: Minimizes 1–6 variable functions with interactive don't-care (`-`) truth-table editing, renders 1–6 variable Gray-code Karnaugh maps with SVG loop overlays, and exports CSV/LaTeX.
- **Deterministic Synthesis**: Rebuilds circuits into **Minimal SOP**, **Minimal POS**, **Universal NAND-Only**, or **Universal NOR-Only** (including multi-level AST & balanced 2-input tree synthesis).

#### 3. HiDPI Interactive Chronogram (`logic-chrono.js`)
- **History-Preserving RLE Recorder**: Preserves transition history across signal list updates (`setSignals`), coalesces same-tick updates cleanly, guards against non-monotonic resets, and exports **WaveDrom JSON**, **CSV**, and **PNG**.
- **Interactive HiDPI Viewer**: Renders crisp `devicePixelRatio` waveforms with live auto-follow, **Fit** / **Live** navigation, left-clipped edge continuity, vertical row scrolling with scrollbar thumb, **Shift+Click `Δt` dual-cursor measurement**, **Ctrl+Wheel** cursor-anchored zoom, and right/middle-drag horizontal panning.

---

### Virtual Lab 8: Logic IC Lab (`logic-ic.html`, `logic-ic-classic.js`, `logic-ic-74xx-pack.js`, `ic-datasheets.js`)

**Logic IC Lab** is a dedicated Proteus-style digital IC bench featuring **113 authentic DIP ICs** (`111` 74xx DIP-14/16/20/24 chips + `CD4017BE` + real RC `NE555P`).

- **Complete 113-IC Catalog (`IC_CATALOG` + `logic-ic-74xx-pack.js`)**: Authentic TTL/CMOS pinouts across basic gates (`7400–7438`, `7451–7464`, `7486`, `74132`, `74266`, `744075`, `747266`), open-collector wired-AND chips, tri-state bus transceivers/drivers (`74125`, `74126`, `74240–74245`, `74365`, `74541`, `74640`), latches & flip-flops (`7473–7476`, `74107–74112`, `74173–74175`, `74259`, `74273`, `74279`, `74373–74377`, `74670`), ripple & synchronous counters (`7490`, `7492`, `7493`, `74160–74163`, `74190–74193`, `74390`, `74393`, `744060`, `4017`), shift registers (`74164–74166`, `74194`, `74195`, `74299`, `74594`, `74595`, `744094`), adders/ALUs/encoders/decoders/muxes (`7442–7448`, `7483`, `7485`, `7487`, `74138–74158`, `74181`, `74182`, `74251`, `74257`, `74280`, `74283`, `74381`, `74688`), monostables (`74121`, `74123`), and real RC `NE555P`.
- **Datasheet-Verified X-Ray Internals**: Renders internal gate diagrams or MSI core blocks with live signal micro-traces, authentic non-corner power pins (`7490`/`7492`/`7493` Pin 5 VCC / Pin 10 GND, `7473`/`7475`/`7476`/`7483`), and dimmed, **unconnected `NC` pins**.
- **Verified Open Datasheet Links (`ic-datasheets.js`)**: Selecting any IC displays a `📄 Open Datasheet (<Part>) ↗` button mapped to verified official manufacturer PDFs (Texas Instruments, STMicroelectronics, Sharp, Analog Devices) or AllDatasheet archival scans for discontinued 1970s TTL chips.
- **Proteus Instruments & Live Chronogram**: Includes `LOGICSTATE`, `Pulser`, `Hex 0–F Keypad`, `8-Bit LED Bar`, `7-Segment Display`, `3-LED Signal Tower`, `Piezo Buzzer`, `Resistors`, `Capacitors`, strict ground-return enforcement, B&W schematic PNG export, and the upgraded HiDPI **Chronogram** tracking clocks, `NE555` OUT, controls, buses, and outputs.

---

### Virtual Lab 9: 2D Electronics Lab (`electronics.html`, `logic-ic-lab.js`, `electronics-solver.js`, `electronics-components.js`, `hardware-renderer.js`, `electronics-export.js`)

**Electronics Lab** is a realistic 2D solderless-breadboard and free-form hardware prototyping workbench powered by a unified hybrid analog + digital MNA solver (`electronics-solver.js`).

- **Hybrid Analog + Digital MNA Physics**: Combines nodal voltage/current solving, Backward-Euler RC/RL transients, realistic transistor/MOSFET/relay/diode/Zener/Schottky conduction, real RC `NE555P` & `LM741` Op-Amp models, `L7805CV`/`LD33V` linear regulators, `L293D` Dual H-Bridge motor driver, `PC817` optocoupler, `TMP36`/`LDR`/`NTC`/`PIR`/`Tilt` sensors, DC & vibration motors, SG90 servo, DMM (`V/mA/Ω`), and DSO-Mini Oscilloscope.
- **Full 112-Chip 74xx/4017 Breadboard IC Support**: Shares `logic-ic-74xx-pack.js` and `ic-datasheets.js` with Logic IC Lab—every DIP-14/16/20/24 chip straddles the breadboard center trough cleanly, enforces the `4.0–5.5 V` safe supply window with overvoltage/reverse-polarity fault protection, renders datasheet-accurate MSI X-Ray (`Pin#·Label`, dimmed `NC` pins, live internal micro-traces), and exposes the **`📄 Open Datasheet (<Part>) ↗`** button in the Inspector (for all 112 digital ICs plus `NE555P`, `LM741`, `L293D`, `L7805CV`, `LD33V`, `PC817`, and `TMP36`).
- **3-Mode Save & Export (`electronics-export.js`, `schematic-io.js`)**: Saves editable `.electronics.json`, full-color **2D Bench PNG**, and textbook **IEEE B&W Schematic PNG** (all PNGs embed reloadable JSON in PNG `iTXt` chunks).

---

## 3. Non-Technical & User Experience Guide

This section is written from the user's perspective, providing a visual and experiential tour of what is seen on screen, how controls behave, and how each simulation imparts deep physical intuition.

```
+---------------------------------------------------------------------------------------+
|                                Electricsim Central Hub                                |
|    [ Kicker: Scientific simulation suite ]                                            |
|    Title: Electricsim Platform                                                        |
|    Dedication: Developed by Zeyad Mahmoud · Faculty of Engineering at Shoubra         |
|    Metrics: [ 10 modules ]  [ Live SI measurements ]  [ Cause->Effect ]               |
|                                                                                       |
|    [ Find a lab: Search by name or topic...                           ] [Clear]       |
|    Live Output: 10 modules                                                            |
+---------------------------------------------------------------------------------------+
|  SIMULATIONS  ----------------------------------------------------------------------  |
|  [ Electrostatics Simulator ]  [ Conductivity Explorer ]   [ Gauss's Law Explorer ]     |
|  [ Capacitor Physics Explorer ] [ Semiconductor Physics Simulation ]                    |
|                                                                                       |
|  VIRTUAL LABS  ---------------------------------------------------------------------  |
|  [ Circuits Lab ]  [ Electronics Lab ]  [ Logic Lab ]  [ Logic IC Lab ]  [ Cap Nets ] |
+---------------------------------------------------------------------------------------+
```

---

### Central Hub (`index.html`)
- **Two Dedicated Sections with Section Rules**: Divides the platform into **Simulations** (5 standalone physics & carrier explorers: *Electrostatics Simulator*, *Conductivity Explorer*, *Gauss's Law Explorer*, *Capacitor Physics Explorer*, and *Semiconductor Physics Simulation*) and **Virtual Labs** (5 interactive engineering workbenches: *Circuits Lab*, *Electronics Lab*, *Logic Lab*, *Logic IC Lab*, and *Capacitor Networks*), separated by styled `.hub-section-header` title + divider rules.
- **Compact Color-Accented Cards**: Deep obsidian-black background paired with compact card heights (`92px` on desktop, `74px` on mobile), custom gradient accent colors (`--accent-a` / `--accent-b`) plus top edge shimmer bars per card (`data-card-accent`), and larger centered titles without secondary `.card-meta` upper labels.
- **Instant Search & Empty-Section Hiding**: Typing any topic or keyword dynamically filters across all 10 cards via `hub-search.js` and automatically hides empty section containers (`[data-hub-section]`). Pressing `Escape` or clicking `Clear` restores all 10 modules (`10 modules`).
- **Mobile Responsiveness**: Responsive layout (`<= 600px`, `<= 480px`) adapts seamlessly down to smartphone viewports with stacked hero headers and balanced 2-column or compact vertical cards.

---

### Lab 1: Electrostatics Simulator (`electrostatics.html`)

```
+---------------------------------------------------------------------------------------+
| Electrostatics Simulator                                              [ ? Shortcuts ] |
| HUD: Pos: (1.20, -0.45) m | E: 4.82e3 V/m | V: 1.25e3 V | Zoom: 1.0x  [ Hub Button  ] |
+---------------------------------------------------------------------------------------+
|                                                                                       |
|               ( + ) --------> Field Lines (Cyan RK4 curves) --------> ( - )           |
|                 |                                                       |             |
|                 + - - - - - - [Equipotential Contours (Gold)] - - - - - +             |
|                                                                                       |
|       [ Conducting Sphere ] <--- Surface charges rearrange automatically              |
|                                                                                       |
+---------------------------------------------------------------------------------------+
| Toolbar: [ + Add Object ]  [ Clear All ]  [x] Field Lines  [x] Potentials  [x] Forces |
+---------------------------------------------------------------------------------------+
```

#### What You See on the Screen
- **The World Canvas**: An infinite dark workspace where electric charges live. Hovering your mouse moves an inspection reticle, continuously updating local field strength $\mathbf{E}$ (in V/m) and electric potential $V$ (in Volts).
- **Field Lines**: Smooth, luminous cyan streamlines radiating outward from positive charges and terminating on negative charges.
- **Equipotential Contours**: Shimmering golden concentric contours representing lines of equal voltage, running perpendicular to field lines everywhere.
- **Force Vectors**: Bright red vectors pointing along the direction of electrostatic forces ($F = qE$) acting on each object.

#### What You Can Do & How to Interact
1. **Adding Objects**: Click **+ Add Object** to open a configuration modal. Choose between a single Point Charge, Charged Line, Charged Ring, or Conducting/Dielectric Sphere. Adjust charge magnitude with a live slider.
2. **Dragging & Moving**: Click and drag any charge around the canvas. Field lines and voltage contours bend, stretch, and update in real time at 60 frames per second.
3. **Observing Induction on Conductors**: Place a neutral conducting sphere between positive and negative charges. Watch as negative surface charges rush to the positive side and positive charges get repelled to the other side, shielding the interior of the sphere to maintain zero internal field.
4. **Canvas Gestures**: Click and drag empty space to pan; scroll the mouse wheel or pinch on touchscreens to zoom. Press `Delete` or right-click any charge to remove it.

---

### Lab 2: Gauss's Law Explorer (`gauss.html`)

```
+---------------------------------------------------------------------------------------+
| Gauss's Law Explorer                                                    [ Hub Button ]|
| Concept: Enclosed charge  -->  Surface flux  -->  Phi = Q_enc / epsilon_0             |
+---------------------------------------------------------------------------------------+
|                                    | Surface Configuration                            |
|             Gaussian Cylinder      | Geometry: [ Infinite Line Charge v ]             |
|           /-------------------\    | Charge (Q): [======o=====] 10.0 uC               |
|          |    ========+========|   | Gauss Radius (r): [===o======] 2.5 m             |
|          |    |||||||||||||||| |   | Length (L): [========o===] 4.0 m                 |
|           \-------------------/    |--------------------------------------------------|
|             \--> E-field chevrons  | Live Measurements                                |
|                                    | Q_enclosed: 10.00 uC                             |
|                                    | E at surface: 1.44e4 V/m                         |
|                                    | Net Flux (Phi): 1.13e6 N*m^2/C                   |
|                                    | Gauss Verification: 100.00% MATCH                |
+---------------------------------------------------------------------------------------+
```

#### What You See on the Screen
- **3D Perspective Visualization**: A charge geometry (point, line, sheet, or sphere) suspended in 3D space, surrounded by a semi-transparent emerald Gaussian surface (sphere, cylinder, or pillbox).
- **Flowing Chevrons**: Directional field arrows flow outward through the Gaussian surface like water flowing through a translucent net.
- **Surface Normal Vectors**: Outward-pointing green arrows showing the orientation of surface area vectors $d\mathbf{A}$.
- **Verification HUD**: A live mathematical dashboard displaying $Q_{\text{enc}}$, Surface Area $A$, Field Strength $E$, Computed Surface Flux $\oint \mathbf{E} \cdot d\mathbf{A}$, and the theoretical value $\frac{Q_{\text{enc}}}{\varepsilon_0}$, confirming that they match to four decimal places.

#### What You Can Do & How to Interact
1. **Selecting Geometries**: Switch between a Point Charge, Infinite Line Charge, Infinite Plane, Conducting Sphere, and Solid Insulating Sphere.
2. **Changing Radius ($r$)**: Drag the radius slider. For a point charge, observe that doubling radius expands surface area by $4\times$, while field strength drops to $1/4\times$, keeping total flux crossing the surface **strictly constant**.
3. **Exploring Insulating Spheres**: Expand and contract the Gaussian surface inside and outside the solid sphere. Inside the sphere ($r < R$), see flux grow as more volume is enclosed; outside the sphere ($r > R$), see flux remain constant.

---

### Simulation 4 & Virtual Lab 6: Capacitor Physics Explorer (`capacitor.html`) & Capacitor Networks (`capacitor-networks.html`)

Both capabilities now launch as clean, dedicated standalone pages from the Hub without top-bar mode toggles:

```
+---------------------------------------------------------------------------------------+
| Capacitor Physics Explorer (capacitor.html)           | Capacitor Networks (capacitor-networks.html)
+-------------------------------------------------------+-------------------------------+
|       + Plate (+Q)                 |     +---[ C1: 10 uF ]---+                        |
|   =====================            | ----|                   |---- (Total C_eq = 15uF)|
|   |  Dielectric (k)   | E-Field    |     +---[ C2: 5 uF  ]---+                        |
|   ===================== Lines      |                                                  |
|       - Plate (-Q)                 | Hierarchy Inspector:                             |
| Sliders: Voltage, Area, Separation |  - Root: Parallel Group (C_eq = 15 uF)           |
| Measurements: C, Q, Stored Energy  |    |- C1: 10 uF (Q = 120 uC, V = 12 V)           |
+------------------------------------+--------------------------------------------------+
```

#### Capacitor Physics Explorer (`capacitor.html`)
- **What You See**: A high-resolution cross-section of a capacitor connected to a DC supply. Positive charges accumulate on one plate, negative charges on the other, while dense field lines span the dielectric gap.
- **Interactive Controls**:
  - Switch geometry between Parallel Plate, Cylindrical, and Spherical capacitors.
  - Slide plate separation distance $d$ closer and watch capacitance $C$ and stored charge $Q$ shoot upward.
  - Insert different dielectric slabs (Vacuum, Glass, Mica, Strontium Titanate) and observe the instantaneous drop in internal electric field and boost in capacitance.
  - Click **Charge / Discharge / Disconnect** to toggle switches and watch electrons flow through connecting wires into the capacitor during charging or discharge through a load resistor.

#### Capacitor Networks (`capacitor-networks.html`)
- **What You See**: An interactive circuit board canvas where complex series-parallel capacitor networks can be constructed and evaluated.
- **Interactive Controls**:
  - Add individual capacitors or group them in Series or Parallel.
  - Click on any component to edit its capacitance in microfarads ($\mu\text{F}$).
  - The tree inspector instantly calculates equivalent capacitance $C_{\text{eq}}$, total charge $Q_{\text{total}}$, and energy $U$.
  - Selecting any sub-branch reveals the exact voltage drop and stored charge across that specific component, teaching voltage division and charge conservation rules visually.

---

### Lab 4: Conductivity & Resistivity Explorer (`conductivity.html`)

```
+---------------------------------------------------------------------------------------+
| Conductivity & Resistivity Explorer                                     [ Hub Button ]|
| Concept: Material + Temperature  -->  Resistance R  -->  Current I                    |
+---------------------------------------------------------------------------------------+
|                                    | Wire Configuration                               |
|        (-) Terminal   (+) Terminal | Material: [ Copper (Cu)       v ]                |
|       +--------------------------+ | Length (L): [===o======] 1.0 m                   |
|       |  (e-) -> (O) <- (e-)     | | Area (A):   [======o===] 1.0 mm^2                |
|       |    (O)    \   (O)    (O) | | Temp (T):   [===o======] 20 °C (293 K)           |
|       |  (e-) --> (O)       (e-) | | Voltage:    [=====o====] 5.0 V                   |
|       +--------------------------+ |--------------------------------------------------|
|          Lattice Ion Vibrations    | Multimeter HUD                                   |
|                                    | Resistivity (rho): 1.68e-8 Ohm*m                 |
|                                    | Resistance (R):    0.017 Ohm                     |
|                                    | Current (I):       297.6 A                       |
|                                    | Drift Speed (v_d): 1.8 mm/s                      |
+---------------------------------------------------------------------------------------+
```

#### What You See on the Screen
- **Microscopic View**: The inside of a metal wire. Golden lattice ions sit in a regular crystal grid, vibrating with thermal energy. Cyan electron particles race through the lattice, undergoing constant billiard-ball collisions.
- **Thermal Heat Glow**: As temperature increases, the wire develops an amber thermal glow, and lattice ions shake violently.
- **Drift Motion vs. Chaos**: Without voltage, electrons bounce in random directions with zero net progress. When voltage is applied, an electric field arrow points down the wire, gently steering the chaotic swarm into a steady, collective drift velocity.
- **Multimeter HUD**: Real-time readouts of Resistivity $\rho$, Resistance $R$, Current $I$, Drift Velocity $v_d$, and dissipated Joule Power $P$.

#### What You Can Do & How to Interact
1. **Material Testing**: Switch between Copper, Aluminum, Gold, Iron, Carbon (Graphite), and Constantan. Notice how gold conducts with minimal resistance while iron exhibits frequent scattering.
2. **Heating & Cooling**: Drag temperature from $-200^\circ\text{C}$ to $+500^\circ\text{C}$. Watch the atoms vibrate with violent amplitude. In copper, collisions multiply and current drops; in Carbon, resistance decreases due to its negative temperature coefficient!
3. **Geometry Scaling**: Stretch wire length $L$ to watch resistance rise proportionally; widen cross-sectional area $A$ to provide more parallel paths, reducing resistance.

---

### Lab 5: Semiconductor Physics Simulation (`semiconductor.html`)

#### What You See on the Screen
- **3-Mode Top Switcher**: Instantly move between **Doping & Crystal**, **PN Junction Diode**, and **BJT Transistor (NPN / PNP)** inside one unified dark research workbench.
- **Conductivity-Style High-Speed Carrier Flow**: Pre-cached glowing cyan electrons (`e⁻`) and amber hole rings (`h⁺`) glide continuously with smooth motion trails across vibrating crystal lattices, dynamic depletion zones, and multi-region transistor structures.
- **Synchronized Dual Scientific Plots**: Below the main viewport, two live graphs track energy bands, carrier concentrations, Shockley diode I–V curves, and 5-curve BJT $I_C$–$V_{CE}$ output characteristics with glowing real-time operating-point markers.

#### What You Can Do & How to Interact
1. **Doping & Crystal**: Pick Silicon, Germanium, or GaAs; sweep Temperature (`50–700 K`) and donor/acceptor concentrations; apply voltage to observe fast counter-propagating electron and hole drift.
2. **PN Junction Diode**: Drag bias from deep reverse breakdown (`−8 V`) through equilibrium (`0 V`) to forward conduction (`+1.4 V`), or set asymmetric doping ($N_A \neq N_D$) to watch the depletion zone shift and the live I–V operating point climb past the knee voltage $V_\gamma$.
3. **BJT Transistor (NPN / PNP)**: Explore **NPN** (default) or toggle **PNP** across **Cutoff**, **Forward-Active**, **Saturation**, and **Reverse-Active** regimes. Narrow the base width $W_B$ to raise $\beta_F$ and raise $V_{CE}$ to watch the CBJ depletion layer encroach into the base (**Early Effect**) while $I_E = I_B + I_C$ updates live.

---

### Lab 6: Circuits Lab (`dc-circuit.html`)

```
+---------------------------------------------------------------------------------------+
| Circuits Lab  [ Undo ]  [ Redo ]  [ Clear ]                             [ Hub Button ]|
| Tools: [Move] [Resistor] [Lamp] [Capacitor] [Battery] [AC Source] [Diode] [Xfmr] [Wire]
+---------------------------------------------------------------------------------------+
| Examples: [ Half-wave rectifier v ]  Current scale: [ 1 µA v ]  [ Snap ] [Fit View]   |
|                                                                                       |
|         AC Source (~10V) ------[ Diode |>| ]------+-----[ Lamp (Glow 82%) ]           |
|                |                                  |                 |                 |
|                +----------------------------------+-----------------+                 |
|                                                   |                                   |
|                                                (Ground)                               |
|                                                                                       |
| Inspector: Diode D1 | State: Conducting (0.7V Drop) | Current: 93.0 mA | Power: 65.1 mW|
+---------------------------------------------------------------------------------------+
| Dual-Ch Oscilloscope: [Target v] [Timebase v] [AC Ripple] [Invert] [Clear]            |
|  CH1 V(t) |  Vrms  |  Vdc  |  Vpp  |  Freq  |  CH2 I(t)  |  Energy   (Fixed-Size Grid)|
|  ~~~~~~~~~~~~~~~~~~~~~ Dual-Channel Live Waveform Trace Canvas ~~~~~~~~~~~~~~~~~~~~~  |
+---------------------------------------------------------------------------------------+
| [ > Run ]  [ Step 0.01s ]  [ Reset ]   Time: 1.42 s   Speed: [ 1x v ]                 |
+---------------------------------------------------------------------------------------+
```

#### What You See on the Screen
- **The Blueprint Workspace**: A dark, grid-aligned electrical drafting workbench.
- **Component Symbols**: Highly detailed, standard IEEE/IEC schematic symbols:
  - *Batteries* with polarity marks (+ / -).
  - *AC Sources* displaying live sinusoidal waveforms.
  - *Resistors* with clean zigzag paths and value badges.
  - *Lamps* that visually glow brighter or dimmer in real time based on electrical power ($P = I^2 R$).
  - *Capacitors* showing accumulated charges on their plates.
  - *Diodes* displaying conduction arrows with reverse-bias cutoff.
  - *Transformers* featuring primary and secondary copper windings with iron-core isolation bars.
- **Virtual Dual-Channel Oscilloscope**: Expandable bottom waveform drawer displaying live dual-channel voltage (`CH1 V(t)`) and current (`CH2 I(t)`) traces alongside 7 rock-steady telemetry boxes (`CH1 V(t)`, `Vrms`, `Vdc`, `Vpp`, `Freq`, `CH2 I(t)`, `Energy`) with AC Ripple magnification, trace inversion, and timebase controls.
- **Flowing Current Dots (`1 µA` Default Scale)**: Animated markers moving along wires at speeds proportional to amperage, defaulting to `1 µA` flow sensitivity (`#flowScale`) so even tiny micro-ampere currents remain immediately visible. When AC reverses, markers decelerate smoothly, pause at zero, and reverse direction.
- **Interactive Inspector Drawer & Mobile Controls**: Clicking any component displays live voltage ($V_A - V_B$), current ($I_{A \to B}$), power dissipation, and frequency; on phones (`<= 600px`), component tools wrap into a compact 3-column grid and scope telemetry switches to a balanced 2-column grid.

#### What You Can Do & How to Interact
1. **Building from Scratch**: Select any component tool from the top palette and tap the canvas to place it. Select **Wire** and click between terminals; smart orthogonal routing automatically draws neat 90-degree corners around obstacles.
2. **Loading Educational Examples**: Open the **Examples** dropdown to instantly inspect pre-built master circuits:
   - *Half-Wave Rectifier*: Watch a diode block negative AC cycles, delivering pulsed DC to a lamp.
   - *Full-Wave Bridge Rectifier*: Watch four bridge diodes steer both positive and negative AC half-cycles so the load resistor always receives positive current.
   - *AC Step-Up Transformer*: Observe 10 V AC stepped up to 50 V AC on an isolated secondary winding.
   - *RC Charge & Discharge*: Close a switch to charge a capacitor, open it, and close a discharge switch to study exponential decay curves.
3. **Interactive Switching**: Click any switch symbol or tap `Spacebar` while running to toggle circuits on and off live.
4. **Desktop & Mobile Gestures**: Drag components with mouse or touch. Hold `Shift` or uncheck *Snap to grid* for free positioning. Two fingers pan and pinch-to-zoom without accidentally misplacing wires. Full Undo (`Ctrl+Z`) and Redo (`Ctrl+Shift+Z`) support guarantees risk-free experimentation.

---

### Virtual Lab 7: Logic Lab (`logic.html`)

```
+---------------------------------------------------------------------------------------+
| ← Electricsim   Logic Lab    [Examples] [Save][Open][B&W] [Undo][Redo][Clear] [Chrono]|
+---------------------+-------------------------------------------+---------------------+
| LEFT COMPONENT CARD | SCHEMATIC WORKSPACE                       | ANALYSIS DOCK       |
| [↖ Move / Edit    ] |                                           | [Table][K-Map][Simp]|
| [─●─ Wire] [✋ Pan] |   [A | 1] ●──┬──[AND]●──┐                 |  A B C │ Y0         |
| [Input][Output]     |              │          ├──[OR]●──●[Y0=1] |  0 0 0 │ 0          |
| [     Switch      ] |   [B | 0] ●──┼──[AND]●──┘                 | ▶1 0 1 │ 1◀         |
| [AND..Buffer]       |              └─[NOT]●┘                    |                     |
| [MSI Circuits]      |   [ 1 ] (Switch — excluded from K-Map)    |  Σm(4, 5, 6, 7)     |
| [Clocks/FFs/4B Seq] |                                           |                     |
| ▶ Advanced Stuff    +-------------------------------------------+---------------------+
|                     | 📈 Chronogram (HiDPI · Fit · Live · Δt · WaveDrom / CSV / PNG)  |
+---------------------+-----------------------------------------------------------------+
```

#### What You See on the Screen
- **Clean 1-Bit Schematic Studio**: Single-screen (`100dvh`) digital logic workbench with a decluttered Left Component Sidebar (`Cursor & Wiring`, `I/O & Constants` with 8 `Inputs A–H`, 8 `Outputs Y0–Y7`, standalone letterless `Switch`, `Const 1/0`; 8 core `Logic Gates`; 1-bit `MSI Circuits` including `HA`, `FA`, `2:1/4:1/8:1 MUX`, `1:2/1:4/1:8 DEMUX`, `2:4/3:8 Decoder`, `4:2/8:3 Encoder`, and wide bottom `Comparator`, `Binary to BCD`, `BCD to 7-Segment Decoder`; unified `Clocks, Flip-Flops & 4-Bit Sequential`; and collapsed `Advanced Stuff` for Tri-State, Parity, PLA, ALU, and Memory).
- **Live Boolean Formula Bar & Three-Tab Analysis Dock**: Interactive 4-notation equation bar, editable `0/1/-` Truth Table (CSV/LaTeX export), 1–6 variable Gray-code Karnaugh Map with SVG loops, and exact Quine-McCluskey + Petrick minimization with one-click Minimal SOP/POS/NAND/NOR rebuilds.
- **Upgraded Live Chronogram Drawer**: Tracks Inputs, Switches, Clocks/555, and Outputs with auto-follow, `Fit`/`Live`, `Shift+Click Δt` delta-time cursor, vertical scroll, Ctrl+Wheel zoom, and WaveDrom/CSV/PNG export.

---

### Virtual Lab 8: Logic IC Lab (`logic-ic.html`) & Virtual Lab 9: 2D Electronics Lab (`electronics.html`)

- **Logic IC Lab (`logic-ic.html`)**: Proteus-style digital IC bench with **113 authentic DIP ICs** (`111` 74xx DIP-14/16/20/24 chips + `CD4017BE` + real RC `NE555P`), searchable IC palette, datasheet-verified **X-Ray Internals** (with disconnected, dimmed `NC` pins), **Live Pin State Monitor**, **`📄 Open Datasheet (<Part>) ↗`** links for all 113 ICs, Proteus instruments (`LOGICSTATE`, `Pulser`, `Hex Keypad`, `8-Bit LED Bar`, `7-Seg`, `Signal Tower`, `Piezo`, `Resistors`, `Capacitors`), B&W schematic PNG export, and the upgraded live **Chronogram**.
- **2D Electronics Lab (`electronics.html`)**: Realistic 2D solderless-breadboard workbench with unified analog + digital MNA physics, **112 74xx/4017 DIP ICs** plus **NE555P**, **LM741**, **L293D**, **L7805CV**, **LD33V**, **PC817**, **TMP36**, passive/diode/transistor/relay/sensor/motor/servo parts, DMM (`V/mA/Ω`), DSO-Mini Oscilloscope, upgraded MSI X-Ray with pin numbers & micro-traces, **`📄 Open Datasheet (<Part>) ↗`** for all 119 ICs/regulators/drivers/sensors, and 3-mode drag-and-drop save/export (`.electronics.json`, 2D Bench PNG, IEEE B&W Schematic PNG).

---

## 4. Verification & Supplementary Test Scripts

The Electricsim web application is **100% pure client-side web technology** (HTML5, Vanilla ES6+ JavaScript, CSS3). It runs directly in any modern web browser without Node.js, npm, bundlers, compilers, or local web servers.

To guarantee scientific precision and protect against regressions, the repository contains optional standalone test scripts (`*.test.js`):

| Script | Verification Focus |
| :--- | :--- |
| `hub-search.test.js` | Hub keyword search filtering, section visibility & ARIA attributes |
| `semiconductor-model.test.js` | Mass-action law ($np = n_i^2$), carrier freeze-out, doping transitions |
| `dc-circuit.test.js` | KVL/KCL balance, series/parallel networks, RC/RL/RLC curves, lamp glow & oscilloscope |
| `dc-circuit.math.test.js` | 360 randomized circuit meshes, MNA linear solver, AC transformers, diodes |
| `dc-circuit.improvements.test.js` | Undo/redo stability, time-slice budgeting, wire current caching |
| `dc-circuit.browser.test.js` / `.interaction.test.js` | UI verification tests for circuit drawing, touch gestures, and responsive screens |
| `schematic-io.test.js` | JSON & PNG `iTXt` round-trip save/load, B&W export & cross-lab drop protection |
| `electronics-lab-2d.test.js` | 34 checks covering breadboard snap, hybrid MNA, RC/RL, NE555, LM741, L293D & 74xx ICs |
| `logic-ic-lab.test.js` | Logic IC Lab 113-IC truth tables, ground-return enforcement, MSI/sequential, NE555 & 120-IC datasheet registry |
| `logic-engine-upgrade.test.js` | 5-state `LogicValue`, event-driven `Propagator`, Switch, `DEMUX2`/`DEMUX8`, 1-bit MSI & sequential FFs |
| `logic-analysis-tools.test.js` | 4-notation expression parser, 1–6 var QMC + Petrick, K-Map, `HexMemory` & `ChronoRecorder`/`ChronoViewer` |
| `ttl-parity-upgrade.test.js` | Logisim-evolution TTL parity across 74xx counters, latches, shift registers & edge timing |
| `harsh-stress-5rounds.test.js` | 5-round deep-cascade, feedback, open-collector, tri-state & mega-system stress suite across all 3 labs |

*(Note: These verification scripts are purely supplementary regression checks. The application itself requires only a browser to open `index.html`.)*

---
*Electricsim Platform — Developed by Zeyad Mahmoud. High-fidelity scientific computation for modern web engineering.*
