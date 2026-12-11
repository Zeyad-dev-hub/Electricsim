# Electricsim — Complete Lab Features & Controls Guide

A plain-language reference for every lab, button, checkbox, slider, dropdown, and tool in Electricsim.

---

## 1. Electricsim Hub (`index.html`)

The starting page that connects all **10** simulations and virtual labs, organized into two titled sections with divider lines:

- **Simulations (5 physics simulations):** Electrostatics Simulator, Conductivity Explorer, Gauss's Law Explorer, Capacitor Physics Explorer, and Semiconductor Physics Simulation.
- **Virtual Labs (5 interactive labs):** Circuits Lab, Electronics Lab, Logic Lab, Logic IC Lab, and Capacitor Networks.
- **Find a simulation or lab (Search box):** Type any simulation/lab name or physics topic to filter cards in real time; empty sections hide automatically while filtering.
- **Clear button:** Appears when you type in the search box; clears your search and restores both sections and all 10 modules.
- **Module count (`10 modules`):** Shows how many cards match your current search.
- **Compact Color-Accented Cards:** Each card shows its colored gradient title and accent underline bar—click or tap any card to open that module.

---

## 2. Electrostatics Simulator (`electrostatics.html`)

Place positive and negative charges in 2D space and watch electric fields, voltage contours, and forces update live.

### Top Panel & Buttons
- **⌂ Hub:** Returns to the main Electricsim Hub page.
- **+ Add Object:** Opens the **New Object Properties** window so you can configure and place a new charged object on the canvas.
- **🗑 Clear All:** Removes every charge and object from the simulation canvas.
- **? (Keyboard Shortcuts):** Opens or closes a quick reference card listing keyboard shortcuts (`Ctrl+Z` Undo, `Ctrl+Y` Redo, `Delete` Remove selected, `Escape` Close window / Deselect, `Shift+Drag` Snap to grid).

### New Object Properties Window (opened by `+ Add Object`)
- **Shape Type:** Choose what kind of charged object to place:
  - *Point Charge* (single concentrated charge)
  - *Charged Rod* (straight line of charge)
  - *Ring Charge* (circular ring of charge)
  - *Non-Conducting Sphere* (charge spread throughout the sphere)
  - *Conducting Sphere* (charge distributed on the surface)
- **Total Charge Magnitude (|Q|):** Slider to set how strong the charge is (from `1` to `100` in your chosen charge unit).
- **Dimension (Radius/Length):** Slider to set the size of rods, rings, and spheres (disabled for Point Charges).
- **Charge Sign (`+ Positive` / `- Negative`):** Choose whether the object has a positive or negative charge.
- **Add to Simulation:** Places the new object onto the canvas.
- **× (Close):** Closes the window without adding an object.

### Visualization Panel (Bottom Right)
- **Field Lines (checkbox):** Shows or hides the electric field lines radiating from or toward charges.
- **Equipotential (checkbox):** Shows or hides contour lines connecting points with the same electric potential (voltage).
- **Force Vectors (checkbox):** Shows or hides arrows on each charge indicating the direction and strength of the electrostatic force acting on it.
- **Grid (checkbox):** Shows or hides the background measurement grid.
- **Connectors (checkbox):** Shows or hides dashed measurement lines connecting objects when more than one object is on the canvas.
- **Distance Scale (dropdown):** Changes the distance unit (`m`, `cm`, `mm`, `μm`, `nm`, `pm`) used for coordinates and object dimensions.
- **Charge Unit (dropdown):** Changes the charge unit (`C`, `mC`, `μC`, `nC`, `pC`, `fC`) used across the simulation.

### Probe Readings & Selected Object Panel (Bottom Left)
- **Probe Readings:** Moves with your mouse cursor and shows the live **Position**, **Electric Field (E)**, **Electric Potential (V)**, and **Camera Zoom** at that spot.
- **Selected Object:** Appears when you click or tap an object. Shows its **Type**, **Charge**, **Position**, **Net Force**, and **Potential (V)**.
  - **🗑 Remove Selected:** Deletes the currently selected object (especially handy on mobile/touchscreens).
  - *Tip:* **Double-click (or tap on mobile) the Position readout** to type exact `(X, Y)` coordinates for the selected object.

### Canvas Controls
- **Click & Drag an object:** Moves the object around (hold **Shift** while dragging to snap to the grid).
- **Drag empty space:** Pans the camera around the canvas.
- **Mouse wheel / Scroll:** Zooms the camera in and out.
- **Right-click an object:** Immediately removes that object.
- **Delete key:** Removes the currently selected object.

---

## 3. Gauss's Law Explorer (`gauss.html`)

See how electric flux through a closed Gaussian surface depends only on the charge enclosed inside it.

### Top Bar
- **⌂ Hub:** Returns to the main Electricsim Hub page.

### Surface Configuration (Right Panel)
- **Charge Geometry (dropdown):** Switches between 5 charge setups:
  - *Point Charge*
  - *Infinite Line Charge*
  - *Infinite Plane Charge*
  - *Conducting Sphere*
  - *Non-Conducting Sphere*
