import { AdMob, BannerAdSize, BannerAdPosition, BannerAdPluginEvents, RewardAdPluginEvents, InterstitialAdPluginEvents } from '@capacitor-community/admob';

// ─── 広告ユニットID ───────────────────────────────────────
const AD_IDS = {
    APP_OPEN: 'ca-app-pub-5698411470681665/9243035005',
    INTERSTITIAL: 'ca-app-pub-5698411470681665/6848805959',
    REWARDED: 'ca-app-pub-5698411470681665/3000070604',
    BANNER: 'ca-app-pub-5698411470681665/8329408583'
};

// showRewardVideoAd() がネイティブ側でフリーズした場合のタイムアウト（ms）
const REWARD_SHOW_TIMEOUT_MS = 5000;

// prepareRewardVideoAd() / prepareInterstitial() が正常に完了したかを追跡するフラグ
let isRewardedAdLoaded = false;
let isInterstitialAdLoaded = false;

/**
 * AdMobの初期化
 */
// Xcodeログに表示された実機のテストデバイスハッシュ
// 「To get test ads on this device, set: testDeviceIdentifiers = @[ @"XXXX" ]」の値
const TEST_DEVICE_IDS = ['1a6a79953a0b0b3be0f5caa08fa3f09f'];

export const initializeAdMob = async () => {
    try {
        await AdMob.initialize({
            testingDevices: TEST_DEVICE_IDS,
        });

        // iOS 14+ の場合はトラッキング許可をリクエスト
        const trackingInfo = await AdMob.trackingAuthorizationStatus();
        if (trackingInfo.status === 'notDetermined') {
            await AdMob.requestTrackingAuthorization();
        }
    } catch (e) {
        console.error('AdMob initialization failed', e);
    }
};

/**
 * バナー広告の表示
 */
export const showBannerAd = async (isPremium) => {
    if (isPremium) return;
    try {
        await AdMob.showBanner({
            adId: AD_IDS.BANNER,
            adSize: BannerAdSize.ADAPTIVE_BANNER,
            position: BannerAdPosition.BOTTOM_CENTER,
            margin: 0,
            isTesting: false
        });
    } catch (e) {
        console.error('Banner ad failed to show', e);
    }
};

/**
 * バナー広告の削除
 */
export const removeBannerAd = async () => {
    try {
        await AdMob.removeBanner();
    } catch (e) {
        console.error('Banner ad failed to remove', e);
    }
};

/**
 * インタースティシャル広告の準備
 */
export const prepareInterstitialAd = async (isPremium) => {
    if (isPremium) return;
    isInterstitialAdLoaded = false;
    try {
        await AdMob.prepareInterstitial({
            adId: AD_IDS.INTERSTITIAL,
            isTesting: false
        });
        isInterstitialAdLoaded = true;
    } catch (e) {
        isInterstitialAdLoaded = false;
        console.error('Interstitial ad failed to prepare', e);
    }
};

/**
 * インタースティシャル広告の表示
 */
export const showInterstitialAd = async (isPremium) => {
    if (isPremium) return;
    if (!isInterstitialAdLoaded) {
        console.warn('Interstitial ad not ready (not loaded), skipping show');
        return;
    }
    try {
        await AdMob.showInterstitial();
        isInterstitialAdLoaded = false;
    } catch (e) {
        isInterstitialAdLoaded = false;
        console.error('Interstitial ad failed to show', e);
    }
};

/**
 * リワード広告の準備
 * prepareRewardVideoAd() が成功すると isRewardedAdLoaded = true になる。
 * showRewardedAd() はこのフラグを見て、ロードされていない広告への
 * showRewardVideoAd() 呼び出し（＝フリーズの原因）を回避する。
 */
export const prepareRewardedAd = async (isPremium) => {
    if (isPremium) return;
    isRewardedAdLoaded = false;
    try {
        await AdMob.prepareRewardVideoAd({
            adId: AD_IDS.REWARDED,
            isTesting: false
        });
        isRewardedAdLoaded = true;
        console.log('Rewarded ad loaded successfully');
    } catch (e) {
        isRewardedAdLoaded = false;
        console.error('Rewarded ad failed to prepare', e);
    }
};

/**
 * リワード広告の表示
 *
 * フリーズ対策として3段階の安全策を実装：
 *   1. isRewardedAdLoaded チェック：広告が未ロードなら即座に false を返す
 *   2. FailedToShow リスナー：ネイティブSDKが失敗イベントを返した場合に対応
 *   3. Promise.race タイムアウト：showRewardVideoAd() が何も返さずフリーズした場合に強制終了
 */
export const showRewardedAd = async (isPremium, onReward) => {
    if (isPremium) {
        onReward();
        return true;
    }

    // 広告がロードされていなければ、show() を呼ばずに即座にフォールバックへ
    if (!isRewardedAdLoaded) {
        console.warn('Rewarded ad not ready (not loaded), skipping show');
        return false;
    }

    const listeners = [];
    const cleanup = () => {
        // splice で配列を空にしてから remove することで二重呼び出しを防ぐ
        listeners.splice(0).forEach(l => { try { l.remove(); } catch { } });
    };

    try {
        const rewardListener = await AdMob.addListener(RewardAdPluginEvents.Rewarded, () => {
            onReward();
        });
        listeners.push(rewardListener);

        const dismissListener = await AdMob.addListener(RewardAdPluginEvents.Dismissed, () => {
            cleanup();
        });
        listeners.push(dismissListener);

        // FailedToShow: ネイティブSDKが「表示できない」と返してきた場合
        const failedToShowListener = await AdMob.addListener(RewardAdPluginEvents.FailedToShow, (error) => {
            console.error('Rewarded ad FailedToShow event:', error);
            cleanup();
        });
        listeners.push(failedToShowListener);

        // showRewardVideoAd() をタイムアウト付きで実行する。
        // ネイティブ側がコールバックを返さずフリーズした場合、REWARD_SHOW_TIMEOUT_MS 後に
        // reject されて catch ブロックへ落ちる。
        await Promise.race([
            AdMob.showRewardVideoAd(),
            new Promise((_, reject) =>
                setTimeout(
                    () => reject(new Error(`showRewardVideoAd timed out after ${REWARD_SHOW_TIMEOUT_MS}ms`)),
                    REWARD_SHOW_TIMEOUT_MS
                )
            )
        ]);

        isRewardedAdLoaded = false; // 表示済み。次回は再ロードが必要
        return true;
    } catch (e) {
        console.error('Rewarded ad failed to show', e.message);
        cleanup();
        isRewardedAdLoaded = false;
        return false;
    }
};

/**
 * アプリオープン広告の準備と表示
 */
export const showAppOpenAd = async (isPremium) => {
    if (isPremium) return;
    try {
        await AdMob.loadAppOpenAd({
            adId: AD_IDS.APP_OPEN,
            isTesting: false
        });
        await AdMob.showAppOpenAd();
    } catch (e) {
        console.error('App Open ad failed', e);
    }
};
