/* zip-read.js — read the files out of a ZIP, in the app, with no library.
 *
 * Subtitle sites hand out packs as ZIPs: SubSource always does, and SubDL
 * does whenever a search comes back as a season pack instead of single
 * files.  Tizen's WebView has no unzip API, so this is the smallest thing
 * that covers what those archives actually contain: a central directory,
 * entries either stored (method 0) or deflated (method 8), and a subtitle
 * file inside.  Nothing else is supported on purpose — no zip64, no
 * encryption, no multi-disk.  A pack that needs any of those fails with a
 * plain error instead of handing back half a file.
 *
 * The inflater is a straight implementation of RFC 1951 (the format inside
 * every zip entry), written out rather than pulled in: the app has no
 * build step that could add a package, and a subtitle pack is small enough
 * that the simple bit-at-a-time Huffman walk costs nothing measurable.
 *
 * ES5 on purpose, like the rest of the app.
 */

var ZipRead = (function () {
    'use strict';

    /* ── RFC 1951 ─────────────────────────────────────────────────────── */

    var LEN_BASE  = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31,
                     35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
    var LEN_EXTRA = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2,
                     3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
    var DIST_BASE  = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193,
                      257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145,
                      8193, 12289, 16385, 24577];
    var DIST_EXTRA = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6,
                      7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];
    var CLEN_ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];

    /* Canonical Huffman table: how many codes of each length, where their
     * symbols start, and the symbols themselves.  Same shape puff.c uses. */
    function huffman(lengths, n) {
        var counts = [], offs = [], symbols = [], i, len, maxBits = 0;
        for (len = 0; len <= 15; len++) counts[len] = 0;
        for (i = 0; i < n; i++) counts[lengths[i]]++;
        counts[0] = 0;
        for (len = 1; len <= 15; len++) if (counts[len]) maxBits = len;
        var total = 0;
        for (len = 1; len <= 15; len++) { offs[len] = total; total += counts[len]; }
        var next = offs.slice();
        for (i = 0; i < n; i++) {
            if (!lengths[i]) continue;
            symbols[next[lengths[i]]++] = i;
        }
        return { counts: counts, offs: offs, symbols: symbols, maxBits: maxBits };
    }

    function Inflater(data) {
        this.d = data;
        this.pos = 0;
        this.buf = 0;
        this.cnt = 0;
    }
    Inflater.prototype.bits = function (n) {
        while (this.cnt < n) {
            if (this.pos >= this.d.length) throw new Error('zip: data ends mid-stream');
            this.buf |= this.d[this.pos++] << this.cnt;
            this.cnt += 8;
        }
        var v = this.buf & ((1 << n) - 1);
        this.buf >>>= n;
        this.cnt -= n;
        return v;
    };
    Inflater.prototype.align = function () { this.buf = 0; this.cnt = 0; };
    Inflater.prototype.symbol = function (h) {
        var code = 0, first = 0, index = 0, len, count;
        for (len = 1; len <= h.maxBits; len++) {
            code |= this.bits(1);
            count = h.counts[len];
            if (code - first < count) return h.symbols[h.offs[len] + (code - first)];
            index += count;
            first = (first + count) << 1;
            code <<= 1;
        }
        throw new Error('zip: bad huffman code');
    };

    var FIXED_LIT = null, FIXED_DIST = null;
    function fixedTables() {
        if (FIXED_LIT) return;
        var lit = [], i;
        for (i = 0; i < 288; i++) lit[i] = i < 144 ? 8 : i < 256 ? 9 : i < 280 ? 7 : 8;
        FIXED_LIT = huffman(lit, 288);
        var dist = [];
        for (i = 0; i < 30; i++) dist[i] = 5;
        FIXED_DIST = huffman(dist, 30);
    }

    function dynamicTables(inf) {
        var hlit = inf.bits(5) + 257, hdist = inf.bits(5) + 1, hclen = inf.bits(4) + 4;
        var clen = [], i;
        for (i = 0; i < 19; i++) clen[i] = 0;
        for (i = 0; i < hclen; i++) clen[CLEN_ORDER[i]] = inf.bits(3);
        var clTree = huffman(clen, 19);
        var lengths = [], n = 0;
        while (n < hlit + hdist) {
            var sym = inf.symbol(clTree);
            if (sym < 16) { lengths[n++] = sym; continue; }
            var rep, val = 0;
            if (sym === 16) {
                if (!n) throw new Error('zip: repeat with no previous length');
                val = lengths[n - 1];
                rep = 3 + inf.bits(2);
            } else if (sym === 17) {
                rep = 3 + inf.bits(3);
            } else {
                rep = 11 + inf.bits(7);
            }
            while (rep-- > 0) lengths[n++] = val;
        }
        return {
            lit:  huffman(lengths.slice(0, hlit), hlit),
            dist: huffman(lengths.slice(hlit, hlit + hdist), hdist)
        };
    }

    /* Growable byte sink: subtitle files are a few KB, a pack a few MB. */
    function Out() { this.b = new Uint8Array(4096); this.n = 0; }
    Out.prototype.push = function (byte) {
        if (this.n === this.b.length) {
            var bigger = new Uint8Array(this.b.length * 2);
            bigger.set(this.b);
            this.b = bigger;
        }
        this.b[this.n++] = byte;
    };
    Out.prototype.copy = function (dist, len) {
        var from = this.n - dist;
        if (from < 0) throw new Error('zip: distance past the start');
        for (var i = 0; i < len; i++) this.push(this.b[from + i]);
    };
    Out.prototype.bytes = function () { return this.b.subarray(0, this.n); };

    /* The bytes of one deflate stream (no zlib header, no checksum). */
    function inflateRaw(data) {
        fixedTables();
        var inf = new Inflater(data), out = new Out(), last = 0;
        while (!last) {
            last = inf.bits(1);
            var type = inf.bits(2);
            if (type === 0) {
                inf.align();
                var len = data[inf.pos] | (data[inf.pos + 1] << 8);
                inf.pos += 4;
                for (var i = 0; i < len; i++) out.push(data[inf.pos++]);
            } else if (type === 1 || type === 2) {
                var lit, dist;
                if (type === 1) { lit = FIXED_LIT; dist = FIXED_DIST; }
                else { var t = dynamicTables(inf); lit = t.lit; dist = t.dist; }
                for (;;) {
                    var sym = inf.symbol(lit);
                    if (sym < 256) { out.push(sym); continue; }
                    if (sym === 256) break;
                    sym -= 257;
                    if (sym >= 29) throw new Error('zip: bad length code');
                    var length = LEN_BASE[sym] + inf.bits(LEN_EXTRA[sym]);
                    var dsym = inf.symbol(dist);
                    if (dsym >= 30) throw new Error('zip: bad distance code');
                    out.copy(DIST_BASE[dsym] + inf.bits(DIST_EXTRA[dsym]), length);
                }
            } else {
                throw new Error('zip: reserved block type');
            }
        }
        return out.bytes();
    }

    /* ── ZIP container ────────────────────────────────────────────────── */

    function u16(b, o) { return b[o] | (b[o + 1] << 8); }
    function u32(b, o) { return (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16)) + b[o + 3] * 16777216; }

    function findEocd(b) {
        var stop = Math.max(0, b.length - 66000);
        for (var i = b.length - 22; i >= stop; i--)
            if (b[i] === 0x50 && b[i + 1] === 0x4b && b[i + 2] === 0x05 && b[i + 3] === 0x06) return i;
        return -1;
    }

    function nameOf(b, start, len) {
        var s = '';
        for (var i = 0; i < len; i++) {
            var c = b[start + i];
            if (c < 0x80) { s += String.fromCharCode(c); continue; }
            // A UTF-8 continuation: decode the whole run properly.
            var bytes = [];
            while (i < len && b[start + i] >= 0x80) bytes.push(b[start + i++]);
            i--;
            try { s += decodeURIComponent(bytes.map(function (x) { return '%' + (x < 16 ? '0' : '') + x.toString(16); }).join('')); }
            catch (e) { s += '?'; }
        }
        return s;
    }

    /* entries: [{ name, data (Uint8Array), size }], directories left out. */
    function read(bytes) {
        var b = bytes;
        if (!b || b.length < 22) throw new Error('zip: not a zip');
        var eocd = findEocd(b);
        if (eocd < 0) throw new Error('zip: no directory (truncated, or not a zip)');
        var count = u16(b, eocd + 10), start = u32(b, eocd + 16);
        if (start === 0xffffffff || count === 0xffff)
            throw new Error('zip: zip64 archives are not supported');
        var out = [], p = start;
        for (var i = 0; i < count; i++) {
            if (u32(b, p) !== 0x02014b50) throw new Error('zip: bad directory entry');
            var method   = u16(b, p + 10);
            var compSize = u32(b, p + 20);
            var nameLen  = u16(b, p + 28);
            var extraLen = u16(b, p + 30);
            var comment  = u16(b, p + 32);
            var localOff = u32(b, p + 42);
            var name = nameOf(b, p + 46, nameLen);
            p += 46 + nameLen + extraLen + comment;
            if (name.charAt(name.length - 1) === '/') continue;   // a folder
            if (method !== 0 && method !== 8)
                throw new Error('zip: ' + name + ' is compressed with method ' + method +
                                ', which this reader does not support');
            if (u32(b, localOff) !== 0x04034b50) throw new Error('zip: bad local header for ' + name);
            var dataStart = localOff + 30 + u16(b, localOff + 26) + u16(b, localOff + 28);
            var raw = b.subarray(dataStart, dataStart + compSize);
            var data = method === 0 ? raw : inflateRaw(raw);
            out.push({ name: name, data: data, size: data.length });
        }
        return out;
    }

    /* The one subtitle file a pack holds, preferring what the player paints
     * best: .srt, then .vtt, then .ass/.ssa, then a .txt.  `want` optionally
     * narrows to files whose name carries an episode marker (S01E02 / 1x02)
     * or a release word — the caller passes its own test.  null when the
     * archive has nothing that looks like a subtitle. */
    var EXT_RANK = { srt: 0, vtt: 1, ass: 2, ssa: 3, smi: 4, sami: 4, txt: 5 };
    function pickSubtitle(entries, want) {
        var best = null, bestRank = 99;
        (entries || []).forEach(function (e) {
            var dot = e.name.lastIndexOf('.');
            if (dot < 0) return;
            var ext = e.name.slice(dot + 1).toLowerCase();
            if (!(ext in EXT_RANK)) return;
            if (want && !want(e.name)) return;
            if (EXT_RANK[ext] < bestRank) { best = e; bestRank = EXT_RANK[ext]; }
        });
        return best;
    }

    return { read: read, inflateRaw: inflateRaw, pickSubtitle: pickSubtitle };
})();

// Ignored by the Tizen/browser build; lets Node tests drive the module.
if (typeof module !== 'undefined' && module.exports) module.exports = ZipRead;
