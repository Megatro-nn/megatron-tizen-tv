/* The USB storage card draws whatever the TV reports about the drive
 * (1.0.2).  These tests cover the reading of that report: one external
 * drive is described, anything else is left to the card's hidden state. */
'use strict';

var assert = require('assert');
var test   = require('node:test');
var StorageInfo = require('../../tizen-app/js/storage-info.js');

function unit(type, capacity, availableCapacity) {
    return { type: type, capacity: capacity, availableCapacity: availableCapacity };
}

test('one external drive: total, free and used in bytes', function () {
    var info = StorageInfo.pick([
        unit('STORAGE_TYPE_INTERNAL', 8000000000, 4000000000),
        unit('STORAGE_TYPE_EXTERNAL', 1000000000000, 103800000000)
    ]);
    assert.deepStrictEqual(info, {
        total: 1000000000000,
        free: 103800000000,
        used: 896200000000
    });
});

test('no external drive, or more than one, shows nothing', function () {
    assert.strictEqual(StorageInfo.pick([unit('STORAGE_TYPE_INTERNAL', 1e9, 1e8)]), null);
    assert.strictEqual(StorageInfo.pick([]), null);
    assert.strictEqual(StorageInfo.pick(null), null);
    assert.strictEqual(StorageInfo.pick([
        unit('STORAGE_TYPE_EXTERNAL', 1e12, 1e11),
        unit('STORAGE_TYPE_EXTERNAL', 2e12, 2e11)
    ]), null);
});

test('a report that makes no sense is dropped rather than drawn', function () {
    assert.strictEqual(StorageInfo.pick([unit('STORAGE_TYPE_EXTERNAL', 0, 0)]), null);
    assert.strictEqual(StorageInfo.pick([unit('STORAGE_TYPE_EXTERNAL', 1e9, 2e9)]), null);
    assert.strictEqual(StorageInfo.pick([unit('STORAGE_TYPE_EXTERNAL', 1e9, -1)]), null);
});

test('a full drive is 0 free, not a negative number', function () {
    var info = StorageInfo.pick([unit('STORAGE_TYPE_EXTERNAL', 1000, 0)]);
    assert.deepStrictEqual(info, { total: 1000, free: 0, used: 1000 });
});
