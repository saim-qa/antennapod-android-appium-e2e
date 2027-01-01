# AntennaPod Android end-to-end tests

End-to-end tests for the Android podcast app [AntennaPod](https://antennapod.org/), written in JavaScript. They drive the installed app through its user interface and check that its main screens open and show what they should when the app has no data.

The scope is navigation and empty states. The suite does not test subscribing, searching, downloading, playback, changing settings or any screen that contains data.

This is an independent testing project. It is not affiliated with or endorsed by AntennaPod.

## What is tested

| Spec | Tests | What it checks |
|---|---|---|
| `test/specs/navigation.e2e.js` | 1 | The Home, Queue, Inbox and Subscriptions tabs and their empty states (AP-NAV-001) |
| `test/specs/more-menu.e2e.js` | 5 | Episodes, Downloads, Playback history, Favorites and Statistics, opened from More, each in its empty or zero state (AP-NAV-002A to 002E) |

There are six tests in two spec files. The [test plan](test-plans/navigation.md) describes each scenario, its selectors and its known limits, including scenarios that are written up but not automated.

Older records show seven tests. Until commit `1808535` the suite also had a connection check, which has since been removed.

## Technology

| Technology | Role here |
|---|---|
| WebdriverIO 10 | Runs the tests and sends commands to Appium |
| Mocha | Structures the specs (`describe`, `it`) and limits how long each test may take |
| Appium 3 | The server that receives those commands |
| UiAutomator2 driver | Carries them out on Android |
| GitHub Actions | Runs the suite on an Android emulator |

The specs use one page object, which holds the selectors and taps. `package-lock.json` locks the versions: WebdriverIO 10.2.0, Appium 3.9.1 and UiAutomator2 driver 8.7.3.

## Documentation

| Document | What is in it |
|---|---|
| [Local setup](docs/setup.md) | Tools, device preparation, installing the app, running and troubleshooting |
| [Testing guide](docs/testing.md) | How the tests are built, how to read failures and how to add a test |
| [CI guide](docs/ci.md) | The workflow, its startup check, logs and maintenance |
| [CI startup investigation](docs/ci-startup-investigation.md) | The emulator startup failure, the experiment and its limits |
| [Test results](docs/test-results.md) | Recorded runs and CI history, including failures |
| [Test plan](test-plans/navigation.md) | Scenarios and selector notes |

## Before you run

**Use a device or emulator on which AntennaPod has no data.** Do not clear an installation you use in order to run these tests.

The tests expect AntennaPod 3.13.0 to be installed already, with the app in English, a locale that writes decimals with a point and the default bottom bar. They do not install the app or check its version.

An Appium session also changes things on the device:

- It force-stops and relaunches AntennaPod, which can interrupt playback or a download. This also applies to `wdio session open`.
- It installs Appium's helper apps if they are missing or outdated, including Appium Settings, and grants permissions to Appium Settings when it does.
- On Android 10 or later, if Appium Settings is not already running, the driver also tries to give it notification-listener and media-projection access. The driver has no step that revokes either.
- On Android 9 or later, it sets Android's global `hidden_api_policy` settings for the session and deletes them afterwards. A custom value you had set is not restored, and an interrupted session can leave them changed.

Keep `appium:noReset` set to `true` in `wdio.conf.js`. With this configuration, setting it to `false` or removing it makes the driver clear AntennaPod's data.

If Appium Settings is already on the device with location access turned off, it may fail to start. See [Appium Settings does not start](docs/setup.md#appium-settings-does-not-start).

## Requirements

- Node.js `>=22.23.4 <23`, `>=24.22.1 <25` or `>=26.12.1`
- JDK 9 or later, with `JAVA_HOME` set
- Android SDK Platform-Tools and Build-Tools, with `ANDROID_HOME` set and `adb` on `PATH`
- An Android phone with USB debugging enabled, or an emulator

Appium and the UiAutomator2 driver come with the project's dependencies. The [setup guide](docs/setup.md#prerequisites) lists the versions that have been used.

## Setup

In Windows PowerShell:

```powershell
git clone https://github.com/saim-qa/antennapod-android-appium-e2e.git
cd antennapod-android-appium-e2e
npm.cmd ci
```

Then set the [environment variables](docs/setup.md#environment-variables), [prepare a device](docs/setup.md#prepare-a-device) and [install AntennaPod](docs/setup.md#install-antennapod-3130). The setup guide has not been followed from start to finish on a clean computer.

## Run

Start Appium from the project folder and leave it running:

```powershell
.\node_modules\.bin\appium.cmd --address 127.0.0.1
```

With the device unlocked, run the suite from a second terminal:

```powershell
npm.cmd test
```

If `adb devices` lists more than one device, set `ANDROID_SERIAL` first. See [running the tests](docs/testing.md#running-the-tests) for single specs and output.

## Continuous integration

The [e2e workflow](.github/workflows/e2e.yml) downloads and verifies AntennaPod 3.13.0, starts an Android 15 (API 35) emulator, waits for its launcher to be ready, installs the app, runs the six tests and uploads logs. It runs only when someone starts it, not on push or pull request.

The latest run recorded here, [of commit `c72f377`](https://github.com/saim-qa/antennapod-android-appium-e2e/actions/runs/53128912184) on 2027-01-01, passed all six tests. A single passing run does not show that the suite is reliable over time. The [CI guide](docs/ci.md) explains the workflow.

## Emulator startup investigation

Nine CI runs failed because the Android launcher stopped responding while the emulator was starting, an "Application Not Responding" (ANR) error. The logs showed the same sequence each time. After boot, the GitHub Action that starts the emulator sent a Menu key press. Android found no window with focus to receive a key, dropped a key event about five seconds later and then reported the launcher as not responding. The drop message does not say which program sent the event.

To test whether the key press was the cause, the action was [forked](https://github.com/saim-qa/android-emulator-runner/tree/v2.38.0-no-keyevent) with only that command removed. The two versions were compared over 40 runs, in 20 pairs:

| Action | Runs | Passed | Failed |
|---|---|---|---|
| Upstream v2.38.0 (control) | 20 | 15 | 5 |
| Fork without the key press | 20 | 20 | 0 |

All 120 tests in the fork's runs passed. In the five upstream failures the startup check stopped the job before any test began. The workflow now uses the fork.

The result supports the explanation but does not settle it. The samples are small, the runs fell within about two hours on one runner image and emulator version, and the paired two-sided test gives p = 0.063. Future startups can still fail. The [investigation](docs/ci-startup-investigation.md) has the timings, statistics, per-run data and [limitations](docs/ci-startup-investigation.md#limitations).

## Limitations

- Six tests cover a small part of the app, and only its empty state. A passing run says little about AntennaPod's overall quality.
- The current six-test suite has recorded passes in CI only. Runs on a physical phone (a Redmi Note 12 with Android 15, from Windows) used the earlier seven-test suite, and their raw output is not stored.
- Only Android 15 (API 35) has been tried. macOS has not been tried, and Linux only as the CI runner.
- The tests do not check the starting state or the app version before they run. The CI script checks the version.
- A failed test saves no screenshot of its own, and no retries are configured.
- The dependency audit is not clean (see [known dependency findings](#known-dependency-findings)).

### Before sharing logs

WebdriverIO output can contain the full contents of the screen, and the Appium server log can contain parts of it. On a device with data, that can include podcast and episode names. Logs can also include the device serial, session IDs and local file paths. Inspect and redact them before sharing. `adb logcat` output can hold information from other apps too. This repository is public, so the log artifacts from its CI runs can be downloaded by others while GitHub retains them.

## Known dependency findings

The latest recorded `npm audit`, on 2026-12-31, reported 35 vulnerabilities: 16 high, 19 moderate and 0 critical. npm counts these by affected package, including packages flagged only because of something they depend on, so 35 is not the number of separate advisories.

`package.json` overrides `ws` to `8.23.4`, replacing the `8.22.0` that Appium 3.9.1 asks for. The UiAutomator2 driver also ships a bundled copy of `ws@8.22.0`, which the override does not change, so the `ws` advisory still applies to that copy. The audit total was 35 both before and after the override.

The other findings have not been fixed, a move to Appium 4 has not been attempted, and whether the vulnerable code can be reached in this project has not been assessed. Review the override when upgrading Appium or the driver, because it stays in force until removed.

Run Appium with `--address 127.0.0.1`, as shown above. This keeps it off the network, although other programs on the same computer can still connect. It does not fix any vulnerability.

## Project layout

```text
wdio.conf.js          WebdriverIO configuration and device selection
test/specs/           Mocha specs
test/pageobjects/     Page object
test-plans/           Test plan
docs/                 Guides, the investigation, recorded results and CI run data
scripts/              CI script, diagnostics, and offline tests for the diagnostics and launcher gate
.github/              GitHub Actions workflow
.claude/agents/       Instructions for two Claude Code subagents
AGENTS.md             Project conventions and safeguards for coding agents
```

## AI assistance

This project was built with AI assistance. ChatGPT helped with planning and technical discussion, reviewed proposals, challenged design decisions and drafted instructions for Claude Code. Claude Code explored the app, wrote code and tests, prepared documentation, ran approved commands and analysed results.

The maintainer directed the project, made the final technical decisions, reviewed proposed changes, and authorised implementation and repository operations. Not every stage had a formal approval gate.

[qa-planner.md](.claude/agents/qa-planner.md) and [qa-test-generator.md](.claude/agents/qa-test-generator.md) tell an assistant how to plan tests and then implement only approved scenarios. Their approval rules are written instructions, not technical enforcement.

## License

[MIT](LICENSE)
