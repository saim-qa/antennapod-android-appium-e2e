#!/usr/bin/env bash
# Runs inside the emulator step of .github/workflows/e2e.yml. Expects $APK and $ANDROID_HOME.
set -euo pipefail
mkdir -p artifacts
appium_pid=""
logcat_pid=""
events_pid=""
events_stream=never-started
events_dump_exit=not-run
adb_timed_out=0
tests_passed=0
started=$SECONDS
fail() { echo "::error::$*"; exit 1; }

# Observe-only diagnostics: they report, and must never change the exit status
note() { echo "$*" | tee -a artifacts/observations.txt; }
diagnose() {
  timeout --kill-after=2 10 node scripts/diagnostics.js "$@" 2>&1 | tee -a artifacts/observations.txt
  local code=${PIPESTATUS[0]}
  [ "$code" = 0 ] || note "::warning::diagnostics: the parser failed (exit $code); nothing was concluded"
  return 0
}
observe_focus() {
  local file="artifacts/focus-$1.txt" code
  # One timeout is enough delay before the tests
  if [ "$1" = before-tests ] && [ "$adb_timed_out" = 1 ]; then
    note "::warning::focus $1: not observed, skipped after an earlier adb timeout"
    return 0
  fi
  timeout --kill-after=2 5 adb shell dumpsys window displays > "$file" 2>&1 < /dev/null
  code=$?
  case $code in 124 | 137) adb_timed_out=1 ;; esac
  diagnose focus "$1" "$((SECONDS - started))" "$code" "$file"
}
check_events_stream() {
  if ! kill -0 "$events_pid" 2>/dev/null; then
    note "::warning::events: the stream is not running before the tests"
  elif [ ! -s artifacts/events.txt ]; then
    note "::warning::events: the stream has written nothing before the tests"
  else
    note "events: the stream is running before the tests"
  fi
  return 0
}
dump_events() {
  timeout --kill-after=2 5 adb logcat -b events -v threadtime -d \
    > artifacts/events-final.txt 2> artifacts/events-final.err < /dev/null
  events_dump_exit=$?
}
stop_events_stream() {
  if ! kill -0 "$events_pid" 2>/dev/null; then
    wait "$events_pid" 2>/dev/null
    events_stream="exited:$?"
    return 0
  fi
  events_stream=running
  kill "$events_pid" 2>/dev/null
  for _ in $(seq 10); do kill -0 "$events_pid" 2>/dev/null || break; sleep 0.2; done
  kill -9 "$events_pid" 2>/dev/null
  wait "$events_pid" 2>/dev/null
  return 0
}

# BEGIN launcher gate
# Blocks until the launcher has had focus for several polls in a row. The emulator can
# report boot complete while first-boot setup is still running.
GATE_SECONDS=180
GATE_INTERVAL_SECONDS=2
GATE_COMMAND_SECONDS=10
GATE_KILL_SECONDS=2
GATE_REQUIRED=3

