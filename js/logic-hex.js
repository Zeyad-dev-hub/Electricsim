(function (root) {
    'use strict';

    const MAX_SAFE_WORDS = 1 << 20;

    function maskBig(dataBits) {
        return (1n << BigInt(dataBits)) - 1n;
    }

    function maskU32(dataBits) {
        if (dataBits <= 0) return 0;
        if (dataBits >= 32) return 0xFFFFFFFF >>> 0;
        return ((1 << dataBits) - 1) >>> 0;
    }

    function parseHexDigits(str) {
        const cleaned = String(str).trim().replace(/^0[xX]/, '');
        if (!cleaned || !/^[0-9a-fA-F]+$/.test(cleaned)) {
            return null;
        }
        return parseInt(cleaned, 16) >>> 0;
    }

    function parseHexAddress(str) {
        const cleaned = String(str).trim().replace(/^0[xX]/, '');
        if (!cleaned || !/^[0-9a-fA-F]+$/.test(cleaned)) {
            return null;
        }
        const parsed = parseInt(cleaned, 16);
        if (!Number.isFinite(parsed) || parsed < 0) {
            return null;
        }
        return parsed;
    }

    function stripComment(line) {
        const idx = line.indexOf('#');
        return idx >= 0 ? line.slice(0, idx) : line;
    }

    function stripDoubleSpace(line) {
        const idx = line.indexOf('  ');
        return idx >= 0 ? line.slice(0, idx) : line;
    }

    function packBytesToWords(bytes, dataBits, bigEndian, addrOffsetBits = 0, targetMap = null) {
        const w = Math.max(1, Math.min(32, dataBits | 0));
        const mBig = maskBig(w);
        const wBig = BigInt(w);
        const result = targetMap || new Map();
        if (!bytes || bytes.length === 0) {
            return { map: result, maxAddr: -1 };
        }
        const safeOffsetBits = Math.max(0, Number(addrOffsetBits) || 0);
        let memAddr = Math.floor(safeOffsetBits / w);
        let nbits = safeOffsetBits % w;
        let maxAddr = -1;

        function mergeWord(addr, wordBits, writeMask) {
            if (writeMask === 0n) return;
            const prev = BigInt(result.get(addr) || 0);
            const merged = ((prev & ~writeMask) | (wordBits & writeMask)) & mBig;
            result.set(addr, Number(merged) >>> 0);
            if (addr > maxAddr) maxAddr = addr;
        }

        if (bigEndian) {
            let val = 0n;
            let mask = 0n;
            for (let i = 0; i < bytes.length; i++) {
                val = (val << 8n) | BigInt(bytes[i] & 0xFF);
                mask = (mask << 8n) | 0xFFn;
                nbits += 8;
                while (nbits >= w) {
                    const shift = BigInt(nbits - w);
                    const wordBits = (val >> shift) & mBig;
                    const writeMask = (mask >> shift) & mBig;
                    mergeWord(memAddr, wordBits, writeMask);
                    memAddr++;
                    nbits -= w;
                    const remMask = (1n << BigInt(nbits)) - 1n;
                    val &= remMask;
                    mask &= remMask;
                }
            }
            if (nbits > 0 && mask !== 0n) {
                const shift = BigInt(w - nbits);
                const wordBits = (val << shift) & mBig;
                const writeMask = (mask << shift) & mBig;
                mergeWord(memAddr, wordBits, writeMask);
            }
        } else {
            let val = 0n;
            let mask = 0n;
            for (let i = 0; i < bytes.length; i++) {
                const shift = BigInt(nbits);
                val |= BigInt(bytes[i] & 0xFF) << shift;
                mask |= 0xFFn << shift;
                nbits += 8;
                while (nbits >= w) {
                    const wordBits = val & mBig;
                    const writeMask = mask & mBig;
                    mergeWord(memAddr, wordBits, writeMask);
                    memAddr++;
                    nbits -= w;
                    val >>= wBig;
                    mask >>= wBig;
                }
            }
            if (nbits > 0 && mask !== 0n) {
                const wordBits = val & mBig;
                const writeMask = mask & mBig;
                mergeWord(memAddr, wordBits, writeMask);
            }
        }
        return { map: result, maxAddr };
    }

    function unpackWordsToBytes(words, dataBits, bigEndian) {
        const w = Math.max(1, Math.min(32, dataBits | 0));
        const wBig = BigInt(w);
        const wMask = maskBig(w);
        const out = [];
        let val = 0n;
        let nbits = 0;

        if (bigEndian) {
            for (let i = 0; i < words.length; i++) {
                val = (val << wBig) | (BigInt(words[i] >>> 0) & wMask);
                nbits += w;
                while (nbits >= 8) {
                    const shift = BigInt(nbits - 8);
                    out.push(Number((val >> shift) & 0xFFn));
                    nbits -= 8;
                    val &= (1n << BigInt(nbits)) - 1n;
                }
            }
            if (nbits > 0) {
                out.push(Number((val << BigInt(8 - nbits)) & 0xFFn));
            }
        } else {
            for (let i = 0; i < words.length; i++) {
                val |= (BigInt(words[i] >>> 0) & wMask) << BigInt(nbits);
                nbits += w;
                while (nbits >= 8) {
                    out.push(Number(val & 0xFFn));
                    val >>= 8n;
                    nbits -= 8;
                }
            }
            if (nbits > 0) {
                out.push(Number(val & ((1n << BigInt(nbits)) - 1n)));
            }
        }
        return new Uint8Array(out);
    }

    function escapeAsciiByte(b) {
        if (b === 0x0A) return '\\n';
        if (b === 0x0D) return '\\r';
        if (b === 0x09) return '\\t';
        if (b === 0x00) return '\\0';
        if (b === 0x5C) return '\\\\';
        if (b === 0x27) return '\\\'';
        if (b === 0x22) return '\\"';
        if (b === 0x07) return '\\a';
        if (b === 0x08) return '\\b';
        if (b === 0x0B) return '\\v';
        if (b === 0x0C) return '\\f';
        if (b >= 0x20 && b <= 0x7E) return String.fromCharCode(b);
        return '\\x' + b.toString(16).padStart(2, '0');
    }

    function parseEscapedAsciiToBytes(text, warnings) {
        const bytes = [];
        let esc = 0;
        let ehex = 0;
        for (let i = 0; i < text.length; i++) {
            const code = text.charCodeAt(i);
            if (code < 0x20 || code > 0x7E) continue;
            const ch = text[i];
            if (esc === 3) {
                const d = parseInt(ch, 16);
                if (Number.isNaN(d)) {
                    warnings.push('Invalid hex escape sequence in ASCII data');
                } else {
                    bytes.push((ehex << 4) | d);
                }
                esc = 0;
            } else if (esc === 2) {
                const d = parseInt(ch, 16);
                if (Number.isNaN(d)) {
                    warnings.push('Invalid hex escape sequence in ASCII data');
                    esc = 0;
                } else {
                    ehex = d;
                    esc = 3;
                }
            } else if (esc === 1 && ch === 'x') {
                esc = 2;
            } else if (esc === 1) {
                esc = 0;
                if (ch === 'n') bytes.push(0x0A);
                else if (ch === 'r') bytes.push(0x0D);
                else if (ch === 't') bytes.push(0x09);
                else if (ch === '0') bytes.push(0x00);
                else if (ch === '\\') bytes.push(0x5C);
                else if (ch === '\'') bytes.push(0x27);
                else if (ch === '"') bytes.push(0x22);
                else if (ch === 'a') bytes.push(0x07);
                else if (ch === 'b') bytes.push(0x08);
                else if (ch === 'v') bytes.push(0x0B);
                else if (ch === 'f') bytes.push(0x0C);
                else if (ch === '?') bytes.push(0x3F);
                else warnings.push('Invalid escape sequence: \\' + ch);
            } else if (ch === '\\') {
                esc = 1;
            } else {
                bytes.push(code);
            }
        }
        if (esc !== 0) {
            warnings.push('Truncated escape sequence at end of ASCII input');
        }
        return new Uint8Array(bytes);
    }

    function normalizeFormatName(fmt, bodyText) {
        const lower = String(fmt || '').trim().toLowerCase().replace(/\s+/g, ' ');
        if (lower.startsWith('v2.0')) return 'v2.0 raw';
        if (lower.startsWith('binary')) {
            return lower.includes('little-endian') ? 'binary little-endian' : 'binary big-endian';
        }
        if (lower.startsWith('ascii')) {
            return lower.includes('little-endian') ? 'ascii little-endian' : 'ascii big-endian';
        }
        if (lower.startsWith('v3.0')) {
            const isWords = lower.includes('words');
            const isBytes = lower.includes('bytes');
            const hasAddr = lower.includes('addressed');
            const hasPlain = lower.includes('plain');
            const isLE = lower.includes('little-endian');
            const style = hasAddr ? 'addressed' : (hasPlain ? 'plain' : (bodyText && bodyText.includes(':') ? 'addressed' : 'plain'));
            if (isBytes && !isWords) {
                return `v3.0 hex bytes ${style} ${isLE ? 'little-endian' : 'big-endian'}`;
            }
            return `v3.0 hex words ${style}`;
        }
        return lower;
    }

    function finalizeWords(addrToWordMap, maxAddr, options = {}, warnings = null) {
        const dataBits = Math.max(1, Math.min(32, (options.dataBits != null ? options.dataBits : 8) | 0));
        const mask = maskU32(dataBits);
        let fixedSize;
        if (options.addrBits != null) {
            const rawAddrBits = options.addrBits | 0;
            const clampedAddrBits = Math.max(1, Math.min(20, rawAddrBits));
            if (rawAddrBits > 20 && Array.isArray(warnings)) {
                warnings.push(`Address width ${rawAddrBits} exceeds max safe limit (20 bits / ${MAX_SAFE_WORDS} words); clamped`);
            }
            fixedSize = 1 << clampedAddrBits;
        } else if (maxAddr + 1 > MAX_SAFE_WORDS) {
            let inBoundsMax = -1;
            for (const addr of addrToWordMap.keys()) {
                if (addr >= 0 && addr < MAX_SAFE_WORDS && addr > inBoundsMax) {
                    inBoundsMax = addr;
                }
            }
            fixedSize = Math.max(0, inBoundsMax + 1);
            if (Array.isArray(warnings)) {
                warnings.push(`Address 0x${Math.max(0, maxAddr).toString(16)} exceeds max safe buffer size (${MAX_SAFE_WORDS} words); out-of-bounds words ignored`);
            }
        } else {
            fixedSize = Math.max(0, maxAddr + 1);
        }
        const words = new Uint32Array(fixedSize);
        let skippedOob = 0;
        for (const [addr, val] of addrToWordMap.entries()) {
            if (addr >= 0 && addr < fixedSize) {
                words[addr] = (val & mask) >>> 0;
            } else {
                skippedOob++;
            }
        }
        if (skippedOob > 0 && Array.isArray(warnings)) {
            warnings.push(`Ignored ${skippedOob} word(s) outside address bounds (0..${Math.max(0, fixedSize - 1)})`);
        }
        return words;
    }

    class HexMemory {
        static detectAndParse(textOrBytes, options = {}) {
            const dataBits = Math.max(1, Math.min(32, (options.dataBits != null ? options.dataBits : 8) | 0));
            const warnings = [];

            // Binary Uint8Array / ArrayBuffer / Buffer
            if (
                textOrBytes instanceof Uint8Array ||
                (typeof ArrayBuffer !== 'undefined' && textOrBytes instanceof ArrayBuffer)
            ) {
                const bytes = textOrBytes instanceof Uint8Array ? textOrBytes : new Uint8Array(textOrBytes);
                const fmt = normalizeFormatName(options.format || 'binary big-endian');
                const bigEndian = !fmt.includes('little-endian');
                const { map, maxAddr } = packBytesToWords(bytes, dataBits, bigEndian, 0);
                const words = finalizeWords(map, maxAddr, options, warnings);
                return { format: fmt, words, wordCount: Math.min(words.length, maxAddr + 1), warnings };
            }

            const text = String(textOrBytes == null ? '' : textOrBytes);
            const rawLines = text.split(/\r?\n/);

            let headerLine = null;
            let headerIdx = -1;
            for (let i = 0; i < rawLines.length; i++) {
                const cleaned = stripComment(rawLines[i]).trim();
                if (cleaned) {
                    headerLine = cleaned;
                    headerIdx = i;
                    break;
                }
            }

            if (!headerLine) {
                const fmt = normalizeFormatName(options.format || 'v3.0 hex words plain');
                return {
                    format: fmt,
                    words: finalizeWords(new Map(), -1, options),
                    wordCount: 0,
                    warnings
                };
            }

            let format = options.format ? normalizeFormatName(options.format, text) : null;
            let bodyStartIdx = 0;

            if (/^v2\.0\s+raw\b/i.test(headerLine)) {
                format = format || 'v2.0 raw';
                bodyStartIdx = headerIdx + 1;
            } else if (/^v3\.0\b/i.test(headerLine)) {
                const bodySample = rawLines.slice(headerIdx + 1).join('\n');
                format = format || normalizeFormatName(headerLine, bodySample);
                bodyStartIdx = headerIdx + 1;
            } else if (!format) {
                if (/^[0-9a-fA-Fx]+:/m.test(headerLine)) {
                    format = 'v3.0 hex words addressed';
                } else if (/\d+\*[0-9a-fA-F]+/.test(headerLine)) {
                    format = 'v2.0 raw';
                } else if (/\\([nrt0\\'"]|x[0-9a-fA-F]{2})/.test(text)) {
                    format = 'ascii big-endian';
                } else {
                    format = 'v3.0 hex words plain';
                }
            }

            const bodyLines = rawLines.slice(bodyStartIdx);
            const addrMap = new Map();
            let maxAddr = -1;

            if (format === 'v2.0 raw') {
                let offs = 0;
                const maxWords = options.addrBits != null
                    ? (1 << Math.max(1, Math.min(20, options.addrBits | 0)))
                    : MAX_SAFE_WORDS;
                for (let li = 0; li < bodyLines.length; li++) {
                    const line = stripComment(bodyLines[li]).trim();
                    if (!line) continue;
                    const tokens = line.split(/\s+/);
                    for (let ti = 0; ti < tokens.length; ti++) {
                        const tok = tokens[ti];
                        const star = tok.indexOf('*');
                        let count = 1;
                        let hexPart = tok;
                        if (star >= 0) {
                            const countStr = tok.slice(0, star);
                            hexPart = tok.slice(star + 1);
                            if (!/^\d+$/.test(countStr) || !hexPart) {
                                warnings.push(`Invalid RLE token "${tok}"`);
                                continue;
                            }
                            count = parseInt(countStr, 10);
                        }
                        const val = parseHexDigits(hexPart);
                        if (val === null) {
                            warnings.push(`Invalid hex value "${hexPart}"`);
                            continue;
                        }
                        if (!Number.isSafeInteger(count) || count < 0) {
                            warnings.push(`Invalid RLE repeat count in "${tok}"`);
                            continue;
                        }
                        const remaining = Math.max(0, maxWords - offs);
                        const writeCount = Math.min(count, remaining);
                        if (count > remaining) {
                            warnings.push(`RLE token "${tok}" at offset ${offs} exceeds max buffer size (${maxWords} words); clamped`);
                        }
                        for (let k = 0; k < writeCount; k++) {
                            addrMap.set(offs, val);
                            if (offs > maxAddr) maxAddr = offs;
                            offs++;
                        }
                        if (count > remaining) {
                            offs = maxWords;
                        }
                    }
                }
            } else if (format === 'v3.0 hex words plain') {
                let offs = 0;
                for (let li = 0; li < bodyLines.length; li++) {
                    const line = stripComment(bodyLines[li]).trim();
                    if (!line) continue;
                    const tokens = line.split(/\s+/);
                    for (let ti = 0; ti < tokens.length; ti++) {
                        const val = parseHexDigits(tokens[ti]);
                        if (val === null) {
                            warnings.push(`Invalid hex word "${tokens[ti]}"`);
                            continue;
                        }
                        addrMap.set(offs, val);
                        if (offs > maxAddr) maxAddr = offs;
                        offs++;
                    }
                }
            } else if (format === 'v3.0 hex words addressed') {
                let offs = 0;
                for (let li = 0; li < bodyLines.length; li++) {
                    const line = stripDoubleSpace(stripComment(bodyLines[li])).trim();
                    if (!line) continue;
                    const tokens = line.split(/\s+/);
                    let addrTok = tokens[0];
                    const hasColon = addrTok.endsWith(':');
                    if (hasColon) addrTok = addrTok.slice(0, -1);
                    const parsedAddr = parseHexAddress(addrTok);
                    if (parsedAddr === null) {
                        warnings.push(`Invalid hex address "${tokens[0]}"`);
                    } else {
                        offs = parsedAddr;
                    }
                    let startIdx = 1;
                    if (!hasColon && tokens.length >= 2 && tokens[1] === ':') startIdx = 2;
                    for (let ti = startIdx; ti < tokens.length; ti++) {
                        const val = parseHexDigits(tokens[ti]);
                        if (val === null) {
                            warnings.push(`Invalid hex word "${tokens[ti]}"`);
                            continue;
                        }
                        addrMap.set(offs, val);
                        if (offs > maxAddr) maxAddr = offs;
                        offs++;
                    }
                }
            } else if (format.startsWith('v3.0 hex bytes plain')) {
                const bigEndian = !format.includes('little-endian');
                const byteList = [];
                for (let li = 0; li < bodyLines.length; li++) {
                    const line = stripComment(bodyLines[li]).trim();
                    if (!line) continue;
                    const tokens = line.split(/\s+/);
                    for (let ti = 0; ti < tokens.length; ti++) {
                        let tok = tokens[ti];
                        if (tok.startsWith('0x') || tok.startsWith('0X')) tok = tok.slice(2);
                        if (tok.length % 2 !== 0) {
                            warnings.push(`Odd number of hex digits in "${tok}"`);
                        }
                        for (let j = 0; j + 1 < tok.length; j += 2) {
                            const b = parseHexDigits(tok.slice(j, j + 2));
                            if (b === null) {
                                warnings.push(`Invalid hex byte "${tok.slice(j, j + 2)}"`);
                            } else {
                                byteList.push(b & 0xFF);
                            }
                        }
                    }
                }
                const packed = packBytesToWords(new Uint8Array(byteList), dataBits, bigEndian, 0);
                for (const [k, v] of packed.map.entries()) addrMap.set(k, v);
                maxAddr = packed.maxAddr;
            } else if (format.startsWith('v3.0 hex bytes addressed')) {
                const bigEndian = !format.includes('little-endian');
                let curByteAddr = 0;
                for (let li = 0; li < bodyLines.length; li++) {
                    const line = stripDoubleSpace(stripComment(bodyLines[li])).trim();
                    if (!line) continue;
                    const tokens = line.split(/\s+/);
                    let addrTok = tokens[0];
                    const hasColon = addrTok.endsWith(':');
                    if (hasColon) addrTok = addrTok.slice(0, -1);
                    const parsedAddr = parseHexAddress(addrTok);
                    if (parsedAddr === null) {
                        warnings.push(`Invalid hex byte address "${tokens[0]}"`);
                    } else {
                        curByteAddr = parsedAddr;
                    }
                    let startIdx = 1;
                    if (!hasColon && tokens.length >= 2 && tokens[1] === ':') startIdx = 2;
                    const lineBytes = [];
                    for (let ti = startIdx; ti < tokens.length; ti++) {
                        let tok = tokens[ti];
                        if (tok.startsWith('0x') || tok.startsWith('0X')) tok = tok.slice(2);
                        if (tok.length % 2 !== 0) {
                            warnings.push(`Odd number of hex digits in "${tok}"`);
                        }
                        for (let j = 0; j + 1 < tok.length; j += 2) {
                            const b = parseHexDigits(tok.slice(j, j + 2));
                            if (b === null) {
                                warnings.push(`Invalid hex byte "${tok.slice(j, j + 2)}"`);
                            } else {
                                lineBytes.push(b & 0xFF);
                            }
                        }
                    }
                    const packed = packBytesToWords(new Uint8Array(lineBytes), dataBits, bigEndian, curByteAddr * 8, addrMap);
                    if (packed.maxAddr > maxAddr) maxAddr = packed.maxAddr;
                    curByteAddr += lineBytes.length;
                }
            } else if (format.startsWith('ascii')) {
                const bigEndian = !format.includes('little-endian');
                const bytes = parseEscapedAsciiToBytes(bodyLines.join('\n'), warnings);
                const packed = packBytesToWords(bytes, dataBits, bigEndian, 0);
                for (const [k, v] of packed.map.entries()) addrMap.set(k, v);
                maxAddr = packed.maxAddr;
            } else if (format.startsWith('binary')) {
                const bigEndian = !format.includes('little-endian');
                const rawStr = bodyLines.join('\n');
                const bytes = new Uint8Array(rawStr.length);
                for (let i = 0; i < rawStr.length; i++) bytes[i] = rawStr.charCodeAt(i) & 0xFF;
                const packed = packBytesToWords(bytes, dataBits, bigEndian, 0);
                for (const [k, v] of packed.map.entries()) addrMap.set(k, v);
                maxAddr = packed.maxAddr;
            } else {
                warnings.push(`Unrecognized format "${format}"`);
            }

            const words = finalizeWords(addrMap, maxAddr, options, warnings);
            return {
                format,
                words,
                wordCount: Math.min(words.length, Math.max(0, maxAddr + 1)),
                warnings
            };
        }

        static serialize(wordsInput, format = 'v2.0 raw', options = {}) {
            const dataBits = Math.max(1, Math.min(32, (options.dataBits != null ? options.dataBits : 8) | 0));
            const mask = maskU32(dataBits);
            const words = wordsInput instanceof Uint32Array
                ? wordsInput
                : Uint32Array.from(wordsInput || [], v => (v & mask) >>> 0);
            const fmt = normalizeFormatName(format);

            if (fmt.startsWith('binary')) {
                const bigEndian = !fmt.includes('little-endian');
                return unpackWordsToBytes(words, dataBits, bigEndian);
            }

            if (fmt.startsWith('ascii')) {
                const bigEndian = !fmt.includes('little-endian');
                const bytes = unpackWordsToBytes(words, dataBits, bigEndian);
                let out = '';
                for (let i = 0; i < bytes.length; i++) {
                    out += escapeAsciiByte(bytes[i]);
                }
                return out;
            }

            if (fmt === 'v2.0 raw') {
                let end = words.length - 1;
                while (end > 0 && (words[end] & mask) === 0) end--;
                if (words.length === 0 || (end === 0 && (words[0] & mask) === 0 && words.length > 1)) {
                    return 'v2.0 raw\n0\n';
                }
                const tokens = [];
                let offs = 0;
                while (offs <= end) {
                    const val = (words[offs] & mask) >>> 0;
                    const start = offs;
                    offs++;
                    while (offs <= end && ((words[offs] & mask) >>> 0) === val) offs++;
                    const runLen = offs - start;
                    if (runLen >= 4) {
                        tokens.push(`${runLen}*${val.toString(16)}`);
                    } else {
                        for (let k = 0; k < runLen; k++) {
                            tokens.push(val.toString(16));
                        }
                    }
                }
                const lines = ['v2.0 raw'];
                for (let i = 0; i < tokens.length; i += 8) {
                    lines.push(tokens.slice(i, i + 8).join(' '));
                }
                return lines.join('\n') + '\n';
            }

            if (fmt === 'v3.0 hex words plain' || fmt === 'v3.0 hex words addressed') {
                const addressed = fmt.endsWith('addressed');
                const hexDigits = Math.ceil(dataBits / 4);
                const ncol = hexDigits === 1 ? 32 : (hexDigits <= 4 ? 16 : 8);
                const addrDigits = Math.max(1, Math.max(0, words.length - 1).toString(16).length);
                const lines = [fmt];
                for (let i = 0; i < words.length; i += ncol) {
                    const chunk = [];
                    for (let j = i; j < Math.min(words.length, i + ncol); j++) {
                        chunk.push(((words[j] & mask) >>> 0).toString(16).padStart(hexDigits, '0'));
                    }
                    if (addressed) {
                        lines.push(`${i.toString(16).padStart(addrDigits, '0')}: ${chunk.join(' ')}`);
                    } else {
                        lines.push(chunk.join(' '));
                    }
                }
                return lines.join('\n') + '\n';
            }

            if (fmt.startsWith('v3.0 hex bytes')) {
                const addressed = fmt.includes('addressed');
                const bigEndian = !fmt.includes('little-endian');
                const bytes = unpackWordsToBytes(words, dataBits, bigEndian);
                const addrDigits = Math.max(1, Math.max(0, bytes.length - 1).toString(16).length);
                const lines = [fmt];
                const bytesPerLine = 32;
                for (let i = 0; i < bytes.length; i += bytesPerLine) {
                    let rowHex = '';
                    for (let j = i; j < Math.min(bytes.length, i + bytesPerLine); j++) {
                        rowHex += bytes[j].toString(16).padStart(2, '0');
                    }
                    if (addressed) {
                        lines.push(`${i.toString(16).padStart(addrDigits, '0')}: ${rowHex}`);
                    } else {
                        lines.push(rowHex);
                    }
                }
                return lines.join('\n') + '\n';
            }

            throw new Error(`Unsupported hex serialization format: ${format}`);
        }

        static createModalController(options = {}) {
            const doc = options.document || (typeof document !== 'undefined' ? document : null);
            let addrBits = Math.max(1, Math.min(16, (options.addrBits != null ? options.addrBits : 8) | 0));
            let dataBits = Math.max(1, Math.min(32, (options.dataBits != null ? options.dataBits : 8) | 0));
            let mask = maskU32(dataBits);
            let words = options.words instanceof Uint32Array
                ? new Uint32Array(options.words)
                : new Uint32Array(1 << Math.min(12, addrBits));

            if (options.words && !(options.words instanceof Uint32Array)) {
                for (let i = 0; i < Math.min(words.length, options.words.length); i++) {
                    words[i] = (options.words[i] & mask) >>> 0;
                }
            }

            const onApply = typeof options.onApply === 'function' ? options.onApply : null;
            const onClose = typeof options.onClose === 'function' ? options.onClose : null;
            let overlay = null;

            function getWords() {
                return new Uint32Array(words);
            }

            function setWords(nextWords, nextOpts = {}) {
                if (nextOpts.addrBits != null) addrBits = Math.max(1, Math.min(16, nextOpts.addrBits | 0));
                if (nextOpts.dataBits != null) {
                    dataBits = Math.max(1, Math.min(32, nextOpts.dataBits | 0));
                    mask = maskU32(dataBits);
                }
                words = new Uint32Array(nextWords.length);
                for (let i = 0; i < nextWords.length; i++) {
                    words[i] = (nextWords[i] & mask) >>> 0;
                }
                if (overlay) renderGrid();
            }

            let gridBody = null;
            let textArea = null;
            let formatSelect = null;
            let statusEl = null;

            function renderGrid() {
                if (!gridBody || !doc) return;
                gridBody.innerHTML = '';
                const hexDigits = Math.ceil(dataBits / 4);
                const cols = 16;
                const maxRows = Math.min(words.length, 4096);
                for (let base = 0; base < maxRows; base += cols) {
                    const tr = doc.createElement('tr');
                    const tdAddr = doc.createElement('td');
                    tdAddr.textContent = '0x' + base.toString(16).padStart(4, '0');
                    tdAddr.style.cssText = 'padding:3px 8px;color:#94a3b8;font-family:monospace;border-bottom:1px solid #1e293b;';
                    tr.appendChild(tdAddr);

                    let asciiStr = '';
                    for (let c = 0; c < cols; c++) {
                        const idx = base + c;
                        const td = doc.createElement('td');
                        td.style.cssText = 'padding:2px;border-bottom:1px solid #1e293b;';
                        if (idx < words.length) {
                            const val = (words[idx] & mask) >>> 0;
                            const inp = doc.createElement('input');
                            inp.type = 'text';
                            inp.value = val.toString(16).padStart(hexDigits, '0');
                            inp.maxLength = hexDigits;
                            inp.style.cssText = `width:${Math.max(26, hexDigits * 9 + 10)}px;background:#0f172a;color:#e2e8f0;border:1px solid #334155;border-radius:4px;font-family:monospace;font-size:12px;text-align:center;padding:2px;`;
                            inp.addEventListener('change', () => {
                                const parsed = parseHexDigits(inp.value);
                                if (parsed !== null) {
                                    words[idx] = (parsed & mask) >>> 0;
                                    inp.value = words[idx].toString(16).padStart(hexDigits, '0');
                                    inp.style.borderColor = '#38bdf8';
                                } else {
                                    inp.style.borderColor = '#ef4444';
                                }
                            });
                            td.appendChild(inp);
                            const chCode = val & 0xFF;
                            asciiStr += (chCode >= 0x20 && chCode <= 0x7E) ? String.fromCharCode(chCode) : '.';
                        }
                        tr.appendChild(td);
                    }
                    const tdAscii = doc.createElement('td');
                    tdAscii.textContent = asciiStr;
                    tdAscii.style.cssText = 'padding:3px 8px;color:#64748b;font-family:monospace;font-size:12px;border-bottom:1px solid #1e293b;';
                    tr.appendChild(tdAscii);
                    gridBody.appendChild(tr);
                }
            }

            function close() {
                if (overlay && overlay.parentNode) {
                    overlay.parentNode.removeChild(overlay);
                }
                overlay = null;
                if (onClose) onClose();
            }

            function open() {
                if (!doc) return null;
                close();

                overlay = doc.createElement('div');
                overlay.className = 'hex-editor-modal-backdrop';
                overlay.style.cssText = 'position:fixed;inset:0;background:rgba(2,6,23,0.72);display:flex;align-items:center;justify-content:center;z-index:9999;padding:16px;';

                const panel = doc.createElement('div');
                panel.className = 'hex-editor-modal';
                panel.style.cssText = 'background:#0f172a;color:#f8fafc;border:1px solid #334155;border-radius:10px;max-width:920px;width:100%;max-height:88vh;display:flex;flex-direction:column;overflow:hidden;box-shadow:0 24px 48px rgba(0,0,0,0.45);font-family:sans-serif;';

                const header = doc.createElement('div');
                header.style.cssText = 'display:flex;align-items:center;justify-content:space-between;padding:12px 16px;background:#1e293b;border-bottom:1px solid #334155;';
                const titleEl = doc.createElement('strong');
                titleEl.textContent = options.title || `Hex Memory Editor (${words.length} × ${dataBits}-bit)`;
                header.appendChild(titleEl);

                const toolbar = doc.createElement('div');
                toolbar.style.cssText = 'display:flex;gap:8px;align-items:center;flex-wrap:wrap;';

                formatSelect = doc.createElement('select');
                formatSelect.style.cssText = 'background:#0f172a;color:#e2e8f0;border:1px solid #475569;border-radius:6px;padding:4px 8px;font-size:12px;';
                [
                    'v2.0 raw',
                    'v3.0 hex words addressed',
                    'v3.0 hex words plain',
                    'v3.0 hex bytes addressed big-endian',
                    'v3.0 hex bytes plain big-endian',
                    'ascii big-endian'
                ].forEach(fmt => {
                    const opt = doc.createElement('option');
                    opt.value = fmt;
                    opt.textContent = fmt;
                    formatSelect.appendChild(opt);
                });

                const btnStyle = 'background:#1e293b;color:#e2e8f0;border:1px solid #475569;border-radius:6px;padding:5px 10px;font-size:12px;cursor:pointer;';
                const btnExportText = doc.createElement('button');
                btnExportText.type = 'button';
                btnExportText.textContent = 'To Text';
                btnExportText.style.cssText = btnStyle;
                btnExportText.addEventListener('click', () => {
                    textArea.value = HexMemory.serialize(words, formatSelect.value, { addrBits, dataBits });
                    statusEl.textContent = `Serialized as ${formatSelect.value}`;
                });

                const btnImportText = doc.createElement('button');
                btnImportText.type = 'button';
                btnImportText.textContent = 'Load From Text';
                btnImportText.style.cssText = btnStyle;
                btnImportText.addEventListener('click', () => {
                    const parsed = HexMemory.detectAndParse(textArea.value, { addrBits, dataBits });
                    words = parsed.words;
                    renderGrid();
                    statusEl.textContent = `Loaded ${parsed.wordCount} words (${parsed.format})` +
                        (parsed.warnings.length ? ` — ${parsed.warnings.length} warnings` : '');
                });

                const btnClear = doc.createElement('button');
                btnClear.type = 'button';
                btnClear.textContent = 'Clear';
                btnClear.style.cssText = btnStyle;
                btnClear.addEventListener('click', () => {
                    words.fill(0);
                    renderGrid();
                    statusEl.textContent = 'Cleared memory';
                });

                toolbar.appendChild(formatSelect);
                toolbar.appendChild(btnExportText);
                toolbar.appendChild(btnImportText);
                toolbar.appendChild(btnClear);
                header.appendChild(toolbar);
                panel.appendChild(header);

                const body = doc.createElement('div');
                body.style.cssText = 'display:grid;grid-template-columns:1fr;gap:10px;padding:12px 16px;overflow:auto;flex:1;';

                const tableWrap = doc.createElement('div');
                tableWrap.style.cssText = 'overflow:auto;max-height:42vh;border:1px solid #1e293b;border-radius:6px;';
                const table = doc.createElement('table');
                table.style.cssText = 'width:100%;border-collapse:collapse;';
                gridBody = doc.createElement('tbody');
                table.appendChild(gridBody);
                tableWrap.appendChild(table);
                body.appendChild(tableWrap);

                textArea = doc.createElement('textarea');
                textArea.rows = 6;
                textArea.placeholder = 'Paste v2.0 raw, v3.0 hex words/bytes, or ASCII here...';
                textArea.style.cssText = 'width:100%;box-sizing:border-box;background:#020617;color:#e2e8f0;border:1px solid #334155;border-radius:6px;font-family:monospace;font-size:12px;padding:8px;';
                textArea.value = HexMemory.serialize(words, 'v3.0 hex words addressed', { addrBits, dataBits });
                body.appendChild(textArea);

                panel.appendChild(body);

                const footer = doc.createElement('div');
                footer.style.cssText = 'display:flex;align-items:center;justify-content:space-between;padding:10px 16px;background:#1e293b;border-top:1px solid #334155;';
                statusEl = doc.createElement('span');
                statusEl.style.cssText = 'font-size:12px;color:#94a3b8;';
                statusEl.textContent = `${words.length} words × ${dataBits} bits`;

                const actions = doc.createElement('div');
                actions.style.cssText = 'display:flex;gap:8px;';
                const btnCancel = doc.createElement('button');
                btnCancel.type = 'button';
                btnCancel.textContent = 'Cancel';
                btnCancel.style.cssText = btnStyle;
                btnCancel.addEventListener('click', close);

                const btnApply = doc.createElement('button');
                btnApply.type = 'button';
                btnApply.textContent = 'Apply';
                btnApply.style.cssText = 'background:#0284c7;color:#fff;border:none;border-radius:6px;padding:6px 14px;font-size:12px;font-weight:600;cursor:pointer;';
                btnApply.addEventListener('click', () => {
                    if (onApply) onApply(getWords());
                    close();
                });

                actions.appendChild(btnCancel);
                actions.appendChild(btnApply);
                footer.appendChild(statusEl);
                footer.appendChild(actions);
                panel.appendChild(footer);

                overlay.appendChild(panel);
                doc.body.appendChild(overlay);
                renderGrid();
                return overlay;
            }

            return {
                open,
                close,
                getWords,
                setWords
            };
        }
    }

    root.LogicHex = HexMemory;
    if (root.LogicLab) {
        root.LogicLab.HexMemory = HexMemory;
    }

    if (typeof module !== 'undefined' && module.exports) {
        module.exports = HexMemory;
    }
})(typeof window !== 'undefined' ? window : globalThis);
