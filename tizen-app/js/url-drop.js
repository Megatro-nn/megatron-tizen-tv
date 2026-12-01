/* url-drop.js — "paste a URL on your phone, pull it on the TV" with no relay
 * that you or your users have to host.
 *
 * How it dodges the no-inbound-socket wall:
 *   The TV is a *client*. A phone POSTs a URL to a free public pub/sub topic
 *   (ntfy.sh — no account, no signup); when the user presses "Get URL from
 *   phone" in the network view, the TV does a single GET of that topic and
 *   grabs the most recent message. Button-triggered pull, not background
 *   polling, so nothing drains the network when idle.
 *
 *   Pairing: each TV mints a long random code once (persisted via Settings).
 *   The topic is `megatron-<code>`; the phone page takes the same code. Because
 *   the .wgt ships <access origin="*"> (WARP), the TV's cross-origin GET is
 *   exempt from CORS; ntfy also returns ACAO:* so the phone's POST works too.
 *
 *   Privacy: a public topic is readable by anyone who knows the code, so the
 *   code is long. Fine for public stream URLs; don't push secrets through it.
 *   To own the pipe instead, flip `adapter` to n8nAdapter (see below).
 *
 *   ES5 + XHR on purpose — safest on the Tizen 5.0 WebView.
 */
