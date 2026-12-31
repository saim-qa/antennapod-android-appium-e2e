const navigationPage = require('../pageobjects/navigation.page');

describe('AntennaPod - Navigation', () => {

    it('AP-NAV-001: should switch between the main tabs and see each empty state', async () => {

        await navigationPage.openHome();

        await expect(navigationPage.homeTab).toHaveAttribute('selected', 'true');
        await expect(navigationPage.homeWelcomeTitle).toBeDisplayed();
        await expect(navigationPage.homeEmptyMessage).toBeDisplayed();

        await navigationPage.openQueue();

        await expect(navigationPage.queueTab).toHaveAttribute('selected', 'true');
        await expect(navigationPage.emptyViewTitle).toHaveText('No queued episodes');
        await expect(navigationPage.queueInfoBar).toHaveText('0 episodes • 0\u00A0minutes left');

        await navigationPage.openInbox();

        await expect(navigationPage.inboxTab).toHaveAttribute('selected', 'true');
        await expect(navigationPage.emptyViewTitle).toHaveText('No episodes in the inbox');

        await navigationPage.openSubscriptions();

        await expect(navigationPage.subscriptionsTab).toHaveAttribute('selected', 'true');
        await expect(navigationPage.emptyViewTitle).toHaveText('No subscriptions');
        await expect(navigationPage.addPodcastButton).toBeDisplayed();
    });

});
