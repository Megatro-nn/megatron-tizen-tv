/* Focus management + view switching + toast.
 *
 * Focus model: every "focusable" widget has tabindex (or is a <button>/<input>);
 * we manage focus manually because TV WebKit's default focus + arrow-key nav is
 * unreliable.  Each view declares its focus order via DOM order of elements
 * matching the per-view selector. */

var UI = (function () {
    var currentView = null;
    var focusable = [];
    var focusIdx  = 0;
    /* Cached focusable list (1.0.4): rebuilding it on every arrow press
     * meant a querySelectorAll plus an offsetParent layout read per row,
     * which is the lag felt holding Down in a big folder.  The list is
     * rebuilt by refreshFocusables() — every render/overlay path already
     * calls it — and moveFocus() only re-checks that the scope (view or
     * overlay) is still the one the cache was built for. */
    var focusableScope = null;
    var focusableValid = false;
    var focusedEl = null;
    /* Browse-list fast path state, measured once per refresh. */
    var browseRows = [], browseStart = -1, browseCols = 1, browsePrefix = 0;
    var scrollCacheParent = null, scrollCacheList = null;

    var FOCUSABLE_SELECTOR =
        'button, input, [tabindex="0"], .tile, .ctrl, .preset, ' +
        '.browse-list li, .track-section li:not(.muted)';

    /* Where the cursor was in a view marked data-remember-focus, by view id.
     * Coming back to that view puts it there again instead of on the
     * data-focus element: Back out of Settings lands on the Settings tile,
     * not on Recently Played (issue #174). */
    var lastFocus = {};

    /* The remembered element when it can still take the cursor, else null. */
    function usable(el) {
        return el && el.offsetParent !== null && !el.classList.contains('hidden') ? el : null;
    }

    function showView(id) {
        if (currentView && currentView.hasAttribute && currentView.hasAttribute('data-remember-focus')) {
            var was = currentView.querySelector('.focused');
            if (was) lastFocus[currentView.id] = was;
        }
        var views = document.querySelectorAll('.view');
        for (var i = 0; i < views.length; i++) views[i].classList.add('hidden');
        var v = document.getElementById(id);
        if (!v) return;
        v.classList.remove('hidden');
        currentView = v;
        document.documentElement.setAttribute('data-view', id);
        refreshFocusables();
        // A marked element that is hidden (the Recently Played tile with
        // the list switched off, issue #142) doesn't take the cursor.
        var marked = v.querySelectorAll('[data-focus]'), initial = null;
        for (var m = 0; m < marked.length && !initial; m++)
            if (!marked[m].classList.contains('hidden') && marked[m].offsetParent !== null) initial = marked[m];
        var target = usable(lastFocus[id]) || initial || firstWidget();
        // Nothing here can take the cursor (the player before its controls
        // come up): take it off the view just hidden, or OK would still
        // activate a row of a list that is no longer on screen (issue #178).
        if (target) focusOn(target); else clearFocus();
    }

    function clearFocus() {
        if (focusedEl) { focusedEl.classList.remove('focused'); focusedEl = null; return; }
        var prev = document.querySelectorAll('.focused');
        for (var p = 0; p < prev.length; p++) prev[p].classList.remove('focused');
    }

    /* The first focusable that isn't a text field.  A view that opened on
     * a field opened the on-screen keyboard with it on older firmware: the
     * playlist's filter field sits first in the browse view, so every
     * group of channels came up behind the keyboard (issue #126).  A view
     * that should start on a field says so with data-focus. */
    function firstWidget() {
        for (var i = 0; i < focusable.length; i++)
            if (focusable[i].tagName !== 'INPUT') return focusable[i];
        return null;
    }

    function currentScope() {
        var picker    = document.getElementById('picker');
        var trackMenu = document.getElementById('track-menu');
        var errorOv   = document.getElementById('error-overlay');
        if (picker    && !picker.classList.contains('hidden'))    return picker;
        if (errorOv   && !errorOv.classList.contains('hidden'))   return errorOv;
        if (trackMenu && !trackMenu.classList.contains('hidden')) return trackMenu;
        return currentView;
    }

    function refreshFocusables() {
        /* Scope focusables to whichever modal/overlay is currently visible,
         * falling back to currentView for the normal case.  Without this the
         * picker (#picker) and other body-level overlays would never appear
         * in the focusable list because currentView.querySelectorAll can't
         * reach them. */
        var scope = currentScope();
        focusableScope = scope;
        focusableValid = true;
        focusable = scope
            ? Array.prototype.slice.call(scope.querySelectorAll(FOCUSABLE_SELECTOR))
            : [];
        focusable = focusable.filter(function (el) {
            return !el.classList.contains('hidden') && el.offsetParent !== null;
        });
        measureBrowse();
    }

    /* The cached list, rebuilt only if the scope changed under us (an
     * overlay opened or closed without a refresh call) or the focused
     * element left the document. */
    function ensureFocusables() {
        if (!focusableValid || focusableScope !== currentScope() ||
            (focusedEl && document.contains && !document.contains(focusedEl)))
            refreshFocusables();
    }

    /* Rows of #browse-list within the focusable list, and the grid column
     * count, measured once here so an arrow press is index arithmetic.
     * Full-width folder-play bars above the tiles are a prefix the grid
     * maths must not cross; moves touching them use the geometric search. */
    function measureBrowse() {
        browseRows = []; browseStart = -1; browseCols = 1; browsePrefix = 0;
        for (var i = 0; i < focusable.length; i++) {
            var el = focusable[i];
            if (el.tagName === 'LI' && el.parentNode && el.parentNode.id === 'browse-list') {
                if (browseStart < 0) browseStart = i;
                browseRows.push(el);
            }
        }
        if (!browseRows.length) return;
        /* Rows must be one contiguous run for index maths to be sound. */
        if (browseStart + browseRows.length > focusable.length ||
            focusable[browseStart + browseRows.length - 1] !== browseRows[browseRows.length - 1]) {
            browseRows = []; browseStart = -1; return;
        }
        while (browsePrefix < browseRows.length &&
               browseRows[browsePrefix].classList.contains('folder-play')) browsePrefix++;
        var list = browseRows[0].parentNode;
        if (!/\bvm-(large|small|tiles)\b/.test(list.className)) return;
        var first = browseRows[browsePrefix];
        if (!first) return;
        var top = first.offsetTop, cols = 0;
        for (var j = browsePrefix; j < browseRows.length; j++) {
            if (browseRows[j].offsetTop !== top) break;
            cols++;
        }
        browseCols = Math.max(1, cols);
    }

    /* Rows appended by a chunked render join the cache in place, so the
     * next arrow press doesn't pay a full rebuild.  Only sound while the
     * browse rows are the tail of the focusable list; otherwise the cache
     * is dropped and the next press rebuilds it. */
    function addBrowseRows(rows) {
        if (!rows || !rows.length) return;
        if (!focusableValid || focusableScope !== currentScope() ||
            browseStart < 0 || browseStart + browseRows.length !== focusable.length) {
            focusableValid = false;
            return;
        }
        for (var i = 0; i < rows.length; i++) {
            focusable.push(rows[i]);
            browseRows.push(rows[i]);
        }
        measureBrowse();
    }

    function focusOn(el) {
        if (!el) return;
        // Clear .focused from everywhere, not just current focusables, so the
        // class doesn't leak across overlays.
        clearFocus();
        el.classList.add('focused');
        focusedEl = el;
        // Leaving a text field takes the on-screen keyboard down with it.  A
        // list row can't hold DOM focus itself, so without this the field
        // kept it (and the keyboard) while the cursor was visibly on a row,
        // and OK went to the keyboard instead of the row (issue #126).
        var active = document.activeElement;
        if (active && active !== el && active.tagName === 'INPUT') {
            try { active.blur(); } catch (e) {}
        }
        // A text field takes the cursor locked: a read-only field does not
        // raise the on-screen keyboard, whatever the firmware makes of the
        // use.keypad.without.useraction metadata.  OK unlocks it (app.js,
        // issue #174).
        if (el.tagName === 'INPUT' && active !== el) el.readOnly = true;
        el.focus({ preventScroll: false });
        focusIdx = focusable.indexOf(el);
        if (focusIdx < 0) focusIdx = 0;

        // A row of a scrolling list goes to the middle of the list, as far
        // as the list's ends allow.  Not scrollIntoView({ block: 'center' }):
        // Tizen 4.0 takes any options object as alignToTop.
        // The scrolling ancestor, not just the parent: a Settings row sits in
        // its section group, and the thing that scrolls is .settings-content
        // further up (1.0.6 test 4).
        var list = null;
        if (scrollCacheParent === el.parentNode) {
            list = scrollCacheList;
            if (list && !(list.scrollHeight > list.clientHeight)) list = null;
        } else {
            for (var a = el.parentNode; a && a.nodeType === 1 && a !== document.body; a = a.parentNode) {
                var oy = getComputedStyle(a).overflowY;
                if (/auto|scroll/.test(oy) && a.scrollHeight > a.clientHeight) { list = a; break; }
            }
            scrollCacheParent = el.parentNode;
            scrollCacheList = list;
        }
        if (list) {
            var top = el.getBoundingClientRect().top - list.getBoundingClientRect().top
                    - list.clientTop + list.scrollTop;
            list.scrollTop = centredScrollTop(top, el.offsetHeight, list.clientHeight, list.scrollHeight);
            return;
        }
        // Generic "scroll into view" so settings rows / picker items / etc.
        // always stay visible when navigated to.
        try { el.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (e) {}
    }

    /* Put the cursor on row of a list just drawn (default: the first row). */
    function focusInList(list, row) {
        refreshFocusables();
        focusOn(row || list.firstElementChild);
    }

    /* Return the scrollTop that puts a row (offset top, height) in the
     * middle of a list view px high and content px long, clamped to the
     * scroll range. */
    function centredScrollTop(top, height, view, content) {
        var t = top + height / 2 - view / 2;
        return Math.round(Math.max(0, Math.min(t, content - view)));
    }

    /* Target row index for an arrow move inside #browse-list: a row
     * index, -1 when the geometric search would certainly find nothing,
     * or null to fall through to it (edges that leave the list,
     * folder-play bars).  Pure, so tests can pin the edge behaviour. */
    function browseTarget(idx, n, cols, prefix, dir) {
        if (cols <= 1) {
            if (dir === 'down') return idx + 1 < n ? idx + 1 : -1;
            if (dir === 'up')   return idx > 0 ? idx - 1 : null;
            return -1;          /* full-width rows: nothing left or right */
        }
        if (idx < prefix) return null;
        var rel = idx - prefix, count = n - prefix;
        var row = Math.floor(rel / cols);
        var lastRow = Math.floor((count - 1) / cols);
        if (dir === 'left')  return rel === 0 ? null : idx - 1;
        if (dir === 'right') return idx + 1 >= n ? -1 : idx + 1;
        if (dir === 'down') {
            if (row >= lastRow) return -1;
            /* Into a short last row, land on its last tile when the column
             * has no tile there — where the geometric search landed. */
            return Math.min(idx + cols, n - 1);
        }
        return row === 0 ? null : idx - cols;   /* up: row 0 leaves the list */
    }

    function browseFastMove(current, dir) {
        if (!browseRows.length || current.tagName !== 'LI' ||
            !current.parentNode || current.parentNode.id !== 'browse-list') return null;
        var idx = focusable.indexOf(current) - browseStart;
        if (idx < 0 || idx >= browseRows.length || browseRows[idx] !== current) return null;
        var target = browseTarget(idx, browseRows.length, browseCols, browsePrefix, dir);
        if (target === null) return null;
        if (target < 0) return false;
        focusOn(browseRows[target]);
        return true;
    }

    /* Geometric next-element search by direction.  Returns true if focus
     * moved geometrically, false otherwise.
     *
     * A candidate has to lie wholly past the focused element's edge, not just
     * have its centre past it: a full-width field sits "left of" a button
     * below it by centre, which made Left jump from the URL field down to
     * Play (issue #115).  Among those, one that shares a row (Left/Right) or
     * column (Up/Down) with the focused element beats one that doesn't.
     *
     * At an edge, a plain list or row wraps round (last entry → first); a
     * grid, like the URL screen's buttons and chips, stops there.
     * When `noWrap` is set, returns false without touching focus instead —
     * useful for callers that want to scroll a container instead. */
    var EDGE_SLACK = 8;   // px two neighbours' borders/shadows may overlap by

    function moveFocus(dir, noWrap) {
        ensureFocusables();
        if (!focusable.length) return false;
        var current = (focusedEl && focusable.indexOf(focusedEl) >= 0)
            ? focusedEl
            : (document.querySelector('.focused') || focusable[focusIdx] || focusable[0]);
        var fast = browseFastMove(current, dir);
        if (fast !== null) return fast;
        var cr = current.getBoundingClientRect();
        var vertical = dir === 'up' || dir === 'down';

        // Distance from the focused element's edge in `d`'s direction to the
        // near edge of r; negative when r isn't past it.
        function gapTowards(d, r) {
            switch (d) {
                case 'up':    return cr.top - r.bottom;
                case 'down':  return r.top - cr.bottom;
                case 'left':  return cr.left - r.right;
                default:      return r.left - cr.right;
            }
        }
        // How far r sits off the focused element's row/column: 0 when they
        // overlap across the direction of travel.
        function offAxis(r) {
            return vertical
                ? Math.max(0, r.left - cr.right, cr.left - r.right)
                : Math.max(0, r.top - cr.bottom, cr.top - r.bottom);
        }
        function centreOffset(r) {
            return vertical
                ? Math.abs((r.left + r.right) / 2 - (cr.left + cr.right) / 2)
                : Math.abs((r.top + r.bottom) / 2 - (cr.top + cr.bottom) / 2);
        }

        var best = null, bestScore = Infinity;
        for (var i = 0; i < focusable.length; i++) {
            var el = focusable[i]; if (el === current) continue;
            var r = el.getBoundingClientRect();
            var gap = gapTowards(dir, r);
            if (gap < -EDGE_SLACK) continue;
            var off = offAxis(r);
            var score = (off > 0 ? 1e6 : 0) + Math.max(0, gap) + off * 2 + centreOffset(r) * 0.5;
            if (score < bestScore) { bestScore = score; best = el; }
        }

        if (best) { focusOn(best); return true; }
        if (noWrap) return false;

        // Wrap to the far end, but only in a plain list or row: every element
        // has to straddle the focused one's centre line.  (Overlapping isn't
        // enough — everything overlaps a full-width field.)
        var back = { up: 'down', down: 'up', left: 'right', right: 'left' }[dir];
        var mid = vertical ? (cr.left + cr.right) / 2 : (cr.top + cr.bottom) / 2;
        var wrap = null, wrapGap = -Infinity;
        for (var j = 0; j < focusable.length; j++) {
            var w = focusable[j]; if (w === current) continue;
            var wr = w.getBoundingClientRect();
            if (vertical ? (wr.left > mid || wr.right < mid) : (wr.top > mid || wr.bottom < mid)) return false;
            var g = gapTowards(back, wr);
            if (g > wrapGap) { wrapGap = g; wrap = w; }
        }
        if (wrap) focusOn(wrap);
        return false;
    }

    function activateFocused() {
        /* Look anywhere — picker / track menu / error overlay live outside
         * the current view but still own focus when visible. */
        var el = document.querySelector('.focused');
        if (!el) return false;
        if (el.tagName === 'INPUT') return false;
        el.click();
        return true;
    }

    /* Move focus to the previous/next focusable in DOM order, cycling.
     * Used by the player OSD: Up/Down should walk through the row of round
     * controls regardless of geometry (they're side-by-side, so moveFocus()'s
     * directional search wouldn't find them on Up/Down). */
    function moveFocusCyclic(delta) {
        ensureFocusables();
        if (!focusable.length) return;
        var current = (focusedEl && focusable.indexOf(focusedEl) >= 0)
            ? focusedEl
            : (document.querySelector('.focused') || focusable[focusIdx] || focusable[0]);
        var i = focusable.indexOf(current);
        if (i < 0) i = 0;
        var next = focusable[(i + delta + focusable.length) % focusable.length];
        focusOn(next);
    }

    /* Toast: brief on-screen message. */
    var toastTimer = null;
    function toast(msg) {
        var t = document.getElementById('toast');
        t.textContent = msg;
        t.classList.remove('hidden');
        clearTimeout(toastTimer);
        toastTimer = setTimeout(function () { t.classList.add('hidden'); }, 2000);
    }

    return {
        showView:          showView,
        focusOn:           focusOn,
        focusInList:       focusInList,
        centredScrollTop:  centredScrollTop,
        browseTarget:      browseTarget,
        moveFocus:         moveFocus,
        moveFocusCyclic:   moveFocusCyclic,
        activateFocused:   activateFocused,
        refreshFocusables: refreshFocusables,
        addBrowseRows:     addBrowseRows,
        toast:             toast,
        get currentView() { return currentView; }
    };
})();

// Ignored by the Tizen/browser build; lets Node tests require these helpers.
if (typeof module !== 'undefined' && module.exports) module.exports = UI;
