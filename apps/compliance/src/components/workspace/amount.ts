/**
 * Reads an amount the way people type it: "1,850,000", "1850000", "60 000"
 * or "60000.50". Returns null for anything that is not a positive number.
 * Used by the forms before they send, and again by the actions.
 */
export function parseAmount(text: string): number | null {
  const cleaned = text.trim().replace(/^aed\s*/i, '').replace(/[,\s ]/g, '')
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null
  const value = Number(cleaned)
  return Number.isFinite(value) && value > 0 && value <= 1e12 ? value : null
}
