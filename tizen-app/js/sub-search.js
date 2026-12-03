/* sub-search.js — find a subtitle for the film or episode that is playing,
 * on SubDL and SubSource, and hand back the file itself.
 *
 * Both sites are asked at once with what the file name says: a release name
 * is the only thing the app knows, and it is also what both APIs match on.
 * SubDL takes the whole file name (Film.2019.1080p.mkv) and answers with
 * either single files or a pack; unpack=1 makes it list the files inside a
 * pack, which is the one that lets an episode be picked straight out.
 * SubSource works in two steps: a title search for the show or film, then
 * its subtitles in the wanted language.
 *
 * What comes back is a plain list, best first.  The caller decides what to
 * do with it: one clear match is applied straight away, several are shown
 * (see SubPick in app.js), none means nothing was found.  "Clear match" is
 * this file's own rule (see autoPick) and nothing else depends on it.
 *
 * The language is one code from Settings (LanguageList's: ar, en, fr …),
 * translated here into what each site calls it.  A site without a code for
 * that language is simply not asked, so an Arabic search never comes back
 * with English files.
 *
 * Every call goes through `http`, which the app leaves as XHR and a test
 * swaps out — the whole point is that the mapping from JSON to a list can
 * be checked without a network.
 *
 * ES5 on purpose, like the rest of the app. */

