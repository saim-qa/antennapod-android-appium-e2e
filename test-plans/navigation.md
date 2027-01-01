# Test plan: AntennaPod navigation

Status: AP-NAV-001 is automated and has passed (as reported by the maintainer). AP-NAV-002A to 002E are implemented and passed on the physical device (see AP-NAV-002, "Automated execution"). AP-NAV-002F and AP-NAV-003 are not automated. The maintainer reported that all seven tests (six scenario tests and the connection check) later passed together in the development project (3 spec files, 7 passing). All seven tests also passed in a run from the clean public copy on 2026-12-31; see [the recorded results](../docs/test-results.md). The connection check has since been removed: the current suite has six scenario tests in two spec files. Run counts of seven, here and in the recorded results, include it.

## Exploration summary

Two read-only runs on a physical Android phone (`de.danoeh.antennapod`), each with a session opened from `wdio.conf.js`.

- **2026-12-30, first run:** Home, Queue, Inbox, Subscriptions, More menu, Episodes, Downloads, Playback history, Favorites, Statistics (first tab only), Add podcast, Settings (top level), Search (no query)
- **2026-12-31, AP-NAV-002 run:** More menu, Episodes, Downloads, Playback history, Favorites, Statistics (all three sub-tabs). It started and ended on Home.

**Opened in the second run.** Opening a panel does not test what is inside it.

| Panel | Opened and closed with Back | Its options |
|---|---|---|
| "More options" menu on Episodes, Downloads, Favorites and Statistics (Subscriptions sub-tab) | Yes | Entries Observed only; none selected |
| Episodes Filter | Yes | Filter options and Clear Observed only; none tapped |
| Download log | Yes | Empty log; `~Clear history` Observed only |
| Statistics Filter | Yes | Checkbox, date controls and OK Observed only; none tapped |

Playback history has no "More options" menu.

- **Not explored:**
  - Customize navigation (skipped, because leaving the dialog might save a setting)
  - The effect of any menu entry, filter option or clear/reset action
  - "More options" menus on other screens, and on the Statistics Years and Downloads sub-tabs
  - Search opened from the five More screens
  - Settings sub-screens
  - Every control on Add podcast
  - Any screen that needs a podcast or episode

## Starting application state

All items in this section are **Observed** in the 2026-12-30 run. The 2026-12-31 run opened on Home and was left on Home.

- The app opened on the **Subscriptions** tab. Why it opened there is unknown; remembering the last tab is an assumption.
- There were no subscriptions, queued episodes, inbox episodes, downloads, history or favorites. Statistics showed "0.0 hours".
- The app was left on the Subscriptions tab at the end of the run.

## Status key

- **Observed:** the element or screen was seen.
- **Exercised:** the interaction was performed and its outcome was checked.
- **Assumed:** not verified.

These statuses describe exploration. Automated test runs are recorded separately, and a status says so where it relies on one.

## Existing coverage

| Spec | Covers | Overlap |
|---|---|---|
| `test/specs/navigation.e2e.js` with `test/pageobjects/navigation.page.js` | One test for Home, Queue, Inbox and Subscriptions. Checks each tab's `selected` attribute; the Home welcome title and message; the Queue, Inbox and Subscriptions empty-state titles; the Queue info bar; the "Add podcast" button | Implements AP-NAV-001. No AP-NAV-002 or 003 coverage |
| `test/specs/more-menu.e2e.js` with `test/pageobjects/navigation.page.js` | Five tests, each from Home through More to Episodes, Downloads, Playback history, Favorites or Statistics. Checks the title, More selection and empty or zero state; Filter and Download log controls are checked as displayed | Implements AP-NAV-002A to 002E |

No spec was run during either exploration run.

## Selector notes (apply to all scenarios)

Resource IDs are preferred. Where each observation comes from:

