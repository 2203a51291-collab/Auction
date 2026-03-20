export function formatCrAmount(value) {
  const amount = Number(value)
  if (!Number.isFinite(amount)) return '-'

  const lakh = Math.round(amount * 100)
  const cr = Math.floor(lakh / 100)
  const remLakh = lakh % 100

  if (cr === 0) return `${lakh} L`
  if (remLakh === 0) return `${cr} Cr`
  return `${cr} Cr ${remLakh} L`
}
