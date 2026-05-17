import { useState, useEffect, useRef } from 'react'
import { Haptics, ImpactStyle } from '@capacitor/haptics'
import { StatusBar, Style } from '@capacitor/status-bar'
import { SplashScreen } from '@capacitor/splash-screen'
import { isPurchased, fetchProducts, purchase, restorePurchases, getProductInfo } from './store'
import { t, lang } from './i18n'
import {
    initializeAdMob,
    showBannerAd,
    prepareInterstitialAd,
    showInterstitialAd,
    prepareRewardedAd,
    showRewardedAd,
    showAppOpenAd,
    removeBannerAd
} from './admob'

// ─── ゲームロジック ───────────────────────────────────────
const SUITS = ['♠', '♥', '♦', '♣']
const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K']
const RULE_VERSION = '2026-05-12-v8'

const INITIAL_RULES = RANKS.reduce((acc, rank) => ({
    ...acc,
    [rank]: {
        title: t.rules[rank],
        description: t.descriptions[rank]
    }
}), {})

const generateId = () => {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) {
        return crypto.randomUUID()
    }
    return Math.random().toString(36).substring(2, 11) + Date.now().toString(36)
}

const createDeck = () => {
    const deck = []
    for (const suit of SUITS) {
        for (const rank of RANKS) {
            deck.push({ suit, rank, id: `${rank}-${suit}-${generateId()}` })
        }
    }
    return deck
}

// ─── 重み付けシャッフル ───────────────────────────────────────
const shuffleDeck = (deck, isDangerousMode = false) => {
    // キングの「重み」。1.3なら自然な接待、1.5ならサクサク、2.0なら爆速。
    const KING_WEIGHT = isDangerousMode ? 2.0 : 1.3;

    return deck
        .map(card => ({
            ...card,
            // 指数分布を用いた重み付けスコアを計算
            // 重み（weight）が大きいカードほど、1に近い大きな数値が出やすくなります
            score: Math.random() ** (1 / (card.rank === 'K' ? KING_WEIGHT : 1.0))
        }))
        // スコアが小さい順に並べる（＝スコアが大きいキングが配列の後ろ＝山札の上に来る）
        .sort((a, b) => a.score - b.score)
        // 計算用のスコアを削除して元の形に戻す
        .map(({ score, ...card }) => card);
}

const loadRules = () => {
    const saved = localStorage.getItem('kingsCupRules')
    const savedVersion = localStorage.getItem('kingsCupRuleVersion')
    if (saved && savedVersion === RULE_VERSION) {
        try { return JSON.parse(saved) } catch { return { ...INITIAL_RULES } }
    }
    localStorage.setItem('kingsCupRuleVersion', RULE_VERSION)
    saveRules(INITIAL_RULES)
    return { ...INITIAL_RULES }
}

const saveRules = (rules) => {
    localStorage.setItem('kingsCupRules', JSON.stringify(rules))
}

const resetRules = () => {
    localStorage.removeItem('kingsCupRules')
    return { ...INITIAL_RULES }
}

// ─── Capacitorネイティブ機能ヘルパー ──────────────────────
const triggerHaptic = async (style = ImpactStyle.Medium) => {
    try { await Haptics.impact({ style }) } catch { /* Web環境では無視 */ }
}

// ─── コンポーネント: Card ─────────────────────────────────
const Card = ({ suit, rank, onClick, className = '' }) => {
    const isRed = suit === '♥' || suit === '♦'
    return (
        <div
            onClick={onClick}
            className={`
        relative w-56 h-[21rem] sm:w-60 sm:h-[22rem] md:w-64 md:h-96 rounded-3xl bg-gray-900 border-[6px] border-gold
        flex flex-col items-center justify-center cursor-pointer select-none
        transform transition-all duration-300 hover:scale-[1.02]
        active:scale-95 shadow-[0_20px_50px_rgba(212,175,55,0.2)]
        ${className}
      `}
        >
            <div className={`absolute top-4 left-4 text-3xl sm:text-4xl md:text-5xl font-serif font-black tracking-tighter ${isRed ? 'text-red-500' : 'text-gray-100'} z-10`}>
                {rank}
                <div className="text-xl sm:text-2xl md:text-3xl mt-1">{suit}</div>
            </div>

            <div className={`text-6xl sm:text-8xl md:text-9xl font-serif font-black ${isRed ? 'text-red-500' : 'text-gray-100'} filter drop-shadow-2xl opacity-90`}>
                {suit}
            </div>

            <div className={`absolute bottom-4 right-4 text-3xl sm:text-4xl md:text-5xl font-serif font-black tracking-tighter rotate-180 ${isRed ? 'text-red-500' : 'text-gray-100'} z-10`}>
                {rank}
                <div className="text-xl sm:text-2xl md:text-3xl mt-1">{suit}</div>
            </div>

            <div className="absolute inset-0 rounded-[22px] bg-gradient-to-tr from-white/10 to-transparent pointer-events-none" />
        </div>
    )
}

