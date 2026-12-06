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
        wireLoop: '#ff5a52',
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
        wireLoop: '#dc2626',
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

    function traceGateBody(ctx, type) {
        ctx.beginPath();
        if (type === 'AND' || type === 'NAND') {
            ctx.moveTo(-26, -26);
            ctx.lineTo(0, -26);
            ctx.arc(0, 0, 26, -Math.PI / 2, Math.PI / 2, false);
            ctx.lineTo(-26, 26);
            ctx.closePath();
            return;
        }
        if (type === 'OR' || type === 'NOR' || type === 'XOR' || type === 'XNOR') {
            const backX = (type === 'XOR' || type === 'XNOR') ? -24 : -26;
            ctx.moveTo(backX, -26);
            ctx.quadraticCurveTo(6, -26, 26, 0);
            ctx.quadraticCurveTo(6, 26, backX, 26);
            ctx.quadraticCurveTo(backX + 10, 0, backX, -26);
            ctx.closePath();
            return;
        }
        // NOT or BUF
        ctx.moveTo(-24, -22);
        ctx.lineTo(20, 0);
        ctx.lineTo(-24, 22);
        ctx.closePath();
    }

    function inputLeadStopX(type, ly) {
        if (type === 'AND' || type === 'NAND') return -26;
        if (type === 'NOT' || type === 'BUF') return -24;
        const t = Math.min(1, Math.abs(ly) / 26);
        const curveDepth = (1 - t * t) * 9;
        const base = (type === 'XOR' || type === 'XNOR') ? -24 : -26;
        return base + curveDepth;
    }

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
            const { live, loop, floating, selected, preview, crossings = [] } = state;

            if (!this.bw && live === 1 && !preview && !loop) {
                ctx.save();
                ctx.strokeStyle = COLORS.wire1Glow;
                ctx.lineWidth = selected ? 9 : 6.5;
                ctx.lineCap = 'round';
                ctx.lineJoin = 'round';
                this.traceSmoothWireWithHops(points, crossings);
                ctx.stroke();
                ctx.restore();
            }

            ctx.save();
            let mainStroke = this.bw ? '#000000' : COLORS.wire0;
            let mainWidth = this.bw ? 2.1 : 2.1;
            if (this.bw) {
                mainStroke = '#000000';
                mainWidth = 2.1;
            } else if (preview) {
                mainStroke = COLORS.selected;
                ctx.setLineDash([6, 5]);
                mainWidth = 2.2;
            } else if (loop) {
                mainStroke = COLORS.wireLoop;
                mainWidth = selected ? 3.4 : 2.6;
            } else if (floating) {
                mainStroke = selected ? COLORS.selected : COLORS.wireFloat;
                ctx.setLineDash([5, 4]);
                mainWidth = selected ? 2.6 : 1.9;
            } else if (live === 1) {
                mainStroke = selected ? '#9beeff' : COLORS.wire1;
                mainWidth = selected ? 3.3 : 2.5;
            } else {
                mainStroke = selected ? COLORS.selected : COLORS.wire0;
                mainWidth = selected ? 2.9 : 2.1;
            }

            ctx.strokeStyle = mainStroke;
            ctx.lineWidth = mainWidth;
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            const renderedArcs = this.traceSmoothWireWithHops(points, crossings);
            ctx.stroke();
            ctx.restore();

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
                const pinLive = nodeEval?.valid
                    ? (L.getSourcePinLive ? L.getSourcePinLive(nodeEval, j.pin || 'out') : nodeEval.live)
                    : null;
                const isOne = pinLive === 1;
                const isLoop = Boolean(nodeEval?.loop);
                const isHover = !this.bw && Boolean(hoverNodeId && hoverNodeId === j.nodeId);

                if (!this.bw && isOne && !isLoop) {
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
                    : isLoop
                    ? COLORS.wireLoop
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
            const isOne = Boolean(node.value);
            const label = kind === 'input' ? node.name : 'CONST';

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
            ctx.lineWidth = 2.2;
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

            // In B&W schematic print mode, hide live 0/1 toggle values on variable inputs so only the pure symbol (A, B, C...) prints
            if (this.bw && kind === 'input') {
                ctx.fillStyle = '#000000';
                ctx.font = '700 14px Inter, system-ui, sans-serif';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText(label, -5, 0.5, 48);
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
            ctx.fillText(label, -16.5, 0.5, 29);

            // Toggle pill [0 / 1]
            ctx.fillStyle = this.bw
                ? '#ffffff'
                : (isOne ? (isLightTheme() ? 'rgba(2, 132, 199, 0.16)' : 'rgba(61, 217, 255, 0.22)') : COLORS.badgeBg);
            ctx.strokeStyle = this.bw
                ? '#000000'
                : (isOne ? COLORS.wire1 : COLORS.badgeBorder);
            ctx.lineWidth = 1.2;
            roundedRect(ctx, 1, -12, 19, 24, 3);
            ctx.fill();
            ctx.stroke();

            ctx.fillStyle = this.bw ? '#000000' : (isOne ? COLORS.wire1 : COLORS.muted);
            ctx.font = '700 13px Inter, system-ui, sans-serif';
            ctx.fillText(isOne ? '1' : '0', 10.5, 0.5);

            ctx.restore();
        }

        drawOutputNode(node, evalNode, isSelected, isHovered, alpha = 1) {
            const ctx = this.ctx;
            const { x, y } = node.position;
            const valid = Boolean(evalNode && evalNode.valid);
            const loop = Boolean(evalNode && evalNode.loop);
            const live = valid ? evalNode.live : null;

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
            ctx.strokeStyle = this.bw ? '#000000' : (loop ? COLORS.wireLoop : (live === 1 ? COLORS.wire1 : COLORS.wire0));
            ctx.lineWidth = 2.2;
            ctx.beginPath();
            ctx.moveTo(-36, 0);
            ctx.lineTo(-24, 0);
            ctx.stroke();

            // Glow when logic 1
            if (!this.bw && live === 1) {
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
                if (live === 1) {
                    outGrad.addColorStop(0, COLORS.gateFillActTop);
                    outGrad.addColorStop(1, COLORS.gateFillActBot);
                } else {
                    outGrad.addColorStop(0, COLORS.gateFillTop);
                    outGrad.addColorStop(1, COLORS.gateFillBot);
                }
                ctx.fillStyle = outGrad;
                ctx.strokeStyle = isSelected
                    ? COLORS.selected
                    : loop
                    ? COLORS.wireLoop
                    : live === 1
                    ? COLORS.wire1
                    : valid
                    ? COLORS.gateStroke
                    : COLORS.amber;
                ctx.lineWidth = isSelected ? 2.2 : 1.7;
            }
            roundedRect(ctx, -24, -18, 58, 36, 4);
            ctx.fill();
            ctx.stroke();

            const valStr = loop ? '↻' : valid ? String(live) : '?';
            ctx.fillStyle = this.bw ? '#000000' : (loop ? COLORS.wireLoop : live === 1 ? COLORS.wire1 : valid ? COLORS.text : COLORS.amber);
            ctx.font = this.bw ? '700 14px Inter, system-ui, sans-serif' : '700 13px Inter, system-ui, sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(this.bw ? node.name : `${node.name} = ${valStr}`, 5, 0.5);

            ctx.restore();
        }

        drawBlockNode(gate, spec, evalNode, isSelected, isHovered, alpha = 1) {
            const ctx = this.ctx;
            const { x, y } = gate.position;
            const halfW = spec.w / 2;
            const halfH = spec.h / 2;
            const bodyW = halfW - 10;
            const bodyH = halfH - 4;
            const valid = Boolean(evalNode && evalNode.valid);
            const loop = Boolean(evalNode && evalNode.loop);
            const pinLives = evalNode?.pinLives || {};
            const anyOutHigh = valid && Object.values(pinLives).some(v => v === 1);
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

            const isMux = spec.shape === 'mux' || gate.type === 'MUX2' || gate.type === 'MUX4';
            const isDemux = spec.shape === 'demux' || gate.type === 'DEMUX4';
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

            // Input & Output pin lead stubs (supports left, right, and sloped bottom selector pins!)
            ctx.lineWidth = 1.85;
            for (const inp of spec.inputs) {
                ctx.strokeStyle = this.bw ? '#000000' : COLORS.gateStroke;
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
            for (const outp of spec.outputs) {
                const outHigh = valid && pinLives[outp.pin] === 1;
                ctx.strokeStyle = this.bw ? '#000000' : (outHigh ? COLORS.wire1 : COLORS.gateStroke);
                ctx.beginPath();
                const startX = outp.activeLow ? bodyW + 7 : bodyW;
                ctx.moveTo(startX, outp.y);
                ctx.lineTo(halfW, outp.y);
                ctx.stroke();
            }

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

            // Clean textbook-only geometry — NO colored header bar!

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
            ctx.font = '700 8.5px "JetBrains Mono", monospace, sans-serif';
            for (const inp of spec.inputs) {
                if (inp.side === 'bottom') {
                    const px = inp.x || 0;
                    const wallY = bottomWallYAt(px);
                    if (inp.activeLow) drawBubble(px, wallY + 3.8, COLORS.gateStroke);
                    ctx.textAlign = 'center';
                    ctx.textBaseline = 'bottom';
                    ctx.fillStyle = this.bw ? '#000000' : COLORS.muted;
                    ctx.fillText(inp.label, px, wallY - 4);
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
                    ctx.textAlign = 'left';
                    ctx.textBaseline = 'middle';
                    ctx.fillStyle = this.bw ? '#000000' : COLORS.muted;
                    ctx.fillText(inp.label, -bodyW + (inp.clock ? 11 : 5), inp.y + 0.5);
                }
            }

            // Output pin labels & active-low output bubbles
            ctx.textAlign = 'right';
            ctx.textBaseline = 'middle';
            for (const outp of spec.outputs) {
                const outHigh = valid && pinLives[outp.pin] === 1;
                if (outp.activeLow) drawBubble(bodyW + 3.8, outp.y, outHigh ? COLORS.wire1 : COLORS.gateStroke);
                ctx.fillStyle = this.bw ? '#000000' : (outHigh ? COLORS.wire1 : COLORS.text);
                ctx.fillText(outp.label, bodyW - 5, outp.y + 0.5);
            }

            // Pre-draw live MUX/DEMUX internal routing curve behind the centered block title so text stays crisp
            if (!this.bw && isMux && valid && evalNode?.inputValues) {
                const iv = evalNode.inputValues;
                const selIdx = gate.type === 'MUX2'
                    ? (iv[2] === 1 ? 1 : 0)
                    : ((iv[4] === 1 ? 2 : 0) + (iv[5] === 1 ? 1 : 0));
                const selPin = spec.inputs[selIdx];
                if (selPin) {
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
                const selIdx = (iv[1] === 1 ? 2 : 0) + (iv[2] === 1 ? 1 : 0);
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

            // Clean Textbook Block Title (dead-center on MUX/DEMUX/ENC/DEC, top-centered on blocks with interior diagrams)
            ctx.fillStyle = this.bw ? '#000000' : COLORS.titleText;
            ctx.font = '800 9.5px "JetBrains Mono", Inter, sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            if (isMux) {
                ctx.fillText('MUX', 0, -6);
                ctx.font = '700 8px "JetBrains Mono", monospace';
                ctx.fillStyle = this.bw ? '#000000' : COLORS.muted;
                ctx.fillText(gate.type === 'MUX2' ? '2:1' : '4:1', 0, 6);
            } else if (isDemux) {
                ctx.fillText('DEMUX', 0, -6);
                ctx.font = '700 8px "JetBrains Mono", monospace';
                ctx.fillStyle = this.bw ? '#000000' : COLORS.muted;
                ctx.fillText('1:4', 0, 6);
            } else if (gate.type === 'ENC42' || gate.type === 'DEC24') {
                ctx.fillText(gate.type === 'ENC42' ? 'ENC' : 'DEC', 0, -6);
                ctx.font = '700 8px "JetBrains Mono", monospace';
                ctx.fillStyle = this.bw ? '#000000' : COLORS.muted;
                ctx.fillText(gate.type === 'ENC42' ? '4:2' : '2:4', 0, 6);
            } else {
                ctx.fillText(spec.label, 0, -bodyH + 11);
            }

            // Creative Live Textbook Interior Diagrams & Readouts (omitted in B&W print export so no live simulation values appear!)
            const st = evalNode?.state || gate.state;
            if (gate.type === 'CLOCK') {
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
                // Clean 555 square-wave timing diagram inside body (static in B&W, live in color)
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
                // Compact 4-cell sharp binary register strip [b3][b2][b1][b0] centered in vertical rectangle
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
            } else if (!this.bw && spec.stateful && st) {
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

        drawGateNode(gate, evalNode, isSelected, isHovered, alpha = 1) {
            const spec = L.BLOCK_SPECS && L.BLOCK_SPECS[gate.type];
            if (spec) {
                this.drawBlockNode(gate, spec, evalNode, isSelected, isHovered, alpha);
                return;
            }
            const ctx = this.ctx;
            const { x, y } = gate.position;
            const type = gate.type;
            const fanIn = L.normalizeFanIn(type, gate.fanIn);
            const pinYs = L.gatePinOffsets(fanIn);
            const inverted = L.INVERTING_GATES.has(type);
            const valid = Boolean(evalNode && evalNode.valid);
            const loop = Boolean(evalNode && evalNode.loop);
            const live = valid ? evalNode.live : null;

            ctx.save();
            ctx.globalAlpha = alpha;
            ctx.translate(x, y);
            ctx.rotate(((gate.rotation || 0) * Math.PI) / 180);

            if (!this.bw && (isHovered || isSelected)) {
                ctx.fillStyle = isHovered ? COLORS.hoverHalo : 'rgba(139, 157, 255, 0.16)';
                roundedRect(ctx, -44, -32, 88, 64, 14);
                ctx.fill();
            }

            // Input lead lines from x = -48 to gate back wall
            ctx.strokeStyle = this.bw ? '#000000' : COLORS.gateStroke;
            ctx.lineWidth = this.bw ? 1.9 : 1.8;
            ctx.beginPath();
            for (const ly of pinYs) {
                ctx.moveTo(-48, ly);
                ctx.lineTo(inputLeadStopX(type, ly), ly);
            }
            // Output lead line to x = +48
            const frontX = (type === 'NOT' || type === 'BUF') ? 20 : 26;
            const leadStartX = inverted ? frontX + 11 : frontX;
            ctx.moveTo(leadStartX, 0);
            ctx.lineTo(48, 0);
            ctx.stroke();

            // Extra XOR / XNOR input arc
            if (type === 'XOR' || type === 'XNOR') {
                ctx.strokeStyle = this.bw ? '#000000' : (isSelected ? COLORS.selected : (live === 1 ? COLORS.wire1 : COLORS.gateStroke));
                ctx.lineWidth = 2.0;
                ctx.beginPath();
                ctx.moveTo(-31, -26);
                ctx.quadraticCurveTo(-21, 0, -31, 26);
                ctx.stroke();
            }

            // Gate main body with subtle surface depth gradient and active glow (or crisp white/black in B&W)
            if (!this.bw && live === 1 && !loop) {
                ctx.save();
                ctx.shadowColor = 'rgba(61, 217, 255, 0.28)';
                ctx.shadowBlur = 12;
                traceGateBody(ctx, type);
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
                const bodyGrad = ctx.createLinearGradient(0, -26, 0, 26);
                if (live === 1) {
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
                    : live === 1
                    ? COLORS.gateStroke1
                    : COLORS.gateStroke;
                ctx.lineWidth = isSelected ? 2.5 : 2.0;
            }
            traceGateBody(ctx, type);
            ctx.fill();
            ctx.stroke();

            // Inversion bubble for NOT, NAND, NOR, XNOR
            if (inverted) {
                const bx = frontX + 5.5;
                ctx.fillStyle = this.bw ? '#ffffff' : COLORS.gateFill;
                ctx.strokeStyle = this.bw ? '#000000' : ctx.strokeStyle;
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
            ctx.fillStyle = this.bw ? '#000000' : (live === 1 ? COLORS.wire1 : COLORS.muted);
            ctx.font = (type.length >= 4 || type === 'NOT' || type === 'BUF')
                ? '600 8.5px Inter, system-ui, sans-serif'
                : '600 9.2px Inter, system-ui, sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(type, 0, 0.5, maxLabelW);
            ctx.restore();

            ctx.restore();
        }

        drawPins(pins, evaluation, hoverPinKey, activeWireStartPin) {
            const ctx = this.ctx;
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
                const isCompatibleTarget = activeWireStartPin && activeWireStartPin.role !== pin.role && activeWireStartPin.nodeId !== pin.nodeId;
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
                    const outLive = (pin.role === 'out' && nodeEval?.valid)
                        ? (L.getSourcePinLive ? L.getSourcePinLive(nodeEval, pin.pin) : nodeEval.live)
                        : null;
                    ctx.fillStyle = outLive === 1
                        ? COLORS.wire1
                        : COLORS.pinFill;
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

            // 1. Draw wires (with rounded corners and curved intersection bridge hops)
            const hopPasses = [];
            for (const w of doc.wires) {
                const path = routes.get(w.id);
                const wEval = evaluation?.wires.get(w.id);
                const isSel = !this.bw && selected && selected.kind === 'wire' && selected.id === w.id;
                const isHoverSrc = !this.bw && hoverNodeId && w.from.nodeId === hoverNodeId;
                const pass = this.drawWirePath(path, {
                    live: wEval?.live,
                    loop: wEval?.loop,
                    floating: wEval?.floating,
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
                    this.drawGateNode(ghost, null, false, false, 0.28);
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
                this.drawGateNode(g, evaluation?.nodes.get(g.id), isSel, isHov, 1);
            }
            for (const out of doc.outputs) {
                const isSel = !this.bw && selected && selected.id === out.id;
                const isHov = !this.bw && hoverNodeId === out.id;
                this.drawOutputNode(out, evaluation?.nodes.get(out.id), isSel, isHov, 1);
            }

            // 4. Translucent placement preview for ALL tools (inputs, outputs, constants, and gates)
            if (!this.bw && placementPreview) {
                const { tool, point, rotation = 0 } = placementPreview;
                if (L.GATE_TYPES.includes(tool)) {
                    this.drawGateNode(
                        { type: tool, fanIn: L.normalizeFanIn(tool, 2), position: point, rotation },
                        null,
                        false,
                        false,
                        0.58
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
                    'Place inputs (A–D), logic gates, and outputs (F–Y), then connect their pins — or choose an example above.',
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
                    const b = L.nodeBounds(node, kind);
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