- **2026-12-30 run:** the table and notes below. Resource ID selectors were **Observed** in XML source only; the accessibility IDs and `UiSelector().text(...)` forms were **Exercised**.
- **2026-12-31 run:** resource ID selectors for the Home tab, More tab, More menu items and screen contents were **Exercised**. The list is under AP-NAV-002, "Selectors".
- **AP-NAV-001 automation:** uses the resource ID selectors for the Home, Queue, Inbox and Subscriptions tabs, so its reported pass exercises them.

| Element | Preferred selector (Observed 2026-12-30) | Form exercised 2026-12-30 |
|---|---|---|
| Home tab | `android=new UiSelector().resourceId("de.danoeh.antennapod:id/bottom_navigation_home")` | `~Home` |
| Queue tab | `...resourceId("de.danoeh.antennapod:id/bottom_navigation_queue")` | `~Queue` |
| Inbox tab | `...resourceId("de.danoeh.antennapod:id/bottom_navigation_inbox")` | `~Inbox` |
| Subscriptions tab | `...resourceId("de.danoeh.antennapod:id/bottom_navigation_subscriptions")` | `~Subscriptions` |
| More tab | `...resourceId("de.danoeh.antennapod:id/bottom_navigation_more")` | `~More` |
| More menu item | `android=new UiSelector().resourceId("de.danoeh.antennapod:id/titleLabel").text("<name>")` | `android=new UiSelector().text("<name>")` |
| Empty-state title | `...resourceId("de.danoeh.antennapod:id/emptyViewTitle")` | not used to act |
| Home welcome title | `...resourceId("de.danoeh.antennapod:id/titleLabel").text("Welcome to AntennaPod!")` | not used to act |

- A selected tab has `selected="true"` and `clickable="false"` (Observed). `snapshot -i` leaves it out.
- `titleLabel` is also the ID of "Welcome to AntennaPod!" on Home, so always add the text.
- On Statistics, `~Subscriptions` matches both the bottom tab and a Statistics sub-tab with the same content description (Observed in XML). The 2026-12-31 run counted 2 matches. A strict-selector error is still **Assumed**. Use resource IDs for bottom tabs. The sub-tab `~Downloads` shares its label with the More menu item.
- Toolbar titles are TextViews with no resource ID (Observed).
- **Windows PowerShell 5.1:** escape inner double quotes when passing a `UiSelector` to `npx.cmd wdio session`, even inside single quotes: `'android=new UiSelector().resourceId(\"...\")'`. Unescaped quotes are stripped and the selector fails to parse (seen 2026-12-31). This does not apply to JavaScript test files.

---

## AP-NAV-001: Switch between the main tabs and see each empty state

- **Priority:** P1
- **Business purpose:** A new user can reach each primary section and is told why it is empty.
- **Preconditions:** AntennaPod 3.13.0. No subscriptions, queue, or inbox episodes. `noReset` is on, so the test must not rely on the launch tab: it starts by tapping Home. App language is **English**, because assertions use visible text.
- **Dependencies:** Empty app data. No network needed (Assumed).

| # | Test step | Status | Expected result | Status |
|---|---|---|---|---|
| 1 | Tap Home | Exercised | Home selected; "Welcome to AntennaPod!" and "You are not subscribed to any podcasts yet. Open the menu to add a podcast." shown | Exercised |
| 2 | Tap Queue | Exercised | Queue selected; "No queued episodes"; info bar `id/info_bar` reads "0 episodes • 0\u00A0minutes left" (`\u00A0` is a non-breaking space) | Exercised |
| 3 | Tap Inbox | Exercised | Inbox selected; "No episodes in the inbox" | Exercised |
| 4 | Tap Subscriptions | Exercised | Subscriptions selected; "No subscriptions"; "Add podcast" button (`id/subscriptions_add`) shown | Exercised |

**Evidence:** text snapshots of all four tabs; XML source showing `selected="true"` on the active tab for each.