// ─── コンポーネント: RuleDisplay ──────────────────────────
const RuleDisplay = ({ rank, title, description }) => {
    if (!rank) return (
        <div className="text-center text-gray-500 italic mt-4 animate-pulse tracking-widest text-lg">
            {t.tapToStart}
        </div>
    )
    // 日本語の場合は9文字、英語なら13文字以上を「長い」と判定
    const isLong = title && (lang === 'ja' ? title.length > 8 : title.length > 12)
    // 非常に長い場合（クエスチョンマスターなど11文字以上）
    const isVeryLong = title && lang === 'ja' && title.length > 10

    return (
        <div className="text-center mt-3 px-4 animate-slide-up flex flex-col items-center w-full">
            <div className="text-5xl md:text-7xl font-serif text-gold font-black mb-2 drop-shadow-[0_0_15px_rgba(212,175,55,0.5)]">
                {rank}
            </div>
            <div className={`
                ${isVeryLong ? 'text-xl sm:text-2xl md:text-4xl lg:text-5xl tracking-tight' :
                    isLong ? 'text-2xl md:text-4xl lg:text-5xl tracking-tight' :
                        'text-3xl md:text-5xl lg:text-6xl tracking-[0.1em]'} 
                font-sans font-black text-white uppercase leading-tight filter drop-shadow-lg break-words max-w-full
            `}>
                {title}
            </div>
            <div className="h-1.5 w-32 bg-gold mx-auto mt-4 rounded-full shadow-[0_0_10px_#D4AF37]" />
            {description && (
                <p className="text-gray-300 text-xs text-center leading-relaxed whitespace-pre-line mt-2 w-full max-w-xs">
                    {description}
                </p>
            )}
        </div>
    )
}

