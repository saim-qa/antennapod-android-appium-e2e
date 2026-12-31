
describe('AntennaPod - Appium Connection', () => {

    it('should launch AntennaPod on the Android device', async () => {

        const appPackage = await browser.getCurrentPackage();

        console.log('Current package:', appPackage);

        expect(appPackage).toBe('de.danoeh.antennapod');

        const pageSource = await browser.getPageSource();

        console.log('UI hierarchy retrieved successfully.');
        console.log('Page source length:', pageSource.length);

        expect(pageSource.length).toBeGreaterThan(0);
    });

});
