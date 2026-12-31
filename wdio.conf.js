const { execFileSync } = require('node:child_process');
const path = require('node:path');

// Picks the one device to test on, so Appium never has to guess.
// Set ANDROID_SERIAL when more than one device is attached.
function selectDevice(requested) {
    const exe = process.platform === 'win32' ? 'adb.exe' : 'adb';
    const sdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT;
    const adb = sdk ? path.join(sdk, 'platform-tools', exe) : exe;

    let output;
    try {
        output = execFileSync(adb, ['devices'], { encoding: 'utf8', timeout: 30000 });
    } catch (error) {
        throw new Error(`Cannot run "${adb} devices". Check the Android SDK and ANDROID_HOME. ${error.message}`);
    }

    const lines = output.split(/\r?\n/);
    const header = lines.findIndex((line) => line.startsWith('List of devices'));
    if (header < 0) {
        throw new Error(`Unexpected output from "adb devices": ${output}`);
    }
    // Every non-empty line after the header must be "<serial><tab><state>"
    const devices = lines.slice(header + 1)
        .filter((line) => line !== '')
        .map((line) => {
            const fields = line.split('\t');
            if (fields.length !== 2 || !fields.every((field) => field !== '' && field === field.trim())) {
                throw new Error(`Malformed line from "adb devices": ${JSON.stringify(line)}`);
            }
            const [serial, state] = fields;
            return { serial, state };
        });
    const listed = devices.map((d) => `${d.serial} (${d.state})`).join(', ') || 'none';

    if (!requested && devices.length > 1) {
        throw new Error(`Several Android devices are connected: ${listed}. Set ANDROID_SERIAL to one of them.`);
    }
    const device = requested ? devices.find((d) => d.serial === requested) : devices[0];
    if (!device) {
        throw new Error(requested
            ? `ANDROID_SERIAL is "${requested}", which is not connected. Listed: ${listed}.`
            : 'No Android device or emulator is connected.');
    }
    if (device.state !== 'device') {
        throw new Error(`Android device "${device.serial}" is not ready (state: ${device.state}).`);
    }
    return device.serial;
}

const udid = selectDevice(process.env.ANDROID_SERIAL);
// Worker processes inherit this, so they check the same device
process.env.ANDROID_SERIAL = udid;

exports.config = {
    // WebdriverIO runner
    runner: 'local',

    // Appium 3 server, started separately
    hostname: '127.0.0.1',
    port: 4723,
    path: '/',

    // Test specifications
    specs: ['./test/specs/**/*.js'],

    // One Android device or emulator at a time
    maxInstances: 1,

    // AntennaPod must already be installed on the device
    capabilities: [{
        platformName: 'Android',
        'appium:automationName': 'UiAutomator2',
        'appium:deviceName': 'Android device',
        'appium:udid': udid,
        'appium:appPackage': 'de.danoeh.antennapod',
        'appium:appActivity': 'de.danoeh.antennapod.activity.SplashActivity',
        'appium:appWaitActivity': 'de.danoeh.antennapod.activity.*',
        // Keep true. With false, this setup (no `app` capability) makes the
        // UiAutomator2 driver run `pm clear` on AntennaPod at session start.
        'appium:noReset': true,
        // Force-stops and relaunches the app at session start; does not clear its data
        'appium:forceAppLaunch': true
    }],

    // General settings
    logLevel: 'info',
    bail: 0,
    waitforTimeout: 10000,
    connectionRetryTimeout: 120000,
    connectionRetryCount: 3,

    // Appium is already running separately
    services: [],

    // Test framework
    framework: 'mocha',

    // Test reporting
    reporters: ['spec'],

    // Mocha settings
    mochaOpts: {
        ui: 'bdd',
        timeout: 60000
    }
};
