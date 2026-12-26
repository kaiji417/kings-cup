import { useState, useEffect, useRef } from 'react'
import { Haptics, ImpactStyle } from '@capacitor/haptics'
import { StatusBar, Style } from '@capacitor/status-bar'
import { SplashScreen } from '@capacitor/splash-screen'
import { t, lang } from './i18n'
import WebAdBanner from './components/WebAdBanner'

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

// ─── コンポーネント: CrownIcon ───────────────────────────
const CrownIcon = ({ active, pop = false, size = 22 }) => (
    <svg
        width={size} height={size} viewBox="0 0 24 24" fill="currentColor"
        className={`transition-all duration-500 ${active
            ? `text-gold drop-shadow-[0_0_8px_rgba(212,175,55,0.8)] scale-110 ${pop ? 'animate-count-pop' : ''}`
            : 'text-white/15'
        }`}
    >
        <path d="M2 18L4 10L8 14L12 5L16 14L20 10L22 18H2Z" />
        <rect x="2" y="19.5" width="20" height="2" rx="0.5" />
    </svg>
)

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
        <div className="text-center mt-2 px-4 animate-slide-up flex flex-col items-center w-full">
            <div className="text-4xl md:text-6xl font-serif text-gold font-black mb-1.5 drop-shadow-[0_0_15px_rgba(212,175,55,0.5)]">
                {rank}
            </div>
            <div className={`
                ${isVeryLong ? 'text-lg sm:text-2xl md:text-4xl lg:text-5xl tracking-tight' :
                    isLong ? 'text-2xl md:text-4xl lg:text-5xl tracking-tight' :
                        'text-3xl md:text-5xl lg:text-6xl tracking-[0.1em]'}
                font-sans font-black text-white uppercase leading-tight filter drop-shadow-lg break-words max-w-full
            `}>
                {title}
            </div>
            <div className="h-1.5 w-32 bg-gold mx-auto mt-3 rounded-full shadow-[0_0_10px_#D4AF37]" />
            {description && (
                <p className="text-gray-300 text-xs text-center leading-relaxed mt-2 w-full max-w-xs overflow-hidden" style={{ display: '-webkit-box', WebkitLineClamp: 4, WebkitBoxOrient: 'vertical' }}>
                    {description}
                </p>
            )}
        </div>
    )
}

