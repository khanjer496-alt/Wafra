#!/usr/bin/env bash
# Exercise a fresh Release app with the SDK and runtime that enforce UIScene.
set -euo pipefail
app="${1:?path to simulator app}"
out="${2:?path for evidence}"
mkdir -p "$out"
bundle="$(/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "$app/Info.plist")"
test "$bundle" = app.wafra.ios
test -s "$app/main.jsbundle"
python3 - "$app/Info.plist" <<'PY'
import plistlib,re,sys
with open(sys.argv[1], 'rb') as f:
    info = plistlib.load(f)
sdk = re.fullmatch(r'iphonesimulator([0-9]+)(?:\.[0-9]+)*', info['DTSDKName'])
if not sdk or int(sdk.group(1)) < 27:
    sys.exit('Expected a simulator app built against iOS 27 or newer')
configs = info['UIApplicationSceneManifest']['UISceneConfigurations']['UIWindowSceneSessionRoleApplication']
if not any(c.get('UISceneDelegateClassName') for c in configs):
    sys.exit('No application scene delegate in the built product')
print('Simulator SDK', info['DTSDKName'])
PY

# Select a concrete iPhone from the runner. Never use a connected physical phone.
sdk="$(xcrun --sdk iphonesimulator --show-sdk-version)"
udid="$(xcrun simctl list devices available -j | python3 -c '
import json,re,sys
sdk = tuple(map(int, sys.argv[1].split(".")[:2]))
phones = []
for runtime, devices in json.load(sys.stdin)["devices"].items():
    match = re.search(r"[.]iOS-(\d+)-(\d+)(?:-\d+)?$", runtime)
    if not match or int(match.group(1)) < 27:
        continue
    version = tuple(map(int, match.groups()))
    for d in devices:
        if d["name"].startswith("iPhone ") and d["state"] == "Shutdown":
            phones.append((version == sdk, version <= sdk, "Pro" in d["name"], version, d["name"], d["udid"]))
if not phones:
    sys.exit("No available iOS 27+ iPhone simulator")
version, name, udid = max(phones)[-3:]
print(name, version, file=sys.stderr)
print(udid)
' "$sdk")"
trap 'xcrun simctl shutdown "$udid" || true' EXIT
xcrun simctl bootstatus "$udid" -b
xcrun simctl install "$udid" "$app"
for pass in first relaunch; do
  launch="$(xcrun simctl launch "$udid" "$bundle")"
  pid="${launch##* }"
  [[ "$pid" =~ ^[1-9][0-9]*$ ]]
  sleep 15
  xcrun simctl io "$udid" screenshot "$out/$pass.png"
  if ! kill -0 "$pid" 2>/dev/null; then
    echo "::error::Wafra exited during $pass launch"
    exit 1
  fi
  xcrun simctl terminate "$udid" "$bundle"
  echo "Wafra completed $pass launch"
done
