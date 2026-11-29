/* sub-store.js: the saved subtitle, its file name, and which video it is
 * for.  Tizen and localStorage are faked here; the real write is checked on
 * the TV. */

'use strict';

var test   = require('node:test');
var assert = require('assert');

global.UsbPaths = require('../../tizen-app/js/usb-paths.js');
var SubStore = require('../../tizen-app/js/sub-store.js');

function fakeLocalStorage() {
    var data = {};
    return {
        getItem: function (k) { return k in data ? data[k] : null; },
        setItem: function (k, v) { data[k] = String(v); },
        removeItem: function (k) { delete data[k]; },
        _data: data
    };
}

/* Just enough of the Tizen filesystem: one root, folders, text files. */
function fakeTizen() {
    var files = {};      // 'root/dir/name' → text
    function fileObj(path, name) {
        return {
            name: name,
            fullPath: path,
            toURI: function () { return 'file://' + path; },
            openStream: function (mode, ok) {
                var buf = '';
                ok({
                    write: function (t) { buf += t; },
                    close: function () { files[path] = buf; }
                }, function () {}, 'UTF-8');
            }
        };
    }
    function dirObj(path) {
        return {
            fullPath: path,
            fileExists: function (n) { return (path + '/' + n) in files; },
            deleteFile: function (p) { delete files[p]; },
            createFile: function (n) { return fileObj(path + '/' + n, n); },
            resolve: function (n) {
                if (n === 'megatron-subs') return dirObj(path + '/megatron-subs');
                throw new Error('not found: ' + n);
            },
            createDirectory: function (n) { return dirObj(path + '/' + n); }
        };
    }
    var roots = { 'wgt-private': '/opt/usr/apps/pkg/data', 'wgt-private-tmp': '/opt/usr/apps/pkg/tmp' };
    return {
        _files: files,
        filesystem: {
            resolve: function (rootName, ok, fail, mode) {
                if (!(rootName in roots)) { fail(new Error('no root ' + rootName)); return; }
                ok(dirObj(roots[rootName]));
            }
        }
    };
}

test('the file name is stable per video and differs between videos', function () {
    var a1 = SubStore.fileNameFor('file:///opt/media/USBDriveA1/Shows/Show.S01E02.mkv');
    var a2 = SubStore.fileNameFor('file:///opt/media/USBDriveB1/Shows/Show.S01E02.mkv');
    var b  = SubStore.fileNameFor('file:///opt/media/USBDriveA1/Shows/Show.S01E03.mkv');
    // The same stick in another port is the same video (usb-paths.js).
    assert.strictEqual(a1, a2);
    assert.notStrictEqual(a1, b);
    assert.ok(/^[0-9a-f]{8}-\d+\.srt$/.test(a1), a1);
});

test('a saved subtitle is found again by its video, and can be forgotten', function (t, done) {
    global.localStorage = fakeLocalStorage();
    global.tizen = fakeTizen();
    var uri = 'file:///opt/media/USBDriveA1/Films/Film.2019.mkv';
    SubStore.save(uri, '1\n00:00:01,000 --> 00:00:02,000\nhello\n',
        { name: 'Film.2019.ar.srt', lang: 'ar', provider: 'subdl' }, function (err, entry) {
            assert.ifError(err);
            assert.strictEqual(entry.lang, 'ar');
            assert.ok(entry.fullPath.indexOf('/opt/usr/apps/pkg/data/megatron-subs/') === 0, entry.fullPath);
            assert.ok(global.tizen._files[entry.fullPath].indexOf('hello') > 0, 'the file was written');

            // Read back through a different mount name, as a re-plugged stick.
            var again = SubStore.find('file:///opt/media/USBDriveB1/Films/Film.2019.mkv');
            assert.ok(again && again.fullPath === entry.fullPath);
            assert.strictEqual(SubStore.count(), 1);

            SubStore.forget(uri);
            assert.strictEqual(SubStore.find(uri), null);
            assert.strictEqual(SubStore.count(), 0);
            done();
        });
});

test('a TV that refuses the persistent root falls back to the temporary one', function (t, done) {
    global.localStorage = fakeLocalStorage();
    var fake = fakeTizen();
    var realResolve = fake.filesystem.resolve;
    fake.filesystem.resolve = function (rootName, ok, fail, mode) {
        if (rootName === 'wgt-private') { fail(new Error('read-only')); return; }
        realResolve(rootName, ok, fail, mode);
    };
    global.tizen = fake;
    SubStore.save('file:///opt/media/USBDriveA1/a.mkv', 'x', { name: 'a.srt', lang: 'ar' }, function (err, entry) {
        assert.ifError(err);
        assert.ok(entry.fullPath.indexOf('/opt/usr/apps/pkg/tmp/') === 0, entry.fullPath);
        done();
    });
});
