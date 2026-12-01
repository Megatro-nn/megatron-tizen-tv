/* Back in a USB folder has to land on the folder above, not on the storage
 * list (Ahmed, 1.0.5, from his TV).
 *
 * The app asked the TV for the folder's parent.  On his firmware the File
 * objects carry a null .parent, so every Back from a subfolder fell through to
 * openBrowserAtRoot() — Movies > a film > Back went all the way out.
 *
 * Two halves are tested here: the pure path helper that cuts the parent out of
 * the folder's own path, and the order browseUp() falls back in.
 */
'use strict';

var assert = require('assert');
var test   = require('node:test');
var fs     = require('fs');
var path   = require('path');

var Browser = require(path.join(__dirname, '../../tizen-app/js/browser.js'));
var SRC = fs.readFileSync(path.join(__dirname, '../../tizen-app/js/app.js'), 'utf8');

test('the parent of a nested folder', function () {
    assert.strictEqual(Browser.parentPath('/opt/media/USBDrive0/Movies/Film'), '/opt/media/USBDrive0/Movies');
});

test('the parent of a folder one level under the drive', function () {
    assert.strictEqual(Browser.parentPath('/opt/media/USBDrive0/Movies'), '/opt/media/USBDrive0');
});

test('a trailing slash does not change the answer', function () {
    assert.strictEqual(Browser.parentPath('/opt/media/USBDrive0/Movies/'), '/opt/media/USBDrive0');
});

test('a top-level path has no parent above it', function () {
    assert.strictEqual(Browser.parentPath('/opt'), '/');
    assert.strictEqual(Browser.parentPath('/'), '');
    assert.strictEqual(Browser.parentPath(''), '');
    assert.strictEqual(Browser.parentPath(null), '');
});

test('browseUp asks the TV for the parent first', function () {
    var body = SRC.slice(SRC.indexOf('function browseUp'), SRC.indexOf('function openRecent'));
    var parentOf = body.indexOf('Browser.parentOf(');
    var helper = body.indexOf('Browser.parentPath(');
    assert.ok(parentOf > 0, 'browseUp no longer uses the TV parent');
    assert.ok(helper > parentOf, 'the path fallback must come after the TV parent');
});

test('browseUp opens the folder above instead of the storage list', function () {
    var body = SRC.slice(SRC.indexOf('function browseUp'), SRC.indexOf('function openRecent'));
    var helper = body.indexOf('Browser.parentPath(');
    var resolve = body.indexOf('tizen.filesystem.resolve(');
    var list = body.indexOf('listInto(up');
    var root = body.lastIndexOf('openBrowserAtRoot(');
    assert.ok(helper > 0, 'no path fallback in browseUp');
    assert.ok(resolve > helper, 'the parent path is never resolved to a folder');
    assert.ok(list > resolve, 'the parent folder is never listed');
    assert.ok(root > list, 'the storage list must be the last resort, not the first');
});

test('browseUp stops at the folder it came in on', function () {
    /* 1.0.6 test 4: the USB drive's own parent is the TV's media folder, so
     * Back from the drive root showed /opt/usr/media and its USBDriveA1
     * mount point as if they were folders of the drive.  The root check has
     * to come before the TV parent is trusted. */
    var body = SRC.slice(SRC.indexOf('function browseUp'), SRC.indexOf('function openRecent'));
    var rootCheck = body.indexOf('=== rootPath');
    var parentOf  = body.indexOf('Browser.parentOf(');
    assert.ok(rootCheck > 0, 'browseUp no longer compares the folder with the root it came in on');
    assert.ok(parentOf > rootCheck, 'the root check must run before the TV parent is used');
    var guard = body.indexOf('.length < rootPath.length');
    assert.ok(guard > parentOf, 'a parent above the root must not be trusted');
});
