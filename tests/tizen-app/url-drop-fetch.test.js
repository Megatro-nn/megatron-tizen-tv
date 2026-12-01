'use strict';
/* Pulling from the phone (1.0.6 test 7): the TV must find the keys even when
 * a link was sent after them, and must never paste a keys message into the
 * URL box. Also: saving keys no longer changes the pairing code. */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const src = fs.readFileSync(path.join(__dirname, '../../tizen-app/js/url-drop.js'), 'utf8');
const appSrc = fs.readFileSync(path.join(__dirname, '../../tizen-app/js/app.js'), 'utf8');

function msg(text) {
    return JSON.stringify({ id: 'x', event: 'message', topic: 'megatron-abc', message: text });
}

/* Loads the module with a fake XHR that answers every GET with `body`. */
function load(body) {
    const urls = [];
    function FakeXHR() {}
    FakeXHR.prototype.open = function (m, url) { this.url = url; };
    FakeXHR.prototype.send = function () {
        urls.push(this.url);
        const self = this;
        setTimeout(function () {
            self.readyState = 4;
            self.status = 200;
            self.responseText = typeof body === 'function' ? body(self.url) : body;
            if (self.onreadystatechange) self.onreadystatechange();
        }, 0);
    };
    const UrlDrop = new Function('window', 'XMLHttpRequest', src + '\nreturn UrlDrop;')({}, FakeXHR);
    return { UrlDrop, urls };
}

function call(fn) {
    return new Promise(function (resolve) {
        fn(function (err, value) { resolve({ err, value }); });
    });
}

test('keys are found even when a link was sent after them', async () => {
    const { UrlDrop } = load([msg('megatron-keys {"subdl":"k1","subsource":"k2"}'),
                              msg('https://example.com/film.m3u8')].join('\n'));
    const keys = await call(UrlDrop.fetchKeys);
    assert.strictEqual(keys.err, null);
    assert.deepStrictEqual(keys.value, { subdl: 'k1', subsource: 'k2' });
});

test('the newest keys message wins when the phone sent twice', async () => {
    const { UrlDrop } = load([msg('megatron-keys {"subdl":"old"}'),
                              msg('megatron-keys {"subdl":"new"}')].join('\n'));
    const keys = await call(UrlDrop.fetchKeys);
    assert.deepStrictEqual(keys.value, { subdl: 'new' });
});

test('a link on its own is not keys', async () => {
    const { UrlDrop } = load(msg('https://example.com/film.m3u8'));
    const keys = await call(UrlDrop.fetchKeys);
    assert.strictEqual(keys.value, null);
});

test('an empty mailbox has no keys', async () => {
    const { UrlDrop } = load('');
    const keys = await call(UrlDrop.fetchKeys);
    assert.strictEqual(keys.value, null);
});

test('the URL pull skips a keys message instead of using it as a link', async () => {
    const { UrlDrop } = load([msg('megatron-keys {"subdl":"k1"}'),
                              msg('https://example.com/film.m3u8')].join('\n'));
    const url = await call(UrlDrop.fetchLatest);
    assert.strictEqual(url.value, 'https://example.com/film.m3u8');
});

test('the URL pull takes the newest link, and nothing when only keys arrived', async () => {
    const two = load([msg('https://example.com/a.m3u8'), msg('https://example.com/b.m3u8')].join('\n'));
    assert.strictEqual((await call(two.UrlDrop.fetchLatest)).value, 'https://example.com/b.m3u8');

    const only = load(msg('megatron-keys {"subdl":"k1"}'));
    assert.strictEqual((await call(only.UrlDrop.fetchLatest)).value, null);
});

test('both pulls read the pairing topic', async () => {
    const { UrlDrop, urls } = load('');
    await call(UrlDrop.fetchKeys);
    await call(UrlDrop.fetchLatest);
    assert.strictEqual(urls.length, 2);
    urls.forEach(function (u) {
        assert.match(u, /^https:\/\/ntfy\.sh\/megatron-[a-z0-9]+\/json\?poll=1$/);
    });
});

test('saving keys from the phone keeps the pairing code', () => {
    const at = appSrc.indexOf('function pullKeysFromPhone');
    const end = appSrc.indexOf('function testSubKeys', at);
    assert.ok(at > 0 && end > at, 'pullKeysFromPhone is where it was');
    const body = appSrc.slice(at, end);
    assert.ok(body.indexOf('fetchKeys') > 0, 'the pull asks for keys, not just the newest message');
    assert.strictEqual(body.indexOf('newCode'), -1, 'a pull must not mint a new pairing code');
});

test('the keys box offers one Cancel, not two', () => {
    const at = appSrc.indexOf('function pullKeysFromPhone');
    const end = appSrc.indexOf('function testSubKeys', at);
    const body = appSrc.slice(at, end);
    assert.strictEqual(body.indexOf("code: 'cancel'"), -1,
        'the picker already carries its own Cancel; the list holds only Save');
});
