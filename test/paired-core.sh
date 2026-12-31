#!/bin/sh
# Verify a built, unpublished core in an isolated consumer without changing the checkout.
set -eu
cd "$(dirname "$0")/.."
root=$PWD
core=${ALEMONJS_CORE:?Set ALEMONJS_CORE to the built alemonjs package directory}
core=$(cd "$core" && pwd)
test -f "$core/lib/panel.js"
test -f "$core/dist/index.html"
node -e 'const expected=require("./package.json").peerDependencies.alemonjs;
const actual=require(process.argv[1]).version;
if(!require("semver").satisfies(actual,expected))throw Error("Expected alemonjs "+expected+", received "+actual)' "$core/package.json"
dir=$(mktemp -d "${TMPDIR:-/tmp}/console-pair.XXXXXXXX")
trap 'rm -rf -- "$dir"' EXIT
archive=$(cd "$core" && npm pack --ignore-scripts --silent --pack-destination "$dir")
# Yarn Classic can reuse a file dependency from an earlier build of the same version.
digest=$(node -e 'process.stdout.write(require("node:crypto").createHash("sha256").update(require("node:fs").readFileSync(process.argv[1])).digest("hex"))' "$dir/$archive")
mv "$dir/$archive" "$dir/$digest.tgz"
archive="$digest.tgz"
git ls-files -co --exclude-standard -z -- package.json yarn.lock tsconfig.json app.ts lvy.config.ts jsxp.config.tsx src frontend test docs README.md LICENSE > "$dir/files"
tar -cf "$dir/project.tar" --null -T "$dir/files"
cd "$dir"
tar -xf project.tar
node -e 'const p=require("./package.json");p.devDependencies.alemonjs="file:./"+process.argv[1];require("node:fs").writeFileSync("package.json",JSON.stringify(p))' "$archive"
yarn install --ignore-scripts --non-interactive
for file in lib/panel.js lib/application/runtime/event-processor.js lib/application/runtime/event-processor-cycle.js lib/application/runtime/http/routers/router.js; do
  tar -xOf "$archive" "package/$file" | cmp - "node_modules/alemonjs/$file"
done
# Keep the candidate manifest free of the temporary file: dependency.
cp "$root/package.json" package.json
export CONSOLE_VITE_CACHE="$dir/cache"
yarn typecheck
yarn bundle
node --test --test-concurrency=2 test/*.test.mjs
node test/reply-migration-browser.mjs

if test "${CONSOLE_RELEASE_CHECK:-0}" = 1; then
  node test/operations-browser.mjs
  ALEMONJS_CORE="$dir/$archive" CONSOLE_TEST_WORKER=1 sh test/package-consumer.sh
fi
