#!/usr/bin/env bash
# Offline tests for the launcher gate in ci-e2e.sh: bash scripts/launcher-gate.test.sh
# Only the gate block runs, against a FAKE adb. No device or emulator is used.
# The FallbackHome line is copied from a CI run. The launcher and ANR lines combine that
# line format with window titles seen in CI logs; the Application Error title comes from
# Android 15 source. Those lines have not been captured as shown.
set -euo pipefail

here=$(cd "$(dirname "$0")" && pwd)
script="$here/ci-e2e.sh"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
mkdir "$tmp/bin"

cat > "$tmp/bin/adb" <<'FAKE'
#!/usr/bin/env bash
# Each dumpsys call takes the next word of $STEPS; the last one repeats
focus() { printf 'WINDOW MANAGER DISPLAY CONTENTS\n  mCurrentFocus=%s\n  mFocusedApp=x\n' "$1"; }
window() { echo "Window{d871367 u0 $1}"; }
launcher=com.android.launcher3/com.android.launcher3.uioverrides.QuickstepLauncher
echo "$*" >> calls
case "$*" in
  "shell dumpsys window displays")
    read -r -a steps <<< "$STEPS"
    n=$(grep -c dumpsys calls)
    i=$((n > ${#steps[@]} ? ${#steps[@]} - 1 : n - 1))
    case ${steps[$i]} in
      launcher) focus "$(window $launcher)" ;;
      fallback) focus "$(window com.android.settings/com.android.settings.FallbackHome)" ;;
      anr) focus "$(window 'Application Not Responding: com.android.launcher3')" ;;
      crash) focus "$(window 'Application Error: com.android.systemui')" ;;
      errorwindow) focus "$(window 'com.example/.ErrorActivity Error')" ;;
      errortext) echo "Error: something went wrong" ;;
      null) focus null ;;
      twolines) focus "$(window $launcher)"; focus "$(window $launcher)" ;;
      empty) : ;;
      trailing) focus "$(window $launcher) extra" ;;
      offline) echo "error: device offline" >&2; exit 1 ;;
      partial) focus "$(window $launcher)"; exit 1 ;;
      hang) exec sleep 100 ;;
      stubborn) trap '' TERM; exec sleep 100 ;;
    esac
    ;;
  "logcat -d "*)
    case ${LOGCAT:-ok} in
      ok) echo "fake logcat" ;;
      fail) exit 1 ;;
      hang) trap '' TERM; exec sleep 100 ;;
    esac
    ;;
  *) exit 64 ;;
esac
FAKE
chmod +x "$tmp/bin/adb"

# The production constants, then the short ones used here
for constant in GATE_SECONDS=180 GATE_INTERVAL_SECONDS=2 GATE_COMMAND_SECONDS=10 GATE_KILL_SECONDS=2 GATE_REQUIRED=3; do
  grep -qx "$constant" "$script" || { echo "FAIL: expected $constant in ci-e2e.sh"; exit 1; }
done
{
  grep -E '^(fail|note)\(\)' "$script"
  sed -n '/^# BEGIN launcher gate$/,/^# END launcher gate$/p' "$script" |
    sed 's/^GATE_SECONDS=180$/GATE_SECONDS=8/; s/^GATE_INTERVAL_SECONDS=2$/GATE_INTERVAL_SECONDS=0/
         s/^GATE_COMMAND_SECONDS=10$/GATE_COMMAND_SECONDS=3/'
} > "$tmp/gate.sh"

