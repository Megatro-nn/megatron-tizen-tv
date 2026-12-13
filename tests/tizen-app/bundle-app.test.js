'use strict';

var assert = require('assert');
var test   = require('node:test');
var fs     = require('fs');
var os     = require('os');
var path   = require('path');
var vm     = require('vm');
var cp     = require('child_process');

var bundler = require('../../scripts/bundle-app.js');
var APP = path.join(__dirname, '../../tizen-app');

test('stripJsComments keeps strings and regexes, drops comments', function () {
    var src = 'var r = /a\\/\\/b[\\/]/g; var s = "/*no*/"; var u = x / y; // gone\n' +
              '/* multi\nline */ return /re/.test(s);';
    var out = bundler.stripJsComments(src);
    assert.ok(out.indexOf('/a\\/\\/b[\\/]/g') >= 0);
    assert.ok(out.indexOf('"/*no*/"') >= 0);
    assert.ok(out.indexOf('gone') < 0 && out.indexOf('multi') < 0);
    assert.ok(out.indexOf('x / y') >= 0);
    new vm.Script('function f() { ' + out + ' }');
});

test('minifyCss keeps calc() spacing and string contents', function () {
    var out = bundler.minifyCss('a > b { width: calc(100% - 16px); content: " x  y "; } /* c */');
    assert.equal(out, 'a>b{width:calc(100% - 16px);content:" x  y ";}\n');
});

test('bundle-app packages one script, boot.js separate, order preserved', function () {
    var stage = fs.mkdtempSync(path.join(os.tmpdir(), 'megatron-bundle-'));
    fs.cpSync(path.join(APP, 'index.html'), path.join(stage, 'index.html'));
    fs.cpSync(path.join(APP, 'css'), path.join(stage, 'css'), { recursive: true });
    fs.cpSync(path.join(APP, 'js'), path.join(stage, 'js'), { recursive: true });
    cp.execFileSync(process.execPath,
        [path.join(__dirname, '../../scripts/bundle-app.js'), stage], { encoding: 'utf8' });

    var jsFiles = fs.readdirSync(path.join(stage, 'js')).sort();
    assert.deepEqual(jsFiles, ['app.bundle.min.js', 'boot.js']);
    var index = fs.readFileSync(path.join(stage, 'index.html'), 'utf8');
    assert.equal((index.match(/<script src=/g) || []).length, 2);
    assert.ok(index.indexOf('js/boot.js') < index.indexOf('js/app.bundle.min.js'));

    var bundle = fs.readFileSync(path.join(stage, 'js/app.bundle.min.js'), 'utf8');
    new vm.Script(bundle);   /* parses as one script */
    /* debug.js is first in index.html, app.js last: both globals present,
     * in that order. */
    assert.ok(bundle.indexOf('var Debug') >= 0);
    assert.ok(bundle.indexOf('var Debug') < bundle.lastIndexOf('APP_VERSION'));
    var original = fs.readdirSync(path.join(APP, 'js'))
        .filter(function (f) { return f !== 'boot.js'; })
        .reduce(function (sum, f) { return sum + fs.statSync(path.join(APP, 'js', f)).size; }, 0);
    assert.ok(bundle.length < original, 'bundle smaller than the sum of its files');
    fs.rmSync(stage, { recursive: true, force: true });
});
