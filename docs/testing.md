# Testing

This guide explains how the six tests are built, how to run them and read their results, and how to change them. The step-by-step specification of each scenario, with the selectors and observations behind it, is the [test plan](../test-plans/navigation.md).

## What the suite covers

| Test | Spec file | Starts at | Checks |
|---|---|---|---|
| AP-NAV-001 | `navigation.e2e.js` | Home | Each of Home, Queue, Inbox and Subscriptions becomes selected and shows its empty state. Also the Queue info bar and the Add podcast button |
| AP-NAV-002A | `more-menu.e2e.js` | Home, then More | Episodes: title, empty state, Filter button shown |
| AP-NAV-002B | `more-menu.e2e.js` | Home, then More | Downloads: title, empty state, Download log button shown |
| AP-NAV-002C | `more-menu.e2e.js` | Home, then More | Playback history: title and empty state |
| AP-NAV-002D | `more-menu.e2e.js` | Home, then More | Favorites: title and empty state |
| AP-NAV-002E | `more-menu.e2e.js` | Home, then More | Statistics: the Subscriptions sub-tab shows `0.0 hours` |

All five `AP-NAV-002` tests run the same steps and checks before the ones listed for them: Home is selected, the More menu shows the row, the toolbar title matches its name and the More tab is selected. Statistics also checks that its Subscriptions sub-tab is selected.

Each test checks two kinds of thing. The navigation checks ask whether the tap led to the right place: the bottom tab reports itself selected and, on the More screens, the toolbar title matches. The empty-state checks ask what that screen shows when there is no data. A failure in the first group points at navigation or at something in the way. A failure only in the second can mean changed wording or data on the device.

The suite does not subscribe to a podcast, download, play, search, change a setting or open any screen with content on it. Where it checks that a button is shown, it does not tap it, so a button that does nothing would still pass. Back navigation (AP-NAV-003) and the other Statistics sub-tabs (AP-NAV-002F) are described in the test plan but not automated.

### What the tests assume

- AntennaPod 3.13.0 is installed and has no subscriptions, episodes, downloads, history, favorites or listening time.
- The app language is English, because assertions compare visible text.
- The device writes decimals with a point (`0.0`).
- The bottom bar has its default items.

