/* The subtitle list sits on top of the player, so it has to own the remote
 * while it is open (1.0.4.1).
 *
 * Ahmed's report: pressing OK on a subtitle row moved the cursor to the play
 * button and then to Cancel, and no subtitle was ever loaded.  The cause was
 * the player's own key handling: OK with the OSD hidden ran play/pause and
 * flashed the OSD, which focuses the play button, so the row was never
 * activated.
 *
 * app.js needs a real TV to run, so these tests read its source and check the
 * order the key handler is written in — the thing that was wrong.
 */
'use strict';

var assert = require('assert');
var test   = require('node:test');
var fs     = require('fs');
var path   = require('path');

var SRC = fs.readFileSync(path.join(__dirname, '../../tizen-app/js/app.js'), 'utf8');

/* The body of one `case K.X:` inside the key handler. */
function caseBlock(key) {
    var start = SRC.indexOf('case K.' + key + ':');
    assert.ok(start > 0, 'no case K.' + key);
    var next = SRC.indexOf('\n            case K.', start + 5);
    return SRC.slice(start, next < 0 ? start + 3000 : next);
}

test('OK goes to the open list before the player handles it', function () {
    var block = caseBlock('ENTER');
    var picker = block.indexOf('if (pickerOpen)');
    var player = block.indexOf("state.view === 'player' && !errorUp && !trackMenuOpen");
    assert.ok(picker > 0, 'the OK case does not look at the picker');
    assert.ok(player > picker, 'the player branch still comes first');
    assert.ok(/pickerOpen\)\s*\{\s*if \(!UI\.activateFocused\(\)\)/.test(block),
              'OK on a list row must activate it');
});

test('the arrow keys stay inside the open list', function () {
    ['UP', 'DOWN', 'LEFT', 'RIGHT'].forEach(function (key) {
        var block = caseBlock(key);
        var picker = block.indexOf('if (pickerOpen)');
        assert.ok(picker > 0, key + ' does not look at the picker');
        assert.ok(block.indexOf('UI.moveFocus') > picker, key + ' does not move the cursor in the list');
        // The player's own scrub / OSD handling must come after.
        var player = block.indexOf("state.view === 'player'");
        assert.ok(player < 0 || player > picker, key + ': the player branch comes first');
    });
});

test('the OSD appearing does not take the cursor from a list', function () {
    assert.ok(SRC.indexOf('function overlayOpen()') > 0, 'no overlayOpen helper');
    assert.ok(/if \(wasHidden && !overlayOpen\(\)\)/.test(SRC),
              'showOSD still focuses the play button over an open list');
});

test('the list stays up while a subtitle downloads, and closes when it lands', function () {
    var picker = SRC.slice(SRC.indexOf('function openPicker'), SRC.indexOf('function closePicker'));
    assert.ok(picker.indexOf('keepOpen') > 0, 'openPicker ignores keepOpen');
    assert.ok(picker.indexOf('if (typeof keepOpen === \'function\' && keepOpen()) return;') > 0,
              'openPicker closes the list even when the caller is still working');
    var find = SRC.slice(SRC.indexOf('function findSubtitlesOnline'), SRC.indexOf('function setPickerTitle'));
    assert.ok(find.indexOf('setPickerTitle(I18n.t(\'subs.downloading\'))') > 0,
              'the list does not say it is downloading');
    assert.ok(/if \(ok\) \{ closePicker\(\); return; \}/.test(find),
              'the list must close only once the subtitle is applied');
    assert.ok(find.indexOf('return picking;') > 0, 'the download does not hold the list open');
});

test('closing the list leaves the cursor somewhere usable', function () {
    var close = SRC.slice(SRC.indexOf('function closePicker'), SRC.indexOf('function openLangPicker'));
    assert.ok(close.indexOf('#osd-bottom') > 0,
              'closePicker leaves the cursor on a hidden row when its menu is gone');
});
