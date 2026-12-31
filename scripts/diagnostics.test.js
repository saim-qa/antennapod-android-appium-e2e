// Offline tests: node --test scripts/diagnostics.test.js
// All fixtures are SYNTHETIC, written from the Android 15 source formats. They check the
// parser logic only. They are not evidence of what the CI emulator actually prints.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const {
    WINDOWS, parseEvents, hasBootMarker, droppedKeyTimes, parseFocus, focusLine, report,
} = require('./diagnostics');

// Every fixture line ends with a newline, as a complete logcat line does
const at = (time, tag, payload, priority = 'I', tid = '655') =>
    `01-01 ${time}   538   ${tid} ${priority} ${tag.padEnd(8)}: ${payload}\n`;
const anr = (process, time = '10:00:00.000', pid = 1323) =>
    at(time, 'am_anr', `[0,${pid},${process},819674693,Input dispatching timed out (a, b)]`);
const crash = (process, time = '10:00:00.000', pid = 1323) =>
    at(time, 'am_crash', `[${pid},0,${process},819674693,java.lang.RuntimeException,boom, again,A.java,12,0]`);
const marker = at('09:59:00.000', 'boot_progress_ams_ready', '12345');
const dropped = (time) =>
    at(time, 'InputDispatcher', 'Dropping KEY event because there is no focused window', 'E');

const only = (line) => {
    const { events, unparsed } = parseEvents([line]);
    assert.equal(unparsed, 0);
    assert.equal(events.length, 1);
    return events[0];
};

for (const [name, process, owner] of [
    ['launcher ANR', 'com.android.launcher3', 'launcher'],
    ['System UI ANR', 'com.android.systemui', 'System UI'],
    ['Android system ANR', 'system', 'Android system'],
    ['Android system dialog subprocess ANR', 'system:ui', 'Android system'],
    ['AntennaPod main-process ANR', 'de.danoeh.antennapod', 'AntennaPod'],
    ['AntennaPod subprocess ANR', 'de.danoeh.antennapod:downloads', 'AntennaPod'],
    ['UiAutomator2 server ANR', 'io.appium.uiautomator2.server', 'UiAutomator2 server (on the emulator)'],
    ['Appium Settings ANR', 'io.appium.settings', 'Appium Settings helper (on the emulator)'],
    ['unrelated app ANR', 'com.android.deskclock', 'other'],
    ['package that only shares the prefix', 'de.danoeh.antennapod.test', 'other'],
    ['package that only shares the suffix', 'com.example.de.danoeh.antennapod', 'other'],
]) {
    test(name, () => {
        const event = only(anr(process));
        assert.deepEqual([event.kind, event.process, event.owner, event.pid], ['ANR', process, owner, '1323']);
    });
}

test('AntennaPod crash, with the process ID taken from the first field', () => {
    const event = only(crash('de.danoeh.antennapod', '10:00:00.000', 4242));
    assert.deepEqual([event.kind, event.owner, event.pid], ['crash', 'AntennaPod', '4242']);
});

test('unrelated crash is not attributed to AntennaPod, even if its message names it', () => {
    const line = at('10:00:00.000', 'am_crash',
        '[1,0,com.example.other,0,java.lang.Error,de.danoeh.antennapod failed,A.java,1,0]');
    assert.equal(only(line).owner, 'other');
});

test('crash continuation lines, including one starting with a bracket, are not separate records', () => {
    const text = at('10:00:00.000', 'am_crash', '[1,0,de.danoeh.antennapod,0,java.lang.Error,first line')
        + at('10:00:00.000', 'am_crash', '[second line')
        + at('10:00:00.000', 'am_crash', 'third line,A.java,1,0]');
    const { events, unparsed } = parseEvents([text]);
    assert.equal(events.length, 1);
    assert.equal(unparsed, 0);
});

test('malformed and incomplete records are counted once, not classified', () => {
    const bad = [
        '[0,1323,com.android.lau',
        '[0,1323,com.android.launcher3',
        '[0,1323,com.android.launcher3]',
        '[0,com.android.launcher3,1,reason]',
        '[]',
    ].map((payload, i) => at(`10:00:0${i}.000`, 'am_anr', payload)).join('');
    const { events, unparsed } = parseEvents([bad, bad]);
    assert.equal(events.length, 0);
    assert.equal(unparsed, 5);
});

