(function (root) {
    'use strict';
    const L = root.LogicLab || (root.LogicLab = {});

    const DARK_COLORS = {
        bg: '#06070b',
        gridDot: 'rgba(255, 255, 255, 0.08)',
        wire0: '#59677f',
        wire1: '#3dd9ff',
        wire1Glow: 'rgba(61, 217, 255, 0.22)',
        wireFloat: '#7b879c',
        wireZ: '#f59e0b',
        wireE: '#ef4444',
        wireLoop: '#ff5a52',
        wireOsc: '#ff3b5c',
        widthMismatch: '#f97316',
        gateFill: '#0e111a',
        gateFillTop: '#141926',
        gateFillBot: '#0b0e16',
        gateFillActTop: '#16253b',
        gateFillActBot: '#0b1220',
        gateFillActive: '#111827',
        gateStroke: '#b9c6da',
        gateStroke1: '#3dd9ff',
        gateStrokeLoop: '#ff5a52',
        selected: '#8b9dff',
        hoverHalo: 'rgba(61, 217, 255, 0.28)',
        text: '#e8eef7',
        titleText: '#f8fafc',
        muted: '#8fa0b5',
        innerRule: 'rgba(255, 255, 255, 0.14)',
        badgeBg: 'rgba(255, 255, 255, 0.06)',
        badgeBorder: 'rgba(255, 255, 255, 0.18)',
        amber: '#f6b944',
        emerald: '#37e0a1',
        pinFill: '#141824',
        pinHover: '#f6b944'
    };

    const LIGHT_COLORS = {
        bg: '#f4f7fb',
        gridDot: 'rgba(15, 23, 42, 0.13)',
        wire0: '#64748b',
        wire1: '#0284c7',
        wire1Glow: 'rgba(2, 132, 199, 0.16)',
        wireFloat: '#94a3b8',
        wireZ: '#d97706',
        wireE: '#dc2626',
        wireLoop: '#dc2626',
        wireOsc: '#e11d48',
        widthMismatch: '#ea580c',
        gateFill: '#ffffff',
        gateFillTop: '#ffffff',
        gateFillBot: '#f1f5f9',
        gateFillActTop: '#e0f2fe',
        gateFillActBot: '#f0f9ff',
        gateFillActive: '#e0f2fe',
        gateStroke: '#1e293b',
        gateStroke1: '#0284c7',
        gateStrokeLoop: '#dc2626',
        selected: '#4f46e5',
        hoverHalo: 'rgba(2, 132, 199, 0.18)',
        text: '#0f172a',
        titleText: '#0f172a',
        muted: '#475569',
        innerRule: 'rgba(15, 23, 42, 0.16)',
        badgeBg: 'rgba(15, 23, 42, 0.05)',
        badgeBorder: 'rgba(15, 23, 42, 0.22)',
        amber: '#b45309',
        emerald: '#059669',
        pinFill: '#ffffff',
        pinHover: '#d97706'
    };

    function isLightTheme() {
        return typeof document !== 'undefined' && document.documentElement?.dataset?.theme === 'light';
    }

    function getColors() {
        return isLightTheme() ? LIGHT_COLORS : DARK_COLORS;
    }

    // Dynamic Proxy so existing COLORS.xxx reads always reflect active Dark/Light theme!
    const COLORS = new Proxy({}, {
        get(_, prop) { return getColors()[prop]; }
    });

    function sharpTrapezoid(ctx, xLeft, xRight, halfHLeft, halfHRight) {
        ctx.beginPath();
        ctx.moveTo(xLeft, -halfHLeft);
        ctx.lineTo(xRight, -halfHRight);
        ctx.lineTo(xRight, halfHRight);
        ctx.lineTo(xLeft, halfHLeft);
        ctx.closePath();
    }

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

    function roundedTrapezoid(ctx, xLeft, xRight, halfHLeft, halfHRight, r) {
        const radius = Math.min(r, (xRight - xLeft) / 3, halfHRight * 0.7);
        ctx.beginPath();
        ctx.moveTo(xLeft, 0);
        ctx.arcTo(xLeft, -halfHLeft, xRight, -halfHRight, radius);
        ctx.arcTo(xRight, -halfHRight, xRight, halfHRight, radius);
        ctx.arcTo(xRight, halfHRight, xLeft, halfHLeft, radius);
        ctx.arcTo(xLeft, halfHLeft, xLeft, -halfHLeft, radius);
        ctx.closePath();
    }

    function traceGateBody(ctx, type, halfH = 26) {
        ctx.beginPath();
        if (type === 'AND' || type === 'NAND') {
            ctx.moveTo(-26, -halfH);
            ctx.lineTo(0, -halfH);
            ctx.arc(0, 0, halfH, -Math.PI / 2, Math.PI / 2, false);
            ctx.lineTo(-26, halfH);
            ctx.closePath();
            return;
        }
        if (type === 'OR' || type === 'NOR' || type === 'XOR' || type === 'XNOR') {
            const backX = (type === 'XOR' || type === 'XNOR') ? -24 : -26;
            ctx.moveTo(backX, -halfH);
            ctx.quadraticCurveTo(6, -halfH, 26, 0);
            ctx.quadraticCurveTo(6, halfH, backX, halfH);
            ctx.quadraticCurveTo(backX + 10, 0, backX, -halfH);
            ctx.closePath();
            return;
        }
        // NOT or BUF
        ctx.moveTo(-24, -22);
        ctx.lineTo(20, 0);
        ctx.lineTo(-24, 22);
        ctx.closePath();
    }

    function inputLeadStopX(type, ly, halfH = 26) {
        if (type === 'AND' || type === 'NAND') return -26;
        if (type === 'NOT' || type === 'BUF') return -24;
        const t = Math.min(1, Math.abs(ly) / Math.max(1, halfH));
        const curveDepth = (1 - t * t) * 9;
        const base = (type === 'XOR' || type === 'XNOR') ? -24 : -26;
        return base + curveDepth;
    }

    const SEG7_BIT_POLYGONS = [
        // a (top), b (upper-right), c (lower-right), d (bottom), e (lower-left), f (upper-left), g (middle)
        [[-11, -24], [11, -24], [8, -20], [-8, -20]],
        [[12, -23], [15, -20], [15, -2], [12, 0], [9, -2], [9, -20]],
        [[12, 2], [15, 4], [15, 22], [12, 25], [9, 22], [9, 4]],
        [[-8, 22], [8, 22], [11, 26], [-11, 26]],
        [[-12, 2], [-9, 4], [-9, 22], [-12, 25], [-15, 22], [-15, 4]],
        [[-12, -23], [-9, -20], [-9, -2], [-12, 0], [-15, -2], [-15, -20]],
        [[-9, -1], [9, -1], [11, 1], [9, 3], [-9, 3], [-11, 1]]
    ];
    const HEX_TO_SEG7 = [0x3F, 0x06, 0x5B, 0x4F, 0x66, 0x6D, 0x7D, 0x07, 0x7F, 0x6F, 0x77, 0x7C, 0x39, 0x5E, 0x79, 0x71];

    class Renderer {
        constructor(canvas, opts = {}) {
            this.canvas = canvas;
            this.ctx = canvas.getContext('2d');
            this.view = { panX: 0, panY: 0, zoom: 1 };
            this.width = 0;
            this.height = 0;
            this.dpr = 1;
            this.bw = Boolean(opts.bw);
            this.offscreen = Boolean(opts.offscreen);
            this.gridKey = '';
            this.gridLayer = null;
            this.routeCache = null;
            this.onResize = () => {};

            if (!this.offscreen && typeof ResizeObserver !== 'undefined') {
                new ResizeObserver(() => {
                    this.resize();
                    this.onResize();
                }).observe(canvas);
            }
            if (!this.offscreen) this.resize();
        }

        resize() {
            const rect = this.canvas.getBoundingClientRect();
            const dpr = Math.min((typeof window !== 'undefined' && window.devicePixelRatio) || 1, 2);
            const w = Math.max(1, Math.round(rect.width || 600));
            const h = Math.max(1, Math.round(rect.height || 420));
            const cw = Math.round(w * dpr);
            const ch = Math.round(h * dpr);
            if (this.width === w && this.height === h && this.dpr === dpr && this.canvas.width === cw && this.canvas.height === ch) {
                return;
            }
            if (this.width && this.height && (this.width !== w || this.height !== h)) {
                this.view.panX += (this.width - w) / 2;
                this.view.panY += (this.height - h) / 2;
            }
            this.width = w;
            this.height = h;
            this.dpr = dpr;
            this.canvas.width = cw;
            this.canvas.height = ch;
            this.gridKey = '';
        }

        invalidate() {
            this.routeCache = null;
        }

        world(clientX, clientY) {
            const rect = this.canvas.getBoundingClientRect();
            return {
                x: (clientX - rect.left - this.width / 2 - this.view.panX) / this.view.zoom,
                y: (clientY - rect.top - this.height / 2 - this.view.panY) / this.view.zoom
            };
        }

        center() {
            return {
                x: -this.view.panX / this.view.zoom,
                y: -this.view.panY / this.view.zoom
            };
        }

        fit(doc) {
            const pins = [...L.allPins(doc).values()];
            if (!pins.length && !doc.inputs.length && !doc.gates.length && !doc.outputs.length && !doc.consts.length) {
                this.view = { panX: 0, panY: 0, zoom: 1 };
                return;
            }
            const pts = [
                ...pins,
                ...doc.inputs.map(n => n.position),
                ...doc.outputs.map(n => n.position),
                ...doc.gates.map(n => n.position),
                ...doc.consts.map(n => n.position)
            ];
            const minX = Math.min(...pts.map(p => p.x)) - 110;
            const maxX = Math.max(...pts.map(p => p.x)) + 110;
            const minY = Math.min(...pts.map(p => p.y)) - 90;
            const maxY = Math.max(...pts.map(p => p.y)) + 90;
            const zoom = Math.max(0.35, Math.min(1.35, this.width / Math.max(200, maxX - minX), this.height / Math.max(180, maxY - minY)));
            this.view = {
                zoom,
                panX: -((minX + maxX) / 2) * zoom,
                panY: -((minY + maxY) / 2) * zoom
            };
        }

        geometry(doc) {
            if (this.routeCache && this.routeCache.doc === doc) {
                return this.routeCache;
            }
            const pins = L.allPins(doc);
            if (typeof L.computeAllWireGeometry === 'function') {
                const wireGeom = L.computeAllWireGeometry(doc, pins);
                this.routeCache = {
                    doc,
                    pins,
                    routes: wireGeom.routes,
                    crossingsByWire: wireGeom.crossingsByWire,
                    verticalSegments: wireGeom.verticalSegments,
                    junctions: wireGeom.junctions
                };
            } else {
                const routes = new Map();
                for (const w of doc.wires) {
                    routes.set(w.id, L.wireRoute(doc, w, pins));
                }
                this.routeCache = {
                    doc,
                    pins,
                    routes,
                    crossingsByWire: new Map(),
                    verticalSegments: [],
                    junctions: []
                };
            }
            return this.routeCache;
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
            // Adaptive grid step when zoomed far out so dot count stays fast and crisp
            const step = zoom < 0.45 ? L.GRID * 2 : L.GRID;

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

        traceSmoothWireWithHops(points, crossings = []) {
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

            // Clamp corner radii near any horizontal crossing so every crossing has room for its full hop arc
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

                    const segCrossXs = crossings
                        .filter(c => (c.segIndex === segIndex || Math.abs(c.y - y) < 1e-3) && c.x >= minX && c.x <= maxX)
                        .map(c => c.x)
                        .sort((a, b) => (a - b) * dirX);

                    const spans = [];
                    for (const cx of segCrossXs) {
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
                        ctx.arc(
                            span.centerX,
                            y,
                            span.radius,
                            dirX > 0 ? Math.PI : 0,
                            dirX > 0 ? 0 : Math.PI,
                            dirX < 0
                        );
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

        drawWirePath(points, state = {}) {
            if (!points || points.length < 2) return;
            const ctx = this.ctx;
            const {
                live, loop, floating, selected, preview, crossings = [],
                width = 1, widthMismatch = false, logicValue = null, isOsc = false
            } = state;

            const isBus = width > 1;
            const isErr = Boolean(logicValue && typeof logicValue.isErrorValue === 'function' && logicValue.isErrorValue());
            const isUnk = Boolean(logicValue && typeof logicValue.isUnknown === 'function' && logicValue.isUnknown());
            const isBusActive = Boolean(isBus && logicValue && typeof logicValue.isFullyDefined === 'function' && logicValue.isFullyDefined());

            if (!this.bw && (live === 1 || isBusActive) && !preview && !loop && !isErr && !isUnk && !widthMismatch) {
                ctx.save();
                ctx.strokeStyle = COLORS.wire1Glow;
                ctx.lineWidth = (isBus ? 10.5 : 6.5) + (selected ? 2.5 : 0);
                ctx.lineCap = 'round';
                ctx.lineJoin = 'round';
                this.traceSmoothWireWithHops(points, crossings);
                ctx.stroke();
                ctx.restore();
            }

            ctx.save();
            let mainStroke = this.bw ? '#000000' : COLORS.wire0;
            let mainWidth = isBus ? 3.8 : 2.1;
            if (this.bw) {
                mainStroke = '#000000';
                mainWidth = isBus ? 3.4 : 2.1;
            } else if (preview) {
                mainStroke = COLORS.selected;
                ctx.setLineDash([6, 5]);
                mainWidth = isBus ? 3.8 : 2.2;
            } else if (widthMismatch) {
                mainStroke = COLORS.widthMismatch;
                ctx.setLineDash([7, 4]);
                mainWidth = selected ? 4.4 : 3.4;
            } else if (isOsc || loop) {
                mainStroke = COLORS.wireOsc || COLORS.wireLoop;
                mainWidth = selected ? (isBus ? 5.0 : 3.4) : (isBus ? 4.4 : 2.6);
            } else if (isErr) {
                mainStroke = COLORS.wireE;
                mainWidth = selected ? (isBus ? 4.8 : 3.2) : (isBus ? 4.0 : 2.5);
            } else if (isUnk || floating) {
                mainStroke = selected ? COLORS.selected : (isUnk ? COLORS.wireZ : COLORS.wireFloat);
                ctx.setLineDash([5, 4]);
                mainWidth = selected ? (isBus ? 4.2 : 2.6) : (isBus ? 3.5 : 1.9);
            } else if (live === 1 || isBusActive) {
                mainStroke = selected ? '#9beeff' : COLORS.wire1;
                mainWidth = selected ? (isBus ? 5.0 : 3.3) : (isBus ? 4.2 : 2.5);
            } else {
                mainStroke = selected ? COLORS.selected : COLORS.wire0;
                mainWidth = selected ? (isBus ? 4.6 : 2.9) : (isBus ? 3.8 : 2.1);
            }

            ctx.strokeStyle = mainStroke;
            ctx.lineWidth = mainWidth;
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            const renderedArcs = this.traceSmoothWireWithHops(points, crossings);
            ctx.stroke();
            ctx.restore();

            // Draw bus slash tick + /W badge or !W mismatch badge on longest segment
            if (!preview && (isBus || widthMismatch) && points.length >= 2) {
                let bestIdx = 0;
                let bestLen = -1;
                for (let i = 1; i < points.length; i++) {
                    const len = Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
                    if (len > bestLen) { bestLen = len; bestIdx = i - 1; }
                }
                if (bestLen >= 22) {
                    const p0 = points[bestIdx];
                    const p1 = points[bestIdx + 1];
                    const mx = (p0.x + p1.x) / 2;
                    const my = (p0.y + p1.y) / 2;
                    ctx.save();
                    ctx.strokeStyle = this.bw ? '#000000' : mainStroke;
                    ctx.lineWidth = 1.6;
                    ctx.beginPath();
                    ctx.moveTo(mx - 4, my + 5);
                    ctx.lineTo(mx + 4, my - 5);
                    ctx.stroke();

                    const badgeText = widthMismatch ? '!W' : `/${width}`;
                    ctx.font = '700 8.5px "JetBrains Mono", monospace';
                    ctx.textAlign = 'left';
                    ctx.textBaseline = 'bottom';
                    ctx.fillStyle = this.bw ? '#000000' : (widthMismatch ? COLORS.widthMismatch : mainStroke);
                    ctx.fillText(badgeText, mx + 5, my - 3);
                    ctx.restore();
                }
            }

            return { renderedArcs, mainStroke, mainWidth, preview };
        }

        drawBridgeHopOverpasses(hopPasses) {
            if (!hopPasses || !hopPasses.length) return;
            const ctx = this.ctx;
            for (const item of hopPasses) {
                if (!item || !item.renderedArcs || !item.renderedArcs.length || item.preview) continue;
                const { renderedArcs, mainStroke, mainWidth } = item;

                // Subtle bridge halo strictly along the upper arch curve (never cutting the vertical wire below!)
                ctx.save();
                ctx.strokeStyle = this.bw ? '#ffffff' : COLORS.bg;
                ctx.lineWidth = mainWidth + 3.2;
                ctx.lineCap = 'butt';
                ctx.beginPath();
                for (const a of renderedArcs) {
                    ctx.moveTo(
                        a.centerX + a.radius * Math.cos(1.15 * Math.PI),
                        a.y + a.radius * Math.sin(1.15 * Math.PI)
                    );
                    ctx.arc(a.centerX, a.y, a.radius, 1.15 * Math.PI, 1.85 * Math.PI, false);
                }
                ctx.stroke();

                // Re-stroke the full semicircular arch cleanly on top of the vertical wire
                ctx.strokeStyle = mainStroke;
                ctx.lineWidth = mainWidth;
                ctx.lineCap = 'round';
                ctx.beginPath();
                for (const a of renderedArcs) {
                    ctx.moveTo(a.centerX - a.radius, a.y);
                    ctx.arc(a.centerX, a.y, a.radius, Math.PI, 0, false);
                }
                ctx.stroke();
                ctx.restore();
            }
        }

        drawJunctions(junctions, evaluation, hoverNodeId) {
            if (!junctions || !junctions.length) return;
            const ctx = this.ctx;
            for (const j of junctions) {
                const nodeEval = evaluation?.nodes.get(j.nodeId);
                const pinLv = evaluation?.pinValues?.get(j.sourceKey || L.pinKey(j.nodeId, j.pin || 'out'));
                const isErr = Boolean(pinLv && typeof pinLv.isErrorValue === 'function' && pinLv.isErrorValue());
                const isUnk = Boolean(pinLv && typeof pinLv.isUnknown === 'function' && pinLv.isUnknown());
                const pinLive = pinLv && typeof pinLv.isFullyDefined === 'function'
                    ? (pinLv.isFullyDefined() ? (pinLv.toInt() !== 0 ? 1 : 0) : null)
                    : (nodeEval?.valid ? (L.getSourcePinLive ? L.getSourcePinLive(nodeEval, j.pin || 'out') : nodeEval.live) : null);
                const isOne = pinLive === 1;
                const isLoop = Boolean(nodeEval?.loop);
                const isHover = !this.bw && Boolean(hoverNodeId && hoverNodeId === j.nodeId);

                if (!this.bw && isOne && !isLoop && !isErr && !isUnk) {
                    ctx.save();
                    ctx.beginPath();
                    ctx.arc(j.x, j.y, 6.5, 0, Math.PI * 2);
                    ctx.fillStyle = COLORS.wire1Glow;
                    ctx.fill();
                    ctx.restore();
                }

                ctx.save();
                ctx.beginPath();
                ctx.arc(j.x, j.y, isHover ? 4.4 : 3.6, 0, Math.PI * 2);
                ctx.fillStyle = this.bw
                    ? '#000000'
                    : (isLoop || isErr)
                    ? COLORS.wireE
                    : isUnk
                    ? COLORS.wireZ
                    : isHover
                    ? COLORS.selected
                    : isOne
                    ? COLORS.wire1
                    : COLORS.wire0;
                ctx.fill();
                ctx.restore();
            }
        }

        drawInputNode(node, kind, evalNode, isSelected, isHovered, alpha = 1) {
            const ctx = this.ctx;
            const { x, y } = node.position;
            const width = Math.max(1, node.width || 1);
            const isBus = width > 1;
            const isSwitch = kind === 'const' && Boolean(node.isSwitch);
            const isOne = isBus ? (Number(node.value) || 0) !== 0 : Boolean(node.value);
            const label = kind === 'input' ? node.name : (isSwitch ? 'Switch' : 'CONST');

            ctx.save();
            ctx.globalAlpha = alpha;
            ctx.translate(x, y);

            if (!this.bw && (isHovered || isSelected)) {
                ctx.strokeStyle = isSelected ? COLORS.selected : COLORS.wire1;
                ctx.lineWidth = 2.4;
                roundedRect(ctx, -38, -22, 66, 44, 10);
                ctx.stroke();
            }

            // Lead to output pin at +36
            ctx.strokeStyle = this.bw ? '#000000' : (isOne ? COLORS.wire1 : COLORS.wire0);
            ctx.lineWidth = isBus ? 3.6 : 2.2;
            ctx.beginPath();
            ctx.moveTo(24, 0);
            ctx.lineTo(36, 0);
            ctx.stroke();

            // Outer housing with subtle depth gradient (or crisp white fill in B&W)
            if (this.bw) {
                ctx.fillStyle = '#ffffff';
                ctx.strokeStyle = '#000000';
                ctx.lineWidth = 1.9;
            } else {
                const inGrad = ctx.createLinearGradient(0, -18, 0, 18);
                if (isOne) {
                    inGrad.addColorStop(0, COLORS.gateFillActTop);
                    inGrad.addColorStop(1, COLORS.gateFillActBot);
                } else {
                    inGrad.addColorStop(0, COLORS.gateFillTop);
                    inGrad.addColorStop(1, COLORS.gateFillBot);
                }
                ctx.fillStyle = inGrad;
                ctx.strokeStyle = isSelected ? COLORS.selected : (isOne ? COLORS.wire1 : COLORS.gateStroke);
                ctx.lineWidth = isSelected ? 2.3 : 1.7;
            }
            roundedRect(ctx, -34, -18, 58, 36, 4);
            ctx.fill();
            ctx.stroke();

            // Standalone Toggle Switch: looks like Input housing, NO variable letter, widened 1/0 box, labeled "Switch"
            if (isSwitch) {
                if (this.bw) {
                    ctx.fillStyle = '#000000';
                    ctx.font = '700 11px Inter, system-ui, sans-serif';
                    ctx.textAlign = 'center';
                    ctx.textBaseline = 'middle';
                    ctx.fillText('SW', -5, 0.5, 48);
                } else {
                    ctx.fillStyle = isOne
                        ? (isLightTheme() ? 'rgba(2, 132, 199, 0.18)' : 'rgba(61, 217, 255, 0.24)')
                        : COLORS.badgeBg;
                    ctx.strokeStyle = isOne ? COLORS.wire1 : COLORS.badgeBorder;
                    ctx.lineWidth = 1.3;
                    roundedRect(ctx, -28, -12, 46, 24, 4);
                    ctx.fill();
                    ctx.stroke();

                    ctx.fillStyle = isOne ? COLORS.wire1 : COLORS.muted;
                    ctx.font = '700 14px Inter, system-ui, sans-serif';
                    ctx.textAlign = 'center';
                    ctx.textBaseline = 'middle';
                    ctx.fillText(isOne ? '1' : '0', -5, 0.5);
                }
                ctx.fillStyle = this.bw ? '#000000' : COLORS.muted;
                ctx.font = '600 9px Inter, system-ui, sans-serif';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'top';
                ctx.fillText('Switch', -5, 25);
                ctx.restore();
                return;
            }

            // In B&W schematic print mode, hide live 0/1/hex values so only the pure symbol (A, B, C...) prints
            if (this.bw && kind === 'input') {
                ctx.fillStyle = '#000000';
                ctx.font = '700 14px Inter, system-ui, sans-serif';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText(label, -5, 0.5, 48);
                if (isBus) {
                    ctx.font = '700 8px "JetBrains Mono", monospace';
                    ctx.fillText(`/${width}`, 14, -11);
                }
                ctx.restore();
                return;
            }
            if (this.bw && kind === 'const') {
                ctx.fillStyle = '#000000';
                ctx.font = '700 10px Inter, system-ui, sans-serif';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText('CONST', -5, 0.5, 48);
                ctx.restore();
                return;
            }

            // Variable or Constant label fitted cleanly inside left compartment (-34..+1)
            ctx.fillStyle = this.bw ? '#000000' : COLORS.text;
            ctx.font = kind === 'const'
                ? '700 9.5px Inter, system-ui, sans-serif'
                : '700 13px Inter, system-ui, sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(label, isBus ? -18 : -16.5, 0.5, 28);

            // Toggle pill [0 / 1] or Bus hex pill
            ctx.fillStyle = this.bw
                ? '#ffffff'
                : (isOne ? (isLightTheme() ? 'rgba(2, 132, 199, 0.16)' : 'rgba(61, 217, 255, 0.22)') : COLORS.badgeBg);
            ctx.strokeStyle = this.bw
                ? '#000000'
                : (isOne ? COLORS.wire1 : COLORS.badgeBorder);
            ctx.lineWidth = 1.2;
            roundedRect(ctx, isBus ? -3 : 1, -12, isBus ? 24 : 19, 24, 3);
            ctx.fill();
            ctx.stroke();

            ctx.fillStyle = this.bw ? '#000000' : (isOne ? COLORS.wire1 : COLORS.muted);
            if (isBus) {
                const lv = evalNode?.logicValue;
                const valTxt = lv && typeof lv.formatRadix === 'function'
                    ? lv.formatRadix(node.radix || 'hex')
                    : (Number(node.value) || 0).toString(16).toUpperCase();
                ctx.font = '700 9.5px "JetBrains Mono", monospace';
                ctx.fillText(valTxt, 9, 0.5, 22);
                ctx.fillStyle = COLORS.muted;
                ctx.font = '700 7.5px "JetBrains Mono", monospace';
                ctx.fillText(`/${width}`, -18, -12);
            } else {
                ctx.font = '700 13px Inter, system-ui, sans-serif';
                ctx.fillText(isOne ? '1' : '0', 10.5, 0.5);
            }

            ctx.restore();
        }

        drawOutputNode(node, evalNode, isSelected, isHovered, alpha = 1) {
            const ctx = this.ctx;
            const { x, y } = node.position;
            const width = Math.max(1, node.width || 1);
            const isBus = width > 1;
            const valid = Boolean(evalNode && evalNode.valid);
            const loop = Boolean(evalNode && evalNode.loop);
            const lv = evalNode?.logicValue;
            const isErr = Boolean(lv && typeof lv.isErrorValue === 'function' && lv.isErrorValue());
            const isUnk = Boolean(lv && typeof lv.isUnknown === 'function' && lv.isUnknown());
            const live = valid ? evalNode.live : null;
            const isActive = isBus ? (valid && !isErr && !isUnk) : live === 1;

            ctx.save();
            ctx.globalAlpha = alpha;
            ctx.translate(x, y);

            if (!this.bw && (isHovered || isSelected)) {
                ctx.strokeStyle = isSelected ? COLORS.selected : COLORS.wire1;
                ctx.lineWidth = 2.4;
                roundedRect(ctx, -28, -22, 66, 44, 10);
                ctx.stroke();
            }

            // Lead from input pin at -36
            ctx.strokeStyle = this.bw ? '#000000' : (loop ? COLORS.wireLoop : (isErr ? COLORS.wireE : (isUnk ? COLORS.wireZ : (isActive ? COLORS.wire1 : COLORS.wire0))));
            ctx.lineWidth = isBus ? 3.6 : 2.2;
            ctx.beginPath();
            ctx.moveTo(-36, 0);
            ctx.lineTo(-24, 0);
            ctx.stroke();

            // Glow when logic 1
            if (!this.bw && isActive && !loop && !isErr) {
                const grad = ctx.createRadialGradient(5, 0, 2, 5, 0, 28);
                grad.addColorStop(0, 'rgba(61, 217, 255, 0.28)');
                grad.addColorStop(1, 'rgba(61, 217, 255, 0)');
                ctx.fillStyle = grad;
                ctx.beginPath();
                ctx.arc(5, 0, 28, 0, Math.PI * 2);
                ctx.fill();
            }

            if (this.bw) {
                ctx.fillStyle = '#ffffff';
                ctx.strokeStyle = '#000000';
                ctx.lineWidth = 1.9;
            } else {
                const outGrad = ctx.createLinearGradient(0, -18, 0, 18);
                if (isActive) {
                    outGrad.addColorStop(0, COLORS.gateFillActTop);
                    outGrad.addColorStop(1, COLORS.gateFillActBot);
                } else {
                    outGrad.addColorStop(0, COLORS.gateFillTop);
                    outGrad.addColorStop(1, COLORS.gateFillBot);
                }
                ctx.fillStyle = outGrad;
                ctx.strokeStyle = isSelected
                    ? COLORS.selected
                    : (loop || isErr)
                    ? COLORS.wireLoop
                    : isActive
                    ? COLORS.wire1
                    : valid
                    ? COLORS.gateStroke
                    : COLORS.amber;
                ctx.lineWidth = isSelected ? 2.2 : 1.7;
            }
            roundedRect(ctx, -24, -18, 58, 36, 4);
            ctx.fill();
            ctx.stroke();

            let valStr = loop ? '↻' : isErr ? 'E' : isUnk ? 'Z' : valid ? String(live) : '?';
            if (isBus && !loop && !isErr && !isUnk && lv && typeof lv.formatRadix === 'function') {
                valStr = lv.formatRadix(node.radix || 'hex');
            }
            ctx.fillStyle = this.bw ? '#000000' : ((loop || isErr) ? COLORS.wireLoop : isActive ? COLORS.wire1 : valid ? COLORS.text : COLORS.amber);
            ctx.font = this.bw ? '700 14px Inter, system-ui, sans-serif' : (isBus ? '700 10.5px "JetBrains Mono", monospace' : '700 13px Inter, system-ui, sans-serif');
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(this.bw ? node.name : `${node.name} = ${valStr}`, 5, 0.5, 52);
            if (isBus) {
                ctx.font = '700 7.5px "JetBrains Mono", monospace';
                ctx.fillStyle = this.bw ? '#000000' : COLORS.muted;
                ctx.fillText(`/${width}`, 23, -12);
            }

            ctx.restore();
        }

        drawCustomWiringNode(gate, spec, evalNode, isSelected, isHovered, alpha = 1, doc = null, evaluation = null) {
            const ctx = this.ctx;
            const { x, y } = gate.position;
            const type = gate.type;
            const pinValues = evaluation?.pinValues;
            const mainLv = evalNode?.logicValue || pinValues?.get(L.pinKey(gate.id, 'out')) || pinValues?.get(L.pinKey(gate.id, 'io')) || null;
            const isErr = Boolean(mainLv && typeof mainLv.isErrorValue === 'function' && mainLv.isErrorValue());
            const isUnk = Boolean(mainLv && typeof mainLv.isUnknown === 'function' && mainLv.isUnknown());
            const isHigh = Boolean(mainLv && typeof mainLv.isFullyDefined === 'function' && mainLv.isFullyDefined() && mainLv.toInt() !== 0);
            const activeStroke = this.bw ? '#000000' : (isSelected ? COLORS.selected : isErr ? COLORS.wireE : isUnk ? COLORS.wireZ : isHigh ? COLORS.wire1 : COLORS.gateStroke);

            ctx.save();
            ctx.globalAlpha = alpha;
            ctx.translate(x, y);
            ctx.rotate(((gate.rotation || 0) * Math.PI) / 180);

            if (!this.bw && (isHovered || isSelected)) {
                ctx.fillStyle = isHovered ? COLORS.hoverHalo : 'rgba(139, 157, 255, 0.16)';
                roundedRect(ctx, -spec.w / 2 - 4, -spec.h / 2 - 4, spec.w + 8, spec.h + 8, 8);
                ctx.fill();
            }

            if (type === 'TUNNEL') {
                const hw = spec.w / 2;
                const hh = spec.h / 2;
                ctx.beginPath();
                ctx.moveTo(-hw, 0);
                ctx.lineTo(-hw + 14, -hh);
                ctx.lineTo(hw - 4, -hh);
                ctx.lineTo(hw - 4, hh);
                ctx.lineTo(-hw + 14, hh);
                ctx.closePath();
                ctx.fillStyle = this.bw ? '#ffffff' : COLORS.gateFill;
                ctx.strokeStyle = activeStroke;
                ctx.lineWidth = isSelected ? 2.4 : 1.8;
                ctx.fill();
                ctx.stroke();

                const lbl = String(gate.props?.label || gate.label || 'NET');
                ctx.fillStyle = this.bw ? '#000000' : COLORS.titleText;
                ctx.font = '700 10px "JetBrains Mono", monospace';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText(lbl, 5, 0.5, spec.w - 20);
                ctx.restore();
                return true;
            }

            if (type === 'PULL_RESISTOR') {
                const dir = gate.props?.direction === 'down' ? 'down' : 'up';
                const pinY = spec.h / 2 + 10;
                ctx.strokeStyle = activeStroke;
                ctx.lineWidth = 1.9;
                ctx.beginPath();
                ctx.moveTo(0, pinY);
                ctx.lineTo(0, 14);
                // Zigzag resistor
                ctx.lineTo(-6, 10);
                ctx.lineTo(6, 4);
                ctx.lineTo(-6, -2);
                ctx.lineTo(6, -8);
                ctx.lineTo(0, -12);
                ctx.lineTo(0, -20);
                ctx.stroke();

                // Pull bar (top VDD or GND symbol)
                ctx.beginPath();
                if (dir === 'down') {
                    ctx.moveTo(-11, -20); ctx.lineTo(11, -20);
                    ctx.moveTo(-7, -24); ctx.lineTo(7, -24);
                    ctx.moveTo(-3, -28); ctx.lineTo(3, -28);
                } else {
                    ctx.moveTo(-10, -20); ctx.lineTo(10, -20);
                    ctx.moveTo(0, -20); ctx.lineTo(-5, -26);
                    ctx.moveTo(0, -20); ctx.lineTo(5, -26);
                }
                ctx.stroke();

                ctx.fillStyle = this.bw ? '#000000' : COLORS.muted;
                ctx.font = '700 8px "JetBrains Mono", monospace';
                ctx.textAlign = 'left';
                ctx.textBaseline = 'middle';
                ctx.fillText(dir === 'down' ? 'PD' : 'PU', 10, 2);
                ctx.restore();
                return true;
            }

            if (type === 'POWER' || type === 'GROUND') {
                const hw = spec.w / 2;
                ctx.strokeStyle = activeStroke;
                ctx.lineWidth = 2.0;
                ctx.beginPath();
                ctx.moveTo(hw, 0);
                ctx.lineTo(6, 0);
                if (type === 'POWER') {
                    ctx.moveTo(6, -12);
                    ctx.lineTo(6, 12);
                    ctx.moveTo(6, 0);
                    ctx.lineTo(-10, -9);
                    ctx.lineTo(-10, 9);
                    ctx.closePath();
                } else {
                    ctx.moveTo(6, -13); ctx.lineTo(6, 13);
                    ctx.moveTo(0, -9); ctx.lineTo(0, 9);
                    ctx.moveTo(-6, -5); ctx.lineTo(-6, 5);
                }
                ctx.stroke();
                ctx.fillStyle = this.bw ? '#000000' : COLORS.titleText;
                ctx.font = '700 8.5px "JetBrains Mono", monospace';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText(type === 'POWER' ? 'VDD' : 'GND', -17, 0.5);
                ctx.restore();
                return true;
            }

            if (type === 'DO_NOT_CONNECT') {
                ctx.strokeStyle = this.bw ? '#000000' : COLORS.muted;
                ctx.lineWidth = 2.0;
                ctx.beginPath();
                ctx.moveTo(-spec.w / 2, 0);
                ctx.lineTo(-4, 0);
                ctx.moveTo(-7, -7); ctx.lineTo(7, 7);
                ctx.moveTo(-7, 7); ctx.lineTo(7, -7);
                ctx.stroke();
                ctx.restore();
                return true;
            }

            if (type === 'SPLITTER') {
                const halfW = spec.w / 2;
                const bodyW = halfW - 10;
                const combIn = spec.inputs[0];
                const branches = spec.outputs || [];
                const topY = branches.length ? Math.min(0, branches[0].y) - 6 : -24;
                const botY = branches.length ? Math.max(0, branches[branches.length - 1].y) + 6 : 24;

                // Combined bus spine
                ctx.strokeStyle = this.bw ? '#000000' : activeStroke;
                ctx.lineWidth = (combIn?.width || 4) > 1 ? 3.8 : 2.2;
                ctx.beginPath();
                ctx.moveTo(-halfW, 0);
                ctx.lineTo(-6, 0);
                ctx.lineTo(2, topY);
                ctx.moveTo(-6, 0);
                ctx.lineTo(2, botY);
                ctx.stroke();

                // Vertical spine & fanned branches
                ctx.lineWidth = 2.6;
                ctx.beginPath();
                ctx.moveTo(2, topY);
                ctx.lineTo(2, botY);
                ctx.stroke();

                ctx.font = '700 8.5px "JetBrains Mono", monospace';
                ctx.textBaseline = 'middle';
                for (const br of branches) {
                    ctx.strokeStyle = this.bw ? '#000000' : COLORS.gateStroke;
                    ctx.lineWidth = (br.width || 1) > 1 ? 3.2 : 1.9;
                    ctx.beginPath();
                    ctx.moveTo(2, br.y);
                    ctx.lineTo(halfW, br.y);
                    ctx.stroke();

                    ctx.fillStyle = this.bw ? '#000000' : COLORS.text;
                    ctx.textAlign = 'left';
                    ctx.fillText(br.label, 8, br.y - 7);
                }

                ctx.fillStyle = this.bw ? '#000000' : COLORS.muted;
                ctx.textAlign = 'right';
                ctx.fillText(`/${combIn?.width || 4}`, -10, -10);
                ctx.restore();
                return true;
            }

            if (type === 'CONTROLLED_BUF' || type === 'CONTROLLED_INV') {
                const halfW = spec.w / 2;
                const halfH = spec.h / 2;
                const isInv = type === 'CONTROLLED_INV';
                // Leads
                ctx.strokeStyle = this.bw ? '#000000' : COLORS.gateStroke;
                ctx.lineWidth = 1.9;
                ctx.beginPath();
                ctx.moveTo(-halfW, 0); ctx.lineTo(-18, 0);
                ctx.moveTo(0, halfH + 10); ctx.lineTo(0, 10);
                ctx.stroke();

                ctx.strokeStyle = activeStroke;
                ctx.beginPath();
                ctx.moveTo(isInv ? 23 : 16, 0);
                ctx.lineTo(halfW, 0);
                ctx.stroke();

                // Triangle body
                ctx.fillStyle = this.bw ? '#ffffff' : COLORS.gateFill;
                ctx.strokeStyle = activeStroke;
                ctx.lineWidth = isSelected ? 2.4 : 2.0;
                ctx.beginPath();
                ctx.moveTo(-18, -20);
                ctx.lineTo(16, 0);
                ctx.lineTo(-18, 20);
                ctx.closePath();
                ctx.fill();
                ctx.stroke();

                if (isInv) {
                    ctx.beginPath();
                    ctx.arc(19.5, 0, 3.8, 0, Math.PI * 2);
                    ctx.fill();
                    ctx.stroke();
                }
                ctx.fillStyle = this.bw ? '#000000' : COLORS.muted;
                ctx.font = '700 8px "JetBrains Mono", monospace';
                ctx.textAlign = 'center';
                ctx.fillText('EN', 11, halfH - 2);
                ctx.restore();
                return true;
            }

            if (type === 'TRANSMISSION_GATE') {
                const halfW = spec.w / 2;
                const halfH = spec.h / 2;
                ctx.strokeStyle = this.bw ? '#000000' : COLORS.gateStroke;
                ctx.lineWidth = 1.9;
                ctx.beginPath();
                ctx.moveTo(-halfW, 0); ctx.lineTo(-14, 0);
                ctx.moveTo(14, 0); ctx.lineTo(halfW, 0);
                ctx.moveTo(0, -halfH - 10); ctx.lineTo(0, -18);
                ctx.moveTo(0, halfH + 10); ctx.lineTo(0, 14);
                ctx.stroke();

                // Opposing CMOS pass triangles
                ctx.fillStyle = this.bw ? '#ffffff' : COLORS.gateFill;
                ctx.strokeStyle = activeStroke;
                ctx.lineWidth = isSelected ? 2.3 : 1.8;
                ctx.beginPath();
                ctx.moveTo(-14, -14); ctx.lineTo(14, 0); ctx.lineTo(-14, 14); ctx.closePath();
                ctx.fill(); ctx.stroke();
                ctx.beginPath();
                ctx.moveTo(14, -14); ctx.lineTo(-14, 0); ctx.lineTo(14, 14); ctx.closePath();
                ctx.fill(); ctx.stroke();

                // pFET inversion bubble at top control
                ctx.beginPath();
                ctx.arc(0, -14, 3.6, 0, Math.PI * 2);
                ctx.fill(); ctx.stroke();

                ctx.fillStyle = this.bw ? '#000000' : COLORS.muted;
                ctx.font = '700 7.5px "JetBrains Mono", monospace';
                ctx.textAlign = 'left';
                ctx.fillText("p'", 6, -halfH + 4);
                ctx.fillText('n', 6, halfH - 6);
                ctx.restore();
                return true;
            }

            if (type === 'TRANSISTOR_LOGIC') {
                const halfW = spec.w / 2;
                const halfH = spec.h / 2;
                const isP = (gate.props?.polarity || 'n') === 'p';
                ctx.strokeStyle = activeStroke;
                ctx.lineWidth = 2.0;
                // Source/Drain legs & channel
                ctx.beginPath();
                ctx.moveTo(-halfW, 0); ctx.lineTo(-12, 0); ctx.lineTo(-12, 10);
                ctx.moveTo(halfW, 0); ctx.lineTo(12, 0); ctx.lineTo(12, 10);
                ctx.moveTo(-16, 10); ctx.lineTo(16, 10); // channel bar
                ctx.moveTo(-16, 16); ctx.lineTo(16, 16); // gate bar
                ctx.moveTo(0, halfH + 10); ctx.lineTo(0, isP ? 22 : 16);
                ctx.stroke();

                if (isP) {
                    ctx.fillStyle = this.bw ? '#ffffff' : COLORS.gateFill;
                    ctx.beginPath();
                    ctx.arc(0, 19.5, 3.3, 0, Math.PI * 2);
                    ctx.fill(); ctx.stroke();
                }

                ctx.fillStyle = this.bw ? '#000000' : COLORS.titleText;
                ctx.font = '800 8.5px "JetBrains Mono", monospace';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText(isP ? 'pMOS' : 'nMOS', 0, -12);
                ctx.restore();
                return true;
            }

            ctx.restore();
            return false;
        }

        drawBlockNode(gate, spec, evalNode, isSelected, isHovered, alpha = 1, doc = null, evaluation = null) {
            if (['TUNNEL', 'PULL_RESISTOR', 'POWER', 'GROUND', 'DO_NOT_CONNECT', 'SPLITTER', 'CONTROLLED_BUF', 'CONTROLLED_INV', 'TRANSMISSION_GATE', 'TRANSISTOR_LOGIC'].includes(gate.type)) {
                if (this.drawCustomWiringNode(gate, spec, evalNode, isSelected, isHovered, alpha, doc, evaluation)) {
                    return;
                }
            }
            const ctx = this.ctx;
            const { x, y } = gate.position;
            const halfW = spec.w / 2;
            const halfH = spec.h / 2;
            const bodyW = halfW - 10;
            const bodyH = halfH - 4;
            const valid = Boolean(evalNode && evalNode.valid);
            const loop = Boolean(evalNode && evalNode.loop);
            const pinLives = evalNode?.pinLives || {};
            const pinLvs = evalNode?.pinLogicValues || {};
            const anyOutHigh = valid && Object.values(pinLives).some(v => v !== null && v !== undefined && v !== 0);
            const light = isLightTheme();

            ctx.save();
            ctx.globalAlpha = alpha;
            ctx.translate(x, y);
            ctx.rotate(((gate.rotation || 0) * Math.PI) / 180);
            const blockRot = ((gate.rotation || 0) % 360 + 360) % 360;
            const origBlockFillText = ctx.fillText;
            if (blockRot !== 0) {
                const invRad = (-blockRot * Math.PI) / 180;
                const flipAlign = blockRot === 180;
                ctx.fillText = function (text, lx, ly, maxW) {
                    ctx.save();
                    ctx.translate(lx, ly);
                    ctx.rotate(invRad);
                    if (flipAlign) {
                        if (ctx.textAlign === 'left') ctx.textAlign = 'right';
                        else if (ctx.textAlign === 'right') ctx.textAlign = 'left';
                    }
                    if (maxW !== undefined) origBlockFillText.call(ctx, text, 0, 0, maxW);
                    else origBlockFillText.call(ctx, text, 0, 0);
                    ctx.restore();
                };
            }

            const isMux = spec.shape === 'mux' || gate.type === 'MUX2' || gate.type === 'MUX4' || gate.type === 'MUX8' || gate.type === 'BIT_SELECTOR';
            const isDemux = spec.shape === 'demux' || gate.type === 'DEMUX2' || gate.type === 'DEMUX4' || gate.type === 'DEMUX8';
            const halfHLeft = isDemux ? Math.round(bodyH * 0.58) : bodyH;
            const halfHRight = isMux ? Math.round(bodyH * 0.58) : bodyH;

            // Exact y-coordinate of the bottom wall (horizontal for boxes, exact sloped hypotenuse for MUX/DEMUX!)
            const bottomWallYAt = lx => {
                const t = Math.max(0, Math.min(1, (lx + bodyW) / (2 * bodyW)));
                return halfHLeft + t * (halfHRight - halfHLeft);
            };

            // Razor-sharp mitered engineering textbook polygon (0px vertices, no rounding!)
            ctx.lineJoin = 'miter';
            ctx.miterLimit = 6;
            const traceBody = (pad = 0) => {
                if (isMux || isDemux) {
                    sharpTrapezoid(ctx, -bodyW - pad, bodyW + pad, halfHLeft + pad, halfHRight + pad);
                } else {
                    ctx.beginPath();
                    ctx.rect(-bodyW - pad, -bodyH - pad, (bodyW + pad) * 2, (bodyH + pad) * 2);
                }
            };

            if (!this.bw && (isHovered || isSelected)) {
                ctx.fillStyle = isHovered ? COLORS.hoverHalo : 'rgba(139, 157, 255, 0.16)';
                traceBody(5);
                ctx.fill();
            }

            // Input & Output pin lead stubs (supports left, right, top, and sloped bottom pins!)
            ctx.lineWidth = 1.85;
            for (const inp of (spec.inputs || [])) {
                ctx.strokeStyle = this.bw ? '#000000' : COLORS.gateStroke;
                ctx.lineWidth = (inp.width || 1) > 1 ? 3.2 : 1.85;
                ctx.beginPath();
                if (inp.side === 'bottom') {
                    const px = inp.x || 0;
                    const wallY = bottomWallYAt(px);
                    const startY = inp.activeLow ? wallY + 7 : wallY;
                    ctx.moveTo(px, halfH + 10);
                    ctx.lineTo(px, startY);
                } else if (inp.side === 'top') {
                    const px = inp.x || 0;
                    ctx.moveTo(px, -halfH - 10);
                    ctx.lineTo(px, -bodyH);
                } else {
                    const endX = inp.activeLow ? -bodyW - 7 : -bodyW;
                    ctx.moveTo(-halfW, inp.y);
                    ctx.lineTo(endX, inp.y);
                }
                ctx.stroke();
            }
            for (const outp of (spec.outputs || [])) {
                const pinLv = pinLvs[outp.pin] || evaluation?.pinValues?.get(L.pinKey(gate.id, outp.pin));
                const outErr = Boolean(pinLv && typeof pinLv.isErrorValue === 'function' && pinLv.isErrorValue());
                const outUnk = Boolean(pinLv && typeof pinLv.isUnknown === 'function' && pinLv.isUnknown());
                const outHigh = valid && pinLives[outp.pin] !== null && pinLives[outp.pin] !== undefined && pinLives[outp.pin] !== 0;
                ctx.strokeStyle = this.bw ? '#000000' : (outErr ? COLORS.wireE : outUnk ? COLORS.wireZ : outHigh ? COLORS.wire1 : COLORS.gateStroke);
                ctx.lineWidth = (outp.width || 1) > 1 ? 3.2 : 1.85;
                ctx.beginPath();
                if (outp.side === 'bottom') {
                    const px = outp.x || 0;
                    const wallY = bottomWallYAt(px);
                    ctx.moveTo(px, wallY);
                    ctx.lineTo(px, halfH + 10);
                } else if (outp.side === 'top') {
                    const px = outp.x || 0;
                    ctx.moveTo(px, -bodyH);
                    ctx.lineTo(px, -halfH - 10);
                } else {
                    const startX = outp.activeLow ? bodyW + 7 : bodyW;
                    ctx.moveTo(startX, outp.y);
                    ctx.lineTo(halfW, outp.y);
                }
                ctx.stroke();
            }
            ctx.lineWidth = 1.85;

            // Subtle outer glow on active state (dark mode only)
            if (!this.bw && !light && anyOutHigh && !loop) {
                ctx.save();
                ctx.shadowColor = 'rgba(61, 217, 255, 0.22)';
                ctx.shadowBlur = 10;
                traceBody(0);
                ctx.strokeStyle = 'rgba(61, 217, 255, 0.34)';
                ctx.lineWidth = 2.4;
                ctx.stroke();
                ctx.restore();
            }

            // Main sharp engineering block body
            if (this.bw) {
                ctx.fillStyle = '#ffffff';
                ctx.strokeStyle = '#000000';
                ctx.lineWidth = 2.1;
            } else {
                const bodyGrad = ctx.createLinearGradient(0, -bodyH, 0, bodyH);
                if (anyOutHigh) {
                    bodyGrad.addColorStop(0, COLORS.gateFillActTop);
                    bodyGrad.addColorStop(1, COLORS.gateFillActBot);
                } else {
                    bodyGrad.addColorStop(0, COLORS.gateFillTop);
                    bodyGrad.addColorStop(1, COLORS.gateFillBot);
                }
                ctx.fillStyle = bodyGrad;
                ctx.strokeStyle = isSelected
                    ? COLORS.selected
                    : loop
                    ? COLORS.wireLoop
                    : anyOutHigh
                    ? COLORS.gateStroke1
                    : COLORS.gateStroke;
                ctx.lineWidth = isSelected ? 2.4 : 1.9;
            }
            traceBody(0);
            ctx.fill();
            ctx.stroke();

            // Active-low negation bubbles (○) on CLR' / Q' right on the sharp wall!
            const drawBubble = (bx, by, strokeCol) => {
                ctx.beginPath();
                ctx.arc(bx, by, 3.6, 0, Math.PI * 2);
                ctx.fillStyle = this.bw ? '#ffffff' : COLORS.gateFill;
                ctx.fill();
                ctx.strokeStyle = this.bw ? '#000000' : strokeCol;
                ctx.lineWidth = 1.5;
                ctx.stroke();
            };

            // IEEE Edge-Triggered Clock Chevron (▷) & Input Pin Labels
            const hidePin01Labels = this.bw && (gate.type === 'ODD_PARITY' || gate.type === 'EVEN_PARITY');
            ctx.font = '700 8.5px "JetBrains Mono", monospace, sans-serif';
            for (const inp of (spec.inputs || [])) {
                if (inp.side === 'bottom') {
                    const px = inp.x || 0;
                    const wallY = bottomWallYAt(px);
                    if (inp.activeLow) drawBubble(px, wallY + 3.8, COLORS.gateStroke);
                    ctx.textAlign = 'center';
                    ctx.textBaseline = 'bottom';
                    ctx.fillStyle = this.bw ? '#000000' : COLORS.muted;
                    ctx.fillText(inp.label, px, wallY - 4);
                } else if (inp.side === 'top') {
                    const px = inp.x || 0;
                    if (inp.activeLow) drawBubble(px, -bodyH - 3.8, COLORS.gateStroke);
                    ctx.textAlign = 'center';
                    ctx.textBaseline = 'top';
                    ctx.fillStyle = this.bw ? '#000000' : COLORS.muted;
                    ctx.fillText(inp.label, px, -bodyH + 4);
                } else {
                    if (inp.activeLow) drawBubble(-bodyW - 3.8, inp.y, COLORS.gateStroke);
                    if (inp.clock) {
                        // Razor-sharp IEEE dynamic clock edge chevron pointing inward (▷)
                        ctx.beginPath();
                        ctx.moveTo(-bodyW, inp.y - 5);
                        ctx.lineTo(-bodyW + 8, inp.y);
                        ctx.lineTo(-bodyW, inp.y + 5);
                        ctx.strokeStyle = this.bw ? '#000000' : (anyOutHigh ? COLORS.wire1 : COLORS.gateStroke);
                        ctx.lineWidth = 1.5;
                        ctx.stroke();
                    }
                    if (!hidePin01Labels) {
                        ctx.textAlign = 'left';
                        ctx.textBaseline = 'middle';
                        ctx.fillStyle = this.bw ? '#000000' : COLORS.muted;
                        ctx.fillText(inp.label, -bodyW + (inp.clock ? 11 : 5), inp.y + 0.5);
                    }
                }
            }

            // Output pin labels & active-low output bubbles
            for (const outp of (spec.outputs || [])) {
                const pinLv = pinLvs[outp.pin] || evaluation?.pinValues?.get(L.pinKey(gate.id, outp.pin));
                const outErr = Boolean(pinLv && typeof pinLv.isErrorValue === 'function' && pinLv.isErrorValue());
                const outUnk = Boolean(pinLv && typeof pinLv.isUnknown === 'function' && pinLv.isUnknown());
                const outHigh = valid && pinLives[outp.pin] !== null && pinLives[outp.pin] !== undefined && pinLives[outp.pin] !== 0;
                const outCol = this.bw ? '#000000' : (outErr ? COLORS.wireE : outUnk ? COLORS.wireZ : outHigh ? COLORS.wire1 : COLORS.text);
                if (outp.side === 'bottom') {
                    const px = outp.x || 0;
                    const wallY = bottomWallYAt(px);
                    ctx.textAlign = 'center';
                    ctx.textBaseline = 'bottom';
                    ctx.fillStyle = outCol;
                    ctx.fillText(outp.label, px, wallY - 4);
                } else if (outp.side === 'top') {
                    const px = outp.x || 0;
                    ctx.textAlign = 'center';
                    ctx.textBaseline = 'top';
                    ctx.fillStyle = outCol;
                    ctx.fillText(outp.label, px, -bodyH + 4);
                } else {
                    ctx.textAlign = 'right';
                    ctx.textBaseline = 'middle';
                    if (outp.activeLow) drawBubble(bodyW + 3.8, outp.y, outErr ? COLORS.wireE : outUnk ? COLORS.wireZ : outHigh ? COLORS.wire1 : COLORS.gateStroke);
                    ctx.fillStyle = outCol;
                    ctx.fillText(outp.label, bodyW - 5, outp.y + 0.5);
                }
            }

            // Pre-draw live MUX/DEMUX internal routing curve behind the centered block title so text stays crisp
            if (!this.bw && isMux && valid && evalNode?.inputValues) {
                const iv = evalNode.inputValues;
                const selIdx = gate.type === 'MUX2'
                    ? (iv[2] === 1 ? 1 : 0)
                    : gate.type === 'MUX8'
                    ? ((iv[8] === 1 ? 4 : 0) + (iv[9] === 1 ? 2 : 0) + (iv[10] === 1 ? 1 : 0))
                    : ((iv[4] === 1 ? 2 : 0) + (iv[5] === 1 ? 1 : 0));
                const selPin = spec.inputs[selIdx];
                if (selPin && selPin.side !== 'bottom') {
                    const outHigh = pinLives.out === 1;
                    ctx.save();
                    ctx.globalAlpha *= 0.45;
                    ctx.strokeStyle = outHigh ? COLORS.wire1 : COLORS.muted;
                    ctx.lineWidth = 1.5;
                    ctx.setLineDash([4, 3]);
                    ctx.beginPath();
                    ctx.moveTo(-bodyW + 17, selPin.y);
                    ctx.bezierCurveTo(-2, selPin.y, 4, 0, bodyW - 13, 0);
                    ctx.stroke();
                    ctx.restore();
                }
            } else if (!this.bw && isDemux && valid && evalNode?.inputValues) {
                const iv = evalNode.inputValues;
                const selIdx = gate.type === 'DEMUX2'
                    ? (iv[1] === 1 ? 1 : 0)
                    : gate.type === 'DEMUX8'
                    ? ((iv[1] === 1 ? 4 : 0) + (iv[2] === 1 ? 2 : 0) + (iv[3] === 1 ? 1 : 0))
                    : ((iv[1] === 1 ? 2 : 0) + (iv[2] === 1 ? 1 : 0));
                const targetOut = spec.outputs[selIdx];
                if (targetOut) {
                    const outHigh = pinLives[targetOut.pin] === 1;
                    ctx.save();
                    ctx.globalAlpha *= 0.45;
                    ctx.strokeStyle = outHigh ? COLORS.wire1 : COLORS.muted;
                    ctx.lineWidth = 1.5;
                    ctx.setLineDash([4, 3]);
                    ctx.beginPath();
                    ctx.moveTo(-bodyW + 13, 0);
                    ctx.bezierCurveTo(-4, 0, 2, targetOut.y, bodyW - 17, targetOut.y);
                    ctx.stroke();
                    ctx.restore();
                }
            }

            // Clean Textbook Block Title
            ctx.fillStyle = this.bw ? '#000000' : COLORS.titleText;
            ctx.font = '800 9.5px "JetBrains Mono", Inter, sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            const showCenteredTitle = !['LED', 'LED_BAR', 'RGB_LED', 'HEX_DIGIT', 'SEG7_DISPLAY', 'DOT_MATRIX', 'TTY', 'BUTTON', 'DIP_SWITCH', 'MATRIX_KEYPAD'].includes(gate.type);
            if (isMux) {
                ctx.fillText(gate.type === 'BIT_SELECTOR' ? 'BSEL' : 'MUX', 0, -6);
                ctx.font = '700 8px "JetBrains Mono", monospace';
                ctx.fillStyle = this.bw ? '#000000' : COLORS.muted;
                ctx.fillText(gate.type === 'MUX2' ? '2:1' : gate.type === 'MUX4' ? '4:1' : gate.type === 'MUX8' ? '8:1' : 'BIT', 0, 6);
            } else if (isDemux) {
                ctx.fillText('DEMUX', 0, -6);
                ctx.font = '700 8px "JetBrains Mono", monospace';
                ctx.fillStyle = this.bw ? '#000000' : COLORS.muted;
                ctx.fillText(gate.type === 'DEMUX2' ? '1:2' : gate.type === 'DEMUX8' ? '1:8' : '1:4', 0, 6);
            } else if (gate.type === 'ENC42' || gate.type === 'DEC24') {
                ctx.fillText(gate.type === 'ENC42' ? 'ENC' : 'DEC', 0, -6);
                ctx.font = '700 8px "JetBrains Mono", monospace';
                ctx.fillStyle = this.bw ? '#000000' : COLORS.muted;
                ctx.fillText(gate.type === 'ENC42' ? '4:2' : '2:4', 0, 6);
            } else if (gate.type === 'SUBCIRCUIT') {
                // Distinct professional hierarchical IC module styling (double inner frame + header bar)
                ctx.save();
                ctx.strokeStyle = this.bw ? '#000000' : 'rgba(167, 139, 250, 0.45)';
                ctx.lineWidth = this.bw ? 1.1 : 1.2;
                ctx.strokeRect(-bodyW + 3.5, -bodyH + 3.5, bodyW * 2 - 7, bodyH * 2 - 7);
                const hdrY = -bodyH + 22;
                ctx.beginPath();
                ctx.moveTo(-bodyW + 3.5, hdrY);
                ctx.lineTo(bodyW - 3.5, hdrY);
                ctx.stroke();
                ctx.restore();

                ctx.fillStyle = this.bw ? '#000000' : COLORS.titleText;
                ctx.font = '800 9.5px "JetBrains Mono", Inter, sans-serif';
                ctx.fillText(spec.label || 'SUB', 0, -bodyH + 12.5, bodyW * 2 - 14);

                const inCnt = (spec.inputs || []).length;
                const outCnt = (spec.outputs || []).length;
                if (this.bw) {
                    ctx.font = '700 7.5px "JetBrains Mono", monospace';
                    ctx.fillStyle = '#000000';
                    ctx.fillText('SUB', 0, 6);
                } else {
                    ctx.font = '700 7.5px "JetBrains Mono", monospace';
                    ctx.fillStyle = COLORS.muted;
                    ctx.fillText(`${inCnt}→${outCnt}`, 0, 2);
                    ctx.font = '600 6.8px Inter, system-ui, sans-serif';
                    ctx.fillStyle = 'rgba(196, 181, 253, 0.72)';
                    ctx.fillText('2× click', 0, bodyH - 10.5);
                }
            } else if (showCenteredTitle) {
                ctx.fillText(spec.label, 0, -bodyH + 11, bodyW * 2 - 8);
            }

            if ((gate.width || 1) > 1 && ['ADDER_N', 'SUBTRACTOR_N', 'MULTIPLIER_N', 'DIVIDER_N', 'NEGATOR_N', 'ABS_N', 'MINMAX_N', 'SQRT_N', 'POW_N', 'SHIFTER_N', 'COMPARATOR_N', 'REGISTER_N', 'COUNTER_N', 'SHIFT_REG_N', 'BIT_SELECTOR', 'DIP_SWITCH', 'LED_BAR'].includes(gate.type)) {
                ctx.font = '700 7px "JetBrains Mono", monospace';
                ctx.fillStyle = this.bw ? '#000000' : COLORS.muted;
                ctx.textAlign = 'right';
                ctx.fillText(`/${gate.width}`, bodyW - 4, -bodyH + 10);
            }

            if (gate.type === 'BIT_EXTENDER') {
                const inW = spec.inputs?.[0]?.width || 4;
                const outW = spec.outputs?.[0]?.width || 8;
                const extMode = (gate.props?.extMode || 'zero').toUpperCase();
                ctx.fillStyle = this.bw ? '#000000' : COLORS.muted;
                ctx.font = '700 7.5px "JetBrains Mono", monospace';
                ctx.textAlign = 'center';
                ctx.fillText(`${extMode} ${inW}→${outW}`, 0, 12);
            } else if (gate.type === 'PLA') {
                ctx.fillStyle = this.bw ? '#000000' : COLORS.muted;
                ctx.font = '700 7.5px "JetBrains Mono", monospace';
                ctx.textAlign = 'center';
                const rowCount = Array.isArray(gate.props?.rows) ? gate.props.rows.length : 0;
                ctx.fillText(`AND|OR`, 0, -2);
                ctx.fillText(`${rowCount}T`, 0, 11);
            }

            // Interactive I/O & Extended Interior Diagrams (ALL live readouts strictly suppressed in this.bw mode!)
            const st = evalNode?.state || gate.state;
            const inPinLv = (pinName) => evaluation?.pinValues?.get(L.pinKey(gate.id, pinName));

            if (gate.type === 'LED') {
                const lv = inPinLv('in0');
                const lit = !this.bw && Boolean(lv && lv.isFullyDefined && lv.isFullyDefined() && (lv.toInt() & 1));
                ctx.beginPath();
                ctx.arc(4, 0, 12, 0, Math.PI * 2);
                ctx.fillStyle = this.bw ? '#ffffff' : (lit ? (gate.props?.color || '#ef4444') : 'rgba(148,163,184,0.16)');
                ctx.strokeStyle = this.bw ? '#000000' : (lit ? '#fca5a5' : COLORS.gateStroke);
                ctx.lineWidth = 1.6;
                ctx.fill();
                ctx.stroke();
            } else if (gate.type === 'RGB_LED') {
                const rOn = !this.bw && (inPinLv('in0')?.toInt?.() & 1);
                const gOn = !this.bw && (inPinLv('in1')?.toInt?.() & 1);
                const bOn = !this.bw && (inPinLv('in2')?.toInt?.() & 1);
                const fillCol = (rOn || gOn || bOn)
                    ? `rgb(${rOn ? 239 : 30}, ${gOn ? 224 : 30}, ${bOn ? 255 : 40})`
                    : 'rgba(148,163,184,0.16)';
                ctx.beginPath();
                ctx.arc(4, 0, 14, 0, Math.PI * 2);
                ctx.fillStyle = this.bw ? '#ffffff' : fillCol;
                ctx.strokeStyle = this.bw ? '#000000' : COLORS.gateStroke;
                ctx.lineWidth = 1.6;
                ctx.fill();
                ctx.stroke();
            } else if (gate.type === 'LED_BAR') {
                const lv = inPinLv('in0');
                const val = (!this.bw && lv && lv.isFullyDefined && lv.isFullyDefined()) ? lv.toInt() : 0;
                const bitsCount = Math.max(1, Math.min(16, gate.width || 8));
                const segW = Math.min(9, Math.floor((bodyW * 2 - 22) / bitsCount));
                const startX = -((bitsCount * segW) / 2) + 8;
                for (let b = 0; b < bitsCount; b++) {
                    const isOn = !this.bw && Boolean((val >>> (bitsCount - 1 - b)) & 1);
                    ctx.fillStyle = this.bw ? '#ffffff' : (isOn ? '#22c55e' : 'rgba(148,163,184,0.16)');
                    ctx.strokeStyle = this.bw ? '#000000' : (isOn ? '#86efac' : COLORS.badgeBorder);
                    ctx.lineWidth = 1;
                    ctx.fillRect(startX + b * segW, -13, segW - 2, 26);
                    ctx.strokeRect(startX + b * segW, -13, segW - 2, 26);
                }
            } else if (gate.type === 'HEX_DIGIT' || gate.type === 'SEG7_DISPLAY') {
                const lv = inPinLv('in0');
                const dpLv = inPinLv('in1');
                const val = (!this.bw && lv && lv.isFullyDefined && lv.isFullyDefined()) ? lv.toInt() : null;
                const segMask = val === null ? 0 : (gate.type === 'HEX_DIGIT' ? HEX_TO_SEG7[val & 0xF] : (val & 0x7F));
                const dpOn = !this.bw && Boolean(dpLv && dpLv.isFullyDefined && dpLv.isFullyDefined() && (dpLv.toInt() & 1));

                ctx.save();
                ctx.translate(6, 0);
                for (let s = 0; s < 7; s++) {
                    const isOn = !this.bw && Boolean((segMask >> s) & 1);
                    const pts = SEG7_BIT_POLYGONS[s];
                    ctx.beginPath();
                    ctx.moveTo(pts[0][0], pts[0][1]);
                    for (let p = 1; p < pts.length; p++) ctx.lineTo(pts[p][0], pts[p][1]);
                    ctx.closePath();
                    ctx.fillStyle = this.bw ? '#ffffff' : (isOn ? '#ef4444' : 'rgba(148,163,184,0.16)');
                    ctx.strokeStyle = this.bw ? '#000000' : (isOn ? '#fca5a5' : 'rgba(148,163,184,0.35)');
                    ctx.lineWidth = 0.9;
                    ctx.fill();
                    ctx.stroke();
                }
                ctx.beginPath();
                ctx.arc(19, 23, 2.6, 0, Math.PI * 2);
                ctx.fillStyle = this.bw ? '#ffffff' : (dpOn ? '#ef4444' : 'rgba(148,163,184,0.16)');
                ctx.fill();
                ctx.stroke();
                ctx.restore();
            } else if (gate.type === 'DOT_MATRIX') {
                const cols = Math.max(1, Math.min(16, gate.props?.cols || 5));
                const rows = Math.max(1, Math.min(16, gate.props?.rows || 7));
                const colLv = inPinLv('in0');
                const rowLv = inPinLv('in1');
                const colMask = (!this.bw && colLv && colLv.isFullyDefined && colLv.isFullyDefined()) ? colLv.toInt() : 0;
                const rowMask = (!this.bw && rowLv && rowLv.isFullyDefined && rowLv.isFullyDefined()) ? rowLv.toInt() : ((1 << rows) - 1);
                const cell = 8;
                const x0 = -((cols * cell) / 2) + 12;
                const y0 = -((rows * cell) / 2) + 6;
                for (let r = 0; r < rows; r++) {
                    for (let c = 0; c < cols; c++) {
                        const lit = !this.bw && Boolean(((colMask >> c) & 1) && ((rowMask >> r) & 1));
                        ctx.beginPath();
                        ctx.arc(x0 + c * cell + 3, y0 + r * cell + 3, 2.7, 0, Math.PI * 2);
                        ctx.fillStyle = this.bw ? '#ffffff' : (lit ? '#ef4444' : 'rgba(148,163,184,0.18)');
                        ctx.strokeStyle = this.bw ? '#000000' : (lit ? '#fca5a5' : 'rgba(148,163,184,0.32)');
                        ctx.lineWidth = 0.8;
                        ctx.fill();
                        ctx.stroke();
                    }
                }
            } else if (gate.type === 'TTY') {
                ctx.fillStyle = this.bw ? '#ffffff' : '#04070d';
                ctx.strokeStyle = this.bw ? '#000000' : COLORS.badgeBorder;
                ctx.lineWidth = 1.2;
                ctx.fillRect(-bodyW + 28, -bodyH + 10, bodyW * 2 - 34, bodyH * 2 - 20);
                ctx.strokeRect(-bodyW + 28, -bodyH + 10, bodyW * 2 - 34, bodyH * 2 - 20);
                if (!this.bw) {
                    const lines = Array.isArray(st?.lines) ? st.lines.slice(-5) : [''];
                    ctx.fillStyle = '#37e0a1';
                    ctx.font = '600 9px "JetBrains Mono", monospace';
                    ctx.textAlign = 'left';
                    ctx.textBaseline = 'top';
                    lines.forEach((ln, idx) => {
                        ctx.fillText(ln.slice(-18), -bodyW + 33, -bodyH + 14 + idx * 14, bodyW * 2 - 44);
                    });
                } else {
                    ctx.fillStyle = '#000000';
                    ctx.font = '700 10px "JetBrains Mono", monospace';
                    ctx.textAlign = 'center';
                    ctx.textBaseline = 'middle';
                    ctx.fillText('TTY', 12, 0);
                }
            } else if (gate.type === 'BUTTON') {
                const pressed = !this.bw && Boolean(st?.pressed);
                ctx.beginPath();
                ctx.arc(-4, 0, 12, 0, Math.PI * 2);
                ctx.fillStyle = this.bw ? '#ffffff' : (pressed ? COLORS.wire1 : COLORS.badgeBg);
                ctx.strokeStyle = this.bw ? '#000000' : (pressed ? '#ffffff' : COLORS.gateStroke);
                ctx.lineWidth = 1.8;
                ctx.fill();
                ctx.stroke();
                ctx.fillStyle = this.bw ? '#000000' : (pressed ? '#04070d' : COLORS.text);
                ctx.font = '700 8px "JetBrains Mono", monospace';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText('BTN', -4, 0.5);
            } else if (gate.type === 'DIP_SWITCH') {
                const val = (!this.bw && st) ? (Number(st.value) || 0) : 0;
                const bits = Math.max(1, Math.min(8, gate.width || 4));
                const rowH = Math.min(13, Math.floor((bodyH * 2 - 14) / bits));
                const y0 = -((bits * rowH) / 2);
                for (let b = 0; b < bits; b++) {
                    const on = !this.bw && Boolean((val >> (bits - 1 - b)) & 1);
                    const ry = y0 + b * rowH;
                    ctx.fillStyle = this.bw ? '#ffffff' : (on ? 'rgba(61,217,255,0.22)' : COLORS.badgeBg);
                    ctx.strokeStyle = this.bw ? '#000000' : (on ? COLORS.wire1 : COLORS.badgeBorder);
                    ctx.lineWidth = 1;
                    ctx.fillRect(-bodyW + 8, ry + 1, bodyW * 2 - 28, rowH - 2);
                    ctx.strokeRect(-bodyW + 8, ry + 1, bodyW * 2 - 28, rowH - 2);
                }
            } else if (gate.type === 'MATRIX_KEYPAD') {
                const pressed = !this.bw && Boolean(st?.pressed);
                const curKey = st?.key ?? 0;
                const labels = ['1','2','3','A','4','5','6','B','7','8','9','C','*','0','#','D'];
                const cell = 13;
                const x0 = -26, y0 = -24;
                ctx.font = '700 7.5px "JetBrains Mono", monospace';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                for (let i = 0; i < 16; i++) {
                    const r = Math.floor(i / 4), c = i % 4;
                    const active = pressed && curKey === i;
                    ctx.fillStyle = this.bw ? '#ffffff' : (active ? COLORS.wire1 : COLORS.badgeBg);
                    ctx.strokeStyle = this.bw ? '#000000' : (active ? '#ffffff' : COLORS.badgeBorder);
                    ctx.lineWidth = 0.9;
                    ctx.fillRect(x0 + c * cell, y0 + r * cell, cell - 2, cell - 2);
                    ctx.strokeRect(x0 + c * cell, y0 + r * cell, cell - 2, cell - 2);
                    ctx.fillStyle = this.bw ? '#000000' : (active ? '#04070d' : COLORS.text);
                    ctx.fillText(labels[i], x0 + c * cell + (cell - 2) / 2, y0 + r * cell + (cell - 2) / 2);
                }
            } else if (gate.type === 'PROBE') {
                if (!this.bw) {
                    const v = st?.value || inPinLv('in0');
                    const txt = v && typeof v.formatRadix === 'function' ? v.formatRadix(gate.props?.radix || 'hex') : 'Z';
                    ctx.fillStyle = COLORS.wire1;
                    ctx.font = '800 11px "JetBrains Mono", monospace';
                    ctx.textAlign = 'center';
                    ctx.textBaseline = 'middle';
                    ctx.fillText(txt, 4, 4, bodyW * 2 - 14);
                }
            } else if (!this.bw && (gate.type === 'REGISTER_N' || gate.type === 'COUNTER_N' || gate.type === 'SHIFT_REG_N' || gate.type === 'RANDOM')) {
                const val = gate.type === 'RANDOM' ? (st?.q ?? 0) : (st?.value ?? 0);
                const w = Math.max(1, gate.width || 8);
                const hexDigits = Math.ceil(w / 4);
                const hexTxt = '0x' + (val >>> 0).toString(16).toUpperCase().padStart(hexDigits, '0');
                ctx.fillStyle = COLORS.wire1;
                ctx.font = '800 9.5px "JetBrains Mono", monospace';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText(hexTxt, 0, 2, bodyW * 2 - 16);
            } else if (!this.bw && (gate.type === 'RAM' || gate.type === 'DUAL_RAM' || gate.type === 'ROM')) {
                const memObj = gate.type === 'ROM' ? (gate.props?.data || st?.mem || {}) : (st?.mem || {});
                const nonZero = Object.keys(memObj).length;
                ctx.fillStyle = COLORS.muted;
                ctx.font = '700 8px "JetBrains Mono", monospace';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText(`${gate.props?.addrBits || 4}×${gate.props?.dataBits || 8}b`, 0, -4);
                ctx.fillStyle = COLORS.wire1;
                ctx.fillText(`${nonZero} words`, 0, 10);
            } else if (!this.bw && gate.type === 'KEYBOARD') {
                const buf = Array.isArray(st?.buffer) ? st.buffer : [];
                const ch = buf.length ? String.fromCharCode(buf[0] & 0x7F) : '—';
                ctx.fillStyle = buf.length ? COLORS.wire1 : COLORS.muted;
                ctx.font = '700 8.5px "JetBrains Mono", monospace';
                ctx.textAlign = 'center';
                ctx.fillText(`Q:${buf.length} [${ch}]`, -4, 4, bodyW * 2 - 22);
            } else if (!this.bw && gate.type === 'RTC' && valid) {
                const hh = String(pinLives.out2 ?? 0).padStart(2, '0');
                const mm = String(pinLives.out1 ?? 0).padStart(2, '0');
                const ss = String(pinLives.out ?? 0).padStart(2, '0');
                ctx.fillStyle = COLORS.wire1;
                ctx.font = '800 9px "JetBrains Mono", monospace';
                ctx.textAlign = 'center';
                ctx.fillText(`${hh}:${mm}:${ss}`, -4, 4, bodyW * 2 - 24);
            } else if (!this.bw && gate.type === 'POWER_ON_RESET') {
                const rst = pinLives.out === 1;
                ctx.fillStyle = rst ? COLORS.amber : COLORS.muted;
                ctx.font = '800 8.5px "JetBrains Mono", monospace';
                ctx.textAlign = 'center';
                ctx.fillText(rst ? 'RST=1' : 'RST=0', -4, 7);
            } else if (gate.type === 'CLOCK') {
                const isHi = this.bw ? false : Boolean(st?.q);
                const hz = Number(gate.hz) || 1;
                ctx.beginPath();
                const wx0 = -bodyW + 8, wx1 = bodyW - 22;
                const wyHi = -6, wyLo = 8;
                const seg = (wx1 - wx0) / 4;
                if (isHi) {
                    ctx.moveTo(wx0, wyLo); ctx.lineTo(wx0 + seg, wyLo);
                    ctx.lineTo(wx0 + seg, wyHi); ctx.lineTo(wx0 + seg * 2, wyHi);
                    ctx.lineTo(wx0 + seg * 2, wyLo); ctx.lineTo(wx0 + seg * 3, wyLo);
                    ctx.lineTo(wx0 + seg * 3, wyHi); ctx.lineTo(wx1, wyHi);
                } else {
                    ctx.moveTo(wx0, wyHi); ctx.lineTo(wx0 + seg, wyHi);
                    ctx.lineTo(wx0 + seg, wyLo); ctx.lineTo(wx0 + seg * 2, wyLo);
                    ctx.lineTo(wx0 + seg * 2, wyHi); ctx.lineTo(wx0 + seg * 3, wyHi);
                    ctx.lineTo(wx0 + seg * 3, wyLo); ctx.lineTo(wx1, wyLo);
                }
                ctx.strokeStyle = this.bw ? '#000000' : (isHi ? COLORS.wire1 : COLORS.muted);
                ctx.lineWidth = 2.0;
                ctx.stroke();

                if (!this.bw) {
                    ctx.fillStyle = isHi ? COLORS.wire1 : COLORS.muted;
                    ctx.font = '700 7.5px "JetBrains Mono", monospace';
                    ctx.textAlign = 'center';
                    ctx.fillText(`${hz}Hz · ${gate.running === false ? 'HOLD' : (isHi ? 'HI' : 'LO')}`, 0, bodyH - 9);
                }
            } else if (gate.type === 'TIMER555') {
                const isHi = this.bw ? false : Boolean(st?.q);
                ctx.beginPath();
                const wx0 = -18, wx1 = 18;
                const wyHi = -8, wyLo = 8;
                const seg = (wx1 - wx0) / 4;
                if (isHi) {
                    ctx.moveTo(wx0, wyLo); ctx.lineTo(wx0 + seg, wyLo);
                    ctx.lineTo(wx0 + seg, wyHi); ctx.lineTo(wx0 + seg * 2, wyHi);
                    ctx.lineTo(wx0 + seg * 2, wyLo); ctx.lineTo(wx0 + seg * 3, wyLo);
                    ctx.lineTo(wx0 + seg * 3, wyHi); ctx.lineTo(wx1, wyHi);
                } else {
                    ctx.moveTo(wx0, wyHi); ctx.lineTo(wx0 + seg, wyHi);
                    ctx.lineTo(wx0 + seg, wyLo); ctx.lineTo(wx0 + seg * 2, wyLo);
                    ctx.lineTo(wx0 + seg * 2, wyHi); ctx.lineTo(wx0 + seg * 3, wyHi);
                    ctx.lineTo(wx0 + seg * 3, wyLo); ctx.lineTo(wx1, wyLo);
                }
                ctx.strokeStyle = this.bw ? '#000000' : (isHi ? COLORS.wire1 : COLORS.muted);
                ctx.lineWidth = 1.8;
                ctx.stroke();

                if (!this.bw) {
                    ctx.fillStyle = isHi ? COLORS.wire1 : COLORS.muted;
                    ctx.font = '700 7.5px "JetBrains Mono", monospace';
                    ctx.textAlign = 'center';
                    ctx.fillText(st?.mode || 'ASTABLE', 0, bodyH - 12);
                }
            } else if (!this.bw && (gate.type === 'CNT4' || gate.type === 'BCD_CNT') && st) {
                const cnt = (Number(st.count) || 0) & 0x0f;
                const hex = cnt.toString(16).toUpperCase();
                const cw = 10.5, ch = 15, startX = -21, cy = -12;
                for (let b = 3; b >= 0; b--) {
                    const bit = (cnt >> b) & 1;
                    const cx = startX + (3 - b) * cw;
                    ctx.fillStyle = bit ? (light ? 'rgba(2,132,199,0.2)' : 'rgba(61,217,255,0.24)') : COLORS.badgeBg;
                    ctx.strokeStyle = bit ? COLORS.wire1 : COLORS.badgeBorder;
                    ctx.lineWidth = 1;
                    ctx.fillRect(cx, cy, cw, ch);
                    ctx.strokeRect(cx, cy, cw, ch);
                    ctx.fillStyle = bit ? COLORS.wire1 : COLORS.muted;
                    ctx.font = '700 8px "JetBrains Mono", monospace';
                    ctx.textAlign = 'center';
                    ctx.fillText(String(bit), cx + cw / 2, cy + ch / 2 + 0.5);
                }
                ctx.fillStyle = COLORS.text;
                ctx.font = '800 8.5px "JetBrains Mono", monospace';
                ctx.textAlign = 'center';
                ctx.fillText(gate.type === 'BCD_CNT' ? `BCD ${cnt}` : `0x${hex}`, 0, 14);
            } else if (!this.bw && (gate.type === 'REG4' || gate.type === 'SREG4' || gate.type === 'SISO4' || gate.type === 'PISO4' || gate.type === 'USR4' || gate.type === 'RING4' || gate.type === 'JOHN4') && st) {
                const bits = Array.isArray(st.bits) ? st.bits : [0, 0, 0, 0];
                const cw = 10.5, ch = 15, startX = -21, cy = -12;
                for (let i = 0; i < 4; i++) {
                    const bit = bits[3 - i] ? 1 : 0;
                    const cx = startX + i * cw;
                    ctx.fillStyle = bit ? (light ? 'rgba(2,132,199,0.2)' : 'rgba(61,217,255,0.24)') : COLORS.badgeBg;
                    ctx.strokeStyle = bit ? COLORS.wire1 : COLORS.badgeBorder;
                    ctx.lineWidth = 1;
                    ctx.fillRect(cx, cy, cw, ch);
                    ctx.strokeRect(cx, cy, cw, ch);
                    ctx.fillStyle = bit ? COLORS.wire1 : COLORS.muted;
                    ctx.font = '700 8px "JetBrains Mono", monospace';
                    ctx.textAlign = 'center';
                    ctx.fillText(String(bit), cx + cw / 2, cy + ch / 2 + 0.5);
                }
                ctx.fillStyle = COLORS.muted;
                ctx.font = '700 7px "JetBrains Mono", monospace';
                ctx.textAlign = 'center';
                const modeLbl = gate.type === 'SREG4' ? 'SI→Q3'
                    : gate.type === 'SISO4' ? 'SI→SO'
                    : gate.type === 'PISO4' ? (st.mode || 'P→S')
                    : gate.type === 'USR4' ? (st.mode || 'HOLD')
                    : gate.type === 'RING4' ? 'RING'
                    : gate.type === 'JOHN4' ? 'TWIST'
                    : (st.mode || 'HOLD');
                ctx.fillText(modeLbl, 0, 14);
            } else if (!this.bw && spec.stateful && st && !['RAM', 'DUAL_RAM', 'ROM', 'REGISTER_N', 'COUNTER_N', 'SHIFT_REG_N', 'RANDOM', 'RTC', 'BUTTON', 'DIP_SWITCH', 'TTY', 'KEYBOARD', 'MATRIX_KEYPAD', 'SUBCIRCUIT', 'POWER_ON_RESET'].includes(gate.type)) {
                const isInvalid = Boolean(st.invalid);
                const qVal = st.q ? 1 : 0;
                const badgeText = isInvalid ? 'INV!' : `Q=${qVal}`;
                ctx.fillStyle = isInvalid
                    ? 'rgba(239, 68, 68, 0.22)'
                    : qVal === 1
                    ? (light ? 'rgba(5, 150, 105, 0.16)' : 'rgba(16, 185, 129, 0.22)')
                    : COLORS.badgeBg;
                ctx.strokeStyle = isInvalid
                    ? '#ef4444'
                    : qVal === 1
                    ? COLORS.emerald
                    : COLORS.badgeBorder;
                ctx.lineWidth = 1.1;
                ctx.fillRect(-16, -24, 32, 16);
                ctx.strokeRect(-16, -24, 32, 16);

                ctx.fillStyle = isInvalid ? '#ef4444' : (qVal === 1 ? COLORS.emerald : COLORS.muted);
                ctx.font = '800 8px "JetBrains Mono", monospace';
                ctx.textAlign = 'center';
                ctx.fillText(badgeText, 0, -15.5);
            } else if (!this.bw && (gate.type === 'HA' || gate.type === 'FA') && valid) {
                const sumVal = (pinLives.out ? 1 : 0) + ((pinLives.out1 ? 1 : 0) * 2);
                ctx.fillStyle = light ? 'rgba(2, 132, 199, 0.12)' : 'rgba(56, 189, 248, 0.14)';
                ctx.strokeStyle = COLORS.wire1;
                ctx.lineWidth = 1;
                ctx.fillRect(-14, bodyH - 26, 28, 16);
                ctx.strokeRect(-14, bodyH - 26, 28, 16);
                ctx.fillStyle = COLORS.wire1;
                ctx.font = '800 8px "JetBrains Mono", monospace';
                ctx.textAlign = 'center';
                ctx.fillText(`Σ=${sumVal}`, 0, bodyH - 17.5);
            } else if (!this.bw && gate.type === 'COMP2' && valid) {
                const sym = pinLives.out === 1 ? '>' : (pinLives.out1 === 1 ? '=' : '<');
                ctx.fillStyle = COLORS.wire1;
                ctx.font = '900 16px "JetBrains Mono", monospace';
                ctx.textAlign = 'center';
                ctx.fillText(sym, 0, 2);
            } else if (!this.bw && isMux && valid && evalNode?.inputValues) {
                const iv = evalNode.inputValues;
                const selIdx = gate.type === 'MUX2'
                    ? (iv[2] === 1 ? 1 : 0)
                    : ((iv[4] === 1 ? 2 : 0) + (iv[5] === 1 ? 1 : 0));
                ctx.fillStyle = COLORS.wire1;
                ctx.font = '700 8px "JetBrains Mono", monospace';
                ctx.textAlign = 'center';
                ctx.fillText(`D${selIdx}→Y`, 0, halfHRight - 13);
            } else if (!this.bw && isDemux && valid && evalNode?.inputValues) {
                const iv = evalNode.inputValues;
                const selIdx = (iv[1] === 1 ? 2 : 0) + (iv[2] === 1 ? 1 : 0);
                ctx.fillStyle = COLORS.wire1;
                ctx.font = '700 8px "JetBrains Mono", monospace';
                ctx.textAlign = 'center';
                ctx.fillText(`D→Y${selIdx}`, 0, halfHLeft - 13);
            }

            ctx.fillText = origBlockFillText;
            ctx.restore();
        }

        drawGateNode(gate, evalNode, isSelected, isHovered, alpha = 1, doc = null, evaluation = null) {
            const spec = (L.BLOCK_SPECS && L.BLOCK_SPECS[gate.type]) || (L.getBlockSpec && L.getBlockSpec(gate, doc));
            if (spec) {
                this.drawBlockNode(gate, spec, evalNode, isSelected, isHovered, alpha, doc, evaluation);
                return;
            }
            const ctx = this.ctx;
            const { x, y } = gate.position;
            const type = gate.type;
            const fanIn = L.normalizeFanIn(type, gate.fanIn, gate, doc);
            const pinYs = L.gatePinOffsets(fanIn);
            const halfH = fanIn > 4 ? Math.max(26, Math.round(((fanIn - 1) * 18) / 2) + 12) : 26;
            const inverted = L.INVERTING_GATES.has(type);
            const negMask = gate.negatedMask || 0;
            const width = Math.max(1, gate.width || 1);
            const isBus = width > 1;
            const valid = Boolean(evalNode && evalNode.valid);
            const loop = Boolean(evalNode && evalNode.loop);
            const lv = evalNode?.logicValue;
            const isErr = Boolean(lv && typeof lv.isErrorValue === 'function' && lv.isErrorValue());
            const isUnk = Boolean(lv && typeof lv.isUnknown === 'function' && lv.isUnknown());
            const live = valid ? evalNode.live : null;
            const isActive = isBus ? (valid && !isErr && !isUnk) : live === 1;

            ctx.save();
            ctx.globalAlpha = alpha;
            ctx.translate(x, y);
            ctx.rotate(((gate.rotation || 0) * Math.PI) / 180);

            if (!this.bw && (isHovered || isSelected)) {
                ctx.fillStyle = isHovered ? COLORS.hoverHalo : 'rgba(139, 157, 255, 0.16)';
                roundedRect(ctx, -44, -halfH - 6, 88, halfH * 2 + 12, 14);
                ctx.fill();
            }

            // Input lead lines from x = -48 to gate back wall (stopping before bubble if negated!)
            ctx.strokeStyle = this.bw ? '#000000' : COLORS.gateStroke;
            ctx.lineWidth = isBus ? 3.2 : (this.bw ? 1.9 : 1.8);
            const bubbles = [];
            ctx.beginPath();
            pinYs.forEach((ly, idx) => {
                const stopX = inputLeadStopX(type, ly, halfH);
                const isNeg = Boolean((negMask >>> idx) & 1);
                ctx.moveTo(-48, ly);
                ctx.lineTo(isNeg ? stopX - 7.5 : stopX, ly);
                if (isNeg) bubbles.push({ x: stopX - 3.8, y: ly });
            });
            ctx.stroke();

            // Output lead line to x = +48 (with Z/E/1/0 coloring)
            const frontX = (type === 'NOT' || type === 'BUF') ? 20 : 26;
            const leadStartX = inverted ? frontX + 11 : frontX;
            ctx.strokeStyle = this.bw ? '#000000' : (loop || isErr ? COLORS.wireE : isUnk ? COLORS.wireZ : isActive ? COLORS.wire1 : COLORS.gateStroke);
            ctx.beginPath();
            ctx.moveTo(leadStartX, 0);
            ctx.lineTo(48, 0);
            ctx.stroke();

            // Extra XOR / XNOR input arc
            if (type === 'XOR' || type === 'XNOR') {
                ctx.strokeStyle = this.bw ? '#000000' : (isSelected ? COLORS.selected : (isActive ? COLORS.wire1 : COLORS.gateStroke));
                ctx.lineWidth = 2.0;
                ctx.beginPath();
                ctx.moveTo(-31, -halfH);
                ctx.quadraticCurveTo(-21, 0, -31, halfH);
                ctx.stroke();
            }

            // Gate main body with subtle surface depth gradient and active glow (or crisp white/black in B&W)
            if (!this.bw && isActive && !loop && !isErr) {
                ctx.save();
                ctx.shadowColor = 'rgba(61, 217, 255, 0.28)';
                ctx.shadowBlur = 12;
                traceGateBody(ctx, type, halfH);
                ctx.strokeStyle = 'rgba(61, 217, 255, 0.35)';
                ctx.lineWidth = 3.2;
                ctx.stroke();
                ctx.restore();
            }

            if (this.bw) {
                ctx.fillStyle = '#ffffff';
                ctx.strokeStyle = '#000000';
                ctx.lineWidth = 2.1;
            } else {
                const bodyGrad = ctx.createLinearGradient(0, -halfH, 0, halfH);
                if (isActive) {
                    bodyGrad.addColorStop(0, COLORS.gateFillActTop);
                    bodyGrad.addColorStop(1, COLORS.gateFillActBot);
                } else {
                    bodyGrad.addColorStop(0, COLORS.gateFillTop);
                    bodyGrad.addColorStop(1, COLORS.gateFillBot);
                }
                ctx.fillStyle = bodyGrad;
                ctx.strokeStyle = isSelected
                    ? COLORS.selected
                    : (loop || isErr)
                    ? COLORS.wireLoop
                    : isActive
                    ? COLORS.gateStroke1
                    : COLORS.gateStroke;
                ctx.lineWidth = isSelected ? 2.5 : 2.0;
            }
            traceGateBody(ctx, type, halfH);
            ctx.fill();
            ctx.stroke();

            // Input negation bubbles
            for (const b of bubbles) {
                ctx.fillStyle = this.bw ? '#ffffff' : COLORS.gateFill;
                ctx.strokeStyle = this.bw ? '#000000' : COLORS.gateStroke;
                ctx.lineWidth = 1.5;
                ctx.beginPath();
                ctx.arc(b.x, b.y, 3.6, 0, Math.PI * 2);
                ctx.fill();
                ctx.stroke();
            }

            // Output inversion bubble for NOT, NAND, NOR, XNOR
            if (inverted) {
                const bx = frontX + 5.5;
                ctx.fillStyle = this.bw ? '#ffffff' : COLORS.gateFill;
                ctx.strokeStyle = this.bw ? '#000000' : (isSelected ? COLORS.selected : (loop || isErr ? COLORS.wireLoop : isUnk ? COLORS.wireZ : isActive ? COLORS.gateStroke1 : COLORS.gateStroke));
                ctx.beginPath();
                ctx.arc(bx, 0, 5, 0, Math.PI * 2);
                ctx.fill();
                ctx.stroke();
            }

            // Subtle gate label fitted cleanly inside the widest interior region of each gate body
            ctx.save();
            const labelX = (type === 'NOT' || type === 'BUF')
                ? -9.5
                : (type === 'XOR' || type === 'XNOR')
                ? 1.5
                : -1.5;
            const maxLabelW = (type === 'NOT' || type === 'BUF') ? 18 : 24;
            ctx.translate(labelX, 0);
            ctx.rotate(-((gate.rotation || 0) * Math.PI) / 180);
            ctx.fillStyle = this.bw ? '#000000' : (isActive ? COLORS.wire1 : COLORS.muted);
            ctx.font = (type.length >= 4 || type === 'NOT' || type === 'BUF')
                ? '600 8.5px Inter, system-ui, sans-serif'
                : '600 9.2px Inter, system-ui, sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(type, 0, 0.5, maxLabelW);
            if ((type === 'XOR' || type === 'XNOR') && gate.xorMode === 'one') {
                ctx.font = '700 6.5px "JetBrains Mono", monospace';
                ctx.fillStyle = this.bw ? '#000000' : COLORS.amber;
                ctx.fillText('=1', 0, -10);
            }
            if (isBus) {
                ctx.font = '700 7.5px "JetBrains Mono", monospace';
                ctx.fillStyle = this.bw ? '#000000' : COLORS.muted;
                ctx.fillText(`/${width}`, 0, 12);
            }
            if (gate.outputMode && gate.outputMode !== '01') {
                ctx.font = '700 7px "JetBrains Mono", monospace';
                ctx.fillStyle = this.bw ? '#000000' : COLORS.amber;
                ctx.fillText(gate.outputMode, 0, -12);
            }
            ctx.restore();

            ctx.restore();
        }

        drawPins(pins, evaluation, hoverPinKey, activeWireStartPin) {
            const ctx = this.ctx;
            const pinVals = evaluation?.pinValues;
            const canConn = L.canConnectPins || ((a, b) => a && b && a.role !== b.role && a.nodeId !== b.nodeId);
            for (const pin of pins.values()) {
                if (this.bw) {
                    ctx.beginPath();
                    ctx.arc(pin.x, pin.y, 2.8, 0, Math.PI * 2);
                    ctx.fillStyle = '#ffffff';
                    ctx.strokeStyle = '#000000';
                    ctx.lineWidth = 1.4;
                    ctx.fill();
                    ctx.stroke();
                    continue;
                }
                const isHover = hoverPinKey === pin.key;
                const isStart = activeWireStartPin && activeWireStartPin.key === pin.key;
                const isCompatibleTarget = activeWireStartPin && canConn(activeWireStartPin, pin);
                const nodeEval = evaluation?.nodes.get(pin.nodeId);
                const r = (isHover || isStart) ? 5.5 : isCompatibleTarget ? 4.4 : 3.6;

                if (isHover || isStart || isCompatibleTarget) {
                    ctx.save();
                    ctx.beginPath();
                    ctx.arc(pin.x, pin.y, (isHover || isStart) ? 9.5 : 7.5, 0, Math.PI * 2);
                    ctx.fillStyle = (isHover || isStart) ? 'rgba(246, 185, 68, 0.24)' : 'rgba(61, 217, 255, 0.16)';
                    ctx.fill();
                    ctx.restore();
                }

                ctx.beginPath();
                ctx.arc(pin.x, pin.y, r, 0, Math.PI * 2);
                if (isHover || isStart) {
                    ctx.fillStyle = COLORS.pinHover;
                    ctx.fill();
                } else if (isCompatibleTarget) {
                    ctx.fillStyle = COLORS.wire1;
                    ctx.strokeStyle = '#ffffff';
                    ctx.lineWidth = 1.2;
                    ctx.fill();
                    ctx.stroke();
                } else {
                    const pv = pinVals?.get(pin.key);
                    let fillCol = COLORS.pinFill;
                    if (pv && typeof pv.isErrorValue === 'function') {
                        if (pv.isErrorValue()) fillCol = COLORS.wireE;
                        else if (pv.isUnknown()) fillCol = COLORS.wireZ;
                        else if (pv.isFullyDefined() && pv.toInt() !== 0) fillCol = COLORS.wire1;
                    } else {
                        const outLive = (pin.role === 'out' && nodeEval?.valid)
                            ? (L.getSourcePinLive ? L.getSourcePinLive(nodeEval, pin.pin) : nodeEval.live)
                            : null;
                        if (outLive === 1) fillCol = COLORS.wire1;
                    }
                    ctx.fillStyle = fillCol;
                    ctx.strokeStyle = COLORS.gateStroke;
                    ctx.lineWidth = 1.4;
                    ctx.fill();
                    ctx.stroke();
                }
            }
        }

        render(doc, evaluation, uiState = {}) {
            if (!this.offscreen) this.resize();
            if (this.width <= 0 || this.height <= 0 || !this.canvas.width || !this.canvas.height) return;

            const ctx = this.ctx;
            const { panX, panY, zoom } = this.view;
            const { pins, routes, crossingsByWire, verticalSegments, junctions } = this.geometry(doc);
            const {
                selected = null,
                hoverNodeId = null,
                hoverPinKey = null,
                wireStartPin = null,
                wirePreviewPath = null,
                wireDraftJoints = null,
                placementPreview = null,
                dragSnapPreview = null
            } = uiState;

            // Clear the entire physical backing store in device pixels so zooming/moving never leaves ghost trails
            ctx.setTransform(1, 0, 0, 1, 0, 0);
            ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
            ctx.fillStyle = this.bw ? '#ffffff' : COLORS.bg;
            ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);

            // Set HiDPI logical pixel transform, draw background grid (skipped in B&W export), then enter world coordinates
            ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
            if (!this.bw) this.drawGrid();

            ctx.save();
            ctx.translate(this.width / 2 + panX, this.height / 2 + panY);
            ctx.scale(zoom, zoom);

            // 1. Draw wires (with rounded corners, bus thickness/badges, 4-state colors, and bridge hops)
            const oscNodeIds = new Set();
            if (evaluation?.isOscillating && evaluation?.oscPoints) {
                for (const ptKey of evaluation.oscPoints) {
                    const parts = String(ptKey).split(':');
                    if (parts[1]) oscNodeIds.add(parts[1]);
                }
            }
            const mismatchPinKeys = new Set();
            for (const wm of (evaluation?.widthErrors || evaluation?.widthMismatches || [])) {
                for (const pk of (wm?.pinKeys || [])) mismatchPinKeys.add(pk);
            }
            const hopPasses = [];
            for (const w of doc.wires) {
                const path = routes.get(w.id);
                const wEval = evaluation?.wires.get(w.id);
                const fk = L.pinKey(w.from?.nodeId, w.from?.pin);
                const tk = L.pinKey(w.to?.nodeId, w.to?.pin);
                const fp = pins.get(fk);
                const tp = pins.get(tk);
                const fw = fp?.width || 1;
                const tw = tp?.width || 1;
                const widthMismatch = Boolean((fp && tp && fw !== tw) || mismatchPinKeys.has(fk) || mismatchPinKeys.has(tk));
                const wireWidth = Math.max(fw, tw);
                const isSel = !this.bw && selected && selected.kind === 'wire' && selected.id === w.id;
                const isHoverSrc = !this.bw && hoverNodeId && w.from.nodeId === hoverNodeId;
                const isOsc = Boolean(oscNodeIds.has(w.from?.nodeId) || oscNodeIds.has(w.to?.nodeId));
                const pass = this.drawWirePath(path, {
                    live: wEval?.live,
                    loop: wEval?.loop,
                    floating: wEval?.floating,
                    logicValue: wEval?.logicValue || evaluation?.pinValues?.get(L.pinKey(w.from?.nodeId, w.from?.pin)),
                    width: wireWidth,
                    widthMismatch,
                    isOsc,
                    selected: isSel || isHoverSrc,
                    crossings: crossingsByWire?.get(w.id) || []
                });
                if (pass && pass.renderedArcs && pass.renderedArcs.length) {
                    hopPasses.push(pass);
                }
            }

            // 1a. Render overpass arches on top of vertical wires (with zero cut below the arch)
            this.drawBridgeHopOverpasses(hopPasses);

            // 1b. Draw solder dots on shared fan-out T-junctions
            this.drawJunctions(junctions, evaluation, this.bw ? null : hoverNodeId);

            // 1c. Draw draggable joint handles when a wire is selected
            if (!this.bw && selected && selected.kind === 'wire') {
                const selWire = doc.wires.find(w => w.id === selected.id);
                if (selWire && selWire.waypoints && selWire.waypoints.length) {
                    ctx.save();
                    for (const pt of selWire.waypoints) {
                        ctx.beginPath();
                        ctx.arc(pt.x, pt.y, 7.5, 0, Math.PI * 2);
                        ctx.fillStyle = 'rgba(246, 185, 68, 0.22)';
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

            // 2. Active wire preview (also computes live curved hops over vertical wires!)
            if (!this.bw && wirePreviewPath && wirePreviewPath.length >= 2) {
                const previewCrossings = [];
                if (verticalSegments && verticalSegments.length) {
                    for (let i = 1; i < wirePreviewPath.length; i++) {
                        const a = wirePreviewPath[i - 1];
                        const b = wirePreviewPath[i];
                        if (Math.abs(a.y - b.y) < 1e-4 && Math.abs(a.x - b.x) > 14) {
                            const minX = Math.min(a.x, b.x);
                            const maxX = Math.max(a.x, b.x);
                            const y = a.y;
                            for (const v of verticalSegments) {
                                const minY = Math.min(v.a.y, v.b.y);
                                const maxY = Math.max(v.a.y, v.b.y);
                                if (v.a.x > minX + 7 && v.a.x < maxX - 7 && y > minY + 3 && y < maxY - 3) {
                                    previewCrossings.push({ x: v.a.x, y, segIndex: i - 1 });
                                }
                            }
                        }
                    }
                }
                this.drawWirePath(wirePreviewPath, { preview: true, crossings: previewCrossings });

                // Render glowing anchor joints placed along the in-progress wire
                if (wireDraftJoints && wireDraftJoints.length) {
                    ctx.save();
                    for (const pt of wireDraftJoints) {
                        ctx.beginPath();
                        ctx.arc(pt.x, pt.y, 7.5, 0, Math.PI * 2);
                        ctx.fillStyle = 'rgba(61, 217, 255, 0.24)';
                        ctx.fill();
                        ctx.beginPath();
                        ctx.arc(pt.x, pt.y, 4, 0, Math.PI * 2);
                        ctx.fillStyle = '#ffffff';
                        ctx.strokeStyle = COLORS.wire1;
                        ctx.lineWidth = 2;
                        ctx.fill();
                        ctx.stroke();
                    }
                    ctx.restore();
                }
            }

            // 2b. Snapped target shadow while dragging a node smoothly
            if (!this.bw && dragSnapPreview) {
                const { kind, node, point } = dragSnapPreview;
                const ghost = { ...node, position: point };
                if (kind === 'gate') {
                    this.drawGateNode(ghost, null, false, false, 0.28, doc, evaluation);
                } else if (kind === 'input' || kind === 'const') {
                    this.drawInputNode(ghost, kind, null, false, false, 0.28);
                } else if (kind === 'output') {
                    this.drawOutputNode(ghost, null, false, false, 0.28);
                }
            }

            // 3. Draw nodes
            for (const inp of doc.inputs) {
                const isSel = !this.bw && selected && selected.id === inp.id;
                const isHov = !this.bw && hoverNodeId === inp.id;
                this.drawInputNode(inp, 'input', evaluation?.nodes.get(inp.id), isSel, isHov, 1);
            }
            for (const c of doc.consts) {
                const isSel = !this.bw && selected && selected.id === c.id;
                const isHov = !this.bw && hoverNodeId === c.id;
                this.drawInputNode(c, 'const', evaluation?.nodes.get(c.id), isSel, isHov, 1);
            }
            for (const g of doc.gates) {
                const isSel = !this.bw && selected && selected.id === g.id;
                const isHov = !this.bw && hoverNodeId === g.id;
                this.drawGateNode(g, evaluation?.nodes.get(g.id), isSel, isHov, 1, doc, evaluation);
            }
            for (const out of doc.outputs) {
                const isSel = !this.bw && selected && selected.id === out.id;
                const isHov = !this.bw && hoverNodeId === out.id;
                this.drawOutputNode(out, evaluation?.nodes.get(out.id), isSel, isHov, 1);
            }

            // 3b. Oscillation locus halos around unstable feedback/oscillation nodes
            if (!this.bw && oscNodeIds.size > 0) {
                ctx.save();
                ctx.strokeStyle = COLORS.wireOsc || '#ff3b5c';
                ctx.lineWidth = 2.2;
                ctx.setLineDash([5, 3]);
                for (const nid of oscNodeIds) {
                    const found = L.findNode && L.findNode(doc, nid);
                    if (!found) continue;
                    const b = L.nodeBounds(found.node, found.kind, doc);
                    ctx.fillStyle = 'rgba(255, 59, 92, 0.12)';
                    roundedRect(ctx, b.left - 8, b.top - 8, (b.right - b.left) + 16, (b.bottom - b.top) + 16, 10);
                    ctx.fill();
                    ctx.stroke();
                }
                ctx.restore();
            }

            // 4. Translucent placement preview for ALL tools (inputs, outputs, constants, and gates)
            if (!this.bw && placementPreview) {
                const { tool, point, rotation = 0, subcircuitId = null } = placementPreview;
                const isGateTool = (L.isKnownGateType && L.isKnownGateType(tool)) || L.GATE_TYPES.includes(tool);
                if (isGateTool) {
                    const previewGate = L.createGate
                        ? L.createGate(tool, point.x, point.y, 2, null, { rotation, subcircuitId, doc })
                        : { type: tool, fanIn: L.normalizeFanIn(tool, 2), position: point, rotation, subcircuitId };
                    this.drawGateNode(
                        previewGate,
                        null,
                        false,
                        false,
                        0.58,
                        doc,
                        null
                    );
                } else if (tool === 'input') {
                    const nextName = L.nextInputName(doc);
                    if (nextName) {
                        this.drawInputNode(
                            { name: nextName, value: 0, position: point },
                            'input',
                            null,
                            false,
                            false,
                            0.58
                        );
                    }
                } else if (tool === 'output') {
                    const nextName = L.nextOutputName(doc);
                    if (nextName) {
                        this.drawOutputNode(
                            { name: nextName, position: point },
                            null,
                            false,
                            false,
                            0.58
                        );
                    }
                } else if (tool === 'switch') {
                    this.drawInputNode(
                        { value: 0, isSwitch: true, position: point },
                        'const',
                        null,
                        false,
                        false,
                        0.58
                    );
                } else if (tool === 'const1' || tool === 'const0') {
                    this.drawInputNode(
                        { value: tool === 'const1' ? 1 : 0, position: point },
                        'const',
                        null,
                        false,
                        false,
                        0.58
                    );
                }
            }

            // 5. Draw terminal pins
            this.drawPins(pins, evaluation, this.bw ? null : hoverPinKey, this.bw ? null : wireStartPin);

            // 6. Empty workspace prompt (matching Circuits Lab)
            if (!this.bw && !doc.inputs.length && !doc.gates.length && !doc.outputs.length && !doc.consts.length && !placementPreview) {
                ctx.save();
                ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
                ctx.fillStyle = COLORS.muted;
                ctx.font = '500 13px Inter, system-ui, sans-serif';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText(
                    'Place inputs (A–H), switches, logic gates, and outputs (Y0–Y7), then connect their pins — or choose an example above.',
                    this.width / 2,
                    this.height / 2
                );
                ctx.restore();
            }

            ctx.restore();
        }

        renderBWCanvas(doc, evaluation) {
            if (!doc || (!doc.inputs.length && !doc.gates.length && !doc.outputs.length && !doc.consts.length)) {
                return null;
            }
            const { pins, routes } = this.geometry(doc);
            const xs = [];
            const ys = [];
            const pushPt = (x, y) => {
                if (Number.isFinite(x) && Number.isFinite(y)) {
                    xs.push(x);
                    ys.push(y);
                }
            };
            const pushBounds = (node, kind) => {
                if (typeof L.nodeBounds === 'function') {
                    const b = L.nodeBounds(node, kind, doc);
                    if (b && Number.isFinite(b.left) && Number.isFinite(b.right) && Number.isFinite(b.top) && Number.isFinite(b.bottom)) {
                        pushPt(b.left, b.top);
                        pushPt(b.right, b.bottom);
                        return;
                    }
                }
                pushPt(node.position.x - 56, node.position.y - 44);
                pushPt(node.position.x + 56, node.position.y + 44);
            };
            for (const n of doc.inputs) pushBounds(n, 'input');
            for (const n of doc.consts) pushBounds(n, 'const');
            for (const n of doc.gates) pushBounds(n, 'gate');
            for (const n of doc.outputs) pushBounds(n, 'output');
            for (const p of pins.values()) pushPt(p.x, p.y);
            for (const path of routes.values()) {
                for (const p of path) pushPt(p.x, p.y);
            }
            if (!xs.length) return null;

            const pad = 56;
            const minX = Math.min(...xs) - pad;
            const maxX = Math.max(...xs) + pad;
            const minY = Math.min(...ys) - pad;
            const maxY = Math.max(...ys) + pad;
            const w = Math.max(480, Math.ceil(maxX - minX));
            const h = Math.max(280, Math.ceil(maxY - minY));
            const dpr = Math.max(1, Math.min(2.5, 3400 / Math.max(w, h)));

            const off = document.createElement('canvas');
            off.width = Math.round(w * dpr);
            off.height = Math.round(h * dpr);
            const bwRen = new Renderer(off, { offscreen: true, bw: true });
            bwRen.width = w;
            bwRen.height = h;
            bwRen.dpr = dpr;
            bwRen.view = {
                zoom: 1,
                panX: -((minX + maxX) / 2),
                panY: -((minY + maxY) / 2)
            };
            bwRen.render(doc, evaluation || null, {});
            return off;
        }
    }

    Object.assign(L, {
        COLORS,
        Renderer
    });

    if (typeof module !== 'undefined' && module.exports) {
        module.exports = L;
    }
})(typeof window !== 'undefined' ? window : globalThis);
