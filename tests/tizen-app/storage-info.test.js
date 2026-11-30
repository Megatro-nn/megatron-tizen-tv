/* The USB storage card draws whatever the TV reports about the drive
 * (1.0.2, fixed in 1.0.4).  These tests cover the reading of that report: a
 * Samsung TV calls a USB drive USB_DEVICE, not EXTERNAL, which is why the card
 * never appeared (Ahmed, 1.0.4), and a drive with no size still gets a card. */
'use strict';

var assert = require('assert');
var test   = require('node:test');
var StorageInfo = require('../../tizen-app/js/storage-info.js');

function unit(type, capacity, availableCapacity, isRemovable) {
    return { type: type, capacity: capacity, availableCapacity: availableCapacity,
             isRemovable: isRemovable };
}

test('the drive names a Samsung TV really reports', function () {
    // What a TV answers: USB_DEVICE for the stick, INTERNAL for the app's own
    // storage.  EXTERNAL never appears there.
    ['USB_DEVICE', 'USB_HOST', 'MMC', 'STORAGE_TYPE_USB_DEVICE', 'EXTERNAL'].forEach(function (t) {
        var info = StorageInfo.pick([
            unit('INTERNAL', 8000000000, 4000000000),
            unit(t, 1000000000000, 103800000000)
        ]);
        assert.deepStrictEqual(info, {
            total: 1000000000000, free: 103800000000, used: 896200000000
        }, t);
    });
});

test('a unit marked removable counts even when its type says nothing', function () {
    var info = StorageInfo.pick([unit('UNKNOWN', 500000, 100000, true)]);
    assert.deepStrictEqual(info, { total: 500000, free: 100000, used: 400000 });
});

test('no drive at all shows nothing', function () {
    assert.strictEqual(StorageInfo.pick([unit('INTERNAL', 1e9, 1e8)]), null);
    assert.strictEqual(StorageInfo.pick([]), null);
    assert.strictEqual(StorageInfo.pick(null), null);
});

test('two drives: the bigger one is described rather than nothing', function () {
    var info = StorageInfo.pick([
        unit('USB_DEVICE', 1e12, 1e11),
        unit('USB_DEVICE', 2e12, 2e11)
    ]);
    assert.deepStrictEqual(info, { total: 2e12, free: 2e11, used: 1.8e12 });
});

test('a drive the TV gives no size for is still reported as a drive', function () {
    assert.deepStrictEqual(StorageInfo.pick([unit('USB_DEVICE', 0, 0)]), { unknown: true });
    assert.deepStrictEqual(StorageInfo.pick([unit('USB_DEVICE', 1e9, 2e9)]), { unknown: true });
    assert.deepStrictEqual(StorageInfo.pick([unit('USB_DEVICE', 1e9, -1)]), { unknown: true });
});

test('a full drive is 0 free, not a negative number', function () {
    var info = StorageInfo.pick([unit('USB_DEVICE', 1000, 0)]);
    assert.deepStrictEqual(info, { total: 1000, free: 0, used: 1000 });
});

test('the property object itself is accepted, not only its units', function () {
    // Some firmware hands the whole SystemInfoStorage object to the callback.
    var seen = null;
    global.tizen = { systeminfo: { getPropertyValue: function (prop, ok) {
        ok({ units: [unit('USB_DEVICE', 2000, 500)] });
    } } };
    StorageInfo.get(function (info) { seen = info; });
    delete global.tizen;
    assert.deepStrictEqual(seen, { total: 2000, free: 500, used: 1500 });
});
