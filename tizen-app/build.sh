#!/usr/bin/env bash
# Package the Megatron web app as a .wgt for Samsung Tizen TV.
#
# Output: dist/megatron.wgt
#
#   bash tizen-app/build.sh --test
#
# builds dist/megatron-test.wgt instead: the same app under a different
# package/app/service ID and the name "Megatron Test", so it installs
# side by side with the real Megatron for trying a build out.  It has
# its own storage and settings; the installed app is untouched.  Only
# the staged copy's config.xml is rewritten — the source keeps the main
# IDs, and a normal build is the release build.
#
# Sign the resulting .wgt with your Samsung distributor cert before installing.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SRC="${ROOT}/tizen-app"
OUT="${ROOT}/dist/megatron.wgt"
TEST_BUILD=0
if [ "${1:-}" = "--test" ] || [ "${MEGATRON_TEST:-}" = "1" ]; then
    TEST_BUILD=1
    OUT="${ROOT}/dist/megatron-test.wgt"
fi

# Use the existing app icon from the native attempt
cp -f "${ROOT}/res/megatron.png" "${SRC}/icon.png"

mkdir -p "${ROOT}/dist"
rm -f "${OUT}"

cd "${SRC}"

# Stage the app files for packaging
stage=$(mktemp -d); trap 'rm -rf "$stage"' EXIT
cp -r config.xml index.html icon.png logo-mark.png assets css js i18n "$stage"/

# One bundled script + minified CSS in the package (scripts/bundle-app.js);
# js/boot.js stays separate in <head>.  The source tree is untouched.
node "${ROOT}/scripts/bundle-app.js" "$stage"

if [ "$TEST_BUILD" = "1" ]; then
    node -e '
        var fs = require("fs"), file = process.argv[1];
        var xml = fs.readFileSync(file, "utf8");
        var swaps = [
            ["package=\"megatrontv\"", "package=\"megatron04\""],
            ["id=\"megatrontv.megatron\"", "id=\"megatron04.test\""],
            ["id=\"megatrontv.smbproxy\"", "id=\"megatron04.smbproxy\""],
            ["<name>Megatron</name>", "<name>Megatron Test</name>"]
        ];
        swaps.forEach(function (pair) {
            if (xml.indexOf(pair[0]) < 0) throw new Error("test build: " + pair[0] + " not in config.xml");
            xml = xml.replace(pair[0], pair[1]);
        });
        fs.writeFileSync(file, xml);
        console.log("test build: megatron04.test (Megatron Test), side by side with the main app");
    ' "$stage/config.xml"
fi

# The service goes in as one function-wrapped file (Tizen 10 runs it in a shared Node 20)
mkdir -p "$stage/service"
node "${ROOT}/scripts/bundle-service.js" "$stage/service/service.js"

if command -v zip >/dev/null 2>&1; then
    ( cd "$stage" && zip -r -X -q "${OUT}" * )
elif command -v python3 >/dev/null 2>&1; then
    ( cd "$stage" && python3 -m zipfile -c "${OUT}" * )
elif command -v python >/dev/null 2>&1; then
    ( cd "$stage" && python -m zipfile -c "${OUT}" * )
fi

# Quick sanity-check: warn if Debug is still enabled in a "release" build
if grep -q '^    var DEBUG    = true;' js/debug.js 2>/dev/null; then
    echo "  (debug telemetry to 192.168.2.22:9999 is ENABLED — flip the flag in js/debug.js to disable for release)"
fi

ls -lh "${OUT}"
echo ""
echo "Sign and install:"
echo "  sdb connect 192.168.2.23"
echo "  sdb install ${OUT}"
