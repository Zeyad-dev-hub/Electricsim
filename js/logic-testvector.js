(function (root) {
    'use strict';

    const LogicValue = typeof module !== 'undefined' && module.exports
        ? require('./logic-value.js')
        : (root.LogicValue || (root.LogicLab && root.LogicLab.LogicValue));

    function coerceActualValue(raw, width) {
        if (raw instanceof LogicValue) {
            if (raw.width === width) return raw;
            if (raw.width === 1 && width > 1) {
                if (raw === LogicValue.UNKNOWN) return LogicValue.createUnknown(width);
                if (raw === LogicValue.ERROR) return LogicValue.createError(width);
                return raw.extendWidth(width, 'zero');
            }
            return raw;
        }
        if (raw === null || raw === undefined) return LogicValue.createUnknown(width);
        if (typeof raw === 'boolean') return raw ? LogicValue.createKnown(width, 1) : LogicValue.createKnown(width, 0);
        if (typeof raw === 'number') {
            if (Number.isNaN(raw)) return LogicValue.createError(width);
            return LogicValue.createKnown(width, raw >>> 0);
        }
        if (typeof raw === 'string') {
            const up = raw.trim().toUpperCase();
            if (up === 'Z' || up === 'X' || up === '<FLOAT>') return LogicValue.createUnknown(width);
            if (up === 'E' || up === 'ERR' || up === 'ERROR') return LogicValue.createError(width);
            try {
                return LogicValue.fromLogString(raw, width);
            } catch (_e) {
                return LogicValue.createError(width);
            }
        }
        return LogicValue.createError(width);
    }

    class TestVector {
        static parse(text) {
            const errors = [];
            const headers = [];
            const rows = [];
            let hasSet = false;
            let hasSeq = false;
            let setColumnIndex = -1;
            let seqColumnIndex = -1;

            if (typeof text !== 'string') {
                errors.push({ line: 1, column: 0, message: 'Test vector input must be a string' });
                return { headers, rows, hasSet, hasSeq, setColumnIndex, seqColumnIndex, errors };
            }

            const lines = text.split(/\r?\n/);
            let headerParsed = false;

            for (let li = 0; li < lines.length; li++) {
                const lineNumber = li + 1;
                let line = lines[li];
                const hashIdx = line.indexOf('#');
                if (hashIdx >= 0) line = line.slice(0, hashIdx);
                const trimmed = line.trim();
                if (!trimmed) continue;

                const tokens = trimmed.split(/\s+/);

                if (!headerParsed) {
                    headerParsed = true;
                    for (let ti = 0; ti < tokens.length; ti++) {
                        const tok = tokens[ti];
                        const tokUpper = tok.toUpperCase();
                        if (tokUpper === '<SET>') {
                            if (setColumnIndex >= 0) {
                                errors.push({ line: lineNumber, column: ti, message: 'Duplicate <set> column' });
                            }
                            setColumnIndex = ti;
                            hasSet = true;
                            continue;
                        }
                        if (tokUpper === '<SEQ>') {
                            if (seqColumnIndex >= 0) {
                                errors.push({ line: lineNumber, column: ti, message: 'Duplicate <seq> column' });
                            }
                            seqColumnIndex = ti;
                            hasSeq = true;
                            continue;
                        }

                        const brStart = tok.indexOf('[');
                        if (brStart < 0) {
                            if (tok.includes(']')) {
                                errors.push({ line: lineNumber, column: ti, message: `Bad header spec: ${tok}` });
                                continue;
                            }
                            headers.push({
                                name: tok,
                                width: 1,
                                index: headers.length,
                                tokenIndex: ti,
                                isClock: tokUpper === '<CLK>' || tokUpper === 'CLK'
                            });
                        } else {
                            const brEnd = tok.indexOf(']');
                            if (brEnd !== tok.length - 1 || brStart === 0 || brEnd === brStart + 1) {
                                errors.push({ line: lineNumber, column: ti, message: `Bad header spec: ${tok}` });
                                continue;
                            }
                            const name = tok.slice(0, brStart);
                            const widthStr = tok.slice(brStart + 1, brEnd);
                            const w = /^\d+$/.test(widthStr) ? parseInt(widthStr, 10) : 0;
                            if (w < 1 || w > LogicValue.MAX_WIDTH) {
                                errors.push({
                                    line: lineNumber,
                                    column: ti,
                                    message: `Bad width in header "${tok}" (must be 1..${LogicValue.MAX_WIDTH})`
                                });
                                continue;
                            }
                            headers.push({
                                name,
                                width: w,
                                index: headers.length,
                                tokenIndex: ti,
                                isClock: name.toUpperCase() === '<CLK>'
                            });
                        }
                    }

                    if (headers.length === 0) {
                        errors.push({ line: lineNumber, column: 0, message: 'No signal columns defined in header' });
                    }
                    continue;
                }

                // Data row
                const pinCount = headers.length;
                const values = new Array(pinCount);
                const valuesByName = Object.create(null);
                const dontCare = new Array(pinCount).fill(false);
                const floating = new Array(pinCount).fill(false);
                const clockFlags = new Array(pinCount).fill(false);
                let setVal = 0;
                let seqVal = 0;
                let pinIdx = 0;

                for (let ti = 0; ti < tokens.length; ti++) {
                    const tok = tokens[ti];
                    if (setColumnIndex >= 0 && ti === setColumnIndex) {
                        if (!/^-?\d+$/.test(tok)) {
                            errors.push({ line: lineNumber, column: ti, message: `Invalid <set> integer: "${tok}"` });
                        } else {
                            setVal = parseInt(tok, 10);
                        }
                        continue;
                    }
                    if (seqColumnIndex >= 0 && ti === seqColumnIndex) {
                        if (!/^-?\d+$/.test(tok)) {
                            errors.push({ line: lineNumber, column: ti, message: `Invalid <seq> integer: "${tok}"` });
                        } else {
                            seqVal = parseInt(tok, 10);
                        }
                        continue;
                    }

                    if (pinIdx >= pinCount) {
                        errors.push({ line: lineNumber, column: ti, message: `Too many values on line ${lineNumber}` });
                        break;
                    }

                    const hdr = headers[pinIdx];
                    const tokUpper = tok.toUpperCase();
                    if (tokUpper === '<DC>') {
                        dontCare[pinIdx] = true;
                        values[pinIdx] = LogicValue.createUnknown(hdr.width);
                    } else if (tokUpper === '<FLOAT>') {
                        floating[pinIdx] = true;
                        values[pinIdx] = LogicValue.createUnknown(hdr.width);
                    } else if (tokUpper === '<CLK>') {
                        clockFlags[pinIdx] = true;
                        values[pinIdx] = LogicValue.createKnown(hdr.width, 0);
                    } else {
                        try {
                            values[pinIdx] = LogicValue.fromLogString(tok, hdr.width);
                        } catch (err) {
                            errors.push({
                                line: lineNumber,
                                column: ti,
                                message: `Column "${hdr.name}": ${err.message}`
                            });
                            values[pinIdx] = LogicValue.createError(hdr.width);
                        }
                    }

                    valuesByName[hdr.name] = values[pinIdx];
                    pinIdx++;
                }

                if (pinIdx < pinCount) {
                    errors.push({
                        line: lineNumber,
                        column: tokens.length,
                        message: `Not enough values on line ${lineNumber} (expected ${pinCount}, got ${pinIdx})`
                    });
                }

                rows.push({
                    rowIndex: rows.length,
                    lineNumber,
                    set: setVal,
                    seq: seqVal,
                    values,
                    valuesByName,
                    dontCare,
                    floating,
                    clockFlags,
                    rawTokens: tokens
                });
            }

            if (!headerParsed) {
                errors.push({ line: 1, column: 0, message: 'TestVector format error: empty input' });
            }

            // Validate <set> and <seq> ordering (matches Logisim TestVector.java)
            let lastSet = 0;
            let lastSeq = 0;
            for (let i = 0; i < rows.length; i++) {
                const r = rows[i];
                if (r.set < lastSet) {
                    errors.push({
                        line: r.lineNumber,
                        column: setColumnIndex >= 0 ? setColumnIndex : 0,
                        message: `<set> numbers out of order: ${lastSet} before ${r.set}`
                    });
                }
                if (r.set === lastSet && r.set > 0 && r.seq <= lastSeq) {
                    errors.push({
                        line: r.lineNumber,
                        column: seqColumnIndex >= 0 ? seqColumnIndex : 0,
                        message: `<seq> numbers out of order: ${lastSeq} before ${r.seq} in set ${r.set}`
                    });
                }
                if (r.set === 0 && r.seq !== 0) {
                    errors.push({
                        line: r.lineNumber,
                        column: seqColumnIndex >= 0 ? seqColumnIndex : 0,
                        message: `<set> is 0 but <seq> is ${r.seq}, not 0`
                    });
                }
                if (r.set !== 0 && r.seq === 0) {
                    errors.push({
                        line: r.lineNumber,
                        column: seqColumnIndex >= 0 ? seqColumnIndex : 0,
                        message: `<set> is ${r.set} but <seq> is 0`
                    });
                }
                lastSet = r.set;
                lastSeq = r.seq;
            }

            return {
                headers,
                rows,
                hasSet,
                hasSeq,
                setColumnIndex,
                seqColumnIndex,
                errors
            };
        }

        static run(parsedInput, adapter, options = {}) {
            const parsed = typeof parsedInput === 'string'
                ? TestVector.parse(parsedInput)
                : parsedInput;

            if (!parsed || !Array.isArray(parsed.rows) || !Array.isArray(parsed.headers)) {
                throw new TypeError('TestVector.run requires parsed vector or vector text');
            }

            if (parsed.errors && parsed.errors.length > 0 && options.abortOnParseError !== false) {
                return {
                    total: 0,
                    passed: 0,
                    failed: 0,
                    oscillating: false,
                    errors: parsed.errors.slice(),
                    results: []
                };
            }

            const allowReset = options.allowReset !== false;
            const headerNames = parsed.headers.map(h => h.name);
            const results = [];
            let passed = 0;
            let failed = 0;
            let anyOscillating = false;
            let currentSet = -1;
            let currentSeq = 0;

            for (let ri = 0; ri < parsed.rows.length; ri++) {
                const row = parsed.rows[ri];
                const shouldReset = (row.seq === 0 || currentSeq === 0 || row.set !== currentSet);
                currentSet = row.set;
                currentSeq = row.seq;

                let rowOscillating = false;
                let rowError = null;

                try {
                    if (allowReset && shouldReset) {
                        if (adapter && typeof adapter.reset === 'function') {
                            adapter.reset();
                        }
                        if (adapter && typeof adapter.propagate === 'function') {
                            const p = adapter.propagate();
                            if (p && p.isOscillating) rowOscillating = true;
                        }
                    }

                    if (!rowOscillating) {
                        if (adapter && typeof adapter.setInputs === 'function') {
                            adapter.setInputs(row.valuesByName, row);
                        }
                        const hasClkToken = row.clockFlags && row.clockFlags.some(Boolean);
                        if (!shouldReset || hasClkToken) {
                            if (adapter && typeof adapter.stepClock === 'function') {
                                adapter.stepClock(row);
                            }
                        }
                        if (adapter && typeof adapter.propagate === 'function') {
                            const p = adapter.propagate();
                            if (p && p.isOscillating) rowOscillating = true;
                        }
                    }

                    const rawOutputs = (adapter && typeof adapter.readOutputs === 'function')
                        ? adapter.readOutputs(headerNames, row)
                        : {};

                    const expectedObj = Object.create(null);
                    const actualObj = Object.create(null);
                    const diffs = [];

                    for (let ci = 0; ci < parsed.headers.length; ci++) {
                        const hdr = parsed.headers[ci];
                        const expVal = row.values[ci];
                        expectedObj[hdr.name] = expVal;

                        let hasActual = false;
                        let rawActual;
                        if (rawOutputs instanceof Map) {
                            hasActual = rawOutputs.has(hdr.name);
                            rawActual = rawOutputs.get(hdr.name);
                        } else if (rawOutputs && typeof rawOutputs === 'object') {
                            hasActual = Object.prototype.hasOwnProperty.call(rawOutputs, hdr.name);
                            rawActual = rawOutputs[hdr.name];
                        }

                        if (!hasActual) continue;

                        const actVal = rowOscillating
                            ? LogicValue.createError(hdr.width)
                            : coerceActualValue(rawActual, hdr.width);
                        actualObj[hdr.name] = actVal;

                        if (row.dontCare[ci] || row.clockFlags[ci]) {
                            continue;
                        }

                        if (rowOscillating) {
                            diffs.push({
                                column: ci,
                                name: hdr.name,
                                expected: expVal.formatRadix(hdr.width > 1 ? 'hex' : 'bin'),
                                actual: 'E',
                                reason: 'oscillating'
                            });
                        } else if (row.floating[ci]) {
                            if (!actVal.isUnknown()) {
                                diffs.push({
                                    column: ci,
                                    name: hdr.name,
                                    expected: 'Z',
                                    actual: actVal.formatRadix(hdr.width > 1 ? 'hex' : 'bin'),
                                    reason: 'expected_float'
                                });
                            }
                        } else if (!expVal.compatible(actVal)) {
                            diffs.push({
                                column: ci,
                                name: hdr.name,
                                expected: expVal.formatRadix(hdr.width > 1 ? 'hex' : 'bin'),
                                actual: actVal.formatRadix(hdr.width > 1 ? 'hex' : 'bin'),
                                reason: 'mismatch'
                            });
                        }
                    }

                    if (rowOscillating) anyOscillating = true;
                    const pass = !rowOscillating && diffs.length === 0;
                    if (pass) passed++;
                    else failed++;

                    results.push({
                        rowIndex: row.rowIndex,
                        lineNumber: row.lineNumber,
                        set: row.set,
                        seq: row.seq,
                        pass,
                        oscillating: rowOscillating,
                        expected: expectedObj,
                        actual: actualObj,
                        diffs,
                        error: null
                    });
                } catch (err) {
                    rowError = err && err.message ? err.message : String(err);
                    failed++;
                    results.push({
                        rowIndex: row.rowIndex,
                        lineNumber: row.lineNumber,
                        set: row.set,
                        seq: row.seq,
                        pass: false,
                        oscillating: rowOscillating,
                        expected: row.valuesByName,
                        actual: {},
                        diffs: [],
                        error: rowError
                    });
                }
            }

            return {
                total: parsed.rows.length,
                passed,
                failed,
                oscillating: anyOscillating,
                results
            };
        }
    }

    root.LogicTestVector = TestVector;
    if (root.LogicLab) {
        root.LogicLab.TestVector = TestVector;
    }

    if (typeof module !== 'undefined' && module.exports) {
        module.exports = TestVector;
    }
})(typeof window !== 'undefined' ? window : globalThis);
