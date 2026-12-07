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
            const cap = options.maxTransitions != null
                ? options.maxTransitions
                : (options.maxSamples != null ? options.maxSamples : 2048);
            this.maxTransitions = Math.max(10, cap | 0);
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

        // Preserve existing waveform history for surviving signal IDs and prune removed signals cleanly
        setSignals(signalsList) {
            const nextIds = new Set();
            const nextSignals = [];
            const nextMap = new Map();
            if (Array.isArray(signalsList)) {
                for (let i = 0; i < signalsList.length; i++) {
                    const sig = signalsList[i];
                    if (!sig || !sig.id) continue;
                    const id = String(sig.id);
                    if (nextIds.has(id)) continue;
                    nextIds.add(id);
                    const entry = {
                        id,
                        name: String(sig.name || id),
                        width: Math.max(1, (sig.width != null ? sig.width : 1) | 0),
                        radix: sig.radix || 'hex'
                    };
                    nextSignals.push(entry);
                    nextMap.set(id, entry);
                    if (!this._runs.has(id)) {
                        this._runs.set(id, []);
                    }
                }
            }
            for (const oldId of Array.from(this._runs.keys())) {
                if (!nextIds.has(oldId)) {
                    this._runs.delete(oldId);
                }
            }
            this._signals = nextSignals;
            this._signalMap = nextMap;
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
                if (!this._runs.has(entry.id)) {
                    this._runs.set(entry.id, []);
                }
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

        hasValuesChanged(valuesMap) {
            if (this._minTime === null) return true;
            for (let i = 0; i < this._signals.length; i++) {
                const sig = this._signals[i];
                const runs = this._runs.get(sig.id);
                if (!runs || runs.length === 0) return true;
                const rawVal = this._readFromMap(valuesMap, sig.id);
                const lv = normalizeSampleValue(rawVal, sig.width);
                if (runs[runs.length - 1].key !== valueKey(lv)) return true;
            }
            return false;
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

            // Guard against non-monotonic timestamps (e.g., sim reset): trim future runs >= t cleanly
            if (this._maxTime !== null && t < this._maxTime - 1) {
                for (const runs of this._runs.values()) {
                    while (runs.length > 0 && runs[runs.length - 1].start > t) {
                        runs.pop();
                    }
                    if (runs.length > 0) {
                        const last = runs[runs.length - 1];
                        last.duration = Math.max(1, (t - last.start) + 1);
                    }
                }
                this._maxTime = t + 1;
                if (this._minTime !== null && t < this._minTime) this._minTime = t;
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
                    if (t === last.start) {
                        // Same-tick update: overwrite in place and coalesce with prior run if value reverted
                        if (runs.length >= 2 && runs[runs.length - 2].key === key) {
                            runs.pop();
                            const prev = runs[runs.length - 1];
                            prev.duration = Math.max(prev.duration, (t - prev.start) + 1);
                        } else {
                            last.value = lv;
                            last.key = key;
                            last.duration = Math.max(1, last.duration);
                        }
                    } else if (last.key === key) {
                        last.duration = Math.max(last.duration, (t - last.start) + 1);
                    } else {
                        // Advance previous run continuously to t with zero gaps
                        last.duration = Math.max(1, t - last.start);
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
            bg: '#0b1220',
            gutterBg: '#131d31',
            rowAlt: 'rgba(148,163,184,0.035)',
            rowSep: 'rgba(148,163,184,0.10)',
            grid: 'rgba(148,163,184,0.13)',
            gridMajor: 'rgba(148,163,184,0.25)',
            axisText: '#94a3b8',
            labelText: '#e2e8f0',
            mutedText: '#64748b',
            widthBadge: '#38bdf8',
            highStroke: '#22d3ee',
            highFill: 'rgba(34,211,238,0.07)',
            lowStroke: '#64748b',
            busStroke: '#38bdf8',
            busFill: 'rgba(56,189,248,0.13)',
            busText: '#f8fafc',
            unknownStroke: '#f59e0b',
            unknownFill: 'rgba(245,158,11,0.12)',
            errorStroke: '#ef4444',
            errorFill: 'rgba(239,68,68,0.24)',
            cursorLine: '#f43f5e',
            cursorBg: '#f43f5e',
            cursorText: '#ffffff',
            refLine: '#a855f7',
            refBg: '#9333ea',
            deltaFill: 'rgba(168,85,247,0.12)',
            border: '#2b3a55'
        },
        light: {
            bg: '#ffffff',
            gutterBg: '#f1f5f9',
            rowAlt: 'rgba(15,23,42,0.028)',
            rowSep: 'rgba(15,23,42,0.08)',
            grid: 'rgba(100,116,139,0.16)',
            gridMajor: 'rgba(100,116,139,0.32)',
            axisText: '#475569',
            labelText: '#0f172a',
            mutedText: '#64748b',
            widthBadge: '#0284c7',
            highStroke: '#0284c7',
            highFill: 'rgba(2,132,199,0.08)',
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
            refLine: '#7c3aed',
            refBg: '#7c3aed',
            deltaFill: 'rgba(124,58,237,0.10)',
            border: '#cbd5e1'
        }
    };

    class ChronoViewer {
        constructor(canvas, recorder, options = {}) {
            this.canvas = canvas || null;
            this.recorder = recorder || new ChronoRecorder();
            this.theme = options.theme === 'light' ? 'light' : 'dark';
            this.zoom = Math.max(0.2, Math.min(12, Number(options.zoom) || 1));
            this.pxPerTick = Number(options.pxPerTick) || 28;
            this.rowHeight = Number(options.rowHeight) || 32;
            this.headerHeight = Number(options.headerHeight) || 26;
            this.labelWidth = Number(options.labelWidth) || 148;
            this.scrollX = Number(options.scrollX) || 0;
            this.scrollY = Number(options.scrollY) || 0;
            this.autoFollow = options.autoFollow !== undefined ? Boolean(options.autoFollow) : true;
            this.cursorTime = options.cursorTime != null ? Number(options.cursorTime) : null;
            this.refCursorTime = null;
            this.onCursorChange = typeof options.onCursorChange === 'function' ? options.onCursorChange : null;
            this._boundListeners = false;
            this._logicalWidth = 800;
            this._logicalHeight = 200;
        }

        setRecorder(recorder) {
            this.recorder = recorder;
            this.render();
        }

        setTheme(theme) {
            this.theme = theme === 'light' ? 'light' : 'dark';
            this.render();
        }

        setZoom(zoom, anchorClientX = null) {
            const prevStep = this.pxPerTick * this.zoom;
            const nextZoom = Math.max(0.2, Math.min(12, Number(zoom) || 1));
            if (anchorClientX != null && this.canvas && typeof this.canvas.getBoundingClientRect === 'function') {
                const rect = this.canvas.getBoundingClientRect();
                const lx = Math.max(this.labelWidth, anchorClientX - rect.left);
                const waveOffset = lx - this.labelWidth;
                const tickAtAnchor = (this.scrollX + waveOffset) / prevStep;
                this.zoom = nextZoom;
                const nextStep = this.pxPerTick * this.zoom;
                this.scrollX = Math.max(0, tickAtAnchor * nextStep - waveOffset);
            } else {
                this.zoom = nextZoom;
            }
            this.render();
            return this.zoom;
        }

        zoomIn() {
            return this.setZoom(this.zoom * 1.25);
        }

        zoomOut() {
            return this.setZoom(this.zoom / 1.25);
        }

        jumpToLive() {
            this.autoFollow = true;
            this._clampScroll();
            this.render();
        }

        fitAll() {
            if (!this.recorder) return;
            const dur = Math.max(1, this.recorder.getDuration());
            const waveW = Math.max(120, this._logicalWidth - this.labelWidth - 20);
            this.autoFollow = false;
            this.zoom = Math.max(0.2, Math.min(12, waveW / (dur * this.pxPerTick)));
            this.scrollX = 0;
            this.scrollY = 0;
            this.render();
        }

        setCursorTime(timeTick) {
            this.cursorTime = timeTick == null ? null : Number(timeTick);
            if (this.onCursorChange) {
                this.onCursorChange(this.cursorTime);
            }
            this.render();
        }

        setRefCursorTime(timeTick) {
            this.refCursorTime = timeTick == null ? null : Number(timeTick);
            this.render();
        }

        _getContext() {
            if (!this.canvas || typeof this.canvas.getContext !== 'function') return null;
            return this.canvas.getContext('2d');
        }

        _syncCanvasSize() {
            if (!this.canvas) return { width: 800, height: 200, dpr: 1 };
            const dpr = (typeof window !== 'undefined' && window.devicePixelRatio) ? Math.min(2, window.devicePixelRatio) : 1;
            const cssW = (this.canvas.clientWidth && this.canvas.clientWidth > 0)
                ? this.canvas.clientWidth
                : (this.canvas.parentElement && this.canvas.parentElement.clientWidth > 0 ? this.canvas.parentElement.clientWidth : (this.canvas.width || 800));
            const cssH = (this.canvas.clientHeight && this.canvas.clientHeight > 0)
                ? this.canvas.clientHeight
                : (this.canvas.height || 200);
            const targetW = Math.max(320, Math.round(cssW));
            const targetH = Math.max(120, Math.round(cssH));
            this._logicalWidth = targetW;
            this._logicalHeight = targetH;

            const backingW = Math.round(targetW * dpr);
            const backingH = Math.round(targetH * dpr);
            if (typeof this.canvas.getBoundingClientRect === 'function' && (this.canvas.width !== backingW || this.canvas.height !== backingH)) {
                this.canvas.width = backingW;
                this.canvas.height = backingH;
            }
            return { width: targetW, height: targetH, dpr: (typeof this.canvas.getBoundingClientRect === 'function') ? dpr : 1 };
        }

        _clampScroll() {
            const signals = this.recorder ? this.recorder.getSignals() : [];
            const duration = Math.max(1, this.recorder ? this.recorder.getDuration() : 1);
            const stepPx = this.pxPerTick * this.zoom;
            const waveW = Math.max(60, this._logicalWidth - this.labelWidth);
            const contentW = duration * stepPx;
            const maxScrollX = Math.max(0, contentW - waveW + Math.min(stepPx * 2, waveW * 0.2));
            if (this.autoFollow) {
                this.scrollX = maxScrollX;
            } else {
                this.scrollX = Math.max(0, Math.min(maxScrollX, this.scrollX));
            }

            const bodyH = Math.max(40, this._logicalHeight - this.headerHeight);
            const contentH = signals.length * this.rowHeight;
            const maxScrollY = Math.max(0, contentH - bodyH);
            this.scrollY = Math.max(0, Math.min(maxScrollY, this.scrollY));
        }

        _runYForValue(lv, yHi, yLo, yMid) {
            if (lv instanceof LogicValue) {
                if (lv.isErrorValue() || lv.isUnknown()) return yMid;
                return lv.toInt() === 1 ? yHi : yLo;
            }
            return Number(lv) === 1 ? yHi : yLo;
        }

        render() {
            const ctx = this._getContext();
            if (!ctx || !this.recorder) return false;

            const { width, height, dpr } = this._syncCanvasSize();
            this._clampScroll();

            const palette = THEMES[this.theme] || THEMES.dark;
            const signals = this.recorder.getSignals();
            const startTime = this.recorder.getStartTime();
            const duration = this.recorder.getDuration();
            const stepPx = this.pxPerTick * this.zoom;

            ctx.save();
            if (typeof ctx.setTransform === 'function') {
                ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            }
            ctx.fillStyle = palette.bg;
            ctx.fillRect(0, 0, width, height);

            // Header time ruler & left signal gutter
            ctx.fillStyle = palette.gutterBg;
            ctx.fillRect(0, 0, width, this.headerHeight);
            ctx.fillRect(0, 0, this.labelWidth, height);

            ctx.strokeStyle = palette.border;
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(this.labelWidth + 0.5, 0);
            ctx.lineTo(this.labelWidth + 0.5, height);
            ctx.moveTo(0, this.headerHeight + 0.5);
            ctx.lineTo(width, this.headerHeight + 0.5);
            ctx.stroke();

            // Corner title
            ctx.fillStyle = palette.axisText;
            ctx.font = '600 10px Inter, system-ui, sans-serif';
            ctx.textBaseline = 'middle';
            ctx.textAlign = 'left';
            ctx.fillText(`SIGNALS (${signals.length})`, 8, this.headerHeight / 2);

            // Grid ticks (adaptive spacing so ruler labels never collide at any zoom!)
            const minLabelPx = 42;
            const rawInterval = Math.max(1, Math.ceil(minLabelPx / stepPx));
            const tickInterval = rawInterval <= 1 ? 1 : rawInterval <= 2 ? 2 : rawInterval <= 5 ? 5 : rawInterval <= 10 ? 10 : Math.ceil(rawInterval / 10) * 10;
            const firstTick = startTime + Math.max(0, Math.floor(this.scrollX / stepPx));
            const visibleTicks = Math.ceil((width - this.labelWidth) / stepPx) + 2;

            ctx.font = '10.5px "JetBrains Mono", Consolas, monospace';
            ctx.textBaseline = 'middle';
            ctx.textAlign = 'left';

            for (let i = 0; i <= visibleTicks; i++) {
                const t = firstTick + i;
                const x = this.labelWidth + (t - startTime) * stepPx - this.scrollX;
                if (x < this.labelWidth - 1 || x > width) continue;
                const isMajor = (t - startTime) % tickInterval === 0;
                ctx.strokeStyle = isMajor ? palette.gridMajor : palette.grid;
                ctx.beginPath();
                ctx.moveTo(Math.round(x) + 0.5, this.headerHeight);
                ctx.lineTo(Math.round(x) + 0.5, height);
                ctx.stroke();

                if (isMajor && x >= this.labelWidth) {
                    ctx.fillStyle = palette.axisText;
                    ctx.fillText(String(t), x + 4, this.headerHeight / 2);
                }
            }

            // Empty state message
            if (signals.length === 0 || duration === 0) {
                ctx.fillStyle = palette.mutedText;
                ctx.font = '500 12px Inter, system-ui, sans-serif';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText(
                    'No transitions recorded yet — toggle inputs/switches or step the clock.',
                    this.labelWidth + (width - this.labelWidth) / 2,
                    this.headerHeight + (height - this.headerHeight) / 2
                );
                ctx.restore();
                return true;
            }

            // Delta-time shaded region between reference marker and active cursor
            if (this.cursorTime !== null && this.refCursorTime !== null) {
                const xA = this.labelWidth + (this.refCursorTime - startTime) * stepPx - this.scrollX;
                const xB = this.labelWidth + (this.cursorTime - startTime) * stepPx - this.scrollX;
                const leftX = Math.max(this.labelWidth, Math.min(xA, xB));
                const rightX = Math.min(width, Math.max(xA, xB));
                if (rightX > leftX) {
                    ctx.fillStyle = palette.deltaFill;
                    ctx.fillRect(leftX, this.headerHeight, rightX - leftX, height - this.headerHeight);
                }
            }

            // Signal rows (clipped below ruler header)
            ctx.save();
            ctx.beginPath();
            ctx.rect(0, this.headerHeight, width, height - this.headerHeight);
            ctx.clip();

            const endTime = this.recorder.getEndTime();
            const activeSampleTime = this.cursorTime !== null ? this.cursorTime : Math.max(startTime, endTime - 1);

            for (let row = 0; row < signals.length; row++) {
                const sig = signals[row];
                const top = this.headerHeight + row * this.rowHeight - this.scrollY;
                const bot = top + this.rowHeight;
                if (bot < this.headerHeight || top > height) continue;

                if (row % 2 === 1) {
                    ctx.fillStyle = palette.rowAlt;
                    ctx.fillRect(this.labelWidth, top, width - this.labelWidth, this.rowHeight);
                }
                ctx.strokeStyle = palette.rowSep;
                ctx.lineWidth = 1;
                ctx.beginPath();
                ctx.moveTo(0, bot - 0.5);
                ctx.lineTo(width, bot - 0.5);
                ctx.stroke();

                // Gutter label (clamped cleanly so it never collides with value badge)
                ctx.fillStyle = palette.labelText;
                ctx.font = '600 11.5px Inter, system-ui, sans-serif';
                ctx.textAlign = 'left';
                ctx.textBaseline = 'middle';
                const labelText = sig.width > 1 ? `${sig.name}[${sig.width}]` : sig.name;
                ctx.fillText(labelText, 8, top + this.rowHeight / 2, this.labelWidth - 54);

                // Right-aligned live/cursor value badge inside gutter
                const cVal = this.recorder.getValueAt(sig.id, activeSampleTime);
                if (cVal) {
                    const isErrC = cVal instanceof LogicValue && cVal.isErrorValue();
                    const isUnkC = cVal instanceof LogicValue && cVal.isUnknown();
                    ctx.fillStyle = isErrC ? palette.errorStroke : isUnkC ? palette.unknownStroke : palette.widthBadge;
                    ctx.font = '700 10.5px "JetBrains Mono", Consolas, monospace';
                    ctx.textAlign = 'right';
                    ctx.fillText(formatRunValue(cVal, sig.radix), this.labelWidth - 7, top + this.rowHeight / 2, 42);
                }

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
                    const nextStart = (rIdx + 1 < runs.length) ? runs[rIdx + 1].start : Math.max(run.start + run.duration, endTime);
                    const x0 = this.labelWidth + (run.start - startTime) * stepPx - this.scrollX;
                    const x1 = this.labelWidth + (nextStart - startTime) * stepPx - this.scrollX;

                    // Preserve prevY even when a run is clipped off to the left so the first visible edge draws its transition!
                    if (x1 < this.labelWidth) {
                        prevY = this._runYForValue(run.value, yHi, yLo, yMid);
                        continue;
                    }
                    if (x0 > width) break;

                    const drawX0 = Math.max(this.labelWidth - 2, x0);
                    const drawX1 = Math.min(width + 2, x1);
                    const lv = run.value;
                    const isErr = lv instanceof LogicValue && lv.isErrorValue();
                    const isUnk = lv instanceof LogicValue && lv.isUnknown();

                    if (sig.width === 1) {
                        if (isErr) {
                            ctx.fillStyle = palette.errorFill;
                            ctx.fillRect(drawX0, yHi, Math.max(1, drawX1 - drawX0), yLo - yHi);
                            ctx.strokeStyle = palette.errorStroke;
                            ctx.lineWidth = 1.6;
                            ctx.beginPath();
                            ctx.moveTo(drawX0, yHi);
                            ctx.lineTo(drawX1, yLo);
                            ctx.moveTo(drawX0, yLo);
                            ctx.lineTo(drawX1, yHi);
                            ctx.stroke();
                            prevY = yMid;
                        } else if (isUnk) {
                            ctx.fillStyle = palette.unknownFill;
                            ctx.fillRect(drawX0, yHi, Math.max(1, drawX1 - drawX0), yLo - yHi);
                            ctx.strokeStyle = palette.unknownStroke;
                            ctx.lineWidth = 1.8;
                            ctx.setLineDash([4, 3]);
                            ctx.beginPath();
                            if (prevY !== null && x0 >= this.labelWidth - 1) {
                                ctx.moveTo(x0, prevY);
                                ctx.lineTo(x0, yMid);
                            } else {
                                ctx.moveTo(drawX0, yMid);
                            }
                            ctx.lineTo(drawX1, yMid);
                            ctx.stroke();
                            ctx.setLineDash([]);
                            prevY = yMid;
                        } else {
                            const bit = (lv instanceof LogicValue ? lv.toInt() : Number(lv)) === 1;
                            const y = bit ? yHi : yLo;
                            if (bit && palette.highFill) {
                                ctx.fillStyle = palette.highFill;
                                ctx.fillRect(drawX0, yHi, Math.max(1, drawX1 - drawX0), yLo - yHi);
                            }
                            ctx.strokeStyle = bit ? palette.highStroke : palette.lowStroke;
                            ctx.lineWidth = 2;
                            ctx.beginPath();
                            if (prevY !== null && prevY !== y && x0 >= this.labelWidth - 1) {
                                ctx.moveTo(x0, prevY);
                                ctx.lineTo(x0, y);
                            } else {
                                ctx.moveTo(drawX0, y);
                            }
                            ctx.lineTo(drawX1, y);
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

                        if (wSeg > 22) {
                            ctx.fillStyle = palette.busText;
                            ctx.font = '600 10.5px "JetBrains Mono", Consolas, monospace';
                            ctx.textAlign = 'left';
                            ctx.textBaseline = 'middle';
                            const label = formatRunValue(lv, sig.radix);
                            ctx.fillText(label, Math.max(this.labelWidth + 4, x0 + bevel + 4), yMid, Math.max(8, x1 - x0 - bevel * 2 - 6));
                        }
                    }
                }
                ctx.restore();
            }
            ctx.restore();

            // Reference marker (Shift+Click) for Δt measurement
            if (this.refCursorTime !== null) {
                const rx = this.labelWidth + (this.refCursorTime - startTime) * stepPx - this.scrollX;
                if (rx >= this.labelWidth && rx <= width) {
                    ctx.save();
                    ctx.strokeStyle = palette.refLine;
                    ctx.lineWidth = 1.4;
                    ctx.setLineDash([4, 3]);
                    ctx.beginPath();
                    ctx.moveTo(rx, 0);
                    ctx.lineTo(rx, height);
                    ctx.stroke();
                    ctx.setLineDash([]);
                    ctx.fillStyle = palette.refBg;
                    const rBadge = `t0=${this.refCursorTime}`;
                    ctx.font = '700 10px "JetBrains Mono", monospace';
                    const rw = ctx.measureText(rBadge).width + 8;
                    ctx.fillRect(Math.max(this.labelWidth, rx - rw / 2), 3, rw, this.headerHeight - 6);
                    ctx.fillStyle = palette.cursorText;
                    ctx.textAlign = 'center';
                    ctx.textBaseline = 'middle';
                    ctx.fillText(rBadge, Math.max(this.labelWidth + rw / 2, rx), this.headerHeight / 2);
                    ctx.restore();
                }
            }

            // Interactive primary scrub cursor + optional Δt readout
            if (this.cursorTime !== null) {
                const cx = this.labelWidth + (this.cursorTime - startTime) * stepPx - this.scrollX;
                if (cx >= this.labelWidth && cx <= width) {
                    ctx.save();
                    ctx.strokeStyle = palette.cursorLine;
                    ctx.lineWidth = 1.6;
                    ctx.beginPath();
                    ctx.moveTo(cx, 0);
                    ctx.lineTo(cx, height);
                    ctx.stroke();

                    const dtSuffix = this.refCursorTime !== null ? ` (Δ${Math.abs(this.cursorTime - this.refCursorTime)})` : '';
                    const badge = `t=${this.cursorTime}${dtSuffix}`;
                    ctx.font = '700 10px "JetBrains Mono", monospace';
                    const bw = ctx.measureText(badge).width + 10;
                    const bx = Math.min(width - bw - 2, Math.max(this.labelWidth + 2, cx - bw / 2));
                    ctx.fillStyle = palette.cursorBg;
                    ctx.fillRect(bx, 3, bw, this.headerHeight - 6);
                    ctx.fillStyle = palette.cursorText;
                    ctx.textAlign = 'center';
                    ctx.textBaseline = 'middle';
                    ctx.fillText(badge, bx + bw / 2, this.headerHeight / 2);
                    ctx.restore();
                }
            }

            // Scrollbar indicator when rows overflow vertically
            const bodyH = height - this.headerHeight;
            const totalRowsH = signals.length * this.rowHeight;
            if (totalRowsH > bodyH && bodyH > 20) {
                const thumbH = Math.max(18, (bodyH / totalRowsH) * bodyH);
                const maxSY = Math.max(1, totalRowsH - bodyH);
                const thumbY = this.headerHeight + (this.scrollY / maxSY) * (bodyH - thumbH);
                ctx.fillStyle = palette.gridMajor;
                ctx.fillRect(width - 5, thumbY, 4, thumbH);
            }

            ctx.restore();
            return true;
        }

        attachInteractions() {
            if (!this.canvas || this._boundListeners || typeof this.canvas.addEventListener !== 'function') return;
            this._boundListeners = true;
            let mode = null; // 'cursor' | 'pan'
            let panStartX = 0;
            let panStartScrollX = 0;

            const toLogicalX = (clientX) => {
                const rect = this.canvas.getBoundingClientRect();
                if (!rect.width) return 0;
                return (clientX - rect.left) * (this._logicalWidth / rect.width);
            };

            const pickTick = (clientX) => {
                const x = toLogicalX(clientX);
                if (x < this.labelWidth) return null;
                const stepPx = this.pxPerTick * this.zoom;
                const t = this.recorder.getStartTime() + Math.floor((x - this.labelWidth + this.scrollX) / stepPx);
                return Math.max(this.recorder.getStartTime(), t);
            };

            this.canvas.addEventListener('mousedown', (e) => {
                if (e.button === 1 || e.button === 2 || (e.button === 0 && e.altKey)) {
                    e.preventDefault();
                    mode = 'pan';
                    panStartX = e.clientX;
                    panStartScrollX = this.scrollX;
                    this.autoFollow = false;
                    return;
                }
                const t = pickTick(e.clientX);
                if (t === null) return;
                if (e.shiftKey) {
                    this.setRefCursorTime(t);
                } else {
                    mode = 'cursor';
                    this.setCursorTime(t);
                }
            });

            this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());

            this.canvas.addEventListener('mousemove', (e) => {
                if (mode === 'cursor') {
                    const t = pickTick(e.clientX);
                    if (t !== null) this.setCursorTime(t);
                } else if (mode === 'pan') {
                    const dx = e.clientX - panStartX;
                    this.scrollX = Math.max(0, panStartScrollX - dx);
                    this.render();
                }
            });

            if (typeof window !== 'undefined') {
                window.addEventListener('mouseup', () => {
                    mode = null;
                });
            }

            this.canvas.addEventListener('wheel', (e) => {
                e.preventDefault();
                if (e.ctrlKey || e.metaKey) {
                    const factor = e.deltaY < 0 ? 1.18 : 0.85;
                    this.setZoom(this.zoom * factor, e.clientX);
                    return;
                }
                const signals = this.recorder ? this.recorder.getSignals() : [];
                const canScrollY = signals.length * this.rowHeight > (this._logicalHeight - this.headerHeight);
                if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY) || !canScrollY) {
                    const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
                    const prevScroll = this.scrollX;
                    this.scrollX = Math.max(0, this.scrollX + delta);
                    if (delta < 0) {
                        this.autoFollow = false;
                    } else if (this.scrollX === prevScroll && delta > 0) {
                        this.autoFollow = true;
                    }
                    this.render();
                } else {
                    this.scrollY = Math.max(0, this.scrollY + e.deltaY);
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