test('lines that merely mention ANRs or crashes are ignored', () => {
    const text = at('10:00:00.000', 'ActivityManager', 'ANR in com.android.launcher3', 'E')
        + at('10:00:00.000', 'chatty', 'am_anr  : [0,1,de.danoeh.antennapod,0,x]')
        + at('10:00:00.000', 'am_anr_x', '[0,1,de.danoeh.antennapod,0,x]')
        + at('10:00:00.000', 'am_anr', '[0,1,de.danoeh.antennapod,0,x]', 'W')
        + '--------- beginning of events\n\n';
    assert.deepEqual(parseEvents([text]), { events: [], unparsed: 0 });
});

test('overlapping captures count once', () => {
    const one = marker + anr('com.android.launcher3');
    assert.equal(parseEvents([one.replace(/\n/g, '\r\n'), one]).events.length, 1);
});

test('a line cut short is ignored, so it cannot count twice', () => {
    const line = anr('com.android.launcher3');
    const result = parseEvents([line, line.slice(0, -15)]);
    assert.equal(result.events.length, 1);
    assert.equal(result.unparsed, 0);
});

test('distinct events are not merged', () => {
    const text = anr('com.android.launcher3')
        + anr('com.android.launcher3', '10:00:00.001')
        + anr('com.android.launcher3', '10:00:00.000', 999)
        + anr('com.android.systemui')
        + crash('com.android.launcher3')
        + at('10:00:00.000', 'am_anr', '[0,1323,com.android.launcher3,0,x]', 'I', '700');
    assert.equal(parseEvents([text, text]).events.length, 6);
});

test('boot marker', () => {
    assert.equal(hasBootMarker(marker), true);
    assert.equal(hasBootMarker(anr('system')), false);
    assert.equal(hasBootMarker(''), false);
});

const dumpOf = (...values) => ['WINDOW MANAGER DISPLAY CONTENTS (dumpsys window displays)',
    ...values.map((value) => `  mCurrentFocus=${value}`),
    '  mFocusedApp=ActivityRecord{1 u0 de.danoeh.antennapod/.activity.MainActivity t9}', ''].join('\n');
const window = (title) => `Window{ca0322b u0 ${title}}`;

test('focus: window, null and unreadable states', () => {
    assert.deepEqual(parseFocus(dumpOf(window(WINDOWS.launcher))), { state: 'window', title: WINDOWS.launcher });
    assert.deepEqual(parseFocus(dumpOf('null')), { state: 'none' });
    for (const dump of [dumpOf(), dumpOf('null', 'null'), dumpOf('SomethingNew(1)'), 'error: device offline\n']) {
        assert.equal(parseFocus(dump).state, 'unreadable');
    }
    assert.equal(parseFocus(`  mCurrentFocus=${window(WINDOWS.launcher)}`).state, 'unreadable');
});

test('focus: a failed or timed-out command is never a healthy observation', () => {
    const healthyLooking = dumpOf(window(WINDOWS.launcher));
    for (const [exit, why] of [['1', 'failed'], ['124', 'timed out'], ['137', 'timed out']]) {
        const line = focusLine('before-tests', 3, exit, healthyLooking);
        assert.match(line, new RegExp(`^::warning::.*adb ${why} \\(exit ${exit}\\)`));
        assert.doesNotMatch(line, /as expected|QuickstepLauncher/);
    }
    assert.match(focusLine('before-tests', 3, '0', null), /^::warning::.*unreadable \(no dump file\)/);
});

test('focus: ANR and error dialogs are warnings at every stage', () => {
    for (const title of ['Application Not Responding: com.android.launcher3', 'Application Error: com.example']) {
        for (const label of ['script-start', 'before-tests', 'after-tests', 'at-exit']) {
            assert.match(focusLine(label, 0, '0', dumpOf(window(title))), /^::warning::focus /);
        }
    }
});

test('focus: expectation depends on the stage', () => {
    const app = dumpOf(window(WINDOWS.app));
    assert.equal(focusLine('after-tests', 9, '0', app),
        'focus after-tests at +9s: AntennaPod MainActivity, as expected');
    assert.match(focusLine('before-tests', 9, '0', app), /expected the launcher/);
    assert.equal(focusLine('at-exit', 9, '0', app), `focus at-exit at +9s: observed ${WINDOWS.app}`);
});

