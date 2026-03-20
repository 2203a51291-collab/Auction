import fs from 'node:fs'
import path from 'node:path'
import XLSX from 'xlsx'

const inputPath = process.argv[2] || path.resolve(process.cwd(), 'data', 'auction.xlsx')
const outputPath = process.argv[3] || path.resolve(process.cwd(), 'data', 'players.json')

const COLUMN_ALIASES = {
  team: ['team', 'franchise', 'auction_team', 'current_team'],
  name: ['name', 'player', 'player_name', 'full_name'],
  role: ['role', 'type', 'playing_role', 'specialism'],
  base_price: ['base_price', 'base price', 'price', 'baseprice']
}

function findValue(row, aliases) {
  const keys = Object.keys(row || {})
  const hitKey = keys.find((key) => aliases.includes(String(key).trim().toLowerCase()))
  return hitKey ? row[hitKey] : undefined
}

function normalizeRole(rawRole = '') {
  const text = String(rawRole).toLowerCase()
  if (text.includes('wicket') || text.includes('wk')) return 'Wicketkeeper'
  if (text.includes('all')) return 'All-rounder'
  if (text.includes('bowl')) return 'Bowler'
  return 'Batsman'
}

function parseBasePrice(rawPrice) {
  if (typeof rawPrice === 'number') return rawPrice

  const text = String(rawPrice || '').trim().toLowerCase()
  if (!text) return 1

  const amount = Number(text.replace(/[^\d.]/g, ''))
  if (!Number.isFinite(amount) || amount <= 0) return 1

  if (text.includes('cr') || text.includes('crore')) {
    return amount
  }

  if (text.includes('lakh') || text.includes('lac') || /\bl\b/.test(text)) {
    return amount / 100
  }

  return amount
}

function main() {
  if (!fs.existsSync(inputPath)) {
    console.error(`Input file not found: ${inputPath}`)
    process.exit(1)
  }

  const workbook = XLSX.readFile(inputPath)
  const firstSheet = workbook.Sheets[workbook.SheetNames[0]]
  const rows = XLSX.utils.sheet_to_json(firstSheet, { defval: '' })

  const players = rows
    .map((row) => {
      const name = String(findValue(row, COLUMN_ALIASES.name) || '').trim()
      if (!name) return null

      return {
        name,
        previous_team: String(findValue(row, COLUMN_ALIASES.team) || '').trim() || 'Unknown',
        role: normalizeRole(findValue(row, COLUMN_ALIASES.role)),
        base_price: parseBasePrice(findValue(row, COLUMN_ALIASES.base_price)),
        image: 'https://upload.wikimedia.org/wikipedia/commons/6/65/No-Image-Placeholder.svg',
        is_foreigner: false
      }
    })
    .filter(Boolean)

  fs.writeFileSync(outputPath, JSON.stringify(players, null, 2))
  console.log(`Converted ${players.length} players to ${outputPath}`)
}

main()