failures=0
# run <name> <steps> [VAR=value...]; sets code, seconds, out and dir
run() {
  local name=$1 steps=$2 started=$SECONDS
  shift 2
  dir="$tmp/$name"
  mkdir -p "$dir/artifacts"
  code=0
  (cd "$dir" && env -i PATH="$tmp/bin:/usr/bin:/bin" SYSTEMROOT="${SYSTEMROOT:-}" STEPS="$steps" "$@" \
    bash -c 'set -euo pipefail
      [ "$(command -v adb)" = "$1/bin/adb" ] || exit 99
      source "$1/gate.sh"
      wait_for_launcher
      echo CONTINUED' _ "$tmp") > "$dir/out" 2>&1 || code=$?
  seconds=$((SECONDS - started))
  out=$(cat "$dir/out")
}
check() { # description, command...
  local what=$1
  shift
  if "$@"; then echo "  ok   $what"; else
    echo "  FAIL $what (exit $code, ${seconds}s)"
    sed 's/^/       /' "$dir/out"
    failures=$((failures + 1))
  fi
}
has() { grep -qF -- "$1" <<< "$out"; }
hasnt() { ! has "$1"; }
polls() { grep -c dumpsys "$dir/calls"; }

echo "placeholder to launcher"
run placeholder "fallback fallback launcher"
check "passes" test "$code" = 0
check "script continues" has CONTINUED
check "three launcher polls after the placeholders" test "$(polls)" = 5
check "transition printed once" test "$(grep -c FallbackHome <<< "$out")" = 1
check "no adb warning" hasnt ::warning::

echo "offline to launcher"
run offline "offline offline launcher"
check "passes" test "$code" = 0
check "shows the adb error" has "adb unavailable (exit 1) error: device offline"
check "warns about the failures" has "::warning::gate: adb failed or timed out 2 time(s)"

for dialog in "anr:Application Not Responding: com.android.launcher3" "crash:Application Error: com.android.systemui"; do
  echo "${dialog%%:*} dialog"
  run "${dialog%%:*}" "fallback ${dialog%%:*}"
  check "fails with exit 1" test "$code" = 1
  check "names the dialog" has "::error::launcher gate: dialog: ${dialog#*:}"
  check "fails at once" test "$(polls)" = 2
  check "saves logcat" grep -qx "fake logcat" "$dir/artifacts/gate-logcat.txt"
  check "script stops" hasnt CONTINUED
done

echo "never ready"
run never fallback
check "fails with exit 1" test "$code" = 1
check "reason has the last state" has "not ready within 8s; last state: waiting, focus on com.android.settings"
check "stops at the deadline" test "$seconds" -le 9
check "saves the last dump" grep -q FallbackHome "$dir/artifacts/focus-gate.txt"

for kind in hang stubborn; do
  echo "$kind command (deadline enforcement)"
  run "$kind" "$kind"
  check "fails with exit 1" test "$code" = 1
  check "reports the timeout" has "last state: adb timed out"
  # 8 s deadline; one second of slack for whole-second measurement
  check "stops at the deadline" test "$seconds" -le 9
done

for kind in errorwindow errortext null twolines empty trailing partial; do
  echo "not ready: $kind"
  run "$kind" "$kind"
  check "fails at the deadline, not at once" has "not ready within 8s"
  check "never counted as ready or as a dialog" hasnt "passed after"
  check "not treated as a dialog" hasnt "launcher gate: dialog"
done

echo "flickering focus"
run flicker "launcher launcher fallback launcher launcher offline launcher launcher null launcher launcher launcher"
check "passes only on the third in a row" test "$code:$(polls)" = 0:12
run flicker-forever "launcher launcher fallback launcher launcher fallback launcher launcher fallback"
check "two in a row never pass" test "$code" = 1

echo "diagnostics fail after the gate fails"
for mode in fail hang; do
  run "logcat-$mode" anr LOGCAT=$mode
  check "$mode: same reason and exit code" test "$code" = 1
  check "$mode: names the dialog" has "::error::launcher gate: dialog: Application Not Responding"
  check "$mode: says the dump failed" has "gate: logcat dump failed"
  check "$mode: bounded" test "$seconds" -le 9
done

echo "placement"
dir="$tmp/placement"; mkdir -p "$dir"; : > "$dir/out"; code=0; seconds=0
gate_line=$(grep -n '^wait_for_launcher$' "$script" | cut -d: -f1)
# The first top-level command that runs adb
adb_line=$(grep -nE '^(timeout [0-9]+ adb|\[ "\$\(timeout [0-9]+ adb|adb )' "$script" | head -1 | cut -d: -f1)
check "gate runs before any other adb command" test "$gate_line" -lt "$adb_line"

if [ "$failures" -gt 0 ]; then echo "$failures check(s) failed"; exit 1; fi
echo "all checks passed"
