/* Bundle the web app's scripts for packaging (1.0.4):
 *     node scripts/bundle-app.js <stage-dir>
 *
 * The stage dir is build.sh's copy of tizen-app/.  Every <script> in
 * index.html except js/boot.js (which must run in <head>, before first
 * paint, to avoid a theme flash) is concatenated in exactly the order
 * index.html lists them into js/app.bundle.min.js, the individual files
 * are dropped from the package, and the staged index.html points at the
 * bundle.  The source tree keeps one file per module for development.
 *
 * "Minified" here is deliberately conservative: comments are stripped
 * (they are a large share of these files) and the CSS is whitespace-
 * collapsed, but identifiers are never mangled — the modules expose
 * globals (UI, Settings, Player…) to each other — and no syntax is
 * rewritten, so ES5 stays ES5 for required_version 4.0.  There is no
 * terser dependency to fetch: the build stays offline and reproducible
 * with the Node build.sh already needs.  The bundle is syntax-checked
 * with vm before it is written; a parse failure fails the build.
 */
'use strict';
var fs = require('fs'), path = require('path'), vm = require('vm');


/* Strip // and block comments, preserving strings, template literals
 * and regex literals exactly.  A block comment becomes a space (or a
 * newline, when it contained one, so ASI line terminators survive). */
function stripJsComments(src) {
    var out = [], i = 0, n = src.length;
    var last = '';        /* last significant character emitted */
    var lastWord = '';    /* last identifier/keyword emitted */
    function regexAllowed() {
        if (!last) return true;
        if (/[A-Za-z0-9_$]/.test(last))
            return /^(return|typeof|case|delete|void|in|instanceof|new|throw|else|do)$/.test(lastWord);
        return last !== ')' && last !== ']' && last !== '}' &&
               last !== '"' && last !== "'" && last !== '`';
    }
    while (i < n) {
        var c = src[i], d = src[i + 1] || '';
        if (c === '/' && d === '/') {
            while (i < n && src[i] !== '\n') i++;
            continue;
        }
        if (c === '/' && d === '*') {
            var end = src.indexOf('*/', i + 2);
            if (end < 0) end = n - 2;
            var body = src.slice(i, end + 2);
            out.push(body.indexOf('\n') >= 0 ? '\n' : ' ');
            i = end + 2;
            continue;
        }
        if (c === '"' || c === "'" || c === '`') {
            var q = c, start = i;
            i++;
            while (i < n) {
                if (src[i] === '\\') { i += 2; continue; }
                if (q === '`' && src[i] === '$' && src[i + 1] === '{') {
                    /* Template substitution: copy through the matching brace,
                     * honouring nested strings/templates. */
                    var depth = 1; i += 2;
                    while (i < n && depth > 0) {
                        var t = src[i];
                        if (t === '"' || t === "'" || t === '`') {
                            var tq = t; i++;
                            while (i < n && src[i] !== tq) { if (src[i] === '\\') i++; i++; }
                            i++;
                        } else {
                            if (t === '{') depth++;
                            else if (t === '}') depth--;
                            i++;
                        }
                    }
                    continue;
                }
                if (src[i] === q) { i++; break; }
                i++;
            }
            out.push(src.slice(start, i));
            last = q; lastWord = '';
            continue;
        }
        if (c === '/' && regexAllowed()) {
            var rstart = i, inClass = false;
            i++;
            while (i < n) {
                if (src[i] === '\\') { i += 2; continue; }
                if (src[i] === '[') inClass = true;
                else if (src[i] === ']') inClass = false;
                else if (src[i] === '/' && !inClass) { i++; break; }
                else if (src[i] === '\n') break;   /* not a regex after all */
                i++;
            }
            while (i < n && /[a-z]/i.test(src[i])) i++;   /* flags */
            out.push(src.slice(rstart, i));
            last = '/'; lastWord = '';
            continue;
        }
        out.push(c);
        if (!/\s/.test(c)) {
            if (/[A-Za-z0-9_$]/.test(c)) {
                lastWord = /[A-Za-z0-9_$]/.test(last) ? lastWord + c : c;
            } else lastWord = '';
            last = c;
        }
        i++;
    }
    return out.join('');
}

