const navigationPage = require('../pageobjects/navigation.page');

// Preconditions (see AP-NAV-002 in test-plans/navigation.md): empty app data,
// English app language and a device locale that uses a decimal point.
describe('AntennaPod - More menu screens', () => {

    // Every test starts from Home, so none relies on where the previous one finished.
    async function openFromMore(name) {
        await navigationPage.openHome();
        await expect(navigationPage.homeTab).toHaveAttribute('selected', 'true');

        await navigationPage.openMore();
        await expect(navigationPage.moreMenuItem(name)).toBeDisplayed();

        await navigationPage.openMoreItem(name);
        await expect(navigationPage.screenTitle).toHaveText(name);
        await expect(navigationPage.moreTab).toHaveAttribute('selected', 'true');
    }

    it('AP-NAV-002A: should open Episodes from More and show its empty state', async () => {

        await openFromMore('Episodes');

        await expect(navigationPage.emptyViewTitle).toHaveText('No episodes');
        await expect(navigationPage.emptyViewMessage).toHaveText('When you add a podcast, the episodes will be shown here.');
        await expect(navigationPage.episodesFilterButton).toBeDisplayed();
    });

    it('AP-NAV-002B: should open Downloads from More and show its empty state', async () => {

        await openFromMore('Downloads');

        await expect(navigationPage.emptyViewTitle).toHaveText('No downloaded episodes');
        await expect(navigationPage.emptyViewMessage).toHaveText('You can download episodes on the podcast details screen.');
        await expect(navigationPage.downloadLogButton).toBeDisplayed();
    });

    it('AP-NAV-002C: should open Playback history from More and show its empty state', async () => {

        await openFromMore('Playback history');

        await expect(navigationPage.emptyViewTitle).toHaveText('No history');
        await expect(navigationPage.emptyViewMessage).toHaveText('After you listen to an episode, it will appear here.');
    });

    it('AP-NAV-002D: should open Favorites from More and show its empty state', async () => {

        await openFromMore('Favorites');

        await expect(navigationPage.emptyViewTitle).toHaveText('No favorites');
        await expect(navigationPage.emptyViewMessage).toHaveText('Mark episodes as favorites by tapping the star icon.');
    });

    it('AP-NAV-002E: should open Statistics from More and show zero listening time', async () => {

        await openFromMore('Statistics');

        await navigationPage.selectStatisticsSubscriptions();

        await expect(navigationPage.statisticsSubscriptionsSubTab).toHaveAttribute('selected', 'true');
        await expect(navigationPage.statisticsTotal).toHaveText('0.0 hours');
    });

});
