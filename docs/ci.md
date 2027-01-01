# CI

This guide describes the GitHub Actions setup that runs the Appium tests on an Android emulator: what a run does, what it leaves behind and what to check when changing it.

Three files make up the setup:

- [e2e.yml](../.github/workflows/e2e.yml), the workflow. It prepares the runner and the APK and starts the emulator.
- [ci-e2e.sh](../scripts/ci-e2e.sh), the script that runs while the emulator is up. It waits for the launcher, installs AntennaPod, starts Appium and runs the tests.
- [diagnostics.js](../scripts/diagnostics.js), which reports what was on screen and what Android logged.

## When it runs and what it checks

The workflow has one trigger, `workflow_dispatch`, so it runs only when someone starts it: open the repository's Actions tab, select **e2e** and click **Run workflow**. Pushes and pull requests do not start it. A green commit history therefore says nothing about whether the tests were run against a commit.

A passing run shows that, on a freshly created emulator, AntennaPod 3.13.0 installs and the six tests in `test/specs/` pass. The scenarios are described in the [test plan](../test-plans/navigation.md). It does not cover physical devices, other Android versions or other app versions.

The job runs on a GitHub-hosted `ubuntu-24.04` runner with read-only access to the repository, and checkout does not keep the Git credentials. Runs for the same branch share a concurrency group, and a new run does not cancel one in progress.

The job goes through these stages in order:

1. Check out the repository, set up Node 24.24.0 and Java 21, and run `npm ci`, which installs exactly what `package-lock.json` lists, including Appium and the UiAutomator2 driver.
2. Download and verify the AntennaPod APK.
3. Enable KVM, the Linux kernel's virtualisation support, so the x86_64 emulator runs with hardware acceleration.
4. Start the emulator and run `ci-e2e.sh` on it.
5. Upload the logs, whether or not the earlier steps passed.

## The APK

The tests need a specific AntennaPod build, and the repository does not contain it. The workflow downloads `de.danoeh.antennapod_3130095.apk` from F-Droid, trying the main repository first and then the archive, where F-Droid moves older versions.

Two checks follow, against values stored in `e2e.yml`:

- `APK_SHA256`: `sha256sum` confirms that the file is byte for byte the one the workflow expects.
- `APK_CERT_SHA256`: `apksigner` verifies the APK's signature and prints the signing certificate's digest, which must match.

While the file hash is pinned, the certificate check adds little, because an identical file has an identical signature. It matters when the APK is updated: the hash has to be replaced with a new one, and the certificate check then confirms that the new file is signed with the same key as the old one.

The verified file is kept in the workspace, and `ci-e2e.sh` installs it with `adb install`. The script then reads the installed version name and stops unless it is `3.13.0`. The APK is not uploaded with the logs; `apk-signer.txt`, the output of `apksigner`, is.

This step calls `apksigner` from build tools 37.0.0 before the emulator action has run, so it depends on the runner image providing that version.

## Starting the emulator

### What the action does

