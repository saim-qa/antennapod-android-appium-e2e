// Observe-only diagnostics for scripts/ci-e2e.sh. Reports what was seen; never fails the run.
//   node scripts/diagnostics.js focus <label> <seconds> <adb-exit> <dumpsys-window-displays-file>
//   node scripts/diagnostics.js report <events-stream-state> <events-dump-exit> <logcat-state>
//                                      <events-stream-file> <events-dump-file> <logcat-file>
// A stream state is "running" or anything else describing why it was not.
const fs = require('node:fs');

const APP = 'de.danoeh.antennapod';
const WINDOWS = {
    launcher: 'com.android.launcher3/com.android.launcher3.uioverrides.QuickstepLauncher',
    app: `${APP}/${APP}.activity.MainActivity`,
};

// Process names, without any ":subprocess" suffix. Anything else is "other".
const PROCESSES = new Map([
    [APP, 'AntennaPod'],
    ['com.android.launcher3', 'launcher'],
    ['com.android.systemui', 'System UI'],
    ['system', 'Android system'],
    ['system_server', 'Android system'],
    ['io.appium.uiautomator2.server', 'UiAutomator2 server (on the emulator)'],
    ['io.appium.settings', 'Appium Settings helper (on the emulator)'],
]);

// `logcat -v threadtime`: time, logging pid, logging tid, priority, tag
const RECORD = /^(\d\d-\d\d \d\d:\d\d:\d\d\.\d+) +(\d+) +(\d+) ([VDIWEF]) (.*?) *: (.*)$/;
// am_anr is [user,pid,process,flags,...] and am_crash is [pid,user,process,flags,...]
// (Android 15). A multi-line am_crash has no closing bracket on its first line.
const PAYLOAD = /^\[(-?\d+),(-?\d+),([^,[\]\s]+),-?\d+,/;
// Written by system_server late in boot
const BOOT_MARKER = 'boot_progress_ams_ready';
const DROPPED_KEY = 'Dropping KEY event because there is no focused window';
const DIALOG = /^Application (Not Responding|Error): /;

// A line without its newline was cut short (timeout or killed stream): ignore it
const completeLines = (text) => text.split('\n').slice(0, -1).map((line) => line.replace(/\r$/, ''));

function records(text) {
    return completeLines(text).map((line) => RECORD.exec(line)).filter(Boolean)
        .map(([, time, pid, tid, priority, tag, message]) => ({ time, pid, tid, priority, tag, message }));
}

// texts: one string per capture of the events buffer. Captures overlap, so a record is
// identified by time, logging thread, tag, process ID and process name.
function parseEvents(texts) {
    const events = new Map();
    const unparsed = new Set();
    for (const text of texts) {
        let head = null;
        for (const { time, pid, tid, priority, tag, message } of records(text)) {
            const origin = `${time} ${pid} ${tid} ${tag}`;
            if (priority !== 'I' || (tag !== 'am_anr' && tag !== 'am_crash')) {
                head = null;
                continue;
            }
            const fields = PAYLOAD.exec(message);
            if (!fields) {
                // logcat repeats the prefix on every line of a multi-line message
                if (origin !== head && message.startsWith('[')) unparsed.add(`${origin} ${message}`);
                continue;
            }
            head = origin;
            const [, first, second, process] = fields;
            const eventPid = tag === 'am_anr' ? second : first;
            events.set(`${origin} ${eventPid} ${process}`, {
                time,
                kind: tag === 'am_anr' ? 'ANR' : 'crash',
                pid: eventPid,
                process,
                owner: PROCESSES.get(process.split(':')[0]) ?? 'other',
            });
        }
    }
    return {
        events: [...events.values()].sort((a, b) => a.time.localeCompare(b.time)),
        unparsed: unparsed.size,
    };
}

const hasBootMarker = (text) => records(text).some(({ tag }) => tag === BOOT_MARKER);

const droppedKeyTimes = (text) => records(text)
    .filter(({ priority, tag, message }) =>
        priority === 'E' && tag === 'InputDispatcher' && message.trim() === DROPPED_KEY)
    .map(({ time }) => time);

function parseFocus(dump) {
    const values = completeLines(dump)
        .map((line) => /^\s*mCurrentFocus=(.*)$/.exec(line))
        .filter(Boolean)
        .map((match) => match[1].trim());
    if (values.length !== 1) return { state: 'unreadable', detail: `${values.length} mCurrentFocus lines` };
    if (values[0] === 'null') return { state: 'none' };
    const window = /^Window\{[0-9a-f]+ u\d+ (.+)\}$/.exec(values[0]);
    if (!window) return { state: 'unreadable', detail: `unexpected value ${values[0]}` };
    return { state: 'window', title: window[1] };
}

// label: script-start and before-tests expect the launcher, after-tests (the tests passed)
// expects AntennaPod, at-exit (they did not) expects nothing.
// adbExit: exit status of the command that wrote the dump. dump: null if there is no file.
function focusLine(label, seconds, adbExit, dump) {
    const line = (text, warn) => `${warn ? '::warning::' : ''}focus ${label} at +${seconds}s: ${text}`;
    if (adbExit !== '0') {
        const why = adbExit === '124' || adbExit === '137' ? 'timed out' : 'failed';
        return line(`not observed, adb ${why} (exit ${adbExit}); this says nothing about the screen`, true);
    }
    const focus = dump === null ? { state: 'unreadable', detail: 'no dump file' } : parseFocus(dump);
    if (focus.state === 'unreadable') return line(`unreadable (${focus.detail}); this says nothing about the screen`, true);
    if (focus.state === 'none') return line('no window has focus');
    const expected = { 'script-start': 'launcher', 'before-tests': 'launcher', 'after-tests': 'app' }[label];
    const name = { launcher: 'the launcher', app: 'AntennaPod MainActivity' }[expected];
    let text = `observed ${focus.title}`;
    if (name) {
        text = focus.title === WINDOWS[expected]
            ? `${name}, as expected`
            : `${focus.title} (expected ${name}; diagnostic only)`;
    }
    return line(text, DIALOG.test(focus.title));
}

// stream, dump, logcat: file contents, or null for a missing file
function report({ streamState, dumpExit, logcatState, stream, dump, logcat }) {
    const out = [];
    const captures = [stream, dump].filter((text) => text !== null);
    const { events, unparsed } = parseEvents(captures);

    const problems = [];
    if (streamState !== 'running') problems.push(`stream ${streamState}`);
    if (stream === null || records(stream).length === 0) problems.push('no records from the stream');
    if (dumpExit !== '0') problems.push(`final dump exit ${dumpExit}`);
    if (dump === null || records(dump).length === 0) problems.push('no records from the final dump');
    if (!captures.some(hasBootMarker)) problems.push('boot marker absent');
    if (unparsed > 0) problems.push(`${unparsed} ANR or crash record(s) could not be parsed`);

    for (const { time, kind, pid, process, owner } of events) {
        const level = owner === 'other' ? '' : '::warning::';
        // The PID in am_crash is the reporter's, which for a native crash is not the crashed process
        const detail = kind === 'ANR' ? `${process}, pid ${pid}` : process;
        out.push(`${level}events: ${time} ${owner} ${kind} (${detail})`);
    }
    if (problems.length > 0) {
        out.push(`::warning::events: capture incomplete (${problems.join('; ')}). Missing records mean nothing`);
    } else {
        if (events.length === 0) out.push('events: no ANR or crash records in the captured events; this does not prove none occurred');
        out.push('events: capture checks passed; records overwritten before capture would still be missing');
    }

    const times = logcat === null ? [] : droppedKeyTimes(logcat);
    for (const time of times) {
        out.push(`::warning::input: ${time} KEY event dropped with no focused window (the sender is not logged)`);
    }
    if (logcatState !== 'running' || logcat === null || records(logcat).length === 0) {
        const why = logcatState !== 'running' ? `logcat ${logcatState}` : 'no logcat records';
        out.push(`::warning::input: capture incomplete (${why}). Missing records mean nothing`);
    } else if (times.length === 0) {
        out.push('input: no dropped KEY events in the captured logcat; this does not prove none occurred');
    }
    return out;
}

function read(path) {
    try {
        return fs.readFileSync(path, 'utf8');
    } catch {
        return null;
    }
}

function main([command, ...args]) {
    if (command === 'focus') {
        const [label, seconds, adbExit, file] = args;
        console.log(focusLine(label, seconds, adbExit, read(file)));
    } else if (command === 'report') {
        const [streamState, dumpExit, logcatState, ...files] = args;
        const [stream, dump, logcat] = files.map(read);
        console.log(report({ streamState, dumpExit, logcatState, stream, dump, logcat }).join('\n'));
    }
}

if (require.main === module) {
    main(process.argv.slice(2));
}

module.exports = { WINDOWS, parseEvents, hasBootMarker, droppedKeyTimes, parseFocus, focusLine, report };
