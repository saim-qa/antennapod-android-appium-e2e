# Local setup

This guide takes you from a Windows computer to a run of the six tests against AntennaPod on an Android phone or emulator. How the tests work is covered in the [testing guide](testing.md), and the GitHub Actions run in the [CI guide](ci.md).

## What has been verified

| Part | Evidence |
|---|---|
| Running the suite from Windows against a physical phone | Recorded on the maintainer's computer, which already had the tools installed. Those runs used the earlier seven-test suite ([test results](test-results.md)) |
| `npm ci`, installing the APK and running the six tests | Runs in GitHub Actions on a new Ubuntu runner and emulator |
| Installing Node.js, the JDK and the Android SDK from nothing | Not tested |
| Following this guide on a clean Windows computer | Not tested |
| The local APK download and `adb install` steps below | Not tested as written. CI does the same with Bash |
| A local emulator, macOS or Linux as your own computer | Not tested |

Where a step below has not been tried, treat it as a reasonable starting point and check its result before moving on.

## Prerequisites

| Software | Needed | Used in this project |
|---|---|---|
| Git | Any recent version | Not recorded |
| Node.js | `>=22.23.4 <23`, `>=24.22.1 <25` or `>=26.12.1` | 24.24.0, locally and in CI |
| npm | 10 or later | 11.21.3 |
| JDK | 9 or later, according to the UiAutomator2 driver for Android 11 (API 30) and above | Temurin 21 |
| Android SDK Platform-Tools | Provides `adb` | 37.0.3 locally |
| Android SDK Build-Tools | Provides `apksigner` and other tools the driver uses on APK files | 35.0.1 locally |

The Node.js range comes from `engines` in `package.json`. npm only warns when your version is outside it and installs anyway, so check with `node --version` first.

Install these globally, by whatever method you normally use. Android Studio's SDK Manager installs both SDK packages.

Appium, the UiAutomator2 driver, WebdriverIO and Mocha are project dependencies. `npm ci` installs them into `node_modules`, so you do not need `npm install -g appium` or `appium driver install`. The locked versions are Appium 3.9.1, UiAutomator2 driver 8.7.3 and WebdriverIO 10.2.0.

### Environment variables

The driver needs `ANDROID_HOME` (or `ANDROID_SDK_ROOT`) to find the SDK and `JAVA_HOME` to find Java. `adb` should also be on `PATH` so that you can type it.

For the current PowerShell window, with your own paths:

```powershell
$env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk"   # Android Studio's usual location
$env:JAVA_HOME = '<path to your JDK folder>'
$env:Path += ";$env:ANDROID_HOME\platform-tools"
```

These lines are lost when the window closes, and you will use two windows. To make them permanent, add them in Windows under "Edit environment variables for your account", then open new terminals. You may need to restart VS Code before its terminals see the change.

Check what a new terminal finds:

```powershell
node --version
npm.cmd --version
adb version
$env:ANDROID_HOME
$env:JAVA_HOME
& "$env:JAVA_HOME\bin\java.exe" -version
```

The commands use `npm.cmd` and `npx.cmd` because a restrictive PowerShell execution policy can block the `.ps1` wrappers behind plain `npm` and `npx`.

## Install the project

```powershell
git clone https://github.com/saim-qa/antennapod-android-appium-e2e.git
cd antennapod-android-appium-e2e
npm.cmd ci
```

Run every later command from this folder.

`npm ci` installs exactly the versions in `package-lock.json` and stops if the lock file and `package.json` disagree, without rewriting either. `npm install` may update the lock file, which would leave you testing with different packages from the ones this project was run with. `npm ci` deletes an existing `node_modules` before it starts.

Everything this project needs is listed under `devDependencies`. Do not add `--omit=dev`, and check that `NODE_ENV` is not set to `production`, which has the same effect.

