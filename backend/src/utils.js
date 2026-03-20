export function generateRoomId(length = 6) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  let value = ''

  for (let i = 0; i < length; i += 1) {
    const index = Math.floor(Math.random() * chars.length)
    value += chars[index]
  }

  return value
}

export function shuffleArray(items = []) {
  const arr = [...items]

  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[arr[i], arr[j]] = [arr[j], arr[i]]
  }

  return arr
}

export function normalizeRole(role = '') {
  const text = String(role).trim().toLowerCase()

  if (text.includes('wk') || text.includes('wicket')) return 'Wicketkeeper'
  if (text.includes('all')) return 'All-rounder'
  if (text.includes('bowl')) return 'Bowler'
  return 'Batsman'
}

export function clampBid(value) {
  const number = Number(value)
  if (!Number.isFinite(number)) return null
  return Math.round(number * 100) / 100
}
