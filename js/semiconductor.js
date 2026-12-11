/* Semiconductor Physics Simulation — High-Speed 3-Mode Conductivity-Style Engine
 * Modes: 1) Doping & Crystal (Bulk)   2) PN Junction Diode   3) BJT Transistor (NPN / PNP)
 */
(() => {
    'use strict';

    const {
        MATERIALS, DIODE_DEFAULTS, BJT_DEFAULTS,
        solve, solveDiode, sampleDiodeIV, solveBJT, sampleBJTOutputCurves,
        density, clamp
    } = window.SemiconductorModel;

    const $ = id => document.getElementById(id);

    // ─── Formatting Helpers ───────────────────────────────────────────────
    const SUP = { '-':'⁻', '0':'⁰', '1':'¹', '2':'²', '3':'³', '4':'⁴', '5':'⁵', '6':'⁶', '7':'⁷', '8':'⁸', '9':'⁹', '.':'·' };
    const sup = txt => String(txt).split('').map(c => SUP[c] || c).join('');

    function sci(val, digits = 2) {
        if (!Number.isFinite(val)) return '∞';
        if (val === 0) return '0';
        const [m, e] = val.toExponential(digits).split('e');
        return `${m} × 10${sup(Number(e))}`;
    }

    function fmtCurrent(val) {
        if (!Number.isFinite(val)) return '—';
        const a = Math.abs(val);
        if (a < 1e-13) return '0 A';
        const s = val < 0 ? '−' : '';
        if (a < 1e-9) return `${s}${(a * 1e12).toFixed(2)} pA`;
        if (a < 1e-6) return `${s}${(a * 1e9).toFixed(2)} nA`;
        if (a < 1e-3) return `${s}${(a * 1e6).toFixed(2)} µA`;
        if (a < 1)    return `${s}${(a * 1e3).toFixed(2)} mA`;
        return `${s}${a.toFixed(2)} A`;
    }

    function fmtVolt(val, digits = 2) {
        return `${val > 0.0005 ? '+' : val < -0.0005 ? '−' : ''}${Math.abs(val).toFixed(digits)} V`;
    }

    function fmtCap(valF) {
        if (!Number.isFinite(valF) || valF <= 0) return '0 F';
        if (valF < 1e-12) return `${(valF * 1e15).toFixed(1)} fF`;
        if (valF < 1e-9)  return `${(valF * 1e12).toFixed(2)} pF`;
        return `${(valF * 1e9).toFixed(2)} nF`;
    }

    function fmtPower(w) {
        const a = Math.abs(w);
        if (a < 1e-9) return '0 W';
        if (a < 1e-6) return `${(a * 1e9).toFixed(1)} nW`;
        if (a < 1e-3) return `${(a * 1e6).toFixed(1)} µW`;
        if (a < 1)    return `${(a * 1e3).toFixed(2)} mW`;
        return `${a.toFixed(2)} W`;
    }

    function fmtField(eVcm) {
        const a = Math.abs(eVcm);
        if (a < 1e3) return `${a.toFixed(0)} V/cm`;
        if (a < 1e6) return `${(a / 1e3).toFixed(1)} kV/cm`;
        return `${(a / 1e6).toFixed(2)} MV/cm`;
    }

    // ─── State ────────────────────────────────────────────────────────────
    const BULK_DEFAULTS = { material: 'si', temperature: 300, dopingMode: 'donor', donor: 41, acceptor: 0, voltage: 0.60, power: true, length: 2, area: 0.25 };

    let activeMode = 'bulk'; // 'bulk' | 'diode' | 'bjt'
    let bulkCfg  = { ...BULK_DEFAULTS };
    let diodeCfg = { ...DIODE_DEFAULTS, bias: 0.0 };
    let bjtCfg   = { ...BJT_DEFAULTS };

    let bulkRes  = solve(bulkCfg);
    let diodeRes = solveDiode(diodeCfg);
    let bjtRes   = solveBJT(bjtCfg);
    let diodeIVCache = null;
    let bjtCurvesCache = null;

    let paused = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let speed = 1.0;
    let simTime = 0;

    // ─── Canvases & HiDPI Sizing ──────────────────────────────────────────
    const simCanvas = $('simCanvas'), simCtx = simCanvas.getContext('2d');
    const plotA = $('plotCanvasA'), plotACtx = plotA.getContext('2d');
    const plotB = $('plotCanvasB'), plotBCtx = plotB.getContext('2d');
    const sizes = new Map();

    function resizeCanvas(el) {
        const rect = el.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return;
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const tw = Math.round(rect.width * dpr);
        const th = Math.round(rect.height * dpr);
        if (el.width !== tw || el.height !== th) {
            el.width = tw;
            el.height = th;
        }
        el.getContext('2d').setTransform(dpr, 0, 0, dpr, 0, 0);
        sizes.set(el, { w: rect.width, h: rect.height });
    }

    const ro = new ResizeObserver(entries => {
        for (const entry of entries) resizeCanvas(entry.target);
        if (sizes.has(simCanvas)) {
            rebuildBulkLattice();
        }
    });
    ro.observe(simCanvas);
    ro.observe(plotA);
    ro.observe(plotB);

    // ─── Cached Glowing Sprites (Conductivity Explorer Style) ─────────────
    const sprites = {};

    function makeRadialSprite(r, stops, stroke = null) {
        const pad = 4;
        const size = Math.ceil((r + pad) * 2);
        const c = document.createElement('canvas');
        c.width = c.height = size;
        const x = c.getContext('2d');
        const mid = size / 2;
        if (stops) {
            const g = x.createRadialGradient(mid - r * 0.25, mid - r * 0.25, r * 0.05, mid, mid, r);
            for (const [off, col] of stops) g.addColorStop(off, col);
            x.fillStyle = g;
            x.beginPath();
            x.arc(mid, mid, r, 0, Math.PI * 2);
            x.fill();
        }
        if (stroke) {
            x.strokeStyle = stroke.color;
            x.lineWidth = stroke.width;
            x.beginPath();
            x.arc(mid, mid, r, 0, Math.PI * 2);
            x.stroke();
        }
        return c;
    }

    function initSprites() {
        // Electron (glowing cyan sphere + halo)
        sprites.eBody = makeRadialSprite(4.2, [[0, '#e8f9ff'], [0.42, '#5ce1ff'], [1, '#1888f0']]);
        sprites.eGlow = makeRadialSprite(14, [[0, 'rgba(61, 217, 255, 0.30)'], [0.55, 'rgba(40, 150, 255, 0.08)'], [1, 'rgba(40, 150, 255, 0)']]);

        // Hole (luminous amber ring + warm halo)
        sprites.hBody = makeRadialSprite(4.8, [[0, 'rgba(246,185,68,0.16)'], [1, 'rgba(246,185,68,0.03)']], { color: '#ffbe47', width: 2.1 });
        sprites.hGlow = makeRadialSprite(14, [[0, 'rgba(246, 185, 68, 0.25)'], [0.55, 'rgba(246, 145, 40, 0.06)'], [1, 'rgba(246, 145, 40, 0)']]);

        // Lattice atoms by material
        sprites.atom = {
            si:   makeRadialSprite(5.2, [[0, '#a3b8d4'], [0.6, '#5c6f89'], [1, 'rgba(45,58,76,0.85)']]),
            ge:   makeRadialSprite(5.4, [[0, '#cbb5ed'], [0.6, '#7a6899'], [1, 'rgba(58,46,78,0.85)']]),
            gaas: makeRadialSprite(5.2, [[0, '#9fe0ca'], [0.6, '#548576'], [1, 'rgba(40,66,58,0.85)']])
        };

        // Fixed ionized dopant cores (P+ and B-)
        sprites.donorIon = makeRadialSprite(6.8, [[0, '#d8c7ff'], [0.55, '#8c6ef0'], [1, 'rgba(92,62,190,0.85)']]);
        sprites.acceptorIon = makeRadialSprite(6.8, [[0, '#ffc4d4'], [0.55, '#e85d84'], [1, 'rgba(170,48,84,0.85)']]);
    }
    initSprites();

    // ─── Shared Canvas Drawing Primitives ─────────────────────────────────
    function drawSprite(ctx, img, x, y, alpha = 1) {
        if (!img) return;
        if (alpha < 0.999) {
            ctx.save();
            ctx.globalAlpha = alpha;
            ctx.drawImage(img, x - img.width / 2, y - img.height / 2);
            ctx.restore();
        } else {
            ctx.drawImage(img, x - img.width / 2, y - img.height / 2);
        }
    }

    function drawTrail(ctx, trail, colorRgb, width = 1.8) {
        if (trail.length < 3) return;
        ctx.beginPath();
        ctx.moveTo(trail[0].x, trail[0].y);
        for (let i = 1; i < trail.length - 1; i++) {
            const mx = (trail[i].x + trail[i + 1].x) * 0.5;
            const my = (trail[i].y + trail[i + 1].y) * 0.5;
            ctx.quadraticCurveTo(trail[i].x, trail[i].y, mx, my);
        }
        const last = trail[trail.length - 1];
        ctx.lineTo(last.x, last.y);
        ctx.strokeStyle = `rgba(${colorRgb}, 0.24)`;
        ctx.lineWidth = width;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.stroke();
    }

    function drawAnimatedFieldArrows(ctx, x1, x2, y, dir, color, label, count = 5) {
        if (dir === 0 || x2 - x1 < 45) return;
        const span = x2 - x1;
        const n = clamp(Math.floor(span / 65), 2, count);
        const step = span / n;
        const dashOffset = (simTime * 36) % 14;
        ctx.save();
        for (let i = 0; i < n; i++) {
            const cx = x1 + step * (i + 0.5);
            const halfLen = Math.min(18, step * 0.34);
            const sx = cx - dir * halfLen;
            const ex = cx + dir * halfLen;
            ctx.setLineDash([4, 3]);
            ctx.lineDashOffset = -dashOffset;
            ctx.strokeStyle = color;
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.moveTo(sx, y);
            ctx.lineTo(ex, y);
            ctx.stroke();
            ctx.setLineDash([]);
            ctx.fillStyle = color;
            ctx.beginPath();
            ctx.moveTo(ex + dir * 3, y);
            ctx.lineTo(ex - dir * 5, y - 3.8);
            ctx.lineTo(ex - dir * 5, y + 3.8);
            ctx.closePath();
            ctx.fill();
        }
        if (label) {
            ctx.fillStyle = color;
            ctx.font = '600 11px Inter, sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(label, (x1 + x2) / 2, y - 13);
        }
        ctx.restore();
    }

    function drawTerminalPad(ctx, x, y, w, h, signText, isPositive, labelText = '') {
        const pulse = Math.sin(simTime * 3.2) * 0.14 + 0.86;
        const rgb = isPositive ? '255, 92, 92' : '56, 178, 255';
        const txtCol = isPositive ? '#ffb0ab' : '#8fd0ff';
        ctx.save();
        ctx.shadowColor = `rgba(${rgb}, 0.35)`;
        ctx.shadowBlur = 12 * pulse;
        ctx.fillStyle = `rgba(${rgb}, ${(0.18 * pulse).toFixed(3)})`;
        ctx.strokeStyle = `rgba(${rgb}, ${(0.58 * pulse).toFixed(3)})`;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.roundRect(x, y, w, h, 5);
        ctx.fill();
        ctx.stroke();
        ctx.restore();

        ctx.fillStyle = txtCol;
        ctx.font = '700 15px Inter, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(signText, x + w / 2, y + h / 2);

        if (labelText) {
            ctx.fillStyle = '#9bb6cc';
            ctx.font = '600 10.5px Inter, sans-serif';
            ctx.fillText(labelText, x + w / 2, y - 11);
        }
    }

    function drawHeatGlow(ctx, box, tempK) {
        const heat = clamp((tempK - 360) / 340, 0, 1);
        if (heat <= 0.01) return;
        ctx.save();
        ctx.globalCompositeOperation = 'screen';
        const cx = box.x + box.w / 2;
        const cy = box.y + box.h / 2;
        const g = ctx.createRadialGradient(cx, cy, 10, cx, cy, Math.max(box.w, box.h) * 0.62);
        g.addColorStop(0, `rgba(255, 115, 40, ${(heat * 0.19).toFixed(3)})`);
        g.addColorStop(0.55, `rgba(255, 65, 25, ${(heat * 0.07).toFixed(3)})`);
        g.addColorStop(1, 'rgba(255, 30, 10, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.roundRect(box.x - 18, box.y - 18, box.w + 36, box.h + 36, 16);
        ctx.fill();
        ctx.restore();
    }

    function drawFlashes(ctx, flashes) {
        for (const f of flashes) {
            const t = f.age / f.life;
            const r = 4 + t * 17;
            ctx.save();
            ctx.strokeStyle = `rgba(${f.rgb}, ${((1 - t) * 0.65).toFixed(3)})`;
            ctx.lineWidth = 1.6 * (1 - t * 0.6);
            ctx.beginPath();
            ctx.arc(f.x, f.y, r, 0, Math.PI * 2);
            ctx.stroke();
            ctx.restore();
        }
    }

    function stepFlashes(flashes, dt) {
        for (let i = flashes.length - 1; i >= 0; i--) {
            flashes[i].age += dt;
            if (flashes[i].age >= flashes[i].life) flashes.splice(i, 1);
        }
    }

    // ═══════════════════════════════════════════════════════════════════════
    // MODE 1: FAST BULK DOPING & CRYSTAL SIMULATION (Conductivity Style)
    // ═══════════════════════════════════════════════════════════════════════
    const bulkState = {
        box: { x: 80, y: 75, w: 500, h: 240 },
        atoms: [],
        electrons: [],
        holes: [],
        flashes: []
    };

    function computeBulkBox() {
        const s = sizes.get(simCanvas) || { w: 720, h: 410 };
        const padX = Math.max(58, s.w * 0.10);
        const padTop = 70;
        const padBot = 62;
        bulkState.box = {
            x: padX,
            y: padTop,
            w: Math.max(200, s.w - padX * 2),
            h: Math.max(160, s.h - padTop - padBot)
        };
    }

    function rebuildBulkLattice() {
        computeBulkBox();
        const b = bulkState.box;
        const spacing = 42;
        const cols = Math.max(5, Math.floor((b.w - 36) / spacing));
        const rows = Math.max(3, Math.floor((b.h - 32) / spacing));
        const ox = b.x + (b.w - (cols - 1) * spacing) / 2;
        const oy = b.y + (b.h - (rows - 1) * spacing) / 2;

        // Determine dopant atom indices deterministically
        const total = rows * cols;
        const donorFrac = bulkCfg.donor > 0 ? clamp(0.05 + (bulkCfg.donor / 61) * 0.24, 0, 0.30) : 0;
        const accFrac   = bulkCfg.acceptor > 0 ? clamp(0.05 + (bulkCfg.acceptor / 61) * 0.24, 0, 0.30) : 0;
        const nDonorSites = Math.round(total * donorFrac);
        const nAccSites   = Math.round(total * accFrac);

        const atoms = [];
        for (let r = 0; r < rows; r++) {
            for (let c = 0; c < cols; c++) {
                const idx = r * cols + c;
                atoms.push({
                    baseX: ox + c * spacing,
                    baseY: oy + r * spacing,
                    x: ox + c * spacing,
                    y: oy + r * spacing,
                    phase: (idx * 2.39996) % (Math.PI * 2),
                    freq: 1.0 + ((idx * 17) % 11) * 0.14,
                    kind: 'host'
                });
            }
        }
        // Scatter dopant sites evenly using golden-ratio stride
        const stride = Math.max(3, Math.floor(total * 0.6180339));
        let cursor = 2;
        for (let i = 0; i < nDonorSites && i < total; i++) {
            while (atoms[cursor % total].kind !== 'host') cursor++;
            atoms[cursor % total].kind = 'donor';
            cursor += stride;
        }
        for (let i = 0; i < nAccSites && i < total; i++) {
            let tries = 0;
            while (atoms[cursor % total].kind !== 'host' && tries++ < total) cursor++;
            if (atoms[cursor % total].kind === 'host') atoms[cursor % total].kind = 'acceptor';
            cursor += stride;
        }
        bulkState.atoms = atoms;
    }

    function spawnBulkCarrier(kind) {
        const b = bulkState.box;
        return {
            kind,
            x: b.x + 12 + Math.random() * (b.w - 24),
            y: b.y + 12 + Math.random() * (b.h - 24),
            vx: (Math.random() - 0.5) * 2.4,
            vy: (Math.random() - 0.5) * 2.4,
            angle: Math.random() * Math.PI * 2,
            scatterTimer: 10 + Math.random() * 35,
            trail: []
        };
    }

    function targetBulkCounts(res) {
        // Map log10(n) & log10(p) smoothly to crisp visual density (0..92 particles)
        const mapCount = conc => {
            if (conc <= 1e4) return 0;
            const logc = Math.log10(conc);
            return Math.round(clamp((logc - 6.5) * 8.2, 1, 90));
        };
        let nCount = mapCount(res.n);
        let pCount = mapCount(res.p);
        // Emphasize majority vs minority contrast clearly when heavily doped
        if (res.n > res.p * 1e4) pCount = Math.min(pCount, 4);
        if (res.p > res.n * 1e4) nCount = Math.min(nCount, 4);
        if (res.T <= 65 && bulkCfg.donor === 0 && bulkCfg.acceptor === 0) {
            nCount = 1; pCount = 1;
        }
        return { nCount, pCount };
    }

    function syncBulkPopulation() {
        const { nCount, pCount } = targetBulkCounts(bulkRes);
        while (bulkState.electrons.length < nCount) bulkState.electrons.push(spawnBulkCarrier('e'));
        while (bulkState.electrons.length > nCount) bulkState.electrons.pop();
        while (bulkState.holes.length < pCount) bulkState.holes.push(spawnBulkCarrier('h'));
        while (bulkState.holes.length > pCount) bulkState.holes.pop();
    }

    function stepBulk(dt) {
        syncBulkPopulation();
        const b = bulkState.box;
        const vibAmp = clamp((bulkCfg.temperature / 300) * 1.65, 0.25, 3.8);
        for (const a of bulkState.atoms) {
            a.x = a.baseX + Math.sin(simTime * a.freq * 4.5 + a.phase) * vibAmp;
            a.y = a.baseY + Math.cos(simTime * a.freq * 3.9 + a.phase * 1.3) * vibAmp;
        }

        const thermalSpeed = clamp(0.7 + (bulkCfg.temperature / 300) * 1.25, 0.35, 3.4);
        const fieldSign = Math.sign(bulkRes.field);
        const fieldNorm = clamp(Math.abs(bulkCfg.voltage) / 2.0, 0, 1);
        const fieldActive = bulkCfg.power && fieldSign !== 0 && fieldNorm > 0.01;
        // Electrons move faster than holes (muN / muP ratio)
        const eDrift = fieldActive ? -fieldSign * (1.2 + Math.pow(fieldNorm, 0.65) * 4.8) : 0;
        const hDrift = fieldActive ?  fieldSign * (0.75 + Math.pow(fieldNorm, 0.65) * 2.8) : 0;
        const scatterMean = Math.max(10, 48 / Math.max(0.5, bulkCfg.temperature / 300));

        const stepList = (list, driftX) => {
            for (const p of list) {
                p.vx += driftX * 0.14;
                p.angle += (Math.random() - 0.5) * 0.28;
                p.vx += Math.cos(p.angle) * thermalSpeed * 0.14;
                p.vy += Math.sin(p.angle) * thermalSpeed * 0.14;

                // Gentle center pull to avoid wall clumping
                const yRel = (p.y - (b.y + b.h / 2)) / (b.h / 2);
                p.vy -= yRel * 0.025;

                p.vx *= 0.94;
                p.vy *= 0.94;

                p.scatterTimer -= dt * 60;
                if (p.scatterTimer <= 0) {
                    p.angle += (Math.random() - 0.5) * Math.PI * 0.85;
                    p.scatterTimer = scatterMean * (0.5 + Math.random());
                }

                // Soft repulsion off nearby vibrating lattice cores
                for (const a of bulkState.atoms) {
                    const dx = p.x - a.x, dy = p.y - a.y;
                    const d2 = dx * dx + dy * dy;
                    if (d2 < 210 && d2 > 0.5) {
                        const d = Math.sqrt(d2);
                        const f = (14.5 - d) * 0.032;
                        p.vx += (dx / d) * f;
                        p.vy += (dy / d) * f;
                    }
                }

                const stepScale = dt * 60;
                p.x += p.vx * stepScale;
                p.y += p.vy * stepScale;

                p.trail.push({ x: p.x, y: p.y });
                if (p.trail.length > 9) p.trail.shift();

                // Contacts wrap smoothly when voltage is applied, bounce otherwise
                if (p.x > b.x + b.w - 4) {
                    if (fieldActive) { p.x = b.x + 6; p.trail = []; }
                    else { p.x = b.x + b.w - 5; p.vx = -Math.abs(p.vx) * 0.7; }
                } else if (p.x < b.x + 4) {
                    if (fieldActive) { p.x = b.x + b.w - 6; p.trail = []; }
                    else { p.x = b.x + 5; p.vx = Math.abs(p.vx) * 0.7; }
                }
                if (p.y < b.y + 8) { p.y = b.y + 8; p.vy = Math.abs(p.vy) * 0.5; }
                if (p.y > b.y + b.h - 8) { p.y = b.y + b.h - 8; p.vy = -Math.abs(p.vy) * 0.5; }
            }
        };

        stepList(bulkState.electrons, eDrift);
        stepList(bulkState.holes, hDrift);

        // Occasional lively thermal generation/recombination glow ripples at high T
        if (bulkCfg.temperature >= 420 && Math.random() < dt * ((bulkCfg.temperature - 380) / 140)) {
            bulkState.flashes.push({
                x: b.x + 25 + Math.random() * (b.w - 50),
                y: b.y + 25 + Math.random() * (b.h - 50),
                rgb: Math.random() < 0.5 ? '61, 217, 255' : '246, 185, 68',
                age: 0, life: 0.48
            });
        }
        stepFlashes(bulkState.flashes, dt);
    }

    function drawBulk(ctx, w, h) {
        const b = bulkState.box;
        const mat = MATERIALS[bulkCfg.material] || MATERIALS.si;

        // 3D Shaded Semiconductor Bar
        ctx.save();
        ctx.shadowColor = 'rgba(0,0,0,0.65)';
        ctx.shadowBlur = 28;
        ctx.shadowOffsetY = 8;
        ctx.beginPath();
        ctx.roundRect(b.x, b.y, b.w, b.h, 11);
        const grad = ctx.createLinearGradient(b.x, b.y, b.x, b.y + b.h);
        grad.addColorStop(0, 'rgba(90, 155, 220, 0.16)');
        grad.addColorStop(0.18, 'rgba(30, 62, 102, 0.10)');
        grad.addColorStop(0.5, 'rgba(12, 22, 38, 0.25)');
        grad.addColorStop(0.88, 'rgba(30, 62, 102, 0.11)');
        grad.addColorStop(1, 'rgba(90, 155, 220, 0.15)');
        ctx.fillStyle = grad;
        ctx.fill();
        ctx.restore();

        ctx.strokeStyle = 'rgba(130, 185, 235, 0.36)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.roundRect(b.x, b.y, b.w, b.h, 11);
        ctx.stroke();

        // Top specular rim
        ctx.strokeStyle = 'rgba(180, 225, 255, 0.22)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(b.x + 12, b.y + 1);
        ctx.lineTo(b.x + b.w - 12, b.y + 1);
        ctx.stroke();

        drawHeatGlow(ctx, b, bulkCfg.temperature);

        // Terminals (Conductivity style)
        const fieldActive = bulkCfg.power && Math.abs(bulkCfg.voltage) > 0.01;
        const rightPos = bulkCfg.voltage < 0; // If V > 0: Left is +, Right is - (E ->)
        const termW = 24, termH = Math.min(b.h * 0.56, 128), termY = b.y + (b.h - termH) / 2;
        if (fieldActive) {
            drawTerminalPad(ctx, b.x - termW - 8, termY, termW, termH, rightPos ? '−' : '+', !rightPos);
            drawTerminalPad(ctx, b.x + b.w + 8, termY, termW, termH, rightPos ? '+' : '−', rightPos);
        } else {
            ctx.fillStyle = 'rgba(120, 145, 175, 0.14)';
            ctx.strokeStyle = 'rgba(120, 145, 175, 0.32)';
            ctx.lineWidth = 1.2;
            ctx.beginPath();
            ctx.roundRect(b.x - termW - 8, termY, termW, termH, 5);
            ctx.roundRect(b.x + b.w + 8, termY, termW, termH, 5);
            ctx.fill(); ctx.stroke();
        }
        // Dashed leads
        ctx.save();
        ctx.setLineDash([5, 4]);
        ctx.strokeStyle = 'rgba(255,255,255,0.14)';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(b.x - termW - 8, b.y + b.h / 2); ctx.lineTo(12, b.y + b.h / 2);
        ctx.moveTo(b.x + b.w + termW + 8, b.y + b.h / 2); ctx.lineTo(w - 12, b.y + b.h / 2);
        ctx.stroke();
        ctx.restore();

        // Clipped interior: Lattice atoms, ionized dopants, carriers, flashes
        ctx.save();
        ctx.beginPath();
        ctx.roundRect(b.x + 1, b.y + 1, b.w - 2, b.h - 2, 10);
        ctx.clip();

        const hostSprite = sprites.atom[mat.id] || sprites.atom.si;
        for (const a of bulkState.atoms) {
            if (a.kind === 'donor') {
                drawSprite(ctx, sprites.donorIon, a.x, a.y);
                ctx.fillStyle = '#ffffff';
                ctx.font = '700 8.5px Inter, sans-serif';
                ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
                ctx.fillText('P⁺', a.x, a.y + 0.5);
            } else if (a.kind === 'acceptor') {
                drawSprite(ctx, sprites.acceptorIon, a.x, a.y);
                ctx.fillStyle = '#ffffff';
                ctx.font = '700 8.5px Inter, sans-serif';
                ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
                ctx.fillText('B⁻', a.x, a.y + 0.5);
            } else {
                drawSprite(ctx, hostSprite, a.x, a.y, 0.72);
            }
        }

        // Holes (amber glowing rings + trails)
        for (const p of bulkState.holes) {
            drawTrail(ctx, p.trail, '246, 185, 68', 1.7);
            drawSprite(ctx, sprites.hGlow, p.x, p.y);
            drawSprite(ctx, sprites.hBody, p.x, p.y);
        }

        // Electrons (cyan glowing spheres + trails)
        for (const p of bulkState.electrons) {
            drawTrail(ctx, p.trail, '61, 217, 255', 1.9);
            drawSprite(ctx, sprites.eGlow, p.x, p.y);
            drawSprite(ctx, sprites.eBody, p.x, p.y);
        }

        drawFlashes(ctx, bulkState.flashes);
        ctx.restore();

        // Top field arrows & bottom drift annotations
        if (fieldActive) {
            const dir = Math.sign(bulkRes.field);
            drawAnimatedFieldArrows(ctx, b.x + 30, b.x + b.w - 30, b.y - 22, dir, 'rgba(255, 206, 72, 0.75)', `Electric Field E ${dir > 0 ? '→' : '←'}  (${fmtField(bulkRes.field)})`, 6);
            ctx.font = '600 11.5px Inter, sans-serif';
            ctx.textAlign = 'center';
            ctx.fillStyle = '#5ce1ff';
            ctx.fillText(`e⁻ drift ${dir > 0 ? '←' : '→'}`, b.x + b.w * 0.27, b.y + b.h + 24);
            ctx.fillStyle = '#f6b944';
            ctx.fillText(`h⁺ drift ${dir > 0 ? '→' : '←'}`, b.x + b.w * 0.73, b.y + b.h + 24);
            ctx.fillStyle = 'rgba(180, 210, 232, 0.75)';
            ctx.fillText(`I = ${fmtCurrent(bulkRes.current)}`, b.x + b.w * 0.5, b.y + b.h + 44);
        } else {
            ctx.fillStyle = 'rgba(165, 196, 220, 0.78)';
            ctx.font = '500 12px Inter, sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText('Zero Applied Field · Random Thermal Motion Only', w / 2, b.y - 22);
            ctx.fillText(`${mat.name} (${mat.symbol}) · T = ${bulkCfg.temperature} K`, w / 2, b.y + b.h + 26);
        }
    }

    // ─── Schematic Circuit Primitives (for Diode & Vertical BJT Loops) ────
    function drawSchematicWire(ctx, pts, color, flowSpeed = 0, pulseColor = null) {
        if (pts.length < 2) return;
        ctx.save();
        ctx.strokeStyle = color;
        ctx.lineWidth = 2;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
        ctx.stroke();

        // Animated glowing current pulses along polyline when conducting
        if (Math.abs(flowSpeed) > 0.01) {
            const segs = [];
            let totalLen = 0;
            for (let i = 0; i < pts.length - 1; i++) {
                const dx = pts[i + 1].x - pts[i].x;
                const dy = pts[i + 1].y - pts[i].y;
                const len = Math.hypot(dx, dy);
                if (len > 0.5) {
                    segs.push({ a: pts[i], dx, dy, len, start: totalLen });
                    totalLen += len;
                }
            }
            if (totalLen > 12) {
                const spacing = 44;
                const count = Math.max(2, Math.floor(totalLen / spacing));
                const speedPx = flowSpeed * 68;
                const pCol = pulseColor || color;
                for (let k = 0; k < count; k++) {
                    let d = ((k / count) * totalLen + simTime * speedPx) % totalLen;
                    if (d < 0) d += totalLen;
                    for (const s of segs) {
                        if (d >= s.start && d <= s.start + s.len) {
                            const u = (d - s.start) / s.len;
                            const px = s.a.x + s.dx * u;
                            const py = s.a.y + s.dy * u;
                            const ang = Math.atan2(s.dy, s.dx) + (flowSpeed < 0 ? Math.PI : 0);
                            ctx.fillStyle = pCol;
                            ctx.shadowColor = pCol;
                            ctx.shadowBlur = 7;
                            ctx.beginPath();
                            ctx.moveTo(px + Math.cos(ang) * 4.5, py + Math.sin(ang) * 4.5);
                            ctx.lineTo(px + Math.cos(ang + 2.4) * 4, py + Math.sin(ang + 2.4) * 4);
                            ctx.lineTo(px + Math.cos(ang - 2.4) * 4, py + Math.sin(ang - 2.4) * 4);
                            ctx.closePath();
                            ctx.fill();
                            break;
                        }
                    }
                }
            }
        }
        ctx.restore();
    }

    // Draws an IEEE DC Voltage Source (battery plates) centered at (cx, cy)
    // orientation: 'horizontal' (lead left/right) or 'vertical' (lead top/bottom)
    // positiveFirst: true => '+' plate on left (horiz) or top (vert); false => '+' on right / bottom
    function drawSchematicBattery(ctx, cx, cy, orientation, positiveFirst, label, valText, labelSide = 'bottom') {
        ctx.save();
        const gap = 8;
        const longHalf = 14;
        const shortHalf = 7.5;

        // Subtle dark backing pill so wire does not show behind plates
        ctx.fillStyle = '#060a12';
        if (orientation === 'horizontal') ctx.fillRect(cx - gap - 2, cy - longHalf - 2, gap * 2 + 4, longHalf * 2 + 4);
        else ctx.fillRect(cx - longHalf - 2, cy - gap - 2, longHalf * 2 + 4, gap * 2 + 4);

        const posOffset = positiveFirst ? -gap : gap;
        const negOffset = positiveFirst ? gap : -gap;

        // Positive (long thin) plate
        ctx.strokeStyle = '#ff8c8c';
        ctx.lineWidth = 2.2;
        ctx.lineCap = 'round';
        ctx.beginPath();
        if (orientation === 'horizontal') {
            ctx.moveTo(cx + posOffset, cy - longHalf);
            ctx.lineTo(cx + posOffset, cy + longHalf);
        } else {
            ctx.moveTo(cx - longHalf, cy + posOffset);
            ctx.lineTo(cx + longHalf, cy + posOffset);
        }
        ctx.stroke();

        // Negative (short thick) plate
        ctx.strokeStyle = '#6ec8ff';
        ctx.lineWidth = 3.8;
        ctx.beginPath();
        if (orientation === 'horizontal') {
            ctx.moveTo(cx + negOffset, cy - shortHalf);
            ctx.lineTo(cx + negOffset, cy + shortHalf);
        } else {
            ctx.moveTo(cx - shortHalf, cy + negOffset);
            ctx.lineTo(cx + shortHalf, cy + negOffset);
        }
        ctx.stroke();

        // Polarity + / - glyphs
        ctx.font = '700 10.5px Inter, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        if (orientation === 'horizontal') {
            ctx.fillStyle = '#ffa3a3';
            ctx.fillText('+', cx + posOffset + (positiveFirst ? -9 : 9), cy - 11);
            ctx.fillStyle = '#8ad4ff';
            ctx.fillText('−', cx + negOffset + (positiveFirst ? 9 : -9), cy - 11);
        } else {
            ctx.fillStyle = '#ffa3a3';
            ctx.fillText('+', cx + 17, cy + posOffset + (positiveFirst ? -3 : 3));
            ctx.fillStyle = '#8ad4ff';
            ctx.fillText('−', cx + 17, cy + negOffset + (positiveFirst ? 3 : -3));
        }

        // Label & Voltage Readout
        ctx.font = '700 10.5px Inter, sans-serif';
        if (labelSide === 'bottom') {
            ctx.textAlign = 'center';
            ctx.fillStyle = '#d8eafc';
            ctx.fillText(`${label} = ${valText}`, cx, cy + longHalf + 14);
        } else if (labelSide === 'left') {
            ctx.textAlign = 'right';
            ctx.fillStyle = '#9db8d2';
            ctx.fillText(label, cx - longHalf - 6, cy - 6);
            ctx.fillStyle = '#e8f5ff';
            ctx.fillText(valText, cx - longHalf - 6, cy + 8);
        } else if (labelSide === 'right') {
            ctx.textAlign = 'left';
            ctx.fillStyle = '#9db8d2';
            ctx.fillText(label, cx + longHalf + 14, cy - 6);
            ctx.fillStyle = '#e8f5ff';
            ctx.fillText(valText, cx + longHalf + 14, cy + 8);
        }
        ctx.restore();
    }

    function drawSchematicResistor(ctx, cx, cy, orientation, label, labelSide = 'bottom') {
        ctx.save();
        const halfLen = 19;
        const amp = 5.5;
        const peaks = 5;

        ctx.fillStyle = '#060a12';
        if (orientation === 'horizontal') ctx.fillRect(cx - halfLen, cy - amp - 2, halfLen * 2, (amp + 2) * 2);
        else ctx.fillRect(cx - amp - 2, cy - halfLen, (amp + 2) * 2, halfLen * 2);

        ctx.strokeStyle = '#c4d6ea';
        ctx.lineWidth = 1.9;
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        ctx.beginPath();
        if (orientation === 'horizontal') {
            ctx.moveTo(cx - halfLen, cy);
            const seg = (halfLen * 2) / (peaks + 1);
            for (let i = 1; i <= peaks; i++) {
                ctx.lineTo(cx - halfLen + i * seg - seg * 0.5, cy + (i % 2 ? -amp : amp));
            }
            ctx.lineTo(cx + halfLen, cy);
        } else {
            ctx.moveTo(cx, cy - halfLen);
            const seg = (halfLen * 2) / (peaks + 1);
            for (let i = 1; i <= peaks; i++) {
                ctx.lineTo(cx + (i % 2 ? -amp : amp), cy - halfLen + i * seg - seg * 0.5);
            }
            ctx.lineTo(cx, cy + halfLen);
        }
        ctx.stroke();

        ctx.font = '600 10px Inter, sans-serif';
        ctx.fillStyle = '#a8c2da';
        ctx.textBaseline = 'middle';
        if (labelSide === 'bottom') {
            ctx.textAlign = 'center';
            ctx.fillText(label, cx, cy + amp + 13);
        } else if (labelSide === 'top') {
            ctx.textAlign = 'center';
            ctx.fillText(label, cx, cy - amp - 11);
        } else if (labelSide === 'right') {
            ctx.textAlign = 'left';
            ctx.fillText(label, cx + amp + 8, cy);
        } else if (labelSide === 'left') {
            ctx.textAlign = 'right';
            ctx.fillText(label, cx - amp - 8, cy);
        }
        ctx.restore();
    }

    function drawGroundSymbol(ctx, cx, cy) {
        ctx.save();
        ctx.strokeStyle = 'rgba(155, 182, 210, 0.78)';
        ctx.lineWidth = 1.8;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(cx, cy); ctx.lineTo(cx, cy + 9);
        ctx.moveTo(cx - 10, cy + 9); ctx.lineTo(cx + 10, cy + 9);
        ctx.moveTo(cx - 6.5, cy + 13.5); ctx.lineTo(cx + 6.5, cy + 13.5);
        ctx.moveTo(cx - 3, cy + 18); ctx.lineTo(cx + 3, cy + 18);
        ctx.stroke();
        ctx.restore();
    }

    function drawVerticalFieldArrows(ctx, x1, x2, y1, y2, dirY, color, count = 3) {
        if (dirY === 0 || y2 - y1 < 18 || x2 - x1 < 40) return;
        const spanX = x2 - x1;
        const n = clamp(Math.floor(spanX / 68), 2, count);
        const stepX = spanX / n;
        const cy = (y1 + y2) / 2;
        const halfLen = clamp((y2 - y1) * 0.34, 6, 16);
        const dashOffset = (simTime * 34) % 14;
        ctx.save();
        for (let i = 0; i < n; i++) {
            const ax = x1 + stepX * (i + 0.5);
            const sy = cy - dirY * halfLen;
            const ey = cy + dirY * halfLen;
            ctx.setLineDash([4, 3]);
            ctx.lineDashOffset = -dashOffset;
            ctx.strokeStyle = color;
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.moveTo(ax, sy); ctx.lineTo(ax, ey);
            ctx.stroke();
            ctx.setLineDash([]);
            ctx.fillStyle = color;
            ctx.beginPath();
            ctx.moveTo(ax, ey + dirY * 3);
            ctx.lineTo(ax - 3.6, ey - dirY * 4.5);
            ctx.lineTo(ax + 3.6, ey - dirY * 4.5);
            ctx.closePath();
            ctx.fill();
        }
        ctx.restore();
    }

    // ═══════════════════════════════════════════════════════════════════════
    // MODE 2: PN JUNCTION DIODE SIMULATION (Enlarged Junction + Bias Circuit)
    // ═══════════════════════════════════════════════════════════════════════
    const diodeState = {
        box: { x: 80, y: 66, w: 500, h: 215 },
        jx: 330,
        depL: 280,
        depR: 380,
        holes: [],
        electrons: [],
        flashes: []
    };

    function computeDiodeGeometry() {
        const s = sizes.get(simCanvas) || { w: 720, h: 465 };
        const padX = Math.max(82, s.w * 0.14);
        const padTop = 66;
        const padBot = 165; // Room below for the connected V_a + R_s external circuit loop
        const box = {
            x: padX,
            y: padTop,
            w: Math.max(220, s.w - padX * 2),
            h: clamp(s.h - padTop - padBot, 155, 240)
        };
        diodeState.box = box;
        const jx = box.x + box.w * 0.5;
        diodeState.jx = jx;

        const wVisTotal = clamp(14 + Math.pow(diodeRes.wUm / 0.45, 0.72) * 84, 14, box.w * 0.58);
        const sumD = diodeRes.na + diodeRes.nd;
        const pShareRaw = diodeRes.nd / sumD;
        const pShare = clamp(0.14 + 0.72 * Math.pow(pShareRaw, 0.42) / (Math.pow(pShareRaw, 0.42) + Math.pow(1 - pShareRaw, 0.42)), 0.12, 0.88);
        const xpPx = wVisTotal * pShare;
        const xnPx = wVisTotal * (1 - pShare);

        diodeState.depL = clamp(jx - xpPx, box.x + 28, jx - 5);
        diodeState.depR = clamp(jx + xnPx, jx + 5, box.x + box.w - 28);
    }

    function initDiodeCarriers() {
        computeDiodeGeometry();
        const b = diodeState.box;
        diodeState.holes = [];
        diodeState.electrons = [];
        for (let i = 0; i < 44; i++) {
            diodeState.holes.push({
                x: b.x + 12 + Math.random() * Math.max(18, diodeState.depL - b.x - 16),
                y: b.y + 14 + Math.random() * (b.h - 28),
                vx: (Math.random() - 0.5) * 2,
                vy: (Math.random() - 0.5) * 2,
                angle: Math.random() * Math.PI * 2,
                trail: []
            });
        }
        for (let i = 0; i < 44; i++) {
            diodeState.electrons.push({
                x: diodeState.depR + 6 + Math.random() * Math.max(18, b.x + b.w - diodeState.depR - 16),
                y: b.y + 14 + Math.random() * (b.h - 28),
                vx: (Math.random() - 0.5) * 2,
                vy: (Math.random() - 0.5) * 2,
                angle: Math.random() * Math.PI * 2,
                trail: []
            });
        }
    }

    function stepDiode(dt) {
        computeDiodeGeometry();
        if (diodeState.holes.length === 0) initDiodeCarriers();
        const b = diodeState.box;
        const depL = diodeState.depL;
        const depR = diodeState.depR;
        const r = diodeRes;
        const stepScale = dt * 60;

        const fwdFlow = r.va > 0 ? clamp(Math.log10(1 + Math.max(0, r.current) / 2e-5) / 3.8, 0, 1) : 0;
        const brkFlow = r.inBreakdown ? clamp(Math.log10(1 + Math.abs(r.current) / 5e-4) / 2.8, 0.25, 1) : 0;
        const revPull = r.va < -0.05 && !r.inBreakdown ? clamp(-r.va / 4, 0.15, 1) : 0;
        const thermal = clamp(0.85 + (r.T / 300) * 0.9, 0.6, 2.2);

        for (const h of diodeState.holes) {
            h.angle += (Math.random() - 0.5) * 0.34;
            h.vx += Math.cos(h.angle) * thermal * 0.16;
            h.vy += Math.sin(h.angle) * thermal * 0.16;

            if (fwdFlow > 0.08) h.vx += (0.28 + fwdFlow * 0.85);
            else if (brkFlow > 0) h.vx -= (h.x > depL - 10 ? 0.65 + brkFlow * 1.1 : 0.18 * brkFlow);
            else if (revPull > 0) h.vx -= (h.x > depL - 6 ? 0.65 : revPull * 0.14);
            else if (h.x > depL - 4) h.vx -= 0.55;

            h.vx *= 0.92; h.vy *= 0.92;
            h.x += h.vx * stepScale; h.y += h.vy * stepScale;

            if (fwdFlow <= 0.12 && !r.inBreakdown && h.x > depL - 5) {
                h.x = depL - 5; h.vx = -Math.abs(h.vx) * 0.7 - 0.3;
            }
            if (fwdFlow > 0.12 && h.x > depR + 12) {
                if (h.x > b.x + b.w - 14 || Math.random() < dt * (1.4 + fwdFlow * 2.4)) {
                    diodeState.flashes.push({ x: h.x, y: h.y, rgb: '246, 185, 68', age: 0, life: 0.42 });
                    h.x = b.x + 8 + Math.random() * 14;
                    h.y = b.y + 14 + Math.random() * (b.h - 28);
                    h.vx = 1.2 + fwdFlow * 2.5;
                    h.trail = [];
                }
            }
            if (brkFlow > 0 && h.x < b.x + 8) {
                h.x = depL + Math.random() * (depR - depL);
                h.y = b.y + 16 + Math.random() * (b.h - 32);
                h.vx = -(2.0 + brkFlow * 3.5);
                h.trail = [];
                diodeState.flashes.push({ x: h.x, y: h.y, rgb: '255, 107, 139', age: 0, life: 0.35 });
            }
            if (h.x < b.x + 7) { h.x = b.x + 7; h.vx = Math.abs(h.vx) * 0.6; }
            if (h.x > b.x + b.w - 7) { h.x = b.x + 8; h.trail = []; }
            if (h.y < b.y + 9) { h.y = b.y + 9; h.vy = Math.abs(h.vy) * 0.5; }
            if (h.y > b.y + b.h - 9) { h.y = b.y + b.h - 9; h.vy = -Math.abs(h.vy) * 0.5; }

            h.trail.push({ x: h.x, y: h.y });
            if (h.trail.length > 8) h.trail.shift();
        }

        for (const e of diodeState.electrons) {
            e.angle += (Math.random() - 0.5) * 0.34;
            e.vx += Math.cos(e.angle) * thermal * 0.18;
            e.vy += Math.sin(e.angle) * thermal * 0.18;

            if (fwdFlow > 0.08) e.vx -= (0.35 + fwdFlow * 1.15);
            else if (brkFlow > 0) e.vx += (e.x < depR + 10 ? 0.85 + brkFlow * 1.3 : 0.25 * brkFlow);
            else if (revPull > 0) e.vx += (e.x < depR + 6 ? 0.65 : revPull * 0.16);
            else if (e.x < depR + 4) e.vx += 0.55;

            e.vx *= 0.92; e.vy *= 0.92;
            e.x += e.vx * stepScale; e.y += e.vy * stepScale;

            if (fwdFlow <= 0.12 && !r.inBreakdown && e.x < depR + 5) {
                e.x = depR + 5; e.vx = Math.abs(e.vx) * 0.7 + 0.3;
            }
            if (fwdFlow > 0.12 && e.x < depL - 12) {
                if (e.x < b.x + 14 || Math.random() < dt * (1.6 + fwdFlow * 2.6)) {
                    diodeState.flashes.push({ x: e.x, y: e.y, rgb: '61, 217, 255', age: 0, life: 0.42 });
                    e.x = b.x + b.w - 8 - Math.random() * 14;
                    e.y = b.y + 14 + Math.random() * (b.h - 28);
                    e.vx = -(1.5 + fwdFlow * 3.0);
                    e.trail = [];
                }
            }
            if (brkFlow > 0 && e.x > b.x + b.w - 8) {
                e.x = depL + Math.random() * (depR - depL);
                e.y = b.y + 16 + Math.random() * (b.h - 32);
                e.vx = 2.4 + brkFlow * 4.0;
                e.trail = [];
            }
            if (e.x > b.x + b.w - 7) { e.x = b.x + b.w - 7; e.vx = -Math.abs(e.vx) * 0.6; }
            if (e.x < b.x + 7) { e.x = b.x + b.w - 8; e.trail = []; }
            if (e.y < b.y + 9) { e.y = b.y + 9; e.vy = Math.abs(e.vy) * 0.5; }
            if (e.y > b.y + b.h - 9) { e.y = b.y + b.h - 9; e.vy = -Math.abs(e.vy) * 0.5; }

            e.trail.push({ x: e.x, y: e.y });
            if (e.trail.length > 9) e.trail.shift();
        }
        stepFlashes(diodeState.flashes, dt);
    }

    function drawDiode(ctx, w, h) {
        const b = diodeState.box;
        const jx = diodeState.jx;
        const depL = diodeState.depL;
        const depR = diodeState.depR;
        const r = diodeRes;

        // ── Connected External Bias Circuit Loop (Anode -> Battery Va -> Resistor Rs -> Cathode) ──
        const termW = 24, termH = Math.min(b.h * 0.54, 114), termY = b.y + (b.h - termH) / 2;
        const midY = b.y + b.h / 2;
        const leftX = b.x - termW - 28;
        const rightX = b.x + b.w + termW + 28;
        const loopY = Math.min(h - 54, b.y + b.h + 88);
        const batX = b.x + b.w * 0.30;
        const resX = b.x + b.w * 0.72;

        const isFwd = r.va > 0.015;
        const isRev = r.va < -0.015;
        const fwdSpeed = r.regimeKey === 'forward' ? clamp(0.45 + Math.log10(1 + r.current / 1e-3) * 0.45, 0.45, 1.45) : 0;
        const brkSpeed = r.inBreakdown ? -clamp(0.6 + Math.log10(1 + Math.abs(r.current) / 1e-3) * 0.45, 0.6, 1.55) : 0;
        const loopFlow = fwdSpeed || brkSpeed;
        const wireCol = r.inBreakdown ? 'rgba(255, 107, 139, 0.62)' : r.regimeKey === 'forward' ? 'rgba(55, 224, 161, 0.56)' : 'rgba(145, 172, 200, 0.40)';
        const pulseCol = r.inBreakdown ? '#ff7092' : '#37e0a1';

        // Left branch: Battery(+) -> Left Rail -> Anode (forward current enters Anode)
        drawSchematicWire(ctx, [
            { x: batX - 10, y: loopY },
            { x: leftX, y: loopY },
            { x: leftX, y: midY },
            { x: b.x - termW - 6, y: midY }
        ], wireCol, loopFlow, pulseCol);

        // Right branch: Cathode -> Right Rail -> Resistor -> Battery(-)
        drawSchematicWire(ctx, [
            { x: b.x + b.w + termW + 6, y: midY },
            { x: rightX, y: midY },
            { x: rightX, y: loopY },
            { x: resX + 19, y: loopY }
        ], wireCol, loopFlow, pulseCol);

        // Center bottom tie between Resistor and Battery
        drawSchematicWire(ctx, [
            { x: resX - 19, y: loopY },
            { x: batX + 10, y: loopY }
        ], wireCol, loopFlow, pulseCol);

        // Schematic Battery (Va) — plates flip polarity automatically between Forward (+ on left) and Reverse (− on left)!
        drawSchematicBattery(ctx, batX, loopY, 'horizontal', !isRev, 'Vₐ', fmtVolt(r.va), 'bottom');
        // Schematic Series Resistor (Rs)
        drawSchematicResistor(ctx, resX, loopY, 'horizontal', `Rₛ = ${diodeCfg.rs.toFixed(0)} Ω`, 'bottom');

        // Live loop current callout between die and circuit loop
        const infoY = b.y + b.h + 24;
        ctx.font = '600 11.5px Inter, sans-serif';
        ctx.textAlign = 'center';
        if (r.regimeKey === 'forward') {
            ctx.fillStyle = '#37e0a1';
            ctx.fillText(`▶ Forward Conduction: Iᴅ = ${fmtCurrent(r.current)}  ·  Barrier lowered to ${r.barrierV.toFixed(2)} V`, w / 2, infoY);
        } else if (r.regimeKey === 'breakdown') {
            ctx.fillStyle = '#ff7092';
            ctx.fillText(`⚡ Reverse Breakdown: Iᴅ = ${fmtCurrent(r.current)}  (|Vₐ| ≥ Vʙʀ = ${r.vbr.toFixed(1)} V)`, w / 2, infoY);
        } else if (r.regimeKey === 'reverse') {
            ctx.fillStyle = '#9cb8d6';
            ctx.fillText(`Reverse Blocking: Wide depletion (${r.wUm.toFixed(2)} µm) halts diffusion  ·  Cⱼ = ${fmtCap(r.cjF)}`, w / 2, infoY);
        } else {
            ctx.fillStyle = '#b4c9de';
            ctx.fillText(`Equilibrium (0 V): Built-in Vʙᵢ = ${r.vbi.toFixed(2)} V  ·  xₚ = ${r.xpUm.toFixed(2)} µm | xₙ = ${r.xnUm.toFixed(2)} µm`, w / 2, infoY);
        }

        // ── Enlarged PN Junction Crystal Die ──
        ctx.save();
        ctx.beginPath();
        ctx.roundRect(b.x, b.y, b.w, b.h, 11);
        ctx.clip();

        const pGrad = ctx.createLinearGradient(b.x, b.y, jx, b.y);
        pGrad.addColorStop(0, 'rgba(235, 95, 130, 0.15)');
        pGrad.addColorStop(1, 'rgba(235, 95, 130, 0.06)');
        ctx.fillStyle = pGrad;
        ctx.fillRect(b.x, b.y, jx - b.x, b.h);

        const nGrad = ctx.createLinearGradient(jx, b.y, b.x + b.w, b.y);
        nGrad.addColorStop(0, 'rgba(56, 185, 255, 0.06)');
        nGrad.addColorStop(1, 'rgba(56, 185, 255, 0.15)');
        ctx.fillStyle = nGrad;
        ctx.fillRect(jx, b.y, b.x + b.w - jx, b.h);

        // Dynamic Depletion Zone
        ctx.fillStyle = r.inBreakdown ? 'rgba(255, 82, 118, 0.24)' : 'rgba(128, 148, 255, 0.16)';
        ctx.fillRect(depL, b.y, depR - depL, b.h);

        // Diagonal hatch
        ctx.strokeStyle = r.inBreakdown ? 'rgba(255, 107, 139, 0.22)' : 'rgba(139, 157, 255, 0.12)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (let hx = depL - b.h; hx < depR + b.h; hx += 14) {
            ctx.moveTo(hx, b.y + b.h);
            ctx.lineTo(hx + b.h * 0.45, b.y);
        }
        ctx.save();
        ctx.beginPath(); ctx.rect(depL, b.y, depR - depL, b.h); ctx.clip();
        ctx.stroke();
        ctx.restore();

        // Uncovered fixed ions (⊖ on P-side, ⊕ on N-side)
        const drawIonGrid = (xStart, xEnd, isNeg) => {
            const span = xEnd - xStart;
            if (span < 12) return;
            const cols = clamp(Math.floor(span / 24), 1, 7);
            const rows = Math.max(3, Math.floor((b.h - 28) / 42));
            const dx = span / (cols + 0.4);
            const dy = (b.h - 32) / Math.max(1, rows - 1);
            ctx.font = '700 10px Inter, sans-serif';
            ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
            for (let c = 0; c < cols; c++) {
                const ix = xStart + (c + 0.7) * dx;
                for (let row = 0; row < rows; row++) {
                    const iy = b.y + 17 + row * dy;
                    ctx.beginPath(); ctx.arc(ix, iy, 7.2, 0, Math.PI * 2);
                    ctx.fillStyle = isNeg ? 'rgba(255, 107, 139, 0.2)' : 'rgba(139, 157, 255, 0.22)';
                    ctx.strokeStyle = isNeg ? 'rgba(255, 125, 156, 0.75)' : 'rgba(155, 178, 255, 0.78)';
                    ctx.lineWidth = 1.2; ctx.fill(); ctx.stroke();
                    ctx.fillStyle = isNeg ? '#ffc2d1' : '#d8e3ff';
                    ctx.fillText(isNeg ? '−' : '+', ix, iy + 0.5);
                }
            }
        };
        drawIonGrid(depL, jx, true);
        drawIonGrid(jx, depR, false);

        ctx.setLineDash([4, 4]);
        ctx.strokeStyle = r.inBreakdown ? 'rgba(255, 107, 139, 0.78)' : 'rgba(150, 170, 255, 0.55)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(depL, b.y); ctx.lineTo(depL, b.y + b.h);
        ctx.moveTo(depR, b.y); ctx.lineTo(depR, b.y + b.h);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(jx, b.y); ctx.lineTo(jx, b.y + b.h); ctx.stroke();

        if (depR - depL >= 36) {
            const eCol = r.inBreakdown ? 'rgba(255, 110, 140, 0.92)' : 'rgba(182, 198, 255, 0.75)';
            drawAnimatedFieldArrows(ctx, depL + 6, depR - 6, b.y + b.h * 0.5, -1, eCol, '', 4);
        }

        for (const h of diodeState.holes) {
            drawTrail(ctx, h.trail, '246, 185, 68', 1.7);
            drawSprite(ctx, sprites.hGlow, h.x, h.y);
            drawSprite(ctx, sprites.hBody, h.x, h.y);
        }
        for (const e of diodeState.electrons) {
            drawTrail(ctx, e.trail, '61, 217, 255', 1.9);
            drawSprite(ctx, sprites.eGlow, e.x, e.y);
            drawSprite(ctx, sprites.eBody, e.x, e.y);
        }
        drawFlashes(ctx, diodeState.flashes);
        ctx.restore();

        // Outer frame & heat glow
        ctx.strokeStyle = r.inBreakdown ? 'rgba(255, 107, 139, 0.65)' : 'rgba(130, 185, 235, 0.42)';
        ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.roundRect(b.x, b.y, b.w, b.h, 11); ctx.stroke();
        drawHeatGlow(ctx, b, diodeCfg.temperature);

        // Anode (Left) & Cathode (Right) Contact Pads
        if (isFwd || isRev) {
            drawTerminalPad(ctx, b.x - termW - 6, termY, termW, termH, isFwd ? '+' : '−', isFwd, 'Anode');
            drawTerminalPad(ctx, b.x + b.w + 6, termY, termW, termH, isFwd ? '−' : '+', isRev, 'Cathode');
        } else {
            drawTerminalPad(ctx, b.x - termW - 6, termY, termW, termH, 'A', true, 'Anode');
            drawTerminalPad(ctx, b.x + b.w + 6, termY, termW, termH, 'K', false, 'Cathode');
        }

        // Top Region Labels & Depletion Width Bracket
        ctx.font = '700 11.5px Inter, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#ff9cb5';
        ctx.fillText(`P-TYPE (Nₐ = 10${sup(diodeCfg.naExp.toFixed(1))})`, (b.x + depL) / 2, b.y - 14);
        ctx.fillStyle = '#70ddff';
        ctx.fillText(`N-TYPE (Nᴅ = 10${sup(diodeCfg.ndExp.toFixed(1))})`, (depR + b.x + b.w) / 2, b.y - 14);

        const by = b.y - 34;
        ctx.strokeStyle = 'rgba(165, 185, 255, 0.75)';
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(depL, by + 6); ctx.lineTo(depL, by); ctx.lineTo(depR, by); ctx.lineTo(depR, by + 6);
        ctx.stroke();
        ctx.fillStyle = r.inBreakdown ? '#ff8ba5' : '#cdd8ff';
        ctx.font = '600 10.5px Inter, sans-serif';
        ctx.fillText(`Depletion W = ${r.wUm.toFixed(2)} µm  ·  E_int ← (${fmtField(r.eMax)})`, (depL + depR) / 2, by - 11);
    }

    // ═══════════════════════════════════════════════════════════════════════
    // MODE 3: VERTICAL BJT TRANSISTOR (Collector UP, Emitter DOWN + Circuit)
    // ═══════════════════════════════════════════════════════════════════════
    const bjtState = {
        box: { x: 240, y: 68, w: 240, h: 280 },
        cbY: 165,       // Top metallurgical junction (Collector | Base)
        ebY: 225,       // Bottom metallurgical junction (Base | Emitter)
        cbDepT: 135, cbDepB: 175,
        ebDepT: 215, ebDepB: 235,
        majority: [],   // Electrons (NPN) or Holes (PNP): flow UPWARD Emitter -> Base -> Collector
        baseFeed: [],   // Holes (NPN) or Electrons (PNP): enter RIGHTWARD from left Base terminal
        flashes: []
    };

    function computeBJTGeometry() {
        const s = sizes.get(simCanvas) || { w: 720, h: 465 };
        // Center the enlarged vertical die so Left has room for V_BE + R_B loop and Right has room for V_CE + R_C loop!
        const dieW = clamp(s.w * 0.35, 195, 285);
        const padTop = 76;
        const padBot = 92;
        const dieH = clamp(s.h - padTop - padBot, 230, 315);
        const box = {
            x: Math.round((s.w - dieW) / 2),
            y: padTop,
            w: Math.round(dieW),
            h: Math.round(dieH)
        };
        bjtState.box = box;

        // Vertical stack: TOP = Collector, MIDDLE = Thin Base, BOTTOM = Emitter
        const baseFrac = clamp(0.14 + ((bjtCfg.baseWidth - 0.25) / 2.35) * 0.16, 0.14, 0.30);
        const collFrac = 0.36;
        const cbY = box.y + box.h * collFrac;
        const ebY = cbY + box.h * baseFrac;
        bjtState.cbY = cbY;
        bjtState.ebY = ebY;

        // CBJ Depletion (between Collector & Base) — widens with V_CE, visibly narrowing Base (Early Effect!)
        const wCBpx = clamp(10 + Math.pow(bjtRes.wCBUm / 0.60, 0.70) * 44, 8, Math.min(82, (cbY - box.y) * 0.68));
        const baseEncroachCB = Math.min((ebY - cbY) * 0.38, wCBpx * 0.28);
        bjtState.cbDepT = cbY - (wCBpx - baseEncroachCB);
        bjtState.cbDepB = cbY + baseEncroachCB;

        // EBJ Depletion (between Base & Emitter) — narrows in Active & Saturation, widens in Cutoff
        const wEBpx = clamp(8 + Math.pow(bjtRes.wEBUm / 0.25, 0.72) * 24, 6, 36);
        // Penetrates mostly upward into lightly doped Base
        bjtState.ebDepT = ebY - wEBpx * 0.74;
        bjtState.ebDepB = ebY + wEBpx * 0.26;
    }

    function initBJTCarriers() {
        computeBJTGeometry();
        const b = bjtState.box;
        bjtState.majority = [];
        bjtState.baseFeed = [];
        for (let i = 0; i < 64; i++) {
            const inCollector = i >= 40;
            const y = inCollector
                ? b.y + 10 + Math.random() * Math.max(14, bjtState.cbDepT - b.y - 14)
                : bjtState.ebDepB + 6 + Math.random() * Math.max(14, b.y + b.h - bjtState.ebDepB - 14);
            bjtState.majority.push({
                x: b.x + 14 + Math.random() * (b.w - 28),
                y,
                vx: (Math.random() - 0.5) * 1.5,
                vy: (Math.random() - 0.5) * 1.5,
                angle: Math.random() * Math.PI * 2,
                role: inCollector ? 'collector' : 'emitter',
                trail: []
            });
        }
        for (let i = 0; i < 18; i++) {
            bjtState.baseFeed.push({
                x: b.x + 12 + Math.random() * (b.w - 24),
                y: bjtState.cbY + 5 + Math.random() * Math.max(10, bjtState.ebY - bjtState.cbY - 10),
                vx: (Math.random() - 0.5) * 1.1,
                vy: (Math.random() - 0.5) * 1.1,
                angle: Math.random() * Math.PI * 2,
                trail: []
            });
        }
    }

    function stepBJT(dt) {
        computeBJTGeometry();
        if (bjtState.majority.length === 0) initBJTCarriers();
        const b = bjtState.box;
        const r = bjtRes;
        const stepScale = dt * 60;
        const thermal = clamp(0.75 + (r.T / 300) * 0.85, 0.55, 1.9);

        const activeFlow = r.regionKey === 'active'
            ? clamp(Math.log10(1 + Math.max(0, r.ic) / 2e-5) / 3.6, 0.20, 1.0)
            : 0;
        const satFlow = r.regionKey === 'saturation'
            ? clamp(Math.log10(1 + Math.max(0, r.ie) / 2e-5) / 3.6, 0.25, 1.0)
            : 0;
        const revFlow = r.regionKey === 'reverse'
            ? clamp(Math.log10(1 + Math.abs(r.ie) / 2e-5) / 3.2, 0.22, 0.85)
            : 0;

        const recombProb = clamp((1 - r.alphaF) * 14, 0.06, 0.65);

        // Majority carriers move VERTICALLY: Emitter (bottom) UPWARD -> Base -> Collector (top)!
        for (const p of bjtState.majority) {
            p.angle += (Math.random() - 0.5) * 0.35;
            p.vx += Math.cos(p.angle) * thermal * 0.14;
            p.vy += Math.sin(p.angle) * thermal * 0.14;

            if (r.regionKey === 'active') {
                if (p.y > bjtState.ebDepB) {
                    // Bottom Emitter injecting UPWARD
                    p.vy -= (0.34 + activeFlow * 0.88);
                } else if (p.y > bjtState.cbDepB) {
                    // Inside thin Base: zip upward; small fraction (1 - alpha) recombines with Base current!
                    p.vy -= (0.50 + activeFlow * 0.96);
                    if (Math.random() < dt * recombProb * (1.2 + activeFlow * 2.5)) {
                        bjtState.flashes.push({ x: p.x, y: p.y, rgb: r.isPNP ? '246, 185, 68' : '177, 151, 252', age: 0, life: 0.42 });
                        p.x = b.x + 14 + Math.random() * (b.w - 28);
                        p.y = b.y + b.h - 8 - Math.random() * 14;
                        p.vy = -(1.6 + activeFlow * 2.4);
                        p.trail = [];
                        continue;
                    }
                } else if (p.y > bjtState.cbDepT) {
                    // Accelerated strongly UPWARD across reverse-biased CBJ electric field!
                    p.vy -= (1.35 + activeFlow * 2.1);
                } else {
                    // Swept smoothly out Top Collector terminal
                    p.vy -= (0.56 + activeFlow * 1.05);
                }
            } else if (r.regionKey === 'saturation') {
                // Both junctions forward-biased: carriers flood base from below & above, moderate upward net flow
                p.vy -= (0.18 + satFlow * 0.42);
                if (p.y > bjtState.cbY && p.y < bjtState.ebY && Math.random() < dt * 1.35) {
                    bjtState.flashes.push({ x: p.x, y: p.y, rgb: '246, 185, 68', age: 0, life: 0.4 });
                    p.y = b.y + b.h - 10 - Math.random() * 16;
                    p.trail = [];
                    continue;
                }
            } else if (r.regionKey === 'reverse') {
                // Reverse-Active: weaker carrier stream flows DOWNWARD (Collector -> Base -> Emitter)
                p.vy += (0.26 + revFlow * 0.65);
                if (p.y > bjtState.cbY && p.y < bjtState.ebY && Math.random() < dt * 2.4) {
                    bjtState.flashes.push({ x: p.x, y: p.y, rgb: '255, 107, 139', age: 0, life: 0.38 });
                    p.y = b.y + 10 + Math.random() * 14;
                    p.trail = [];
                    continue;
                }
            } else {
                // Cutoff: Emitter carriers stay below ebDepB, Collector carriers stay above cbDepT
                if (p.role === 'emitter' && p.y < bjtState.ebDepB + 5) {
                    p.y = bjtState.ebDepB + 5;
                    p.vy = Math.abs(p.vy) * 0.6 + 0.2;
                }
                if (p.role === 'collector' && p.y > bjtState.cbDepT - 5) {
                    p.y = bjtState.cbDepT - 5;
                    p.vy = -Math.abs(p.vy) * 0.6 - 0.2;
                }
            }

            p.vx *= 0.91; p.vy *= 0.91;
            p.x += p.vx * stepScale; p.y += p.vy * stepScale;

            // Top (Collector) & Bottom (Emitter) wrapping
            if (p.y < b.y + 6) {
                if (r.regionKey === 'active' || r.regionKey === 'saturation') {
                    p.y = b.y + b.h - 8 - Math.random() * 12;
                    p.x = b.x + 14 + Math.random() * (b.w - 28);
                    p.vy = -(1.4 + (activeFlow || satFlow) * 2.0);
                    p.trail = [];
                } else {
                    p.y = b.y + 7; p.vy = Math.abs(p.vy) * 0.6;
                }
            } else if (p.y > b.y + b.h - 6) {
                if (r.regionKey === 'reverse') {
                    p.y = b.y + 8 + Math.random() * 12;
                    p.x = b.x + 14 + Math.random() * (b.w - 28);
                    p.vy = 1.2 + revFlow * 1.8;
                    p.trail = [];
                } else {
                    p.y = b.y + b.h - 7; p.vy = -Math.abs(p.vy) * 0.6;
                }
            }
            if (p.x < b.x + 9) { p.x = b.x + 9; p.vx = Math.abs(p.vx) * 0.5; }
            if (p.x > b.x + b.w - 9) { p.x = b.x + b.w - 9; p.vx = -Math.abs(p.vx) * 0.5; }

            p.trail.push({ x: p.x, y: p.y });
            if (p.trail.length > 9) p.trail.shift();
        }

        // Base-supplied opposite carriers enter RIGHTWARD from the LEFT Base contact pad!
        const baseSupply = r.regionKey === 'cutoff' ? 0 : clamp(Math.log10(1 + Math.abs(r.ib) / 1e-6) / 3.4, 0.15, 1.0);
        const baseMinY = bjtState.cbY + 5;
        const baseMaxY = Math.max(baseMinY + 12, bjtState.ebY - 5);
        for (const h of bjtState.baseFeed) {
            h.angle += (Math.random() - 0.5) * 0.4;
            h.vx += Math.cos(h.angle) * thermal * 0.12;
            h.vy += Math.sin(h.angle) * thermal * 0.12;
            if (baseSupply > 0) h.vx += (0.14 + baseSupply * 0.36); // Enter rightward from Left Base pad

            h.vx *= 0.90; h.vy *= 0.90;
            h.x += h.vx * stepScale; h.y += h.vy * stepScale;

            if (h.y < baseMinY) { h.y = baseMinY; h.vy = Math.abs(h.vy) * 0.6; }
            if (h.y > baseMaxY) { h.y = baseMaxY; h.vy = -Math.abs(h.vy) * 0.6; }
            if (h.x > b.x + b.w - 10) {
                if (baseSupply > 0) {
                    h.x = b.x + 8;
                    h.y = baseMinY + Math.random() * (baseMaxY - baseMinY);
                    h.trail = [];
                } else {
                    h.x = b.x + b.w - 10; h.vx = -Math.abs(h.vx) * 0.5;
                }
            }
            if (h.x < b.x + 8) { h.x = b.x + 8; h.vx = Math.abs(h.vx) * 0.5; }

            h.trail.push({ x: h.x, y: h.y });
            if (h.trail.length > 6) h.trail.shift();
        }
        stepFlashes(bjtState.flashes, dt);
    }

    function drawBJT(ctx, w, h) {
        const b = bjtState.box;
        const r = bjtRes;
        const isPNP = r.isPNP;
        const { cbY, ebY, cbDepT, cbDepB, ebDepT, ebDepB } = bjtState;
        const dieMidX = b.x + b.w / 2;
        const baseMidY = (cbY + ebY) / 2;

        // ── Connected External Bias Circuit (Left: V_BE + R_B loop; Right: V_CE + R_C loop) ──
        const leftRailX  = clamp(b.x - 122, 68, b.x - 86);
        const rightRailX = clamp(b.x + b.w + 122, b.x + b.w + 86, w - 68);
        const topRailY   = b.y - 42;
        const gndY       = Math.min(h - 28, b.y + b.h + 52);

        const cPadW = 54, cPadH = 20;
        const ePadW = 54, ePadH = 20;
        const bPadW = 22, bPadH = clamp(ebY - cbY - 6, 26, 52);

        // Flow speeds on external wires (conventional current direction!)
        // For NPN active/sat: I_C enters top C (right loop clockwise), I_B enters left B (left loop clockwise)
        // For PNP active/sat: I_C exits top C (counter-clockwise), I_B exits left B (counter-clockwise)
        const dirSign = isPNP ? -1 : 1;
        const icMag = r.regionKey === 'cutoff' ? 0 : clamp(0.35 + Math.log10(1 + Math.abs(r.ic) / 2e-4) * 0.45, 0.35, 1.45);
        const ibMag = r.regionKey === 'cutoff' ? 0 : clamp(0.28 + Math.log10(1 + Math.abs(r.ib) / 5e-6) * 0.35, 0.28, 1.05);
        const icSign = (r.ic >= 0 ? 1 : -1) * dirSign;
        const ibSign = (r.ib >= 0 ? 1 : -1) * dirSign;

        const wireCCol = icMag > 0 ? 'rgba(55, 224, 161, 0.56)' : 'rgba(145, 170, 198, 0.38)';
        const wireBCol = ibMag > 0 ? 'rgba(246, 185, 68, 0.56)' : 'rgba(145, 170, 198, 0.38)';
        const wireECol = icMag > 0 ? 'rgba(61, 217, 255, 0.56)' : 'rgba(145, 170, 198, 0.38)';

        // 1. LEFT LOOP (Base-Emitter V_BE / V_EB circuit)
        const rbX = (leftRailX + (b.x - bPadW - 6)) / 2;
        const vbeY = (baseMidY + gndY) / 2 + 4;
        // Positive polarity at top of left battery when (NPN && vbe>=0) or (PNP && vbe<0)
        const vbeTopPos = isPNP ? (r.vbeApp < 0) : (r.vbeApp >= 0);

        // Wire from Battery top -> Corner -> R_B -> Base Pad
        drawSchematicWire(ctx, [
            { x: leftRailX, y: vbeY - 12 },
            { x: leftRailX, y: baseMidY },
            { x: rbX - 19, y: baseMidY }
        ], wireBCol, ibMag * ibSign, '#f6b944');
        drawSchematicWire(ctx, [
            { x: rbX + 19, y: baseMidY },
            { x: b.x - bPadW - 6, y: baseMidY }
        ], wireBCol, ibMag * ibSign, '#f6b944');
        // Wire from Emitter Ground Node -> Left Corner -> Battery bottom
        drawSchematicWire(ctx, [
            { x: dieMidX, y: gndY },
            { x: leftRailX, y: gndY },
            { x: leftRailX, y: vbeY + 12 }
        ], wireBCol, ibMag * ibSign, '#f6b944');

        drawSchematicResistor(ctx, rbX, baseMidY, 'horizontal', 'Rʙ', 'top');
        drawSchematicBattery(ctx, leftRailX, vbeY, 'vertical', vbeTopPos, isPNP ? 'Vᴇʙ' : 'Vʙᴇ', fmtVolt(r.vbeApp), 'left');

        // 2. RIGHT LOOP (Collector-Emitter V_CE / V_EC circuit)
        const rcY = b.y + b.h * 0.28;
        const vceY = b.y + b.h * 0.76;
        const vceTopPos = isPNP ? (r.vceApp < 0) : (r.vceApp >= 0);

        // Wire from V_CE top -> R_C -> Top Corner -> Collector Pad
        drawSchematicWire(ctx, [
            { x: rightRailX, y: vceY - 12 },
            { x: rightRailX, y: rcY + 19 }
        ], wireCCol, icMag * icSign, '#37e0a1');
        drawSchematicWire(ctx, [
            { x: rightRailX, y: rcY - 19 },
            { x: rightRailX, y: topRailY },
            { x: dieMidX, y: topRailY },
            { x: dieMidX, y: b.y - cPadH - 6 }
        ], wireCCol, icMag * icSign, '#37e0a1');
        // Wire from Emitter Ground Node -> Right Corner -> V_CE bottom
        drawSchematicWire(ctx, [
            { x: dieMidX, y: gndY },
            { x: rightRailX, y: gndY },
            { x: rightRailX, y: vceY + 12 }
        ], wireCCol, icMag * icSign, '#37e0a1');

        drawSchematicResistor(ctx, rightRailX, rcY, 'vertical', 'Rᴄ', 'right');
        drawSchematicBattery(ctx, rightRailX, vceY, 'vertical', vceTopPos, isPNP ? 'Vᴇᴄ' : 'Vᴄᴇ', fmtVolt(r.vceApp), 'right');

        // 3. Common Emitter stem + Ground symbol
        drawSchematicWire(ctx, [
            { x: dieMidX, y: b.y + b.h + ePadH + 6 },
            { x: dieMidX, y: gndY }
        ], wireECol, icMag * icSign, '#5ce1ff');
        // Node dot at Emitter ground tie
        ctx.fillStyle = '#9ec6ea';
        ctx.beginPath(); ctx.arc(dieMidX, gndY, 3.3, 0, Math.PI * 2); ctx.fill();
        drawGroundSymbol(ctx, dieMidX, gndY);

        // Live Terminal Current Callouts right on the schematic branches!
        ctx.font = '700 11px Inter, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#f6b944';
        ctx.fillText(`Iʙ = ${fmtCurrent(r.ib)}`, rbX, baseMidY + 20);
        ctx.fillStyle = '#37e0a1';
        ctx.fillText(`Iᴄ = ${fmtCurrent(r.ic)}`, (dieMidX + rightRailX) / 2, topRailY - 11);
        ctx.fillStyle = '#5ce1ff';
        ctx.textAlign = 'left';
        ctx.fillText(`Iᴇ = ${fmtCurrent(r.ie)}`, dieMidX + 14, b.y + b.h + ePadH + 22);

        // ── Enlarged Vertical BJT Semiconductor Die (TOP Collector | MIDDLE Base | BOTTOM Emitter) ──
        ctx.save();
        ctx.beginPath();
        ctx.roundRect(b.x, b.y, b.w, b.h, 11);
        ctx.clip();

        const nStrong = 'rgba(46, 178, 255, 0.22)';
        const nMild   = 'rgba(46, 178, 255, 0.12)';
        const pStrong = 'rgba(240, 92, 132, 0.22)';
        const pMild   = 'rgba(240, 92, 132, 0.12)';

        // TOP: Collector
        ctx.fillStyle = isPNP ? pMild : nMild;
        ctx.fillRect(b.x, b.y, b.w, cbY - b.y);
        // MIDDLE: Thin Base
        ctx.fillStyle = isPNP ? nMild : pMild;
        ctx.fillRect(b.x, cbY, b.w, ebY - cbY);
        // BOTTOM: Heavily doped Emitter
        ctx.fillStyle = isPNP ? pStrong : nStrong;
        ctx.fillRect(b.x, ebY, b.w, b.y + b.h - ebY);

        // Horizontal Depletion Zones (CBJ top & EBJ bottom)
        const drawHorizDepletion = (yT, yB, label, fillCol) => {
            ctx.fillStyle = fillCol;
            ctx.fillRect(b.x, yT, b.w, yB - yT);
            ctx.setLineDash([4, 4]);
            ctx.strokeStyle = 'rgba(170, 188, 255, 0.58)';
            ctx.lineWidth = 1.2;
            ctx.beginPath();
            ctx.moveTo(b.x, yT); ctx.lineTo(b.x + b.w, yT);
            ctx.moveTo(b.x, yB); ctx.lineTo(b.x + b.w, yB);
            ctx.stroke();
            ctx.setLineDash([]);
            if (yB - yT > 16) {
                ctx.fillStyle = 'rgba(218, 228, 255, 0.82)';
                ctx.font = '700 9.5px Inter, sans-serif';
                ctx.textAlign = 'right';
                ctx.textBaseline = 'middle';
                ctx.fillText(label, b.x + b.w - 8, (yT + yB) / 2);
            }
        };
        drawHorizDepletion(cbDepT, cbDepB, 'CBJ', r.regionKey === 'active' ? 'rgba(139, 157, 255, 0.24)' : 'rgba(139, 157, 255, 0.15)');
        drawHorizDepletion(ebDepT, ebDepB, 'EBJ', 'rgba(139, 157, 255, 0.17)');

        // Metallurgical horizontal junction dividers
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.26)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(b.x, cbY); ctx.lineTo(b.x + b.w, cbY);
        ctx.moveTo(b.x, ebY); ctx.lineTo(b.x + b.w, ebY);
        ctx.stroke();

        // Vertical CBJ Sweep Field Arrows in Active mode (for NPN, E points DOWNWARD so e- accelerate UPWARD!)
        if (r.regionKey === 'active' && cbDepB - cbDepT > 18) {
            drawVerticalFieldArrows(ctx, b.x + 22, b.x + b.w - 32, cbDepT + 2, cbDepB - 2, isPNP ? -1 : 1, 'rgba(195, 212, 255, 0.72)', 3);
        }

        // Draw Base-supplied & Majority vertical sweeping carriers
        const majTrailRgb  = isPNP ? '246, 185, 68' : '61, 217, 255';
        const baseTrailRgb = isPNP ? '61, 217, 255' : '246, 185, 68';
        const majGlow  = isPNP ? sprites.hGlow : sprites.eGlow;
        const majBody  = isPNP ? sprites.hBody : sprites.eBody;
        const baseGlow = isPNP ? sprites.eGlow : sprites.hGlow;
        const baseBody = isPNP ? sprites.eBody : sprites.hBody;

        for (const h of bjtState.baseFeed) {
            drawTrail(ctx, h.trail, baseTrailRgb, 1.5);
            drawSprite(ctx, baseGlow, h.x, h.y, 0.8);
            drawSprite(ctx, baseBody, h.x, h.y);
        }
        for (const p of bjtState.majority) {
            drawTrail(ctx, p.trail, majTrailRgb, 1.9);
            drawSprite(ctx, majGlow, p.x, p.y);
            drawSprite(ctx, majBody, p.x, p.y);
        }
        drawFlashes(ctx, bjtState.flashes);

        // Crisp subtle region badges inside the vertical die
        const drawRegionBadge = (label, yPos, color) => {
            ctx.font = '700 10.5px Inter, sans-serif';
            const tw = ctx.measureText(label).width + 12;
            ctx.fillStyle = 'rgba(5, 9, 16, 0.68)';
            ctx.beginPath(); ctx.roundRect(b.x + 8, yPos - 9, tw, 18, 4); ctx.fill();
            ctx.fillStyle = color;
            ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
            ctx.fillText(label, b.x + 14, yPos);
        };
        drawRegionBadge(isPNP ? 'COLLECTOR (p)' : 'COLLECTOR (n)', b.y + 16, isPNP ? '#ff9cb5' : '#6ee0ff');
        drawRegionBadge(isPNP ? 'BASE (n)' : 'BASE (p)', baseMidY, isPNP ? '#70ddff' : '#ff9cb5');
        drawRegionBadge(isPNP ? 'EMITTER (p⁺)' : 'EMITTER (n⁺)', b.y + b.h - 16, isPNP ? '#ff9cb5' : '#6ee0ff');

        ctx.restore();

        // Outer die border + heat glow
        ctx.strokeStyle = 'rgba(130, 185, 235, 0.48)';
        ctx.lineWidth = 1.7;
        ctx.beginPath(); ctx.roundRect(b.x, b.y, b.w, b.h, 11); ctx.stroke();
        drawHeatGlow(ctx, b, bjtCfg.temperature);

        // Contact Pads: TOP Collector (C), LEFT Base (B), BOTTOM Emitter (E)
        drawTerminalPad(ctx, dieMidX - cPadW / 2, b.y - cPadH - 5, cPadW, cPadH, 'C', !isPNP);
        drawTerminalPad(ctx, b.x - bPadW - 5, baseMidY - bPadH / 2, bPadW, bPadH, 'B', !isPNP);
        drawTerminalPad(ctx, dieMidX - ePadW / 2, b.y + b.h + 5, ePadW, ePadH, 'E', isPNP);

        // Top-left geometric status line (cleanly above left loop, zero collision with Collector rail)
        ctx.fillStyle = '#9bb6ce';
        ctx.font = '600 10.5px Inter, sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(`Wʙ = ${r.wbUm.toFixed(2)} µm · Wʙ,eff = ${r.wbEffUm.toFixed(2)} µm · β_F = ${r.betaF.toFixed(0)}`, 16, 18);

        ctx.textAlign = 'right';
        ctx.fillStyle = r.regionKey === 'active' ? '#37e0a1' : r.regionKey === 'saturation' ? '#f6b944' : '#9fb6cc';
        ctx.fillText(r.regionKey === 'active'
            ? `Active · ${(r.alphaF * 100).toFixed(1)}% reach C`
            : r.region, w - 16, 18);
    }

    // ═══════════════════════════════════════════════════════════════════════
    // DUAL SCIENTIFIC PLOTS (Plot A & Plot B for All 3 Modes)
    // ═══════════════════════════════════════════════════════════════════════
    function drawPlots() {
        const sA = sizes.get(plotA);
        const sB = sizes.get(plotB);
        if (!sA || !sB) return;

        plotACtx.clearRect(0, 0, sA.w, sA.h);
        plotBCtx.clearRect(0, 0, sB.w, sB.h);

        if (activeMode === 'bulk') {
            drawBulkBandPlot(plotACtx, sA.w, sA.h);
            drawBulkConcPlot(plotBCtx, sB.w, sB.h);
        } else if (activeMode === 'diode') {
            drawDiodeBandPlot(plotACtx, sA.w, sA.h);
            drawDiodeIVPlot(plotBCtx, sB.w, sB.h);
        } else {
            drawBJTOutputPlot(plotACtx, sA.w, sA.h);
            drawBJTBandPlot(plotBCtx, sB.w, sB.h);
        }
    }

    // ─── Bulk Plot A: Energy Band Diagram ─────────────────────────────────
    function drawBulkBandPlot(c, w, h) {
        const padL = 38, padR = 14, padT = 16, padB = 16;
        const x0 = padL, x1 = w - padR;
        const ecY = padT + 30;
        const evY = h - padB - 30;
        const midY = (ecY + evY) / 2;
        const r = bulkRes;
        const mat = MATERIALS[bulkCfg.material] || MATERIALS.si;

        // Conduction & Valence bands
        c.fillStyle = 'rgba(42, 165, 225, 0.16)';
        c.fillRect(x0, padT, x1 - x0, ecY - padT);
        c.fillStyle = 'rgba(246, 185, 68, 0.14)';
        c.fillRect(x0, evY, x1 - x0, h - padB - evY);

        c.strokeStyle = '#3dd9ff'; c.lineWidth = 1.6;
        c.beginPath(); c.moveTo(x0, ecY); c.lineTo(x1, ecY); c.stroke();
        c.strokeStyle = '#f6b944'; c.lineWidth = 1.6;
        c.beginPath(); c.moveTo(x0, evY); c.lineTo(x1, evY); c.stroke();

        // Intrinsic Ei midline
        c.setLineDash([3, 4]);
        c.strokeStyle = 'rgba(155, 178, 200, 0.32)';
        c.lineWidth = 1;
        c.beginPath(); c.moveTo(x0, midY); c.lineTo(x1, midY); c.stroke();

        // Donor / Acceptor levels
        if (bulkCfg.donor > 0) {
            const dy = ecY + 11;
            c.strokeStyle = 'rgba(177, 151, 252, 0.7)';
            c.beginPath(); c.moveTo(x0, dy); c.lineTo(x1, dy); c.stroke();
            c.fillStyle = '#cbb8ff'; c.font = '600 9.5px Inter, sans-serif'; c.textAlign = 'right';
            c.fillText('Eᴅ (Donor)', x1 - 4, dy - 4);
        }
        if (bulkCfg.acceptor > 0) {
            const ay = evY - 11;
            c.strokeStyle = 'rgba(255, 125, 156, 0.7)';
            c.beginPath(); c.moveTo(x0, ay); c.lineTo(x1, ay); c.stroke();
            c.fillStyle = '#ffb0c4'; c.font = '600 9.5px Inter, sans-serif'; c.textAlign = 'right';
            c.fillText('Eₐ (Acceptor)', x1 - 4, ay + 9);
        }

        // Dynamic Fermi Level Ef
        const halfGap = Math.max(0.2, mat.eg / 2);
        const efY = midY - (r.fermi / halfGap) * ((evY - ecY) / 2 - 4);
        c.setLineDash([6, 4]);
        c.strokeStyle = '#37e0a1';
        c.lineWidth = 1.8;
        c.beginPath(); c.moveTo(x0, efY); c.lineTo(x1, efY); c.stroke();
        c.setLineDash([]);

        // Animated carrier dots in bands
        const nVis = clamp(Math.round((Math.log10(Math.max(1e6, r.n)) - 6) * 1.4), 1, 16);
        const pVis = clamp(Math.round((Math.log10(Math.max(1e6, r.p)) - 6) * 1.4), 1, 16);
        for (let i = 0; i < nVis; i++) {
            const px = x0 + 18 + ((i * 31 + simTime * 22) % Math.max(40, x1 - x0 - 36));
            const py = ecY - 9 - (i % 3) * 6;
            c.fillStyle = '#4adfff';
            c.beginPath(); c.arc(px, py, 2.7, 0, Math.PI * 2); c.fill();
        }
        for (let i = 0; i < pVis; i++) {
            const px = x0 + 18 + ((i * 29 - simTime * 16 + 1000) % Math.max(40, x1 - x0 - 36));
            const py = evY + 9 + (i % 3) * 6;
            c.strokeStyle = '#f6b944'; c.lineWidth = 1.5;
            c.beginPath(); c.arc(px, py, 3.0, 0, Math.PI * 2); c.stroke();
        }

        // Labels
        c.font = '600 10.5px Inter, sans-serif';
        c.textAlign = 'left'; c.textBaseline = 'middle';
        c.fillStyle = '#5ce1ff'; c.fillText('Eᴄ', 10, ecY);
        c.fillStyle = '#f6b944'; c.fillText('Eᴠ', 10, evY);
        c.fillStyle = '#37e0a1'; c.fillText('Eꜰ', 10, efY);
        c.fillStyle = '#9db7cc'; c.font = '500 10px Inter, sans-serif';
        c.fillText(`Eɢ = ${mat.eg.toFixed(2)} eV  ·  Eꜰ − Eᵢ = ${r.fermi >= 0 ? '+' : ''}${r.fermi.toFixed(3)} eV`, x0 + 8, midY);
    }

    // ─── Bulk Plot B: Log-Scale Carrier Concentrations ────────────────────
    function drawBulkConcPlot(c, w, h) {
        const r = bulkRes;
        const rows = [
            { label: 'Electrons (n)', val: r.n,  color: '#3dd9ff' },
            { label: 'Holes (p)',     val: r.p,  color: '#f6b944' },
            { label: 'Intrinsic (nᵢ)',val: r.ni, color: '#9eb6cc' },
            { label: 'Donors (Nᴅ⁺)',  val: r.nd, color: '#b197fc' },
            { label: 'Accept. (Nₐ⁻)', val: r.na, color: '#ff7d9c' }
        ];
        const padL = 92, padR = 16, padT = 14, rowH = (h - 42) / rows.length;
        const barW = Math.max(40, w - padL - padR);

        rows.forEach((row, i) => {
            const y = padT + i * rowH;
            const logv = row.val > 1 ? Math.log10(row.val) : 0;
            const frac = clamp((logv - 4) / 15, 0, 1);

            c.fillStyle = '#b4c9dc';
            c.font = '500 10.5px Inter, sans-serif';
            c.textAlign = 'right'; c.textBaseline = 'middle';
            c.fillText(row.label, padL - 8, y + rowH * 0.45);

            c.fillStyle = 'rgba(255,255,255,0.05)';
            c.beginPath(); c.roundRect(padL, y + 3, barW, rowH - 9, 4); c.fill();

            if (frac > 0.005) {
                c.fillStyle = row.color;
                c.beginPath(); c.roundRect(padL, y + 3, Math.max(4, barW * frac), rowH - 9, 4); c.fill();
            }

            c.fillStyle = '#e7f2fc';
            c.font = '600 9.5px Inter, sans-serif';
            c.textAlign = 'left';
            const txt = row.val > 1 ? `10${sup(logv.toFixed(1))}` : '0';
            c.fillText(txt, padL + Math.min(barW - 34, Math.max(6, barW * frac + 6)), y + rowH * 0.45);
        });

        // Bottom current-share split bar
        const totalI = Math.abs(r.in) + Math.abs(r.ip);
        const eShare = totalI > 0 ? Math.abs(r.in) / totalI : 0.5;
        const sy = h - 20;
        c.fillStyle = '#8fa8be'; c.font = '600 9.5px Inter, sans-serif'; c.textAlign = 'right';
        c.fillText('Current share', padL - 8, sy + 5);
        c.fillStyle = '#3dd9ff';
        c.fillRect(padL, sy, barW * eShare, 9);
        c.fillStyle = '#f6b944';
        c.fillRect(padL + barW * eShare, sy, barW * (1 - eShare), 9);
        c.fillStyle = '#dbe9f5'; c.textAlign = 'left'; c.font = '500 9px Inter, sans-serif';
        c.fillText(`e⁻ ${(eShare * 100).toFixed(0)}%  |  h⁺ ${((1 - eShare) * 100).toFixed(0)}%`, padL + 4, sy - 6);
    }

    // ─── Diode Plot A: Spatial Energy Band Bending ────────────────────────
    function drawDiodeBandPlot(c, w, h) {
        const r = diodeRes;
        const padL = 34, padR = 22, padT = 16, padB = 22;
        const pw = w - padL - padR;
        const ph = h - padT - padB;
        const midX = padL + pw * 0.5;

        // Visual depletion span inside band diagram
        const depHalf = clamp(12 + (r.wUm / 0.5) * 28, 10, pw * 0.30);
        const x1 = midX - depHalf;
        const x2 = midX + depHalf;

        // Barrier step scales smoothly with barrierV = Vbi - Vj
        const maxStep = ph * 0.44;
        const stepPx = clamp((r.barrierV / 2.2) * maxStep, 6, maxStep);
        const gapPx = clamp((r.eg / 1.45) * 44, 24, 48);

        const ecP = padT + 14;
        const ecN = ecP + stepPx;
        const evP = ecP + gapPx;
        const evN = ecN + gapPx;

        // Depletion shade
        c.fillStyle = r.inBreakdown ? 'rgba(255, 92, 128, 0.14)' : 'rgba(139, 157, 255, 0.10)';
        c.fillRect(x1, padT, x2 - x1, ph);

        const drawBentBand = (yL, yR, color, label) => {
            c.strokeStyle = color;
            c.lineWidth = 2.0;
            c.beginPath();
            c.moveTo(padL, yL);
            c.lineTo(x1, yL);
            c.bezierCurveTo(x1 + (x2 - x1) * 0.45, yL, x1 + (x2 - x1) * 0.55, yR, x2, yR);
            c.lineTo(w - padR, yR);
            c.stroke();
            c.fillStyle = color;
            c.font = '600 10px Inter, sans-serif';
            c.textAlign = 'right';
            c.fillText(label, padL - 5, yL + 3);
        };

        drawBentBand(ecP, ecN, '#3dd9ff', 'Eᴄ');
        drawBentBand(evP, evN, '#f6b944', 'Eᴠ');

        // Quasi-Fermi levels (aligned at Va = 0, split by q*Va under bias!)
        const efP = evP - 8;
        const efN = ecN + 8;
        c.setLineDash([5, 4]);
        c.strokeStyle = '#37e0a1';
        c.lineWidth = 1.4;
        c.beginPath();
        c.moveTo(padL, efP); c.lineTo(x1 + 8, efP);
        c.moveTo(x2 - 8, efN); c.lineTo(w - padR, efN);
        c.stroke();
        c.setLineDash([]);

        c.fillStyle = '#37e0a1';
        c.font = '600 9.5px Inter, sans-serif';
        c.textAlign = 'left';
        c.fillText('Eꜰₚ', padL + 6, efP - 7);
        c.textAlign = 'right';
        c.fillText('Eꜰₙ', w - padR - 6, efN - 7);

        // Barrier height annotation
        c.strokeStyle = 'rgba(205, 220, 255, 0.72)';
        c.lineWidth = 1.2;
        const ax = w - padR - 42;
        c.beginPath(); c.moveTo(ax, ecP); c.lineTo(ax, ecN); c.stroke();
        c.fillStyle = '#d4e2ff';
        c.font = '600 10px Inter, sans-serif';
        c.textAlign = 'center';
        c.fillText(`q(Vʙᵢ−V) = ${r.barrierV.toFixed(2)} eV`, midX, h - 8);
    }

    // ─── Diode Plot B: Live I-V Characteristic Curve ──────────────────────
    function drawDiodeIVPlot(c, w, h) {
        if (!diodeIVCache) diodeIVCache = sampleDiodeIV(diodeCfg, 110);
        const r = diodeRes;
        const padL = 50, padR = 14, padT = 14, padB = 22;
        const pw = w - padL - padR;
        const ph = h - padT - padB;

        // Asymmetric X mapping so both [-8 V..0] and [0..+1.5 V] are crystal clear!
        const vMin = -Math.max(diodeCfg.vbr + 1.5, 8.0);
        const vMax = 1.5;
        const zeroX = padL + pw * 0.56;
        const mapX = v => v >= 0
            ? zeroX + (v / vMax) * (w - padR - zeroX)
            : zeroX - (v / vMin) * (zeroX - padL);

        const iMax = 0.08; // 80 mA visual ceiling
        const zeroY = padT + ph * 0.62;
        const mapY = curr => {
            const clamped = clamp(curr, -iMax * 0.65, iMax);
            return clamped >= 0
                ? zeroY - (clamped / iMax) * (zeroY - padT)
                : zeroY + (Math.abs(clamped) / (iMax * 0.65)) * (padT + ph - zeroY);
        };

        // Grid & Axes
        c.strokeStyle = 'rgba(255,255,255,0.08)';
        c.lineWidth = 1;
        c.beginPath();
        c.moveTo(padL, zeroY); c.lineTo(w - padR, zeroY);
        c.moveTo(zeroX, padT); c.lineTo(zeroX, padT + ph);
        c.stroke();

        // Breakdown & Knee reference lines
        const brX = mapX(-diodeCfg.vbr);
        const kneeX = mapX(r.kneeV);
        c.setLineDash([3, 3]);
        c.strokeStyle = 'rgba(255, 107, 139, 0.45)';
        c.beginPath(); c.moveTo(brX, padT); c.lineTo(brX, padT + ph); c.stroke();
        c.strokeStyle = 'rgba(55, 224, 161, 0.45)';
        c.beginPath(); c.moveTo(kneeX, padT); c.lineTo(kneeX, padT + ph); c.stroke();
        c.setLineDash([]);

        // I-V Curve
        c.strokeStyle = '#5ce1ff';
        c.lineWidth = 2.2;
        c.beginPath();
        diodeIVCache.forEach((pt, idx) => {
            const x = mapX(pt.v);
            const y = mapY(pt.i);
            if (idx === 0) c.moveTo(x, y);
            else c.lineTo(x, y);
        });
        c.stroke();

        // Live Operating Point Marker
        const ox = clamp(mapX(r.va), padL, w - padR);
        const oy = clamp(mapY(r.current), padT, padT + ph);
        const dotCol = r.inBreakdown ? '#ff6b8b' : r.regimeKey === 'forward' ? '#37e0a1' : '#f6b944';
        c.save();
        c.shadowColor = dotCol;
        c.shadowBlur = 12;
        c.fillStyle = dotCol;
        c.beginPath(); c.arc(ox, oy, 5.2, 0, Math.PI * 2); c.fill();
        c.strokeStyle = '#ffffff'; c.lineWidth = 1.5; c.stroke();
        c.restore();

        // Axis labels
        c.font = '600 9.5px Inter, sans-serif';
        c.fillStyle = '#ff92ad'; c.textAlign = 'center';
        c.fillText(`−Vʙʀ`, brX, padT + ph + 13);
        c.fillStyle = '#75eec0';
        c.fillText(`Vγ ${r.kneeV.toFixed(2)}V`, kneeX, padT + ph + 13);
        c.fillStyle = '#9cb5cb'; c.textAlign = 'right';
        c.fillText('+80 mA', padL - 4, padT + 6);
        c.fillText('0', zeroX - 4, zeroY + 11);
        c.textAlign = 'left';
        c.fillText('Vₐ →', w - padR - 24, zeroY - 6);
    }

    // ─── BJT Plot A: IC vs VCE Output Characteristics ─────────────────────
    function drawBJTOutputPlot(c, w, h) {
        if (!bjtCurvesCache) bjtCurvesCache = sampleBJTOutputCurves(bjtCfg, 58);
        const r = bjtRes;
        const padL = 58, padR = 14, padT = 16, padB = 24;
        const pw = w - padL - padR;
        const ph = h - padT - padB;
        const vMax = 12.0;

        // Auto-scale Y neatly to cover curves + live operating point
        let maxIC = 0.012;
        for (const curve of bjtCurvesCache) {
            for (const p of curve.points) if (p.ic > maxIC) maxIC = p.ic;
        }
        if (r.ic > maxIC) maxIC = r.ic * 1.12;
        maxIC = Math.min(0.25, maxIC * 1.15);

        const mapX = v => padL + (clamp(v, 0, vMax) / vMax) * pw;
        const mapY = ic => padT + ph - (clamp(ic, 0, maxIC) / maxIC) * ph;

        // Shaded Saturation & Cutoff regions
        const satW = mapX(0.45) - padL;
        c.fillStyle = 'rgba(246, 185, 68, 0.10)';
        c.fillRect(padL, padT, satW, ph);
        c.fillStyle = 'rgba(148, 163, 184, 0.08)';
        c.fillRect(padL, padT + ph - 12, pw, 12);

        // Axes & grid
        c.strokeStyle = 'rgba(255,255,255,0.12)';
        c.lineWidth = 1;
        c.beginPath();
        c.moveTo(padL, padT); c.lineTo(padL, padT + ph); c.lineTo(w - padR, padT + ph);
        c.stroke();

        // Draw 5 V_BE family curves
        bjtCurvesCache.forEach((curve, idx) => {
            const isNear = Math.abs(curve.vbe - bjtCfg.vbe) < 0.025;
            c.strokeStyle = isNear ? '#5ce1ff' : `rgba(110, 175, 230, ${(0.28 + idx * 0.11).toFixed(2)})`;
            c.lineWidth = isNear ? 2.1 : 1.3;
            c.beginPath();
            curve.points.forEach((pt, j) => {
                const x = mapX(pt.vce), y = mapY(pt.ic);
                if (j === 0) c.moveTo(x, y); else c.lineTo(x, y);
            });
            c.stroke();
            const last = curve.points[curve.points.length - 1];
            if (idx % 2 === 0 || isNear) {
                c.fillStyle = isNear ? '#9ceeff' : '#809bb5';
                c.font = '500 8.5px Inter, sans-serif';
                c.textAlign = 'right';
                c.fillText(`${curve.vbe.toFixed(2)}V`, w - padR - 2, mapY(last.ic) - 4);
            }
        });

        // Live Q-Point marker
        const qx = mapX(r.vceApp);
        const qy = mapY(r.ic);
        const qCol = r.regionKey === 'active' ? '#37e0a1' : r.regionKey === 'saturation' ? '#f6b944' : '#ff6b8b';
        c.save();
        c.shadowColor = qCol; c.shadowBlur = 12;
        c.fillStyle = qCol;
        c.beginPath(); c.arc(qx, qy, 5.2, 0, Math.PI * 2); c.fill();
        c.strokeStyle = '#ffffff'; c.lineWidth = 1.5; c.stroke();
        c.restore();

        // Labels
        c.fillStyle = '#9bb6cc'; c.font = '600 9.5px Inter, sans-serif';
        c.textAlign = 'right';
        c.fillText(`${(maxIC * 1e3).toFixed(1)} mA`, padL - 5, padT + 7);
        c.fillText('0', padL - 5, padT + ph);
        c.textAlign = 'center';
        c.fillText(r.isPNP ? '|Vᴇᴄ| (V) →' : 'Vᴄᴇ (V) →', padL + pw * 0.5, h - 6);
        c.fillStyle = '#f6b944'; c.font = '600 8.5px Inter, sans-serif';
        c.textAlign = 'left';
        c.fillText('Sat', padL + 3, padT + 11);
    }

    // ─── BJT Plot B: E-B-C Spatial Energy Band Diagram ────────────────────
    function drawBJTBandPlot(c, w, h) {
        const r = bjtRes;
        const padL = 32, padR = 14, padT = 16, padB = 22;
        const pw = w - padL - padR;
        const ph = h - padT - padB;
        const xE = padL + pw * 0.30;
        const xB = padL + pw * 0.56;

        // Band heights reflect emitter injection barrier (barrierEB) and collector sweep drop (barrierCB)
        const ebStep = clamp((r.barrierEB / 1.4) * (ph * 0.34), 6, ph * 0.36);
        const cbDrop = clamp((r.barrierCB / 5.5) * (ph * 0.42), 5, ph * 0.46);
        const gapPx = 30;

        // For NPN, conduction electrons see an upward hill from E -> B, then steep waterfall down into C!
        const yBase = padT + 16;
        const yEmit = clamp(yBase + ebStep, padT + 20, h - padB - gapPx - 6);
        const yColl = clamp(yBase + cbDrop, padT + 18, h - padB - gapPx - 4);

        const drawProfile = (off, color, label) => {
            c.strokeStyle = color;
            c.lineWidth = 2.0;
            c.beginPath();
            c.moveTo(padL, yEmit + off);
            c.lineTo(xE - 10, yEmit + off);
            c.bezierCurveTo(xE, yEmit + off, xE + 2, yBase + off, xE + 12, yBase + off);
            c.lineTo(xB - 10, yBase + off);
            c.bezierCurveTo(xB + 2, yBase + off, xB + 8, yColl + off, xB + 22, yColl + off);
            c.lineTo(w - padR, yColl + off);
            c.stroke();
            c.fillStyle = color; c.font = '600 10px Inter, sans-serif'; c.textAlign = 'right';
            c.fillText(label, padL - 5, yEmit + off + 3);
        };

        // Subtle region column guides
        c.fillStyle = 'rgba(139, 157, 255, 0.08)';
        c.fillRect(xE - 6, padT, 16, ph);
        c.fillRect(xB - 6, padT, 24, ph);

        drawProfile(0, '#3dd9ff', 'Eᴄ');
        drawProfile(gapPx, '#f6b944', 'Eᴠ');

        // Region captions
        c.fillStyle = '#9bb6cc'; c.font = '600 9.5px Inter, sans-serif'; c.textAlign = 'center';
        c.fillText(r.isPNP ? 'Emitter (p⁺)' : 'Emitter (n⁺)', (padL + xE) / 2, h - 7);
        c.fillText(r.isPNP ? 'Base (n)' : 'Base (p)', (xE + xB) / 2, h - 7);
        c.fillText(r.isPNP ? 'Collector (p)' : 'Collector (n)', (xB + w - padR) / 2, h - 7);
    }

    // ═══════════════════════════════════════════════════════════════════════
    // UI SYNC, PRESETS, LEGENDS, KPIS & PHYSICS REFERENCE
    // ═══════════════════════════════════════════════════════════════════════
    const MODE_META = {
        bulk: {
            eyebrow: 'SEMICONDUCTOR PHYSICS · CONTINUOUS CARRIER DYNAMICS',
            title: 'Doped Semiconductor Crystal',
            subtitle: 'Adjust crystal material, donor/acceptor doping, temperature, and electric field to watch glowing electrons and holes drift at 60 FPS.',
            stageEyebrow: 'BULK TRANSPORT & DOPING',
            stageTitle: 'Continuous Carrier Drift & Thermal Excitation',
            plotATitle: 'Energy Band Diagram', plotASub: 'Eᴄ · Eꜰ · Eᴠ',
            plotACaption: 'Fermi level shifts toward Eᴄ for N-type and toward Eᴠ for P-type; heat excites carriers across Eɢ.',
            plotBTitle: 'Carrier Concentrations & Current Share', plotBSub: 'Log₁₀ scale · cm⁻³',
            plotBCaption: 'Mass-action equilibrium holds: n · p = nᵢ², while total current splits by nμₙ vs pμₚ.',
            legend: `
                <span><i class="dot free"></i> Free electron (e⁻)</span>
                <span><i class="dot hole"></i> Mobile hole (h⁺)</span>
                <span><i class="dot lattice"></i> Vibrating crystal atom</span>
                <span><i class="dopant-symbol">P⁺</i> Fixed donor ion</span>
                <span><i class="dopant-symbol acceptor-symbol">B⁻</i> Fixed acceptor ion</span>`,
            presets: [
                { id: 'bulk-cold',  label: 'Cold · 77 K' },
                { id: 'bulk-room',  label: 'Intrinsic · 300 K' },
                { id: 'bulk-hot',   label: 'Hot · 620 K' },
                { id: 'bulk-ntype', label: 'N-Type + Drift' },
                { id: 'bulk-ptype', label: 'P-Type + Drift' },
                { id: 'bulk-comp',  label: 'Compensated' }
            ]
        },
        diode: {
            eyebrow: 'PN JUNCTION PHYSICS · DEPLETION LAYER & SHOCKLEY TRANSPORT',
            title: 'PN Junction Diode',
            subtitle: 'Sweep applied bias from reverse breakdown to forward conduction and vary P/N doping asymmetry to watch the depletion barrier and I–V curve respond live.',
            stageEyebrow: 'REAL-TIME SPACE-CHARGE & CARRIER INJECTION',
            stageTitle: 'PN Junction Cross-Section',
            plotATitle: 'Spatial Energy Band Bending', plotASub: 'Eᴄ(x) · Eᴠ(x) · Eꜰ',
            plotACaption: 'Forward bias lowers the q(Vʙᵢ − Vₐ) potential barrier; reverse bias raises it and widens the depletion zone.',
            plotBTitle: 'Live I–V Characteristic Curve', plotBSub: 'Shockley + Breakdown',
            plotBCaption: 'Glowing dot tracks the live operating point across reverse breakdown, blocking, knee Vγ, and forward conduction.',
            legend: `
                <span><i class="dot hole"></i> P-region holes (h⁺)</span>
                <span><i class="dot free"></i> N-region electrons (e⁻)</span>
                <span><i class="dot depletion"></i> Depletion zone (W)</span>
                <span><i class="dopant-symbol acceptor-symbol">−</i> Fixed B⁻ ion</span>
                <span><i class="dopant-symbol">+</i> Fixed P⁺ ion</span>`,
            presets: [
                { id: 'diode-eq',   label: 'Equilibrium (0 V)' },
                { id: 'diode-rev',  label: 'Reverse Bias (−3 V)' },
                { id: 'diode-knee', label: 'Knee Threshold' },
                { id: 'diode-fwd',  label: 'Forward (+0.85 V)' },
                { id: 'diode-brk',  label: 'Breakdown (−7 V)' },
                { id: 'diode-asym', label: 'Asymmetric P⁺N' }
            ]
        },
        bjt: {
            eyebrow: 'BIPOLAR JUNCTION TRANSISTOR · EBERS–MOLL & EARLY EFFECT',
            title: 'Bipolar Junction Transistor (NPN / PNP)',
            subtitle: 'Explore Emitter injection, Base recombination, Collector sweep, and Early-effect base narrowing across Cutoff, Forward-Active, Saturation, and Reverse-Active regimes.',
            stageEyebrow: 'THREE-REGION CARRIER TRANSPORT & AMPLIFICATION',
            stageTitle: 'NPN Bipolar Junction Transistor',
            plotATitle: 'Output Characteristics (Iᴄ vs Vᴄᴇ)', plotASub: '5 Vʙᴇ curves + Q-point',
            plotACaption: 'Operating point moves live across Cutoff, Saturation knee, and the sloped Active (Early-effect) amplifier region.',
            plotBTitle: 'E–B–C Energy Band Profile', plotBSub: 'Injection barrier & Collector drop',
            plotBCaption: 'Forward EBJ lowers the Emitter barrier; reverse CBJ creates a steep potential drop sweeping ~99% of carriers into Collector.',
            legend: `
                <span><i class="dot free"></i> Electrons (e⁻)</span>
                <span><i class="dot hole"></i> Holes (h⁺)</span>
                <span><i class="dot depletion"></i> EBJ &amp; CBJ depletion zones</span>`,
            presets: [
                { id: 'bjt-active', label: 'Active (Amplifier)' },
                { id: 'bjt-cutoff', label: 'Cutoff (OFF)' },
                { id: 'bjt-sat',    label: 'Saturation (Switch)' },
                { id: 'bjt-thin',   label: 'Thin Base (High β)' },
                { id: 'bjt-early',  label: 'Early Effect (11 V)' },
                { id: 'bjt-rev',    label: 'Reverse-Active' }
            ]
        }
    };

    function setBadge(text, tone) {
        const el = $('regimeBadge');
        el.textContent = text;
        el.className = `type-badge tone-${tone}`;
    }

    function setKPI(idx, label, val, sub) {
        $(`kpiLabel${idx}`).textContent = label;
        $(`kpiVal${idx}`).textContent = val;
        $(`kpiSub${idx}`).textContent = sub;
    }

    function updateSliderFills() {
        document.querySelectorAll('input[type="range"]').forEach(inp => {
            const min = Number(inp.min), max = Number(inp.max), val = Number(inp.value);
            const pct = max > min ? ((val - min) / (max - min)) * 100 : 0;
            inp.style.setProperty('--fill', `${clamp(pct, 0, 100)}%`);
        });
    }

    function refreshAll() {
        if (activeMode === 'bulk') {
            bulkRes = solve(bulkCfg);
            const mat = MATERIALS[bulkCfg.material] || MATERIALS.si;
            $('heroTag').textContent = `${mat.name} (${mat.symbol}) · 60 FPS Carrier Stream`;
            $('bulkTempOut').textContent = `${bulkCfg.temperature} K`;
            $('bulkDonorOut').textContent = bulkCfg.donor > 0 ? `${sci(density(bulkCfg.donor), 1)} cm⁻³` : 'Off';
            $('bulkAcceptorOut').textContent = bulkCfg.acceptor > 0 ? `${sci(density(bulkCfg.acceptor), 1)} cm⁻³` : 'Off';
            $('bulkVoltOut').textContent = fmtVolt(bulkCfg.voltage);

            const isN = bulkCfg.donor > bulkCfg.acceptor;
            const isP = bulkCfg.acceptor > bulkCfg.donor;
            const isComp = bulkCfg.donor > 0 && bulkCfg.donor === bulkCfg.acceptor;
            if (isN) setBadge('N-Type · Electron Majority', 'cyan');
            else if (isP) setBadge('P-Type · Hole Majority', 'amber');
            else if (isComp) setBadge('Compensated (Nᴅ = Nₐ)', 'muted');
            else setBadge('Intrinsic (n = p = nᵢ)', 'green');

            $('bulkDopingHint').textContent = bulkCfg.dopingMode === 'intrinsic'
                ? 'Pure intrinsic crystal: thermal energy generates equal populations of free electrons and holes (n = p = nᵢ).'
                : bulkCfg.dopingMode === 'donor'
                    ? 'Phosphorus (Group V) donates free conduction electrons while leaving fixed positive P⁺ donor ions.'
                    : bulkCfg.dopingMode === 'acceptor'
                        ? 'Boron (Group III) creates mobile valence-band holes while leaving fixed negative B⁻ acceptor ions.'
                        : 'Both donors and acceptors are present; net majority carrier type follows Nᴅ − Nₐ.';

            $('bulkFieldHint').textContent = bulkCfg.power && Math.abs(bulkCfg.voltage) > 0.01
                ? `Field ${bulkRes.field > 0 ? '→' : '←'} (${fmtField(bulkRes.field)}): e⁻ drifts ${bulkRes.field > 0 ? '←' : '→'}, h⁺ drifts ${bulkRes.field > 0 ? '→' : '←'}.`
                : 'Voltage off: thermal motion continues with zero net drift current.';

            $('insightText').textContent = bulkCfg.power && Math.abs(bulkCfg.voltage) > 0.01
                ? `${mat.name} at ${bulkCfg.temperature} K: σ = ${sci(bulkRes.sigma, 2)} S/cm · I = ${fmtCurrent(bulkRes.current)} · v_d(e⁻) = ${sci(bulkRes.vdN, 1)} cm/s.`
                : `${mat.name} at ${bulkCfg.temperature} K: n = ${sci(bulkRes.n, 2)} cm⁻³, p = ${sci(bulkRes.p, 2)} cm⁻³. Enable bias voltage to drive drift.`;

            setKPI(1, 'Free Electrons (n)', `${sci(bulkRes.n, 2)}`, 'cm⁻³ · Conduction band');
            setKPI(2, 'Mobile Holes (p)', `${sci(bulkRes.p, 2)}`, 'cm⁻³ · Valence band');
            setKPI(3, 'Conductivity (σ)', `${sci(bulkRes.sigma, 2)} S/cm`, `ρ = ${sci(bulkRes.rho, 2)} Ω·cm`);
            setKPI(4, 'Total Current (I)', fmtCurrent(bulkRes.current), bulkCfg.power ? `E = ${fmtField(bulkRes.field)}` : 'Bias voltage off');

            $('physicalReadouts').innerHTML = [
                ['Material & Bandgap Eɢ', `${mat.name} (${mat.eg.toFixed(2)} eV)`],
                ['Intrinsic density nᵢ', `${sci(bulkRes.ni)} cm⁻³`],
                ['Electron mobility μₙ', `${bulkRes.muN.toFixed(0)} cm²/(V·s)`],
                ['Hole mobility μₚ', `${bulkRes.muP.toFixed(0)} cm²/(V·s)`],
                ['Electron current Iₙ', fmtCurrent(bulkRes.in)],
                ['Hole current Iₚ', fmtCurrent(bulkRes.ip)],
                ['Fermi shift Eꜰ − Eᵢ', `${bulkRes.fermi >= 0 ? '+' : ''}${bulkRes.fermi.toFixed(3)} eV`],
                ['Dopant ionization', `${(bulkRes.fraction * 100).toFixed(1)}%`]
            ].map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('');

            $('equationsBlock').innerHTML = 'n · p = nᵢ²<br>n − p = Nᴅ⁺ − Nₐ⁻<br>σ = q(nμₙ + pμₚ) · ρ = 1 / σ<br>J = (q n μₙ + q p μₚ) E · I = J · A';
            $('equationsNote').textContent = 'Continuous bulk transport model combining mass-action equilibrium, smooth dopant freeze-out, temperature- and impurity-limited mobility, and Drude-like drift velocities.';
        } else if (activeMode === 'diode') {
            diodeRes = solveDiode(diodeCfg);
            diodeIVCache = null; // refresh curve
            const r = diodeRes;
            $('heroTag').textContent = `${r.materialName} PN Junction · Vγ ≈ ${r.kneeV.toFixed(2)} V`;
            $('diodeBiasOut').textContent = fmtVolt(diodeCfg.bias);
            $('diodeNaOut').textContent = `10${sup(diodeCfg.naExp.toFixed(1))} cm⁻³`;
            $('diodeNdOut').textContent = `10${sup(diodeCfg.ndExp.toFixed(1))} cm⁻³`;
            $('diodeTempOut').textContent = `${diodeCfg.temperature} K`;
            $('diodeVbrOut').textContent = `${diodeCfg.vbr.toFixed(1)} V`;
            $('diodeRsOut').textContent = `${diodeCfg.rs.toFixed(0)} Ω`;

            const toneMap = { forward: 'green', subthreshold: 'cyan', eq: 'muted', reverse: 'amber', breakdown: 'rose' };
            setBadge(r.regime, toneMap[r.regimeKey] || 'muted');

            $('insightText').textContent = r.regimeKey === 'forward'
                ? `Forward bias (${fmtVolt(r.va)}) shrinks depletion to ${r.wUm.toFixed(2)} µm — majority carriers stream across the lowered ${r.barrierV.toFixed(2)} V barrier.`
                : r.regimeKey === 'breakdown'
                    ? `Avalanche breakdown! High peak field (${fmtField(r.eMax)}) triggers reverse conduction of ${fmtCurrent(r.current)}.`
                    : r.regimeKey === 'reverse'
                        ? `Reverse bias (${fmtVolt(r.va)}) widens depletion to ${r.wUm.toFixed(2)} µm, blocking majority diffusion (Cⱼ drops to ${fmtCap(r.cjF)}).`
                        : `Equilibrium: built-in potential Vʙᵢ = ${r.vbi.toFixed(2)} V balances diffusion against drift with zero net current.`;

            setKPI(1, 'Diode Current (Iᴅ)', fmtCurrent(r.current), `Power P = ${fmtPower(r.power)}`);
            setKPI(2, 'Depletion Width (W)', `${r.wUm.toFixed(2)} µm`, `xₚ ${r.xpUm.toFixed(2)} · xₙ ${r.xnUm.toFixed(2)} µm`);
            setKPI(3, 'Barrier & Peak Field', `${r.barrierV.toFixed(2)} V`, `Eₘₐₓ = ${fmtField(r.eMax)}`);
            setKPI(4, 'Junction Capacitance', fmtCap(r.cjF), `Vʙᵢ = ${r.vbi.toFixed(2)} V · Vγ ≈ ${r.kneeV.toFixed(2)} V`);

            $('physicalReadouts').innerHTML = [
                ['Material & Bandgap', `${r.materialName} (${r.eg.toFixed(2)} eV)`],
                ['Thermal Voltage Vᴛ', `${(r.vt * 1e3).toFixed(2)} mV`],
                ['Built-in Potential Vʙᵢ', `${r.vbi.toFixed(3)} V`],
                ['Internal Junction Vⱼ', fmtVolt(r.vj, 3)],
                ['Reverse Saturation Iₛ', fmtCurrent(r.isat)],
                ['P / N Depletion (xₚ / xₙ)', `${r.xpUm.toFixed(3)} / ${r.xnUm.toFixed(3)} µm`],
                ['Dynamic Resistance r_d', Number.isFinite(r.dynamicR) ? `${r.dynamicR.toFixed(1)} Ω` : '∞ (Blocking)'],
                ['Breakdown Voltage −Vʙʀ', `−${r.vbr.toFixed(1)} V`]
            ].map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('');

            $('equationsBlock').innerHTML = 'Vʙᵢ = (kT/q) · ln(Nₐ Nᴅ / nᵢ²)<br>W = √[ (2εₛ/q)(1/Nₐ + 1/Nᴅ)(Vʙᵢ − Vⱼ) ]<br>Nₐ · xₚ = Nᴅ · xₙ   ·   Cⱼ = εₛ A / W<br>Iᴅ = Iₛ (e^(Vⱼ / nVᴛ) − 1)  with  Vₐ = Vⱼ + Iᴅ Rₛ';
            $('equationsNote').textContent = 'Self-consistent abrupt PN junction model solving Shockley diode transport with series resistance Rₛ and smooth Zener/avalanche reverse breakdown.';
        } else {
            bjtRes = solveBJT(bjtCfg);
            bjtCurvesCache = null;
            const r = bjtRes;
            const isPNP = r.isPNP;

            $('stageTitle').textContent = isPNP ? 'PNP Bipolar Junction Transistor (p⁺–n–p)' : 'NPN Bipolar Junction Transistor (n⁺–p–n)';
            $('plotATitle').textContent = isPNP ? 'Output Characteristics (Iᴄ vs |Vᴇᴄ|)' : 'Output Characteristics (Iᴄ vs Vᴄᴇ)';
            $('plotASub').textContent = isPNP ? '5 Vᴇʙ curves + Q-point' : '5 Vʙᴇ curves + Q-point';
            $('heroTag').textContent = `${isPNP ? 'PNP' : 'NPN'} Silicon BJT · β_F = ${r.betaF.toFixed(0)}`;
            $('bjtPolOut').textContent = isPNP ? 'PNP' : 'NPN';
            $('btnNPN').setAttribute('aria-pressed', String(!isPNP));
            $('btnPNP').setAttribute('aria-pressed', String(isPNP));
            $('bjtVbeLabel').textContent = isPNP ? 'Emitter–Base (Vᴇʙ)' : 'Base–Emitter (Vʙᴇ)';
            $('bjtVceLabel').textContent = isPNP ? 'Emitter–Collector (Vᴇᴄ)' : 'Collector–Emitter (Vᴄᴇ)';
            $('bjtVbeOut').textContent = fmtVolt(bjtCfg.vbe);
            $('bjtVceOut').textContent = fmtVolt(bjtCfg.vce);
            $('bjtWbOut').textContent = `${bjtCfg.baseWidth.toFixed(2)} µm`;
            $('bjtNeOut').textContent = `10${sup(bjtCfg.neExp.toFixed(1))} cm⁻³`;
            $('bjtNbOut').textContent = `10${sup(bjtCfg.nbExp.toFixed(1))} cm⁻³`;
            $('bjtBetaOut').textContent = `${bjtCfg.betaNominal}`;
            $('bjtVaOut').textContent = `${bjtCfg.earlyVoltage} V`;
            $('bjtTempOut').textContent = `${bjtCfg.temperature} K`;
            $('bjtBiasHint').textContent = isPNP
                ? 'In PNP, positive Vᴇʙ forward-biases the p⁺ Emitter so holes inject across the thin n Base and sweep into the p Collector.'
                : 'In NPN, positive Vʙᴇ forward-biases the n⁺ Emitter so electrons inject across the thin p Base and sweep into the n Collector.';

            const toneMap = { active: 'green', saturation: 'amber', cutoff: 'muted', reverse: 'rose' };
            setBadge(r.region, toneMap[r.regionKey] || 'muted');

            $('insightText').textContent = r.regionKey === 'active'
                ? `${r.polarity.toUpperCase()} Active Amplifier: small Iʙ (${fmtCurrent(r.ib)}) controls Iᴄ = ${fmtCurrent(r.ic)} (β_eff = ${r.effectiveGain.toFixed(1)}, α = ${r.alphaF.toFixed(3)}).`
                : r.regionKey === 'saturation'
                    ? `${r.polarity.toUpperCase()} Saturated Switch: both EBJ & CBJ are forward-biased; collector current saturates at ${fmtCurrent(r.ic)}.`
                    : r.regionKey === 'reverse'
                        ? `Reverse-Active: Collector acts as weak emitter with low gain βʀ = ${r.betaR.toFixed(1)} and higher base recombination.`
                        : `Cutoff (OFF): Emitter–Base barrier blocks injection — virtually zero collector current.`;

            setKPI(1, 'Collector Current (Iᴄ)', fmtCurrent(r.ic), `gₘ = ${(r.gm * 1e3).toFixed(1)} mS`);
            setKPI(2, 'Base Current (Iʙ)', fmtCurrent(r.ib), `Recomb. loss = ${(r.recombFrac * 100).toFixed(2)}%`);
            setKPI(3, 'Emitter Current (Iᴇ)', fmtCurrent(r.ie), 'Exact KCL: Iᴇ = Iʙ + Iᴄ');
            setKPI(4, 'Current Gain (β)', r.regionKey === 'cutoff' ? `β_F = ${r.betaF.toFixed(0)}` : `${r.effectiveGain.toFixed(1)}`, `α_F = ${r.alphaF.toFixed(3)} · Wʙ,eff = ${r.wbEffUm.toFixed(2)} µm`);

            $('physicalReadouts').innerHTML = [
                ['Polarity & Region', `${r.polarity.toUpperCase()} · ${r.region}`],
                ['Signed Vʙᴇ / Vᴄᴇ', `${fmtVolt(r.vbeSigned)} / ${fmtVolt(r.vceSigned)}`],
                ['Signed Vʙᴄ', fmtVolt(r.vbcSigned)],
                ['Forward Gain β_F / α_F', `${r.betaF.toFixed(1)} / ${r.alphaF.toFixed(4)}`],
                ['Reverse Gain β_R', `${r.betaR.toFixed(2)}`],
                ['EBJ / CBJ Depletion', `${r.wEBUm.toFixed(2)} µm / ${r.wCBUm.toFixed(2)} µm`],
                ['Neutral Base Wʙ,eff', `${r.wbEffUm.toFixed(2)} µm (of ${r.wbUm.toFixed(2)} µm)`],
                ['Power Dissipation Pᴅ', fmtPower(r.power)]
            ].map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('');

            $('equationsBlock').innerHTML = 'Iᴄ = Iₛ(e^(Vʙᴇ/Vᴛ)−1)(1 + Vᴄᴇ/Vᴀ) − Iₛ(e^(Vʙᴄ/Vᴛ)−1)(1 + 1/βʀ)<br>Iʙ = Iꜰ / βꜰ + Iʀ / βʀ   ·   Iᴇ = Iʙ + Iᴄ<br>αꜰ = βꜰ / (βꜰ + 1)   ·   gₘ = Iᴄ / Vᴛ';
            $('equationsNote').textContent = 'Coupled Ebers–Moll BJT model with Early-effect base-width modulation (Vᴀ), doping/geometry-coupled forward gain βꜰ(Wʙ, Nᴇ/Nʙ), and NPN/PNP polarity support.';
        }
        updateSliderFills();
    }

    function applyMode(mode) {
        activeMode = mode;
        const meta = MODE_META[mode];
        $('tabBulk').setAttribute('aria-selected', String(mode === 'bulk'));
        $('tabDiode').setAttribute('aria-selected', String(mode === 'diode'));
        $('tabBJT').setAttribute('aria-selected', String(mode === 'bjt'));

        $('controlsBulk').hidden  = mode !== 'bulk';
        $('controlsDiode').hidden = mode !== 'diode';
        $('controlsBJT').hidden   = mode !== 'bjt';

        $('heroEyebrow').textContent = meta.eyebrow;
        $('heroTitle').textContent = meta.title;
        $('heroSubtitle').textContent = meta.subtitle;
        $('stageEyebrow').textContent = meta.stageEyebrow;
        $('stageTitle').textContent = meta.stageTitle;
        $('plotATitle').textContent = meta.plotATitle;
        $('plotASub').textContent = meta.plotASub;
        $('plotACaption').textContent = meta.plotACaption;
        $('plotBTitle').textContent = meta.plotBTitle;
        $('plotBSub').textContent = meta.plotBSub;
        $('plotBCaption').textContent = meta.plotBCaption;
        $('legendBar').innerHTML = meta.legend;

        $('presetBar').innerHTML = `<span>Presets</span>` + meta.presets
            .map(p => `<button type="button" data-preset="${p.id}">${p.label}</button>`).join('');
        $('presetBar').querySelectorAll('button').forEach(btn => {
            btn.addEventListener('click', () => applyPreset(btn.dataset.preset));
        });

        syncControlValues();
        refreshAll();
        if (mode === 'bulk') { rebuildBulkLattice(); syncBulkPopulation(); }
        if (mode === 'diode') initDiodeCarriers();
        if (mode === 'bjt') initBJTCarriers();
    }

    function syncControlValues() {
        // Bulk
        $('bulkMaterialSelect').value = bulkCfg.material;
        $('bulkTempSlider').value = bulkCfg.temperature;
        $('bulkDopingSelect').value = bulkCfg.dopingMode;
        $('bulkDonorSlider').value = bulkCfg.donor;
        $('bulkAcceptorSlider').value = bulkCfg.acceptor;
        $('bulkPowerToggle').checked = bulkCfg.power;
        $('bulkVoltSlider').value = bulkCfg.voltage;
        $('bulkDonorWrap').hidden = bulkCfg.dopingMode !== 'donor' && bulkCfg.dopingMode !== 'both';
        $('bulkAcceptorWrap').hidden = bulkCfg.dopingMode !== 'acceptor' && bulkCfg.dopingMode !== 'both';

        // Diode
        $('diodeBiasSlider').value = diodeCfg.bias;
        $('diodeMaterialSelect').value = diodeCfg.material;
        $('diodeNaSlider').value = diodeCfg.naExp;
        $('diodeNdSlider').value = diodeCfg.ndExp;
        $('diodeTempSlider').value = diodeCfg.temperature;
        $('diodeVbrSlider').value = diodeCfg.vbr;
        $('diodeRsSlider').value = diodeCfg.rs;

        // BJT
        $('bjtVbeSlider').value = bjtCfg.vbe;
        $('bjtVceSlider').value = bjtCfg.vce;
        $('bjtWbSlider').value = bjtCfg.baseWidth;
        $('bjtNeSlider').value = bjtCfg.neExp;
        $('bjtNbSlider').value = bjtCfg.nbExp;
        $('bjtBetaSlider').value = bjtCfg.betaNominal;
        $('bjtVaSlider').value = bjtCfg.earlyVoltage;
        $('bjtTempSlider').value = bjtCfg.temperature;

        $('pauseBtn').textContent = paused ? '▶ Play' : 'Ⅱ Pause';
        $('pauseBtn').setAttribute('aria-pressed', String(paused));
        $('reducedMotionToggle').checked = paused;
    }

    function applyPreset(id) {
        if (id.startsWith('bulk-')) {
            bulkCfg = { ...BULK_DEFAULTS };
            if (id === 'bulk-cold')  { bulkCfg.temperature = 77;  bulkCfg.dopingMode = 'intrinsic'; bulkCfg.donor = 0; bulkCfg.acceptor = 0; bulkCfg.power = false; }
            if (id === 'bulk-room')  { bulkCfg.temperature = 300; bulkCfg.dopingMode = 'intrinsic'; bulkCfg.donor = 0; bulkCfg.acceptor = 0; bulkCfg.power = false; }
            if (id === 'bulk-hot')   { bulkCfg.temperature = 620; bulkCfg.dopingMode = 'intrinsic'; bulkCfg.donor = 0; bulkCfg.acceptor = 0; bulkCfg.power = true; bulkCfg.voltage = 0.7; }
            if (id === 'bulk-ntype') { bulkCfg.temperature = 300; bulkCfg.dopingMode = 'donor'; bulkCfg.donor = 45; bulkCfg.acceptor = 0; bulkCfg.power = true; bulkCfg.voltage = 0.8; }
            if (id === 'bulk-ptype') { bulkCfg.temperature = 300; bulkCfg.dopingMode = 'acceptor'; bulkCfg.donor = 0; bulkCfg.acceptor = 45; bulkCfg.power = true; bulkCfg.voltage = 0.8; }
            if (id === 'bulk-comp')  { bulkCfg.temperature = 340; bulkCfg.dopingMode = 'both'; bulkCfg.donor = 36; bulkCfg.acceptor = 36; bulkCfg.power = true; bulkCfg.voltage = 0.6; }
            syncControlValues(); refreshAll(); rebuildBulkLattice(); syncBulkPopulation();
        } else if (id.startsWith('diode-')) {
            diodeCfg = { ...DIODE_DEFAULTS };
            if (id === 'diode-eq')   diodeCfg.bias = 0.0;
            if (id === 'diode-rev')  diodeCfg.bias = -3.0;
            if (id === 'diode-knee') diodeCfg.bias = 0.64;
            if (id === 'diode-fwd')  diodeCfg.bias = 0.85;
            if (id === 'diode-brk')  { diodeCfg.bias = -7.0; diodeCfg.vbr = 6.0; }
            if (id === 'diode-asym') { diodeCfg.bias = -2.0; diodeCfg.naExp = 17.8; diodeCfg.ndExp = 14.8; }
            syncControlValues(); refreshAll(); initDiodeCarriers();
        } else if (id.startsWith('bjt-')) {
            const pol = bjtCfg.polarity;
            bjtCfg = { ...BJT_DEFAULTS, polarity: pol };
            if (id === 'bjt-active') { bjtCfg.vbe = 0.72; bjtCfg.vce = 5.0; }
            if (id === 'bjt-cutoff') { bjtCfg.vbe = 0.10; bjtCfg.vce = 5.0; }
            if (id === 'bjt-sat')    { bjtCfg.vbe = 0.82; bjtCfg.vce = 0.15; }
            if (id === 'bjt-thin')   { bjtCfg.vbe = 0.72; bjtCfg.vce = 5.0; bjtCfg.baseWidth = 0.35; bjtCfg.neExp = 19.4; bjtCfg.betaNominal = 160; }
            if (id === 'bjt-early')  { bjtCfg.vbe = 0.72; bjtCfg.vce = 11.0; bjtCfg.earlyVoltage = 35; }
            if (id === 'bjt-rev')    { bjtCfg.vbe = -0.50; bjtCfg.vce = -1.25; }
            syncControlValues(); refreshAll(); initBJTCarriers();
        }
    }

    // ─── Event Wiring ─────────────────────────────────────────────────────
    $('tabBulk').addEventListener('click', () => applyMode('bulk'));
    $('tabDiode').addEventListener('click', () => applyMode('diode'));
    $('tabBJT').addEventListener('click', () => applyMode('bjt'));

    $('resetBtn').addEventListener('click', () => {
        if (activeMode === 'bulk')  bulkCfg = { ...BULK_DEFAULTS };
        if (activeMode === 'diode') diodeCfg = { ...DIODE_DEFAULTS };
        if (activeMode === 'bjt')   bjtCfg = { ...BJT_DEFAULTS };
        applyMode(activeMode);
    });

    $('pauseBtn').addEventListener('click', () => { paused = !paused; syncControlValues(); });
    $('speedSelect').addEventListener('change', e => { speed = Number(e.target.value) || 1; });
    $('reducedMotionToggle').addEventListener('change', e => { paused = e.target.checked; syncControlValues(); });
    $('contrastToggle').addEventListener('change', e => document.body.classList.toggle('high-contrast', e.target.checked));

    // Bulk listeners
    $('bulkMaterialSelect').addEventListener('change', e => { bulkCfg.material = e.target.value; refreshAll(); });
    $('bulkTempSlider').addEventListener('input', e => { bulkCfg.temperature = Number(e.target.value); refreshAll(); });
    $('bulkRoomBtn').addEventListener('click', () => { bulkCfg.temperature = 300; syncControlValues(); refreshAll(); });
    $('bulkDopingSelect').addEventListener('change', e => {
        const m = e.target.value;
        bulkCfg.dopingMode = m;
        bulkCfg.donor = (m === 'donor' || m === 'both') ? (bulkCfg.donor || 41) : 0;
        bulkCfg.acceptor = (m === 'acceptor' || m === 'both') ? (bulkCfg.acceptor || 41) : 0;
        syncControlValues(); refreshAll(); rebuildBulkLattice(); syncBulkPopulation();
    });
    $('bulkDonorSlider').addEventListener('input', e => { bulkCfg.donor = Number(e.target.value); refreshAll(); rebuildBulkLattice(); });
    $('bulkAcceptorSlider').addEventListener('input', e => { bulkCfg.acceptor = Number(e.target.value); refreshAll(); rebuildBulkLattice(); });
    $('bulkPowerToggle').addEventListener('change', e => { bulkCfg.power = e.target.checked; refreshAll(); });
    $('bulkVoltSlider').addEventListener('input', e => { bulkCfg.voltage = Number(e.target.value); refreshAll(); });
    $('bulkReverseBtn').addEventListener('click', () => { bulkCfg.voltage = bulkCfg.voltage === 0 ? -0.6 : -bulkCfg.voltage; syncControlValues(); refreshAll(); });

    // Diode listeners
    $('diodeBiasSlider').addEventListener('input', e => { diodeCfg.bias = Number(e.target.value); refreshAll(); });
    $('diodeEqBtn').addEventListener('click', () => { diodeCfg.bias = 0.0; syncControlValues(); refreshAll(); });
    $('diodeFwdBtn').addEventListener('click', () => { diodeCfg.bias = 0.80; syncControlValues(); refreshAll(); });
    $('diodeMaterialSelect').addEventListener('change', e => { diodeCfg.material = e.target.value; refreshAll(); });
    $('diodeNaSlider').addEventListener('input', e => { diodeCfg.naExp = Number(e.target.value); refreshAll(); });
    $('diodeNdSlider').addEventListener('input', e => { diodeCfg.ndExp = Number(e.target.value); refreshAll(); });
    $('diodeTempSlider').addEventListener('input', e => { diodeCfg.temperature = Number(e.target.value); refreshAll(); });
    $('diodeVbrSlider').addEventListener('input', e => { diodeCfg.vbr = Number(e.target.value); refreshAll(); });
    $('diodeRsSlider').addEventListener('input', e => { diodeCfg.rs = Number(e.target.value); refreshAll(); });

    // BJT listeners
    $('btnNPN').addEventListener('click', () => { bjtCfg.polarity = 'npn'; refreshAll(); initBJTCarriers(); });
    $('btnPNP').addEventListener('click', () => { bjtCfg.polarity = 'pnp'; refreshAll(); initBJTCarriers(); });
    $('bjtVbeSlider').addEventListener('input', e => { bjtCfg.vbe = Number(e.target.value); refreshAll(); });
    $('bjtVceSlider').addEventListener('input', e => { bjtCfg.vce = Number(e.target.value); refreshAll(); });
    $('bjtWbSlider').addEventListener('input', e => { bjtCfg.baseWidth = Number(e.target.value); refreshAll(); });
    $('bjtNeSlider').addEventListener('input', e => { bjtCfg.neExp = Number(e.target.value); refreshAll(); });
    $('bjtNbSlider').addEventListener('input', e => { bjtCfg.nbExp = Number(e.target.value); refreshAll(); });
    $('bjtBetaSlider').addEventListener('input', e => { bjtCfg.betaNominal = Number(e.target.value); refreshAll(); });
    $('bjtVaSlider').addEventListener('input', e => { bjtCfg.earlyVoltage = Number(e.target.value); refreshAll(); });
    $('bjtTempSlider').addEventListener('input', e => { bjtCfg.temperature = Number(e.target.value); refreshAll(); });

    // ─── Main 60 FPS Animation Loop ───────────────────────────────────────
    let prevNow = performance.now();
    function frame(now) {
        const dtRaw = Math.min((now - prevNow) / 1000, 0.05);
        prevNow = now;
        const dt = dtRaw * speed;

        if (!paused && !document.hidden) {
            simTime += dt;
            if (activeMode === 'bulk') stepBulk(dt);
            else if (activeMode === 'diode') stepDiode(dt);
            else stepBJT(dt);
        }

        const s = sizes.get(simCanvas);
        if (s) {
            simCtx.clearRect(0, 0, s.w, s.h);
            if (activeMode === 'bulk') drawBulk(simCtx, s.w, s.h);
            else if (activeMode === 'diode') drawDiode(simCtx, s.w, s.h);
            else drawBJT(simCtx, s.w, s.h);
        }
        drawPlots();
        requestAnimationFrame(frame);
    }

    // ─── Bootstrap ────────────────────────────────────────────────────────
    resizeCanvas(simCanvas);
    resizeCanvas(plotA);
    resizeCanvas(plotB);
    applyMode('bulk');
    requestAnimationFrame(frame);

    window.semiconductorLab = Object.freeze({
        setMode: m => applyMode(m),
        getMode: () => activeMode,
        getState: () => ({ mode: activeMode, bulkCfg: { ...bulkCfg }, diodeCfg: { ...diodeCfg }, bjtCfg: { ...bjtCfg }, paused }),
        getResult: () => activeMode === 'bulk' ? { ...bulkRes } : activeMode === 'diode' ? { ...diodeRes } : { ...bjtRes }
    });
})();