**Risks and limitations**
- The empty-state assertions fail if anyone adds data on the device.
- Do not swipe down on these screens: `id/swipeRefresh` is present and a pull would fetch feeds (Assumed).
- The app is left on whichever tab the test visits last.

---

## AP-NAV-002: Open the library screens from the More menu

Feature group for AP-NAV-002A to 002E, with the optional 002F.

- **Group business purpose:** Secondary sections (Episodes, Downloads, Playback history, Favorites, Statistics) stay reachable and show a correct empty or zero state.
- **Group preconditions:**
  - AntennaPod 3.13.0.
  - No subscriptions, episodes, downloads, history, favorites or listening time.
  - This is the empty app state **observed** on the test device, not a verified first-launch installation.
  - App language is **English**, because selectors and assertions use visible text. The app showed English in both runs (Observed).
  - Device locale uses a **decimal point** for numbers, because AP-NAV-002E asserts "0.0 hours". Both runs showed "0.0 hours" (Observed); the locale setting itself was not checked.
- **Isolation:** every scenario, including 002F, navigates Home → More → its destination itself and does not rely on the screen a previous test left.
- **Dependencies:** Empty app data. The default bottom bar, with these items under More. No network needed (Assumed).
- **Last investigated:** 2026-12-31 on a physical Android phone, read-only. This section is newer than the selector notes above where they differ.
- **Evidence:** All five were run as one continuous pass, starting and ending on Home, using the selectors below. Raw captures are not published.
- **Automated execution:** `test/specs/more-menu.e2e.js` passed on the physical device: 1 spec file, 5 passing (24.5s), with 002A to 002E each passing. This result was reported by the maintainer; the run output is not stored in the repository. This is separate from the exploration evidence above.

### AP-NAV-002A: Episodes

- **Priority:** P2
- **Business purpose:** Episodes stays reachable from More and shows a correct empty state.
- **Preconditions:** No subscriptions or episodes. Also the group preconditions above.

| # | Test step | Status | Expected result | Status |
|---|---|---|---|---|
| 1 | Tap Home | Exercised | Home selected | Exercised |
| 2 | Tap More | Exercised | The menu lists "Episodes" | Exercised |
| 3 | Tap "Episodes" | Exercised | Title "Episodes"; "No episodes"; "When you add a podcast, the episodes will be shown here."; More tab has `selected="true"` | Exercised |
| 4 | Check the Filter control, without tapping it | Observed | `id/filter_items` is displayed. Presence only: this does not validate filtering | Exercised (`~Filter` in exploration; `id/filter_items` in the automated run) |

- **Toolbar (Observed):** `~Search`, `id/filter_items`, `~More options`
- **"More options" entries:** Sort, Refresh (menu opened; entries not selected)
- **Other panel:** Filter (Exercised: opens, closes with Back)
- **Episodes Filter panel:** `id/filter_rows` with `id/clearFilterButton` and six pairs: Played / Not played, Paused / Not paused, Is favorite / Not favorite, Has media / No media, Queued / Not queued, Downloaded / Not downloaded. None was checked. All fit without scrolling. The pairs reuse `id/filterButton1` and `id/filterButton2`, so select them by text.
- **How step 3 was reached:** From Home, then More (first tap of the run and again in the final pass).

### AP-NAV-002B: Downloads

- **Priority:** P2
- **Business purpose:** Downloads stays reachable from More and shows a correct empty state.
- **Preconditions:** No downloaded episodes. Also the group preconditions above.

| # | Test step | Status | Expected result | Status |
|---|---|---|---|---|
| 1 | Tap Home | Exercised | Home selected | Exercised |
| 2 | Tap More | Exercised | The menu lists "Downloads" | Exercised |
| 3 | Tap "Downloads" | Exercised | Title "Downloads"; "No downloaded episodes"; "You can download episodes on the podcast details screen."; More tab has `selected="true"` | Exercised |
| 4 | Check the Download log control, without tapping it | Observed | `id/action_download_logs` is displayed. Presence only: this does not validate the download log | Exercised in the automated run only; exploration saw the button but ran no display check |