now_ms() {
  local microseconds=${EPOCHREALTIME//[!0-9]/}
  NOW_MS=$((10#$microseconds / 1000))
}

# Sets GATE_STATE from a successful "dumpsys window displays". Anything not recognised
# is not ready. Only the two exact dialog titles Android sets count as a dialog.
classify_focus() {
  local values
  local launcher='^Window\{[0-9a-f]+ u0 com\.android\.launcher3/com\.android\.launcher3\.uioverrides\.QuickstepLauncher\}$'
  local dialog='^Window\{[0-9a-f]+ u[0-9]+ (Application (Not Responding|Error): [^{}[:space:]]+)\}$'
  local window='^Window\{[0-9a-f]+ u[0-9]+ ([^{}]+)\}$'
  mapfile -t values < <(sed -n 's/\r$//; s/^[[:space:]]*mCurrentFocus=//p' "$1")
  if [ "${#values[@]}" -ne 1 ]; then
    GATE_STATE="unreadable (${#values[@]} mCurrentFocus lines)"
  elif [[ ${values[0]} =~ $launcher ]]; then
    GATE_STATE=launcher
  elif [[ ${values[0]} =~ $dialog ]]; then
    GATE_STATE="dialog: ${BASH_REMATCH[1]}"
  elif [[ ${values[0]} =~ $window ]]; then
    GATE_STATE="waiting, focus on ${BASH_REMATCH[1]}"
  elif [ "${values[0]}" = null ]; then
    GATE_STATE="waiting, no window has focus"
  else
    GATE_STATE="unreadable (unexpected mCurrentFocus value)"
  fi
}

# Bounded, and its own failure never replaces the gate's reason
gate_fail() {
  timeout --kill-after=2 5 adb logcat -d -v threadtime -b main,system,crash,events \
    > artifacts/gate-logcat.txt 2>&1 < /dev/null ||
    note "gate: logcat dump failed (exit $?)" || true
  fail "launcher gate: $1"
}

wait_for_launcher() {
  local dump=artifacts/focus-gate.txt start deadline left limit pause code line
  local previous="" consecutive=0 adb_failures=0 elapsed=0
  GATE_STATE="no observation"
  now_ms
  start=$NOW_MS
  deadline=$((start + GATE_SECONDS * 1000))
  while true; do
    # No command or sleep may run past the deadline, including the time to kill it
    now_ms
    left=$((deadline - NOW_MS - GATE_KILL_SECONDS * 1000))
    # A poll given only milliseconds would time out and hide the real last state
    [ "$left" -ge 1000 ] || break
    limit=$((GATE_COMMAND_SECONDS * 1000))
    if [ "$left" -lt "$limit" ]; then limit=$left; fi
    printf -v limit '%d.%03d' $((limit / 1000)) $((limit % 1000))
    # Written to a file, not captured: a child holding a pipe open could outlast the timeout
    code=0
    timeout --kill-after="$GATE_KILL_SECONDS" "$limit" adb shell dumpsys window displays \
      > "$dump" 2>&1 < /dev/null || code=$?
    case $code in
      0) classify_focus "$dump" ;;
      124 | 137) GATE_STATE="adb timed out" ;;
      *)
        line=""
        IFS= read -r line < "$dump" || true
        GATE_STATE="adb unavailable (exit $code) ${line%$'\r'}"
        ;;
    esac
    if [ "$code" -ne 0 ]; then adb_failures=$((adb_failures + 1)); fi

    now_ms
    elapsed=$(((NOW_MS - start) / 1000))
    if [ "$GATE_STATE" != "$previous" ]; then
      note "gate +${elapsed}s: $GATE_STATE"
      previous=$GATE_STATE
    fi
    case $GATE_STATE in
      launcher) consecutive=$((consecutive + 1)) ;;
      dialog:*) gate_fail "$GATE_STATE" ;;
      *) consecutive=0 ;;
    esac
    if [ "$consecutive" -ge "$GATE_REQUIRED" ]; then
      note "gate: passed after ${elapsed}s"
      if [ "$adb_failures" -gt 0 ]; then
        note "::warning::gate: adb failed or timed out $adb_failures time(s) before the launcher was ready"
      fi
      return 0
    fi

    now_ms
    pause=$((GATE_INTERVAL_SECONDS * 1000))
    left=$((deadline - NOW_MS))
    if [ "$left" -lt "$pause" ]; then pause=$left; fi
    if [ "$pause" -gt 0 ]; then
      printf -v pause '%d.%03d' $((pause / 1000)) $((pause % 1000))
      sleep "$pause"
    fi
  done
  gate_fail "not ready within ${GATE_SECONDS}s; last state: $GATE_STATE"
}
# END launcher gate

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
  local logcat_state=never-started
  if [ -n "$logcat_pid" ]; then
    logcat_state=exited
    kill -0 "$logcat_pid" 2>/dev/null && logcat_state=running
  fi
  if [ -n "$logcat_pid" ]; then
    kill "$logcat_pid" 2>/dev/null
    wait "$logcat_pid" 2>/dev/null
  fi
  if [ -n "$events_pid" ]; then
    if [ "$tests_passed" = 1 ]; then observe_focus after-tests; else observe_focus at-exit; fi
    dump_events
    stop_events_stream
    diagnose report "$events_stream" "$events_dump_exit" "$logcat_state" \
      artifacts/events.txt artifacts/events-final.txt artifacts/logcat.txt
  else
    note "::warning::events: capture never started; nothing can be concluded about ANRs, crashes or keys"
  fi
  exit "$status"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

# Verify the emulator, then that wdio.conf.js selects it
echo "ANDROID_SERIAL=${ANDROID_SERIAL:-<unset>}"
[ "${ANDROID_SERIAL:-}" = emulator-5554 ] || fail "unexpected ANDROID_SERIAL"
# Before any other adb command: they fail if the device drops during first boot
wait_for_launcher
timeout 30 adb devices
[ "$(timeout 30 adb get-state)" = device ] || fail "emulator not ready"
[ "$(timeout 30 adb shell getprop ro.build.version.sdk | tr -d '\r')" = 35 ] || fail "not API 35"
node -e 'const u = require("./wdio.conf.js").config.capabilities[0]["appium:udid"];
console.log("selectDevice() returned " + u);
process.exit(u === "emulator-5554" ? 0 : 1)'

# Continuous capture starts only after the launcher gate. logcat first prints what is
# still buffered, but anything already overwritten is lost: startup coverage is not
# guaranteed.
note "events: capture starts after the launcher gate; earlier records only if still buffered"
adb logcat -b events -v threadtime > artifacts/events.txt 2> artifacts/events.err < /dev/null &
events_pid=$!
observe_focus script-start || true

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

check_events_stream || true
observe_focus before-tests || true

set +e
timeout --kill-after=30s 10m ./node_modules/.bin/wdio run ./wdio.conf.js 2>&1 |
  tee artifacts/wdio-console.log
codes=("${PIPESTATUS[@]}")
set -e
if [ "${codes[0]}" -eq 0 ]; then tests_passed=1; fi
[ "${codes[0]}" -eq 0 ] || exit "${codes[0]}"   # 124 means the run timed out
exit "${codes[1]}"
