class NavigationPage {

    get homeTab() {
        return $('android=new UiSelector().resourceId("de.danoeh.antennapod:id/bottom_navigation_home")');
    }

    get queueTab() {
        return $('android=new UiSelector().resourceId("de.danoeh.antennapod:id/bottom_navigation_queue")');
    }

    get inboxTab() {
        return $('android=new UiSelector().resourceId("de.danoeh.antennapod:id/bottom_navigation_inbox")');
    }

    get subscriptionsTab() {
        return $('android=new UiSelector().resourceId("de.danoeh.antennapod:id/bottom_navigation_subscriptions")');
    }

    get homeWelcomeTitle() {
        return $('android=new UiSelector().resourceId("de.danoeh.antennapod:id/titleLabel").text("Welcome to AntennaPod!")');
    }

    get homeEmptyMessage() {
        return $('android=new UiSelector().text("You are not subscribed to any podcasts yet. Open the menu to add a podcast.")');
    }

    get emptyViewTitle() {
        return $('android=new UiSelector().resourceId("de.danoeh.antennapod:id/emptyViewTitle")');
    }

    get queueInfoBar() {
        return $('android=new UiSelector().resourceId("de.danoeh.antennapod:id/info_bar")');
    }

    get addPodcastButton() {
        return $('android=new UiSelector().resourceId("de.danoeh.antennapod:id/subscriptions_add")');
    }

    get moreTab() {
        return $('android=new UiSelector().resourceId("de.danoeh.antennapod:id/bottom_navigation_more")');
    }

    moreMenuItem(name) {
        return $(`android=new UiSelector().resourceId("de.danoeh.antennapod:id/titleLabel").text("${name}")`);
    }

    get screenTitle() {
        return $('android=new UiSelector().resourceId("de.danoeh.antennapod:id/toolbar").childSelector(new UiSelector().className("android.widget.TextView"))');
    }

    get emptyViewMessage() {
        return $('android=new UiSelector().resourceId("de.danoeh.antennapod:id/emptyViewMessage")');
    }

    get episodesFilterButton() {
        return $('android=new UiSelector().resourceId("de.danoeh.antennapod:id/filter_items")');
    }

    get downloadLogButton() {
        return $('android=new UiSelector().resourceId("de.danoeh.antennapod:id/action_download_logs")');
    }

    get statisticsSubscriptionsSubTab() {
        return $('android=new UiSelector().resourceId("de.danoeh.antennapod:id/sliding_tabs").childSelector(new UiSelector().description("Subscriptions"))');
    }

    get statisticsTotal() {
        return $('android=new UiSelector().resourceId("de.danoeh.antennapod:id/total_time")');
    }

    async openHome() {
        await this.homeTab.click();
    }

    async openQueue() {
        await this.queueTab.click();
    }

    async openInbox() {
        await this.inboxTab.click();
    }

    async openSubscriptions() {
        await this.subscriptionsTab.click();
    }

    async openMore() {
        await this.moreTab.click();
    }

    async openMoreItem(name) {
        await this.moreMenuItem(name).click();
    }

    async selectStatisticsSubscriptions() {
        const selected = await this.statisticsSubscriptionsSubTab.getAttribute('selected');

        if (selected !== 'true') {
            await this.statisticsSubscriptionsSubTab.click();
        }
    }

}

module.exports = new NavigationPage();
