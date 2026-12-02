'use strict';

var assert = require('assert');
var test   = require('node:test');
var SubSearch = require('../../tizen-app/js/sub-search.js');
var en = require('../../tizen-app/i18n/en.json');

/* The pack warning the screen shows above the results (1.0.8). It is data
 * here and words in app.js, so the wording can be checked without a screen. */

test('a normal list asks for no warning', function () {
    var q = SubSearch.parse('Show.Name.S01E01.1080p.WEB-DL.mkv');
    assert.strictEqual(SubSearch.alertFor([], q), null);
    assert.strictEqual(SubSearch.alertFor(['subdl:none', 'subsource:nokey'], q), null);
    assert.strictEqual(SubSearch.alertFor(null, q), null);
});

test('a pack with no file for this episode asks for one, naming the episode', function () {
    var q = SubSearch.parse('Show.Name.S01E01.1080p.WEB-DL.mkv');
    var a = SubSearch.alertFor(['pack:noepisode'], q);
    assert.deepStrictEqual(a, {
        titleKey: 'subs.nothingApplied',
        bodyKey:  'subs.packNoEpisodeHint',
        label:    'S01E01'
    });
});

test('the warning names the episode that was playing, not a fixed one', function () {
    var q = SubSearch.parse('Show.Name.S02E05.720p.HDTV.mkv');
    assert.strictEqual(SubSearch.alertFor(['pack:noepisode'], q).label, 'S02E05');
});

test('both warning texts exist in English and read plainly', function () {
    assert.strictEqual(en['subs.nothingApplied'], 'Nothing was applied');
    assert.ok(en['subs.packNoEpisodeHint'].indexOf('{0}') > -1);
    assert.ok(/no file for \{0\}/.test(en['subs.packNoEpisodeHint']));
});
