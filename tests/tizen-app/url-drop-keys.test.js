'use strict';
/* Keys arriving from the phone page (1.0.6): one message on the pairing
 * topic carries both subtitle keys, and only those two names are read. */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const src = fs.readFileSync(path.join(__dirname, '../../tizen-app/js/url-drop.js'), 'utf8');
/* Same realm, so the results compare as ordinary objects. */
const UrlDrop = new Function('window', src + '\nreturn UrlDrop;')({});

test('reads both keys from a megatron-keys message', () => {
    assert.deepStrictEqual(UrlDrop.parseKeys('megatron-keys {"subdl":"abc123","subsource":"xyz789"}'),
        { subdl: 'abc123', subsource: 'xyz789' });
});

test('accepts one key on its own', () => {
    assert.deepStrictEqual(UrlDrop.parseKeys('megatron-keys {"subsource":"xyz789"}'),
        { subsource: 'xyz789' });
});

test('trims spaces around a key', () => {
    assert.deepStrictEqual(UrlDrop.parseKeys('megatron-keys {"subdl":"  abc123  "}'),
        { subdl: 'abc123' });
});

test('ignores any other field in the payload', () => {
    assert.deepStrictEqual(UrlDrop.parseKeys('megatron-keys {"subdl":"abc123","password":"nope"}'),
        { subdl: 'abc123' });
});

test('a plain link is not a key message', () => {
    assert.strictEqual(UrlDrop.parseKeys('https://example.com/a.m3u8'), null);
});

test('empty and broken payloads are refused', () => {
    assert.strictEqual(UrlDrop.parseKeys(''), null);
    assert.strictEqual(UrlDrop.parseKeys(null), null);
    assert.strictEqual(UrlDrop.parseKeys('megatron-keys {not json}'), null);
    assert.strictEqual(UrlDrop.parseKeys('megatron-keys {"subdl":""}'), null);
    assert.strictEqual(UrlDrop.parseKeys('megatron-keys {"other":"x"}'), null);
});
