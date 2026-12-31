#!/bin/sh
# Run after yarn bundle. Test the installed renderer without running install scripts or starting the bot.
set -eu
root=$(pwd)
core=${ALEMONJS_CORE:-$(node -p 'require("./package.json").devDependencies.alemonjs.replace(/^file:/, "")')}
test -f dist/index.html
dir=$(mktemp -d "${TMPDIR:-/tmp}/ac-consumer.XXXXXXXX")
trap 'rm -rf -- "$dir"' EXIT
if test -d "$core"; then
  name=$(cd "$core" && npm pack --silent --ignore-scripts --pack-destination "$dir")
  core="$dir/$name"
elif test -z "${ALEMONJS_CORE:-}" && printf '%s' "$core" | grep -Eq '^[0-9]+[.][0-9]+[.][0-9]+$'; then
  core="alemonjs@$core"
else
  test -f "$core"
  case "$core" in /*) ;; *) core="$root/$core" ;; esac
fi
pkg=$(npm pack --silent --ignore-scripts --pack-destination "$dir")
cp test/package-consumer.mts "$dir/"
cd "$dir"
printf '%s\n' '{"private":true,"type":"module"}' > package.json
npm install --prefer-offline --ignore-scripts --no-audit --no-fund --no-package-lock "$core" "./$pkg"
test -f node_modules/alemonjs-console/dist/index.html
node -p '"Testing installed alemonjs " + require("./node_modules/alemonjs/package.json").version'
"$root/node_modules/.bin/tsc" --noEmit --strict --module NodeNext --target ES2022 --skipLibCheck package-consumer.mts
node --input-type=module <<'JS'
import { socialConversation } from 'alemonjs';
import { registerPanelRuntime } from 'alemonjs/panel';
import * as client from 'alemonjs-console/client';
for (const fn of [socialConversation, registerPanelRuntime, client.getWorkflowHistory, client.listConsoleCatalog,
  client.getRobotStatus, client.getMessageStatistics, client.listStatisticsAccounts, client.listRecent, client.previewLegacyGroup, client.getPushCapabilities]) {
  if (typeof fn !== 'function') throw Error('Missing installed export');
}
console.log('passed installed client types, runtime exports and frontend entry');
process.exit(0);
JS
cd node_modules/alemonjs-console
mkdir test
cp "$root/test/card-render.test.mjs" test/
node --test test/card-render.test.mjs
if test "${CONSOLE_TEST_WORKER:-0}" = 1; then
  cp "$root"/test/*.mjs test/
  node --import ./test/no-addon.mjs --test test/worker.test.mjs
fi