- **Total Charge (Q) slider:** Adjusts the charge amount from `-20.0 μC` to `+20.0 μC` (flips field direction when negative).
- **Gaussian Radius (r) slider:** Changes the size of the green Gaussian surface (sphere or cylinder).
- **Cylinder Length (L) slider:** *(Line Charge only)* Changes the length of the Gaussian cylinder.
- **Pillbox End Area (A) slider:** *(Plane Charge only)* Changes the end-cap area of the Gaussian pillbox.
- **Physical Sphere Radius (R) slider:** *(Conducting & Non-Conducting Spheres only)* Changes the physical radius of the charged sphere itself so you can place the Gaussian surface inside or outside it.

### Visualization Toggles (Right Panel)
- **Show Field Lines:** Turns the electric field lines on or off.
- **Flux Intersection Glow:** Highlights where electric field lines cross through the Gaussian surface.
- **Surface Normals (dA):** Shows or hides outward-pointing normal arrows on the Gaussian surface.
- **Animate Flow:** Starts or pauses the animated movement along the field lines.
- **↻ Reset Defaults:** Resets the geometry, sliders, and toggles back to their starting values.

### Bottom Panels
- **Live Measurements (Bottom Left):** Displays **Enclosed Charge ($Q_{enc}$)**, **Gaussian Surface Area ($A$)**, **Electric Field at Surface ($E$)**, **Computed Flux ($\Phi_E$)**, and the **Gauss Check ($Q_{enc}/\varepsilon_0$)** confirmation.
- **Formula Badge (Bottom Center):** Shows the active electric field formula and live calculation for the selected geometry.

---

## 4. Capacitor Physics Explorer (`capacitor.html`)

Explore how capacitor geometry and dielectrics determine capacitance, electric field, stored charge, and energy.

### Top Bar
- **⌂ Hub:** Returns to the main Electricsim Hub page.
- **? (Formulas):** Opens a popup showing the capacitance, electric field, and energy formulas.

### Geometry & Circuit Controls (Left Sidebar)
- **Geometry Model — Type (dropdown):** Choose *Parallel Plate*, *Cylindrical*, or *Spherical* capacitor.
- **Dielectric Material (dropdown):** Pick an insulating material between the plates (*Vacuum/Air*, *Teflon*, *Nylon*, *Paper*, *Glass*, or *Custom*).
- **Dielectric Constant (k) slider:** Appears when *Custom* is selected, letting you set any `k` from `1.0` to `100.0`.
- **Voltage Source (V) slider:** Sets the applied battery voltage (`0 V` to `100 V`).
- **Geometry Sliders (change depending on Type):**
  - *Parallel Plate:* **Plate Area (A)** and **Separation (d)**.
  - *Cylindrical:* **Inner Radius (a)**, **Outer Radius (b)**, and **Length (L)**.
  - *Spherical:* **Inner Radius (a)** and **Outer Radius (b)**.
- **Circuit Action *(Parallel Plate only)*:**
  - **⚡ Charge (Source):** Connects the capacitor to the voltage source so charge builds up on the plates.
  - **⏸ Hold (Isolated):** Disconnects the capacitor from everything so it holds its stored charge.
  - **⤓ Discharge (Resistor):** Connects a resistor across the plates so the stored charge drains away.
  - **↺ Reset Q = 0:** Instantly empties all charge from the plates.
  - **Time Multiplier slider:** Speeds up or slows down the charging and discharging animation (`0.1×` to `5.0×`).
- **Live Measurements HUD (Bottom Left):** Shows **Capacitance (C)**, **Stored Charge (Q)**, **Plate Voltage (Vc)**, **Energy (U)**, **Electric Field (E)**, and current **State**.

### View Controls (Bottom Right)
- **Show Field Lines:** Shows or hides electric field lines inside the capacitor.
- **Show Charges:** Shows or hides `+` and `−` charge markers on the plates.
- **`-` / `+`:** Zooms out or zooms in on the canvas.
- **⤢ (Reset View):** Resets zoom and camera position back to `100%`.

---

## 5. Capacitor Networks (`capacitor-networks.html`)

Build nested series and parallel capacitor networks, analyze equivalent capacitance ($C_{eq}$), and inspect voltage, charge, and energy across each component.

### Top Bar
- **⌂ Hub:** Returns to the main Electricsim Hub page.
- **? (Formulas):** Opens a popup showing the series/parallel capacitance, charge, and energy formulas.

### Network Builder Controls (Left Sidebar)
- **Master Source (V) slider:** Sets the total voltage applied across the whole capacitor network (`1 V` to `100 V`).
- **Capacitance (μF) slider:** Sets the capacitance value (`1 μF` to `100 μF`) for the next capacitor you add.
- **⊕ Series:** Adds a new capacitor in series with the currently selected node in the tree.
- **⊕ Parallel:** Adds a new capacitor in parallel with the currently selected node in the tree.
- **Network Tree:** Click any capacitor or group in the list to select it (new components are added relative to your selection, and its individual readings appear in the HUD).
- **✕ Remove Selected:** Deletes the selected capacitor or group from the network.
- **🗑 Clear All:** Removes all capacitors from the network.
- **Equivalent Circuit HUD (Bottom Left):** Shows **Total C ($C_{eq}$)**, **Total Charge (Q)**, **Total Energy (U)**, and when an item is selected, **Selected Element** Capacitance, Voltage, Charge, and Energy.

### View Controls (Bottom Right)
- **`-` / `+`:** Zooms out or zooms in on the circuit schematic.
- **⤢ (Reset View):** Resets zoom and camera position back to `100%`.

---

## 6. Conductivity & Resistivity Explorer (`conductivity.html`)