var SubSearch = (function () {
    'use strict';

    var SUBDL_API  = 'https://api.subdl.com/api/v1/subtitles';
    var SUBDL_FILE = 'https://dl.subdl.com';
    var SS_API     = 'https://api.subsource.net/api/v1';

    /* ── what a file name says ─────────────────────────────────────────── */

    var EXT_RE = /\.(mkv|mp4|avi|mov|m4v|webm|ts|m2ts|mpg|mpeg|wmv|flv|ogv|3gp)$/i;
    /* Release tags that say nothing about which film it is. */
    var JUNK_RE = /^(?:\d{3,4}p|\d{3,4}x\d{3,4}|dl|[248]k|uhd|hdr|hdr10|dv|dolby|vision|bluray|blu-ray|brrip|bdrip|bdremux|remux|webrip|web-dl|webdl|web|hdrip|dvdrip|dvd|hdtv|pdtv|x264|x265|h264|h265|hevc|avc|xvid|divx|aac|ac3|eac3|dts|dtshd|truehd|atmos|ddp?5[ .]?1|ddp5|ddp|dd|10bit|8bit|proper|repack|extended|uncut|unrated|remastered|internal|limited|multi|dual|dubbed|subbed|subs?|hardsub|complete|season|s\d{1,2}(?:e\d{1,3})?|e\d{1,3}|ep\d{1,3}|part\d|cd\d|disc\d|sample|[1-7])$/i;

    /* Site and release-group tags say nothing about which film a file is:
     * [EgyBest], {rarbg}, (1080p).  The bracketed blocks go whole, a
     * parenthesised year stays (it is the film's), and a bare site word at
     * either end goes too — a name carrying one matched nothing on either
     * site (Ahmed, 1.0.4). */
    var SITE_WORD_RE = /^(?:egybest|myegy|arabseed|cima4u|faselhd|egydead|movizland|shahid4u|yts|yify|rarbg|eztv|tgx|torrentgalaxy|1337x|kickass|torrent|www|com|net|org|info|me|cc|ws|xyz)$/i;
    function stripTags(name) {
        var s = String(name || '');
        s = s.replace(/\[[^\]]*\]/g, ' ').replace(/\{[^}]*\}/g, ' ').replace(/<[^>]*>/g, ' ');
        s = s.replace(/\(([^)]*)\)/g, function (m, inner) {
            return /^\s*(19|20)\d{2}\s*$/.test(inner) ? ' ' + inner + ' ' : ' ';
        });
        // Audio tags written with a dash split into two words otherwise
        // ('DTS-X' left an X in the title).
        s = s.replace(/\bdts[- ]?(x|hd|hdma|ma|es)\b/gi, ' ');
        return s;
    }
    function isSiteWord(w) {
        return SITE_WORD_RE.test(String(w || '').replace(/[^a-z0-9]/gi, ''));
    }
    /* 'Film.2019.1080p.BluRay.x264-GROUP' → 'Film.2019.1080p.BluRay.x264': the
     * release group after the last dash is not part of the name.  Only when
     * the word before it is a release tag, so 'Spider-Man' keeps its name. */
    function dropGroup(name) {
        var segs = String(name || '').split(/[ ._]+/).filter(Boolean);
        if (!segs.length) return String(name || '');
        var last = segs[segs.length - 1], d = last.lastIndexOf('-');
        if (d > 0) {
            var before = last.slice(0, d), group = last.slice(d + 1);
            if (/^[A-Za-z0-9]{2,16}$/.test(group) &&
                (JUNK_RE.test(before) || (segs.length > 1 && JUNK_RE.test(segs[segs.length - 2]))))
                segs[segs.length - 1] = before;
        }
        return segs.join('.');
    }

    /* 'Show.Name.S01E02.1080p.mkv' → { base, title: 'Show Name', season: 1,
     * episode: 2, isTv: true, year: 0 }.  A film gives isTv: false and the
     * year when the name carries one.  fileName is the name as it is on the
     * drive, which is what SubDL is asked about. */
    function parse(name) {
        var s = String(name || '').split('/').pop();
        var ext = (EXT_RE.exec(s) || [''])[0];
        var base = stripTags(s).replace(EXT_RE, '').replace(/\s+/g, ' ')
                             .replace(/\s*([._-])\s*/g, '$1')
                             .replace(/^[ ._-]+|[ ._-]+$/g, '');
        var out = { base: base, title: '', year: 0, season: 0, episode: 0, isTv: false,
                    episodeUnknown: false, fileName: s, ext: ext.replace('.', '') };
        var m = /(?:^|[^a-z0-9])s(\d{1,2})[ ._-]?e(\d{1,3})(?![0-9])/i.exec(base) ||
                /(?:^|[^a-z0-9])(\d{1,2})x(\d{2,3})(?![0-9])/i.exec(base);
        var head = base;
        if (m) {
            out.isTv = true;
            out.season = +m[1];
            out.episode = +m[2];
            head = base.slice(0, m.index);
        } else {
            /* An episode written without a season: 'Show.E05', 'Show Ep 5',
             * 'Show Episode 5', 'Season 1 Episode 5'.  Searching for one of
             * those as a film is how a whole season's subtitles came back
             * (1.0.6 test 9). */
            var s1 = /(?:^|[^a-z0-9])season[ ._-]?(\d{1,2})(?![0-9])/i.exec(base);
            var e1 = /(?:^|[^a-z0-9])(?:episode|ep|e)[ ._-]?(\d{1,3})(?![0-9])/i.exec(base);
            if (e1) {
                out.isTv = true;
                out.season = s1 ? +s1[1] : 0;
                out.episode = +e1[1];
                head = base.slice(0, Math.min(s1 ? s1.index : base.length, e1.index));
            } else if (s1 || /(?:^|[^a-z0-9])s\d{1,2}(?![0-9a-z])/i.test(base) ||
                       /(?:^|[^a-z0-9])(?:episode|ep)(?![a-z0-9])/i.test(base)) {
                /* It says it is an episode but not which one: the search
                 * cannot narrow it, and the list must say so. */
                out.episodeUnknown = true;
            }
        }
        // 'Film.2019.1080p' → title 'Film', year 2019.  The year only counts
        // when it stands alone: 1920x1080 is a picture size, not a year.
        head = dropGroup(head);
        var parts = head.split(/[ ._-]+/), keep = [];
        for (var i = 0; i < parts.length; i++) {
            var p = parts[i];
            if (!p) continue;
            if (!out.year && /^(19|20)\d{2}$/.test(p)) { out.year = +p; continue; }
            if (JUNK_RE.test(p)) continue;
            keep.push(p);
        }
        // A bare site word left at either end is not part of the title.
        while (keep.length > 1 && isSiteWord(keep[0])) keep.shift();
        while (keep.length > 1 && isSiteWord(keep[keep.length - 1])) keep.pop();
        out.title = keep.join(' ').replace(/\s+/g, ' ').trim();
        if (!out.title) out.title = base.replace(/[ ._-]+/g, ' ').trim();
        return out;
    }

    /* Words that carry no identity: compared away before two release names
     * are judged to be the same release. */
    function tokens(s) {
        return dropGroup(stripTags(s).replace(EXT_RE, ''))
            .toLowerCase()
            .split(/[^a-z0-9\u0600-\u06ff\u0590-\u05ff]+/)
            .filter(function (w) {
                return w && !JUNK_RE.test(w) && !/^(19|20)\d{2}$/.test(w) && !SITE_WORD_RE.test(w);
            });
    }
    function normalise(s) { return tokens(s).join(''); }

    /* ── which episode a name is about ─────────────────────────── */

    /* The episode a name points at, or null when it points at none.
     * 'Show.S01E05.1080p' and 'Show.1x05' give a season; 'Show.E05',
     * 'Show Ep 5', 'Show Episode 5' give episode 5 with no season. */
    function episodeOf(text) {
        var s = String(text || '');
        var m = /(?:^|[^a-z0-9])s(\d{1,2})[ ._-]?e(\d{1,3})(?![0-9])/i.exec(s) ||
                /(?:^|[^a-z0-9])(\d{1,2})x(\d{2,3})(?![0-9])/i.exec(s);
        if (m) return { season: +m[1], episode: +m[2] };
        m = /(?:^|[^a-z0-9])(?:episode|ep|e)[ ._-]?(\d{1,3})(?![0-9])/i.exec(s);
        if (m) return { season: 0, episode: +m[1] };
        return null;
    }
    /* Is this candidate about a different episode than the one playing?
     * A candidate that names no episode is not judged: SubDL marks most
     * single-episode files with episode 0, and dropping those would throw
     * away good results (1.0.3). */
    function otherEpisode(text, q) {
        if (!q || !q.isTv || !q.episode) return false;
        var ep = episodeOf(text);
        if (!ep) return false;
        if (ep.episode !== q.episode) return true;
        if (ep.season && q.season && ep.season !== q.season) return true;
        return false;
    }
    /* The same episode, said for certain. */
    function sameEpisode(text, q) {
        if (!q || !q.isTv || !q.episode) return false;
        var ep = episodeOf(text);
        if (!ep || ep.episode !== q.episode) return false;
        return !(ep.season && q.season) || ep.season === q.season;
    }
    /* 'S01E05', or 'E05' when the season is not known. */
    function episodeLabel(q) {
        if (!q || !q.episode) return '';
        var e = q.episode < 10 ? '0' + q.episode : String(q.episode);
        if (!q.season) return 'E' + e;
        return 'S' + (q.season < 10 ? '0' + q.season : q.season) + 'E' + e;
    }

    /* 0…1: how much of the video's name the release name carries.  Sharing
     * every word is 1 even when the release adds its own tags, which is the
     * usual case (Film.2019.1080p.WEB-DL vs Film.2019.1080p.BluRay.x264). */
    function similarity(videoName, release) {
        var a = tokens(videoName), b = tokens(release);
        if (!a.length || !b.length) return 0;
        var seen = {}, hit = 0;
        a.forEach(function (w) { seen[w] = (seen[w] || 0) + 1; });
        b.forEach(function (w) {
            if (seen[w]) { seen[w]--; hit++; }
        });
        return hit / Math.max(a.length, 1);
    }

    /* ── languages ────────────────────────────────────────────────────── */

    /* SubDL's own codes (upper case, two letters, the region ones spelled
     * out); anything not here is not asked for there. */
    var SUBDL_LANG = {
        ar: 'AR', en: 'EN', fr: 'FR', es: 'ES', it: 'IT', de: 'DE', nl: 'NL',
        pt: 'PT', 'pt-br': 'PT-BR', pl: 'PL', ro: 'RO', cs: 'CZ', sk: 'SK',
        hu: 'HU', hr: 'HR', sr: 'SR', bg: 'BG', ru: 'RU', uk: 'UA', tr: 'TR',
        fa: 'FA', zh: 'ZH-HANS', 'zh-cn': 'ZH-HANS', 'zh-tw': 'ZH-HANT',
        ja: 'JA', ko: 'KO', vi: 'VI', id: 'ID', he: 'HE', el: 'EL', sv: 'SV',
        da: 'DA', no: 'NO', nb: 'NB', fi: 'FI', th: 'TH', hi: 'HI', bn: 'BN',
        ms: 'MS', ca: 'CA', et: 'ET', lt: 'LT', lv: 'LV', sl: 'SL', sq: 'SQ',
        mk: 'MK', bs: 'BS', be: 'BE', ka: 'KA', hy: 'HY', az: 'AZ', kk: 'KK',
        ur: 'UR', ta: 'TA', te: 'TE', ml: 'ML', kn: 'KN', mr: 'MR', gu: 'GU',
        pa: 'PA', ne: 'NE', si: 'SI', km: 'KM', lo: 'LO', my: 'MY', mn: 'MN'
    };
    /* SubSource names its languages in words (its own API, not ours). */
    var SS_LANG = {
        en: 'english', de: 'german', fr: 'french', es: 'spanish', it: 'italian',
        pt: 'portuguese', 'pt-br': 'portuguese', nl: 'dutch', pl: 'polish',
        ro: 'romanian', cs: 'czech', sk: 'slovak', hu: 'hungarian', hr: 'croatian',
        sr: 'serbian', bg: 'bulgarian', ru: 'russian', uk: 'ukrainian',
        tr: 'turkish', ar: 'arabic', fa: 'farsi_persian', zh: 'chinese_simplified',
        ja: 'japanese', ko: 'korean', vi: 'vietnamese', id: 'indonesian',
        he: 'hebrew', el: 'greek', sv: 'swedish', da: 'danish', no: 'norwegian',
        fi: 'finnish', th: 'thai', hi: 'hindi', bn: 'bengali', ms: 'malay'
    };
    /* SubSource answers with the word ('arabic'); back to the code the rest
     * of the app uses, so one list can hold both sites' results. */
    var SS_CODE = {};
    Object.keys(SS_LANG).forEach(function (code) {
        if (!SS_CODE[SS_LANG[code]]) SS_CODE[SS_LANG[code]] = code;
    });
    function langKey(code) { return String(code || '').toLowerCase().replace('_', '-'); }
    function subdlLang(code) {
        var k = langKey(code);
        return SUBDL_LANG[k] || SUBDL_LANG[k.split('-')[0]] || '';
    }
    function ssLang(code) {
        var k = langKey(code);
        return SS_LANG[k] || SS_LANG[k.split('-')[0]] || '';
    }

    /* ── SubDL ────────────────────────────────────────────────────────── */

    function subdlUrl(key, q, lang, byTitle) {
        var url = SUBDL_API + '?api_key=' + encodeURIComponent(key);
        // The name as it is on the drive: SubDL matches release names, and
        // its parser does not want the site tag the folder was named after.
        url += byTitle ? '&film_name=' + encodeURIComponent(q.title)
                       : '&file_name=' + encodeURIComponent(q.base + (q.ext ? '.' + q.ext : '.mkv'));
        if (byTitle && q.year) url += '&year=' + q.year;
        if (q.isTv) {
            url += '&type=tv';
            if (q.season) url += '&season_number=' + q.season;
            if (q.episode) url += '&episode_number=' + q.episode;
        } else url += '&type=movie';
        url += '&languages=' + encodeURIComponent(lang);
        // unpack=1 lists the files inside a season pack — an episode can be
        // taken straight out of it instead of the whole pack.
        url += '&unpack=1&subs_per_page=30&client=custom_integration';
        return url;
    }

    /* SubDL's answer → candidates.  Each unpacked file is its own candidate
     * (that is the whole point of unpack); a pack without the listing falls
     * back to the zip, which is read by ZipRead after download. */
    function mapSubdl(json, q, lang) {
        if (!json || json.status === false) throw new Error((json && json.error) || 'SubDL refused the search');
        var out = [];
        (json.subtitles || []).forEach(function (s) {
            var files = s.unpack_files;
            if (files && files.length) {
                files.forEach(function (f) {
                    /* 0 means "the pack does not say", not episode zero:
                     * SubDL marks most single-episode files that way, and
                     * dropping them would throw away the good results. */
                    if (q.isTv) {
                        if (q.season && +f.season && +f.season !== q.season) return;
                        if (+f.episode && +f.episode !== q.episode) return;
                    }
                    if (!f.url) return;
                    out.push({
                        provider: 'subdl',
                        lang: String(f.language || lang || '').toUpperCase(),
                        release: f.release_name || s.release_name || f.name || '',
                        name: f.name || '',
                        ext: String(f.format || 'srt').toLowerCase(),
                        hi: !!f.hi,
                        url: SUBDL_FILE + f.url,
                        pack: false
                    });
                });
                return;
            }
            if (!s.url) return;
            /* An ordinary row names its episode in the release name, and the
             * old code never looked: a search for E01 came back with E05 and
             * E06 in the list (1.0.6 test 9). */
            if (otherEpisode(s.release_name || s.name || '', q)) return;
            out.push({
                provider: 'subdl',
                lang: String(s.language || lang || '').toUpperCase(),
                release: s.release_name || s.name || '',
                name: s.name || '',
                ext: 'srt',
                hi: !!s.hi,
                url: SUBDL_FILE + s.url,
                pack: true
            });
        });
        return out;
    }

    /* SubDL matches a title only when the query is nearly the whole title:
     * 'Harry Potter and the Sorcerers Stone' finds nothing while 'Harry
     * Potter and' does, and the same film is 'Sorcerer's Stone' in their
     * database.  A miss is therefore retried with fewer words, the year
     * still narrowing it (Ahmed, 1.0.4). */
    function titleQueries(q) {
        var words = String(q.title || '').split(' ').filter(Boolean);
        var out = [q.title];
        function push(s) { if (s && out.indexOf(s) < 0) out.push(s); }
        if (words.length > 3) push(words.slice(0, 3).join(' '));
        if (words.length > 2) push(words.slice(0, 2).join(' '));
        return out;
    }

    /* A refusal is not an empty answer.  A rejected key (HTTP 401/403) or a
     * SubDL answer carrying status:false stops the search there: the old
     * code burnt three title retries on a dead key and then reported
     * "subdl:none", so a bad key looked exactly like no results (1.0.6). */
    function refused(err) {
        return /key|auth|forbidden|denied|unauthor/i.test(String((err && err.message) || ''));
    }
    function statusNote(provider, err) {
        var m = String((err && err.message) || '');
        if (/HTTP 40[13]/.test(m)) return provider + ':badkey';
        return provider + ':error';
    }

    /* The release name first, then the title, shorter and shorter.
     * cb(list, note). */
    function subdlSearch(key, q, lang, cb) {
        getJson(subdlUrl(key, q, lang, false), null, function (err, json) {
            if (err) { cb([], statusNote('subdl', err)); return; }
            var got;
            try { got = mapSubdl(json, q, lang); }
            catch (e) {
                /* "can't find movie or tv" is an empty answer, not a
                 * refused key: only a key-shaped refusal stops the retries. */
                if (refused(e)) { cb([], 'subdl:badkey'); return; }
                got = [];
            }
            if (got.length) { cb(got, ''); return; }
            var queries = titleQueries(q), i = 0;
            (function step() {
                if (i >= queries.length) { cb([], 'subdl:none'); return; }
                var qq = {};
                for (var k in q) if (Object.prototype.hasOwnProperty.call(q, k)) qq[k] = q[k];
                qq.title = queries[i++];
                getJson(subdlUrl(key, qq, lang, true), null, function (e2, j2) {
                    if (e2) { cb([], statusNote('subdl', e2)); return; }
                    var list;
                    try { list = mapSubdl(j2, qq, lang); }
                    catch (e3) {
                        if (refused(e3)) { cb([], 'subdl:badkey'); return; }
                        list = [];
                    }
                    if (list.length) cb(list, '');
                    else step();
                });
            })();
        });
    }

    /* ── SubSource ────────────────────────────────────────────────────── */

    function ssMovieUrl(key, q) {
        var url = SS_API + '/movies/search?searchType=text&q=' + encodeURIComponent(q.title);
        url += q.isTv ? '&type=series' : '&type=movie';
        if (q.isTv && q.season) url += '&season=' + q.season;
        else if (q.year) url += '&year=' + q.year;
        return url;
    }
    function ssSubsUrl(movieId, langName, q) {
        var url = SS_API + '/subtitles?movieId=' + encodeURIComponent(movieId) +
                  '&language=' + encodeURIComponent(langName) + '&limit=100';
        if (q.isTv) {
            if (q.season) url += '&seasonNumber=' + q.season;
            if (q.episode) url += '&episodeNumber=' + q.episode;
        }
        return url;
    }

    /* The show/film row that is this file's own: same type, same title, and
     * the year when both say one.  A remake with the same name is not it.
     * One film can be titled two ways (Sorcerer's Stone / Philosopher's
     * Stone), so when no row carries the title exactly, the closest row of
     * the same kind and year is taken instead — their search finds it, our
     * comparison used to throw it away (Ahmed, 1.0.4). */
    function mapSsMovies(json, q) {
        if (!json || json.success !== true || !Array.isArray(json.data))
            throw new Error('SubSource sent an unexpected answer');
        var want = normalise(q.title);
        function sameKind(m) {
            if (!m || !m.movieId) return false;
            // A show is 'series' in their docs and 'tvseries' in their answer.
            if (m.type && q.isTv && m.type !== 'series' && m.type !== 'tvseries') return false;
            if (m.type && !q.isTv && m.type !== 'movie') return false;
            if (q.isTv && +m.season && +m.season !== q.season) return false;
            if (!q.isTv && q.year && m.releaseYear && +m.releaseYear !== q.year) return false;
            return true;
        }
        var rows = json.data.filter(function (m) {
            if (!sameKind(m)) return false;
            var names = [m.title, m.alternateTitle].map(normalise);
            return names.indexOf(want) >= 0;
        });
        // A year that matches beats one that does not, then the first row.
        if (!q.isTv && q.year) {
            var exact = rows.filter(function (m) { return String(m.releaseYear) === String(q.year); });
            if (exact.length) return exact[0];
        }
        if (rows.length) return rows[0];
        /* Nothing carries the title word for word: take the closest row when
         * both names are nearly all the same words.  Comparing both ways
         * keeps 'The Matrix' from swallowing 'The Matrix Reloaded'. */
        var best = null, bestScore = 0;
        json.data.forEach(function (m) {
            if (!sameKind(m)) return;
            var s = Math.min(similarity(q.title, m.title || ''), similarity(m.title || '', q.title));
            if (s > bestScore) { bestScore = s; best = m; }
        });
        return bestScore >= 0.7 ? best : null;
    }

    function mapSsSubs(json, q, lang) {
        if (!json || json.success !== true || !Array.isArray(json.data))
            throw new Error('SubSource sent an unexpected answer');
        var out = [];
        json.data.forEach(function (s) {
            var id = s && s.subtitleId;
            if (!id || !/^\d+$/.test(String(id))) return;
            var rel = s.releaseInfo;
            if (Array.isArray(rel)) rel = rel.join(' / ');
            var own = String(s.language || '').toLowerCase();
            /* The site is asked for the episode and trusted to answer for
             * it: it does not always (1.0.6 test 9). */
            if (otherEpisode(rel || '', q)) return;
            out.push({
                provider: 'subsource',
                id: String(id),
                lang: String(SS_CODE[own] || (own ? '' : lang) || lang || '').toUpperCase(),
                release: rel || String(id),
                name: rel || String(id),
                ext: 'srt',
                hi: s.hearingImpaired === true,
                url: SS_API + '/subtitles/' + id + '/download',
                pack: true            // SubSource always answers with a zip
            });
        });
        return out;
    }

    /* ── ranking ──────────────────────────────────────────────────────── */

    function score(list, videoName, q) {
        list.forEach(function (c) {
            c.score = similarity(videoName, c.release || c.name);
            /* The episode is the one thing the name comparison cannot see:
             * it is a release tag, and release tags are compared away.  For
             * an episode, naming the same one puts a candidate ahead of a
             * name that names none. */
            if (sameEpisode(c.release || c.name, q)) c.score = Math.min(1, c.score + 0.15);
            if (c.hi) c.score -= 0.02;         // hearing-impaired is a last resort
        });
        list.sort(function (a, b) {
            if (b.score !== a.score) return b.score - a.score;
            return a.provider < b.provider ? -1 : a.provider > b.provider ? 1 : 0;
        });
        return list;
    }

    /* One clear match, or nothing.  Clear means the release name carries
     * every word of the file's own name and no other candidate comes close:
     * one such file is the subtitle; two of them are a choice the viewer
     * makes (dubbed vs original, different rips). */
    var STRONG = 0.7;
    function autoPick(list, q) {
        var strong = (list || []).filter(function (c) { return c.score >= STRONG; });
        /* For an episode, a row that names the episode playing is the answer
         * even when a row that names no episode sits beside it. */
        if (q && q.isTv && q.episode) {
            var sure = strong.filter(function (c) { return sameEpisode(c.release || c.name, q); });
            if (sure.length === 1) return sure[0];
            if (sure.length > 1) return null;      // two of them: the viewer picks
        }
        return strong.length === 1 ? strong[0] : null;
    }

    /* '[AR] Film.2019.1080p.BluRay · SubDL' — what the picker shows. */
    function label(c) {
        var name = String(c.release || c.name || '');
        if (name.length > 70) name = name.slice(0, 68) + '…';
        var tag = c.lang ? '[' + c.lang + '] ' : '';
        var site = c.provider === 'subsource' ? 'SubSource' : 'SubDL';
        return tag + name + ' · ' + site + (c.hi ? ' · HI' : '');
    }

    /* ── what the picker shows (1.0.6) ───────────────────────────────── */

    /* Letters and digits only, lower case: the same film written two ways
     * ("Sorcerer's" / "Sorcerers") compares equal. */
    function flat(s) { return String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ''); }

    /* The searched film, once, above the rows: "Harry Potter and the
     * Sorcerer's Stone · 2001", or "… · S01E03" for an episode. */
    function titleLine(q) {
        if (!q) return '';
        var s = String(q.title || '');
        if (q.isTv && q.season) {
            s += ' · S' + (q.season < 10 ? '0' + q.season : q.season) +
                 (q.episode ? 'E' + (q.episode < 10 ? '0' + q.episode : q.episode) : '');
        } else if (q.year) {
            s += ' · ' + q.year;
        }
        return s;
    }

    /* What a release name says that the file's own name does not: the
     * quality/format/group tail.  Twenty rows repeating the whole film name
     * is what made the list unreadable (Ahmed's photo, 1.0.6). */
    function tail(c, q) {
        var release = String((c && (c.release || c.name)) || '');
        var want = flat(q && q.title);
        if (!want || flat(release).indexOf(want) !== 0) return release;
        var seen = 0, i = 0;
        while (i < release.length && seen < want.length) {
            if (/[a-z0-9]/i.test(release.charAt(i))) seen++;
            i++;
        }
        var rest = release.slice(i).replace(/^[\s._\-–—|·]+/, '').trim();
        /* The year is in the header already: a row that starts with it would
         * spend its width saying the same thing twice. */
        if (q && q.year) {
            rest = rest.replace(new RegExp('^' + q.year + '[\\s._\\-|·]+'), '');
        }
        return rest || release;
    }

    /* One cheap call per site, to prove a typed key before a search needs
     * it.  cb('ok' | 'badkey' | 'error' | 'nokey'). */
    function testKey(provider, key, cb) {
        if (!key) { cb('nokey'); return; }
        var q = parse('Test Movie 2000');
        if (provider === 'subsource') {
            getJson(ssMovieUrl(key, q), { headers: { 'X-API-Key': key } }, function (err) {
                if (!err) { cb('ok'); return; }
                cb(/HTTP 40[13]/.test(String((err && err.message) || '')) ? 'badkey' : 'error');
            });
            return;
        }
        getJson(subdlUrl(key, q, 'EN', true), null, function (err, json) {
            if (err) {
                cb(/HTTP 40[13]/.test(String((err && err.message) || '')) ? 'badkey' : 'error');
                return;
            }
            cb(json && json.status === false ? 'badkey' : 'ok');
        });
    }

    /* ── network ──────────────────────────────────────────────────────── */

    /* Swapped out by the tests.  binary:true gives { bytes }, else { text }. */
    var http = {
        get: function (url, opts, cb) {
            var x;
            try { x = new XMLHttpRequest(); } catch (e) { cb(e); return; }
            try {
                x.open('GET', url, true);
                x.timeout = 15000;
                x.responseType = opts && opts.binary ? 'arraybuffer' : 'text';
                var headers = (opts && opts.headers) || {};
                Object.keys(headers).forEach(function (h) { x.setRequestHeader(h, headers[h]); });
                x.onload = function () {
                    if (x.status < 200 || x.status >= 300) { cb(new Error('HTTP ' + x.status)); return; }
                    if (opts && opts.binary) cb(null, { bytes: new Uint8Array(x.response) });
                    else cb(null, { text: x.responseText });
                };
                x.onerror  = function () { cb(new Error('network error')); };
                x.ontimeout = function () { cb(new Error('timed out')); };
                x.send();
            } catch (e) { cb(e); }
        }
    };
    function setHttp(h) { http = h; }
    function getJson(url, opts, cb) {
        http.get(url, opts, function (err, res) {
            if (err) { cb(err); return; }
            var json;
            try { json = JSON.parse(res.text); }
            catch (e) { cb(new Error('unreadable answer')); return; }
            cb(null, json);
        });
    }
    /* Bytes → text.  TextDecode guesses the way it does for sidecar files,
     * but its guesses stop at the Latin and Cyrillic pages: a windows-1256
     * Arabic file would come out as mojibake.  When the language asked for
     * is Arabic, Persian, Urdu or Hebrew and the bytes are not valid UTF-8,
     * the matching legacy page is forced. */
    var LEGACY_BY_LANG = { ar: 'windows-1256', fa: 'windows-1256', ur: 'windows-1256', he: 'windows-1255' };
    function bytesToText(bytes, lang) {
        var forced = LEGACY_BY_LANG[langKey(lang).split('-')[0]] || '';
        if (typeof TextDecode !== 'undefined' && TextDecode.decode) {
            var probe = TextDecode.decode(bytes);
            var enc = String((probe && probe.encoding) || '').toUpperCase();
            // Already Unicode: forcing another page would only garble it.
            if (/^UTF-(8|16LE|16BE)$/.test(enc) && probe.text != null) return probe.text;
            if (forced) {
                var r = TextDecode.decode(bytes, forced);
                if (r && r.text != null) return r.text;
            }
            if (probe && probe.text != null) return probe.text;
        }
        var s = '';
        for (var i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
        try { return decodeURIComponent(escape(s)); } catch (e) { return s; }
    }

    /* ── the two calls the app makes ──────────────────────────────────── */

    /* opts: { name (file name), lang (code), subdlKey, subsourceKey }
     * cb(err, list, notes) — notes say why a site was skipped or failed, so
     * the screen can explain an empty list instead of just showing it. */
    function search(opts, cb) {
        var q = parse(opts.name);
        var want = String(opts.lang || '');
        var notes = [], results = [], pending = 0, finished = false;
        var timer = null;

        function finish() {
            if (timer) { clearTimeout(timer); timer = null; }
            finished = true;
            score(results, opts.name, q);
            cb(null, results, notes);
        }
        function done() {
            if (finished || pending > 0) return;
            finish();
        }
        var seen = {};
        function add(list, provider) {
            (list || []).forEach(function (c) {
                // Keep only the language that was asked for; a site that
                // ignored the filter must not slip another one through.
                if (want && c.lang && c.lang.toLowerCase() !== want.toLowerCase() &&
                    c.lang.toLowerCase().indexOf(want.toLowerCase()) !== 0) return;
                // The same release turns up more than once (a season pack
                // listed twice); one row is enough.
                if (otherEpisode(c.release || c.name || '', q)) return;
                var k = c.provider + '|' + (c.release || c.name || '') + '|' + (c.hi ? 'hi' : '') + '|' + c.lang;
                if (seen[k]) return;
                seen[k] = 1;
                results.push(c);
            });
        }

        var dlCode = subdlLang(want), ssCode = ssLang(want);
        var jobs = [];
        /* A name that says it is an episode without saying which one cannot
         * be narrowed: the list says so instead of looking certain. */
        if (q.episodeUnknown) notes.push('name:noepisode');

        if (!opts.subdlKey) notes.push('subdl:nokey');
        else if (!dlCode) notes.push('subdl:nolang');
        else jobs.push(function (next) {
            subdlSearch(opts.subdlKey, q, dlCode, function (got, note) {
                if (got.length) add(got, 'subdl');
                if (note) notes.push(note);
                next();
            });
        });

        if (!opts.subsourceKey) notes.push('subsource:nokey');
        else if (!ssCode) notes.push('subsource:nolang');
        else jobs.push(function (next) {
            getJson(ssMovieUrl(opts.subsourceKey, q), { headers: { 'X-API-Key': opts.subsourceKey } },
                function (err, json) {
                    if (err) { notes.push(statusNote('subsource', err)); next(); return; }
                    var movie;
                    try { movie = mapSsMovies(json, q); }
                    catch (e) { notes.push('subsource:error'); next(); return; }
                    if (!movie) { notes.push('subsource:nomatch'); next(); return; }
                    getJson(ssSubsUrl(movie.movieId, ssCode, q),
                        { headers: { 'X-API-Key': opts.subsourceKey } },
                        function (err2, json2) {
                            if (err2) { notes.push(statusNote('subsource', err2)); next(); return; }
                            try { add(mapSsSubs(json2, q, ssCode), 'subsource'); }
                            catch (e) { notes.push('subsource:error'); }
                            next();
                        });
                });
        });

        if (!jobs.length) { cb(null, [], notes); return; }
        pending = jobs.length;
        /* A bad network can hold the list for the better part of a minute:
         * the file-name call plus three title retries plus SubSource.  The
         * budget ends the wait with whatever came back, so the screen can
         * say so instead of spinning (1.0.6). */
        var budget = (opts && opts.deadlineMs) || 30000;
        timer = setTimeout(function () {
            if (finished) return;
            timer = null;
            notes.push('timeout');
            finish();
        }, budget);
        jobs.forEach(function (job) {
            job(function () { pending--; done(); });
        });
    }

    /* The file itself.  cb(err, { text, name, ext }) — text is already
     * decoded and has plain \n line ends, ready to be saved as UTF-8. */
    /* The same lines the app writes, so one log shows the whole path:
     * the query, the site, the file asked for, the answer, the error. */
    function note(msg) {
        try { if (typeof Debug !== 'undefined' && Debug.info) Debug.info('[SUB] ' + msg); }
        catch (e) {}
    }
    function download(c, opts, cb) {
        var q = parse((opts && opts.name) || '');
        note('download from ' + c.provider + ': ' + c.url);
        http.get(c.url, { binary: true, headers: c.provider === 'subsource'
                ? { 'X-API-Key': (opts && opts.subsourceKey) || '' } : {} },
            function (err, res) {
                if (err) { note('download failed: ' + (err.message || err)); cb(err); return; }
                var bytes = res.bytes;
                note('download answered ' + ((bytes && bytes.length) || 0) + ' bytes');
                if (!bytes || !bytes.length) { cb(new Error('empty answer')); return; }
                var name = c.name, ext = c.ext || 'srt';
                if (c.pack || (bytes[0] === 0x50 && bytes[1] === 0x4b)) {
                    var entries;
                    try { entries = ZipRead.read(bytes); }
                    catch (e) { cb(e); return; }
                    // The episode's own file when the pack has one, else the
                    // best-looking subtitle in it.
                    var want = null;
                    if (q.isTv) {
                        var s = q.season, e = q.episode;
                        want = function (n) {
                            var m = /s(\d{1,2})[ ._-]?e(\d{1,3})/i.exec(n) ||
                                    /(?:^|[^0-9])(\d{1,2})x(\d{2,3})(?![0-9])/.exec(n);
                            return m ? (+m[1] === s && +m[2] === e) : false;
                        };
                    }
                    var pick = want ? ZipRead.pickSubtitle(entries, want) : null;
                    if (!pick) {
                        /* Nothing in the pack names this episode.  When the
                         * pack names episodes at all, another one's file is
                         * the wrong answer and saying so is the right one
                         * (1.0.6 test 9).  A pack that names none of them is
                         * all the app can go on, so it takes the best file. */
                        var namesAny = false;
                        for (var ei = 0; ei < entries.length; ei++) {
                            if (episodeOf(entries[ei].name)) { namesAny = true; break; }
                        }
                        if (want && namesAny) { cb(new Error('noepisode')); return; }
                        pick = ZipRead.pickSubtitle(entries);
                    }
                    if (!pick) { cb(new Error('the pack holds no subtitle file')); return; }
                    bytes = pick.data;
                    name = pick.name;
                    var dot = name.lastIndexOf('.');
                    ext = dot < 0 ? 'srt' : name.slice(dot + 1).toLowerCase();
                }
                var text = bytesToText(bytes, (opts && opts.lang) || '');
                if (!text || !text.replace(/\s+/g, '')) { cb(new Error('the file is empty')); return; }
                text = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
                if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);
                cb(null, { text: text, name: name, ext: ext });
            });
    }

    /* The pack warning as data, so the screen owns the words (1.0.8). A pack
     * that names episodes but none of them the playing one is the one case
     * that must never pass silently. */
    function alertFor(notes, q) {
        if (!notes || notes.indexOf('pack:noepisode') < 0) return null;
        return { titleKey: 'subs.nothingApplied', bodyKey: 'subs.packNoEpisodeHint', label: episodeLabel(q) };
    }

    return {
        parse: parse, tokens: tokens, similarity: similarity, stripTags: stripTags, dropGroup: dropGroup,
        episodeOf: episodeOf, otherEpisode: otherEpisode, sameEpisode: sameEpisode, episodeLabel: episodeLabel,
        alertFor: alertFor,
        subdlLang: subdlLang, ssLang: ssLang,
        subdlUrl: subdlUrl, mapSubdl: mapSubdl, titleQueries: titleQueries,
        subdlSearch: subdlSearch,
        ssMovieUrl: ssMovieUrl, ssSubsUrl: ssSubsUrl,
        mapSsMovies: mapSsMovies, mapSsSubs: mapSsSubs,
        score: score, autoPick: autoPick, label: label,
        flat: flat, titleLine: titleLine, tail: tail, statusNote: statusNote,
        testKey: testKey,
        search: search, download: download,
        setHttp: setHttp, bytesToText: bytesToText,
        STRONG: STRONG
    };
})();

// Ignored by the Tizen/browser build; lets Node tests drive the module.
if (typeof module !== 'undefined' && module.exports) module.exports = SubSearch;
