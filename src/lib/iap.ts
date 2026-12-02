// 2026-11-28 owner: JobTrack 1.0 in the App Store = free + in-app purchases (Pro once + AI find packs).
// Apple allows no PayPal / Lightning inside an app (guideline 3.1.1), so in the app every Buy button lands here.
// The purchase runs through Apple (RevenueCat SDK, same RevenueCat project "kworld" as LocalSync); then
// kworld.space/api/iap-token checks the purchase with RevenueCat and hands back the SAME signed key a web
// buyer gets. From there the app works exactly like the website: Pro key -> kworld_jobtrack_pro,
// pack key -> kworld_jobtrack_pack_token, and cvgen-writer counts the finds per key.
import { Purchases, PRODUCT_CATEGORY } from '@revenuecat/purchases-capacitor'
import { isApp, isAndroid } from './platform'

// RevenueCat -> Project "kworld" -> Apps -> JobTrack (App Store) -> Public API key (starts "appl_").
// Empty = store not set up yet: Buy shows "not available yet" instead of failing silently.
const RC_APPLE_KEY = 'appl_BoZvzUtcYHnRmbgavBrFuTdREOw'   // 2026-11-28 RevenueCat project JobTrack (public key, safe in the app)

// 2026-12-02 Android: RevenueCat -> Project "kworld" -> Apps -> JobTrack (Play Store) -> Public API key (starts "goog_").
// Empty until Google Play + RevenueCat are set up: Buy then says "not available yet".
const RC_GOOGLE_KEY = ''
const RC_KEY = (): string => (isAndroid() ? RC_GOOGLE_KEY : RC_APPLE_KEY)

const SITE = 'https://kworld.space'
const PRO_STORAGE = 'kworld_jobtrack_pro'
const PACK_STORAGE = 'kworld_jobtrack_pack_token'

// website key scope -> App Store product id (App Store Connect -> JobTrack -> In-App Purchases)
const PRODUCT_FOR_SCOPE = (scope: string): string =>
  scope.startsWith('jobtrack-pro-') ? 'jobtrack_pro'
    : scope.startsWith('jobtrack-pack-') ? 'jobtrack_finds_' + scope.slice('jobtrack-pack-'.length)
      : ''

let ready: Promise<boolean> | null = null
function setup(): Promise<boolean> {
  if (!isApp() || !RC_KEY()) return Promise.resolve(false)
  if (!ready) ready = Purchases.configure({ apiKey: RC_KEY() }).then(() => true).catch(() => { ready = null; return false })
  return ready
}

export type IapResult = { ok: true } | { ok: false; why: 'cancelled' | 'unavailable' | 'failed'; detail?: string }

// Trade a store transaction for the signed key and keep it where the website keeps its keys.
async function fetchKey(user: string, product: string, tx: string): Promise<boolean> {
  try {
    const r = await fetch(SITE + '/api/iap-token', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ user, product, tx }) })
    const j = await r.json()
    if (!j?.ok || typeof j.token !== 'string') return false
    localStorage.setItem(product === 'jobtrack_pro' ? PRO_STORAGE : PACK_STORAGE, j.token)
    window.dispatchEvent(new CustomEvent('kworld-unlock', { detail: j.token }))   // useProKey picks it up in place
    return true
  } catch { return false }
}

export async function iapBuy(scope: string): Promise<IapResult> {
  const id = PRODUCT_FOR_SCOPE(scope)
  if (!id || !(await setup())) return { ok: false, why: 'unavailable' }
  try {
    const { products } = await Purchases.getProducts({ productIdentifiers: [id], type: PRODUCT_CATEGORY.NON_SUBSCRIPTION })
    const product = products.find(p => p.identifier === id)
    if (!product) return { ok: false, why: 'unavailable' }
    const res = await Purchases.purchaseStoreProduct({ product })
    // Apple has taken the money: a key fetch that fails is retried by Restore purchases, never lost
    const ok = await fetchKey(res.customerInfo.originalAppUserId, id, res.transaction.transactionIdentifier)
    return ok ? { ok: true } : { ok: false, why: 'failed', detail: 'paid - tap Restore purchases' }
  } catch (e: any) {
    if (e?.userCancelled || e?.code === '1' || /cancel/i.test(String(e?.message))) return { ok: false, why: 'cancelled' }
    return { ok: false, why: 'failed', detail: String(e?.message || e) }
  }
}

// Apple requires a Restore button for one-time purchases. Fetches a key for every JobTrack purchase on this Apple ID
// (Pro and packs; a pack keeps its used-finds count on the server, restoring never adds finds).
export async function iapRestore(): Promise<{ ok: boolean; found: number }> {
  if (!(await setup())) return { ok: false, found: 0 }
  try {
    const { customerInfo } = await Purchases.restorePurchases()
    const mine = customerInfo.nonSubscriptionTransactions.filter(t => t.productIdentifier.startsWith('jobtrack_'))
    // newest last, so the newest pack key is the one kept
    let found = 0
    for (const t of mine) if (await fetchKey(customerInfo.originalAppUserId, t.productIdentifier, t.transactionIdentifier)) found++
    return { ok: true, found }
  } catch { return { ok: false, found: 0 } }
}

// Local store price (eg "CHF 5.00") for a Buy button; '' until the store answers.
export async function iapPrice(scope: string): Promise<string> {
  const id = PRODUCT_FOR_SCOPE(scope)
  if (!id || !(await setup())) return ''
  try {
    const { products } = await Purchases.getProducts({ productIdentifiers: [id], type: PRODUCT_CATEGORY.NON_SUBSCRIPTION })
    return products.find(p => p.identifier === id)?.priceString ?? ''
  } catch { return '' }
}