- **Toolbar (Observed):** `~Search`, `id/action_download_logs`, `~More options`
- **"More options" entries:** Delete played, Sort, Refresh (menu opened; entries not selected)
- **Other panel:** Download log (Exercised: opens, closes with Back)
- **Download log:** "No download log", "Download logs will appear here when available.", and a `~Clear history` button (not tapped). Exploration note only: AP-NAV-002B does not open the log or assert its contents.
- **How step 3 was reached:** From the Episodes screen, not directly from Home.

### AP-NAV-002C: Playback history

- **Priority:** P2
- **Business purpose:** Playback history stays reachable from More and shows a correct empty state.
- **Preconditions:** No playback history. Also the group preconditions above.

| # | Test step | Status | Expected result | Status |
|---|---|---|---|---|
| 1 | Tap Home | Exercised | Home selected | Exercised |
| 2 | Tap More | Exercised | The menu lists "Playback history" | Exercised |
| 3 | Tap "Playback history" | Exercised | Title "Playback history"; "No history"; "After you listen to an episode, it will appear here."; More tab has `selected="true"` | Exercised |

- **Toolbar (Observed):** Title only
- **"More options" entries:** No menu button
- **Other panel:** None
- **How step 3 was reached:** From the Downloads screen, not directly from Home.

### AP-NAV-002D: Favorites

- **Priority:** P2
- **Business purpose:** Favorites stays reachable from More and shows a correct empty state.
- **Preconditions:** No favorites. Also the group preconditions above.

| # | Test step | Status | Expected result | Status |
|---|---|---|---|---|
| 1 | Tap Home | Exercised | Home selected | Exercised |
| 2 | Tap More | Exercised | The menu lists "Favorites" | Exercised |
| 3 | Tap "Favorites" | Exercised | Title "Favorites"; "No favorites"; "Mark episodes as favorites by tapping the star icon."; More tab has `selected="true"` | Exercised |

- **Toolbar (Observed):** `~Search`, `~More options`
- **"More options" entries:** Refresh (menu opened; entry not selected)
- **Other panel:** None
- **How step 3 was reached:** From the Playback history screen, not directly from Home.

### AP-NAV-002E: Statistics

- **Priority:** P2
- **Business purpose:** Statistics stays reachable from More and shows a correct zero state.
- **Preconditions:** No listening time. Also the group preconditions above.

| # | Test step | Status | Expected result | Status |
|---|---|---|---|---|
| 1 | Tap Home | Exercised | Home selected | Exercised |
| 2 | Tap More | Exercised | The menu lists "Statistics" | Exercised |
| 3 | Tap "Statistics" | Exercised | Title "Statistics"; More tab has `selected="true"` | Exercised |
| 4 | Read the Subscriptions sub-tab's `selected` attribute. If it is not the string `"true"`, tap the sub-tab; otherwise do not tap | Exercised (read and tap separately in exploration; combined in the automated run, branch taken not recorded) | Subscriptions sub-tab has `selected="true"` | Exercised |
| 5 | Check the total | Exercised | `id/total_time` reads "0.0 hours" | Exercised |

- **Toolbar (Observed):** `id/statistics_filter`, `~More options` (on the Subscriptions sub-tab)
- **"More options" entries:** Reset statistics data, AntennaPod Echo (menu opened; entries not selected)
- **Other panel:** Filter dialog (Exercised: opens, closes with Back)
- **Statistics Filter dialog:** title "Filter"; checkbox "Include duration of episodes that are just marked as played"; From "Dec 2026"; To "Today"; "Past year", "All time", "OK"; "Notice: Playback speed is never taken into account." Nothing in it was tapped.
- **How step 3 was reached:** From the Favorites screen, not directly from Home.

### Selectors

`id(x)` means `android=new UiSelector().resourceId("de.danoeh.antennapod:id/x")`.

