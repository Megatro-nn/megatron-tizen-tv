'use strict';
/* "Reset this section" leans on Settings.reset(): one key goes back to its
 * stock value, an unknown key is ignored, and the pairing code is never
 * touched (1.0.6). */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

function load() {
    const src = fs.readFileSync(path.join(__dirname, '../../tizen-app/js/settings.js'), 'utf8');
    const store = {};
    const localStorage = {
        getItem: (k) => (k in store ? store[k] : null),
        setItem: (k, v) => { store[k] = String(v); },
        removeItem: (k) => { delete store[k]; }
    };
    return { Settings: new Function('localStorage', src + '\nreturn Settings;')(localStorage), store };
}

test('a changed setting goes back to its stock value', () => {
    const { Settings } = load();
    Settings.set('autoPlay', false);
    Settings.set('resumeMode', 'never');
    Settings.reset('autoPlay');
    Settings.reset('resumeMode');
    assert.strictEqual(Settings.get('autoPlay'), true);
    assert.strictEqual(Settings.get('resumeMode'), 'ask');
});

test('a key the section does not own is left alone', () => {
    const { Settings } = load();
    Settings.set('theme', 'light');
    Settings.reset('notARealKey');
    assert.strictEqual(Settings.get('theme'), 'light');
    assert.strictEqual(Settings.get('notARealKey'), undefined);
});

test('the pairing code is never reset', () => {
    const { Settings } = load();
    Settings.set('urlDropCode', '1234');
    Settings.reset('urlDropCode');
    assert.strictEqual(Settings.get('urlDropCode'), '1234');
});

test('a reset value is what a fresh install has', () => {
    const { Settings } = load();
    Settings.set('subtitleSize', 99);
    Settings.reset('subtitleSize');
    const { Settings: fresh } = load();
    assert.strictEqual(Settings.get('subtitleSize'), fresh.get('subtitleSize'));
});