var UrlDrop = (function () {
    'use strict';

    var CODE_KEY   = 'urlDropCode';
    var NTFY_BASE  = 'https://ntfy.sh';
    // GitHub Pages page users open on their phone (served from docs/send/index.html).
    var PHONE_PAGE = 'https://megatro-nn.github.io/megatron-tizen-tv/send/';

    function log(m) { if (typeof Debug !== 'undefined' && Debug.net) Debug.net('[url-drop] ' + m); }

    function genCode() {
        // ~10 base36 chars ≈ 3.6e15 space — not guessable, safe on a public topic.
        var s = '';
        while (s.length < 10) s += Math.random().toString(36).slice(2);
        return s.slice(0, 10);
    }

    function code() {
        var c = null;
        try { if (typeof Settings !== 'undefined') c = Settings.get(CODE_KEY); } catch (e) {}
        if (!c) {
            c = genCode();
            try { if (typeof Settings !== 'undefined') Settings.set(CODE_KEY, c); } catch (e) {}
        }
        return c;
    }

    /* A fresh code for this TV: the old one stops working at once, so any
     * phone paired with it has to scan the new QR. */
    function newCode() {
        var c = genCode();
        try { if (typeof Settings !== 'undefined') Settings.set(CODE_KEY, c); } catch (e) {}
        return c;
    }

    function topic()     { return 'megatron-' + code(); }
    function pageUrl()   { return PHONE_PAGE; }                 // bare page, easy to type
    function deviceUrl() { return PHONE_PAGE + '#' + code(); }  // page + code, for the QR
    function phoneUrl()  { return deviceUrl(); }                // back-compat alias

    function xhrGet(url, cb) {
        var done = false;
        function finish(err, text) { if (done) return; done = true; cb(err, text); }
        try {
            var x = new XMLHttpRequest();
            x.open('GET', url, true);
            x.timeout = 10000;
            x.onreadystatechange = function () {
                if (x.readyState !== 4) return;
                if (x.status >= 200 && x.status < 300) finish(null, x.responseText);
                else finish(new Error('HTTP ' + x.status));
            };
            x.ontimeout = function () { finish(new Error('timeout')); };
            x.onerror   = function () { finish(new Error('network')); };
            x.send();
        } catch (e) { finish(e); }
    }

    /* ntfy's poll endpoint returns newline-delimited JSON of cached events.
     * Every `event:"message"` text it carries, oldest first. */
    function parseNtfyMessages(text) {
        var lines = String(text || '').split('\n');
        var out = [];
        for (var i = 0; i < lines.length; i++) {
            var ln = lines[i].trim();
            if (!ln) continue;
            var obj = null;
            try { obj = JSON.parse(ln); } catch (e) { continue; }
            if (obj && obj.event === 'message' && obj.message) out.push(String(obj.message).trim());
        }
        return out;
    }

    function isKeysMessage(text) { return String(text || '').indexOf('megatron-keys') >= 0; }

    /* The newest message that is a link. A keys message is not a URL, so it
     * is passed over instead of being pasted into the URL box
     * (1.0.6 test 7). */
    function parseNtfyLatest(text) {
        var msgs = parseNtfyMessages(text);
        for (var i = msgs.length - 1; i >= 0; i--) {
            if (!isKeysMessage(msgs[i])) return msgs[i];
        }
        return null;
    }

    /* A phone can send the two subtitle keys the same way it sends a link:
     * one message on the pairing topic, of the form
     *     megatron-keys {"subdl":"...","subsource":"..."}
     * Only those two names are read, and nothing is logged: a key is a
     * secret like a password. */
    function parseKeys(text) {
        var raw = String(text || '');
        var at = raw.indexOf('megatron-keys');
        if (at < 0) return null;
        var open = raw.indexOf('{', at);
        var close = raw.lastIndexOf('}');
        if (open < 0 || close < open) return null;
        var obj = null;
        try { obj = JSON.parse(raw.slice(open, close + 1)); } catch (e) { return null; }
        if (!obj || typeof obj !== 'object') return null;
        var out = {};
        if (typeof obj.subdl === 'string' && obj.subdl.trim()) out.subdl = obj.subdl.trim();
        if (typeof obj.subsource === 'string' && obj.subsource.trim()) out.subsource = obj.subsource.trim();
        return (out.subdl || out.subsource) ? out : null;
    }

    /* The newest megatron-keys message on the topic, even when a link was
     * sent after it (1.0.6 test 7). Keys are read newest first so a second
     * send from the phone wins over the first. */
    function newestKeys(text) {
        var msgs = parseNtfyMessages(text);
        for (var i = msgs.length - 1; i >= 0; i--) {
            var keys = parseKeys(msgs[i]);
            if (keys) return keys;
        }
        return null;
    }

    /* ── Adapters ─────────────────────────────────────────────────────── */
    var ntfyAdapter = {
        fetchRaw: function (cb) {
            var url = NTFY_BASE + '/' + encodeURIComponent(topic()) + '/json?poll=1';
            log('GET ' + url);
            xhrGet(url, cb);
        },
        fetchLatest: function (cb) {
            ntfyAdapter.fetchRaw(function (err, text) {
                if (err) return cb(err);
                cb(null, parseNtfyLatest(text));
            });
        }
    };

    /* Own-the-pipe alternative: point this at an n8n webhook that returns
     * {"url":"…"} for the latest drop, then set `adapter = n8nAdapter`.
     * Trade-off: every user now depends on your n8n instance. */
    var N8N_FETCH_URL = '';   // e.g. 'https://aareonnl.app.n8n.cloud/webhook/vlctv-latest'
    var n8nAdapter = {
        fetchLatest: function (cb) {
            if (!N8N_FETCH_URL) return cb(new Error('n8n url not set'));
            var url = N8N_FETCH_URL + (N8N_FETCH_URL.indexOf('?') < 0 ? '?' : '&') + 'code=' + encodeURIComponent(code());
            xhrGet(url, function (err, text) {
                if (err) return cb(err);
                var obj = null;
                try { obj = JSON.parse(text); } catch (e) {}
                cb(null, obj && obj.url ? String(obj.url).trim() : null);
            });
        }
    };

    var adapter = ntfyAdapter;

    function fetchLatest(cb) {
        try { adapter.fetchLatest(cb); }
        catch (e) { cb(e); }
    }

    /* The keys the phone sent, or null. An adapter that only knows how to
     * return a URL cannot answer this, so it reports none. */
    function fetchKeys(cb) {
        if (!adapter.fetchRaw) return cb(null, null);
        try {
            adapter.fetchRaw(function (err, text) {
                if (err) return cb(err);
                cb(null, newestKeys(text));
            });
        } catch (e) { cb(e); }
    }

    return {
        code:       code,
        newCode:    newCode,
        topic:      topic,
        pageUrl:    pageUrl,
        deviceUrl:  deviceUrl,
        phoneUrl:   phoneUrl,
        fetchLatest: fetchLatest,
        fetchKeys:  fetchKeys,
        parseKeys:  parseKeys,
        newestKeys: newestKeys,
        // The URL fetchLatest() contacts, for the Network access check.
        service:    function () { return adapter === n8nAdapter ? N8N_FETCH_URL : NTFY_BASE; }
    };
})();
