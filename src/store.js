/**
 * ─── In-App Purchase モジュール ───────────────────────────
 *
 * cordova-plugin-purchase (v13+) を使用したCapacitor対応の課金処理。
 * 非消費型（Non-Consumable）の買い切りアイテム1つを管理する。
 *
 * ストア設定:
 *   - iOS: App Store Connect → In-App Purchases → 「Non-Consumable」で作成
 *   - Android: Google Play Console → 収益化 → アプリ内アイテム で作成
 *   - 両方とも Product ID を "kingscup_full_version" に統一すること
 *
 * セキュリティに関するベストプラクティス:
 *   1. ローカルストレージのフラグだけに依存しない。アプリ起動時に必ず
 *      restorePurchases() でストアの購入履歴と照合すること。
 *   2. 本格的な不正防止にはサーバーサイドのレシート検証が必要:
 *      - iOS: App Store Server API (v2) でJWSトランザクションを検証
 *      - Android: Google Play Developer API の purchases.products.get で検証
 *   3. cordova-plugin-purchase の validator オプションでサーバーURLを指定すると
 *      自動的にレシートをサーバーに送信して検証できる。
 *   4. ローカルフラグの改ざん対策として、将来的にはサーバー検証結果を
 *      署名付きトークンで返し、アプリ側で検証する方式が望ましい。
 */

const PRODUCT_ID = 'kingscup_full_version'
const STORAGE_KEY = 'isFullVersionUnlocked'

// ─── ローカル永続化 ──────────────────────────────────────

/** 課金済みフラグをローカルストレージに保存 */
const setUnlocked = (value) => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(value))
}

/** 課金済みかどうかを判定 */
export const isPurchased = () => {
    try {
        return JSON.parse(localStorage.getItem(STORAGE_KEY)) === true
    } catch {
        return false
    }
}

// ─── ストア操作 ──────────────────────────────────────────

let storeReady = false
let productInfo = null

/**
 * ストアを初期化し、商品情報を取得する。
 * アプリ起動時に1回だけ呼ぶ。
 *
 * @returns {Promise<{id: string, title: string, price: string} | null>}
 */
export const fetchProducts = async () => {
    // Web環境ではストアAPIが存在しない
    if (!window.CdvPurchase) {
        console.warn('[Store] cordova-plugin-purchase が利用できません（Web環境）')
        return null
    }

    const { store, ProductType, Platform } = window.CdvPurchase

    // 商品を登録
    store.register([{
        id: PRODUCT_ID,
        type: ProductType.NON_CONSUMABLE,
        platform: Platform.AUTO,
    }])

    // 購入完了時のハンドラ
    store.when()
        .productUpdated(() => {
            const product = store.get(PRODUCT_ID)
            if (product) {
                productInfo = {
                    id: product.id,
                    title: product.title || 'フルバージョン',
                    price: product.pricing?.price || '',
                }
            }
        })
        .approved((transaction) => {
            // 購入が承認された → ローカルフラグを立てる
            setUnlocked(true)
            transaction.finish()
        })
        .finished(() => {
            // トランザクション完了
            console.log('[Store] トランザクション完了')
        })

    // レシート検証サーバーを設定する場合はここで:
    // store.validator = "https://your-server.com/api/validate"

    await store.initialize()
    storeReady = true

    // 初期化後に既存の購入を確認（復元を兼ねる）
    const product = store.get(PRODUCT_ID)
    if (product?.owned) {
        setUnlocked(true)
    }

    return productInfo
}

/**
 * 購入処理を開始する。
 *
 * @returns {Promise<'success' | 'cancelled' | 'error'>}
 */
export const purchase = async () => {
    if (!window.CdvPurchase || !storeReady) {
        return 'error'
    }

    const { store } = window.CdvPurchase

    try {
        const offer = store.get(PRODUCT_ID)?.getOffer()
        if (!offer) return 'error'

        const result = await offer.order()

        if (result?.isError) {
            // ユーザーキャンセルの場合
            if (result.code === 6777001 || result.message?.includes('cancel')) {
                return 'cancelled'
            }
            return 'error'
        }

        return 'success'
    } catch (err) {
        console.error('[Store] 購入エラー:', err)
        return 'error'
    }
}

/**
 * 以前の購入を復元する。
 * 端末変更時やアプリ再インストール時に使用。
 *
 * @returns {Promise<boolean>} 復元成功でtrue
 */
export const restorePurchases = async () => {
    if (!window.CdvPurchase || !storeReady) {
        return false
    }

    const { store } = window.CdvPurchase

    try {
        await store.restorePurchases()
        const product = store.get(PRODUCT_ID)
        if (product?.owned) {
            setUnlocked(true)
            return true
        }
        return false
    } catch (err) {
        console.error('[Store] 復元エラー:', err)
        return false
    }
}

/**
 * 現在の商品情報を返す（fetchProducts後に利用可能）
 */
export const getProductInfo = () => productInfo
