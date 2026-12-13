'use strict';

var assert = require('assert');
var test   = require('node:test');
var FileTypes = require('../../tizen-app/js/filetypes.js');

/* A folder listing the way the browsers hand it over: names, dirs flagged. */
function entries(names) {
    return names.map(function (n) {
        return { name: n, isDir: /\/$/.test(n) };
    });
}
function hiddenNames(list, paired) {
    var comp = FileTypes.companions(list, paired);
    return comp.hidden.map(function (i) { return list[i].name; }).sort();
}
function thumbName(list, video, paired) {
    var comp = FileTypes.companions(list, paired);
    var vi = list.findIndex(function (e) { return e.name === video; });
    var ti = comp.thumbFor[vi];
    return ti === undefined ? null : list[ti].name;
}

test('exact-name picture and subtitle hide, picture is the thumbnail', function () {
    var list = entries(['S01E01.mkv', 'S01E01.jpg', 'S01E01.srt', 'S01E02.mkv']);
    assert.deepStrictEqual(hiddenNames(list), ['S01E01.jpg', 'S01E01.srt']);
    assert.strictEqual(thumbName(list, 'S01E01.mkv'), 'S01E01.jpg');
    assert.strictEqual(thumbName(list, 'S01E02.mkv'), null);
});

test('-thumb beats exact, exact beats -poster, -poster beats -fanart', function () {
    var list = entries(['Ep.mkv', 'Ep-fanart.jpg', 'Ep-poster.jpg', 'Ep.jpg', 'Ep-thumb.jpg']);
    assert.strictEqual(thumbName(list, 'Ep.mkv'), 'Ep-thumb.jpg');
    // Every matched picture hides, not just the one drawn.
    assert.deepStrictEqual(hiddenNames(list),
        ['Ep-fanart.jpg', 'Ep-poster.jpg', 'Ep-thumb.jpg', 'Ep.jpg']);
    var noThumb = entries(['Ep.mkv', 'Ep-fanart.jpg', 'Ep-poster.jpg', 'Ep.jpg']);
    assert.strictEqual(thumbName(noThumb, 'Ep.mkv'), 'Ep.jpg');
    var posterOnly = entries(['Ep.mkv', 'Ep-fanart.jpg', 'Ep-poster.jpg']);
    assert.strictEqual(thumbName(posterOnly, 'Ep.mkv'), 'Ep-poster.jpg');
    var comp = FileTypes.companions(posterOnly);
    assert.strictEqual(comp.thumbKind[0], 'poster');
});

test('suffix separators and case do not matter', function () {
    var list = entries(['Show.S01E01.MKV', 'show.s01e01-thumb.JPG', 'SHOW.S01E01.EN.SRT']);
    assert.deepStrictEqual(hiddenNames(list),
        ['SHOW.S01E01.EN.SRT', 'show.s01e01-thumb.JPG']);
    assert.strictEqual(thumbName(list, 'Show.S01E01.MKV'), 'show.s01e01-thumb.JPG');
    var under = entries(['Ep.mkv', 'Ep_poster.png']);
    assert.strictEqual(thumbName(under, 'Ep.mkv'), 'Ep_poster.png');
});

test('language-tag subtitles hide; unpaired ones stay', function () {
    var list = entries(['Film.mkv', 'Film.en.srt', 'Film.ar.ass', 'Film.forced.en.srt',
                        'Other.en.srt', 'readme.txt', 'notes.srt']);
    assert.deepStrictEqual(hiddenNames(list),
        ['Film.ar.ass', 'Film.en.srt', 'Film.forced.en.srt']);
});

test('unmatched pictures stay visible; clearart/logo/banner never match', function () {
    var list = entries(['Ep.mkv', 'holiday.jpg', 'Ep-clearart.png', 'Ep-logo.png',
                        'Ep-banner.jpg', 'Ep-disc.png', 'poster.jpg', 'cover.jpg']);
    assert.deepStrictEqual(hiddenNames(list), []);
    assert.strictEqual(thumbName(list, 'Ep.mkv'), null);
});

test('a picture matched to one of several videos hides once, thumbs that one', function () {
    var list = entries(['S01E01.mkv', 'S01E02.mkv', 'S01E03.mkv', 'S01E02.jpg']);
    assert.deepStrictEqual(hiddenNames(list), ['S01E02.jpg']);
    assert.strictEqual(thumbName(list, 'S01E01.mkv'), null);
    assert.strictEqual(thumbName(list, 'S01E02.mkv'), 'S01E02.jpg');
    assert.strictEqual(thumbName(list, 'S01E03.mkv'), null);
});

test('same stem in two video formats: both get the thumbnail', function () {
    var list = entries(['Film.mkv', 'Film.mp4', 'Film.jpg']);
    assert.strictEqual(thumbName(list, 'Film.mkv'), 'Film.jpg');
    assert.strictEqual(thumbName(list, 'Film.mp4'), 'Film.jpg');
    assert.deepStrictEqual(hiddenNames(list), ['Film.jpg']);
});

test('paired subtitles hide by the pairing, loose included, Subs folder excluded', function () {
    var list = entries(['Film.mkv', 'English.srt', 'Random.srt']);
    // SubMatch offered English.srt loosely for the single video; Random.srt
    // was not offered, and Subs/Arabic.srt was never in this listing.
    var paired = [{ name: 'English.srt', loose: true },
                  { name: 'Arabic.srt', dir: 'Subs' },
                  { name: 'Random.srt', dir: 'Subs', video: 'Film.mkv' }];
    assert.deepStrictEqual(hiddenNames(list, paired), ['English.srt']);
});

test('pairing hung on the entries is used when no list is passed (USB)', function () {
    var list = entries(['Film.mkv', 'English.srt']);
    list[0].subtitles = [{ name: 'English.srt', loose: true }];
    assert.deepStrictEqual(hiddenNames(list), ['English.srt']);
});

test('audio companions work the same; album cover names do not match', function () {
    var list = entries(['01 Song.mp3', '01 Song.jpg', 'cover.jpg', '02 Song.mp3']);
    assert.deepStrictEqual(hiddenNames(list), ['01 Song.jpg']);
    assert.strictEqual(thumbName(list, '01 Song.mp3'), '01 Song.jpg');
});

test('DLNA titles without extensions match by title and supplied kind', function () {
    var list = [
        { name: 'S01E01', isDir: false, kind: 'video' },
        { name: 'S01E01-thumb', isDir: false, kind: 'image' },
        { name: 'S01E02', isDir: false, kind: 'video' },
        { name: 'Holiday', isDir: false, kind: 'image' }
    ];
    assert.deepStrictEqual(hiddenNames(list), ['S01E01-thumb']);
    assert.strictEqual(thumbName(list, 'S01E01'), 'S01E01-thumb');
});

test('applyCompanions marks entries for the listing filter and rows', function () {
    var list = entries(['Ep.mkv', 'Ep.jpg', 'photo.jpg']);
    FileTypes.applyCompanions(list);
    assert.strictEqual(list[0]._isCompanion, false);
    assert.strictEqual(list[0]._companionThumb, list[1]);
    assert.strictEqual(list[0]._companionThumbKind, 'exact');
    assert.strictEqual(list[1]._isCompanion, true);
    assert.strictEqual(list[2]._isCompanion, false);
    assert.strictEqual(list[2]._companionThumb, null);
});
