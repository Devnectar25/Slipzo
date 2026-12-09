import { useEffect, useState } from "react"
import { call, getCachedData } from "./utils"
import { setShopTypes, setGroups, shopTypesState, subscribeShopTypes, localName, shopTypeFor, shopTypeCode } from "./shopTypeRegistry"

// Loads the shop types the admin manages (GET /api/shop-types) for sign-up, "Change category" and the feature checks.
// While the API's dynamic catalog is off it answers { enabled: false } and the app keeps its four built-in categories.

let loading = null
const FRESH_MS = 5 * 60 * 1000

export function loadShopTypes({ force = false } = {}) {
  const s = shopTypesState()
  // "off" is asked again every time (cheap), so switching the API's dynamic catalog on shows at once
  if (!force && s.enabled && s.at && Date.now() - s.at < FRESH_MS) return Promise.resolve(s)
  if (loading) return loading
  loading = call("/shop-types", { noCache: true })
    .then((res) => {
      setShopTypes(Boolean(res && res.enabled), (res && res.shop_types) || [])
      // the menu groups (filter chips) of this shop's type
      const shop = getCachedData("/shop")
      if (res && res.enabled && shop) loadProductGroups(shopTypeFor(shop)?.code || shopTypeCode(shop) || "small_business")
      return shopTypesState()
    })
    .catch(() => shopTypesState()) // offline or an older API: what the device has
    .finally(() => { loading = null })
  return loading
}

const groupLoads = new Map()
export function loadProductGroups(code) {
  if (!code || groupLoads.has(code)) return groupLoads.get(code)
  const p = call(`/shop-types/${encodeURIComponent(code)}/groups`, { noCache: true })
    .then((res) => { if (res && res.enabled) setGroups(code, res.groups || []) })
    .catch(() => null)
  groupLoads.set(code, p)
  return p
}

/** re-renders when the list arrives; returns { enabled, list } */
export function useShopTypes() {
  const [state, setState] = useState(shopTypesState)
  useEffect(() => {
    const off = subscribeShopTypes(setState)
    loadShopTypes()
    return off
  }, [])
  return state
}

/**
 * The categories a shop can pick, as [{ id, label, icon, desc, image, group, groupLabel }] in the admin's order, or null
 * while the dynamic catalog is off (callers then show their built-in list). signupOnly: those offered at sign-up.
 */
export function shopTypeOptions(lang, { signupOnly = true, keep = null } = {}) {
  const s = shopTypesState()
  if (!s.enabled || !s.at || !s.list.length) return null // only the API's full list, not just the shop's own type
  const list = s.list
    .filter((x) => (!signupOnly || x.show_at_signup !== false) || x.code === keep)
    .sort((a, b) => (a.category_sort_order || 0) - (b.category_sort_order || 0) || (a.sort_order || 0) - (b.sort_order || 0))
  if (!list.length) return null
  return list.map((x) => ({
    id: x.code,
    label: localName(x, lang),
    icon: x.icon || "🏪",
    desc: localName(x, lang, "description"),
    image: x.image_url || "",
    group: x.category || "",
    groupLabel: localName({ name: x.category_name, name_i18n: x.category_name_i18n }, lang)
  }))
}