// ─── コンポーネント: SettingsModal ────────────────────────
const SettingsModal = ({ isOpen, onClose, currentRules, onSave, onReset, isUnlocked, onPurchase, onRestore, onPremiumPrompt }) => {
    const [editedRules, setEditedRules] = useState(currentRules)

    useEffect(() => {
        if (isOpen) setEditedRules({ ...currentRules })
    }, [isOpen, currentRules])

    const handleRuleChange = (rank, field, value) => {
        setEditedRules(prev => ({
            ...prev,
            [rank]: { ...prev[rank], [field]: value }
        }))
    }

    const handleSave = () => {
        onSave(editedRules)
        onClose()
    }

    const [showResetConfirm, setShowResetConfirm] = useState(false)

    const handleReset = () => {
        setShowResetConfirm(true)
    }

    const confirmReset = () => {
        onReset()
        setShowResetConfirm(false)
        onClose()
    }

    if (!isOpen) return null

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <div
                className="absolute inset-0 bg-black/80 backdrop-blur-sm transition-opacity"
                onClick={onClose}
            />
            <div className="relative bg-neutral-900 border border-gold/30 rounded-2xl w-full max-w-lg max-h-[85vh] flex flex-col shadow-2xl animate-fade-in"
                style={{ marginTop: 'env(safe-area-inset-top)', marginBottom: 'env(safe-area-inset-bottom)' }}>

                <div className="flex items-center justify-between p-6 border-b border-white/10">
                    <h2 className="text-2xl font-serif text-gold">{isUnlocked ? t.ruleCustomize : t.ruleList}</h2>
                    <button onClick={onClose} className="text-gray-400 hover:text-white active:text-gold transition-colors p-2 min-w-[44px] min-h-[44px] flex items-center justify-center" aria-label="閉じる">
                        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
                        </svg>
                    </button>
                </div>

                {/* scroll-container でiOS慣性スクロール適用 */}
                <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4 scroll-container relative">
                    {/* --- 修正版：Premium訴求バナー --- */}
                    {!isUnlocked && (
                        <div
                            onClick={() => onPremiumPrompt && onPremiumPrompt()}
                            className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-neutral-900 to-black border border-gold/40 mb-6 group cursor-pointer active:scale-[0.98] transition-all duration-300 shadow-lg flex items-center"
                        >
                            <div className="p-5 flex-1">
                                <div className="flex items-center gap-1.5 mb-2">
                                    <span className="text-[10px] font-bold tracking-widest text-gold uppercase">Premium</span>
                                </div>
                                <h3 className="text-xl font-serif font-black text-white tracking-wider mb-2">
                                    DANGEROUS MODE
                                </h3>
                                <p className="text-gray-400 text-xs leading-relaxed pr-2">
                                    キングが出る確率が大幅に上昇する、スリリングな裏モード。
                                </p>
                            </div>
                            <div className="pr-5 text-gold group-hover:translate-x-1 transition-transform opacity-70 group-hover:opacity-100">
                                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="9 18 15 12 9 6"></polyline></svg>
                            </div>
                        </div>
                    )}

                    {RANKS.map(rank => (
                        <div key={rank} className="bg-white/5 border border-white/10 rounded-xl p-3 flex flex-col gap-3">
                            <div className="flex items-center gap-3">
                                <div className="w-8 text-xl font-serif text-gold font-bold text-center shrink-0">{rank}</div>
                                <div className="relative flex-1 flex items-center">
                                    <input
                                        type="text"
                                        value={isUnlocked ? (editedRules[rank]?.title || '') : (currentRules[rank]?.title || INITIAL_RULES[rank].title)}
                                        onChange={(e) => isUnlocked && handleRuleChange(rank, 'title', e.target.value)}
                                        readOnly={!isUnlocked}
                                        className={`w-full bg-transparent border-b px-2 py-1 text-sm font-bold transition-colors ${isUnlocked ? 'text-white border-gray-600 focus:border-gold focus:outline-none' : 'border-gray-700/50 cursor-pointer caret-transparent text-gray-300'}`}
                                        placeholder="ルール名"
                                    />
                                    {!isUnlocked && (
                                        <div
                                            className="absolute inset-0 z-10 flex items-center justify-end cursor-pointer group"
                                            onClick={() => onPremiumPrompt && onPremiumPrompt()}
                                        >
                                            <div className="text-gray-400 mr-2 border border-gray-600/50 rounded px-2 py-0.5 text-[9px] font-bold bg-white/5 shadow-sm whitespace-nowrap flex items-center gap-1.5 group-hover:text-white group-hover:border-gold/50 group-hover:bg-gold/10 transition-colors uppercase tracking-widest">
                                                Edit
                                            </div>
                                        </div>
                                    )}
                                </div>
                            </div>

                            <div className="ml-11 relative">
                                <textarea
                                    value={isUnlocked ? (editedRules[rank]?.description || '') : (currentRules[rank]?.description || INITIAL_RULES[rank].description)}
                                    onChange={(e) => {
                                        if (!isUnlocked) return;
                                        const value = e.target.value;
                                        if ((value.match(/\n/g) || []).length > 2) return;
                                        handleRuleChange(rank, 'description', value);
                                    }}
                                    readOnly={!isUnlocked}
                                    maxLength={50}
                                    rows={2}
                                    className={`w-full bg-white/5 rounded-lg p-2 text-xs leading-relaxed transition-colors resize-none focus:outline-none ${isUnlocked ? 'text-gray-300 border border-white/10 focus:border-gold/50 focus:bg-white/10' : 'text-gray-500 border border-transparent'}`}
                                    placeholder="説明文"
                                />
                                {isUnlocked && (
                                    <div className="text-right text-[10px] text-gray-500 mt-0.5 pr-1">
                                        {(editedRules[rank]?.description || '').length} / 50
                                    </div>
                                )}
                                {!isUnlocked && (
                                    <div
                                        className="absolute inset-0 z-10 cursor-pointer"
                                        onClick={() => onPremiumPrompt && onPremiumPrompt()}
                                    />
                                )}
                            </div>
                        </div>
                    ))}
                </div>

                <div className="p-6 border-t border-white/10 flex flex-col gap-3">
                    {isUnlocked && (
                        <div className="flex gap-3">
                            <button
                                onClick={handleReset}
                                className="flex-1 px-4 py-3 rounded-xl border border-red-900/50 text-red-400 hover:bg-red-900/20 transition-colors font-bold text-sm uppercase tracking-wide"
                            >
                                {t.resetToDefault}
                            </button>
                            <button
                                onClick={handleSave}
                                className="flex-[2] px-4 py-3 rounded-xl bg-gold text-black hover:bg-yellow-500 transition-colors font-bold text-sm uppercase tracking-wide shadow-[0_0_15px_rgba(212,175,55,0.3)]"
                            >
                                {t.save}
                            </button>
                        </div>
                    )}
                    {!isUnlocked && (
                        <>
                            <button
                                onClick={() => onPremiumPrompt && onPremiumPrompt()}
                                className="w-full px-4 py-3 rounded-xl bg-gold text-black font-bold text-sm tracking-wide shadow-[0_0_15px_rgba(212,175,55,0.3)] hover:bg-yellow-500 transition-colors"
                            >
                                {getProductInfo()?.price ? t.purchaseButtonWithPrice(getProductInfo().price) : t.purchaseButton}
                            </button>
                            <button
                                onClick={onRestore}
                                className="text-gray-500 text-xs underline hover:text-white transition-colors text-center"
                            >
                                {t.restorePurchase}
                            </button>
                        </>
                    )}
                </div>

                {showResetConfirm && (
                    <div className="absolute inset-0 z-10 bg-black/80 backdrop-blur-sm rounded-2xl flex items-center justify-center p-6">
                        <div className="text-center">
                            <p className="text-white text-lg mb-6">{t.resetConfirm}</p>
                            <div className="flex gap-3">
                                <button
                                    onClick={() => setShowResetConfirm(false)}
                                    className="flex-1 px-4 py-3 rounded-xl border border-white/20 text-gray-300 hover:bg-white/10 transition-colors font-bold text-sm uppercase"
                                >
                                    {t.cancel}
                                </button>
                                <button
                                    onClick={confirmReset}
                                    className="flex-1 px-4 py-3 rounded-xl bg-red-600 text-white hover:bg-red-500 transition-colors font-bold text-sm uppercase"
                                >
                                    {t.reset}
                                </button>
                            </div>
                        </div>
                    </div>
                )}
            </div>
        </div>
    )
}

