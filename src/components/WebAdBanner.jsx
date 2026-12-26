import { useEffect, useRef } from 'react'
import { Capacitor } from '@capacitor/core'

const ADSENSE_CLIENT = import.meta.env.VITE_ADSENSE_CLIENT || ''
const ADSENSE_SLOT = import.meta.env.VITE_ADSENSE_SLOT || ''

/**
 * Web版専用のボトム広告バナー。
 * iOS / Android ネイティブアプリ上では非表示にする。
 */
const WebAdBanner = () => {
    const isNative = Capacitor.isNativePlatform()
    const pushedRef = useRef(false)
    const hasAdSenseConfig = Boolean(ADSENSE_CLIENT && ADSENSE_SLOT)

    useEffect(() => {
        if (isNative || !hasAdSenseConfig) return

        const scriptId = 'google-adsense-script'
        if (!document.getElementById(scriptId)) {
            const script = document.createElement('script')
            script.id = scriptId
            script.async = true
            script.crossOrigin = 'anonymous'
            script.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${ADSENSE_CLIENT}`
            document.head.appendChild(script)
        }

        if (!pushedRef.current) {
            try {
                window.adsbygoogle = window.adsbygoogle || []
                window.adsbygoogle.push({})
                pushedRef.current = true
            } catch {
                // 広告ブロッカー等で失敗してもアプリ動作には影響させない
            }
        }
    }, [isNative, hasAdSenseConfig])

    if (isNative) return null
    // AdSense未設定時はプレースホルダーを表示しない（審査・見た目対策）
    if (!hasAdSenseConfig) return null

    return (
        <aside
            aria-label="Advertisement"
            className="w-full shrink-0 pt-2 pb-1 flex flex-col items-center justify-center z-10"
        >
            {hasAdSenseConfig ? (
                <div className="w-full max-w-[468px] min-h-[52px] flex items-center justify-center overflow-hidden rounded-xl border border-gold/15 bg-neutral-950/90">
                    <ins
                        className="adsbygoogle block w-full"
                        style={{ display: 'block', minHeight: '50px' }}
                        data-ad-client={ADSENSE_CLIENT}
                        data-ad-slot={ADSENSE_SLOT}
                        data-ad-format="horizontal"
                        data-full-width-responsive="true"
                    />
                </div>
            ) : (
                <div className="w-full max-w-[468px] h-[52px] rounded-xl border border-gold/20 bg-gradient-to-r from-neutral-950 via-neutral-900 to-neutral-950 px-3 flex items-center justify-between shadow-[0_0_15px_rgba(212,175,55,0.06)]">
                    <div className="flex items-center gap-2.5 min-w-0">
                        <span className="px-1.5 py-0.5 rounded border border-gold/40 bg-gold/10 text-gold text-[9px] font-bold tracking-widest uppercase shrink-0">
                            AD
                        </span>
                        <span className="text-gray-400 text-[11px] truncate">
                            Web Ad Banner Slot (320×50 / Responsive)
                        </span>
                    </div>
                    <span className="text-gold/50 text-[10px] font-serif tracking-wider shrink-0 ml-2">
                        AdSense
                    </span>
                </div>
            )}
        </aside>
    )
}

export default WebAdBanner