/* CSS: strip comments, collapse whitespace outside strings.  Spaces
 * around + and - stay (calc() needs them); spaces around structural
 * punctuation go. */
function minifyCss(src) {
    var out = [], i = 0, n = src.length, pendingSpace = false;
    function emit(text) {
        if (pendingSpace && out.length) {
            var prev = out[out.length - 1].slice(-1);
            var next = text.charAt(0);
            if (!/[{:;,>~}]/.test(prev) && !/[{:;,>~}]/.test(next)) out.push(' ');
        }
        pendingSpace = false;
        out.push(text);
    }
    while (i < n) {
        var c = src[i], d = src[i + 1] || '';
        if (c === '/' && d === '*') {
            var end = src.indexOf('*/', i + 2);
            i = end < 0 ? n : end + 2;
            pendingSpace = true;
            continue;
        }
        if (c === '"' || c === "'") {
            var start = i; i++;
            while (i < n && src[i] !== c) { if (src[i] === '\\') i++; i++; }
            i++;
            emit(src.slice(start, i));
            continue;
        }
        if (/\s/.test(c)) { pendingSpace = true; i++; continue; }
        emit(c);
        i++;
    }
    return out.join('').trim() + '\n';
}

function main(stage) {
    var indexPath = path.join(stage, 'index.html');
    var index = fs.readFileSync(indexPath, 'utf8');
    var tagRe = /<script src="(js\/[A-Za-z0-9_.-]+\.js)"><\/script>/g;
    var scripts = [], m;
    while ((m = tagRe.exec(index)) !== null) scripts.push(m[1]);
    var bundleScripts = scripts.filter(function (s) { return s !== 'js/boot.js'; });
    if (!bundleScripts.length) throw new Error('bundle-app: no scripts found in index.html');

    var parts = [], totalIn = 0;
    bundleScripts.forEach(function (rel) {
        var src = fs.readFileSync(path.join(stage, rel), 'utf8');
        totalIn += src.length;
        parts.push(stripJsComments(src).replace(/\s+$/, ''));
    });
    var bundle = '/* Megatron, bundled by scripts/bundle-app.js. Do not edit. */\n' +
                 parts.join('\n;\n') + '\n';
    new vm.Script(bundle, { filename: 'app.bundle.min.js' });   /* syntax check */

    var jsDir = path.join(stage, 'js');
    fs.writeFileSync(path.join(jsDir, 'app.bundle.min.js'), bundle);
    bundleScripts.forEach(function (rel) { fs.unlinkSync(path.join(stage, rel)); });

    var replaced = false;
    index = index.replace(tagRe, function (tag, rel) {
        if (rel === 'js/boot.js') return tag;
        if (replaced) return '';
        replaced = true;
        return '<script src="js/app.bundle.min.js"></script>';
    });
    fs.writeFileSync(indexPath, index);

    var cssPath = path.join(stage, 'css', 'style.css');
    var cssIn = fs.readFileSync(cssPath, 'utf8');
    var cssOut = minifyCss(cssIn);
    fs.writeFileSync(cssPath, cssOut);

    console.log('bundled ' + bundleScripts.length + ' scripts: ' +
                totalIn + ' -> ' + bundle.length + ' bytes; css ' +
                cssIn.length + ' -> ' + cssOut.length + ' bytes');
}

if (require.main === module) {
    if (!process.argv[2]) { console.error('usage: node scripts/bundle-app.js <stage-dir>'); process.exit(2); }
    main(process.argv[2]);
}

if (typeof module !== 'undefined' && module.exports)
    module.exports = { stripJsComments: stripJsComments, minifyCss: minifyCss };