// ─── コンポーネント: SettingsModal ────────────────────────
const SettingsModal = ({ isOpen, onClose, currentRules, onSave, onReset }) => {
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
                    <h2 className="text-2xl font-serif text-gold">{t.ruleCustomize}</h2>
                    <button onClick={onClose} className="text-gray-400 hover:text-white active:text-gold transition-colors p-2 min-w-[44px] min-h-[44px] flex items-center justify-center" aria-label="閉じる">
                        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
                        </svg>
                    </button>
                </div>

                {/* scroll-container でiOS慣性スクロール適用 */}
                <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4 scroll-container relative">
                    {RANKS.map(rank => (
                        <div key={rank} className="bg-white/5 border border-white/10 rounded-xl p-3 flex flex-col gap-3">
                            <div className="flex items-center gap-3">
                                <div className="w-8 text-xl font-serif text-gold font-bold text-center shrink-0">{rank}</div>
                                <input
                                    type="text"
                                    value={editedRules[rank]?.title || ''}
                                    onChange={(e) => handleRuleChange(rank, 'title', e.target.value)}
                                    className="w-full bg-transparent border-b border-gray-600 px-2 py-1 text-sm font-bold text-white focus:border-gold focus:outline-none"
                                    placeholder="ルール名"
                                />
                            </div>
                            <div className="ml-11">
                                <textarea
                                    value={editedRules[rank]?.description || ''}
                                    onChange={(e) => {
                                        const value = e.target.value;
                                        if ((value.match(/\n/g) || []).length > 2) return;
                                        handleRuleChange(rank, 'description', value);
                                    }}
                                    maxLength={50}
                                    rows={2}
                                    className="w-full bg-white/5 rounded-lg p-2 text-xs text-gray-300 leading-relaxed border border-white/10 focus:border-gold/50 focus:bg-white/10 focus:outline-none resize-none"
                                    placeholder="説明文"
                                />
                                <div className="text-right text-[10px] text-gray-500 mt-0.5 pr-1">
                                    {(editedRules[rank]?.description || '').length} / 50
                                </div>
                            </div>
                        </div>
                    ))}
                </div>

                <div className="p-6 border-t border-white/10 flex flex-col gap-3">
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

// ─── メインアプリ ────────────────────────────────────────
const App = () => {
    const [deck, setDeck] = useState([])
    const [drawnCard, setDrawnCard] = useState(null)
    const [rules, setRules] = useState(INITIAL_RULES)
    const [kingsCount, setKingsCount] = useState(0)
    const [isSettingsOpen, setIsSettingsOpen] = useState(false)
    const [gameOver, setGameOver] = useState(false)
    const [isDangerousMode, setIsDangerousMode] = useState(false)
    const [isGameStarted, setIsGameStarted] = useState(false)
    const [isFlipping, setIsFlipping] = useState(false)
    const [isFlippingHalf, setIsFlippingHalf] = useState(false)
    const [showResetConfirm, setShowResetConfirm] = useState(false)
    const [kingFlash, setKingFlash] = useState(null) // 'normal' | 'dangerous' | null
    const [popCrownIndex, setPopCrownIndex] = useState(-1)
    const [ageConfirmed, setAgeConfirmed] = useState(() => {
        try { return localStorage.getItem('kingsCupAgeConfirmed') === '1' } catch { return false }
    })

    // ─── オーディオ（HTML Audio + cloneNode 方式）──────────────
    // cloneNode() は既にロード済みのデータを共有するため、
    // currentTime = 0 によるシーク遅延が発生しない。
    const soundsRef = useRef({})
    const cardFlipTimersRef = useRef([])

    const playSound = (key) => {
        const base = soundsRef.current[key]
        if (!base) return
        const audio = base.cloneNode()
        audio.play().catch(() => { })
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
            flip: make('./sounds/card-flip.mp3'),
            king: make('./sounds/king.mp3'),
            kingFinal: make('./sounds/king-final.mp3')
        }

        const initNative = async () => {
            try {
                await StatusBar.setStyle({ style: Style.Dark })
                await StatusBar.setBackgroundColor({ color: '#050505' })
            } catch {
                // Web 環境または StatusBar 非対応デバイスでは無視
            }
            try {
                await SplashScreen.hide()
            } catch {
                // SplashScreen が既に非表示の場合も無視
            }
        }
        initNative()

        const loadedRules = loadRules()
        setRules(loadedRules)

        return () => {
            cardFlipTimersRef.current.forEach(clearTimeout)
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [])

    const startNewGame = (mode = isDangerousMode) => {
        setIsDangerousMode(mode)
        const newDeck = shuffleDeck(createDeck(), mode)
        setDeck(newDeck)
        setDrawnCard(null)
        setKingsCount(0)
        setGameOver(false)
        setIsFlipping(false)
        setIsGameStarted(true)
    }

    const handleDrawCard = (e) => {
        if (e && e.stopPropagation) e.stopPropagation()
        if (deck.length === 0 || gameOver || isFlipping) return

        // [0ms] 演出開始
        cardFlipTimersRef.current.forEach(clearTimeout)
        cardFlipTimersRef.current = []
        setIsFlipping(true)
        setIsFlippingHalf(true)
        playSound('flip')
        triggerHaptic(ImpactStyle.Light)

        const card = deck[deck.length - 1]
        const newDeck = deck.slice(0, -1)

        // [150ms] 内容の切り替え点
        cardFlipTimersRef.current.push(setTimeout(() => {
            setDrawnCard(card)
            setDeck(newDeck)
            setIsFlippingHalf(false)

            if (card.rank === 'K') {
                const flashType = isDangerousMode ? 'dangerous' : 'normal'
                setKingFlash(flashType)
                setPopCrownIndex(kingsCount) // 引く前のカウント = 次に光るアイコンの index
                setTimeout(() => setKingFlash(null), 700)
                playSound(kingsCount + 1 === 4 ? 'kingFinal' : 'king')
            }
        }, 150))

        // [300ms] ロジックの完了とロック解除
        cardFlipTimersRef.current.push(setTimeout(() => {
            if (card.rank === 'K') {
                const newCount = kingsCount + 1
                setKingsCount(newCount)
                if (newCount === 4) {
                    triggerHaptic(ImpactStyle.Heavy)
                    setGameOver(true)
                } else {
                    triggerHaptic(ImpactStyle.Medium)
                }
            }
            setIsFlipping(false)
            cardFlipTimersRef.current = []
        }, 300))
    }

    const handleSaveRules = (newRules) => {
        setRules(newRules)
        saveRules(newRules)
    }

    const handleResetRules = () => {
        const defaults = resetRules()
        setRules(defaults)
    }

    return (
        <div
            className="fixed inset-0 w-full flex flex-col items-center max-w-md mx-auto relative md:max-w-2xl overflow-hidden"
            style={{
                paddingTop: 'max(1rem, env(safe-area-inset-top))',
                paddingBottom: 'max(1rem, env(safe-area-inset-bottom))',
                paddingLeft: 'max(1rem, env(safe-area-inset-left))',
                paddingRight: 'max(1rem, env(safe-area-inset-right))',
            }}
        >
            <header className="w-full flex justify-between items-center mb-2 sm:mb-4 z-10 shrink-0">
                <div className="text-gold font-serif font-bold text-xl tracking-widest border border-gold px-3 py-1">
                    KING'S CUP
                </div>
                <div className="flex gap-1">
                    {isGameStarted && (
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
                    )}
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
                                onClick={() => startNewGame(false)}
                                className="relative w-full py-5 px-6 rounded-2xl overflow-hidden group bg-gradient-to-br from-neutral-800 to-black border border-gold/40 hover:border-gold shadow-[0_0_20px_rgba(212,175,55,0.15)] active:scale-95 transition-all duration-300"
                            >
                                <div className="absolute inset-0 bg-gold/10 opacity-0 group-hover:opacity-100 transition-opacity"></div>
                                <div className="relative flex flex-col items-center justify-center">
                                    <span className="text-xl font-bold text-white tracking-widest">{t.startNormal}</span>
                                    <span className="text-gold/60 text-[10px] mt-1.5 font-sans font-bold tracking-[0.2em] uppercase">Normal Mode</span>
                                </div>
                            </button>

                            <button
                                onClick={() => startNewGame(true)}
                                className="relative w-full py-5 px-6 rounded-2xl overflow-hidden group border active:scale-95 transition-all duration-300 bg-gradient-to-br from-red-950 to-black border-red-800 hover:border-red-500 shadow-[0_0_25px_rgba(220,38,38,0.25)]"
                            >
                                <div className="absolute inset-0 bg-red-600/10 opacity-0 group-hover:opacity-100 transition-opacity flex"></div>
                                <div className="relative flex flex-col items-center justify-center">
                                    <span className="text-xl font-bold tracking-widest whitespace-nowrap text-red-500">{t.startDangerous}</span>
                                    <span className="text-[10px] mt-2 font-sans font-bold tracking-[0.1em] text-red-500/60">{lang === 'ja' ? 'キングの出現率2倍' : '2X KING PROBABILITY'}</span>
                                </div>
                            </button>
                        </div>
                    </div>
                ) : (
                    <>
                        {/* --- 情報表示エリア --- */}
                        <div className="w-full px-7 mb-2 flex flex-col gap-1.5 relative z-10 shrink-0">

                            {/* コンパクトモードバッジ */}
                            <div className="flex justify-center">
                                <div className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[10px] font-black tracking-[0.2em] uppercase border transition-all duration-500 ${
                                    isDangerousMode
                                        ? 'bg-red-950/60 text-red-400 border-red-900/50 shadow-[0_0_10px_rgba(239,68,68,0.15)]'
                                        : 'bg-gold/10 text-gold/70 border-gold/20'
                                }`}>
                                    {isDangerousMode ? (
                                        <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                                            <path d="M14.5 17.5 3 6V3h3l11.5 11.5"/><path d="M13 19 3 9"/><path d="M16 16 20 20"/><path d="m19 21 3-3"/>
                                        </svg>
                                    ) : (
                                        <svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor">
                                            <path d="M2 18L4 10L8 14L12 5L16 14L20 10L22 18H2Z"/><rect x="2" y="19.5" width="20" height="2" rx="0.5"/>
                                        </svg>
                                    )}
                                    {isDangerousMode ? 'DANGEROUS' : 'STANDARD'}
                                </div>
                            </div>

                            {/* カウント表示行 */}
                            <div className="flex justify-between items-center w-full px-1">
                                <div className="flex flex-col items-start gap-1.5">
                                    <span className="text-gray-600 text-[9px] tracking-wide font-bold">KINGS</span>
                                    <div className="flex items-center gap-1.5">
                                        {[0, 1, 2, 3].map(i => (
                                            <CrownIcon key={i} active={i < kingsCount} pop={i === kingsCount - 1 && i === popCrownIndex} size={22} />
                                        ))}
                                    </div>
                                </div>

                                <div className="flex flex-col items-end gap-1.5">
                                    <span className="text-gray-600 text-[9px] tracking-wide font-bold">REMAINING</span>
                                    <div className="flex items-end gap-1">
                                        <span className={`text-2xl leading-none font-black transition-colors duration-500 ${
                                            deck.length <= 10 ? 'text-red-400' : deck.length <= 20 ? 'text-amber-400' : 'text-white'
                                        }`}>{deck.length}</span>
                                        <span className="text-xs text-white/50 mb-0.5">{t.cards}</span>
                                    </div>
                                </div>
                            </div>
                        </div>

                        {/* プログレスバー（残り枚数が減るにつれ縮む） */}
                        <div className="w-full px-8 mb-2">
                            <div className="h-1.5 bg-white/10 rounded-full overflow-hidden">
                                <div
                                    className="h-full rounded-full transition-all duration-500 ease-out"
                                    style={{
                                        width: `${(deck.length / 52) * 100}%`,
                                        background: deck.length <= 10 ? '#f87171' : deck.length <= 20 ? '#fbbf24' : '#D4AF37',
                                    }}
                                />
                            </div>
                        </div>

                        <div className="relative mx-auto shrink-0 perspective-1000" style={{ width: 'min(16rem, 72vw, calc(38dvh * 5 / 7))', aspectRatio: '5 / 7' }}>
                            {/* キング引いた時のフラッシュオーバーレイ */}
                            {kingFlash && (
                                <div className={`absolute inset-0 z-20 rounded-3xl pointer-events-none animate-king-flash ${
                                    kingFlash === 'dangerous'
                                        ? 'bg-red-500/50 shadow-[0_0_60px_20px_rgba(239,68,68,0.4)]'
                                        : 'bg-gold/40 shadow-[0_0_60px_20px_rgba(212,175,55,0.4)]'
                                }`} />
                            )}

                            {deck.length > 0 ? (
                                <div
                                    onClick={handleDrawCard}
                                    role="button"
                                    aria-label={`カードを引く（残り${deck.length}枚）`}
                                    className={`w-full h-full transition-transform duration-150 ease-in-out cursor-pointer ${isFlippingHalf ? 'scale-x-0' : 'scale-x-100'}`}
                                >
                                    {!drawnCard ? (
                                        <div className="w-full h-full bg-blue-900 rounded-3xl border-[6px] border-white shadow-xl flex items-center justify-center ring-4 ring-gold/20"
                                            style={{ backgroundImage: 'repeating-linear-gradient(45deg, #1e3a8a 0, #1e3a8a 10px, #172554 10px, #172554 20px)' }}>
                                            <div className="w-16 h-16 rounded-full border-4 border-gold/50 flex items-center justify-center">
                                                <svg width="36" height="36" viewBox="0 0 24 24" fill="#D4AF37" className="opacity-70">
                                                    <path d="M2 18L4 10L8 14L12 5L16 14L20 10L22 18H2Z"/>
                                                    <rect x="2" y="19.5" width="20" height="2" rx="0.5"/>
                                                </svg>
                                            </div>
                                        </div>
                                    ) : (
                                        <Card suit={drawnCard.suit} rank={drawnCard.rank} className="w-full h-full !shadow-2xl hover:scale-100 active:scale-100" />
                                    )}
                                </div>
                            ) : (
                                /* デッキ空（ゲームオーバー前の一時的なフォールバック） */
                                <div className="w-full h-full rounded-3xl border-2 border-dashed border-white/10 flex items-center justify-center">
                                    <p className="text-gray-600 text-sm">{lang === 'ja' ? 'カードがありません' : 'No cards left'}</p>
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

            {!isGameStarted && (
                <footer className="w-full text-center py-2 text-gray-600 text-[10px] font-serif italic tracking-widest">
                    designed by kaiji
                </footer>
            )}

            <footer className="w-full shrink-0 py-1 text-center text-[11px] text-gray-500">
                                <div className="mb-1 flex justify-center gap-4">
                    <a href="https://twitter.com/intent/tweet?text=%E3%82%AD%E3%83%B3%E3%82%B0%E3%82%B9%E3%82%AB%E3%83%83%E3%83%97%E3%81%A7%E9%A3%B2%E3%81%BF%E4%BC%9A%E3%82%92%E7%9B%9B%E3%82%8A%E4%B8%8A%E3%81%92%E3%82%88%E3%81%86%EF%BC%81%E7%99%BB%E9%8C%B2%E4%B8%8D%E8%A6%81%E3%80%81%E3%83%96%E3%83%A9%E3%82%A6%E3%82%B6%E3%81%A7%E3%81%99%E3%81%90%E9%81%8A%E3%81%B9%E3%82%8B&url=https%3A%2F%2Fkings-cup.nomikai.workers.dev%2F" target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-gold">Xでシェア</a>
                    <a href="https://social-plugins.line.me/lineit/share?url=https%3A%2F%2Fkings-cup.nomikai.workers.dev%2F" target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-gold">LINEで送る</a>
                </div>
                <a href="./rules.html" className="underline underline-offset-2 hover:text-gold">ルール説明</a>
                <span className="mx-2">·</span>
                <a href="./privacy.html" className="underline underline-offset-2 hover:text-gold">プライバシーポリシー</a>
                <span className="mx-2">·</span>
                <span>20歳未満の飲酒は法律で禁止されています</span>
            </footer>

            <WebAdBanner />

            {!ageConfirmed && (
                <div className="fixed inset-0 z-[60] bg-black/95 flex flex-col items-center justify-center text-center p-6">
                    <h2 className="text-3xl font-serif font-black text-gold mb-4">年齢確認</h2>
                    <p className="text-gray-300 text-sm leading-relaxed max-w-sm mb-3">
                        このゲームは飲酒を伴う遊び方を含むパーティーカードゲームです。
                        お酒を飲む場合は20歳以上の方のみご利用ください。
                    </p>
                    <p className="text-gray-400 text-sm leading-relaxed max-w-sm mb-8">
                        ソフトドリンクやジュースでも同じように楽しめます。無理な飲酒はせず、適量を守ってください。
                    </p>
                    <button
                        onClick={() => { try { localStorage.setItem('kingsCupAgeConfirmed', '1') } catch {} setAgeConfirmed(true) }}
                        className="w-full max-w-xs px-6 py-4 bg-gold text-black font-bold text-base rounded-full active:scale-95 transition-all"
                    >
                        20歳以上です／ソフトドリンクで遊びます
                    </button>
                </div>
            )}

            <SettingsModal
                isOpen={isSettingsOpen}
                onClose={() => setIsSettingsOpen(false)}
                currentRules={rules}
                onSave={handleSaveRules}
                onReset={handleResetRules}
            />

            {/* ゲームリセット確認ダイアログ */}
            {showResetConfirm && (
                <div className="fixed inset-0 z-[55] flex items-center justify-center p-6">
                    <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={() => setShowResetConfirm(false)} />
                    <div className="relative bg-neutral-900 border border-gold/30 rounded-2xl p-6 max-w-xs w-full shadow-2xl animate-fade-in">
                        <p className="text-white text-lg text-center mb-6">{t.resetGameConfirm}</p>
                        <div className="flex flex-col gap-3">
                            <button
                                onClick={() => { setShowResetConfirm(false); startNewGame(false) }}
                                className="w-full px-4 py-4 rounded-xl bg-gray-700 text-white hover:bg-gray-600 transition-colors font-bold text-sm"
                            >
                                {t.resetNormal}
                            </button>
                            <button
                                onClick={() => { setShowResetConfirm(false); startNewGame(true) }}
                                className="w-full px-4 py-3 rounded-xl font-bold border text-sm transition-colors flex flex-col items-center justify-center gap-1 bg-red-900 text-white border-red-900 hover:bg-red-800"
                            >
                                <span className="leading-none">{t.resetDangerous}</span>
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

            {gameOver && (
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
                            onClick={() => startNewGame(false)}
                            className="w-full px-6 py-4 bg-white text-black font-bold text-lg rounded-full hover:bg-gold active:scale-95 transition-all shadow-lg duration-200"
                        >
                            {t.playAgainNormal}
                        </button>
                        <button
                            onClick={() => startNewGame(true)}
                            className="w-full px-6 py-4 font-bold border-2 text-lg rounded-full transition-all duration-200 shadow-lg flex flex-col items-center justify-center gap-1.5 bg-red-900 border-red-500 text-white hover:bg-red-800 active:scale-95"
                        >
                            <span className="leading-none">{t.playAgainDangerous}</span>
                        </button>
                    </div>
                </div>
            )}

        </div>
    )
}

export default App
