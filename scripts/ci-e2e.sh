#!/usr/bin/env bash
# Runs inside the emulator step of .github/workflows/e2e.yml. Expects $APK and $ANDROID_HOME.
set -euo pipefail
mkdir -p artifacts
appium_pid=""
logcat_pid=""
fail() { echo "::error::$*"; exit 1; }

cleanup() {
  status=$?
  trap - EXIT
  set +e
  timeout 30 adb exec-out screencap -p > artifacts/final-screen.png
  if [ -n "$appium_pid" ]; then
    kill "$appium_pid" 2>/dev/null
    for _ in $(seq 10); do kill -0 "$appium_pid" 2>/dev/null || break; sleep 1; done
    kill -9 "$appium_pid" 2>/dev/null
    wait "$appium_pid" 2>/dev/null
  fi
  if [ -n "$logcat_pid" ]; then
    kill "$logcat_pid" 2>/dev/null
    wait "$logcat_pid" 2>/dev/null
  fi
  exit "$status"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

# Verify the emulator, then that wdio.conf.js selects it
echo "ANDROID_SERIAL=${ANDROID_SERIAL:-<unset>}"
[ "${ANDROID_SERIAL:-}" = emulator-5554 ] || fail "unexpected ANDROID_SERIAL"
timeout 30 adb devices
[ "$(timeout 30 adb get-state)" = device ] || fail "emulator not ready"
[ "$(timeout 30 adb shell getprop ro.build.version.sdk | tr -d '\r')" = 35 ] || fail "not API 35"
node -e 'const u = require("./wdio.conf.js").config.capabilities[0]["appium:udid"];
console.log("selectDevice() returned " + u);
process.exit(u === "emulator-5554" ? 0 : 1)'

# Record what this run used
image="$ANDROID_HOME/system-images/android-35/default/x86_64"
record() {
  echo "runner image: ${ImageOS:-?} ${ImageVersion:-?}"
  node --version
  java -version
  adb version
  "$ANDROID_HOME/emulator/emulator" -version | sed -n 1,3p
  cat "$image/source.properties"
  for p in ro.build.fingerprint ro.product.cpu.abi ro.product.locale; do
    echo "$p=$(timeout 30 adb shell getprop "$p")"
  done
  timeout 30 adb shell wm size
  timeout 30 adb shell wm density
}
record 2>&1 | tee artifacts/environment.txt || true
grep -q '^Pkg.Revision=2' "$image/source.properties" ||
  echo "::warning::system image revision differs from the baseline (2)"

adb logcat -v threadtime > artifacts/logcat.txt 2>&1 &
logcat_pid=$!

timeout 180 adb install "$APK"
version=$(timeout 30 adb shell dumpsys package de.danoeh.antennapod |
  sed -n 's/^ *versionName=//p' | sed -n 1p | tr -d '\r')
echo "installed versionName=$version" | tee -a artifacts/environment.txt
[ "$version" = 3.13.0 ] || fail "wrong AntennaPod version"

./node_modules/.bin/appium --address 127.0.0.1 --port 4723 --log-timestamp --log-no-colors \
  > artifacts/appium.log 2>&1 &
appium_pid=$!
ready=0
for _ in $(seq 60); do
  kill -0 "$appium_pid" 2>/dev/null || fail "Appium exited; see appium.log"
  curl -fs --max-time 2 http://127.0.0.1:4723/status >/dev/null && { ready=1; break; }
  sleep 1
done
[ "$ready" = 1 ] || fail "Appium not ready after 60 attempts"

set +e
timeout --kill-after=30s 10m ./node_modules/.bin/wdio run ./wdio.conf.js 2>&1 |
  tee artifacts/wdio-console.log
codes=("${PIPESTATUS[@]}")
set -e
[ "${codes[0]}" -eq 0 ] || exit "${codes[0]}"   # 124 means the run timed out
exit "${codes[1]}"