| Element | Selector | Status |
|---|---|---|
| Home tab, More tab | `id(bottom_navigation_home)`, `id(bottom_navigation_more)` | Exercised |
| Menu item | `id(titleLabel)` followed by `.text("<name>")` | Exercised |
| Screen title | `id(toolbar)` followed by `.childSelector(new UiSelector().className("android.widget.TextView"))` | Exercised on all five |
| Empty-state title and message | `id(emptyViewTitle)`, `id(emptyViewMessage)` | Exercised (text read) on AP-NAV-002A to 002D |
| Statistics total | `id(total_time)` | Exercised (text read) |
| Statistics Subscriptions sub-tab | `id(sliding_tabs)` followed by `.childSelector(new UiSelector().description("Subscriptions"))` | Exercised |
| Statistics Years, Downloads sub-tabs | `~Years`, `~Downloads` | Exercised |
| Episodes Filter, Download log, Statistics Filter | `id(filter_items)`, `id(action_download_logs)`, `id(statistics_filter)` | Exercised |

`~Subscriptions` matched **2** elements on Statistics (bottom tab and sub-tab), so do not use it there.

### Empty, loading and scrolling conditions

- AP-NAV-002A to 002D show `id/emptyViewIcon`, `id/emptyViewTitle` and `id/emptyViewMessage`. Statistics has no empty-state view; it shows zero values.
- No progress bar was present when each screen was read. A brief loading state could have been missed, so loading behaviour is unverified. Use auto-waiting matchers.
- No vertical scrolling was needed, so no swipe was performed. The Statistics `id/viewpager` reports `scrollable="true"`; swiping between sub-tabs was not tried.
- `id/swipeRefresh` is present on AP-NAV-002A to 002D. Do not swipe down: a pull would likely fetch feeds (Assumed).
- Behaviour with data (lists, rows, scrolling, non-zero statistics) is unverified.

### Optional scenario

**AP-NAV-002F (P3, proposed): Statistics sub-tabs show zero values.** Same preconditions as the group. Starts with its own Home → More → "Statistics" navigation, then:

| # | Test step | Status | Expected result | Status |
|---|---|---|---|---|
| 1 | Tap `~Years` | Exercised | Years selected; `id/barchart_description` reads "Time played per month"; `id/hoursLabel` reads "0.0 hours"; no Filter button | Exercised |
| 2 | Tap `~Downloads` | Exercised | Downloads selected; `id/total_time` reads "0 B"; `id/total_description` reads "Total size of 0 episodes on the device"; no Filter button | Exercised |
| 3 | Tap the Subscriptions sub-tab | Exercised | Subscriptions selected; "0.0 hours"; Filter button returns | Exercised (the Filter button was then tapped and opened its dialog) |

**Toolbar panels (not yet a scenario):** opening and closing the Episodes Filter, Download log and Statistics Filter is read-only as far as observed. It adds little until there is data to filter or log.

### Risks and limitations

- The empty and zero assertions fail if anyone adds data on the device.
- Do not assert the Subscriptions sub-tab's `id/total_description` ("Played between Dec 2026 and Dec 2026"): it depends on the date.
- On Years, `id/yearLabel` reads "0 " (with a trailing space). It looks like a placeholder for no data; do not assert it.
- "Delete played", `~Clear history`, "Reset statistics data", the filter options and "Refresh" change data or fetch feeds. A test must not tap them.
- `~Search` on these screens was seen but not tapped.
- Whether the app remembers the last Statistics sub-tab is unknown. A test should not assume which one opens; this run left it on Subscriptions.
- Changing the bottom bar through Customize navigation would move items out of this menu (Assumed).

### Design decisions

