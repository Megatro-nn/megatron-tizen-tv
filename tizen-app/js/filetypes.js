/* What a file in a USB or SMB listing is, going by its extension, and so
 * what opens it: the player (video, audio), the picture viewer (image), the
 * text viewer (text, which takes in subtitle files too), or the playlist
 * reader (playlist).  Anything else is 'other' and is only listed.
 *
 * Images are the formats the TV's browser engine decodes itself.  HEIC and
 * TIFF are left out on purpose: Chromium can't show them, and listing them
 * as pictures would only lead to a broken image. */

var FileTypes = (function () {
    var KINDS = {
        video:    ['mp4', 'm4v', 'mkv', 'avi', 'mov', 'wmv', 'webm', 'flv', 'ts', 'm2ts',
                   'mpg', 'mpeg', '3gp', 'mpd'],
        audio:    ['mp3', 'aac', 'flac', 'wav', 'ogg', 'oga', 'm4a', 'wma', 'opus'],
        image:    ['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp'],
        text:     ['txt', 'log', 'nfo', 'md', 'srt', 'vtt', 'ass', 'ssa', 'smi', 'sami', 'sub',
                   'json', 'xml', 'csv', 'ini', 'cfg', 'conf', 'yml', 'yaml'],
        playlist: ['m3u', 'm3u8', 'pls']
    };
    var byExt = {};
    Object.keys(KINDS).forEach(function (k) {
        KINDS[k].forEach(function (e) { byExt[e] = k; });
    });

    function ext(name) {
        var s = String(name || '');
        var slash = s.lastIndexOf('/');
        if (slash >= 0) s = s.slice(slash + 1);
        var dot = s.lastIndexOf('.');
        return dot < 0 ? '' : s.slice(dot + 1).toLowerCase();
    }

    /* 'video' | 'audio' | 'image' | 'text' | 'playlist' | 'other' */
    function kind(name) { return byExt[ext(name)] || 'other'; }

    /* A dot-prefixed entry no listing should show.  macOS writes an
     * AppleDouble companion ("._movie.mp4", a few KB of Finder metadata)
     * next to every file it copies to a FAT/exFAT stick or an SMB share,
     * plus .DS_Store, .Spotlight-V100, .Trashes and .fseventsd; Mac and Linux
     * file managers hide dot entries too.  Going by the extension alone,
     * "._movie.mp4" looks like a video and fails to play.  Settings → Show
     * hidden files (showHidden) lists them anyway. */
    function isHidden(name) {
        var s = String(name || '');
        var slash = s.lastIndexOf('/');
        if (slash >= 0) s = s.slice(slash + 1);
        return s.charAt(0) === '.';
    }

    /* Goes to the player, and so into the folder's next / prev list. */
    function isPlayable(name) {
        var k = kind(name);
        return k === 'video' || k === 'audio';
    }

    /* Does a browser list this kind under Settings → File browser shows?
     * 'media' is how the browsers always were: folders, video, audio and
     * playlists, nothing else. */
    function shown(filter, k) {
        if (filter !== 'media') return true;
        return k === 'dir' || k === 'video' || k === 'audio' || k === 'playlist';
    }

    /* The picture in a music folder that stands for the album, by the names
     * music players look for (cover.jpg, folder.jpg, front.png, Windows
     * Media Player's AlbumArt_….jpg …), best first.  names: the folder's file
     * names.  Returns one of them, or null. */
    var ART_NAMES = ['cover', 'folder', 'front', 'album', 'albumart'];
    function folderArt(names) {
        var best = null, bestRank = Infinity;
        for (var i = 0; i < (names || []).length; i++) {
            var n = String(names[i]);
            if (kind(n) !== 'image') continue;
            var base = n.slice(0, n.lastIndexOf('.')).toLowerCase();
            var rank = ART_NAMES.indexOf(base);
            if (rank < 0 && /^albumart/.test(base)) rank = ART_NAMES.length + (/large$/.test(base) ? 0 : 1);
            if (rank >= 0 && rank < bestRank) { bestRank = rank; best = n; }
        }
        return best;
    }

    /* ── Episode companions ──────────────────────────────────────────
     * The picture and subtitle files that belong to a video (or song) in
     * the same folder: "S01E01.jpg", "S01E01-thumb.jpg", "S01E01-poster.png",
     * "S01E01-fanart.jpg", "S01E01.en.srt".  With Settings → Hide episode
     * pictures & subtitles on, a listing leaves those files out and the
     * best picture becomes the episode's thumbnail instead; a picture or
     * subtitle that matches nothing in the folder is an ordinary file and
     * stays listed.  Clearart, logos, banners and disc art are not episode
     * pictures: they neither hide nor stand in as a thumbnail.
     *
     * Thumbnail rank, best first: -thumb, the same name, -poster, -fanart.
     * Subtitles hide only when the player's own pairing (SubMatch) gave
     * them to a file in this folder — language tags and the loose matches
     * included, files from a Subs subfolder excluded (they were never in
     * this listing).  Without pairing information (DLNA titles) the strict
     * name rule applies: the video's name, or its name plus dot-tags.
     *
     * companions(entries, pairedSubs) is pure and map-based (one pass to
     * index the playable stems, one over the pictures/subtitles), so a
     * folder of thousands costs no more per row than a folder of ten.
     * entries: [{ name, isDir, kind? }] — kind may be supplied when the
     * name carries no extension (DLNA titles).  pairedSubs, when given, is
     * the flat list of subtitle entries pairing produced for this folder
     * ({ name, dir?, video?, loose? }); when omitted, each entry's own
     * `subtitles` list is collected instead.
     * Returns { hidden: [entryIndex…], thumbFor: {videoIndex: imageIndex},
     *           thumbKind: {videoIndex: 'thumb'|'exact'|'poster'|'fanart'} }. */
    var SUBTITLE_EXTS = ['srt', 'vtt', 'ass', 'ssa', 'smi', 'sami', 'txt'];
    function isSubtitle(name) { return SUBTITLE_EXTS.indexOf(ext(name)) >= 0; }

    /* The name without its extension — but only when the extension is one
     * we know, so a DLNA title like "Movie.2019" keeps its whole name. */
    function stem(name) {
        var s = String(name || '');
        var slash = s.lastIndexOf('/');
        if (slash >= 0) s = s.slice(slash + 1);
        var e = ext(s);
        return (e && (byExt[e] || SUBTITLE_EXTS.indexOf(e) >= 0))
            ? s.slice(0, s.length - e.length - 1) : s;
    }
    function entryKind(e) {
        if (e.isDir) return 'dir';
        return (e.kind && KINDS[e.kind]) ? e.kind : kind(e.name);
    }
    var THUMB_SUFFIX = { thumb: 0, thumbnail: 0, poster: 2, fanart: 3 };
    var THUMB_KIND = ['thumb', 'exact', 'poster', 'fanart'];
    var IMAGE_EXT_RANK = { jpg: 0, jpeg: 0, png: 1, webp: 2, gif: 3, bmp: 4 };

    function companions(entries, pairedSubs) {
        entries = entries || [];
        var playableByStem = {}, i, e, k;
        for (i = 0; i < entries.length; i++) {
            e = entries[i];
            k = entryKind(e);
            if (k === 'video' || k === 'audio') {
                var st = stem(e.name).toLowerCase();
                (playableByStem[st] = playableByStem[st] || []).push(i);
            }
        }
        var hidden = {}, thumbFor = {}, thumbRank = {};
        function offerThumb(videoIdx, imageIdx, rank) {
            var cur = thumbFor[videoIdx];
            if (cur === undefined || rank < thumbRank[videoIdx] ||
                (rank === thumbRank[videoIdx] &&
                 (IMAGE_EXT_RANK[ext(entries[imageIdx].name)] || 9) <
                 (IMAGE_EXT_RANK[ext(entries[cur].name)] || 9))) {
                thumbFor[videoIdx] = imageIdx;
                thumbRank[videoIdx] = rank;
            }
        }
        for (i = 0; i < entries.length; i++) {
            e = entries[i];
            if (entryKind(e) !== 'image') continue;
            var base = stem(e.name).toLowerCase(), targets = null, rank = 1;
            if (playableByStem[base]) {
                targets = playableByStem[base];
            } else {
                var m = /^(.*)[-_. ](thumb|thumbnail|poster|fanart)$/.exec(base);
                if (m && playableByStem[m[1]]) {
                    targets = playableByStem[m[1]];
                    rank = THUMB_SUFFIX[m[2]];
                }
            }
            if (!targets) continue;
            hidden[i] = true;
            for (var t = 0; t < targets.length; t++) offerThumb(targets[t], i, rank);
        }
        /* Subtitles: the pairing the player already made, else strict names. */
        var paired = pairedSubs;
        if (!paired) {
            paired = [];
            entries.forEach(function (en) {
                (en.subtitles || []).forEach(function (s) { paired.push(s); });
            });
        }
        if (paired.length) {
            var pairedNames = {};
            paired.forEach(function (s) {
                if (s && !s.dir && !s.video && s.name)
                    pairedNames[String(s.name).toLowerCase()] = true;
            });
            for (i = 0; i < entries.length; i++) {
                e = entries[i];
                if (!e.isDir && isSubtitle(e.name) &&
                    pairedNames[String(e.name).toLowerCase()]) hidden[i] = true;
            }
        } else {
            for (i = 0; i < entries.length; i++) {
                e = entries[i];
                if (e.isDir || !isSubtitle(e.name)) continue;
                var sbase = stem(e.name).toLowerCase(), hit = !!playableByStem[sbase];
                if (!hit) {
                    /* "Film.en.srt": the stem continues a video's with a dot. */
                    var dot = sbase.indexOf('.');
                    while (!hit && dot > 0) {
                        hit = !!playableByStem[sbase.slice(0, dot)];
                        dot = sbase.indexOf('.', dot + 1);
                    }
                }
                if (hit) hidden[i] = true;
            }
        }
        var thumbKind = {};
        Object.keys(thumbFor).forEach(function (v) { thumbKind[v] = THUMB_KIND[thumbRank[v]]; });
        return {
            hidden: Object.keys(hidden).map(Number).sort(function (a, b) { return a - b; }),
            thumbFor: thumbFor,
            thumbKind: thumbKind
        };
    }

    /* Mark a listing in place: each playable entry gains _companionThumb
     * (the picture entry to draw, or null) and _companionThumbKind; each
     * matched picture/subtitle gains _isCompanion.  Callers filter on
     * _isCompanion only when the hide setting is on — the thumbnail is
     * used either way.  Run it on the unfiltered listing, so the picture
     * is found even when the browser filter would hide pictures. */
    function applyCompanions(entries, pairedSubs) {
        var comp = companions(entries, pairedSubs), hideSet = {};
        comp.hidden.forEach(function (i) { hideSet[i] = true; });
        (entries || []).forEach(function (e, i) {
            e._isCompanion = !!hideSet[i];
            var ti = comp.thumbFor[i];
            e._companionThumb = ti === undefined ? null : entries[ti];
            e._companionThumbKind = ti === undefined ? null : comp.thumbKind[i];
        });
        return comp;
    }

    var ICONS = { dir: '📁', video: '🎬', audio: '🎵', image: '📷', text: '📄', playlist: '📋', other: '▫' };
    function icon(k) { return ICONS[k] || ICONS.other; }

    return { ext: ext, kind: kind, isHidden: isHidden, isPlayable: isPlayable, shown: shown,
             folderArt: folderArt, icon: icon, isSubtitle: isSubtitle,
             companions: companions, applyCompanions: applyCompanions };
})();

// Ignored by the Tizen/browser build; lets Node tests drive the module.
if (typeof module !== 'undefined' && module.exports) module.exports = FileTypes;
