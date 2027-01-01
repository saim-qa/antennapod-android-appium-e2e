# CI startup investigation

Some CI runs failed before any test could do useful work: the Android launcher stopped responding while the emulator was starting. This document describes how the failure was identified, how one suspected cause was tested with 40 CI runs, what changed as a result and what remains unknown.

The short version: the GitHub Action that starts the emulator sent a key press right after boot. With that key press, 5 of 20 runs failed. Without it, 0 of 20 failed. The workflow now uses a fork of the action that does not send it.

Per-run data:

- [ci-experiment-40.csv](data/ci-experiment-40.csv): the 40 runs of the controlled experiment
- [ci-baseline-10.csv](data/ci-baseline-10.csv): the 10 runs made before it

All runs described here were made on 2026-12-31 and 2027-01-01.

## The failure

The workflow uses [android-emulator-runner](https://github.com/ReactiveCircus/android-emulator-runner) to create and boot an Android emulator, then runs [scripts/ci-e2e.sh](../scripts/ci-e2e.sh) on it. In the failed runs, Android showed the dialog "Quickstep isn't responding". Quickstep is the name of the launcher, the app that draws the home screen (package `com.android.launcher3`).

This is an ANR, short for "Application Not Responding". Android reports one when an app does not handle something in time. The limit depends on what the app failed to respond to. The one seen in these logs is the input-dispatch timeout for a key press, which the log gives as 5000 ms. It differs from a crash: the process has not necessarily died, but Android puts a dialog on top of the screen and asks whether to close the app or wait.

The app with the problem was the launcher, not AntennaPod. That was easy to miss from the test output. The first run to fail this way (commit `1808535`) had no startup check, so AntennaPod was installed and the tests started. All six failed because they could not find the bottom navigation bar. The screenshot taken at the end showed AntennaPod's Home screen dimmed behind the launcher's dialog. An "element wasn't found" error therefore did not mean that a selector was wrong or that the app under test had failed.

Later runs had a startup check, the launcher-readiness gate [described below](#diagnostics-and-the-startup-check), which stops the job when it sees such a dialog. In those failures the six tests were never started.

## What the logs showed

All nine ANR failures show the same sequence. Step 1 is from the job log, and steps 2 to 4 are from the emulator's system log (`logcat`):

1. The action sent `adb shell input keyevent 82` once Android reported that it had booted. Key code 82 is the Menu key. The action's source does not say why it sends it.
2. Android's input dispatcher logged that it was waiting because no window had focus, and that it would wait 5000 ms.
3. About 5 seconds later it logged `Dropping KEY event because there is no focused window`.
4. A few milliseconds after that, it logged an ANR in the launcher with the reason "Input dispatching timed out (Application does not have a focused window)".

Focus explains why a key press can cause this. Unlike a tap, which goes to whatever is under the finger, a key press has no screen position and goes to the window that has input focus. During the first boot the launcher is still starting and may have no window ready to receive it. The dispatcher holds the event, and if no window takes focus within 5 seconds it gives up and blames the app that was expected to provide the window.

Run 8 of the experiment is a typical example. Times are UTC.

| Time | Source | Event |
|---|---|---|
| 08:38:18.7 | Runner | The action starts the `input keyevent 82` command |
| 08:38:18.988 | Emulator | Dispatcher waits for a launcher window, limit 5000 ms |
| 08:38:23.989 | Emulator | Key event dropped |
| 08:38:23.997 | Emulator | ANR in `com.android.launcher3` |
| 08:38:24.010 | Emulator | Input focus reaches the launcher window |
| 08:38:24.3 | Runner | The key command returns |
| 08:38:24.6 | Runner | The startup check sees the ANR dialog and stops the job |

The launcher's window was ready 13 ms after the ANR was logged. The runner and the emulator have separate clocks, so times from different sources are only approximately comparable.

Across the eight failed runs that had the startup check, the dropped event was logged 4.9 to 5.6 seconds after the command started, and 4.85 seconds after it in the earlier run of `1808535`.

The drop message does not say which program sent the key. The connection to the action rests on the timing above and on the experiment below, where removing the command was the only change.

### Why only some runs failed

The same command ran in passing runs too. In the 20 upstream runs of the experiment:

- In 5, the command returned within 0.2 seconds. The reason is not known.
- In 10, the dispatcher had to wait, and the launcher got focus in 1.9 to 4.65 seconds, inside the limit.
- In 5, the limit expired.

Across the 40-run experiment and the separate 10-run baseline, all seven runs where the key-event command returned within 0.2 seconds (five experiment runs and two baseline runs) show `FallbackHome` holding or gaining focus at around the same time. This is consistent with the placeholder home window being involved, but the clocks are not synchronised and the logs do not record key-event delivery. We therefore cannot establish which window received the key.

Across the experiment and the baseline, four failed runs have logs that reach the moment the launcher got focus: two from each. In these, focus arrived 5.0 to 5.5 seconds after the dispatcher began waiting for the launcher, just past the limit.

## Diagnostics and the startup check

Two things were added before the cause was tested. Neither removes the failure.

The diagnostics ([scripts/diagnostics.js](../scripts/diagnostics.js)) record which window has focus at a few points, capture Android's event log, and report ANR, crash and dropped-key records. They are observe-only: they never change whether a job passes. Their capture starts after the startup check, so when the check stops a job, there is only the log dump it makes on failure, a focus record and a screenshot. There is no event capture, Appium log or test log for those runs.

The launcher-readiness gate, in `ci-e2e.sh`, runs before anything else touches the emulator. Every 2 seconds it reads `mCurrentFocus` from `adb shell dumpsys window displays`, which is the window the window manager has chosen to give focus to. It passes after three consecutive readings that show the launcher, fails immediately if the focused window is an ANR or error dialog, and gives up after 180 seconds.

`mCurrentFocus` is useful here because an ANR dialog becomes the focused window, so the gate can see it even though the launcher is the screen underneath. It also has a limit: the window manager chooses a window slightly before input can reach it, and a single good reading can be followed by a dialog. This happened in baseline run 6, where the first poll showed the launcher and the poll 2 seconds later showed the ANR dialog. Requiring three readings caught it.

The gate turns a confusing set of six test failures into one clear startup error. It cannot prevent the ANR, because the action sends its key and waits for the command to return before the script containing the gate starts. In 7 of the 8 gated failures the dialog was already there at the first poll.

## Baseline: ten runs

After the gate was added, the same commit (`d0caac3`, upstream action) was run 10 times: 7 passed and 3 failed, all three with the launcher ANR. The 18 tests in the failed jobs were not started, and the other 42 passed. Data: [ci-baseline-10.csv](data/ci-baseline-10.csv).

This showed that the failure was frequent enough to study. It could not show a cause, since nothing was varied, and ten runs give only a rough idea of the failure rate.

## Experiment

The hypothesis was that the startup key press caused the ANR. If so, removing it and changing nothing else should make the failure disappear.

The key press is built into the action and has no setting to turn it off, so the action was forked. The [fork's one commit](https://github.com/saim-qa/android-emulator-runner/compare/a421e43855164a8197daf9d8d40fe71c6996bb0d...98accaf26c42e2cdb82412d9018d55b8c6e78415) deletes that call from the TypeScript source and from the compiled JavaScript that GitHub actually runs. Nothing else in the action changed.

| | Upstream | Fork |
|---|---|---|
| Action | `ReactiveCircus/android-emulator-runner` at `a421e43855164a8197daf9d8d40fe71c6996bb0d` (v2.38.0) | `saim-qa/android-emulator-runner` at `98accaf26c42e2cdb82412d9018d55b8c6e78415` |
| Project commit | `d0caac38100c6bfb7874dd48dc7aed9e99a33efd` | `a2ed5cdd426802d1e1c5f634ffa840d0c30e8c4f` |

The two project commits differ only in the line of the workflow that names the action. Tests, gate, diagnostics, emulator settings and the AntennaPod APK were the same.

The 40 runs were organised as 20 pairs, one run of each action per pair. The order within each pair was recorded before the first run; upstream went first in 9 pairs. The experiment notes describe the order as random, but the method used to generate it was not preserved. Pairing keeps the two actions close together in time, so that a change in GitHub's runners or download servers during the session would be likely to affect both. Runs were made one at a time, none was re-run or cancelled, and the number of runs was fixed at the start.

All 40 ran on runner image `ubuntu-24.04` 20261129.29.1 with Android Emulator 37.3.10.0, between about 08:17 and 10:11 UTC.

## Results

| Action | Runs | Passed | Failed | Tests passed | Tests failed | Tests not started |
|---|---|---|---|---|---|---|
| Upstream | 20 | 15 | 5 | 90 | 0 | 30 |
| Fork | 20 | 20 | 0 | 120 | 0 | 0 |

The five failures were runs 8, 18, 20, 28 and 31. Each shows the key command, the dropped key event about 5 seconds later and the launcher ANR, and each was stopped by the gate. In all five pairs that contained a failure, the fork run of the same pair passed.

No ANR, crash or dropped key event appeared in the captured logs of the 20 fork runs. The missing dropped-key message is expected, because there was no key to drop. The results that test the hypothesis are the absence of the ANR and the passing tests.

The fork did not make the emulator or launcher start faster. In fork runs the gate waited 6 to 10 seconds (median 6), against 4 to 10 seconds (median 4) in passing upstream runs. The upstream runs had already spent time blocked on the key command before the gate started, so these two waits are not measured from the same point.

## What the statistics say

The question is whether a split of 5 failures against 0 could easily happen by chance if the two actions failed equally often. A p-value is the probability of a split at least this uneven under that assumption.

| Test | One-sided p | Two-sided p |
|---|---|---|
| Fisher exact, 5 of 20 against 0 of 20 | 0.024 | 0.047 |
| Exact McNemar, paired | 0.031 | 0.063 |

Fisher's test treats the 40 runs as two independent groups. McNemar's test uses the pairing: it looks only at the pairs where the two actions gave different results. There were five, and the fork passed in all of them. If neither action were better, each such pair would be a coin toss. Five heads in five tosses has a probability of 1 in 32, the one-sided value. Allowing for five tails as well gives 1 in 16, the two-sided value.

A one-sided test asks only whether the fork fails less often. A two-sided test also allows for it failing more often, and is the stricter choice. The records do not show whether a one-sided or two-sided test was chosen before the runs, so both are reported. The more cautious figure to rely on is the paired two-sided value, 0.063, which is slightly above the conventional threshold of 0.05. The evidence is therefore moderate, and it would be wrong to read it as settling the matter. A p-value also says nothing about why a difference occurred. The case for the key press rests on the p-values together with the single controlled change and the sequence in the logs.

Seeing 0 failures in 20 runs does not show that the failure rate is zero. A true failure rate of about 14% would still produce 20 passes in a row 5% of the time, so 14% is the one-sided 95% upper bound for the fork.

## Adoption

The change was adopted on `main`. [e2e.yml](../.github/workflows/e2e.yml) refers to the fork by its full commit SHA:

```yaml
- uses: saim-qa/android-emulator-runner@98accaf26c42e2cdb82412d9018d55b8c6e78415 # v2.38.0-no-keyevent
```

A branch or tag can be moved to different code; a commit SHA always names the same code. The tag name in the comment is only a label for the reader. The action still does everything else it did before, including disabling animations, running the script and shutting the emulator down. The gate and diagnostics stay in place, so a launcher ANR from some other cause would still be reported.

One run was then made on `main` (commit `c72f377`, [run 53128912184](https://github.com/saim-qa/antennapod-android-appium-e2e/actions/runs/53128912184)). The gate passed after 8 seconds, all six tests passed, and the captured logs showed no ANR, crash or dropped key. One passing run says nothing about long-term reliability.

These results are separate from the project's [full CI history](test-results.md#2027-01-01-ci-history) of 55 runs. That total mixes different versions of the tests and workflow, including the deliberate upstream runs above, so it is not a reliability figure for the current setup.

## Limitations

- The experiment covers one window of about two hours, on one runner image and one emulator version. GitHub updates both over time.
- The samples are small. The fork could still fail at a rate this experiment would not detect.
- Nothing was blinded. The same AI assistant (Claude Code) designed the experiment, ran it and analysed it.
- Failed jobs stopped at the gate, before the normal log capture began, so their records are incomplete. The focus timing is missing for some of them.
- The Android system image revision was recorded only in jobs that got past the gate. It was revision 2 in all of those.
- The logs show the order of events, not every step inside Android that leads from a slow launcher start to the ANR.
- This addresses one cause. Emulator startup can fail in other ways. One earlier run failed because `adb` reported the device offline during APK installation, and the cause of that is not known.

## Reproducing and maintaining this

### Checking the data

| Column | Meaning |
|---|---|
| `run` | Order of execution within that file |
| `pair`, `order_in_pair` | Pair number and position in the pair (experiment only) |
| `action` | `upstream` or `fork` |
| `commit` | Project commit that was run |
| `run_id` | GitHub Actions run. Open `https://github.com/saim-qa/antennapod-android-appium-e2e/actions/runs/<run_id>` |
| `result` | `pass` or `fail` for the whole job |
| `gate_result`, `gate_wait_s` | Outcome of the launcher gate and, when it passed, how long it took |
| `tests_passed`, `tests_failed`, `tests_not_started` | Counts out of six. No test was skipped |
| `launcher_anr_logged`, `dropped_key_logged` | Whether the captured logs contain the record. `no` does not prove it never happened |
| `keyevent_sent` | Whether the job log shows the action sending the key |
| `emulator_boot_s` | Boot time reported by the emulator |
| `keyevent_command_s` | Time from the start of the key command to the next command. Blank when no key was sent |
| `key_to_drop_s` | Start of the key command (runner clock) to the dropped event (emulator clock). Blank when nothing was dropped |
| `launcher_focus_wait_s` | Dispatcher starting to wait for a launcher window, until input focus reached it. Blank when the dispatcher did not wait, or the log ends first |

The CSV values were extracted from the job logs and the uploaded artifacts. Neither is stored in the repository, but while GitHub keeps them, anyone signed in to GitHub can read the job logs and download the artifacts. The workflow keeps its artifacts for 14 days. Job logs follow the repository's retention setting, which was 90 days on 2027-01-01. GitHub's retention limit can also remove the run pages, so the run links may stop working. The CSVs and the tables here will remain, but without the logs a reader cannot re-derive the values.

To repeat the comparison, create two branches that differ only in the `uses:` line, decide the number of runs and their order before starting, run them one at a time, and do not re-run failures.

### Before upgrading the action or changing the fork

First check whether upstream still sends `input keyevent 82`, or now lets you turn it off. If either has changed, return to the upstream action. If a fork is still needed, follow [Updating the emulator action](ci.md#updating-the-emulator-action) in the CI guide.
