import { Utensils, ShoppingBag } from "lucide-react"
import { money, saneAmount, getTableDisplayName } from "../../lib/utils"
import { useTranslation } from "react-i18next"
import { useDbTranslation } from "../../lib/translator"

/**
 * TableCard Component
 * Displays individual restaurant dining table status, active items count, and order subtotal.
 */
export function TableCard({ table, onSelectTable }) {
  const { t } = useTranslation()
  const { formatNum } = useDbTranslation()

  let currentItems = []
  if (Array.isArray(table.current_items)) {
    currentItems = table.current_items
  } else if (typeof table.current_items === "string") {
    try {
      const parsed = JSON.parse(table.current_items)
      if (Array.isArray(parsed)) currentItems = parsed
    } catch (_) {}
  }

  const isOccupied = table.status === "OCCUPIED" || currentItems.length > 0
  const itemsCount = currentItems.reduce((sum, it) => {
    const q = Number(it.quantity !== undefined ? it.quantity : (it.qty !== undefined ? it.qty : 1))
    return sum + (isNaN(q) || q <= 0 ? 1 : q)
  }, 0)

  const computedTotal = currentItems.reduce((sum, it) => {
    const q = Number(it.quantity !== undefined ? it.quantity : (it.qty !== undefined ? it.qty : 1)) || 1
    const r = saneAmount(it.rate !== undefined ? it.rate : (it.price !== undefined ? it.price : 0), 1e6)
    return sum + (q * r)
  }, 0)

  const totalAmount = saneAmount(table.total_amount) || computedTotal

  const name = getTableDisplayName(table, t, formatNum)

  // A compact tile (the whole tile opens the table): free tables are plain, occupied ones are blue with the bill amount
  return (
    <button
      type="button"
      className={`tbl-tile ${isOccupied ? "busy" : "free"}`}
      onClick={() => onSelectTable(table)}
      data-testid={`table-card-${table.table_number}`}
      title={isOccupied ? t("tables.viewOrder", "View Bill") : t("tables.openTable", "Open Table")}
    >
      <span className="tbl-tile-head">
        <Utensils size={15} aria-hidden="true" />
        <span className="tbl-tile-name">{name}</span>
      </span>
      {isOccupied ? (
        <>
          <span className="tbl-tile-amount">{money(totalAmount)}</span>
          <span className="tbl-tile-meta">
            <ShoppingBag size={12} aria-hidden="true" />
            {formatNum(itemsCount)} {itemsCount === 1 ? t("history.item", "item") : t("history.items", "items")}
          </span>
        </>
      ) : (
        <span className="tbl-tile-meta">
          <i className="tbl-tile-dot" aria-hidden="true" />
          {t("tables.available", "Available")}
        </span>
      )}
    </button>
  )
}
