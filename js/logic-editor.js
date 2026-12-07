(function (root) {
    'use strict';
    const L = typeof module !== 'undefined' && module.exports
        ? require('./logic-model.js')
        : (root.LogicLab || (root.LogicLab = {}));

    function simplifyPath(points) {
        if (!points.length) return [];
        const dedup = [points[0]];
        for (let i = 1; i < points.length; i++) {
            const prev = dedup[dedup.length - 1];
            const cur = points[i];
            if (Math.hypot(cur.x - prev.x, cur.y - prev.y) > 1e-6) {
                dedup.push(cur);
            }
        }
        if (dedup.length <= 2) return dedup;
        const out = [dedup[0]];
        for (let i = 1; i < dedup.length - 1; i++) {
            const a = out[out.length - 1];
            const b = dedup[i];
            const c = dedup[i + 1];
            const collinearX = Math.abs(a.x - b.x) < 1e-6 && Math.abs(b.x - c.x) < 1e-6;
            const collinearY = Math.abs(a.y - b.y) < 1e-6 && Math.abs(b.y - c.y) < 1e-6;
            const sameDirX = (b.x - a.x) * (c.x - b.x) >= -1e-6;
            const sameDirY = (b.y - a.y) * (c.y - b.y) >= -1e-6;
            if (!((collinearX && sameDirY) || (collinearY && sameDirX))) {
                out.push(b);
            }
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
            if (Math.abs(a.x - b.x) > 1e-6 && Math.abs(a.y - b.y) > 1e-6) {
                path.push(vf ? { x: a.x, y: b.y } : { x: b.x, y: a.y });
            }
            if (Math.hypot(path[path.length - 1].x - b.x, path[path.length - 1].y - b.y) > 1e-6) {
                path.push({ x: b.x, y: b.y });
            }
            if (path.length > 1) {
                const p1 = path[path.length - 1];
                const p0 = path[path.length - 2];
                vf = Math.abs(p1.x - p0.x) < 1e-6;
            }
        }
        return simplifyPath(path);
    }

    function pinStub(pin, stubLen = 14) {
        const dx = pin.dir?.dx ?? (pin.role === 'out' ? 1 : -1);
        const dy = pin.dir?.dy ?? 0;
        return {
            x: pin.x + dx * stubLen,
            y: pin.y + dy * stubLen
        };
    }

    function inflateBox(box, pad) {
        return {
            left: box.left - pad,
            right: box.right + pad,
            top: box.top - pad,
            bottom: box.bottom + pad
        };
    }

    function pointInBox(pt, box, eps = 1e-4) {
        return pt.x > box.left + eps && pt.x < box.right - eps && pt.y > box.top + eps && pt.y < box.bottom - eps;
    }

    function collectBoxes(doc, ignoreIds = new Set(), pad = 0) {
        const boxes = [];
        const push = (n, kind) => {
            if (ignoreIds.has(n.id)) return;
            const b = L.nodeBounds(n, kind, doc);
            boxes.push(pad ? inflateBox(b, pad) : b);
        };
        for (const n of doc.inputs) push(n, 'input');
        for (const n of doc.consts) push(n, 'const');
        for (const n of doc.gates) push(n, 'gate');
        for (const n of doc.outputs) push(n, 'output');
        return boxes;
    }

    function segmentHitsBoxes(p, q, boxes) {
        let hits = 0;
        const eps = 1e-4;
        if (Math.abs(p.x - q.x) < 1e-6) {
            const minY = Math.min(p.y, q.y);
            const maxY = Math.max(p.y, q.y);
            for (const box of boxes) {
                if (p.x > box.left + eps && p.x < box.right - eps && maxY > box.top + eps && minY < box.bottom - eps) {
                    hits++;
                }
            }
        } else if (Math.abs(p.y - q.y) < 1e-6) {
            const minX = Math.min(p.x, q.x);
            const maxX = Math.max(p.x, q.x);
            for (const box of boxes) {
                if (p.y > box.top + eps && p.y < box.bottom - eps && maxX > box.left + eps && minX < box.right - eps) {
                    hits++;
                }
            }
        } else {
            // General segment vs AABB (Liang-Barsky) for any non-axis-aligned segment
            const dx = q.x - p.x;
            const dy = q.y - p.y;
            for (const box of boxes) {
                let t0 = 0, t1 = 1;
                const checks = [
                    [-dx, p.x - (box.left + eps)],
                    [dx, (box.right - eps) - p.x],
                    [-dy, p.y - (box.top + eps)],
                    [dy, (box.bottom - eps) - p.y]
                ];
                let hit = true;
                for (const [P, Q] of checks) {
                    if (Math.abs(P) < 1e-9) {
                        if (Q < 0) { hit = false; break; }
                    } else {
                        const r = Q / P;
                        if (P < 0) {
                            if (r > t1) { hit = false; break; }
                            if (r > t0) t0 = r;
                        } else {
                            if (r < t0) { hit = false; break; }
                            if (r < t1) t1 = r;
                        }
                    }
                }
                if (hit && t0 < t1) hits++;
            }
        }
        return hits;
    }

    function pathHitsBoxes(path, boxes) {
        if (!path || path.length < 2 || !boxes || !boxes.length) return 0;
        let hits = 0;
        for (let i = 1; i < path.length; i++) {
            hits += segmentHitsBoxes(path[i - 1], path[i], boxes);
        }
        return hits;
    }

    function buildAvoidBoxes(doc, startPin, endPin, obstaclePad = 8, selfPad = 3) {
        const boxes = [];
        const add = (n, kind) => {
            const raw = L.nodeBounds(n, kind, doc);
            const isSelf = n.id === startPin.nodeId || n.id === endPin.nodeId;
            let pad = isSelf ? selfPad : obstaclePad;
            while (pad > 0) {
                const candidate = inflateBox(raw, pad);
                if (!pointInBox(startPin, candidate) && !pointInBox(endPin, candidate)) {
                    boxes.push(candidate);
                    return;
                }
                pad = pad > 2 ? 2 : 0;
            }
            boxes.push(raw);
        };
        for (const n of doc.inputs) add(n, 'input');
        for (const n of doc.consts) add(n, 'const');
        for (const n of doc.gates) add(n, 'gate');
        for (const n of doc.outputs) add(n, 'output');
        return boxes;
    }

    function safePinStub(pin, boxes, preferred = 14) {
        for (const len of [preferred, 10, 6, 2]) {
            const stub = pinStub(pin, len);
            if (segmentHitsBoxes(pin, stub, boxes) === 0 && !boxes.some(bx => pointInBox(stub, bx))) {
                return stub;
            }
        }
        return { x: pin.x, y: pin.y };
    }

    function dedupCoords(values, required = []) {
        const req = [...required];
        const sorted = [...values, ...req].sort((u, v) => u - v);
        const out = [];
        for (const v of sorted) {
            if (!out.length) {
                out.push(v);
                continue;
            }
            const prev = out[out.length - 1];
            if (Math.abs(v - prev) < 1.5) {
                if (req.some(r => Math.abs(r - v) < 1e-6) && !req.some(r => Math.abs(r - prev) < 1e-6)) {
                    out[out.length - 1] = v;
                }
            } else {
                out.push(v);
            }
        }
        return out;
    }

    function findCoordIndex(arr, target) {
        let best = 0;
        let bestD = Infinity;
        for (let i = 0; i < arr.length; i++) {
            const d = Math.abs(arr[i] - target);
            if (d < bestD) {
                bestD = d;
                best = i;
            }
        }
        return best;
    }

    function routeOnHananGrid(a, b, startPin, endPin, boxes, laneShift = 0, existingSegs = null) {
        const rawXs = [a.x, b.x, (a.x + b.x) / 2 + laneShift];
        const rawYs = [a.y, b.y, (a.y + b.y) / 2];
        let minX = Math.min(a.x, b.x);
        let maxX = Math.max(a.x, b.x);
        let minY = Math.min(a.y, b.y);
        let maxY = Math.max(a.y, b.y);

        const margin = 10;
        for (const box of boxes) {
            const lx = box.left - margin;
            const rx = box.right + margin;
            const ty = box.top - margin;
            const by = box.bottom + margin;
            rawXs.push(lx, rx);
            rawYs.push(ty, by);
            if (lx < minX) minX = lx;
            if (rx > maxX) maxX = rx;
            if (ty < minY) minY = ty;
            if (by > maxY) maxY = by;
        }
        rawXs.push(minX - 24, maxX + 24);
        rawYs.push(minY - 24, maxY + 24);

        const xs = dedupCoords(rawXs, [a.x, b.x]);
        const ys = dedupCoords(rawYs, [a.y, b.y]);
        const W = xs.length;
        const H = ys.length;
        const sx = findCoordIndex(xs, a.x);
        const sy = findCoordIndex(ys, a.y);
        const gx = findCoordIndex(xs, b.x);
        const gy = findCoordIndex(ys, b.y);

        // State id: ((iy * W + ix) * 3 + dir) where dir: 0=horiz, 1=vert, 2=none
        const totalStates = W * H * 3;
        const gScore = new Float64Array(totalStates);
        gScore.fill(Infinity);
        const parent = new Int32Array(totalStates);
        parent.fill(-1);
        const closed = new Uint8Array(totalStates);

        const startDir = Math.abs(startPin.dir?.dy || 0) > 0.5 ? 1 : 0;
        const startState = (sy * W + sx) * 3 + startDir;
        gScore[startState] = 0;

        // Binary min-heap of [fScore, state]
        const heapF = [];
        const heapS = [];
        function pushHeap(f, s) {
            let i = heapF.length;
            heapF.push(f);
            heapS.push(s);
            while (i > 0) {
                const p = (i - 1) >> 1;
                if (heapF[p] <= heapF[i]) break;
                const tf = heapF[p]; heapF[p] = heapF[i]; heapF[i] = tf;
                const ts = heapS[p]; heapS[p] = heapS[i]; heapS[i] = ts;
                i = p;
            }
        }
        function popHeap() {
            const topS = heapS[0];
            const lastF = heapF.pop();
            const lastS = heapS.pop();
            if (heapF.length > 0) {
                heapF[0] = lastF;
                heapS[0] = lastS;
                let i = 0;
                const n = heapF.length;
                while (true) {
                    const l = i * 2 + 1;
                    const r = l + 1;
                    let smallest = i;
                    if (l < n && heapF[l] < heapF[smallest]) smallest = l;
                    if (r < n && heapF[r] < heapF[smallest]) smallest = r;
                    if (smallest === i) break;
                    const tf = heapF[i]; heapF[i] = heapF[smallest]; heapF[smallest] = tf;
                    const ts = heapS[i]; heapS[i] = heapS[smallest]; heapS[smallest] = ts;
                    i = smallest;
                }
            }
            return topS;
        }

        const goalX = xs[gx];
        const goalY = ys[gy];
        pushHeap(Math.abs(xs[sx] - goalX) + Math.abs(ys[sy] - goalY), startState);

        const dirs = [
            [1, 0, 0],
            [-1, 0, 0],
            [0, 1, 1],
            [0, -1, 1]
        ];
        const endDir = Math.abs(endPin.dir?.dy || 0) > 0.5 ? 1 : 0;

        let foundState = -1;
        let iterations = 0;
        const maxIter = Math.min(24000, totalStates * 2);

        while (heapF.length > 0 && iterations++ < maxIter) {
            const cur = popHeap();
            if (closed[cur]) continue;
            closed[cur] = 1;

            const dir = cur % 3;
            const cell = (cur - dir) / 3;
            const ix = cell % W;
            const iy = (cell - ix) / W;

            if (ix === gx && iy === gy) {
                foundState = cur;
                break;
            }

            const p = { x: xs[ix], y: ys[iy] };
            const curG = gScore[cur];

            for (let d = 0; d < 4; d++) {
                const nx = ix + dirs[d][0];
                const ny = iy + dirs[d][1];
                if (nx < 0 || nx >= W || ny < 0 || ny >= H) continue;
                const ndir = dirs[d][2];
                const nextState = (ny * W + nx) * 3 + ndir;
                if (closed[nextState]) continue;

                const q = { x: xs[nx], y: ys[ny] };
                if (segmentHitsBoxes(p, q, boxes) > 0) continue;

                let stepCost = Math.abs(q.x - p.x) + Math.abs(q.y - p.y);
                if (ndir !== dir) stepCost += 26;
                // Gentle preference to arrive at endStub aligned with endPin
                if (nx === gx && ny === gy && ndir !== endDir) stepCost += 12;

                if (existingSegs && existingSegs.length) {
                    const overlapPen = segmentOverlapPenalty(p, q, existingSegs);
                    stepCost += overlapPen;
                }

                const ng = curG + stepCost;
                if (ng < gScore[nextState]) {
                    gScore[nextState] = ng;
                    parent[nextState] = cur;
                    const h = Math.abs(xs[nx] - goalX) + Math.abs(ys[ny] - goalY);
                    pushHeap(ng + h, nextState);
                }
            }
        }

        if (foundState === -1) return null;

        const gridPts = [];
        let cur = foundState;
        while (cur !== -1) {
            const dir = cur % 3;
            const cell = (cur - dir) / 3;
            const ix = cell % W;
            const iy = (cell - ix) / W;
            gridPts.push({ x: xs[ix], y: ys[iy] });
            cur = parent[cur];
        }
        gridPts.reverse();
        return simplifyPath([
            { x: startPin.x, y: startPin.y },
            ...gridPts,
            { x: endPin.x, y: endPin.y }
        ]);
    }

    function segmentOverlapPenalty(p, q, existingSegs) {
        let pen = 0;
        const isVert = Math.abs(p.x - q.x) < 1e-4;
        const isHoriz = Math.abs(p.y - q.y) < 1e-4;
        if (isVert) {
            const minY = Math.min(p.y, q.y);
            const maxY = Math.max(p.y, q.y);
            for (const s of existingSegs) {
                if (!s.isVertical) continue;
                if (Math.abs(s.a.x - p.x) <= 4) {
                    const ov = Math.min(maxY, Math.max(s.a.y, s.b.y)) - Math.max(minY, Math.min(s.a.y, s.b.y));
                    if (ov > 2) pen += 38 + ov * 0.5;
                }
            }
        } else if (isHoriz) {
            const minX = Math.min(p.x, q.x);
            const maxX = Math.max(p.x, q.x);
            for (const s of existingSegs) {
                if (!s.isHorizontal) continue;
                if (Math.abs(s.a.y - p.y) <= 4) {
                    const ov = Math.min(maxX, Math.max(s.a.x, s.b.x)) - Math.max(minX, Math.min(s.a.x, s.b.x));
                    if (ov > 2) pen += 38 + ov * 0.5;
                }
            }
        }
        return pen;
    }

    function stubDirectionPenalty(full, startPin, endPin) {
        if (full.length < 2) return 0;
        let pen = 0;
        const s0 = full[0], s1 = full[1];
        const sdx = Math.sign(s1.x - s0.x);
        const sdy = Math.sign(s1.y - s0.y);
        const pDx = Math.sign(startPin.dir?.dx ?? (startPin.role === 'out' ? 1 : -1));
        const pDy = Math.sign(startPin.dir?.dy ?? 0);
        if (pDx !== 0 && sdx === -pDx && sdy === 0) pen += 5000;
        if (pDy !== 0 && sdy === -pDy && sdx === 0) pen += 5000;

        const e0 = full[full.length - 2], e1 = full[full.length - 1];
        const edx = Math.sign(e0.x - e1.x);
        const edy = Math.sign(e0.y - e1.y);
        const qDx = Math.sign(endPin.dir?.dx ?? (endPin.role === 'out' ? 1 : -1));
        const qDy = Math.sign(endPin.dir?.dy ?? 0);
        if (qDx !== 0 && edx === -qDx && edy === 0) pen += 5000;
        if (qDy !== 0 && edy === -qDy && edx === 0) pen += 5000;
        return pen;
    }

    function routeBetweenPins(doc, startPin, endPin, laneShift = 0, existingSegs = null) {
        const avoidBoxes = buildAvoidBoxes(doc, startPin, endPin, 8, 3);
        const rawBoxes = collectBoxes(doc, new Set(), 0);
        const a = safePinStub(startPin, avoidBoxes, 14);
        const b = safePinStub(endPin, avoidBoxes, 14);
        const midX = (a.x + b.x) / 2 + laneShift;
        const midY = (a.y + b.y) / 2;
        const startVert = Math.abs(startPin.dir?.dy || 0) > 0.5;
        const endVert = Math.abs(endPin.dir?.dy || 0) > 0.5;

        const primaryZ = orthogonalPath([a, { x: midX, y: a.y }, { x: midX, y: b.y }, b], startVert);
        const fullPrimary = simplifyPath([{ x: startPin.x, y: startPin.y }, ...primaryZ, { x: endPin.x, y: endPin.y }]);

        // Fast rock-solid path: if standard forward Z-route has 0 hits & respects pin directions, use it directly
        if (!startVert && !endVert && b.x >= a.x - 4 && pathHitsBoxes(fullPrimary, avoidBoxes) === 0 && stubDirectionPenalty(fullPrimary, startPin, endPin) === 0) {
            return fullPrimary;
        }

        const candidates = [
            primaryZ,
            orthogonalPath([a, b], startVert),
            orthogonalPath([a, b], !startVert),
            orthogonalPath([a, { x: a.x, y: midY }, { x: b.x, y: midY }, b], true),
            orthogonalPath([a, { x: b.x, y: a.y }, b], false),
            orthogonalPath([a, { x: a.x, y: b.y }, b], true)
        ];

        for (const box of avoidBoxes) {
            for (const x of [box.left - 12, box.right + 12]) {
                candidates.push(orthogonalPath([a, { x, y: a.y }, { x, y: b.y }, b], startVert));
            }
            for (const y of [box.top - 12, box.bottom + 12]) {
                candidates.push(orthogonalPath([a, { x: a.x, y }, { x: b.x, y }, b], true));
            }
        }

        function scoreFull(full, idx) {
            let length = 0;
            let overlap = 0;
            for (let i = 1; i < full.length; i++) {
                length += Math.hypot(full[i].x - full[i - 1].x, full[i].y - full[i - 1].y);
                if (existingSegs && existingSegs.length) {
                    overlap += segmentOverlapPenalty(full[i - 1], full[i], existingSegs);
                }
            }
            const hits = pathHitsBoxes(full, avoidBoxes);
            const rawHits = pathHitsBoxes(full, rawBoxes);
            const bends = Math.max(0, full.length - 2);
            const stubPen = stubDirectionPenalty(full, startPin, endPin);
            return rawHits * 1e9 + hits * 1e7 + stubPen + length + bends * 24 + overlap + idx * 0.25;
        }

        let bestFull = fullPrimary;
        let bestScore = scoreFull(fullPrimary, 0);
        for (let i = 1; i < candidates.length; i++) {
            const full = simplifyPath([{ x: startPin.x, y: startPin.y }, ...candidates[i], { x: endPin.x, y: endPin.y }]);
            const s = scoreFull(full, i);
            if (s < bestScore) {
                bestScore = s;
                bestFull = full;
            }
        }

        // If every simple Z/U/L candidate hit an obstacle (or reversed a stub), run exact orthogonal Hanan-Grid A*!
        if (pathHitsBoxes(bestFull, avoidBoxes) > 0 || stubDirectionPenalty(bestFull, startPin, endPin) > 0) {
            const astarPadded = routeOnHananGrid(a, b, startPin, endPin, avoidBoxes, laneShift, existingSegs);
            if (astarPadded && pathHitsBoxes(astarPadded, rawBoxes) === 0) {
                const s = scoreFull(astarPadded, 0);
                if (s < bestScore || pathHitsBoxes(bestFull, avoidBoxes) > 0) {
                    bestFull = astarPadded;
                    bestScore = s;
                }
            } else if (pathHitsBoxes(bestFull, rawBoxes) > 0) {
                // Tight-alley fallback: retry A* with minimal 1px clearance around real bodies
                const tightBoxes = buildAvoidBoxes(doc, startPin, endPin, 1, 1);
                const aTight = safePinStub(startPin, tightBoxes, 8);
                const bTight = safePinStub(endPin, tightBoxes, 8);
                const astarTight = routeOnHananGrid(aTight, bTight, startPin, endPin, tightBoxes, laneShift, existingSegs);
                if (astarTight && pathHitsBoxes(astarTight, rawBoxes) === 0) {
                    bestFull = astarTight;
                }
            }
        }

        return bestFull;
    }

    function wireRoute(doc, wire, pins = L.allPins(doc), laneShift = 0, existingSegs = null) {
        const startPin = pins.get(L.pinKey(wire.from?.nodeId, wire.from?.pin));
        const endPin = pins.get(L.pinKey(wire.to?.nodeId, wire.to?.pin));
        if (!startPin || !endPin) return [];
        if (wire.waypoints && wire.waypoints.length) {
            const startVert = Math.abs(startPin.dir?.dy || 0) > 0.5;
            return orthogonalPath([
                { x: startPin.x, y: startPin.y },
                pinStub(startPin, 12),
                ...wire.waypoints,
                pinStub(endPin, 12),
                { x: endPin.x, y: endPin.y }
            ], startVert);
        }
        return routeBetweenPins(doc, startPin, endPin, laneShift, existingSegs);
    }

    function extractSegments(path, wireId = null, sourceKey = null) {
        const segs = [];
        if (!path || path.length < 2) return segs;
        for (let i = 1; i < path.length; i++) {
            const a = path[i - 1];
            const b = path[i];
            const isVertical = Math.abs(a.x - b.x) < 1e-4 && Math.abs(a.y - b.y) > 1e-4;
            const isHorizontal = Math.abs(a.y - b.y) < 1e-4 && Math.abs(a.x - b.x) > 1e-4;
            segs.push({
                wireId,
                sourceKey,
                segIndex: i - 1,
                a,
                b,
                isVertical,
                isHorizontal
            });
        }
        return segs;
    }

    function verticalSegmentsOverlap(vSegA, vSegB) {
        if (Math.abs(vSegA.a.x - vSegB.a.x) > 4) return false;
        const minAY = Math.min(vSegA.a.y, vSegA.b.y);
        const maxAY = Math.max(vSegA.a.y, vSegA.b.y);
        const minBY = Math.min(vSegB.a.y, vSegB.b.y);
        const maxBY = Math.max(vSegB.a.y, vSegB.b.y);
        return Math.min(maxAY, maxBY) - Math.max(minAY, minBY) > 2;
    }

    function horizontalSegmentsOverlap(hSegA, hSegB) {
        if (Math.abs(hSegA.a.y - hSegB.a.y) > 4) return false;
        const minAX = Math.min(hSegA.a.x, hSegA.b.x);
        const maxAX = Math.max(hSegA.a.x, hSegA.b.x);
        const minBX = Math.min(hSegB.a.x, hSegB.b.x);
        const maxBX = Math.max(hSegB.a.x, hSegB.b.x);
        return Math.min(maxAX, maxBX) - Math.max(minAX, minBX) > 2;
    }

    function computeWireNetIds(wires) {
        const parent = new Map();
        const find = k => {
            let p = parent.get(k);
            if (!p) { parent.set(k, k); return k; }
            while (p !== parent.get(p)) p = parent.get(p);
            let cur = k;
            while (cur !== p) {
                const nxt = parent.get(cur);
                parent.set(cur, p);
                cur = nxt;
            }
            return p;
        };
        const union = (a, b) => {
            const ra = find(a);
            const rb = find(b);
            if (ra !== rb) parent.set(rb, ra);
        };
        for (const w of wires) {
            const fk = L.pinKey(w.from?.nodeId, w.from?.pin);
            const tk = L.pinKey(w.to?.nodeId, w.to?.pin);
            union(fk, tk);
        }
        const netByWireId = new Map();
        for (const w of wires) {
            const fk = L.pinKey(w.from?.nodeId, w.from?.pin);
            netByWireId.set(w.id, find(fk));
        }
        return netByWireId;
    }

    function computeAllWireGeometry(doc, pins = L.allPins(doc)) {
        const routes = new Map();
        const placedSegs = [];
        const rawBoxes = collectBoxes(doc, new Set(), 0);
        const netByWireId = computeWireNetIds(doc.wires);

        for (const w of doc.wires) {
            const sourceKey = L.pinKey(w.from?.nodeId, w.from?.pin);
            const netKey = netByWireId.get(w.id) || sourceKey;
            const unrelatedSegs = placedSegs.filter(s => s.netKey !== netKey);
            let path = wireRoute(doc, w, pins, 0, unrelatedSegs);

            // If auto-routed, separate overlapping lanes while STRICTLY preserving 0 component collisions
            if (!w.waypoints || !w.waypoints.length) {
                const candidateOffsets = [0, 12, -12, 24, -24, 36, -36];
                for (const offset of candidateOffsets) {
                    const tryPath = offset === 0 ? path : wireRoute(doc, w, pins, offset, unrelatedSegs);
                    if (offset !== 0 && pathHitsBoxes(tryPath, rawBoxes) > 0) continue;
                    const segs = extractSegments(tryPath, w.id, sourceKey);
                    const hasConflict = segs.some(myS =>
                        unrelatedSegs.some(otherS =>
                            (myS.isVertical && otherS.isVertical && verticalSegmentsOverlap(myS, otherS)) ||
                            (myS.isHorizontal && otherS.isHorizontal && horizontalSegmentsOverlap(myS, otherS))
                        )
                    );
                    if (!hasConflict) {
                        path = tryPath;
                        break;
                    }
                }
            }

            routes.set(w.id, path);
            for (const s of extractSegments(path, w.id, sourceKey)) {
                s.netKey = netKey;
                if (s.isVertical || s.isHorizontal) placedSegs.push(s);
            }
        }

        // Collect all segments across all wires to find orthogonal crossings and same-net branch junctions
        const allHoriz = [];
        const allVert = [];
        for (const w of doc.wires) {
            const sourceKey = L.pinKey(w.from?.nodeId, w.from?.pin);
            const netKey = netByWireId.get(w.id) || sourceKey;
            const path = routes.get(w.id) || [];
            for (const s of extractSegments(path, w.id, sourceKey)) {
                s.netKey = netKey;
                if (s.isHorizontal) allHoriz.push(s);
                else if (s.isVertical) allVert.push(s);
            }
        }

        const crossingsByWire = new Map();
        for (const h of allHoriz) {
            const minX = Math.min(h.a.x, h.b.x);
            const maxX = Math.max(h.a.x, h.b.x);
            const y = h.a.y;
            for (const v of allVert) {
                if (h.wireId === v.wireId) continue;
                // Only hop when crossing a DIFFERENT signal net; same-net intersections are T-junctions
                if (h.netKey && h.netKey === v.netKey) continue;
                const x = v.a.x;
                const minY = Math.min(v.a.y, v.b.y);
                const maxY = Math.max(v.a.y, v.b.y);
                if (x > minX + 7 && x < maxX - 7 && y > minY + 3 && y < maxY - 3) {
                    if (!crossingsByWire.has(h.wireId)) crossingsByWire.set(h.wireId, []);
                    crossingsByWire.get(h.wireId).push({ x, y, segIndex: h.segIndex });
                }
            }
        }

        // Find T-junction solder dots where wires on the same net (fan-out, multi-driver bus, or 'io') split or merge
        const junctions = [];
        const seenJunctions = new Set();
        const wiresByNet = new Map();
        for (const w of doc.wires) {
            const nk = netByWireId.get(w.id) || L.pinKey(w.from?.nodeId, w.from?.pin);
            if (!wiresByNet.has(nk)) wiresByNet.set(nk, []);
            wiresByNet.get(nk).push(w);
        }
        for (const [netKey, group] of wiresByNet.entries()) {
            if (group.length < 2) continue;
            for (let i = 0; i < group.length; i++) {
                const pathA = routes.get(group[i].id) || [];
                const sourceKey = L.pinKey(group[i].from?.nodeId, group[i].from?.pin);
                const segsA = extractSegments(pathA, group[i].id, sourceKey);
                for (let j = 0; j < group.length; j++) {
                    if (i === j) continue;
                    const pathB = routes.get(group[j].id) || [];
                    // Check interior bend points of pathB lying on a segment of pathA
                    for (let k = 1; k < pathB.length - 1; k++) {
                        const pt = pathB[k];
                        for (const sA of segsA) {
                            if (distanceToSegment(pt, sA.a, sA.b) < 1.5) {
                                const key = `${Math.round(pt.x)},${Math.round(pt.y)}:${netKey}`;
                                if (!seenJunctions.has(key)) {
                                    seenJunctions.add(key);
                                    junctions.push({
                                        x: pt.x,
                                        y: pt.y,
                                        nodeId: group[i].from.nodeId,
                                        pin: group[i].from.pin || 'out',
                                        sourceKey,
                                        netKey
                                    });
                                }
                            }
                        }
                    }
                }
            }
        }

        return {
            routes,
            crossingsByWire,
            verticalSegments: allVert,
            junctions
        };
    }

    function canConnectPins(pinA, pinB) {
        if (!pinA || !pinB || pinA.key === pinB.key) return false;
        if (pinA.nodeId === pinB.nodeId && pinA.role === 'io' && pinB.role === 'io') return false;
        if (pinA.role === 'io' || pinB.role === 'io') return true;
        return pinA.role !== pinB.role;
    }

    function previewWireRoute(doc, startPin, cursorOrEndPin, draftJoints = []) {
        if (!startPin || !cursorOrEndPin) return [];
        const startVert = Math.abs(startPin.dir?.dy || 0) > 0.5;
        const isTargetPin = Boolean(cursorOrEndPin.role);
        const compatible = isTargetPin && canConnectPins(startPin, cursorOrEndPin);
        if (draftJoints && draftJoints.length) {
            const anchors = [
                { x: startPin.x, y: startPin.y },
                pinStub(startPin, 12),
                ...draftJoints.map(pt => ({ x: pt.x, y: pt.y }))
            ];
            if (compatible) {
                anchors.push(pinStub(cursorOrEndPin, 12));
            }
            anchors.push({ x: cursorOrEndPin.x, y: cursorOrEndPin.y });
            return orthogonalPath(anchors, startVert);
        }
        if (compatible) {
            let fromPin = startPin;
            let toPin = cursorOrEndPin;
            if (startPin.role === 'in' || (startPin.role === 'io' && cursorOrEndPin.role === 'out')) {
                fromPin = cursorOrEndPin;
                toPin = startPin;
            }
            return routeBetweenPins(doc, fromPin, toPin);
        }
        const a = pinStub(startPin, 14);
        return orthogonalPath([
            { x: startPin.x, y: startPin.y },
            a,
            { x: cursorOrEndPin.x, y: cursorOrEndPin.y }
        ], startVert);
    }

    function distanceToSegment(p, a, b) {
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const lenSq = dx * dx + dy * dy;
        const t = lenSq ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq)) : 0;
        const projX = a.x + t * dx;
        const projY = a.y + t * dy;
        return Math.hypot(p.x - projX, p.y - projY);
    }

    function findSnapPin(doc, worldPoint, radius = 16, requiredRoleOrPin = null, pins = L.allPins(doc)) {
        let best = null;
        let bestDist = radius;
        const startPin = (requiredRoleOrPin && typeof requiredRoleOrPin === 'object') ? requiredRoleOrPin : null;
        const requiredRole = typeof requiredRoleOrPin === 'string' ? requiredRoleOrPin : null;
        for (const pin of pins.values()) {
            if (startPin && !canConnectPins(startPin, pin)) continue;
            if (requiredRole && pin.role !== requiredRole && pin.role !== 'io') continue;
            const d = Math.hypot(worldPoint.x - pin.x, worldPoint.y - pin.y);
            if (d <= bestDist) {
                bestDist = d;
                best = pin;
            }
        }
        return best;
    }

    function hitGateInteractivePart(gate, worldPoint, doc = null) {
        if (!gate || !worldPoint) return null;
        const spec = L.getBlockSpec ? L.getBlockSpec(gate, doc) : (L.BLOCK_SPECS && L.BLOCK_SPECS[gate.type]);
        if (!spec) return null;
        const dx = worldPoint.x - gate.position.x;
        const dy = worldPoint.y - gate.position.y;
        const rad = -((gate.rotation || 0) * Math.PI) / 180;
        const c = Math.cos(rad);
        const s = Math.sin(rad);
        const lx = dx * c - dy * s;
        const ly = dx * s + dy * c;
        const bodyW = spec.w / 2 - 10;
        const bodyH = spec.h / 2 - 4;

        if (gate.type === 'DIP_SWITCH') {
            const bits = Math.max(1, Math.min(8, gate.width || 4));
            const rowH = Math.min(13, Math.floor((bodyH * 2 - 14) / bits));
            const y0 = -((bits * rowH) / 2);
            if (lx >= -bodyW + 6 && lx <= bodyW - 16 && ly >= y0 && ly < y0 + bits * rowH) {
                const rowIdx = Math.max(0, Math.min(bits - 1, Math.floor((ly - y0) / rowH)));
                return { part: 'dip_bit', bitIndex: bits - 1 - rowIdx };
            }
            return { part: 'dip_body', bitIndex: 0 };
        }
        if (gate.type === 'MATRIX_KEYPAD') {
            const cell = 13;
            const x0 = -26;
            const y0 = -24;
            if (lx >= x0 && lx < x0 + 4 * cell && ly >= y0 && ly < y0 + 4 * cell) {
                const col = Math.max(0, Math.min(3, Math.floor((lx - x0) / cell)));
                const row = Math.max(0, Math.min(3, Math.floor((ly - y0) / cell)));
                return { part: 'keypad_key', keyIndex: row * 4 + col };
            }
            return { part: 'keypad_body', keyIndex: 0 };
        }
        if (gate.type === 'BUTTON') {
            return { part: 'button' };
        }
        return null;
    }

    function hitNodeBody(doc, worldPoint, pad = 2) {
        for (const inp of doc.inputs.slice().reverse()) {
            const b = L.nodeBounds(inp, 'input', doc);
            if (worldPoint.x >= b.left - pad && worldPoint.x <= b.right + pad && worldPoint.y >= b.top - pad && worldPoint.y <= b.bottom + pad) {
                const onToggle = worldPoint.x >= inp.position.x - 4 && worldPoint.x <= inp.position.x + 22 && Math.abs(worldPoint.y - inp.position.y) <= 14;
                return { kind: 'input', id: inp.id, node: inp, onToggle };
            }
        }

        for (const c of doc.consts.slice().reverse()) {
            const b = L.nodeBounds(c, 'const', doc);
            if (worldPoint.x >= b.left - pad && worldPoint.x <= b.right + pad && worldPoint.y >= b.top - pad && worldPoint.y <= b.bottom + pad) {
                return { kind: 'const', id: c.id, node: c, onToggle: true };
            }
        }

        for (const out of doc.outputs.slice().reverse()) {
            const b = L.nodeBounds(out, 'output', doc);
            if (worldPoint.x >= b.left - pad && worldPoint.x <= b.right + pad && worldPoint.y >= b.top - pad && worldPoint.y <= b.bottom + pad) {
                return { kind: 'output', id: out.id, node: out };
            }
        }

        for (const g of doc.gates.slice().reverse()) {
            const b = L.nodeBounds(g, 'gate', doc);
            if (worldPoint.x >= b.left - pad && worldPoint.x <= b.right + pad && worldPoint.y >= b.top - pad && worldPoint.y <= b.bottom + pad) {
                return { kind: 'gate', id: g.id, node: g };
            }
        }
        return null;
    }

    function hitTest(doc, worldPoint, { touch = false, zoom = 1, preferNode = false, pins = L.allPins(doc), routes = null } = {}) {
        const bodyPad = (touch ? 6 : 2) / zoom;

        if (preferNode) {
            const nodeHit = hitNodeBody(doc, worldPoint, bodyPad);
            if (nodeHit) return nodeHit;

            const pinRadius = (touch ? 18 : 11) / zoom;
            const hitPin = findSnapPin(doc, worldPoint, pinRadius, null, pins);
            if (hitPin) {
                return { kind: 'pin', pin: hitPin, id: hitPin.key, nodeId: hitPin.nodeId };
            }
        } else {
            const pinRadius = (touch ? 22 : 13) / zoom;
            const hitPin = findSnapPin(doc, worldPoint, pinRadius, null, pins);
            if (hitPin) {
                return { kind: 'pin', pin: hitPin, id: hitPin.key, nodeId: hitPin.nodeId };
            }

            const nodeHit = hitNodeBody(doc, worldPoint, bodyPad);
            if (nodeHit) return nodeHit;
        }

        // Check wires
        const wireTol = (touch ? 14 : 8) / zoom;
        for (const w of doc.wires.slice().reverse()) {
            const path = routes?.get(w.id) || wireRoute(doc, w, pins);
            for (let i = 1; i < path.length; i++) {
                const d = distanceToSegment(worldPoint, path[i - 1], path[i]);
                if (d <= wireTol) {
                    return { kind: 'wire', id: w.id, wire: w, segmentIndex: i - 1, path };
                }
            }
        }

        return null;
    }

    Object.assign(L, {
        simplifyPath,
        orthogonalPath,
        pinStub,
        collectBoxes,
        segmentHitsBoxes,
        pathHitsBoxes,
        routeBetweenPins,
        wireRoute,
        computeAllWireGeometry,
        previewWireRoute,
        distanceToSegment,
        canConnectPins,
        findSnapPin,
        hitGateInteractivePart,
        hitTest
    });

    if (typeof module !== 'undefined' && module.exports) {
        module.exports = L;
    }
})(typeof window !== 'undefined' ? window : globalThis);
