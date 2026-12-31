# Test results

## 2026-12-31: physical-device run from the clean public copy

**Result: all seven tests passed.**

This record was prepared from terminal results supplied by the maintainer. The raw output is not stored in the repository.

### Environment

| Item | Value |
|---|---|
| Device | Redmi Note 12 (physical device) |
| Android | 15 (API 35) |
| Appium | 3.9.1 |
| UiAutomator2 driver | 8.7.3 |
| WebdriverIO | 10.2.0 |
| Appium listener | `127.0.0.1:4723` |
| App under test | AntennaPod (installed version not verified by the tests; the project targets 3.13.0) |

### Results

| Spec file | Passing |
|---|---|
| `more-menu.e2e.js` | 5 |
| `navigation.e2e.js` | 1 |
| `test.e2e.js` | 1 |
| **Total** | **7** |

- Spec files: 3 passed, 3 total
- Tests: 7 passed, 0 failed
- Total duration: 00:01:05

The seven tests are six navigation and empty-state scenarios (AP-NAV-001 and AP-NAV-002A to 002E) and one connection check. See the [test plan](../test-plans/navigation.md).

### Limits of this evidence

- This is one run on one device. It does not show compatibility with other Android devices or versions, or that the tests pass consistently.
- The tests do not check the installed AntennaPod version.
- The suite does not test subscribing, downloading, playback or screens that contain data.
- This was not a CI run. The [first CI run](#2026-12-31-first-github-actions-ci-run) is recorded below.

## 2026-12-31: post-override regression run

**Result: all seven tests passed.**

This is a separate, later run than the one above. It was made after adding an npm override for `ws`; the run above was made before that change. This record was prepared from the run's terminal output, the Appium server log and checks of the installed packages and device. The raw output is not stored in the repository.

**Earlier attempt:** an earlier attempt on 2026-12-31, also using the override, failed during Appium session creation, and no tests executed. The location permissions of the Appium Settings helper app were denied on the device, and the device log showed the app crashing for lack of them. The permissions were restored and verified before the successful run recorded in this section.

### Environment

| Item | Value |
|---|---|
| Device | Redmi Note 12 (physical device) |
| Android | 15 (API 35) |
| AntennaPod | 3.13.0 (version code 3130095), read from the device; the tests do not check it |
| Node.js | 24.24.0 |
| npm | 11.21.3 |
| Appium | 3.9.1 |
| UiAutomator2 driver | 8.7.3 |
| WebdriverIO | 10.2.0 |

### Dependency state

- Appium resolved `ws@8.23.4` through the package override.
- The `ws@8.22.0` copy bundled with UiAutomator2 was unchanged.

These versions were checked with `npm ls ws --all`.

### Results

| Spec file | Passing |
|---|---|
| `more-menu.e2e.js` | 5 |
| `navigation.e2e.js` | 1 |
| `test.e2e.js` | 1 |
| **Total** | **7** |

- Spec files: 3 passed, 3 total
- Tests: 7 passed, 0 failed, 0 skipped, 0 not executed
- Total duration: about 1 minute
- Appium sessions: all three were created on the first request and deleted cleanly
- No Appium Settings or WebSocket errors were found in the reviewed logs

### Limits of this evidence

- This was one successful run on one physical device. It does not establish compatibility with other devices or environments, or that the tests pass consistently.
- BiDi was not verified.
- The tests cover only the navigation and empty-state scope in the [test plan](../test-plans/navigation.md), plus one connection check.
- This was not a CI run.

## 2026-12-31: first GitHub Actions CI run

**Result: all seven tests passed, in one run.**

This is a separate run from the two physical-device runs above. It ran on an Android emulator. This record was prepared from the run's job log and its uploaded logs.

- Run: [e2e #1](https://github.com/saim-qa/antennapod-android-appium-e2e/actions/runs/53028348900), started manually
- Commit: `a0fcc202a17131caa3dd81c627c2ba3dfdd91ad8` (`main`)
- Uploaded logs: artifact `e2e-logs-1`, which expires on 2027-01-14. The logs are not stored in the repository.

### Environment

| Item | Value |
|---|---|
| Runner | GitHub Actions `ubuntu-24.04` |
| Device | Newly created x86_64 emulator, `pixel_6` profile |
| Android | 15 (API 35), `default` system image |
| Android Emulator | 37.3.10.0 |
| AntennaPod | 3.13.0, newly installed; the CI script checked the APK checksum, signing certificate and installed version |
| Node.js | 24.24.0 |
| Java | Temurin 21 |
| Appium | 3.9.1 |
| UiAutomator2 driver | 8.7.3 |

### Results

| Spec file | Passing |
|---|---|
| `more-menu.e2e.js` | 5 |
| `navigation.e2e.js` | 1 |
| `test.e2e.js` | 1 |
| **Total** | **7** |

- Spec files: 3 passed, 3 total
- Tests: 7 passed, 0 failed, 0 skipped
- No first-run screen or permission prompt appeared

### Limits of this evidence

- This was one successful run. It does not show that the tests pass consistently.
- No failing run has been observed in CI, so failure reporting has not been demonstrated there.
- The result does not extend to physical devices, other Android versions or other system images. The Linux evidence applies to the GitHub Actions `ubuntu-24.04` runner only.
- The tests cover only the navigation and empty-state scope in the [test plan](../test-plans/navigation.md), plus one connection check.
