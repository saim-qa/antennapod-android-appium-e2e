# AntennaPod Android end-to-end tests

Native Android end-to-end tests for [AntennaPod](https://antennapod.org/), written in JavaScript with WebdriverIO 10, Appium 3, UiAutomator2 and Mocha, using the Page Object pattern.

This is an independent testing project. It is not affiliated with or endorsed by AntennaPod.

## What is tested

| Spec | Tests | What it checks |
|---|---|---|
| `test/specs/more-menu.e2e.js` | 5 | Episodes, Downloads, Playback history, Favorites and Statistics, opened from More, each in its empty or zero state (AP-NAV-002A to 002E) |
| `test/specs/navigation.e2e.js` | 1 | The Home, Queue, Inbox and Subscriptions tabs and their empty states (AP-NAV-001) |

The suite has six tests in two spec files. The runs recorded so far had seven tests in three spec files: they also included a connection check (`test.e2e.js`), which has since been removed.

The scenarios, selectors and known limits are in [test-plans/navigation.md](test-plans/navigation.md).

The suite checks navigation and empty states only. It does not test subscribing, downloading, playback or any screen that contains data.

## Before you run

**Use a device or emulator where AntennaPod has no data.** The tests expect:

- AntennaPod **3.13.0**, already installed. The tests do not install it or check its version. App stores may offer a different version, so verify that version 3.13.0 is installed before running the tests.
- No subscriptions, episodes, downloads, history, favorites or listening time
- App language **English**
- A device locale that writes decimals with a point (`0.0`)
- The default bottom bar: Home, Queue, Inbox, Subscriptions, More
- If Appium Settings is already installed, location access is allowed for it (see [If a session fails to start](#if-a-session-fails-to-start)).

Do not clear the data of an AntennaPod installation you use. Use a separate device or emulator.

### What the tests do to the device

- Each Appium session **force-stops and relaunches AntennaPod** (`appium:forceAppLaunch`). This can interrupt playback and downloads. It applies to test runs and to `wdio session open`.
- `appium:noReset` is on, which tells Appium not to clear app data. This behaviour was checked in the driver source; the tests expect empty data, so they cannot demonstrate it. **Do not set `noReset` to `false`:** with this configuration, the driver would then run `pm clear` on AntennaPod.
- Appium installs its own helper apps on the device, including Appium Settings (`io.appium.settings`). The driver grants the helper's permissions when it installs or upgrades it.
- On Android 10 or later, if Appium Settings is not already running, the driver gives it **notification-listener** access and **media-projection** access (used for screen recording). The driver does not revoke these when the session ends.
- On Android 9 or later, the driver sets Android's global `hidden_api_policy` settings (`hidden_api_policy`, `hidden_api_policy_p_apps` and `hidden_api_policy_pre_p_apps`) to `1` for a session, and deletes them when the session ends. **A custom value you had set before is not restored.** If a session is interrupted, the settings may remain at `1`.

## Requirements

- Node.js `>=22.23.4 <23`, `>=24.22.1 <25` or `>=26.12.1`
- Android SDK Platform-Tools and Build-Tools, with `ANDROID_HOME` set
- `adb` (part of Platform-Tools) available on `PATH`
- JDK 9 or later, with `JAVA_HOME` set
- An Android device with USB debugging enabled, or an emulator

Appium 3 and the UiAutomator2 driver are installed as project dependencies.

## Setup

```powershell
git clone https://github.com/saim-qa/antennapod-android-appium-e2e.git
cd antennapod-android-appium-e2e
npm.cmd ci
```

The commands here are for Windows PowerShell. `npm.cmd` and `npx.cmd` avoid the `.ps1` wrappers, which a restrictive execution policy can block.

## Run

Start Appium from the project folder, in its own terminal, and leave it running:

```powershell
.\node_modules\.bin\appium.cmd --address 127.0.0.1
```

`--address 127.0.0.1` restricts Appium's network listener to this computer's IPv4 loopback interface. Other programs on this computer can still connect. Without the option, Appium listens on all IPv4 interfaces by default.

Unlock the device, then run the suite from a second terminal:

```powershell
npm.cmd test
```

Run one spec:

```powershell
npx.cmd wdio run ./wdio.conf.js --spec test/specs/navigation.e2e.js
```

### Choosing a device

With exactly one device connected, nothing needs to be set. With more than one, give its serial from `adb devices`:

```powershell
$env:ANDROID_SERIAL = '<serial>'
npm.cmd test
```

`wdio.conf.js` runs `adb devices` when it is loaded. It stops with an error if there is no device, if several are connected and `ANDROID_SERIAL` is not set, or if the chosen device is not ready. WebdriverIO's log output can include the device serial.

### If a session fails to start

One cause of `Appium Settings app is not running` is that location access has been turned off for Appium Settings. On the tested Android 15 device, the helper then crashed with a `SecurityException` as it started. Because the helper was already installed, the driver did not grant the permission again.

To check, run:

```powershell
adb shell dumpsys package io.appium.settings | Select-String 'LOCATION: granted'
```

If `ACCESS_FINE_LOCATION` and `ACCESS_COARSE_LOCATION` are both `granted=false`, allow location for **Appium Settings** in the device's app permission settings (menu names vary between devices), then run the tests again. If location is already allowed, the cause is something else: check the Appium server log, and `adb logcat -d` for a crash in `io.appium.settings`.

### Before sharing logs

WebdriverIO output can contain the full contents of the screen, and the Appium server log can contain parts of it. On a device with data, that can include podcast and episode names. Logs can also include the device serial, session IDs and local file paths. Inspect and redact them before sharing. `adb logcat` output can hold information from other apps too.

## Tested environment

| Target | Status |
|---|---|
| Redmi Note 12 (physical device), Android 15 (API 35), run from Windows | 7 tests passed in 3 spec files, in a run from the clean public copy on 2026-12-31 ([test results](docs/test-results.md)). This is one run on one device, and the tests do not verify the installed AntennaPod version. The maintainer also reported an earlier pass of all 7 tests from the development copy, with `ANDROID_SERIAL` set. No raw run output is stored. This entry describes a run made before the `ws` override; the later seven-test run with the override is recorded separately in [test results](docs/test-results.md). |
| Android 15 (API 35) x86_64 `pixel_6` emulator on a GitHub Actions `ubuntu-24.04` runner | 7 tests passed in 3 spec files, in one CI run of commit `a0fcc20` on 2026-12-31 ([test results](docs/test-results.md#2026-12-31-first-github-actions-ci-run)). One run does not show that the suite passes consistently. |
| Linux host | Verified only as the GitHub Actions `ubuntu-24.04` runner, in the CI run above |
| macOS host | Not verified |
| Fresh AntennaPod installation | Passed once, on a new API 35 emulator in the CI run above; no first-run screen or permission prompt appeared. Not verified on other devices or Android versions. |

A manually triggered GitHub Actions workflow, [e2e.yml](.github/workflows/e2e.yml), runs the suite on an Android emulator. To start it, open the repository's **Actions** tab, select **e2e** and click **Run workflow**.

The workflow uses a [fork of android-emulator-runner v2.38.0](https://github.com/saim-qa/android-emulator-runner/tree/v2.38.0-no-keyevent) with one change: it does not send `input keyevent 82` after the emulator boots. That key event was associated with the launcher ANRs (app not responding) seen at CI startup.

A controlled experiment on 2027-01-01 compared the two actions in 20 pairs of runs, in random order within each pair:

| Action | Runs | Passed | Failed |
|---|---|---|---|
| Upstream v2.38.0 | 20 | 15 | 5 |
| Fork | 20 | 20 | 0 |

All five failures were launcher ANRs at startup. The runs took place in one testing window, on one runner image and emulator version. The result does not prove that the fork will never fail.

## Project layout

```text
wdio.conf.js          WebdriverIO configuration and device selection
test/specs/           Mocha specs
test/pageobjects/     Page objects
test-plans/           Test plan
docs/                 Recorded test results
scripts/              Script the CI workflow runs on the emulator
.github/              GitHub Actions workflow
.claude/agents/       Instructions for two Claude Code subagents
AGENTS.md             Project conventions and safeguards for coding agents
```

## Known dependency findings

The latest recorded `npm audit`, on 2026-12-31, reported 35 vulnerable packages (16 high, 19 moderate, 0 critical). The audit identified nine affected indirect dependency packages; the remaining flagged packages inherit vulnerabilities through their dependency chains.

`package.json` has a targeted npm override that pins `ws` to `8.23.4`. It applies to the copies of `ws` that npm resolves for this project, but not to copies bundled inside another package. Appium 3.9.1 asks for `ws@8.22.0`, so the override replaces the version Appium requests with one that Appium does not itself declare. The UiAutomator2 driver still contains its own bundled copy, `ws@8.22.0`, which the override does not change. The override therefore did not eliminate the `ws` advisory, which still applies to that bundled copy.

Reassess the override when upgrading Appium, its driver or anything else that changes the dependency tree: it stays in force until removed, and could hold `ws` at an outdated version.

The audit total was the same before and after the override: 35 vulnerable packages. This is a targeted dependency change, not overall vulnerability remediation: the audit is not clean, and the other findings have not been fixed. Whether the vulnerable code is reachable in this project, and the practical exposure, have not been assessed. A migration to Appium 4 has not been performed.

Run Appium with `--address 127.0.0.1`, as shown above. This limits network access to the local computer, but does not fix or remove any dependency vulnerability. Other programs on the same computer can still connect. Do not expose the Appium server to a network.

## AI assistance

This project was built with AI assistance (Claude Code). It was used to explore the app, draft the test plan, write tests and configuration, and review changes. A human directed the work and reviewed changes, but not every stage had a formal approval gate.

[qa-planner.md](.claude/agents/qa-planner.md) and [qa-test-generator.md](.claude/agents/qa-test-generator.md) describe how an assistant should plan tests and then implement only approved scenarios. Their approval rules are written instructions, not technical enforcement. They are not an autonomous test pipeline.

## License

[MIT](LICENSE)