Nothing in the tests creates or restores these conditions. The CI workflow gets them by installing the app on a new emulator. On your own device you have to arrange them yourself; see [Before you run](../README.md#before-you-run), which also lists what an Appium session changes on the device.

## How a test runs

```
spec file  ->  page object  ->  WebdriverIO  ->  Appium server  ->  UiAutomator2  ->  AntennaPod
(Mocha)                         (client)        (127.0.0.1:4723)   driver
```

| Part | What it does in this project |
|---|---|
| [wdio.conf.js](../wdio.conf.js) | Picks the device, describes the app to launch, sets timeouts and says which specs to run |
| WebdriverIO | The test runner and client. It starts a worker for each spec file, opens an Appium session and sends commands such as "find this element" and "click it" |
| Mocha | Provides `describe` and `it`, runs the tests in a file and applies the 60-second limit to each |
| Appium server | A separate process that receives the commands over HTTP. The WDIO configuration does not start it (`services` is empty), so locally you start it yourself and in CI the script does |
| UiAutomator2 driver | The Appium plugin that carries out commands on Android, using a helper it installs on the device |
| Spec files | Say what should happen and assert the result |
| Page object | Holds the selectors and the taps |

The tests see AntennaPod from the outside, through the same on-screen elements a user sees. They do not use the app's source code or database.

### Sessions and state

Two settings in the capabilities (the description of what Appium should launch) decide what each session starts with. `appium:noReset: true` keeps the app's data. `appium:forceAppLaunch: true` stops and relaunches the app when a session starts.

A session starts for each spec file, not for each test. The five tests in `more-menu.e2e.js` therefore share one running app. That is why each test begins by tapping Home: it does not rely on where the previous test stopped, or on which tab the app opened. It does rely on the bottom bar being reachable. If a dialog or an unexpected screen covers it, the following tests in that file are likely to fail too. There are no `beforeEach` or `afterEach` hooks to recover.

`noReset` must stay `true`. In this configuration, setting it to `false` or deleting the line makes the driver clear AntennaPod's data.

### Choosing the device

`wdio.conf.js` runs `adb devices` as soon as it is loaded and passes one serial to Appium. If `adb` lists exactly one device, nothing needs to be set. If it lists more than one, set `ANDROID_SERIAL`, even when only one of them is ready. The run also stops with an error if no device is listed, if `ANDROID_SERIAL` names one that is not listed, or if the chosen device is `offline` or `unauthorized`. Loading the file is therefore enough to touch the device.

## The page object

A page object is a class that keeps a screen's selectors and actions in one place, so that specs read as user steps and a changed resource ID is fixed once. This project has one, [navigation.page.js](../test/pageobjects/navigation.page.js). It covers the bottom bar, the More menu and every screen the tests visit. It exports a single instance:

```js
module.exports = new NavigationPage();
```

It has three kinds of member.

Getters return an element. They run `$` each time they are read, so a getter always looks at the current screen instead of holding an element found earlier:

```js
get queueTab() {
    return $('android=new UiSelector().resourceId("de.danoeh.antennapod:id/bottom_navigation_queue")');
}
```

One method takes a name and returns the matching More menu row, so five menu items need one selector:

```js
moreMenuItem(name) {
    return $(`android=new UiSelector().resourceId("de.danoeh.antennapod:id/titleLabel").text("${name}")`);
}
```

Action methods perform a step: `openHome`, `openQueue`, `openInbox`, `openSubscriptions`, `openMore`, `openMoreItem(name)` and `selectStatisticsSubscriptions`. The last one holds the only `if` in the specs and the page object. Statistics may open on another sub-tab, so it reads the sub-tab's `selected` attribute and taps only if it is not already `"true"`. The test then asserts the selection, whichever branch ran.

Assertions live in the specs, not in the page object. The one shared sequence of steps and checks, `openFromMore`, is a function inside `more-menu.e2e.js`:

```js
async function openFromMore(name) {
    await navigationPage.openHome();
    await expect(navigationPage.homeTab).toHaveAttribute('selected', 'true');

    await navigationPage.openMore();
    await expect(navigationPage.moreMenuItem(name)).toBeDisplayed();

    await navigationPage.openMoreItem(name);
    await expect(navigationPage.screenTitle).toHaveText(name);
    await expect(navigationPage.moreTab).toHaveAttribute('selected', 'true');
}
```

Each destination still has its own `it` block with its own expected texts, so a report names the screen that failed. The test plan records that a table-driven version was considered and rejected.

## Selectors

A selector tells the driver which element you mean. All selectors here use Android's `UiSelector`, written with the `android=` prefix.

| Strategy | Example in the project | Why |
|---|---|---|
| Resource ID | `bottom_navigation_home` | The developers' internal name for a view. It does not change with the app language |
| Resource ID and text | `titleLabel` with `"Episodes"` | Several elements share the ID, so the text picks one |
| Child of a container | the `TextView` inside `toolbar` | The title has no resource ID of its own |
| Child by content description | `"Subscriptions"` inside `sliding_tabs` | The bottom bar has an item with the same description, so the search is limited to the sub-tabs |
| Text only | the Home empty-state message | No ID is used for it |

WebdriverIO 10 uses strict selectors by default: if `$` matches more than one element, it raises an error instead of taking the first. That is a reason to narrow a selector until it identifies one element. Statistics is an example: the bottom tab and a sub-tab both have the content description `Subscriptions`, so a bare `~Subscriptions` would match two elements. The page object searches only inside `sliding_tabs`, which leaves the sub-tab. The error for the bare form follows from the installed code but has not been seen in a run.

Resource IDs are preferred, then accessibility IDs (`~label`), and XPath is avoided. No current selector uses `~label`. None of these is guaranteed to survive a new version of the app: IDs can be renamed, layouts can change and text is translated. The current selectors have passed with AntennaPod 3.13.0.

## Assertions and waiting

The specs use three matchers from `expect-webdriverio`:

| Matcher | Passes when | Used for |
|---|---|---|
| `toHaveAttribute('selected', 'true')` | The attribute is the string `"true"` | Which tab or sub-tab is active |
| `toHaveText('...')` | The element's text equals the expected text, ignoring surrounding spaces | Titles, empty-state messages, totals |
| `toBeDisplayed()` | The element exists and is reported as displayed | Buttons, menu rows, the two Home texts |

These matchers retry until they pass or time out. The runner gives them `waitforTimeout`, 10 seconds here, in place of the library's default of 2 seconds.

Element commands wait for less than you might assume. Before `click`, `getText` or `getAttribute`, WebdriverIO 10.2.0 waits up to `waitforTimeout` for the element to exist. It does not first check that the element is displayed, enabled or clickable. The [auto-waiting page](https://webdriver.io/docs/autowait) says commands wait for an element to be visible and interactable, but the installed code does not do that before a native-app `click`, and `isClickable` is [documented](https://webdriver.io/docs/api/element/isClickable) as not working in native apps. What UiAutomator2 itself waits for before a tap has not been examined here.

The code has no `browser.pause()`. The waits above end as soon as their condition is met, while a fixed pause always costs its full length and can still be too short.

Two details are easy to miss.

- The Queue info bar contains a non-breaking space between the number and "minutes", written `'0 episodes • 0\u00A0minutes left'`. With an ordinary space the assertion fails even though the screen looks identical.
- The two Home assertions use `toBeDisplayed()`, but the expected words are part of the selector. If the wording changes, the failure says the element was not displayed, not that the text differs.

The same `emptyViewTitle` getter serves several screens. On its own it does not say which screen you are on, which is why the tests also check the selected tab or the toolbar title. A passing test shows that the asserted elements were right. It does not show that the rest of the screen was.

## Running the tests

Installation, prerequisites and device preparation are in the [setup guide](setup.md). Commands are for Windows PowerShell, run from the project root.

Start Appium in its own terminal and leave it running:

```powershell
.\node_modules\.bin\appium.cmd --address 127.0.0.1
```

With the device unlocked, run the whole suite or one spec from a second terminal:

```powershell
npm.cmd test
npx.cmd wdio run ./wdio.conf.js --spec test/specs/navigation.e2e.js
```

To check a file's syntax without touching a device, run `node --check` on it. This works for specs and page objects. Do not use anything that loads `wdio.conf.js` for this.

For how the same suite runs in GitHub Actions, see the [CI guide](ci.md).

### Output and logs

The `spec` reporter lists each test under its `describe` title as passed or failed, prints the error for each failure and ends with a count of spec files. The command exits with a non-zero status if anything failed. `bail` is 0, so one failure does not stop the run, and no retries are configured.

Locally, the configuration writes no log files. WebdriverIO's output is in the terminal that ran the tests, and the Appium log is in the terminal running Appium. In CI, both are saved as [artifacts](ci.md#artifacts). Both can contain screen contents and the device serial, so read [Before sharing logs](../README.md#before-sharing-logs) first.

### Reading a failure

| What you see | What it usually means | What to check |
|---|---|---|
| An error before any test, naming devices or `adb` | Device selection failed | `adb devices`, `ANDROID_SERIAL` |
| A connection refused or session creation error | Appium is not running, or the session could not start | The Appium terminal |
| "element wasn't found" | A command such as `click` waited for the element and found no match | First look at what is on the screen, then at the selector |
| `toBeDisplayed` fails | The element is absent or hidden | The screen, then the selector, including any text in it |
| A strict mode violation | The selector matches more than one element | Narrow it |
| `toHaveText` shows a different value | Changed wording, data on the device, another language or locale, or the wrong screen | The expected and actual values, then the screen |
| Every test in a file fails the same way | Something shared: a dialog, a lock screen, the wrong starting app state | The screen, before the code |

A missing element does not by itself mean a bad selector. In one CI run a launcher "isn't responding" dialog covered AntennaPod, and all six tests failed because they could not find the bottom bar. The [startup investigation](ci-startup-investigation.md#the-failure) describes it. No screenshot is taken when a test fails. CI saves one at the end of the job, which may not show the screen at the failed assertion; a local run saves none. To see that screen, reproduce the problem and inspect it, for example with Appium Inspector. The [CI troubleshooting table](ci.md#troubleshooting) covers CI-specific failures.

## Adding and changing tests

The repository already follows some conventions: the file names, the selector order, auto-waiting matchers with no pauses, and scenario IDs in test titles. The rest of this section is suggested practice.

### Decide whether it belongs

The current scope is navigation and empty states, with no data and no changes to the app's settings or data. A test that subscribes, downloads or plays something changes that scope: it needs test data, a way to restore the starting state, and probably a separate device or emulator. Decide that before writing code.

New scenarios are described in the test plan first and automated once agreed. The repository's [test generator instructions](../.claude/agents/qa-test-generator.md) require this of an AI assistant, and it is a sensible order for anyone. AP-NAV-003 is already written up, with open risks to resolve before it is automated.

### Write the test

1. Confirm each element on a real screen, with Appium Inspector or the `wdio session` commands [shown below](#inspect-a-screen).
2. Reuse an existing getter or method where one fits. Otherwise add it to the page object: a getter for an element, an async method for an action. Keep selectors out of specs. If a new area would make `NavigationPage` hold unrelated things, add another `*.page.js` file.
3. Add the test to the spec file for that part of the app, or a new `test/specs/<name>.e2e.js`. Put the scenario ID in the title.
4. Make the test reach its own starting screen. Do not depend on an earlier test.
5. `await` every command and assertion.

### Inspect a screen

`wdio session` keeps one session open between shell commands. With Appium running and the device unlocked:

```powershell
npx.cmd wdio session open ./wdio.conf.js 0
npx.cmd wdio session snapshot -i --selectors
npx.cmd wdio session source
npx.cmd wdio session close
```

`open` reads `wdio.conf.js` and uses its first capability (`0`), so it selects the device and relaunches AntennaPod like a test run. `snapshot -i --selectors` lists the interactive elements with a suggested selector for each. Treat the suggestion as a starting point and check it against the rules under [Selectors](#selectors). `source` saves the screen's XML, which also shows elements that are not interactive, and prints the path of the file. With the default session name and settings, that is `.wdio\session\default\source\<timestamp>.xml` under the folder where you ran `open`. Use `--path <file>` to choose another location.

Close the session when you are done. `close` keeps the saved files unless you add `--clean`. Git ignores `.wdio/`, but a file saved elsewhere with `--path` may not be ignored. The XML holds whatever text was on the screen, so check it before sharing.

### Choose the assertion

Assert the thing the scenario is about. Checking only that a tab is selected does not show that its screen loaded. Use `toHaveText` when the words matter, `toHaveAttribute` for state and `toBeDisplayed` when presence is the whole point. Avoid asserting values that change with the date or device, such as the "Played between" line on Statistics.

Before adding a check, see whether another test already makes it. Share steps through a helper, as `openFromMore` does, when several tests need the same sequence, and not before.

### After a change

Run the affected spec, then the whole suite. If behaviour, scope or the number of tests changed, update the test plan, the table in this guide and the [README](../README.md#what-is-tested). If a selector changed, update the plan's selector notes and say how it was verified. Records of past runs stay as they were.

## Limitations

- Six tests cover a small part of AntennaPod. A green run is not a statement about the quality of the app.
- Only the empty app is tested. An empty screen could also result from data failing to load, and with no data the tests cannot tell the two apart.
- The six-test suite has passed in CI on an API 35 emulator. No run of it on a physical device is recorded, and no run on another Android version is recorded. Earlier physical-device runs used a seven-test version; see [test results](test-results.md).
- Only English and the default bottom bar are handled.
- There is no check of the starting state before the tests. If the app has data, the run fails at whichever assertion meets it first.
- The tests do not check which version of AntennaPod is installed. Only the CI script does.
- A failed test saves no screenshot or page source of its own. Nothing is retried and nothing recovers the app between tests.