// ─── コンポーネント: PremiumPromptModal ───────────────────
const PremiumPromptModal = ({ isOpen, onClose, onPurchase, onRestore, onWatchAd }) => {
    if (!isOpen) return null

    return (
        <div className="fixed inset-0 z-[80] flex items-center justify-center p-4">
            <div className="absolute inset-0 bg-black/80 backdrop-blur-sm" onClick={onClose} />
            <div className="relative bg-gradient-to-b from-neutral-900 to-black border border-gold/40 rounded-3xl w-full max-w-sm flex flex-col shadow-[0_0_40px_rgba(212,175,55,0.2)] animate-slide-up overflow-hidden">
                <div className="absolute top-0 inset-x-0 h-1 bg-gradient-to-r from-transparent via-gold to-transparent"></div>

                <div className="p-6 text-center mt-2">
                    <div className="w-16 h-16 mx-auto bg-gradient-to-br from-gold/20 to-transparent rounded-full flex items-center justify-center mb-4 border border-gold/30 shadow-[0_0_20px_rgba(212,175,55,0.2)]">
                        <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="text-gold"><polygon points="2 20 22 20 22 22 2 22 2 20"></polygon><polygon points="20 18 4 18 2 8 8 11 12 3 16 11 22 8 20 18"></polygon></svg>
                    </div>
                    <h2 className="text-2xl font-serif font-black text-gold mb-2 tracking-wide">
                        {lang === 'ja' ? 'Premium Unlock' : 'Premium Unlock'}
                    </h2>
                    <p className="text-gray-400 text-sm mb-6 leading-relaxed">
                        {lang === 'ja' ? 'プレミアム版を購入すると、以下の機能が解放されます！' : 'Unlock all features with Premium!'}
                    </p>

                    <ul className="text-left space-y-4 mb-8">
                        <li className="flex items-start gap-3">
                            <span className="mt-0.5"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-red-500"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"></polygon></svg></span>
                            <div>
                                <div className="text-white font-bold text-sm">{lang === 'ja' ? 'デンジャラスモード' : 'Dangerous Mode'}</div>
                                <div className="text-gray-500 text-xs mt-0.5">{lang === 'ja' ? 'K(キング)の確率が2倍！ゲームがよりスリリングな展開に。' : '2x King probability! Sudden death gameplay.'}</div>
                            </div>
                        </li>
                        <li className="flex items-start gap-3">
                            <span className="mt-0.5"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-gold"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" /><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" /></svg></span>
                            <div>
                                <div className="text-white font-bold text-sm">{lang === 'ja' ? 'ルールの自由編集' : 'Custom Rules'}</div>
                                <div className="text-gray-500 text-xs mt-0.5">{lang === 'ja' ? 'カードごとのルール名を好きな内容に変更できます。' : 'Edit and save custom rule names for each card.'}</div>
                            </div>
                        </li>
                        <li className="flex items-start gap-3">
                            <span className="mt-0.5"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-blue-400"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path><path d="m9 12 2 2 4-4"></path></svg></span>
                            <div>
                                <div className="text-white font-bold text-sm">{lang === 'ja' ? '広告の非表示' : 'Ad-free'}</div>
                                <div className="text-gray-500 text-xs mt-0.5">{lang === 'ja' ? '起動時などの不要な広告が完全に消えます。' : 'Remove all ads from the application completely.'}</div>
                            </div>
                        </li>
                    </ul>

                    <div className="flex flex-col gap-3">
                        <button
                            onClick={onWatchAd}
                            className="w-full py-4 rounded-xl bg-blue-600 text-white font-bold text-sm tracking-widest shadow-[0_0_15px_rgba(37,99,235,0.3)] hover:bg-blue-500 transition-all flex items-center justify-center gap-2"
                        >
                            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polygon points="5 3 19 12 5 21 5 3"></polygon></svg>
                            {lang === 'ja' ? '動画を見て今回だけプレイ' : 'Watch Ad to Play Once'}
                        </button>

                        <div className="flex items-center gap-4 my-1">
                            <div className="flex-1 h-px bg-white/10"></div>
                            <span className="text-gray-500 text-[10px] font-bold tracking-widest uppercase">Premium Unlock</span>
                            <div className="flex-1 h-px bg-white/10"></div>
                        </div>

                        <button
                            onClick={onPurchase}
                            className="w-full py-4 rounded-xl bg-gold text-black font-bold text-sm tracking-widest uppercase shadow-[0_0_20px_rgba(212,175,55,0.4)] hover:bg-yellow-400 hover:scale-[1.02] transition-all"
                        >
                            {getProductInfo()?.price ? t.purchaseButtonWithPrice(getProductInfo().price) : t.purchaseButton}
                        </button>
                        <button
                            onClick={onRestore}
                            className="text-gray-500 text-xs underline hover:text-white transition-colors"
                        >
                            {lang === 'ja' ? '以前購入した方はこちら' : 'Restore Purchase'}
                        </button>
                    </div>
                </div>

                <button onClick={onClose} className="absolute top-4 right-4 text-gray-500 hover:text-white p-2">
                    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>
                </button>
            </div>
        </div>
    )
}