The workflow uses an emulator action with these inputs: API level 35, the `default` system image (no Google apps), `x86_64`, the `pixel_6` hardware profile, an AVD (Android Virtual Device, the emulator's definition) named `e2e`, and port 5554.

The action installs the SDK packages, creates the AVD and starts the emulator headless. Its defaults apply to everything not listed: 2 cores, software rendering, no snapshot and a boot timeout of 600 seconds. It then asks for the `sys.boot_completed` property every 2 seconds until Android reports that it has booted, turns animations off, and runs the script with `ANDROID_SERIAL=emulator-5554`. The emulator is shut down afterwards, whether the script passed or failed.

### Why the action is a fork

```yaml
- uses: saim-qa/android-emulator-runner@98accaf26c42e2cdb82412d9018d55b8c6e78415 # v2.38.0-no-keyevent
```

This is [android-emulator-runner](https://github.com/ReactiveCircus/android-emulator-runner) v2.38.0 with one line removed. The original sends `adb shell input keyevent 82` after boot, and that key press was linked to launcher ANRs (the "isn't responding" dialog) at startup. The [startup investigation](ci-startup-investigation.md) has the evidence and its [limitations](ci-startup-investigation.md#limitations).

The reference is a full commit SHA, which always names the same code. A branch or tag can be moved, and the next run would then execute something else without any change in this repository. The comment after the SHA is a label for readers and has no effect.

### Booted is not the same as ready

`sys.boot_completed` says that Android has finished booting. On a first boot, setup can still be running at that point, and the launcher, the app that draws the home screen, may not have a window yet. In CI runs the focused window was sometimes still `FallbackHome`, a placeholder from Android's Settings app, when the script began checking.

The launcher-readiness gate in `ci-e2e.sh` waits for the launcher before anything else uses the emulator:

| Behaviour | Detail |
|---|---|
| What it reads | The `mCurrentFocus` line of `adb shell dumpsys window displays`, the window that currently has focus according to the window manager |
| How often | Every 2 seconds |
| Passes | After three consecutive readings of the launcher's `QuickstepLauncher` window |
| Fails at once | If the focused window is titled `Application Not Responding: ...` or `Application Error: ...` |
| Keeps waiting | On any other window, no window, an unexpected value, or an `adb` error or timeout. Each of these resets the count |
| Gives up | After 180 seconds |
| Per command | Each `adb` call is limited to 10 seconds, or less near the deadline |

The job log gets a `gate +Ns:` line each time the observed state changes. On failure the gate saves a dump of the Android logs to `gate-logcat.txt` and stops the script with an error that starts `launcher gate:`.

Three readings are required because one is not enough: in one CI run the first reading showed the launcher and the next showed an ANR dialog.

The gate only observes. It does not close dialogs, restart the emulator or retry, and it cannot prevent a startup failure. A pass means the launcher had focus for those readings, not that it will stay healthy.

## After the gate

Once the gate passes, the script:

1. Checks that the device is `emulator-5554`, is in the `device` state, runs API 35, and is the one `wdio.conf.js` selects.
2. Starts capturing Android's event log, then records the focused window.
3. Writes runner, tool and image details to `environment.txt`.
4. Starts capturing the main log, installs the APK (limited to 180 seconds) and checks the version.
5. Starts Appium on `127.0.0.1:4723` and polls its `/status` endpoint up to 60 times, a second apart.
6. Runs the tests.

## Diagnostics

The diagnostics are there to explain a failure. They never change whether a job passes: if the parser itself fails, the script prints a warning and continues.

### What is captured

Android keeps several log buffers in memory. Two captures run from after the gate until the script ends:

- `events.txt`, the `events` buffer, which holds structured records such as `am_anr` and `am_crash`.
- `logcat.txt`, the default buffers, which hold the ordinary text log.

The focused window is recorded when the script starts, before the tests, and after them. When the script ends, it also dumps the events buffer once more (`events-final.txt`), in case the running capture stopped early.

`diagnostics.js` then writes its findings to `observations.txt` and the job log:

- ANR and crash records, labelled by process (AntennaPod, launcher, System UI, Android system, the Appium helper apps, or other). Records seen in both event files are counted once.
- `Dropping KEY event because there is no focused window` lines.
- Focus observations that differ from what is expected: the launcher before the tests, AntennaPod after passing tests.
- Whether the capture can be trusted. If a stream stopped, a file is empty, the final dump failed or the boot marker (`boot_progress_ams_ready`) is missing, it reports the capture as incomplete.

### Limits

- Neither continuous capture runs before the gate passes. When a capture starts, `logcat` first prints what is still in the buffer, but anything already overwritten is lost.
- If the gate fails, those captures never start. `observations.txt` says so, and `gate-logcat.txt` is the log to read.
- "No ANR or crash records" means none were found in what was captured. It does not prove none happened.
- The dropped-key line does not identify who sent the key.

### Offline tests

Two test files check the diagnostic logic and the gate without a device:

```powershell
node --test scripts/diagnostics.test.js
& "$env:ProgramFiles\Git\bin\bash.exe" scripts/launcher-gate.test.sh
```

The second command runs the gate test in Git Bash. If Git is installed somewhere else, change the path.

The first tests `diagnostics.js` by giving its functions made-up input, written from the Android 15 source formats, and checking what comes back. It covers:

- Labelling ANR and crash records by process, including names that only look alike: `de.danoeh.antennapod.test` is not counted as AntennaPod.
- Ignoring lines that only mention an ANR or crash, ignoring a line that was cut short, and counting a malformed record as unparsed.
- Counting a record once when two captures contain it, while keeping different records separate.
- Finding the boot marker and dropped-key lines.
- Reading the focused window. A failed or timed-out `adb` command is never reported as a healthy screen, and ANR and error dialogs produce warnings.
- Reporting incomplete captures and missing files without claiming that nothing happened. One test runs the script from the command line for this.

Passing would show that the code handles these inputs as intended. It would not show what a real emulator prints.

The second extracts the gate from `ci-e2e.sh` and runs it against a fake `adb`, with shorter time limits. It covers delayed and flickering focus, both dialog types, `adb` errors and hangs, the deadline, and that the gate comes before any other `adb` command. It needs Bash 5, which Git for Windows provides, and several cases wait out an 8-second deadline.

The CI workflow does not run either file. Run them yourself after changing `diagnostics.js` or the gate.

## How the script runs the tests

```bash
timeout --kill-after=30s 10m ./node_modules/.bin/wdio run ./wdio.conf.js 2>&1 |
  tee artifacts/wdio-console.log
```

`tee` shows the output in the job log and saves it. A pipeline normally reports only the last command's exit status, so here a test failure would be hidden behind a successful `tee`. The script reads Bash's `PIPESTATUS` array, which holds each command's status, and exits with the WebdriverIO status when it is not zero, otherwise with `tee`'s. It switches `set -e` off around the pipeline so that a failure does not end the script before the status is read.

A status of 124 means the 10-minute limit was reached. Each test also has Mocha's 60-second limit, and element waits default to 10 seconds. No test or spec-file retries are configured.

A cleanup function runs when the script exits, including on failure. It takes `final-screen.png`, stops Appium and the log captures, writes the diagnostic report and passes the original exit status on.

## Artifacts

The last step uploads the `artifacts/` directory as `e2e-logs-<attempt>` with `if: always()`, and keeps it for 14 days. To get it, open the run on the Actions tab and download it from the **Artifacts** section (you need to be signed in to GitHub), or use `gh run download <run-id>`.

Which files are present depends on how far the job got:

| File | Contents | Present |
|---|---|---|
| `apk-signer.txt` | Signing certificate details | Once the APK was downloaded and passed the hash check |
| `focus-gate.txt` | Last window dump read by the gate | Once the gate ran |
| `observations.txt` | Gate states and diagnostic findings | Once the script ran. Read this first |
| `gate-logcat.txt` | Android logs at the moment of failure | Only if the gate failed |
| `final-screen.png` | Screen when the script ended | Once the script ran, if the device still responded |
| `environment.txt` | Runner, Node, Java, `adb`, system image, device and app versions | After the gate and device checks passed |
| `events.txt`, `events-final.txt`, `.err` files | Event log captures | After the gate and device checks passed |
| `logcat.txt` | Main Android log | After the gate and device checks passed |
| `focus-*.txt` | Window dumps at each observation | After the gate and device checks passed |
| `appium.log` | Appium server log | If Appium was started |
| `wdio-console.log` | Test output | If the tests were started |

Not included:

- There is no screenshot or page source taken when an individual test fails. `final-screen.png` shows the end of the run, which may differ from the screen at the failed assertion.
- There is no video.
- The emulator version is only in the job log (search for `Android emulator version`). The command meant to add it to `environment.txt` currently records a missing-library error instead.

This repository is public, so anyone signed in to GitHub can download these artifacts while they are retained. The logs can contain screen contents and Appium session IDs. The emulator is new and has no accounts, but do not treat the logs as private, and review files before copying them anywhere else.

## Troubleshooting

Start with the name of the failed step and the last `::error::` line in the job log.

| Symptom | Likely area | Where to look |
|---|---|---|
| `curl` errors, `antennapod.apk: FAILED`, `unexpected signer` or `apksigner 37.0.0 not found` | APK download or verification | Log of the "Download and verify AntennaPod" step |
| Failure before any `gate` line, such as a boot timeout | Emulator creation or boot | Emulator step log |
| `launcher gate: dialog: ...` | An ANR or error dialog at startup | `gate-logcat.txt`, `final-screen.png` |
| `launcher gate: not ready within 180s; last state: ...` | The launcher never got focus, or `adb` stayed unavailable. The last state says which | Gate lines, `focus-gate.txt` |
| `emulator not ready`, `device offline` during install, `not API 35` | `adb` or the emulator | Job log, `logcat.txt` |
| `wrong AntennaPod version` | APK and expected version disagree | `environment.txt` |
| `Appium exited` or `Appium not ready` | Appium server did not start | `appium.log` |
| Tests fail before their first step, with session errors | Appium session creation or UiAutomator2 | `wdio-console.log`, `appium.log` |
| An assertion or "element wasn't found" | A test failure, or something covering the app | `wdio-console.log`, then `final-screen.png`, `focus-at-exit.txt` and `observations.txt` |

Do not assume from "element wasn't found" that a selector is wrong. In one early run, all six tests failed that way because a launcher ANR dialog covered AntennaPod.

These are pointers from the implementation and the failures seen so far. Several of these categories have never occurred in this project's runs.

## Maintenance

### Where versions are set

| What | Where | Notes |
|---|---|---|
| Runner image | `runs-on` in `e2e.yml` | The label is fixed; GitHub updates the image behind it |
| GitHub actions | `uses:` lines in `e2e.yml` | All pinned by commit SHA |
| Node and Java | `e2e.yml` | Node must satisfy `engines` in `package.json` |
| Appium, driver, WebdriverIO | `package.json` and `package-lock.json` | `npm ci` uses the exact locked versions. `ws` has an override |
| APK file, hash and certificate | `e2e.yml` | Change together with the version check |
| Expected app version `3.13.0` | `ci-e2e.sh` | |
| Android API 35 | `api-level` in `e2e.yml`; the API check and image path in `ci-e2e.sh` | |
| Emulator port and serial | `emulator-port` in `e2e.yml`; `emulator-5554` in `ci-e2e.sh` | |
| Launcher window name | Gate in `ci-e2e.sh`, and `diagnostics.js` | Specific to this system image |
| Build tools 37.0.0 | `e2e.yml`, and inside the emulator action | |

The emulator, platform tools and system image are not pinned. The action installs what the stable channel offers. The script warns if the system image revision is not 2, but continues.

### Changing versions

- AntennaPod: update the file name, hash, and version check. Confirm the certificate digest still matches, and investigate if it does not. Check selectors and empty-state text on the new version.
- API level or system image: expect the launcher window name, and possibly the log formats, to differ. If the name changes, the gate will wait 180 seconds and fail. Update the gate, diagnostics and both test files.
- npm packages: update the lockfile, then run the suite.

In each case run the offline tests where they apply, then the workflow. Startup failures can be intermittent, so one green run is weak evidence about startup reliability.

### Updating the emulator action

First check whether upstream still sends the key event. If it no longer does, or offers a setting to turn it off, go back to the upstream action.

If a fork is still needed:

1. Start from the new upstream release commit.
2. Delete the `input keyevent 82` call from `src/emulator-manager.ts`, then rebuild with `npm run build`. GitHub runs the committed JavaScript in `lib/`, so editing only the TypeScript changes nothing, and editing only `lib/` means the next build puts the line back.
3. Run the fork's `npm test` and `npm run lint`, and compare with upstream to confirm the deletion is the only change.
4. Commit and push, then put the new full SHA in `e2e.yml` and update the comment beside it.
5. Read the new release's changes to SDK installation and defaults, then run the workflow repeatedly before relying on it.

Keep the fork repository public and do not delete it while the workflow refers to it.
