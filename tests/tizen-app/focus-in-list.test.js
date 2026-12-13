'use strict';

var assert = require('assert');
var test   = require('node:test');
var UI     = require('../../tizen-app/js/ui.js');

/* Rows of 70 px in a list 700 px high: ten rows on screen. */
var ROW = 70, VIEW = 700;
function scrollFor(index, rows) {
    return UI.centredScrollTop(index * ROW, ROW, VIEW, rows * ROW);
}

test('centredScrollTop: a row mid-list is centred', function () {
    var top = scrollFor(50, 100);
    assert.equal(50 * ROW + ROW / 2 - top, VIEW / 2);
});

test('centredScrollTop: rows near the start leave the list at the top', function () {
    assert.equal(scrollFor(0, 100), 0);
    assert.equal(scrollFor(3, 100), 0);
    assert.equal(scrollFor(5, 100), ROW / 2);
});

test('centredScrollTop: rows near the end leave the list at the bottom', function () {
    var max = 100 * ROW - VIEW;
    assert.equal(scrollFor(99, 100), max);
    assert.equal(scrollFor(96, 100), max);
    assert.equal(scrollFor(94, 100), max - ROW / 2);
});

test('centredScrollTop: a list that fits does not scroll', function () {
    for (var i = 0; i < 6; i++) assert.equal(scrollFor(i, 6), 0);
    assert.equal(scrollFor(9, 10), 0);
});

test('browseTarget: one-column views step by one and stop at the ends', function () {
    assert.equal(UI.browseTarget(5, 100, 1, 0, 'down'), 6);
    assert.equal(UI.browseTarget(5, 100, 1, 0, 'up'), 4);
    assert.equal(UI.browseTarget(99, 100, 1, 0, 'down'), -1);
    assert.equal(UI.browseTarget(0, 100, 1, 0, 'up'), null);   /* to the bar above */
    assert.equal(UI.browseTarget(5, 100, 1, 0, 'left'), -1);
    assert.equal(UI.browseTarget(5, 100, 1, 0, 'right'), -1);
});

test('browseTarget: grids step by columns, left/right by one', function () {
    /* 23 tiles, 5 columns: rows of 5,5,5,5,3. */
    assert.equal(UI.browseTarget(7, 23, 5, 0, 'down'), 12);
    assert.equal(UI.browseTarget(7, 23, 5, 0, 'up'), 2);
    assert.equal(UI.browseTarget(7, 23, 5, 0, 'left'), 6);
    assert.equal(UI.browseTarget(7, 23, 5, 0, 'right'), 8);
    assert.equal(UI.browseTarget(5, 23, 5, 0, 'left'), 4);    /* row start -> row above end */
    assert.equal(UI.browseTarget(4, 23, 5, 0, 'right'), 5);
    assert.equal(UI.browseTarget(2, 23, 5, 0, 'up'), null);   /* first row leaves the list */
    assert.equal(UI.browseTarget(0, 23, 5, 0, 'left'), null);
    assert.equal(UI.browseTarget(22, 23, 5, 0, 'right'), -1);
    assert.equal(UI.browseTarget(21, 23, 5, 0, 'down'), -1);  /* last row */
    assert.equal(UI.browseTarget(19, 23, 5, 0, 'down'), 22);  /* short last row clamps */
    assert.equal(UI.browseTarget(17, 23, 5, 0, 'down'), 22);
});

test('browseTarget: folder-play bars are a prefix the grid maths skips', function () {
    /* 2 full-width bars, then 10 tiles in 5 columns. */
    assert.equal(UI.browseTarget(0, 12, 5, 2, 'down'), null);
    assert.equal(UI.browseTarget(2, 12, 5, 2, 'up'), null);
    assert.equal(UI.browseTarget(2, 12, 5, 2, 'down'), 7);
    assert.equal(UI.browseTarget(7, 12, 5, 2, 'up'), 2);
});