// ─── メインアプリ ────────────────────────────────────────
const App = () => {
    const [deck, setDeck] = useState([])
    const [drawnCard, setDrawnCard] = useState(null)
    const [rules, setRules] = useState(INITIAL_RULES)
    const [kingsCount, setKingsCount] = useState(0)
    const [isSettingsOpen, setIsSettingsOpen] = useState(false)
    const [gameOver, setGameOver] = useState(false)
    const [isUnlocked, setIsUnlocked] = useState(() => isPurchased())
    const [isDangerousMode, setIsDangerousMode] = useState(false)
    const [isGameStarted, setIsGameStarted] = useState(false)
    const [isPremiumPromptOpen, setIsPremiumPromptOpen] = useState(false)
    // デバッグ: trueにすると有料版の表示を確認できる。リリース前にfalseに戻すこと
    const DEBUG_UNLOCK = true
    const effectiveIsUnlocked = isUnlocked || DEBUG_UNLOCK;
    const [purchaseMessage, setPurchaseMessage] = useState(null)
    const [showInterstitial, setShowInterstitial] = useState(false)
    const [showStartupAd, setShowStartupAd] = useState(false)
    const [isFlipping, setIsFlipping] = useState(false)
    const [isFlippingHalf, setIsFlippingHalf] = useState(false)
    const [showResetConfirm, setShowResetConfirm] = useState(false)

    // ─── オーディオ（HTML Audio + cloneNode 方式）──────────────
    // cloneNode() は既にロード済みのデータを共有するため、
    // currentTime = 0 によるシーク遅延が発生しない。
    const soundsRef = useRef({})

    const playSound = (key) => {
        const base = soundsRef.current[key]
        if (!base) return
        const audio = base.cloneNode()
        audio.play().catch(() => {})
    }

    useEffect(() => {
        // サウンドを事前ロード（preload: auto でバッファをキャッシュ）
        const make = (src) => {
            const a = new Audio(src)
            a.preload = 'auto'
            a.load()
            return a
        }
        soundsRef.current = {
            flip: make('/sounds/card-flip.mp3'),
            king: make('/sounds/king.mp3'),
            kingFinal: make('/sounds/king-final.mp3')
        }

        const initNative = async () => {
            try {
                await StatusBar.setStyle({ style: Style.Dark })
                await StatusBar.setBackgroundColor({ color: '#050505' })
                await SplashScreen.hide()

                // AdMobの初期化
                await initializeAdMob()
            } catch {
                // Web 環境では無視
            }
        }
        initNative()

        const loadedRules = loadRules()
        setRules(loadedRules)

        fetchProducts().then(() => {
            const unlocked = isPurchased()
            setIsUnlocked(unlocked)

            // 実際の課金状態か、デバッグモードがONならプレミアムとして扱う
            const isPremiumActive = unlocked || DEBUG_UNLOCK;

            // バナー広告の表示
            showBannerAd(isPremiumActive)
            // インタースティシャルの準備
            prepareInterstitialAd(isPremiumActive)
            // リワード（動画）の準備
            prepareRewardedAd(isPremiumActive)

            if (!isPremiumActive) {
                // 起動回数を記録。初回は出さず、2回目以降は毎回表示
                const launchCount = parseInt(localStorage.getItem('launchCount') || '0', 10) + 1
                localStorage.setItem('launchCount', String(launchCount))
                if (launchCount > 1) {
                    showAppOpenAd(isPremiumActive)
                }
            }
        })
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [])

    // 広告視聴後にデンジャラスモードを開始するヘルパー。
    // 他のモーダルをすべて閉じてからゲーム遷移 + 解放フィードバックを表示する。
    const startDangerousAfterAd = () => {
        setShowResetConfirm(false)
        setIsSettingsOpen(false)
        setPurchaseMessage(lang === 'ja' ? '今回のみ解放！' : 'Unlocked for this game!')
        setTimeout(() => setPurchaseMessage(null), 2500)
        startNewGame(false, true)
    }

    const startNewGame = (showAd = true, mode = isDangerousMode) => {
        setIsDangerousMode(mode)
        const newDeck = shuffleDeck(createDeck(), mode)
        setDeck(newDeck)
        setDrawnCard(null)
        setKingsCount(0)
        setGameOver(false)
        setIsFlipping(false)
        setIsGameStarted(true)

        if (showAd && !effectiveIsUnlocked) {
            showInterstitialAd(effectiveIsUnlocked)
            // 次回の準備
            prepareInterstitialAd(effectiveIsUnlocked)
        }
    }

    const handleDrawCard = (e) => {
        if (e && e.stopPropagation) e.stopPropagation()
        if (deck.length === 0 || gameOver || isFlipping) return

        // [0ms] 演出開始
        setIsFlipping(true)
        setIsFlippingHalf(true)
        playSound('flip')
        triggerHaptic(ImpactStyle.Light)

        const card = deck[deck.length - 1]
        const newDeck = deck.slice(0, -1)

        // [150ms] 内容の切り替え点
        setTimeout(() => {
            setDrawnCard(card)
            setDeck(newDeck)
            setIsFlippingHalf(false)

            // キング(K)の判定と発表演出の同期
            if (card.rank === 'K') {
                playSound(kingsCount + 1 === 4 ? 'kingFinal' : 'king')
            }
        }, 150)

        // [300ms] ロジックの完了とロック解除
        setTimeout(() => {
            if (card.rank === 'K') {
                const newCount = kingsCount + 1
                setKingsCount(newCount)
                if (newCount === 4) {
                    triggerHaptic(ImpactStyle.Heavy)
                    setGameOver(true)
                }
            }
            setIsFlipping(false)
        }, 300)
    }

    const handleSaveRules = (newRules) => {
        setRules(newRules)
        saveRules(newRules)
    }

    const handleResetRules = () => {
        const defaults = resetRules()
        setRules(defaults)
    }

    const handlePurchase = async () => {
        const result = await purchase()
        if (result === 'success') {
            setIsUnlocked(true)
            removeBannerAd()
            setPurchaseMessage(t.purchaseSuccess)
            setTimeout(() => setPurchaseMessage(null), 3000)
        } else if (result === 'cancelled') {
            setPurchaseMessage(t.purchaseCancelled)
            setTimeout(() => setPurchaseMessage(null), 2000)
        } else {
            setPurchaseMessage(t.purchaseFailed)
            setTimeout(() => setPurchaseMessage(null), 3000)
        }
    }

    const handleRestore = async () => {
        const restored = await restorePurchases()
        if (restored) {
            setIsUnlocked(true)
            removeBannerAd()
            setPurchaseMessage(t.restoreSuccess)
        } else {
            setPurchaseMessage(t.restoreFailed)
        }
        setTimeout(() => setPurchaseMessage(null), 3000)
    }

    return (
        <div className="fixed inset-0 w-full flex flex-col items-center py-4 px-4 max-w-md mx-auto relative md:max-w-2xl overflow-hidden">
            <header className="w-full flex justify-between items-center mb-4 z-10 shrink-0">
                <div className="text-gold font-serif font-bold text-xl tracking-widest border border-gold px-3 py-1">
                    KING'S CUP
                </div>
                <div className="flex gap-1">
                    <button
                        onClick={() => { triggerHaptic(ImpactStyle.Light); setShowResetConfirm(true) }}
                        className="text-gray-400 hover:text-white active:text-gold transition-colors p-3 min-w-[44px] min-h-[44px] flex items-center justify-center"
                        title="最初からやり直す"
                        aria-label="ゲームをリセット"
                    >
                        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <path d="M23 4v6h-6" /><path d="M1 20v-6h6" />
                            <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15" />
                        </svg>
                    </button>
                    <button
                        onClick={() => { triggerHaptic(ImpactStyle.Light); setIsSettingsOpen(true) }}
                        className="text-gray-400 hover:text-white active:text-gold transition-colors p-3 min-w-[44px] min-h-[44px] flex items-center justify-center gap-1.5"
                        title="ルール一覧／設定"
                        aria-label="ルール設定を開く"
                    >
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20" />
                        </svg>
                        <span className="text-[10px] sm:text-xs font-bold tracking-widest uppercase mt-0.5">Rules</span>
                    </button>
                </div>
            </header>

            <main className="flex-1 flex flex-col items-center justify-center w-full relative">
                {!isGameStarted ? (
                    <div className="w-full flex-1 flex flex-col items-center justify-center px-4 animate-fade-in relative z-10">
                        {/* 豪華なタイトルロゴ */}
                        <div className="mb-12 mt-4 relative">
                            <h1 className="text-7xl md:text-8xl font-serif font-black text-gold text-center leading-none tracking-[0.05em] drop-shadow-[0_0_25px_rgba(212,175,55,0.6)]">
                                KING'S<br />CUP
                            </h1>
                            <div className="absolute -inset-6 bg-gold opacity-10 blur-3xl rounded-full pointer-events-none"></div>
                        </div>

                        {/* モード選択ボタン群 */}
                        <div className="w-full max-w-sm flex flex-col gap-5">
                            <button
                                onClick={() => startNewGame(false, false)}
                                className="relative w-full py-5 px-6 rounded-2xl overflow-hidden group bg-gradient-to-br from-neutral-800 to-black border border-gold/40 hover:border-gold shadow-[0_0_20px_rgba(212,175,55,0.15)] active:scale-95 transition-all duration-300"
                            >
                                <div className="absolute inset-0 bg-gold/10 opacity-0 group-hover:opacity-100 transition-opacity"></div>
                                <div className="relative flex flex-col items-center justify-center">
                                    <span className="text-xl font-bold text-white tracking-widest">{t.startNormal}</span>
                                    <span className="text-gold/60 text-[10px] mt-1.5 font-sans font-bold tracking-[0.2em] uppercase">Normal Mode</span>
                                </div>
                            </button>

                            <button
                                onClick={() => {
                                    if (effectiveIsUnlocked) startNewGame(false, true)
                                    else setIsPremiumPromptOpen(true)
                                }}
                                className={`relative w-full py-5 px-6 rounded-2xl overflow-hidden group border active:scale-95 transition-all duration-300 ${effectiveIsUnlocked ? 'bg-gradient-to-br from-red-950 to-black border-red-800 hover:border-red-500 shadow-[0_0_25px_rgba(220,38,38,0.25)]' : 'bg-gradient-to-br from-black/50 to-black border-red-900/40 hover:border-red-900/60'}`}
                            >
                                {effectiveIsUnlocked && <div className="absolute inset-0 bg-red-600/10 opacity-0 group-hover:opacity-100 transition-opacity flex"></div>}
                                <div className="relative flex flex-col items-center justify-center">
                                    <div className="flex flex-col items-center gap-1.5">
                                        <span className={`text-xl font-bold tracking-widest ${effectiveIsUnlocked ? 'text-red-500' : 'text-red-400'}`}>{t.startDangerous}</span>
                                        {/* Premiumバッジは削除 */}
                                    </div>
                                    <span className={`text-[10px] mt-2 font-sans font-bold tracking-[0.1em] ${effectiveIsUnlocked ? 'text-red-500/60' : 'text-red-400/60'}`}>{lang === 'ja' ? 'キングの出現率2倍' : '2X KING PROBABILITY'}</span>                                </div>
                            </button>
                        </div>
                    </div>
                ) : (
                    <>
                        {/* --- 情報表示エリア（モード＆カウント） --- */}
                        <div className="w-full px-7 mb-4 flex flex-col gap-3 relative z-10 shrink-0">

                            {/* モード表示行（通常/デンジャラスの判別） */}
                            <div className="w-full flex items-center justify-center">
                                {isDangerousMode ? (
                                    /* 🔥 デンジャラスモード：深みのある赤と短剣 */
                                    <div className="w-full flex items-center gap-2.5">
                                        <div className="h-px flex-1 bg-gradient-to-r from-transparent to-red-950"></div>
                                        <div className="flex items-center gap-1.5 text-red-500 font-bold">
                                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="opacity-80">
                                                <path d="M14.5 17.5 3 6V3h3l11.5 11.5"></path>
                                                <path d="M13 19 3 9"></path>
                                                <path d="M16 16 20 20"></path>
                                                <path d="m19 21 3-3"></path>
                                            </svg>
                                            <span className="text-[10px] sm:text-xs tracking-[0.25em] uppercase font-black drop-shadow-[0_0_8px_rgba(239,68,68,0.4)]">MODE: DANGEROUS</span>
                                        </div>
                                        <div className="h-px flex-1 bg-gradient-to-l from-transparent to-red-950"></div>
                                    </div>
                                ) : (
                                    /* ✨ 通常モード：ゴールドの王冠とライン */
                                    <div className="w-full flex items-center gap-2.5">
                                        <div className="h-px flex-1 bg-gradient-to-r from-transparent to-gold/40"></div>
                                        <div className="flex items-center gap-1.5 text-gold font-medium opacity-80">
                                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="opacity-70">
                                                <path d="M20 12V8H4v4"></path>
                                                <path d="M12 4v16"></path>
                                                <path d="m18 10 2 2-2 2"></path>
                                                <path d="m6 10-2 2 2 2"></path>
                                            </svg>
                                            <span className="text-[10px] sm:text-xs tracking-[0.2em] uppercase font-bold">MODE: STANDARD</span>
                                        </div>
                                        <div className="h-px flex-1 bg-gradient-to-l from-transparent to-gold/40"></div>
                                    </div>
                                )}
                            </div>

                            {/* カウント表示行（左右に配置） */}
                            <div className="flex justify-between items-end w-full px-1 text-sm text-gray-500 font-bold uppercase tracking-widest relative">
                                <div className="flex flex-col items-start gap-1">
                                    <span className="text-gray-600 text-[9px] tracking-wide">KINGS</span>
                                    <div className="flex items-end gap-1.5">
                                        <span className={`text-4xl leading-none font-serif ${kingsCount > 0 ? 'text-gold' : 'text-gold/60'}`}>{kingsCount}</span>
                                        <span className="text-xl leading-none text-gold/30 font-serif">/</span>
                                        <span className="text-xl leading-none text-gold/30 font-serif">4</span>
                                    </div>
                                </div>

                                <div className="flex flex-col items-end gap-1">
                                    <span className="text-gray-600 text-[9px] tracking-wide">REMAINING</span>
                                    <div className="flex items-end gap-1">
                                        <span className="text-2xl leading-none text-white font-black">{deck.length}</span>
                                        <span className="text-xs text-white/50">{t.cards}</span>
                                    </div>
                                </div>
                            </div>
                        </div>

                        {/* プログレスバー */}
                        <div className="w-full px-8 mb-3">
                            <div className="h-1.5 bg-white/10 rounded-full overflow-hidden">
                                <div
                                    className="h-full bg-gold rounded-full transition-all duration-500 ease-out"
                                    style={{ width: `${((52 - deck.length) / 52) * 100}%` }}
                                />
                            </div>
                        </div>

                        <div className="relative w-56 h-[21rem] sm:w-60 sm:h-[22rem] md:w-64 md:h-96 mx-auto shrink-0 perspective-1000">
                            {deck.length > 0 && (
                                <div
                                    onClick={handleDrawCard}
                                    className={`w-full h-full transition-transform duration-150 ease-in-out cursor-pointer ${isFlippingHalf ? 'scale-x-0' : 'scale-x-100'}`}
                                >
                                    {!drawnCard ? (
                                        /* 初期状態の裏面（山札）デザイン */
                                        <div className="w-full h-full bg-blue-900 rounded-3xl border-[6px] border-white shadow-xl flex items-center justify-center ring-4 ring-gold/20"
                                            style={{ backgroundImage: 'repeating-linear-gradient(45deg, #1e3a8a 0, #1e3a8a 10px, #172554 10px, #172554 20px)' }}>
                                            <div className="w-16 h-16 rounded-full border-4 border-gold/50 flex items-center justify-center text-3xl">👑</div>
                                        </div>
                                    ) : (
                                        /* 引いたカードの表面 */
                                        <Card suit={drawnCard.suit} rank={drawnCard.rank} className="w-full h-full !shadow-2xl hover:scale-100 active:scale-100" />
                                    )}
                                </div>
                            )}
                        </div>

                        <div className="flex items-start justify-center w-full mt-2">
                            {drawnCard && (
                                <RuleDisplay
                                    key={drawnCard.id}
                                    rank={drawnCard.rank}
                                    title={rules[drawnCard.rank]?.title}
                                    description={rules[drawnCard.rank]?.description}
                                />
                            )}
                            {!drawnCard && (
                                <RuleDisplay rank={null} title={null} description={null} />
                            )}
                        </div>
                    </>
                )}
            </main>

            {/* ネイティブ広告（AdMob）表示用の下部余白 */}
            {!effectiveIsUnlocked && (
                <div className="w-full h-[50px] shrink-0 pointer-events-none"></div>
            )}

            {/* トースト通知 */}
            {purchaseMessage && (
                <div className="fixed top-12 left-1/2 -translate-x-1/2 z-[60] bg-neutral-800 border border-gold/30 text-white text-sm px-6 py-3 rounded-xl shadow-2xl animate-fade-in">
                    {purchaseMessage}
                </div>
            )}

            {!isGameStarted && (
                <footer className="w-full text-center py-2 text-gray-600 text-[10px] font-serif italic tracking-widest">
                    designed by kaiji
                </footer>
            )}

            <SettingsModal
                isOpen={isSettingsOpen}
                onClose={() => setIsSettingsOpen(false)}
                currentRules={rules}
                onSave={handleSaveRules}
                onReset={handleResetRules}
                isUnlocked={effectiveIsUnlocked}
                onPurchase={handlePurchase}
                onRestore={handleRestore}
                onPremiumPrompt={() => setIsPremiumPromptOpen(true)}
            />

            <PremiumPromptModal
                isOpen={isPremiumPromptOpen}
                onClose={() => setIsPremiumPromptOpen(false)}
                onPurchase={() => { setIsPremiumPromptOpen(false); handlePurchase(); }}
                onRestore={() => { setIsPremiumPromptOpen(false); handleRestore(); }}
                onWatchAd={async () => {
                    setIsPremiumPromptOpen(false);

                    const adShown = await showRewardedAd(effectiveIsUnlocked, startDangerousAfterAd);

                    if (adShown === false) {
                        startDangerousAfterAd();
                    }
                }}
            />

            {/* ゲームリセット確認ダイアログ */}
            {showResetConfirm && (
                <div className="fixed inset-0 z-[55] flex items-center justify-center p-6">
                    <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={() => setShowResetConfirm(false)} />
                    <div className="relative bg-neutral-900 border border-gold/30 rounded-2xl p-6 max-w-xs w-full shadow-2xl animate-fade-in">
                        <p className="text-white text-lg text-center mb-6">{t.resetGameConfirm}</p>
                        <div className="flex flex-col gap-3">
                            <button
                                onClick={() => { setShowResetConfirm(false); startNewGame(true, false) }}
                                className="w-full px-4 py-4 rounded-xl bg-gray-700 text-white hover:bg-gray-600 transition-colors font-bold text-sm"
                            >
                                {t.resetNormal}
                            </button>
                            <button
                                onClick={() => {
                                    if (effectiveIsUnlocked) { setShowResetConfirm(false); startNewGame(true, true) }
                                    else { setShowResetConfirm(false); setIsPremiumPromptOpen(true) }
                                }}
                                className={`w-full px-4 py-3 rounded-xl font-bold border text-sm transition-colors flex flex-col items-center justify-center gap-1 ${effectiveIsUnlocked ? 'bg-red-900 text-white border-red-900 hover:bg-red-800' : 'bg-red-950 border-red-900 text-red-300 hover:bg-red-900/80'}`}
                            >
                                <span className="leading-none">{t.resetDangerous}</span>
                                {!effectiveIsUnlocked && <span className="bg-gold text-black text-[9px] px-1.5 py-0.5 rounded-full uppercase tracking-widest leading-none mt-0.5">Premium</span>}
                            </button>
                            <button
                                onClick={() => setShowResetConfirm(false)}
                                className="w-full px-4 py-3 rounded-xl border border-white/20 text-gray-300 hover:bg-white/10 transition-colors font-bold text-sm"
                            >
                                {t.cancel}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {gameOver && !showInterstitial && (
                <div className="fixed inset-0 z-50 bg-red-900/95 backdrop-blur-md flex flex-col items-center justify-center text-center p-6 animate-fade-in">
                    <div className="text-8xl mb-4 animate-bounce">👑</div>
                    <h1 className="text-5xl font-serif font-black text-gold mb-4 drop-shadow-md">
                        KING'S CUP!
                    </h1>
                    <p className="text-2xl text-white font-bold mb-12 max-w-sm leading-relaxed">
                        {t.fourthKing}<br />
                        <span className="text-4xl uppercase mt-4 block text-gold animate-pulse">{t.drinkTheCup}</span>
                    </p>
                    <div className="flex flex-col gap-4 w-full max-w-xs">
                        <button
                            onClick={() => startNewGame(true, false)}
                            className="w-full px-6 py-4 bg-white text-black font-bold text-lg rounded-full hover:bg-gold active:scale-95 transition-all shadow-lg duration-200"
                        >
                            {t.playAgainNormal}
                        </button>
                        <button
                            onClick={() => {
                                if (effectiveIsUnlocked) startNewGame(true, true)
                                else setIsPremiumPromptOpen(true)
                            }}
                            className={`w-full px-6 py-4 font-bold border-2 text-lg rounded-full transition-all duration-200 shadow-lg flex flex-col items-center justify-center gap-1.5 ${effectiveIsUnlocked ? 'bg-red-900 border-red-500 text-white hover:bg-red-800 active:scale-95' : 'bg-red-950 border-red-900 text-red-300 hover:bg-red-900/80 active:scale-95'}`}
                        >
                            <span className="leading-none">{t.playAgainDangerous}</span>
                            {!effectiveIsUnlocked && <span className="bg-gold text-black text-[10px] px-2 py-0.5 rounded-full uppercase tracking-wider leading-none">Premium</span>}
                        </button>
                    </div>
                </div>
            )}

            {/* リワード広告表示用モック (実装済みのため不要だが場所として残すか削除) */}
        </div>
    )
}

export default App