test('dropped key events keep their timestamps', () => {
    const text = dropped('10:00:01.000') + at('10:00:02.000', 'Other', 'unrelated') + dropped('10:00:03.000');
    assert.deepEqual(droppedKeyTimes(text), ['01-01 10:00:01.000', '01-01 10:00:03.000']);
});

const healthy = {
    streamState: 'running', dumpExit: '0', logcatState: 'running',
    stream: marker, dump: marker, logcat: at('10:00:00.000', 'Other', 'fine'),
};
const reportOf = (change) => report({ ...healthy, ...change }).join('\n');

test('report: complete capture still does not claim a clean history', () => {
    const text = reportOf({});
    assert.match(text, /no ANR or crash records in the captured events; this does not prove none occurred/);
    assert.match(text, /no dropped KEY events in the captured logcat; this does not prove none occurred/);
    assert.doesNotMatch(text, /::warning::|incomplete/);
});

for (const [name, change, reason] of [
    ['stream exited', { streamState: 'exited:1' }, /stream exited:1/],
    ['stream never started', { streamState: 'never-started', stream: null }, /stream never-started/],
    ['stream file missing', { stream: null }, /no records from the stream/],
    ['stream holds only an error', { stream: 'error: device offline\n' }, /no records from the stream/],
    ['final dump timed out with partial output', { dumpExit: '124' }, /final dump exit 124/],
    ['final dump failed', { dumpExit: '1', dump: '' }, /final dump exit 1/],
    ['final dump file missing', { dump: null }, /no records from the final dump/],
    ['boot marker absent', { stream: anr('x'), dump: anr('x') }, /boot marker absent/],
    ['unparsed record', { dump: marker + at('10:00:00.000', 'am_anr', '[]') }, /could not be parsed/],
]) {
    test(`report: ${name} is incomplete and claims no absence`, () => {
        const text = reportOf(change);
        assert.match(text, /::warning::events: capture incomplete/);
        assert.match(text, reason);
        assert.doesNotMatch(text, /no ANR or crash records|capture checks passed/);
    });
}

test('report: records from a failed capture are still shown', () => {
    const text = reportOf({ dumpExit: '124', dump: marker + anr('com.android.launcher3') });
    assert.match(text, /::warning::events: 01-01 10:00:00.000 launcher ANR \(com.android.launcher3, pid 1323\)/);
});

test('report: an ANR line names the PID, a crash line does not', () => {
    // In a native crash the logged PID belongs to the reporter (system_server), not the app
    const events = anr('de.danoeh.antennapod', '10:00:00.000', 1323)
        + crash('de.danoeh.antennapod', '10:00:01.000', 538);
    const found = report({ ...healthy, dump: marker + events }).filter((line) => line.includes('AntennaPod'));
    assert.deepEqual(found, [
        '::warning::events: 01-01 10:00:00.000 AntennaPod ANR (de.danoeh.antennapod, pid 1323)',
        '::warning::events: 01-01 10:00:01.000 AntennaPod crash (de.danoeh.antennapod)',
    ]);
});

for (const [name, change] of [
    ['logcat exited', { logcatState: 'exited' }],
    ['logcat never started', { logcatState: 'never-started', logcat: null }],
    ['logcat file missing', { logcat: null }],
    ['logcat holds only an error', { logcat: 'error: device offline\n' }],
]) {
    test(`report: ${name} claims no absence of dropped keys`, () => {
        const text = reportOf(change);
        assert.match(text, /::warning::input: capture incomplete/);
        assert.doesNotMatch(text, /no dropped KEY events/);
    });
}

test('report: dropped keys are listed with timestamps even from an incomplete log', () => {
    const text = reportOf({ logcatState: 'exited', logcat: dropped('10:00:01.000') });
    assert.match(text, /::warning::input: 01-01 10:00:01.000 KEY event dropped/);
});

test('command line: missing files are reported, not read as clean', () => {
    const run = (...args) => execFileSync(process.execPath, [path.join(__dirname, 'diagnostics.js'), ...args],
        { encoding: 'utf8' });
    assert.match(run('focus', 'before-tests', '1', '0', 'does-not-exist'), /no dump file/);
    const text = run('report', 'running', '0', 'running', 'does-not-exist', 'does-not-exist', 'does-not-exist');
    assert.match(text, /events: capture incomplete/);
    assert.match(text, /input: capture incomplete/);
    assert.doesNotMatch(text, /this does not prove none occurred/);
});