1. Five independent scenarios, 002A to 002E.
2. Each navigates Home → More → destination.
3. 002E makes sure the Subscriptions sub-tab is selected, tapping it only if it is not, before checking the total.
4. English is a precondition.
5. Empty-state title and message are both asserted.
6. Filter (002A) and Download log (002B) controls are asserted as displayed.
7. P2 for 002A to 002E, P3 for 002F.
8. 002F stays a separate, optional scenario.
9. The five tests share one `openFromMore` helper but stay as explicit `it` blocks; a table-driven form was rejected.

**Limits of the approved assertions**

- They suit an app with no data. They were written against a device that was never reset. They later passed in GitHub Actions on newly created API 35 emulators, with no first-launch dialog blocking them ([CI history](../docs/test-results.md#2027-01-01-ci-history)). This does not show the same for other devices or Android versions.
- An empty state could also appear if loading data failed; with no data the two cannot be told apart (Assumed).
- The control checks would catch a missing button, not a button that does nothing.

---

## AP-NAV-003: Leaving a screen returns the user to Home

- **Priority:** P2
- **Business purpose:** Back navigation is predictable and never drops the user out of the app from an inner screen.
- **Preconditions:** App on the Home tab. No data requirement for the navigation itself.
- **Dependencies:** Shares menu selectors with AP-NAV-002.

| # | Test step | Status | Expected result | Status |
|---|---|---|---|---|
| 1 | Tap Inbox, press Android Back | Exercised | Home shown; package still `de.danoeh.antennapod` | Exercised |
| 2 | Tap More, Episodes; press Back | Exercised | Home shown (not the More menu) | Exercised |
| 3 | Tap More, Settings; tap `~Navigate up` | Exercised | Home shown; activity `.activity.MainActivity` | Exercised |
| 4 | Tap More, Settings; press Back | Exercised | Home shown | Exercised |
| 5 | On Home, tap `~Search` | Exercised | Search field `id/search_src_text` focused, keyboard shown, "Type a query to search" | Exercised |
| 6 | Press Back once | Exercised | Keyboard closes; Search stays open | Exercised |
| 7 | Press Back again | Exercised | Home shown | Exercised |

**Evidence**
- Back was sent with `browser.back()`.
- Downloads, Playback history, Favorites, Statistics and Add podcast also returned to Home on Back. There, and in step 7, this was read from the Home tab being absent from the interactive snapshot (the selected tab is omitted), not from the screen title.
- Keyboard state came from `adb shell dumpsys input_method` (`mInputShown` true, then false).
- Settings search field is `id/search`; section titles use `android:id/title`. The toolbar `~Collapse` button on Search was seen but not tapped.

**Risks and limitations**
- The More screens, Settings and Search were all opened while Home was the current tab, so this run cannot tell "returns to Home" from "returns to the previous tab" for them. Repeat from another tab before asserting Home. Only step 1 separates the two (Inbox was reached from Queue and Back went to Home).
- Back on the Home tab itself was not tried and might exit the app (Assumed). Do not add it without checking.
- If the keyboard does not appear in step 5, one Back would leave Search and the second could leave the app. The test should check the keyboard state before step 6.
- Tap no Settings row: that would open sub-screens where a tap can change a setting.

---

## Candidates that need separate approval (not attempted)

| Candidate | Action needing approval | Data affected |
|---|---|---|
| Search for a term and see results or a no-results state | Type and submit text | Possibly none; online search uses the network |
| Add a podcast and see it in Subscriptions, then remove it | Subscribe and unsubscribe | Subscriptions, inbox, downloads |
| Customize navigation | Change a setting | Bottom bar layout |

Opening **Add podcast** (from More) was exercised and is read-only as far as observed. It showed `id/combinedFeedSearchEditText`, `id/discover_grid`, "Suggestions by Apple Podcasts" and `id/addViaUrlButton`. It depends on the network for suggestions (Assumed), so it is not included in any scenario in this plan (AP-NAV-001, the five AP-NAV-002 scenarios 002A to 002E, the optional 002F, or AP-NAV-003). The element tree also held an error container with a "Show suggestions" button next to the grid; whether it was visible was not checked.
