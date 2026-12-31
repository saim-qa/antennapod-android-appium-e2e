## Android end-to-end tests (WebdriverIO v10 + Appium 3)

Native Android tests for AntennaPod (`de.danoeh.antennapod`), written in JavaScript (CommonJS) with Mocha and the UiAutomator2 driver.

- Docs: https://webdriver.io/llms.txt - fetch the relevant page as Markdown (append `.md`) before using an API you are not sure about. Do not use APIs from WebdriverIO v8 or older.
- Config: `wdio.conf.js`. Specs: `test/specs/**/*.js` (name new ones `*.e2e.js`). Page objects: `test/pageobjects/*.page.js`.
- Before running tests: connect an Android device or emulator with AntennaPod installed (see Device selection below), keep it unlocked, and start Appium in a separate terminal (`.\node_modules\.bin\appium.cmd --address 127.0.0.1`). The tests connect to `127.0.0.1:4723`.
- Commands are for Windows PowerShell. Use `npx.cmd`, not `npx`: a restrictive PowerShell execution policy can block the `npx.ps1` wrapper.
- Run all tests: `npx.cmd wdio run ./wdio.conf.js`
- Run a single spec: `npx.cmd wdio run ./wdio.conf.js --spec test/specs/navigation.e2e.js`
- Tests are async: always `await` commands, e.g. `await $('~Search').click()`. Never use the removed sync mode.
- Selectors, in order of preference:
  - Resource ID, for elements that have a unique one: `$('android=new UiSelector().resourceId("de.danoeh.antennapod:id/bottom_navigation_home")')`
  - Accessibility ID (content description): `$('~Search')`. It can change with the app language.
  - Avoid XPath. Web selectors (`button=Submit`, CSS, `data-testid`) do not apply to this native app.
- Verify a selector against the actual screen (Appium Inspector or the UI hierarchy) before relying on it.
- Rely on auto-waiting and `expect-webdriverio` matchers (`await expect(element).toHaveAttribute('selected', 'true')`) instead of `browser.pause()`.
- `noReset: true` preserves application data, so data carries over between runs. Never turn it off: with this configuration, `noReset: false` makes the driver run `pm clear` on AntennaPod at session start.
- `forceAppLaunch: true` force-stops and relaunches AntennaPod at the start of every Appium session, including `wdio session open`. This can interrupt playback or downloads. A test must still set up its own starting screen.
- To explore the app from the shell, use `npx.cmd wdio session`.
- If the `wdio-mcp` MCP server is available, it can also be used to explore the app or verify a selector.
- When a test fails, read the test output and the Appium server log before changing code.

### Safeguards

These apply to every agent and workflow, including the main assistant and subagents. Approval must come explicitly from the user, and covers only what it names.

- Get approval before running tests or accessing the Android device (including `adb`, `wdio session`, MCP tools and anything that loads `wdio.conf.js`). Approval to write code is not approval to run it.
- Get approval before any action that could change application data or settings.
- Never reset or clear app data, run `pm clear`, uninstall the app, change permissions or do anything else destructive without explicit approval.

### Device selection

When `wdio.conf.js` is loaded, it runs `adb devices`, picks one Android device or emulator, and stops with an error if it cannot:

- `ANDROID_SERIAL` not set: exactly one device must be listed.
- `ANDROID_SERIAL` set: that device must be listed. No other device is used.
- The chosen device must be in state `device`, not `offline` or `unauthorized`.

Loading the file therefore accesses the device. `node --check` does not load it.

Agents: if selection fails, report it and ask the user. Never pick a device yourself. PowerShell tool calls may not keep variables, so after the user names a device, set it in the same command that uses it: `$env:ANDROID_SERIAL = '<serial>'; ...`
