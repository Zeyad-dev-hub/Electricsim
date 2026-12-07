(function (root) {
    'use strict';

    const MAX_WIDTH = 32;
    const CACHE_LIMIT = 4096;
    const internCache = new Map();

    function widthMask(width) {
        if (width <= 0) return 0;
        if (width >= 32) return 0xFFFFFFFF >>> 0;
        return ((1 << width) - 1) >>> 0;
    }

    function normalizeParts(width, error, unknown, value) {
        const w = Math.max(0, Math.min(MAX_WIDTH, width | 0));
        if (w === 0) {
            return { width: 0, error: 0, unknown: 0, value: 0 };
        }
        const mask = widthMask(w);
        const e = (error & mask) >>> 0;
        const u = (unknown & mask & ~e) >>> 0;
        const v = (value & mask & ~u & ~e) >>> 0;
        return { width: w, error: e, unknown: u, value: v };
    }

    class LogicValue {
        constructor(width, error, unknown, value) {
            this.width = width;
            this.error = error >>> 0;
            this.unknown = unknown >>> 0;
            this.value = value >>> 0;
            Object.freeze(this);
        }

        static _create(width, error, unknown, value) {
            const w = width | 0;
            if (w <= 0) return LogicValue.NIL;
            if (w === 1) {
                if ((error & 1) !== 0) return LogicValue.ERROR;
                if ((unknown & 1) !== 0) return LogicValue.UNKNOWN;
                if ((value & 1) !== 0) return LogicValue.TRUE;
                return LogicValue.FALSE;
            }
            const norm = normalizeParts(w, error, unknown, value);
            const key = norm.width + ':' + norm.error + ':' + norm.unknown + ':' + norm.value;
            const cached = internCache.get(key);
            if (cached) return cached;
            const inst = new LogicValue(norm.width, norm.error, norm.unknown, norm.value);
            if (internCache.size >= CACHE_LIMIT) {
                const firstKey = internCache.keys().next().value;
                internCache.delete(firstKey);
            }
            internCache.set(key, inst);
            return inst;
        }

        static fromParts(width, error = 0, unknown = 0, value = 0) {
            return LogicValue._create(width, error, unknown, value);
        }

        static createKnown(width, intVal = 0) {
            const w = width | 0;
            if (w <= 0) return LogicValue.NIL;
            return LogicValue._create(w, 0, 0, intVal >>> 0);
        }

        static createUnknown(width) {
            const w = width | 0;
            if (w <= 0) return LogicValue.NIL;
            return LogicValue._create(w, 0, 0xFFFFFFFF >>> 0, 0);
        }

        static createError(width) {
            const w = width | 0;
            if (w <= 0) return LogicValue.NIL;
            return LogicValue._create(w, 0xFFFFFFFF >>> 0, 0, 0);
        }

        static repeat(baseBit, width) {
            const w = width | 0;
            if (w <= 0) return LogicValue.NIL;
            const b = baseBit instanceof LogicValue ? baseBit : LogicValue.fromBits([baseBit]);
            if (b.width !== 1) {
                throw new RangeError('LogicValue.repeat requires a 1-bit base value');
            }
            if (w === 1) return b;
            if (b === LogicValue.ERROR) return LogicValue.createError(w);
            if (b === LogicValue.UNKNOWN) return LogicValue.createUnknown(w);
            if (b === LogicValue.TRUE) return LogicValue.createKnown(w, 0xFFFFFFFF >>> 0);
            return LogicValue.createKnown(w, 0);
        }

        static fromBits(bitsArray) {
            if (!Array.isArray(bitsArray) || bitsArray.length === 0) return LogicValue.NIL;
            const w = Math.min(MAX_WIDTH, bitsArray.length);
            let e = 0, u = 0, v = 0;
            for (let i = 0; i < w; i++) {
                const item = bitsArray[i];
                const bitMask = (1 << i) >>> 0;
                if (item === LogicValue.TRUE || item === 1 || item === true || item === '1') {
                    v = (v | bitMask) >>> 0;
                } else if (item === LogicValue.FALSE || item === 0 || item === false || item === '0') {
                    // 0 bit
                } else if (item === LogicValue.UNKNOWN || item === 'Z' || item === 'z' || item === 'X' || item === 'x' || item === '-' || item === '?') {
                    u = (u | bitMask) >>> 0;
                } else if (item === LogicValue.ERROR || item === 'E' || item === 'e') {
                    e = (e | bitMask) >>> 0;
                } else if (item && typeof item === 'object' && 'width' in item) {
                    if (item.error & 1) e = (e | bitMask) >>> 0;
                    else if (item.unknown & 1) u = (u | bitMask) >>> 0;
                    else if (item.value & 1) v = (v | bitMask) >>> 0;
                } else {
                    throw new TypeError('Unrecognized bit value at index ' + i + ': ' + String(item));
                }
            }
            return LogicValue._create(w, e, u, v);
        }

        static fromBigInt(width, bigIntVal) {
            const w = Math.max(0, Math.min(MAX_WIDTH, width | 0));
            if (w === 0) return LogicValue.NIL;
            const mask = (1n << BigInt(w)) - 1n;
            const masked = BigInt(bigIntVal) & mask;
            return LogicValue.createKnown(w, Number(masked & 0xFFFFFFFFn) >>> 0);
        }

        static radixOfLogString(width, str) {
            const w = width | 0;
            const cleaned = String(str).trim().replace(/_/g, '');
            const lower = cleaned.toLowerCase();
            if (lower.startsWith('0x')) return 16;
            if (lower.startsWith('0o')) return 8;
            if (lower.startsWith('0b')) return 2;
            if (/^-[0-9]+$/.test(cleaned)) return 10;
            if (cleaned.length === w && /^[01zxZXeE?\-]+$/.test(cleaned)) return 2;
            return 10;
        }

        static fromLogString(str, width) {
            if (typeof str !== 'string') str = String(str);
            const raw = str.trim();
            if (!raw) throw new Error('Expected value string');
            const cleaned = raw.replace(/_/g, '');
            const w = (width == null ? cleaned.length : (width | 0));
            if (w === 0) return LogicValue.NIL;
            if (w < 0 || w > MAX_WIDTH) {
                throw new RangeError('Bit width must be between 0 and ' + MAX_WIDTH + ', got ' + w);
            }

            // Single-character Z / E / X / - / ? shorthand fills entire width if not decimal/single bit
            const upper = cleaned.toUpperCase();
            if (upper === 'Z' || upper === 'X' || upper === '-' || upper === '?') {
                return LogicValue.createUnknown(w);
            }
            if (upper === 'E') {
                return LogicValue.createError(w);
            }

            const radix = LogicValue.radixOfLogString(w, cleaned);
            let offset = 0;
            let negative = false;
            const lower = cleaned.toLowerCase();
            if (radix === 16 && lower.startsWith('0x')) offset = 2;
            else if (radix === 8 && lower.startsWith('0o')) offset = 2;
            else if (radix === 2 && lower.startsWith('0b')) offset = 2;
            else if (radix === 10 && cleaned.startsWith('-')) {
                offset = 1;
                negative = true;
            }

            if (cleaned.length <= offset) {
                throw new Error('Expected digits in "' + str + '"');
            }

            if (radix === 2) {
                const digits = cleaned.slice(offset);
                if (digits.length > w) {
                    throw new Error('Too many bits in "' + str + '" expected ' + w + ' bit' + (w !== 1 ? 's' : '') + ' did you mean [' + digits.length + ']?');
                }
                let e = 0, u = 0, v = 0;
                for (let i = 0; i < digits.length; i++) {
                    const ch = digits[digits.length - 1 - i].toUpperCase();
                    const bitMask = (1 << i) >>> 0;
                    if (ch === '1') v = (v | bitMask) >>> 0;
                    else if (ch === '0') { /* 0 */ }
                    else if (ch === 'Z' || ch === 'X' || ch === '-' || ch === '?') u = (u | bitMask) >>> 0;
                    else if (ch === 'E') e = (e | bitMask) >>> 0;
                    else throw new Error('Unexpected character "' + digits[digits.length - 1 - i] + '" in "' + str + '"');
                }
                return LogicValue._create(w, e, u, v);
            }

            if (radix === 16 || radix === 8) {
                const bitsPerDigit = radix === 16 ? 4 : 3;
                const digits = cleaned.slice(offset);
                let valBig = 0n;
                let unkBig = 0n;
                let errBig = 0n;
                const digitMask = BigInt((1 << bitsPerDigit) - 1);
                for (let i = 0; i < digits.length; i++) {
                    const ch = digits[i];
                    const cu = ch.toUpperCase();
                    valBig <<= BigInt(bitsPerDigit);
                    unkBig <<= BigInt(bitsPerDigit);
                    errBig <<= BigInt(bitsPerDigit);
                    if (cu === 'X' || cu === 'Z' || cu === '?') {
                        unkBig |= digitMask;
                    } else if (cu === 'E') {
                        errBig |= digitMask;
                    } else {
                        const d = parseInt(ch, radix);
                        if (Number.isNaN(d) || d >= radix) {
                            throw new Error('Unexpected character "' + ch + '" in "' + str + '"');
                        }
                        valBig |= BigInt(d);
                    }
                }
                const limit = 1n << BigInt(w);
                if (valBig >= limit || unkBig >= limit || errBig >= limit) {
                    const actualBits = digits.length * bitsPerDigit;
                    throw new Error('Too many bits in "' + str + '" expected ' + w + ' bit' + (w !== 1 ? 's' : '') + ' did you mean [' + actualBits + ']?');
                }
                return LogicValue._create(
                    w,
                    Number(errBig & 0xFFFFFFFFn) >>> 0,
                    Number(unkBig & 0xFFFFFFFFn) >>> 0,
                    Number(valBig & 0xFFFFFFFFn) >>> 0
                );
            }

            // Decimal (radix === 10)
            const body = cleaned.slice(offset);
            if (!/^[0-9]+$/.test(body)) {
                throw new Error('Unexpected character in decimal "' + str + '"');
            }
            let valBig = BigInt(body);
            if (negative) valBig = -valBig;

            if (negative) {
                const minSigned = -(1n << BigInt(w - 1));
                const maxSigned = (1n << BigInt(w - 1)) - 1n;
                if (valBig < minSigned || valBig > maxSigned) {
                    const absVal = valBig < 0n ? -valBig : valBig;
                    const actualBits = absVal === 0n ? 1 : absVal.toString(2).length + 1;
                    throw new Error('Too many bits in "' + str + '" expected ' + w + ' bit' + (w !== 1 ? 's' : '') + ' did you mean [' + actualBits + ']?');
                }
            } else {
                const maxUnsigned = (1n << BigInt(w)) - 1n;
                if (valBig > maxUnsigned) {
                    const actualBits = valBig === 0n ? 1 : valBig.toString(2).length;
                    throw new Error('Too many bits in "' + str + '" expected ' + w + ' bit' + (w !== 1 ? 's' : '') + ' did you mean [' + actualBits + ']?');
                }
            }
            const mask = (1n << BigInt(w)) - 1n;
            const packed = Number(valBig & mask) >>> 0;
            return LogicValue._create(w, 0, 0, packed);
        }

        static combineLikeWidths(width, valsArray) {
            const w = width | 0;
            if (w <= 0) return LogicValue.NIL;
            if (!valsArray || valsArray.length === 0) return LogicValue.createUnknown(w);

            let initialized = false;
            let error = 0;
            let unknown = 0;
            let value = 0;

            for (let i = 0; i < valsArray.length; i++) {
                const item = valsArray[i];
                const v = (item && typeof item === 'object' && 'drivenValue' in item) ? item.drivenValue : item;
                if (!v || v === LogicValue.NIL) continue;
                if (v.width !== w) {
                    throw new Error('INTERNAL ERROR: mismatched widths in LogicValue.combineLikeWidths (expected ' + w + ', got ' + v.width + ')');
                }
                if (!initialized) {
                    error = v.error >>> 0;
                    unknown = v.unknown >>> 0;
                    value = v.value >>> 0;
                    initialized = true;
                } else {
                    const disagree = ((value ^ v.value) & ~(unknown | v.unknown)) >>> 0;
                    error = (error | v.error | disagree) >>> 0;
                    unknown = (unknown & v.unknown) >>> 0;
                    value = (value | v.value) >>> 0;
                }
            }
            if (!initialized) return LogicValue.createUnknown(w);
            return LogicValue._create(w, error, unknown, value);
        }

        static equal(a, b) {
            const aNil = (!a || a === LogicValue.NIL);
            const bNil = (!b || b === LogicValue.NIL);
            if (aNil && bNil) return true;
            if (a && b && typeof a.equals === 'function') return a.equals(b);
            return false;
        }

        static xorAll(vals, mode = 'odd') {
            if (!vals || vals.length === 0) return LogicValue.FALSE;
            if (mode === 'one') {
                // Logisim XOR_ONE (one-hot): TRUE iff exactly one input is TRUE and all others are FALSE (bitwise across maxWidth)
                let maxW = 0;
                for (let i = 0; i < vals.length; i++) {
                    if (vals[i] && vals[i].width > maxW) maxW = vals[i].width;
                }
                if (maxW === 0) return LogicValue.NIL;
                let ones = 0;
                let twosOrMore = 0;
                let errors = 0;
                for (let i = 0; i < vals.length; i++) {
                    const v = vals[i];
                    if (!v || v === LogicValue.NIL) continue;
                    errors = (errors | v.error | v.unknown) >>> 0;
                    twosOrMore = (twosOrMore | (ones & v.value)) >>> 0;
                    ones = (ones ^ v.value) >>> 0;
                }
                // In one-hot mode, if >=2 inputs are TRUE on a bit, that bit is FALSE (even if another input had Z/E? Logisim marks errors if any unknown/error unless 2+ TRUEs dominate? Actually in Logisim XOR_ONE: 2 TRUEs -> FALSE)
                const activeError = (errors & ~twosOrMore) >>> 0;
                const resultVal = (ones & ~twosOrMore & ~activeError) >>> 0;
                return LogicValue._create(maxW, activeError, 0, resultVal);
            }
            // Default: 'odd' parity
            let acc = vals[0] || LogicValue.NIL;
            for (let i = 1; i < vals.length; i++) {
                acc = acc.xor(vals[i]);
            }
            return acc;
        }

        getWidth() {
            return this.width;
        }

        get(bitIndex) {
            if (bitIndex < 0 || bitIndex >= this.width) return LogicValue.ERROR;
            const mask = (1 << bitIndex) >>> 0;
            if ((this.error & mask) !== 0) return LogicValue.ERROR;
            if ((this.unknown & mask) !== 0) return LogicValue.UNKNOWN;
            if ((this.value & mask) !== 0) return LogicValue.TRUE;
            return LogicValue.FALSE;
        }

        set(bitIndex, singleBitVal) {
            const b = singleBitVal instanceof LogicValue ? singleBitVal : LogicValue.fromBits([singleBitVal]);
            if (b.width !== 1) {
                throw new RangeError('LogicValue.set requires a 1-bit value');
            }
            if (bitIndex < 0 || bitIndex >= this.width) {
                throw new RangeError('Bit index out of bounds: ' + bitIndex);
            }
            if (this.width === 1) return b;
            const keepMask = (~((1 << bitIndex) >>> 0)) >>> 0;
            return LogicValue._create(
                this.width,
                ((this.error & keepMask) | ((b.error & 1) << bitIndex)) >>> 0,
                ((this.unknown & keepMask) | ((b.unknown & 1) << bitIndex)) >>> 0,
                ((this.value & keepMask) | ((b.value & 1) << bitIndex)) >>> 0
            );
        }

        toBits() {
            const ret = new Array(this.width);
            for (let i = 0; i < this.width; i++) {
                ret[i] = this.get(i);
            }
            return ret;
        }

        isFullyDefined() {
            return this.width > 0 && this.error === 0 && this.unknown === 0;
        }

        isUnknown() {
            if (this.width === 0) return false;
            return this.error === 0 && this.unknown === widthMask(this.width);
        }

        isError() {
            return this.error !== 0;
        }

        isErrorValue() {
            return this.error !== 0;
        }

        toInt() {
            if (!this.isFullyDefined()) return null;
            return this.value >>> 0;
        }

        toSignedInt() {
            if (!this.isFullyDefined()) return null;
            if (this.width === 32) return this.value | 0;
            const signBit = (1 << (this.width - 1)) >>> 0;
            if ((this.value & signBit) !== 0) {
                const ext = (~widthMask(this.width)) | this.value;
                return ext | 0;
            }
            return this.value | 0;
        }

        toBigInt(signed = false) {
            if (!this.isFullyDefined()) return null;
            const u = BigInt(this.value >>> 0);
            if (!signed || this.width === 0) return u;
            const signBit = 1n << BigInt(this.width - 1);
            if ((u & signBit) !== 0n) {
                return u - (1n << BigInt(this.width));
            }
            return u;
        }

        equals(other) {
            if (!(other instanceof LogicValue)) return false;
            return (
                this.width === other.width &&
                this.error === other.error &&
                this.unknown === other.unknown &&
                this.value === other.value
            );
        }

        combine(other) {
            if (!other) return this;
            if (this === LogicValue.NIL) return other;
            if (other === LogicValue.NIL) return this;
            if (this.width === 1 && other.width === 1) {
                if (this === other) return this;
                if (this === LogicValue.UNKNOWN) return other;
                if (other === LogicValue.UNKNOWN) return this;
                return LogicValue.ERROR;
            }
            if (this.width === other.width) {
                const disagree = ((this.value ^ other.value) & ~(this.unknown | other.unknown)) >>> 0;
                return LogicValue._create(
                    this.width,
                    (this.error | other.error | disagree) >>> 0,
                    (this.unknown & other.unknown) >>> 0,
                    (this.value | other.value) >>> 0
                );
            }
            const thisKnown = (~this.unknown & widthMask(this.width)) >>> 0;
            const otherKnown = (~other.unknown & widthMask(other.width)) >>> 0;
            const disagree = ((this.value ^ other.value) & thisKnown & otherKnown) >>> 0;
            const outW = Math.max(this.width, other.width);
            const outMask = widthMask(outW);
            return LogicValue._create(
                outW,
                (this.error | other.error | disagree) >>> 0,
                ((~thisKnown & ~otherKnown) & outMask) >>> 0,
                (this.value | other.value) >>> 0
            );
        }

        compatible(other) {
            if (!other || this.width !== other.width) return false;
            return (
                this.error === other.error &&
                this.value === ((other.value & ~this.unknown) >>> 0) &&
                this.unknown === ((other.unknown | this.unknown) >>> 0)
            );
        }

        and(other) {
            if (!other) return this;
            if (this.width === 1 && other.width === 1) {
                if (this === LogicValue.FALSE || other === LogicValue.FALSE) return LogicValue.FALSE;
                if (this === LogicValue.TRUE && other === LogicValue.TRUE) return LogicValue.TRUE;
                return LogicValue.ERROR;
            }
            const w = Math.max(this.width, other.width);
            const m0 = widthMask(this.width);
            const m1 = widthMask(other.width);
            const false0 = (~this.value & ~this.error & ~this.unknown & m0) >>> 0;
            const false1 = (~other.value & ~other.error & ~other.unknown & m1) >>> 0;
            const falses = (false0 | false1) >>> 0;
            const errs = ((this.error | other.error | this.unknown | other.unknown) & ~falses) >>> 0;
            return LogicValue._create(w, errs, 0, (this.value & other.value) >>> 0);
        }

        nand(other) {
            return this.and(other).not();
        }

        or(other) {
            if (!other) return this;
            if (this.width === 1 && other.width === 1) {
                if (this === LogicValue.TRUE || other === LogicValue.TRUE) return LogicValue.TRUE;
                if (this === LogicValue.FALSE && other === LogicValue.FALSE) return LogicValue.FALSE;
                return LogicValue.ERROR;
            }
            const w = Math.max(this.width, other.width);
            const true0 = (this.value & ~this.error & ~this.unknown) >>> 0;
            const true1 = (other.value & ~other.error & ~other.unknown) >>> 0;
            const trues = (true0 | true1) >>> 0;
            const errs = ((this.error | other.error | this.unknown | other.unknown) & ~trues) >>> 0;
            return LogicValue._create(w, errs, 0, (this.value | other.value) >>> 0);
        }

        nor(other) {
            return this.or(other).not();
        }

        not() {
            if (this.width <= 1) {
                if (this === LogicValue.TRUE) return LogicValue.FALSE;
                if (this === LogicValue.FALSE) return LogicValue.TRUE;
                return LogicValue.ERROR;
            }
            return LogicValue._create(
                this.width,
                (this.error | this.unknown) >>> 0,
                0,
                (~this.value) >>> 0
            );
        }

        xor(other, mode = 'odd') {
            if (!other) return this;
            if (mode === 'one') {
                return LogicValue.xorAll([this, other], 'one');
            }
            if (this.width <= 1 && other.width <= 1) {
                if (this === LogicValue.ERROR || other === LogicValue.ERROR) return LogicValue.ERROR;
                if (this === LogicValue.UNKNOWN || other === LogicValue.UNKNOWN) return LogicValue.ERROR;
                if (this === LogicValue.NIL || other === LogicValue.NIL) return LogicValue.ERROR;
                return (this === LogicValue.TRUE) === (other === LogicValue.TRUE)
                    ? LogicValue.FALSE
                    : LogicValue.TRUE;
            }
            const w = Math.max(this.width, other.width);
            return LogicValue._create(
                w,
                (this.error | other.error | this.unknown | other.unknown) >>> 0,
                0,
                (this.value ^ other.value) >>> 0
            );
        }

        xnor(other, mode = 'odd') {
            return this.xor(other, mode).not();
        }

        controls(dataVal) {
            if (!dataVal) return null;
            if (this.width === 1) {
                if (this === LogicValue.FALSE) return LogicValue.createUnknown(dataVal.width);
                if (this === LogicValue.TRUE || this === LogicValue.UNKNOWN) return dataVal;
                return LogicValue.createError(dataVal.width);
            }
            if (this.width !== dataVal.width) {
                return LogicValue.createError(dataVal.width);
            }
            const mask = widthMask(this.width);
            const enabled = ((this.value | this.unknown) & ~this.error & mask) >>> 0;
            const disabled = (~this.value & ~this.unknown & ~this.error & mask) >>> 0;
            return LogicValue._create(
                dataVal.width,
                (this.error | (dataVal.error & ~disabled)) >>> 0,
                (disabled | dataVal.unknown) >>> 0,
                (enabled & dataVal.value) >>> 0
            );
        }

        pullTowardsBits(other) {
            if (this.width <= 0 || this.unknown === 0 || !other || other.width <= 0) return this;
            const upperInv = other.width >= 32 ? 0 : ((~widthMask(other.width)) >>> 0);
            const e = (this.error | (this.unknown & other.error)) >>> 0;
            const v = (this.value | (this.unknown & other.value)) >>> 0;
            const u = (this.unknown & (other.unknown | upperInv)) >>> 0;
            return LogicValue._create(this.width, e, u, v);
        }

        pullEachBitTowards(pullVal) {
            if (this.width <= 0 || this.unknown === 0 || !pullVal) return this;
            const bit = pullVal instanceof LogicValue ? pullVal : LogicValue.fromBits([pullVal]);
            if (bit.width <= 0) return this;
            if (bit === LogicValue.ERROR) {
                return LogicValue._create(this.width, (this.error | this.unknown) >>> 0, 0, this.value);
            }
            if (bit === LogicValue.TRUE) {
                return LogicValue._create(this.width, this.error, 0, (this.value | this.unknown) >>> 0);
            }
            if (bit === LogicValue.FALSE) {
                return LogicValue._create(this.width, this.error, 0, this.value);
            }
            if (bit === LogicValue.UNKNOWN) {
                return this;
            }
            throw new TypeError('pullEachBitTowards expects 1, 0, Z, or E');
        }

        extendWidth(targetWidth, mode = 'zero') {
            const tw = Math.max(0, Math.min(MAX_WIDTH, targetWidth | 0));
            if (tw === this.width) return this;
            if (tw === 0) return LogicValue.NIL;
            if (tw < this.width) {
                return LogicValue._create(tw, this.error, this.unknown, this.value);
            }
            const upperMask = (this.width >= 32 ? 0 : ((~widthMask(this.width)) >>> 0)) & widthMask(tw);
            let fillBit = LogicValue.FALSE;
            if (mode instanceof LogicValue) {
                fillBit = mode;
            } else if (mode === 'zero' || mode === '0' || mode === 'false') {
                fillBit = LogicValue.FALSE;
            } else if (mode === 'one' || mode === '1' || mode === 'true') {
                fillBit = LogicValue.TRUE;
            } else if (mode === 'sign') {
                fillBit = this.width > 0 ? this.get(this.width - 1) : LogicValue.FALSE;
            } else if (mode === 'unknown' || mode === 'z' || mode === 'Z') {
                fillBit = LogicValue.UNKNOWN;
            } else if (mode === 'error' || mode === 'e' || mode === 'E') {
                fillBit = LogicValue.ERROR;
            } else {
                fillBit = LogicValue.UNKNOWN;
            }

            if (fillBit === LogicValue.ERROR) {
                return LogicValue._create(tw, (this.error | upperMask) >>> 0, this.unknown, this.value);
            }
            if (fillBit === LogicValue.FALSE) {
                return LogicValue._create(tw, this.error, this.unknown, this.value);
            }
            if (fillBit === LogicValue.TRUE) {
                return LogicValue._create(tw, this.error, this.unknown, (this.value | upperMask) >>> 0);
            }
            return LogicValue._create(tw, this.error, (this.unknown | upperMask) >>> 0, this.value);
        }

        slice(indices) {
            if (!Array.isArray(indices) || indices.length === 0) return LogicValue.NIL;
            const bits = new Array(indices.length);
            for (let i = 0; i < indices.length; i++) {
                const idx = indices[i] | 0;
                bits[i] = (idx >= 0 && idx < this.width) ? this.get(idx) : LogicValue.ERROR;
            }
            return LogicValue.fromBits(bits);
        }

        toBinaryString(grouped = false) {
            if (this.width === 0) return '-';
            if (this.width === 1) {
                if (this.error !== 0) return 'E';
                if (this.unknown !== 0) return 'Z';
                return (this.value & 1) !== 0 ? '1' : '0';
            }
            let out = '';
            for (let i = this.width - 1; i >= 0; i--) {
                out += this.get(i).toBinaryString(false);
                if (grouped && i % 4 === 0 && i !== 0) out += ' ';
            }
            return out;
        }

        toHexString() {
            if (this.width === 0) return '-';
            if (this.width <= 1) return this.toBinaryString(false);
            const numDigits = Math.ceil(this.width / 4);
            let out = '';
            for (let d = numDigits - 1; d >= 0; d--) {
                const lo = d * 4;
                const hi = Math.min(this.width, (d + 1) * 4);
                let val = 0;
                let char = '';
                for (let b = hi - 1; b >= lo; b--) {
                    const bit = this.get(b);
                    if (bit === LogicValue.ERROR) {
                        char = 'E';
                        break;
                    }
                    if (bit === LogicValue.UNKNOWN) {
                        char = 'Z';
                        break;
                    }
                    val = (val << 1) | (bit === LogicValue.TRUE ? 1 : 0);
                }
                out += char || val.toString(16);
            }
            return out;
        }

        toOctalString() {
            if (this.width === 0) return '-';
            if (this.width <= 1) return this.toBinaryString(false);
            const numDigits = Math.ceil(this.width / 3);
            let out = '';
            for (let d = numDigits - 1; d >= 0; d--) {
                const lo = d * 3;
                const hi = Math.min(this.width, (d + 1) * 3);
                let val = 0;
                let char = '';
                for (let b = hi - 1; b >= lo; b--) {
                    const bit = this.get(b);
                    if (bit === LogicValue.ERROR) {
                        char = 'E';
                        break;
                    }
                    if (bit === LogicValue.UNKNOWN) {
                        char = 'Z';
                        break;
                    }
                    val = (val << 1) | (bit === LogicValue.TRUE ? 1 : 0);
                }
                out += char || val.toString(8);
            }
            return out;
        }

        toDecimalString(signed = false) {
            if (this.width === 0) return '-';
            if (this.isErrorValue()) return 'E';
            if (!this.isFullyDefined()) return 'Z';
            if (signed) {
                return String(this.toSignedInt());
            }
            return String(this.value >>> 0);
        }

        formatRadix(radix = 'hex') {
            switch (radix) {
                case 'bin':
                case 2:
                    return this.toBinaryString(false);
                case 'oct':
                case 8:
                    return this.toOctalString();
                case 'dec':
                case 10:
                    return this.toDecimalString(false);
                case 'signed':
                    return this.toDecimalString(true);
                case 'hex':
                case 16:
                default:
                    return this.toHexString();
            }
        }

        toString() {
            return this.toBinaryString(this.width > 1);
        }
    }

    LogicValue.NIL = new LogicValue(0, 0, 0, 0);
    LogicValue.FALSE = new LogicValue(1, 0, 0, 0);
    LogicValue.TRUE = new LogicValue(1, 0, 0, 1);
    LogicValue.UNKNOWN = new LogicValue(1, 0, 1, 0);
    LogicValue.ERROR = new LogicValue(1, 1, 0, 0);
    LogicValue.MAX_WIDTH = MAX_WIDTH;

    root.LogicValue = LogicValue;
    if (root.LogicLab) {
        root.LogicLab.LogicValue = LogicValue;
    }

    if (typeof module !== 'undefined' && module.exports) {
        module.exports = LogicValue;
    }
})(typeof window !== 'undefined' ? window : globalThis);
