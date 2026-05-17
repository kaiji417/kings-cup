/**
 * ─── 多言語対応モジュール ─────────────────────────────────
 * 端末の言語設定を自動検出して日本語/英語を切り替える
 */

const ja = {
    // UI
    tapToStart: 'デッキをタップしてスタート...',
    tapToShuffle: 'タップしてシャッフル',
    king: 'キング',
    remaining: '残り',
    cards: '枚',
    playAgain: 'もう一度プレイ',
    drinkTheCup: 'カップを飲み干せ！',
    fourthKing: '4枚目のキングを引きました。',
    startGame: 'ゲームを始める',
    startNormal: '通常モードで開始',
    startDangerous: 'デンジャラスモードで開始',
    playAgainNormal: '通常モードで再開',
    playAgainDangerous: 'デンジャラスモードで再開',
    resetNormal: '通常モードでリセット',
    resetDangerous: 'デンジャラスモードでリセット',
    close: '閉じる',
    // 設定モーダル
    ruleList: 'ルール一覧',
    ruleCustomize: 'ルールのカスタマイズ',
    save: '保存する',
    resetToDefault: 'デフォルトに戻す',
    resetConfirm: 'すべてのルールをデフォルトに戻してもよろしいですか？',
    cancel: 'キャンセル',
    reset: 'リセット',
    resetGameConfirm: 'ゲームをリセットしますか？',
    resetGame: 'リセット',
    // 課金
    purchaseButton: '広告OFF + カスタマイズ解放',
    purchaseButtonWithPrice: (price) => `${price} で広告OFF + カスタマイズ解放`,
    restorePurchase: '以前購入した方はこちら',
    purchaseSuccess: '購入完了！広告OFF + カスタマイズが有効になりました',
    purchaseCancelled: '購入がキャンセルされました',
    purchaseFailed: '購入に失敗しました。もう一度お試しください',
    restoreSuccess: '購入を復元しました！',
    restoreFailed: '復元できる購入が見つかりませんでした',
    // ルール名
    rules: {
        'A': '1人指名',
        '2': '親指マスター',
        '3': '自分飲み',
        '4': '呪い',
        '5': '男飲み',
        '6': '女飲み',
        '7': 'Heaven',
        '8': '道連れ',
        '9': '目線',
        '10': 'ルール',
        'J': 'ゲーム',
        'Q': 'クエスチョンマスター',
        'K': "King's Cup",
    },
    // ルール説明
    descriptions: {
        'A': '好きな人を1人指名して飲ませる',
        '2': '好きなタイミングで親指をテーブルに立てる。気づいた人から親指を置き、最後の人が飲む',
        '3': '自分が飲む',
        '4': '次に飲む人のレートが3倍になる',
        '5': '男性全員が飲む',
        '6': '女性全員が飲む',
        '7': '全員で飲む',
        '8': '一緒に飲む相手を1人選ぶ。以降、自分が飲むときその人も飲む',
        '9': '引いた人と目が合った人は飲む。次の9が出たら対象を変更',
        '10': '新しいルールを1つ作る。(外来語禁止など)ゲーム終了まで有効',
        'J': '山手線ゲームなどミニゲームを実施。負けた人が飲む',
        'Q': 'クエスチョンマスターになる。この人の質問に答えたら飲む。次のQが出たら対象を変更',
        'K': 'カップに好きなお酒を注ぐ。4枚目のKを引いた人がカップを全て飲み干す！',
    },
}

const en = {
    // UI
    tapToStart: 'Tap the deck to start...',
    tapToShuffle: 'Tap to shuffle',
    king: 'King',
    remaining: '',
    cards: 'left',
    playAgain: 'Play Again',
    drinkTheCup: 'Drink the cup!',
    fourthKing: 'You drew the 4th King.',
    startGame: 'Start Game',
    startNormal: 'Start Normal Mode',
    startDangerous: 'Start Dangerous Mode',
    playAgainNormal: 'Play Again (Normal)',
    playAgainDangerous: 'Play Again (Dangerous)',
    resetNormal: 'Reset (Normal)',
    resetDangerous: 'Reset (Dangerous)',
    close: 'Close',
    // 設定モーダル
    ruleList: 'Rules',
    ruleCustomize: 'Customize Rules',
    save: 'Save',
    resetToDefault: 'Reset',
    resetConfirm: 'Reset all rules to default?',
    cancel: 'Cancel',
    reset: 'Reset',
    resetGameConfirm: 'Reset the game?',
    resetGame: 'Reset',
    // 課金
    purchaseButton: 'Remove Ads + Customize Rules',
    purchaseButtonWithPrice: (price) => `${price} — Remove Ads + Customize`,
    restorePurchase: 'Restore purchase',
    purchaseSuccess: 'Purchase complete! Ads removed & customization unlocked.',
    purchaseCancelled: 'Purchase cancelled',
    purchaseFailed: 'Purchase failed. Please try again.',
    restoreSuccess: 'Purchase restored!',
    restoreFailed: 'No previous purchase found',
    // ルール名
    rules: {
        'A': 'Nominate',
        '2': 'Thumb Master',
        '3': 'Me',
        '4': 'Curse',
        '5': 'Guys Drink',
        '6': 'Girls Drink',
        '7': 'Heaven',
        '8': 'Mate',
        '9': 'Eye Contact',
        '10': 'Rule',
        'J': 'Game',
        'Q': 'Question Master',
        'K': "King's Cup",
    },
    // ルール説明
    descriptions: {
        'A': 'Pick someone to drink',
        '2': 'Put your thumb on the table anytime. Last person to notice drinks',
        '3': 'You drink',
        '4': 'Whoever drinks next drinks triple!',
        '5': 'All guys drink',
        '6': 'All girls drink',
        '7': 'Everyone drinks',
        '8': 'Choose a mate. They drink whenever you drink',
        '9': 'Become the Eye Contact Master. Anyone who makes eye contact with you drinks',
        '10': 'Make a new rule. It lasts until the game ends',
        'J': 'Start a mini game. Loser drinks',
        'Q': 'Become Question Master. Anyone who answers your question drinks',
        'K': 'Pour into the cup. 4th King drinks it all',
    },
}

// 端末の言語を検出
const detectLanguage = () => {
    const lang = navigator.language || navigator.userLanguage || 'en'
    return lang.startsWith('ja') ? 'ja' : 'en'
}

const translations = { ja, en }
const currentLang = detectLanguage()

export const t = translations[currentLang]
export const lang = currentLang