npm will report vulnerabilities. The [recorded dependency findings](../README.md#known-dependency-findings) explain what was looked at, including the `ws` override in `package.json` and why it does not clear the `ws` advisory. The audit is not clean. Do not run `npm audit fix --force` as part of setup, because it can change the locked versions.

### Check the driver

```powershell
.\node_modules\.bin\appium.cmd driver list --installed
```

The list should show `uiautomator2@8.7.3`. Appium finds the driver through this project's `package.json`, which is one reason to run it from the project folder. If you already have `APPIUM_HOME` set for other Appium work, it takes priority and the driver may be missing from the list. Remove it in this window with `Remove-Item Env:APPIUM_HOME`.

The driver can also check your tools:

```powershell
.\node_modules\.bin\appium.cmd driver doctor uiautomator2
```

Without the SDK `emulator` package, doctor reports a required fix, even if you only use a phone. The driver needs the emulator program when a session asks it to start a virtual device with `appium:avd`. This configuration does not, so with a phone you can ignore that item. The maintainer's computer, which ran the suite against a phone, gets the same report. The checks for `bundletool.jar`, `ffmpeg` and GStreamer are optional and this suite uses none of them. Doctor's output includes your local paths and `PATH`, so edit it before pasting it anywhere.

## Prepare a device

Use a phone or emulator on which AntennaPod has no data. Do not clear an AntennaPod installation you use to make room for the tests; use another device.

The project has run on Android 15 (API 35): a Redmi Note 12 phone and, in CI, a `pixel_6` x86_64 emulator. Other Android versions have not been tried.

### Physical phone

1. Enable Developer options. On many phones you tap the build number seven times under "About phone". Some manufacturers use a different menu or item.
2. Turn on USB debugging and connect the phone.
3. Unlock it and accept the "Allow USB debugging" prompt for your computer.

Some manufacturers add further developer settings that restrict installing apps or sending input over USB. This project has not recorded which settings its phone needed.

### Emulator

No local emulator run is recorded for this project. The closest match to CI is a virtual device in Android Studio's Device Manager with the Pixel 6 profile, API 35 and an x86_64 image without Google apps. Wait for the home screen to appear and settle before you start. A newly booted emulator can still be busy, which [caused failures in CI](ci-startup-investigation.md).

### Check that adb sees it

```powershell
adb devices
```

The device must be listed with the state `device`. `unauthorized` means the prompt on the phone has not been accepted. `offline` means `adb` cannot talk to it yet.

If exactly one device is listed, you need not set anything. If more than one is listed, including emulators and offline entries, name the one to use:

```powershell
$env:ANDROID_SERIAL = '<serial>'
```

`wdio.conf.js` passes that serial to Appium, and `adb` also obeys the variable. It lasts until the window closes. A value left over from another device causes an error, so clear it with `Remove-Item Env:ANDROID_SERIAL` when you change devices.

### Set the starting state

The tests compare visible text and expect an empty app:

- AntennaPod 3.13.0, with no subscriptions, episodes, downloads, history, favorites or listening time
- App language English
- A locale that writes decimals with a point, such as English (United States), because Statistics is expected to show `0.0 hours`
- The default bottom bar: Home, Queue, Inbox, Subscriptions, More
- The screen unlocked and staying on for the run. The configuration gives the driver no PIN or pattern, so unlock the device yourself

### Install AntennaPod 3.13.0

The tests neither install the app nor check its version, and an app store may give you a newer one. CI uses the F-Droid build with version code 3130095. With the intended device selected:

```powershell
curl.exe -fL -o antennapod.apk https://f-droid.org/repo/de.danoeh.antennapod_3130095.apk
(Get-FileHash .\antennapod.apk -Algorithm SHA256).Hash -eq '61ebc5e7fba80c671e227363dd43b62ee0a1b572a5dcb66593877a9131765b95'
```

The second command must print `True`. If it does not, do not install the file. If the download fails because F-Droid has moved the version to its archive, replace `/repo/` in the address with `/archive/`. Git ignores `*.apk`.

```powershell
adb install .\antennapod.apk
adb shell dumpsys package de.danoeh.antennapod | Select-String versionName
```

The last line should show `versionName=3.13.0`.

If AntennaPod is already installed from another source or is newer, `adb install` can refuse with a signature or version downgrade error. Getting past that means uninstalling, which deletes the app's data. Use a different device instead if that data matters.

## What an Appium session changes

Read this before the first run, especially on a phone you use for other things.

- Appium installs helper apps if they are missing or outdated, including Appium Settings (`io.appium.settings`), and grants permissions to it when it installs or upgrades it.
- On Android 10 or later, if Appium Settings is not already running, the driver also runs commands that give it notification-listener and media-projection access. The driver has no step that revokes either one. If a command fails, the session carries on and only the debug log records it.
- On Android 9 or later, the driver sets the global `hidden_api_policy` settings to `1` and deletes them when the session ends. A custom value you had set is not restored, and an interrupted session can leave them at `1`.
- `appium:forceAppLaunch` force-stops and relaunches AntennaPod, which can interrupt playback or a download.
- `appium:noReset` tells the driver to keep AntennaPod's data. Leave it `true`, and do not delete the line, because the default is `false`. With this configuration, either change makes the driver run `pm clear` on AntennaPod when a session starts.

## Run the tests

In the first terminal, start Appium and leave it running:

```powershell
.\node_modules\.bin\appium.cmd --address 127.0.0.1
```

`wdio.conf.js` connects to `127.0.0.1:4723` and does not start a server itself. `--address 127.0.0.1` keeps Appium from listening on your network. Use the project's own `appium.cmd` so that a globally installed Appium of another version is not picked up.

In the second terminal, with the device unlocked:

```powershell
npm.cmd test
```

Or run one spec:

```powershell
npx.cmd wdio run ./wdio.conf.js --spec test/specs/navigation.e2e.js
```

A run goes like this. WebdriverIO loads `wdio.conf.js`, which runs `adb devices` and picks the device. It then starts a worker process for each spec file. Each worker loads the configuration again, checks the same serial and opens its own Appium session: the driver prepares its helper apps and restarts AntennaPod, the tests in that file run, and the session ends. The first run on a device has more to install.

A full pass reports six passing tests in two spec files.

Test results appear in the second terminal and Appium's log in the first. No log files are written by default. To keep a copy of the server log, start Appium with `--log .\appium.log` added; Git ignores `*.log`. Logs can contain screen contents and the device serial, so read [before sharing logs](../README.md#before-sharing-logs). The [testing guide](testing.md#output-and-logs) explains how to read the output.

### Check syntax without a device

```powershell
node --check wdio.conf.js
node --check test/specs/navigation.e2e.js
node --check test/specs/more-menu.e2e.js
node --check test/pageobjects/navigation.page.js
```

No output means the file parses. `node --check` does not execute it, so `wdio.conf.js` does not call `adb`. It also finds no wrong selectors or missing modules.

## Troubleshooting

| Message or symptom | Cause | What to do |
|---|---|---|
| `Cannot run "...adb... devices"` | `adb` was not found or did not respond | Check `ANDROID_HOME` and `adb version` |
| `No Android device or emulator is connected.` | `adb` lists nothing | Check the cable, USB debugging or that the emulator has booted |
| `... is not ready (state: unauthorized)` | The computer is not approved on the device | Unlock the phone and accept the prompt |
| `... is not ready (state: offline)` | `adb` has lost contact | Reconnect, or run `adb kill-server` and then `adb devices` |
| `Several Android devices are connected` | More than one entry in `adb devices` | Set `ANDROID_SERIAL` |
| `ANDROID_SERIAL is "...", which is not connected` | The variable names another device | Correct it or remove it |
| Connection refused on port 4723 | Appium is not running | Start it in the other terminal |
| Appium cannot start because the port is in use | Another server is already on 4723 | Stop that server, so the tests do not use it by mistake |
| No driver found for `UiAutomator2` | Appium started outside the project, or `APPIUM_HOME` points elsewhere | See [Check the driver](#check-the-driver) |
| `Appium Settings app is not running` | Often a denied permission, see below | Check the Appium log |
| Text assertions fail, or lists are not empty | Wrong language, locale, app version or existing data | Recheck [the starting state](#set-the-starting-state) |
| `element wasn't found` in many tests | A dialog, lock screen or other window may be covering the app | Look at the screen before changing a selector |

For a single failing selector or assertion, see [Reading a failure](testing.md#reading-a-failure). To inspect what is on the screen, see [Inspect a screen](testing.md#inspect-a-screen).

### Appium Settings does not start

On the tested Android 15 phone, one cause of this error was location access having been turned off for Appium Settings. The helper crashed with a `SecurityException`, and since it was already installed the driver did not grant the permission again. Check with:

```powershell
adb shell dumpsys package io.appium.settings | Select-String 'LOCATION: granted'
```

If `ACCESS_FINE_LOCATION` and `ACCESS_COARSE_LOCATION` both show `granted=false`, allow location for Appium Settings in the phone's app permission settings and run again. If it is already allowed, look in the Appium log and `adb logcat -d` for the real cause.

## How this differs from CI

| | Your computer | GitHub Actions |
|---|---|---|
| System and shell | Windows, PowerShell | `ubuntu-24.04`, Bash |
| Tools | You install them | Node and Java are set up by the workflow; the Android SDK comes with the runner and the emulator action |
| Device | Yours, which keeps its data and settings between runs | A new emulator for each run |
| AntennaPod | You install it | Downloaded, verified against its hash and signing certificate, installed and version-checked |
| Appium | You start it | Started by `ci-e2e.sh`, which waits for its status endpoint |
| Startup checks | You look at the screen | The script waits for the launcher before using the emulator |
| Logs | Your two terminals | Saved and uploaded as artifacts |

`ci-e2e.sh` is written for the CI emulator and stops unless the serial is `emulator-5554`. It is not a local setup script.