Watch free electrons drift and collide with lattice atoms inside a wire as you change material, dimensions, temperature, and voltage.

### Top Bar
- **⌂ Hub:** Returns to the main Electricsim Hub page.

### Wire Properties (Right Panel)
- **Material (dropdown):** Choose from *Copper (Cu)*, *Aluminum (Al)*, *Gold (Au)*, *Iron (Fe)*, *Carbon (Graphite)*, or *Constantan*.
- **Length (L) slider:** Adjusts the wire length (`0.1 m` to `10.0 m`).
- **Cross-Sectional Area (A) slider:** Adjusts the wire thickness (`0.1 mm²` to `5.0 mm²`).
- **Temperature (T) slider:** Adjusts the wire temperature (`-100 °C` to `1000 °C`), changing lattice vibration and resistivity.
- **Applied Voltage (V) slider:** Sets the voltage across the wire (`0.0 V` to `240.0 V`), driving electron drift.
- **↻ Reset Defaults:** Restores all wire properties to their default starting values.

### Bottom Panels
- **Calculations HUD (Bottom Left):** Live readouts for **Base Resistivity ($\rho_{20}$)**, **Resistivity at T ($\rho_T$)**, **Resistance (R)**, **Current (I)**, **Power (P)**, and **Drift Velocity ($v_d$)**.
- **Formula Bar (Bottom Center):** Quick reference for $R = \rho L/A$, $\rho(T) = \rho_{20}[1 + \alpha(T - 20)]$, and $I = V/R$.

---

## 7. Semiconductor Physics Simulation (`semiconductor.html`)

A high-speed, 60 FPS three-mode semiconductor device workbench rendered in the continuous glowing-stream style of the Conductivity Explorer: **Doping & Crystal**, **PN Junction Diode**, and **BJT Transistor (NPN / PNP)**.

### Top Bar & Mode Switcher
- **← Electricsim:** Returns to the main Electricsim Hub page.
- **Mode Switcher (`⚛ Doping & Crystal` · `▷| PN Junction Diode` · `⏣ BJT Transistor`):** Switches instantly between bulk doped crystal transport, PN junction bias/depletion physics, and NPN/PNP bipolar junction transistor operation.
- **↻ Reset:** Resets the active mode back to its default parameters.
- **Playback Strip:** Includes **Ⅱ Pause / ▶ Play**, **Speed (`0.5×`, `1×`, `1.8×`)**, and a live one-line physics insight banner.

### Mode 1: Doping & Crystal (`⚛ Doping & Crystal`)
- **Presets:** `Cold · 77 K`, `Intrinsic · 300 K`, `Hot · 620 K`, `N-Type + Drift`, `P-Type + Drift`, `Compensated`.
- **Main Viewport:** Vibrating Si, Ge, or GaAs crystal bar with fixed `P⁺`/`B⁻` ionized dopant cores, glowing terminal pads, animated electric-field arrows, thermal heat glow, and continuous high-speed glowing electron (`e⁻`) and hole (`h⁺`) streams with quadratic-Bezier motion trails.
- **Controls:**
  - **01 Material & Heat:** Semiconductor crystal (`Si`, `Ge`, `GaAs`), **Temperature (`50 K – 700 K`)**, and **Room · 300 K** shortcut.
  - **02 Doping:** Impurity profile (*Intrinsic*, *N-type P⁺*, *P-type B⁻*, *Compensated*) plus log-scale **Donor ($N_D$)** and **Acceptor ($N_A$)** density sliders (`10¹² – 10¹⁸ cm⁻³`).
  - **03 Electric Field & Drift:** **Apply bias voltage** toggle, **Potential difference (`−2.0 V` to `+2.0 V`)** slider, and **⇄ Reverse Polarity** button.
- **Dual Live Plots:** **Energy Band Diagram** ($E_c, E_F, E_v, E_D, E_A$) and **Carrier Concentrations & Current Share** ($\log_{10}$ bars for $n, p, n_i, N_D^+, N_A^-$ plus $e^-$ vs $h^+$ current split).

### Mode 2: PN Junction Diode (`▷| PN Junction Diode`)
- **Presets:** `Equilibrium (0 V)`, `Reverse Bias (−3 V)`, `Knee Threshold`, `Forward (+0.85 V)`, `Breakdown (−7 V)`, `Asymmetric P⁺N`.
- **Main Viewport:** P-region (`h⁺`) | Dynamic Depletion Region (uncovered fixed `⊖` and `⊕` ions, animated internal $\mathbf{E}_{\text{int}}$ arrows) | N-region (`e⁻`) with Anode/Cathode pads. Shows depletion collapsing in forward conduction, widening asymmetrically ($N_A x_p = N_D x_n$) in reverse bias, and bursting into avalanche streams at $-V_{BR}$.
- **Controls:**
  - **01 Bias Voltage:** **Applied voltage ($V_a$: `−8.0 V` to `+1.4 V`)** with `0 V` / `+0.8 V` shortcuts and **Material (`Si`, `Ge`, `GaAs`)**.
  - **02 Junction Doping:** **P-side acceptors ($N_A$)** and **N-side donors ($N_D$)** (`10¹⁴ – 10¹⁸ cm⁻³`).
  - **03 Thermal & Breakdown:** **Temperature (`200–480 K`)**, **Breakdown Voltage ($V_{BR}$: `2.5–10 V`)**, and **Series Resistance ($R_s$: `2–50 Ω`)**.
