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
            phones.append(("Duo" not in d["name"], version == sdk, version <= sdk,
                           "Pro" in d["name"], version, d["name"], d["udid"]))
if not phones:
    sys.exit("No available iOS 27+ iPhone simulator")
version, name, udid = max(phones)[-3:]
print(name, version, file=sys.stderr)
print(udid)
' "$sdk")"

# ---- Start the simulator and open Wafra twice.
#
# Right after a cold start the simulator can block an install or a launch for
# many minutes, long after it reports that it has started: 5 to 28 minutes in
# healthy CI runs, and in six runs of December 2026 until the whole job was
# stopped. So every simctl command ends with the current try.
xcrun() {
  perl -e 'alarm shift; exec @ARGV or exit 127' "$((deadline > SECONDS ? deadline - SECONDS : 1))" xcrun "$@"
}

shut_down() {
  deadline=$((SECONDS + 120))
  xcrun simctl shutdown "$udid" || true
}
trap shut_down EXIT

capture_screen() {
  # On iPhone Duo the display numbers are assigned at runtime. simctl lists
  # both "(primary-1)" and "(primary)" when it cannot choose one itself.
  local message display
  if message=$(xcrun simctl io "$udid" screenshot "$1" 2>&1); then
    return 0
  fi
  display=$(printf '%s\n' "$message" | sed -En 's/^[[:space:]]*--display=([0-9]+)[[:space:]].*\(primary\).*/\1/p')
  if ! [[ "$display" =~ ^[0-9]+$ ]]; then
    printf '%s\n' "$message" >&2
    return 1
  fi
  xcrun simctl io "$udid" screenshot --display="$display" "$1"
}

open_app() {
  local launch pid captured=0
  launch="$(xcrun simctl launch "$udid" "$bundle")" || return
  pid="${launch##* }"
  [[ "$pid" =~ ^[1-9][0-9]*$ ]] || return
  sleep 15
  capture_screen "$out/$1.png" || captured=$?
  if ! kill -0 "$pid" 2>/dev/null; then
    echo "::error::Wafra exited during $1 launch"
    exit 1
  fi
  [ "$captured" = 0 ] || return "$captured"
  xcrun simctl terminate "$udid" "$bundle" || return
  echo "Wafra completed $1 launch"
}

first_launch() {
  xcrun simctl bootstatus "$udid" -b || return
  echo "Simulator started, ${SECONDS} s in"
  xcrun simctl install "$udid" "$app" || return
  echo "Wafra installed, ${SECONDS} s in"
  open_app first
}

# Only a try that ran out of time gets a second one. A command that fails, or
# an app that exits, ends the check at once.
try_seconds="${WAFRA_SIMULATOR_TRY_SECONDS:-900}"
for try in 1 2; do
  deadline=$((SECONDS + try_seconds))
  if first_launch; then break; fi
  if ((SECONDS < deadline)); then
    echo "::error::Wafra did not complete its first launch"
    exit 1
  fi
  if [ "$try" = 2 ]; then
    echo "::error::The simulator did not open Wafra within $((try_seconds / 60)) minutes, twice"
    exit 1
  fi
  echo "::warning::The simulator did not open Wafra within $((try_seconds / 60)) minutes. Trying once more."
  shut_down
  # CI's simulator holds nothing worth keeping. A developer's may.
  if [ "${CI:-}" = true ]; then xcrun simctl erase "$udid" || true; fi
done

deadline=$((SECONDS + 300))
open_app relaunch
