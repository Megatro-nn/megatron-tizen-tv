/* The name sent to SubDL and SubSource, pinned against real file names.
 *
 * 1.0.5 made the cleaning automatic (tags, year, quality, codec, audio tags,
 * release group), which is right, but a parser with no fixtures drifts: a fix
 * for one name quietly breaks another.  Muse's 1.0.5 review attacked it with
 * 30 names and found real misfires; the table below is that attack, kept.
 *
 * Two kinds of row:
 *   - plain:    the answer is what it should be, and it must not regress.
 *   - bad:      a KNOWN-BAD answer, pinned on purpose.  The comment says what
 *               is wrong.  When one of these is fixed, this row changes with
 *               the code, and the test tells you it did.
 *
 * `parse()` is pure and exported, so this needs no TV.
 */
'use strict';

var assert = require('assert');
var test   = require('node:test');
var path   = require('path');

var SubSearch = require(path.join(__dirname, '../../tizen-app/js/sub-search.js'));

var CASES = [
    // ── Standard names: these work and must keep working ─────────────
    {
        name: '[EgyBest] Harry.Potter.and.the.Sorcerers.Stone.2001.1080p.BluRay.x264.DTS-X.7.1-GROUP.mp4',
        want: { title: 'Harry Potter and the Sorcerers Stone', year: 2001, season: 0, episode: 0 }
    },
    {
        name: 'Spider-Man.2002.1080p.BluRay.x264-GROUP.mkv',
        want: { title: 'Spider Man', year: 2002, season: 0, episode: 0 }
    },
    {
        name: 'Spider-Man.No.Way.Home.2021.1080p.WEB-DL.x265-GROUP.mkv',
        want: { title: 'Spider Man No Way Home', year: 2021, season: 0, episode: 0 }
    },
    {
        name: 'The.Matrix.1999.2160p.UHD.BluRay.x265.DDP5.1-TERMiNAL.mkv',
        want: { title: 'The Matrix', year: 1999, season: 0, episode: 0 }
    },
    {
        name: 'Breaking.Bad.S03E07.1080p.BluRay.x264-GRP.mkv',
        want: { title: 'Breaking Bad', year: 0, season: 3, episode: 7 }
    },
    {
        name: 'The.Office.US.S02E01.720p.WEB.h264.mkv',
        want: { title: 'The Office US', year: 0, season: 2, episode: 1 }
    },
    {
        name: 'فيلم.الرسالة.1976.1080p.WEB-DL.mkv',
        want: { title: 'فيلم الرسالة', year: 1976, season: 0, episode: 0 }
    },

    // ── KNOWN-BAD: pinned, not approved ─────────────────────────────
    // Year-titled films invert: the first 4-digit number wins as "the year",
    // so 1917 becomes the year and 2019 becomes the title.  Fixing it needs a
    // rule that prefers a year that is not itself the whole title.
    {
        name: '1917.2019.1080p.BluRay.x264-GRP.mp4',
        want: { title: '2019', year: 1917, season: 0, episode: 0 },
        bad: 'title is a year: the film name becomes the year and the year the title'
    },
    {
        name: '2001.A.Space.Odyssey.1968.1080p.BluRay.x264-GRP.mkv',
        want: { title: 'A Space Odyssey 1968', year: 2001, season: 0, episode: 0 },
        bad: 'year in the title: "2001" is taken as the year and the real year stays in the title'
    },
    {
        name: 'Blade.Runner.2049.2017.1080p.BluRay.x265-TERMiNAL.mkv',
        want: { title: 'Blade Runner 2017', year: 2049, season: 0, episode: 0 },
        bad: 'year in the title: 2049 is taken as the year, 2017 stays in the title'
    },
    // H.264 defeats dropGroup: "264" and "H" are not junk words, so the codec
    // and the release group stay in the title and SubSource's closest-row
    // score falls under its gate.
    {
        name: 'Spider-Man.No.Way.Home.2021.1080p.WEB.H.264-FGT.mkv',
        want: { title: 'Spider Man No Way Home H 264 FGT', year: 2021, season: 0, episode: 0 },
        bad: 'H.264-GROUP leaks into the title'
    },
    // A single leading digit that is part of the title is eaten by the
    // "1-7" junk alternative.
    {
        name: '3.Idiots.2009.1080p.BluRay.x264-GRP.mkv',
        want: { title: 'Idiots', year: 2009, season: 0, episode: 0 },
        bad: 'leading "3" is part of the title (3 Idiots)'
    },
    {
        name: '7.Pounds.2008.1080p.BluRay.x264.mkv',
        want: { title: 'Pounds', year: 2008, season: 0, episode: 0 },
        bad: 'leading "7" is part of the title (7 Pounds)'
    },
    {
        name: 'John.Wick.Chapter.4.2023.1080p.WEB-DL.mkv',
        want: { title: 'John Wick Chapter', year: 2023, season: 0, episode: 0 },
        bad: 'trailing chapter number 4 is eaten'
    },
    // A group-first name keeps the group: only listed site words come off the
    // ends of the title.
    {
        name: 'FLUX.Film.2020.1080p.WEB-DL.mkv',
        want: { title: 'FLUX Film', year: 2020, season: 0, episode: 0 },
        bad: 'release group at the front stays in the title'
    },
    {
        name: 'Amadeus.1984.DC.1080p.BluRay.mkv',
        want: { title: 'Amadeus DC', year: 1984, season: 0, episode: 0 },
        bad: '"DC" (director\'s cut) stays in the title'
    }
];

CASES.forEach(function (c) {
    var label = (c.bad ? 'known-bad: ' + c.bad : 'cleans') + ' — ' + c.name;
    test(label, function () {
        var got = SubSearch.parse(c.name);
        assert.deepStrictEqual(
            { title: got.title, year: got.year, season: got.season, episode: got.episode },
            c.want);
    });
});

/* The two that already work and would be the first casualties of a careless
 * fix: a title with a dash inside it, and a 4-digit title that is not a year
 * for the film being searched. */
test('a dash inside a title survives', function () {
    var got = SubSearch.parse('Spider-Man.2002.1080p.BluRay.x264-GROUP.mkv');
    assert.strictEqual(got.title, 'Spider Man');
    assert.strictEqual(got.year, 2002);
});

test('8 Mile keeps its number', function () {
    var got = SubSearch.parse('8.Mile.2002.1080p.BluRay.mkv');
    assert.strictEqual(got.title, '8 Mile');
});

test('the extension never reaches the title', function () {
    var got = SubSearch.parse('The.Matrix.1999.1080p.BluRay.x264-GROUP.mkv');
    assert.ok(got.title.indexOf('mkv') < 0, 'the extension is in the title');
    assert.strictEqual(got.ext, 'mkv');
});