- **Dual Live Plots:** **Spatial Energy Band Bending** ($E_c(x), E_v(x), E_{Fp}, E_{Fn}$ showing $q(V_{bi} - V_a)$) and **Live I–V Characteristic Curve** with glowing real-time operating-point dot.

### Mode 3: BJT Transistor (`⏣ BJT Transistor`)
- **Polarity Toggle:** **NPN (`n⁺-p-n`, primary default)** and **PNP (`p⁺-n-p`)** switcher updating regions, majority carrier streams, signed terminal voltages, and plot axes.
- **Presets:** `Active (Amplifier)`, `Cutoff (OFF)`, `Saturation (Switch)`, `Thin Base (High β)`, `Early Effect (11 V)`, `Reverse-Active`.
- **Main Viewport:** Three-region `Emitter | Thin Base | Collector` cross-section with metallic `E`, `C`, and bottom `B` terminals, dual dynamic depletion zones (`EBJ` and `CBJ` showing Early-effect base narrowing $W_{B,\text{eff}}$), high-speed emitter-to-collector majority carrier sweep, base-supplied recombination flashes, and live $I_E = I_B + I_C$ terminal readouts.
- **Controls:**
  - **01 Polarity & Bias:** `NPN`/`PNP` toggle, **$V_{BE}$ / $V_{EB}$ (`−1.0 V` to `+0.95 V`)**, and **$V_{CE}$ / $V_{EC}$ (`−1.5 V` to `+12.0 V`)**.
  - **02 Geometry & Doping:** **Base width ($W_B$: `0.25–2.60 µm`)**, **Emitter doping ($N_E$)**, and **Base doping ($N_B$)** directly modulating forward current gain $\beta_F$.
  - **03 Gain, Early & Heat:** **Nominal gain ($\beta_0$: `20–300`)**, **Early voltage ($V_A$: `25–200 V`)**, and **Temperature (`220–420 K`)**.
- **Dual Live Plots:** **Output Characteristics ($I_C$ vs $V_{CE}$ / $|V_{EC}|$)** (5-curve family with Saturation shading, Early slope, and glowing Q-point) and **E–B–C Energy Band Profile**.

### Live KPIs & Physics Reference
- **4-Card Live Physical Readouts:** Dynamically adapts to show the 4 most important quantities of the active mode (e.g., $n, p, \sigma, I$; $I_D, W, V_{\text{bar}}/E_{\max}, C_j$; or $I_C, I_B, I_E, \beta$).
- **Physics Reference & Detailed Measurements (expandable):** Secondary calculated quantities, governing equations, plus **Reduced motion** and **High contrast** accessibility toggles.

---

## 8. Circuits Lab (`dc-circuit.html`)

Build custom DC and AC circuits on a blank canvas, wire components together, run live simulations, and inspect voltage, current, and power.

### Top Bar
- **← Electricsim:** Returns to the main Electricsim Hub page.
- **Undo (`Ctrl+Z`) / Redo (`Ctrl+Shift+Z`):** Steps backward or forward through your edits.
- **Clear:** Clears the entire circuit canvas.

### Circuit Tools (Component Palette)
- **↖ Move / edit:** Select, drag, and edit components or wires.
- **▱ Resistor:** Places a resistor.
- **⊗ Lamp:** Places a light bulb that glows based on power.
- **⊣⊢ Capacitor:** Places a capacitor that charges and discharges over time.
- **⌇ Inductor:** Places an inductor (coil) that stores magnetic energy and opposes sudden changes in current.
- **＋− Battery:** Places a DC voltage source.
- **⊙→ Current:** Places a DC constant-current source.
- **∿ AC Source:** Places an alternating-current (sine wave) voltage source (default `0.5 Hz`: 1 second forward, 1 second backward).
- **▷| Diode:** Places a diode that conducts current in one direction.
- **▷|↗ LED:** Places a light-emitting diode that glows when forward-biased and warns if current exceeds safe limits.
- **▷⋕ Zener:** Places a Zener diode that regulates voltage in reverse breakdown.
- **‖ Transformer:** Places a step-up / step-down AC transformer.
- **╱ Switch:** Places a toggleable switch to open or close a path.
- **└─ Wire:** Click terminal dots or junctions to draw connecting wires.
- **⏚ Ground:** Places a `0 V` ground reference point.
- **✥ Pan:** Drag anywhere on the canvas to move the view.

