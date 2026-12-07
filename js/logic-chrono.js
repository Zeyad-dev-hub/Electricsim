(function (root) {
    'use strict';

    const LogicValue = typeof module !== 'undefined' && module.exports
        ? require('./logic-value.js')
        : (root.LogicValue || (root.LogicLab && root.LogicLab.LogicValue));

    function normalizeSampleValue(rawVal, width = 1) {
        if (rawVal instanceof LogicValue) return rawVal;
        if (rawVal === null || rawVal === undefined) return LogicValue.createUnknown(width);
        if (typeof rawVal === 'boolean') return rawVal ? LogicValue.TRUE : LogicValue.FALSE;
        if (typeof rawVal === 'number') {
            if (Number.isNaN(rawVal)) return LogicValue.createError(width);
            return LogicValue.createKnown(width, rawVal >>> 0);
        }
        if (typeof rawVal === 'string') {
            const s = rawVal.trim().toUpperCase();
            if (s === 'Z' || s === 'X' || s === '?') return LogicValue.createUnknown(width);
            if (s === 'E' || s === 'ERR' || s === 'ERROR') return LogicValue.createError(width);
            try {
                return LogicValue.fromLogString(rawVal, width);
            } catch (_e) {
                return LogicValue.createError(width);
            }
        }
        return LogicValue.createUnknown(width);
    }

    function valueKey(lv) {
        if (!(lv instanceof LogicValue)) return String(lv);
        return `${lv.width}:${lv.error}:${lv.unknown}:${lv.value}`;
    }

    function formatRunValue(lv, radix = 'hex') {
        if (!(lv instanceof LogicValue)) return String(lv);
        if (lv.width === 1) return lv.toBinaryString(false);
        return lv.formatRadix(radix);
    }

    class ChronoRecorder {
        constructor(options = {}) {
            this.mode = options.mode || 'step'; // 'step' | 'clock' | 'realtime'
            this.clockEdge = options.clockEdge || 'rising'; // 'rising' | 'falling' | 'both'
            this.maxTransitions = Math.max(10, (options.maxTransitions != null ? options.maxTransitions : 1000) | 0);
            this.clockSignalId = options.clockSignalId || null;
            this.title = options.title || 'Electricsim Chronogram';

            this._signals = [];          // [{ id, name, width, radix }]
            this._signalMap = new Map(); // id -> signal meta
            this._runs = new Map();      // id -> Array<{ value: LogicValue, key: string, start: number, duration: number }>
            this._minTime = null;
            this._maxTime = null;
            this._prevClockBit = null;

            if (Array.isArray(options.signals)) {
                this.setSignals(options.signals);
            }
        }

        setSignals(signalsList) {
            this._signals = [];
            this._signalMap.clear();
            if (Array.isArray(signalsList)) {
                for (let i = 0; i < signalsList.length; i++) {
                    this.addSignal(signalsList[i]);
                }
            }
            return this;
        }

        addSignal(sig) {
            if (!sig || !sig.id) return this;
            const entry = {
                id: String(sig.id),
                name: String(sig.name || sig.id),
                width: Math.max(1, (sig.width != null ? sig.width : 1) | 0),
                radix: sig.radix || 'hex'
            };
            if (this._signalMap.has(entry.id)) {
                const existing = this._signalMap.get(entry.id);
                existing.name = entry.name;
                existing.width = entry.width;
                existing.radix = entry.radix;
            } else {
                this._signalMap.set(entry.id, entry);
                this._signals.push(entry);
                this._runs.set(entry.id, []);
            }
            return this;
        }

        removeSignal(id) {
            const key = String(id);
            this._signalMap.delete(key);
            this._runs.delete(key);
            this._signals = this._signals.filter(s => s.id !== key);
            return this;
        }

        getSignals() {
            return this._signals.map(s => ({ ...s }));
        }

        getRuns(signalId) {
            return this._runs.get(String(signalId)) || [];
        }

        getStartTime() {
            return this._minTime == null ? 0 : this._minTime;
        }

        getEndTime() {
            return this._maxTime == null ? 0 : this._maxTime;
        }

        getDuration() {
            if (this._minTime == null || this._maxTime == null) return 0;
            return Math.max(0, this._maxTime - this._minTime);
        }

        clear() {
            for (const key of this._runs.keys()) {
                this._runs.set(key, []);
            }
            this._minTime = null;
            this._maxTime = null;
            this._prevClockBit = null;
        }

        _readFromMap(valuesMap, id) {
            if (!valuesMap) return undefined;
            if (valuesMap instanceof Map) return valuesMap.get(id);
            return valuesMap[id];
        }

        _shouldRecordClockMode(valuesMap, explicitClockVal) {
            if (this.mode !== 'clock') return true;
            let rawClk = explicitClockVal;
            if (rawClk === undefined && this.clockSignalId) {
                rawClk = this._readFromMap(valuesMap, this.clockSignalId);
            }
            if (rawClk === undefined) return true;
            const lv = normalizeSampleValue(rawClk, 1);
            const curBit = lv.isFullyDefined() ? (lv.toInt() & 1) : null;
            const prev = this._prevClockBit;
            this._prevClockBit = curBit;
            if (prev === null || curBit === null || prev === curBit) return false;
            if (this.clockEdge === 'rising') return prev === 0 && curBit === 1;
            if (this.clockEdge === 'falling') return prev === 1 && curBit === 0;
            return true; // 'both'
        }

        recordSample(timeTick, valuesMap, explicitClockVal) {
            const t = Number(timeTick);
            if (!Number.isFinite(t)) return false;

            if (!this._shouldRecordClockMode(valuesMap, explicitClockVal)) {
                return false;
            }

            // Auto-register any keys present in valuesMap that aren't registered yet
            if (valuesMap instanceof Map) {
                for (const [k, v] of valuesMap.entries()) {
                    if (!this._signalMap.has(String(k))) {
                        const w = (v instanceof LogicValue && v.width > 0) ? v.width : 1;
                        this.addSignal({ id: String(k), name: String(k), width: w, radix: w > 1 ? 'hex' : 'bin' });
                    }
                }
            } else if (valuesMap && typeof valuesMap === 'object') {
                const keys = Object.keys(valuesMap);
                for (let i = 0; i < keys.length; i++) {
                    const k = keys[i];
                    if (!this._signalMap.has(k)) {
                        const v = valuesMap[k];
                        const w = (v instanceof LogicValue && v.width > 0) ? v.width : 1;
                        this.addSignal({ id: k, name: k, width: w, radix: w > 1 ? 'hex' : 'bin' });
                    }
                }
            }

            if (this._minTime === null || t < this._minTime) this._minTime = t;
            if (this._maxTime === null || (t + 1) > this._maxTime) this._maxTime = t + 1;

            for (let i = 0; i < this._signals.length; i++) {
                const sig = this._signals[i];
                const rawVal = this._readFromMap(valuesMap, sig.id);
                const lv = normalizeSampleValue(rawVal, sig.width);
                const key = valueKey(lv);
                let runs = this._runs.get(sig.id);
                if (!runs) {
                    runs = [];
                    this._runs.set(sig.id, runs);
                }

                if (runs.length === 0) {
                    runs.push({ value: lv, key, start: t, duration: 1 });
                } else {
                    const last = runs[runs.length - 1];
                    if (last.key === key) {
                        last.duration = Math.max(last.duration, (t - last.start) + 1);
                    } else {
                        if (t > last.start) {
                            last.duration = Math.max(1, t - last.start);
                        }
                        runs.push({ value: lv, key, start: t, duration: 1 });
                        if (runs.length > this.maxTransitions) {
                            runs.shift();
                            if (runs.length > 0 && (this._minTime === null || runs[0].start > this._minTime)) {
                                this._minTime = runs[0].start;
                            }
                        }
                    }
                }
            }

            return true;
        }

        getValueAt(signalId, timeTick) {
            const runs = this._runs.get(String(signalId));
            if (!runs || runs.length === 0) return null;
            // Binary search for run containing timeTick
            let lo = 0;
            let hi = runs.length - 1;
            let candidate = null;
            while (lo <= hi) {
                const mid = (lo + hi) >> 1;
                const r = runs[mid];
                if (r.start <= timeTick) {
                    candidate = r;
                    lo = mid + 1;
                } else {
                    hi = mid - 1;
                }
            }
            return candidate ? candidate.value : null;
        }

        exportWaveDrom(options = {}) {
            const maxTicks = Math.max(1, (options.maxTicks != null ? options.maxTicks : 256) | 0);
            const totalDuration = Math.min(maxTicks, Math.max(1, Math.ceil(this.getDuration())));
            const startTime = this.getStartTime();
            const signal = [];

            for (let i = 0; i < this._signals.length; i++) {
                const sig = this._signals[i];
                const runs = this._runs.get(sig.id) || [];
                let wave = '';
                const data = [];
                let prevKey = null;

                for (let step = 0; step < totalDuration; step++) {
                    const t = startTime + step;
                    const lv = this.getValueAt(sig.id, t) || LogicValue.createUnknown(sig.width);
                    const k = valueKey(lv);

                    if (sig.width === 1) {
                        let ch = 'x';
                        if (lv.isErrorValue()) ch = 'x';
                        else if (lv.isUnknown()) ch = 'z';
                        else ch = lv.toInt() === 1 ? '1' : '0';

                        if (step > 0 && k === prevKey) {
                            wave += '.';
                        } else {
                            wave += ch;
                        }
                    } else {
                        if (step > 0 && k === prevKey) {
                            wave += '.';
                        } else if (lv.isErrorValue()) {
                            wave += 'x';
                        } else if (lv.isUnknown()) {
                            wave += 'z';
                        } else {
                            wave += '=';
                            data.push(formatRunValue(lv, sig.radix));
                        }
                    }
                    prevKey = k;
                }

                const entry = { name: sig.name, wave };
                if (sig.width > 1 && data.length > 0) {
                    entry.data = data;
                }
                signal.push(entry);
            }

            return {
                signal,
                head: {
                    text: this.title || 'Electricsim Chronogram',
                    tick: startTime
                }
            };
        }

        exportCsv() {
            const times = new Set();
            for (const runs of this._runs.values()) {
                for (let i = 0; i < runs.length; i++) {
                    times.add(runs[i].start);
                }
            }
            const sortedTimes = Array.from(times).sort((a, b) => a - b);
            const header = ['Time', ...this._signals.map(s => s.name)].join(',');
            const lines = [header];
            for (let ti = 0; ti < sortedTimes.length; ti++) {
                const t = sortedTimes[ti];
                const row = [String(t)];
                for (let si = 0; si < this._signals.length; si++) {
                    const sig = this._signals[si];
                    const lv = this.getValueAt(sig.id, t);
                    row.push(lv ? formatRunValue(lv, sig.radix) : 'Z');
                }
                lines.push(row.join(','));
            }
            return lines.join('\n');
        }
    }

    const THEMES = {
        dark: {
            bg: '#0f172a',
            gutterBg: '#1e293b',
            rowAlt: 'rgba(255,255,255,0.02)',
            grid: 'rgba(148,163,184,0.16)',
            axisText: '#94a3b8',
            labelText: '#e2e8f0',
            widthBadge: '#38bdf8',
            highStroke: '#22d3ee',
            lowStroke: '#64748b',
            busStroke: '#38bdf8',
            busFill: 'rgba(56,189,248,0.12)',
            busText: '#f8fafc',
            unknownStroke: '#f59e0b',
            unknownFill: 'rgba(245,158,11,0.12)',
            errorStroke: '#ef4444',
            errorFill: 'rgba(239,68,68,0.22)',
            cursorLine: '#f43f5e',
            cursorBg: '#f43f5e',
            cursorText: '#ffffff',
            border: '#334155'
        },
        light: {
            bg: '#ffffff',
            gutterBg: '#f1f5f9',
            rowAlt: 'rgba(15,23,42,0.025)',
            grid: 'rgba(100,116,139,0.2)',
            axisText: '#475569',
            labelText: '#0f172a',
            widthBadge: '#0284c7',
            highStroke: '#0284c7',
            lowStroke: '#64748b',
            busStroke: '#0369a1',
            busFill: 'rgba(2,132,199,0.10)',
            busText: '#0f172a',
            unknownStroke: '#d97706',
            unknownFill: 'rgba(217,119,6,0.14)',
            errorStroke: '#dc2626',
            errorFill: 'rgba(220,38,38,0.20)',
            cursorLine: '#e11d48',
            cursorBg: '#e11d48',
            cursorText: '#ffffff',
            border: '#cbd5e1'
        }
    };

    class ChronoViewer {
        constructor(canvas, recorder, options = {}) {
            this.canvas = canvas || null;
            this.recorder = recorder || new ChronoRecorder();
            this.theme = options.theme === 'light' ? 'light' : 'dark';
            this.zoom = Math.max(0.25, Math.min(8, Number(options.zoom) || 1));
            this.pxPerTick = Number(options.pxPerTick) || 28;
            this.rowHeight = Number(options.rowHeight) || 34;
            this.headerHeight = Number(options.headerHeight) || 24;
            this.labelWidth = Number(options.labelWidth) || 136;
            this.scrollX = Number(options.scrollX) || 0;
            this.scrollY = Number(options.scrollY) || 0;
            this.cursorTime = options.cursorTime != null ? Number(options.cursorTime) : null;
            this.onCursorChange = typeof options.onCursorChange === 'function' ? options.onCursorChange : null;
            this._boundListeners = false;
        }

        setRecorder(recorder) {
            this.recorder = recorder;
            this.render();
        }

        setTheme(theme) {
            this.theme = theme === 'light' ? 'light' : 'dark';
            this.render();
        }

        setZoom(zoom) {
            this.zoom = Math.max(0.25, Math.min(8, Number(zoom) || 1));
            this.render();
            return this.zoom;
        }

        zoomIn() {
            return this.setZoom(this.zoom * 1.25);
        }

        zoomOut() {
            return this.setZoom(this.zoom / 1.25);
        }

        setCursorTime(timeTick) {
            this.cursorTime = timeTick == null ? null : Number(timeTick);
            if (this.onCursorChange) {
                this.onCursorChange(this.cursorTime);
            }
            this.render();
        }

        _getContext() {
            if (!this.canvas || typeof this.canvas.getContext !== 'function') return null;
            return this.canvas.getContext('2d');
        }

        render() {
            const ctx = this._getContext();
            if (!ctx || !this.recorder) return false;

            const palette = THEMES[this.theme] || THEMES.dark;
            const width = this.canvas.width || 800;
            const height = this.canvas.height || 240;
            const signals = this.recorder.getSignals();
            const startTime = this.recorder.getStartTime();
            const duration = Math.max(1, this.recorder.getDuration());
            const stepPx = this.pxPerTick * this.zoom;

            ctx.save();
            ctx.fillStyle = palette.bg;
            ctx.fillRect(0, 0, width, height);

            // Header time ruler
            ctx.fillStyle = palette.gutterBg;
            ctx.fillRect(0, 0, width, this.headerHeight);
            ctx.fillRect(0, 0, this.labelWidth, height);

            ctx.strokeStyle = palette.border;
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(this.labelWidth, 0);
            ctx.lineTo(this.labelWidth, height);
            ctx.moveTo(0, this.headerHeight);
            ctx.lineTo(width, this.headerHeight);
            ctx.stroke();

            // Grid ticks
            const tickInterval = stepPx >= 24 ? 1 : (stepPx >= 10 ? 2 : 5);
            const firstTick = startTime + Math.max(0, Math.floor(this.scrollX / stepPx));
            const visibleTicks = Math.ceil((width - this.labelWidth) / stepPx) + 2;
            ctx.font = '11px monospace';
            ctx.textBaseline = 'middle';

            for (let i = 0; i <= visibleTicks; i++) {
                const t = firstTick + i;
                const x = this.labelWidth + (t - startTime) * stepPx - this.scrollX;
                if (x < this.labelWidth || x > width) continue;
                ctx.strokeStyle = palette.grid;
                ctx.beginPath();
                ctx.moveTo(x, this.headerHeight);
                ctx.lineTo(x, height);
                ctx.stroke();

                if ((t - startTime) % tickInterval === 0) {
                    ctx.fillStyle = palette.axisText;
                    ctx.fillText(String(t), x + 3, this.headerHeight / 2);
                }
            }

            // Signal rows
            for (let row = 0; row < signals.length; row++) {
                const sig = signals[row];
                const top = this.headerHeight + row * this.rowHeight - this.scrollY;
                const bot = top + this.rowHeight;
                if (bot < this.headerHeight || top > height) continue;

                if (row % 2 === 1) {
                    ctx.fillStyle = palette.rowAlt;
                    ctx.fillRect(this.labelWidth, top, width - this.labelWidth, this.rowHeight);
                }

                // Gutter label
                ctx.fillStyle = palette.labelText;
                ctx.font = '12px sans-serif';
                const labelText = sig.width > 1 ? `${sig.name}[${sig.width}]` : sig.name;
                ctx.fillText(labelText, 8, top + this.rowHeight / 2);

                const runs = this.recorder.getRuns(sig.id);
                const padY = 6;
                const yHi = top + padY;
                const yLo = bot - padY;
                const yMid = (yHi + yLo) / 2;

                ctx.save();
                ctx.beginPath();
                ctx.rect(this.labelWidth, top, width - this.labelWidth, this.rowHeight);
                ctx.clip();

                let prevY = null;
                for (let rIdx = 0; rIdx < runs.length; rIdx++) {
                    const run = runs[rIdx];
                    const x0 = this.labelWidth + (run.start - startTime) * stepPx - this.scrollX;
                    const x1 = this.labelWidth + (run.start + run.duration - startTime) * stepPx - this.scrollX;
                    if (x1 < this.labelWidth || x0 > width) continue;

                    const lv = run.value;
                    const isErr = lv instanceof LogicValue && lv.isErrorValue();
                    const isUnk = lv instanceof LogicValue && lv.isUnknown();

                    if (sig.width === 1) {
                        if (isErr) {
                            ctx.fillStyle = palette.errorFill;
                            ctx.fillRect(x0, yHi, Math.max(1, x1 - x0), yLo - yHi);
                            ctx.strokeStyle = palette.errorStroke;
                            ctx.lineWidth = 2;
                            ctx.beginPath();
                            ctx.moveTo(x0, yHi);
                            ctx.lineTo(x1, yLo);
                            ctx.moveTo(x0, yLo);
                            ctx.lineTo(x1, yHi);
                            ctx.stroke();
                            prevY = yMid;
                        } else if (isUnk) {
                            ctx.fillStyle = palette.unknownFill;
                            ctx.fillRect(x0, yHi, Math.max(1, x1 - x0), yLo - yHi);
                            ctx.strokeStyle = palette.unknownStroke;
                            ctx.lineWidth = 2;
                            ctx.setLineDash([4, 3]);
                            ctx.beginPath();
                            if (prevY !== null) {
                                ctx.moveTo(x0, prevY);
                                ctx.lineTo(x0, yMid);
                            } else {
                                ctx.moveTo(x0, yMid);
                            }
                            ctx.lineTo(x1, yMid);
                            ctx.stroke();
                            ctx.setLineDash([]);
                            prevY = yMid;
                        } else {
                            const bit = (lv instanceof LogicValue ? lv.toInt() : Number(lv)) === 1;
                            const y = bit ? yHi : yLo;
                            ctx.strokeStyle = bit ? palette.highStroke : palette.lowStroke;
                            ctx.lineWidth = 2;
                            ctx.beginPath();
                            if (prevY !== null && prevY !== y) {
                                ctx.moveTo(x0, prevY);
                                ctx.lineTo(x0, y);
                            } else {
                                ctx.moveTo(x0, y);
                            }
                            ctx.lineTo(x1, y);
                            ctx.stroke();
                            prevY = y;
                        }
                    } else {
                        // Multi-bit bus envelope
                        const wSeg = Math.max(2, x1 - x0);
                        const bevel = Math.min(4, wSeg / 4);
                        ctx.fillStyle = isErr ? palette.errorFill : (isUnk ? palette.unknownFill : palette.busFill);
                        ctx.strokeStyle = isErr ? palette.errorStroke : (isUnk ? palette.unknownStroke : palette.busStroke);
                        ctx.lineWidth = 1.6;
                        if (isUnk) ctx.setLineDash([4, 3]);

                        ctx.beginPath();
                        ctx.moveTo(x0, yMid);
                        ctx.lineTo(x0 + bevel, yHi);
                        ctx.lineTo(x1 - bevel, yHi);
                        ctx.lineTo(x1, yMid);
                        ctx.lineTo(x1 - bevel, yLo);
                        ctx.lineTo(x0 + bevel, yLo);
                        ctx.closePath();
                        ctx.fill();
                        ctx.stroke();
                        ctx.setLineDash([]);

                        if (wSeg > 20) {
                            ctx.fillStyle = palette.busText;
                            ctx.font = '11px monospace';
                            const label = formatRunValue(lv, sig.radix);
                            ctx.fillText(label, x0 + bevel + 4, yMid);
                        }
                    }
                }

                // Cursor value readout in gutter if active
                if (this.cursorTime !== null) {
                    const cVal = this.recorder.getValueAt(sig.id, this.cursorTime);
                    if (cVal) {
                        ctx.restore();
                        ctx.fillStyle = palette.widthBadge;
                        ctx.font = '11px monospace';
                        ctx.fillText(formatRunValue(cVal, sig.radix), this.labelWidth - 44, top + this.rowHeight / 2);
                        ctx.save();
                    }
                }
                ctx.restore();
            }

            // Interactive vertical scrub cursor
            if (this.cursorTime !== null && duration >= 0) {
                const cx = this.labelWidth + (this.cursorTime - startTime) * stepPx - this.scrollX;
                if (cx >= this.labelWidth && cx <= width) {
                    ctx.strokeStyle = palette.cursorLine;
                    ctx.lineWidth = 1.5;
                    ctx.beginPath();
                    ctx.moveTo(cx, 0);
                    ctx.lineTo(cx, height);
                    ctx.stroke();

                    const badge = `t=${this.cursorTime}`;
                    ctx.fillStyle = palette.cursorBg;
                    ctx.fillRect(cx - 20, 2, 40, this.headerHeight - 4);
                    ctx.fillStyle = palette.cursorText;
                    ctx.font = '10px monospace';
                    ctx.textBaseline = 'middle';
                    ctx.fillText(badge, cx - 16, this.headerHeight / 2);
                }
            }

            ctx.restore();
            return true;
        }

        attachInteractions() {
            if (!this.canvas || this._boundListeners || typeof this.canvas.addEventListener !== 'function') return;
            this._boundListeners = true;
            let dragging = false;

            const pickCursor = (clientX) => {
                const rect = this.canvas.getBoundingClientRect();
                const x = clientX - rect.left;
                if (x < this.labelWidth) return;
                const stepPx = this.pxPerTick * this.zoom;
                const t = this.recorder.getStartTime() + Math.floor((x - this.labelWidth + this.scrollX) / stepPx);
                this.setCursorTime(Math.max(this.recorder.getStartTime(), t));
            };

            this.canvas.addEventListener('mousedown', (e) => {
                dragging = true;
                pickCursor(e.clientX);
            });
            this.canvas.addEventListener('mousemove', (e) => {
                if (dragging) pickCursor(e.clientX);
            });
            if (typeof window !== 'undefined') {
                window.addEventListener('mouseup', () => {
                    dragging = false;
                });
            }
            this.canvas.addEventListener('wheel', (e) => {
                if (e.ctrlKey || Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
                    e.preventDefault();
                    const factor = e.deltaY < 0 ? 1.15 : 0.87;
                    this.setZoom(this.zoom * factor);
                } else {
                    this.scrollX = Math.max(0, this.scrollX + e.deltaX);
                    this.render();
                }
            }, { passive: false });
        }

        exportPngDataUrl() {
            if (!this.canvas || typeof this.canvas.toDataURL !== 'function') return null;
            this.render();
            return this.canvas.toDataURL('image/png');
        }
    }

    const exported = {
        ChronoRecorder,
        ChronoViewer
    };

    root.LogicChrono = exported;
    if (root.LogicLab) {
        root.LogicLab.ChronoRecorder = ChronoRecorder;
        root.LogicLab.ChronoViewer = ChronoViewer;
    }

    if (typeof module !== 'undefined' && module.exports) {
        module.exports = exported;
    }
})(typeof window !== 'undefined' ? window : globalThis);
