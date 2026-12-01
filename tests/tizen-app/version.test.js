'use strict';

var assert = require('assert');
var test   = require('node:test');
var fs     = require('fs');
var path   = require('path');

var ROOT = path.join(__dirname, '../../tizen-app');

/* About shows the version the TV reports.  If the TV never hands it over, the
 * fallback in app.js shows instead, so the two must agree with config.xml —
 * otherwise About quietly advertises the wrong release. */
test('the About version fallback matches config.xml', function () {
    var xml = fs.readFileSync(path.join(ROOT, 'config.xml'), 'utf8');
    var m = /<widget[^>]*\sversion="([^"]+)"/.exec(xml.replace(/\r/g, ''));
    assert.ok(m, 'config.xml has a widget version');
    var app = fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8');
    var f = /var APP_VERSION = '([^']+)';/.exec(app);
    assert.ok(f, 'app.js declares APP_VERSION');
    assert.strictEqual(f[1], m[1]);
});

test('About reads the version from the TV first, then the fallback', function () {
    var app = fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8');
    assert.ok(/TvInfo\.getAppVersion\(\)[\s\S]{0,200}?v \|\| APP_VERSION/.test(app));
});
