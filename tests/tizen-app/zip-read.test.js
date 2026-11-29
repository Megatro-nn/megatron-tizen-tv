/* zip-read.js: the inflater and the container reader.
 *
 * Fixtures are built here with Node's zlib, which is the reference
 * implementation of the same format, so a pass means the bytes really came
 * back out unchanged — not that the reader agrees with itself. */

'use strict';

var test   = require('node:test');
var assert = require('assert');
var zlib   = require('zlib');
var ZipRead = require('../../tizen-app/js/zip-read.js');

function buf(str) { return Buffer.from(str, 'utf8'); }

/* A ZIP holding `files` = [{ name, data: Buffer, deflate: bool }]. */
function makeZip(files) {
    var parts = [], central = [], offset = 0;
    files.forEach(function (f) {
        var raw = f.data;
        var body = f.deflate ? zlib.deflateRawSync(raw) : raw;
        var name = buf(f.name);
        var local = Buffer.alloc(30);
        local.writeUInt32LE(0x04034b50, 0);
        local.writeUInt16LE(20, 4);
        local.writeUInt16LE(0x0800, 6);              // UTF-8 names
        local.writeUInt16LE(f.deflate ? 8 : 0, 8);
        local.writeUInt32LE(body.length, 18);
        local.writeUInt32LE(raw.length, 22);
        local.writeUInt16LE(name.length, 26);
        parts.push(local, name, body);

        var cd = Buffer.alloc(46);
        cd.writeUInt32LE(0x02014b50, 0);
        cd.writeUInt16LE(20, 4);
        cd.writeUInt16LE(20, 6);
        cd.writeUInt16LE(0x0800, 8);
        cd.writeUInt16LE(f.deflate ? 8 : 0, 10);
        cd.writeUInt32LE(body.length, 20);
        cd.writeUInt32LE(raw.length, 24);
        cd.writeUInt16LE(name.length, 28);
        cd.writeUInt32LE(offset, 42);
        central.push(cd, name);
        offset += local.length + name.length + body.length;
    });
    var cdBuf = Buffer.concat(central);
    var end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50, 0);
    end.writeUInt16LE(files.length, 8);
    end.writeUInt16LE(files.length, 10);
    end.writeUInt32LE(cdBuf.length, 12);
    end.writeUInt32LE(offset, 16);
    return Buffer.concat(parts.concat([cdBuf, end]));
}

test('inflateRaw gives back exactly what zlib deflated', function () {
    var samples = [
        '1\r\n00:00:01,000 --> 00:00:03,000\r\nHello\r\n\r\n',
        new Array(400).join('the same line over and over. '),
        // Bytes above 0x7f, so a sign-extension bug shows up.
        Buffer.from(Array.from({ length: 3000 }, function (_, i) { return (i * 37) & 0xff; })),
        Buffer.alloc(0)
    ];
    samples.forEach(function (s) {
        var raw = Buffer.isBuffer(s) ? s : buf(s);
        [1, 6, 9].forEach(function (level) {
            var packed = zlib.deflateRawSync(raw, { level: level });
            var got = Buffer.from(ZipRead.inflateRaw(packed));
            assert.deepStrictEqual(got, raw, 'level ' + level + ', ' + raw.length + ' bytes');
        });
    });
});

test('a stored entry and a deflated entry both come back whole', function () {
    var srt = '1\n00:00:01,000 --> 00:00:02,000\nمرحبا\n';
    var zip = makeZip([
        { name: 'readme.txt', data: buf('nothing to see'), deflate: false },
        { name: 'Film.ar.srt', data: buf(srt), deflate: true }
    ]);
    var entries = ZipRead.read(zip);
    assert.deepStrictEqual(entries.map(function (e) { return e.name; }), ['readme.txt', 'Film.ar.srt']);
    assert.strictEqual(Buffer.from(entries[1].data).toString('utf8'), srt);
});

test('a folder entry is skipped, not returned as a file', function () {
    var zip = makeZip([
        { name: 'Subs/', data: buf(''), deflate: false },
        { name: 'Subs/a.srt', data: buf('x'), deflate: false }
    ]);
    assert.deepStrictEqual(ZipRead.read(zip).map(function (e) { return e.name; }), ['Subs/a.srt']);
});

test('pickSubtitle prefers srt over ass over txt, and can be narrowed', function () {
    var entries = [
        { name: 'Show.S01E02.ar.ass' },
        { name: 'Show.S01E02.ar.txt' },
        { name: 'Show.S01E02.ar.srt' }
    ];
    assert.strictEqual(ZipRead.pickSubtitle(entries).name, 'Show.S01E02.ar.srt');
    assert.strictEqual(ZipRead.pickSubtitle(entries, function (n) { return /e02/i.test(n); }).name,
                       'Show.S01E02.ar.srt');
    assert.strictEqual(ZipRead.pickSubtitle(entries, function (n) { return /e09/i.test(n); }), null);
    assert.strictEqual(ZipRead.pickSubtitle([{ name: 'cover.jpg' }]), null);
});

test('a broken or foreign file fails with a plain error', function () {
    assert.throws(function () { ZipRead.read(Buffer.from('not a zip at all, just text')); }, /zip:/);
    var zip = makeZip([{ name: 'a.srt', data: buf('x'), deflate: true }]);
    assert.throws(function () { ZipRead.read(zip.subarray(0, zip.length - 30)); }, /zip:/);
});