### Placement Options & Navigation Bar
- **Snap to grid (checkbox):** Snaps components and wires to grid points when placed or moved (hold **Shift** while dragging to temporarily toggle).
- **Keep placing (checkbox):** Keeps the selected component tool active after you place one part, so you can place several in a row without re-clicking the tool.
- **Rotate next (button):** Appears while a placement tool is active; rotates the orientation of the next component before you place it (shortcut: `R`).
- **Examples (dropdown):** Loads ready-made circuits (such as *Ohm's law & switch*, *Series · voltage divider*, *Parallel · current split*, *Wheatstone bridge*, *RC charge & discharge*, *RL · inductor ramp & flyback diode*, *RLC · underdamped resonant ringing*, *Zener 5.1V regulator & LED load*, *Half-wave* & *Full-wave bridge rectifiers*, *Full-wave bridge + filter capacitor (ripple)*, and *AC transformer*).
- **Select (dropdown):** Lets you pick any component, wire, or node by name (useful for keyboard navigation).
- **Use selected endpoint (button):** Connects a wire from the selected terminal when wiring via keyboard/selection.
- **`−` / `+` / `Fit view`:** Zooms out, zooms in, or centers and fits the whole circuit on screen.

### Selected Object Inspector (appears when you click a part or node)
- **Value & Unit + Apply:** Change a component's resistance, capacitance, inductance, voltage, or current and click **Apply**.
- **Frequency (Hz) & Phase (°):** *(AC Source only)* Sets the AC frequency and starting phase angle.
- **Turns ratio (Np : Ns) + Apply turns ratio:** *(Transformer only)* Sets primary and secondary coil turns.
- **Close switch / Open switch:** *(Switch only)* Opens or closes the switch (works even while the simulation is running).
- **Duplicate / Rotate / Delete / Done:** Copies, rotates, deletes the selected item, or closes the inspector.

### Bottom Simulation & Flow Controls
- **▶ Run / Pause:** Starts or pauses the time-based simulation (needed to watch capacitors charge/discharge, inductors ramp, and AC signals oscillate).
- **Step 0.01 s:** Advances the simulation by a single `0.01 s` step while paused.
- **Reset time:** Resets the simulation clock back to `0 s`.
- **Time (dropdown):** Changes simulation playback speed (`0.01×` up to `100×`).
- **Flow markers (checkbox):** Shows or hides moving dots representing conventional current flow.
- **Current scale (dropdown):** Sets the visual speed reference for flow markers. Starts automatically at **`1 µA`**, with options for **Auto · fixed at Run** and fixed scales from `1 µA` to `10 A`.
- **Virtual Dual-Channel Oscilloscope & Live Measurements (expandable):** Displays real-time **CH1 V(t)** voltage and **CH2 I(t)** current waveforms on a responsive dual-channel grid (including hover cursor crosshair readout):
  - **Probe target (dropdown):** Automatically probes the parallel load / selected component, or lets you pick a specific component.
  - **Time/div (dropdown):** Chooses *Auto* or fixed horizontal timebases from `1 ms/div` to `1 s/div`.
  - **AC / ΔV Zoom (button):** Zooms CH1 vertically onto the peak-to-peak AC or ripple swing so small voltage fluctuations are easy to inspect.
  - **Invert (button):** Swaps probe polarity (`A+ / B−` ↔ `B+ / A−`).
  - **Clear (button):** Clears the oscilloscope trace history.
  - **Fixed-Size Telemetry Boxes (`CH1 V(t)`, `Vrms`, `Vdc`, `Vpp`, `Freq`, `CH2 I(t)`, `Energy`):** Aligned in a fixed-column grid (`tabular-nums`) so reading boxes stay steady in size and position during live simulation (7 tracks on desktop, 4-column tablet grid, 2-column mobile grid with full-width bottom Energy box).
- **Measurements and keyboard help (expandable):** Shows a full table of **Voltage**, **Current**, and **Power** for every component, plus keyboard shortcuts.

---

## 9. Logic Lab (`logic.html`)

Build clean 1-bit schematic digital logic circuits with IEEE gates, MSI circuits, standalone switches, clocks, flip-flops, 4-bit shift registers & counters, exact 1–6 variable Karnaugh maps, Quine-McCluskey + Petrick minimization, universal NAND/NOR synthesis, and a live HiDPI Chronogram waveform viewer. (On mobile screens `≤ 980px`, the component palette becomes a compact 2-row horizontal swipe strip above the canvas.)

### Top Bar
- **← Electricsim:** Returns to the main Electricsim Hub page.
- **Examples (dropdown):** Loads curated combinational and sequential logic presets (Basic AND/OR, Simplification Demo, Half/Full Adder, 2-bit Ripple Adder, 4:1 MUX Router, 1:4 DEMUX, Priority Encoder, SR/D Latches, Flip-Flops, 4-Bit Up/Down Counter, Shift Registers, Universal Shift Register `USR4`, Ring & Johnson Counters).
- **💾 Save (`Ctrl+S`) / 📂 Open / 🖨 B&W Image:** Save/open `.logic.json` files or export textbook Black & White schematic PNGs with embedded reloadable circuit data (drag & drop back onto the canvas anytime).
- **Undo (`Ctrl+Z`) / Redo (`Ctrl+Y`) / Clear:** Reverses edits, restores undone edits, or clears the canvas.
- **🔍 Find (`Ctrl+K`):** Opens OmniSearch to jump straight to any logic component or preset.
- **📈 Chrono:** Opens or closes the live Chronogram timing diagram drawer.
- **☀ Light / 🌙 Dark:** Toggles between dark and light engineering schematic themes.

### Live Boolean Algebra Bar (toggled via `Live Boolean`)
- **Focused output tabs (`Y0`, `Y1`, etc.):** Switch which output's equation, K-Map, and simplification are shown.
- **Interactive Equation Input & Notation (dropdown):** Edit Boolean expressions directly and build circuits from text, or switch between **Engineering** (`A·B + A'`), **Textbook** (`A·B + Ā`), **Symbolic** (`A ∧ B ∨ ¬A`), and **Code** (`A && B || !A`). Hover any term to highlight the matching gate on the schematic.
- **Copy / ⚡ Simplify & Convert / Quick Preview (`Apply Minimal`, `NAND-Only`, `NOR-Only`):** Copy equations or rebuild circuits cleanly in one click.

### Schematic Subbar
- **Live Boolean / Snap to grid / Keep placing / ↻ Rotate next (`R`):** Workspace and placement toggles.
- **Clock Transport (`Pause/Play CLK`, `Step`, `0.5–4 Hz`):** Appears when clocks or 555 timers are present.
- **Simulation Controls (`Sim Step`, `Reset Sim`, `Engine`, `Sim Limit`, `Jitter`):** Switch between auto/event-driven discrete propagation, single-step propagation ticks, configure oscillation detection limits, or enable random gate-delay jitter to break symmetric races.
- **`−` / `+` / `Fit view`:** Zooms out, zooms in, or fits the entire schematic to the screen.

### Component Palette (Left Sidebar / Mobile Swipe Strip)
- **Cursor & Wiring:** **Move / Edit**, **Wire** (click empty space to add orthogonal bend joints), **Pan**.
- **I/O & Constants:**
  - **Input (`A–H`):** Up to **8** clickable `0/1` input variables included in Truth Tables and K-Maps.
  - **Output (`Y0–Y7`):** Up to **8** live output probes.
  - **Switch:** Standalone toggle switch (same housing as an Input with no variable letter, a widened `0/1` box, and a `Switch` label below). Single-click toggles open (`0`) / closed (`1`). **Strictly excluded from Truth Tables, K-Maps, and the `/8` input limit**—ideal for manual control lines like `CLR`, `EN`, or `LOAD` without cluttering analysis tables.
  - **Const 1 / Const 0:** Fixed logic high/low sources.
- **Logic Gates:** Core IEEE distinctive-shape gates: **AND**, **OR**, **NOT**, **NAND**, **NOR**, **XOR**, **XNOR**, **Buffer**.
- **MSI Circuits (all 1-bit individual pins):**
  - **Half Adder (`HA`)**, **Full Adder (`FA`)**
  - **2:1 MUX (`MUX2`)**, **4:1 MUX (`MUX4`)**, **8:1 MUX (`MUX8`)**
  - **1:2 DEMUX (`DEMUX2`)**, **1:4 DEMUX (`DEMUX4`)**, **1:8 DEMUX (`DEMUX8`)**
  - **2:4 Decoder (`DEC24`)**, **3:8 Decoder (`DEC38`)**
  - **4:2 Encoder (`ENC42`)**, **8:3 Encoder (`PRI_ENC83`)**
  - Full-width bottom blocks: **Comparator (`COMP2`)**, **Binary to BCD (`BIN2BCD`)**, and **BCD to 7-Segment Decoder (`BCD2SEG`)**.
- **Clocks, Flip-Flops & 4-Bit Sequential:**
  - **⏱ Clock**, **⏲ 555 Timer (`TIMER555`)**, **SR-Latch**, **D-Latch**, **SR Flip-Flop**, **D Flip-Flop**, **JK Flip-Flop**, **T Flip-Flop**
  - **PIPO Reg 4B (`REG4`)**, **SIPO Shift (`SREG4`)**, **SISO Shift (`SISO4`)**, **PISO Shift (`PISO4`)**, **Universal Shift (`USR4`)**
  - **Up/Dn 4-Bit (`CNT4`)**, **BCD 0–9 (`BCD_CNT`)**, **Ring Counter (`RING4`)**, **Johnson Cnt (`JOHN4`)**
- **Advanced Stuff *(closed by default)*:**
  - **Tri-Buf**, **Tri-Inv**, **Odd Par**, **Even Par**, **PLA Matrix** (with interactive PLA product-term editor)
  - **ADD**, **SUB**, **MUL**, **DIV**, **NEG**, **ABS**, **MIN/MAX**, **SQRT**, **POW**, **SHIFT**, **Bit Find**, **PopCnt**, **CMP**
  - **RAM**, **ROM** (with hex memory editor), **REG**, **SRG**, **2P-RAM**, **CNT**, **RNG**, **RTC**

### Right Inspector (when a gate, switch, or I/O is selected)
- **Component Type / Input Pins (`2–16`):** Swap gate types or scale multi-input gates up to 16 pins.
- **Input Bubbles:** Toggle individual inverted-input bubbles directly on any gate pin.
- **XOR Behavior (`Odd Parity` / `One-Hot`), Output Drive (`0/1`, `Open-Drain 0/Z`, `Open-Source Z/1`), Trigger (`Rising` / `Falling` / `High` / `Low`), Gate Delay (`1–20` ticks).**
- **Symbol (`A–H` / `Y0–Y7`)** for Inputs/Outputs, or **Switch (`0 · Open` ↔ `1 · Closed`)** toggle button.
- **↻ Rotate / Duplicate / Delete / Done.**

### Right Analysis Dock (3 Tabs)
- **Truth Table:** Shows live input/output rows (up to 64 rows for 6 inputs), **Edit (`0/1/-`)** mode with don't-care synthesis (**⚡ Build**), plus **CSV** and **LaTeX** export. Click any row to apply those inputs to the schematic.
- **K-Map:** Exact **1–6 variable** Gray-code Karnaugh map with SVG prime-implicant loop overlays, clickable chips, and **LaTeX** export.
- **Simplify & Convert:** Exact Quine-McCluskey + Petrick minimization comparing **Drawn Schematic**, **Minimal SOP**, and **Minimal POS**, with **⚡ Rebuild Minimal SOP**, **Rebuild Minimal POS**, **Universal NAND-Only**, and **Universal NOR-Only** buttons.

### Live Chronogram Waveform Drawer (`📈 Chrono`)
- Records **Inputs**, **Switches (`SW1…`)**, **Clocks / 555 Timers**, and **Outputs** with crisp HiDPI rendering and automatic live-edge follow.
- **Controls:** **● Recording / ⏸ Paused**, **Every Change / Clock Edge Only**, **Clear**, **Fit** (fit full capture), **Live** (snap back to live edges), **Zoom `−`/`+`**, **WaveDrom JSON**, **CSV**, **PNG**, **Close**.
- **Interactive Navigation:** Click/drag to scrub the primary cursor (`t`), **Shift+Click** to place a reference marker (`t0`) and measure **`Δt`**, scroll wheel to scroll rows/pan, **Ctrl+Wheel** to zoom around the pointer, right/middle-drag to pan time.

### Bottom Metrics Footer
- Shows live counts for **Gates & Blocks**, **Inputs (`/8`)**, **Outputs (`/8`)**, **Logic Depth**, **Est. CMOS transistors**, **Tick**, and live status (**✓ Combinational**, **Sequential**, or **⚠ Oscillating**).

---

## 10. Logic IC Lab (`logic-ic.html`)

A dedicated Proteus-style digital IC bench featuring **113 authentic DIP ICs** (`111` 74xx DIP-14/16/20/24 chips + `CD4017BE` + real RC `NE555P`), datasheet-accurate X-Ray internals, one-click **Open Datasheet** links, and a live HiDPI Chronogram.

### Top Bar & Bench Subbar
- **← Electricsim:** Returns to the main Electricsim Hub page.
- **IC Presets (dropdown):** Ready-to-run digital IC benches (basic gates, Half Adder, 2:1 MUX, 7493 Ripple Counter, 74161 Synchronous Counter w/ Hex Keypad, 74194 Universal Shift Register, NE555 + CD4017 LED Chaser, etc.).
- **💾 Save (`Ctrl+S`) / 📂 Open / 🖨 B&W Image / Undo / Redo / Clear / ☀ Light–Dark Theme.**
- **🔬 X-Ray Internals:** Toggles between translucent datasheet-verified internal diagrams (with live pin routing and disconnected, dimmed `NC` pins) and opaque black DIP packages.
- **⚡ Auto-Power:** Automatically powers VCC (+5V) and GND (0V) on all placed ICs while prototyping.
- **Snap / Keep placing / ↻ Rotate (`R`) / CLK Transport (`Pause/Play`, `Step`, `0.5–4 Hz`) / 📈 Chronogram / Zoom & Fit.**

### Left Proteus Component & 113-IC Palette
- **Instant Search (`Search 111 74xx ICs / tools…`):** Filters by part number (`7400`, `74194`, `4017`, `NE555`) or function (`counter`, `mux`, `shift`, `adder`, `alu`).
- **Digital Bench Instruments & Passives:** **5V Battery**, **+5V VCC**, **GND**, **Toggle Switch**, **Push Button**, **SPDT Switch**, **DIP-4 Bank**, **LOGICSTATE (0/1)**, **Debounced Pulser**, **Hex 0–F Keypad**, **1 Hz Clock**, **Resistors (`100 Ω – 10 kΩ`)**, **Capacitors (`10 nF – 470 µF`)** (for real RC NE555 astable/monostable timing), **Indicator Lamp**, **7-Segment Display**, **8-Bit LED Bar**, **3-LED Signal Tower**, **Piezo Buzzer**, and **Logic Probe**.
- **113 Authentic DIP ICs (DIP-8 / 14 / 16 / 20 / 24):**
  - **Core & Extended Gates:** `7400–7438`, `7451`, `7454`, `7458`, `7464`, `7486`, `74132`, `74266`, `744075`, `747266` (including Schmitt triggers and open-collector wired-AND chips).
  - **Latches, Flip-Flops & Registers:** `7473`, `7474`, `7475`, `7476`, `74107`, `74109`, `74112`, `74173`, `74174`, `74175`, `74259`, `74273`, `74279`, `74373`, `74374`, `74377`, `74670`.
  - **Counters & Timers:** `7490`, `7492`, `7493`, `74160–74163`, `74190–74193`, `74390`, `74393`, `744060`, `CD4017BE`, `NE555P`, plus `74121`/`74123` monostables.
  - **Shift Registers:** `74164`, `74165`, `74166`, `74194`, `74195`, `74299`, `74594`, `74595`, `744094`.
  - **Arithmetic, ALUs, Multiplexers, Decoders, Encoders & Bus Drivers:** `7442–7444`, `7447`, `7448`, `7483`, `7485`, `7487`, `74125`, `74126`, `74138`, `74139`, `74147`, `74148`, `74151`, `74153–74158`, `74181`, `74182`, `74240`, `74241`, `74244`, `74245`, `74251`, `74257`, `74280`, `74283`, `74365`, `74381`, `74541`, `74640`, `74688`.

### Selected IC Inspector & Open Datasheet
- Displays the chip's part number, pin count, description, typical `Icc` & `tpd`, **Live Pin State Monitor** (color-coded `1 (5V)`, `0 (0V)`, `OPEN`, `VCC`, `GND`), power/reverse-polarity status badge, and **`📄 Open Datasheet (<Part>) ↗`** — opens the verified official manufacturer datasheet (TI PDF / archival scan) in a new tab.

### Live Chronogram Drawer (`📈 Chronogram`)
- Automatically tracks bench **Clocks**, **NE555 OUT**, **LOGICSTATE**, **Switches**, **Push Buttons**, **Pulsers**, **DIP-4**, **Hex Keypads**, **Logic Probes**, **Lamps**, **7-Segment Displays**, and **8-Bit LED Bars**.
- Features **● Record / ⏸ Pause**, **Clear**, **Fit**, **Live**, **Zoom ±**, **WaveDrom JSON**, **CSV**, **PNG**, click cursor, **Shift+Click Δt measurement**, vertical row scrolling, and Ctrl+Wheel zoom.

---

## 11. Electronics Lab (`electronics.html`)

Build realistic 2D hardware prototypes on solderless breadboards or free-form workbenches with unified analog + digital MNA physics, real Backward-Euler RC/RL transients, authentic component overload/corruption warnings, **112 74xx/4017 DIP ICs + analog/power/driver ICs**, one-click **Open Datasheet** links, realistic 3D-molded IC packages with datasheet-accurate MSI X-Ray internals, and 3-mode drag-and-drop save/export.

### Top Bar
- **← Electricsim:** Returns to the main Electricsim Hub page.
- **Presets (dropdown):** Grouped into **⚡ 2D Hardware & Breadboard Demos** (Breadboard Button+LED, Wire-Free Demo, NE555 Astable Blinker, 9V→5V Regulated Supply, L293D H-Bridge Motor Reverser, DC Motor Speed Control, NPN 2N2222 Driver, etc.) and **🔲 74xx Digital IC Presets**.
- **✨ Tidy Wires / 💾 Save (`Ctrl+S`) / 📷 Bench PNG / 📐 Schematic PNG / 📂 Open / Undo / Redo / Clear.**

### Bench Options Subbar
- **🔬 X-Ray IC Internals:** Toggles between translucent internal datasheet gate/MSI views (showing `Pin#·Label`, dimmed disconnected `NC` pins, and live internal micro-traces) and realistic matte-epoxy DIP packages.
- **⚡ Auto-Power / 〰 Flow / 🔊 Sound / Snap / Keep placing / Wire Color Swatches (`Auto` + 8 PVC colors) / Zoom & Fit.**

### Component & IC Palette (Left Sidebar / Mobile Swipe Strip)
- **Cursor & Wiring:** **Move / Edit**, **Wire**, **Pan**.
- **Boards & Power:** **Half Breadboard (30-col)**, **Mini Breadboard (17-col)**, **AA Pack (1–4 cells · 1.5–6.0V)**, **9V Battery**, **CR2032 3V Coin Cell**, **Bench PSU (`0–12V`)**, **L7805CV (+5V Regulator)**, **LD33V (+3.3V LDO Regulator)**, **Glass Fuse**.
- **Passives, Diodes & Sensors:** **Variable 4-Band Resistor (`1 Ω – 10 MΩ`)**, **Potentiometer**, **Ceramic & Electrolytic Capacitors** (with reverse-polarity fault), **Inductor**, **1N4007 Diode**, **5.1V Zener Diode**, **1N5819 Schottky Diode**, **LDR Light Sensor**, **NTC Thermistor**, **TMP36 Temp Sensor**, **HC-SR501 PIR Motion Sensor**, **SW-520D Tilt Switch**.
- **Controls & Switching:** **Push Button**, **SPDT Switch**, **Toggle SW**, **DIP-4 Bank (breadboard & bench)**, **1Hz Clock**, **NPN 2N2222**, **PNP 2N2907**, **NMOS 2N7000**, **PMOS**, **5V SPDT Relay**.
- **Outputs, Motors & Instruments:** **5mm LED**, **RGB LED**, **8-Segment LED Bar Graph**, **Incandescent Bulb**, **DC Motor** (live RPM & CW/CCW), **Coin Vibration Motor**, **SG90 Micro Servo**, **Piezo Buzzer**, **7-Seg Hex Display**, **Digital Multimeter (`V / mA / Ω`)**, **DSO-Mini Oscilloscope**, **Logic Probe**.
- **Analog, Driver & Digital ICs:**
  - **NE555P Timer** (real RC astable/monostable), **LM741 Op-Amp**, **PC817 Optocoupler**, **L293D Dual H-Bridge Motor Driver**
  - **Full 112-Chip 74xx & CD4017 Library** (`7400–747266`, `4017`, DIP-14/16/20/24 straddling the breadboard trough cleanly, `4.0–5.5V` safe window with overvoltage & reverse-polarity protection).

### Floating Inspector & Bottom Bench Footer
- Dynamic component controls (AA cell selector, PSU voltage slider, Resistor Ω + E12 chips, Potentiometer knob, TMP36 °C / LDR / NTC sliders, DC Motor live RPM, Multimeter `V / mA / Ω`, Live 74xx Pin Monitor, Overload/Corruption Diagnostic Banners, and **`📄 Open Datasheet (<Part>) ↗`** for every 74xx/4017 IC plus `NE555P`, `LM741`, `L293D`, `L7805CV`, `LD33V`, `PC817`, and `TMP36`).
- Footer tracks live **74xx ICs**, **Powered**, **Controls**, **LEDs ON**, **Wires**, **Total I (mA)**, **Power (mW)**, **t<sub>pd</sub> (ns)**, and **Bench Health / Fault status**.
