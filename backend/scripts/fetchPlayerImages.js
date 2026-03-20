import fs from 'node:fs'
import path from 'node:path'

const inputPath = process.argv[2] || path.resolve(process.cwd(), 'data', 'players.json')
const outputPath = process.argv[3] || path.resolve(process.cwd(), 'data', 'players.with-images.json')
const fallbackImage =
  'https://upload.wikimedia.org/wikipedia/commons/6/65/No-Image-Placeholder.svg'

async function fetchJson(url) {
  const response = await fetch(url)
  if (!response.ok) {
    throw new Error(`HTTP ${response.status} for ${url}`)
  }

  return response.json()
}

function inferForeignerFlag(summary) {
  const description = String(summary?.description || '').toLowerCase()
  const extract = String(summary?.extract || '').toLowerCase()
  const combined = `${description} ${extract}`

  if (!combined.trim()) {
    return { is_foreigner: false, country_hint: 'Unknown' }
  }

  if (combined.includes('indian cricketer') || combined.includes('india cricketer')) {
    return { is_foreigner: false, country_hint: 'India' }
  }

  if (combined.includes('cricketer')) {
    return { is_foreigner: true, country_hint: summary?.description || 'Foreign' }
  }

  return { is_foreigner: false, country_hint: 'Unknown' }
}

async function getSummary(title) {
  const encodedTitle = encodeURIComponent(title)
  const summaryUrl = `https://en.wikipedia.org/api/rest_v1/page/summary/${encodedTitle}`
  return fetchJson(summaryUrl)
}

async function searchBestTitle(name) {
  const searchUrl = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
    name
  )}&format=json&origin=*`

  const data = await fetchJson(searchUrl)
  const firstResult = data?.query?.search?.[0]
  return firstResult?.title || null
}

async function resolveImage(name) {
  try {
    const directSummary = await getSummary(name)
    if (directSummary?.thumbnail?.source) {
      return {
        image: directSummary.thumbnail.source,
        ...inferForeignerFlag(directSummary)
      }
    }

    const title = await searchBestTitle(name)
    if (!title) {
      return {
        image: fallbackImage,
        is_foreigner: false,
        country_hint: 'Unknown'
      }
    }

    const fallbackSummary = await getSummary(title)
    return {
      image: fallbackSummary?.thumbnail?.source || fallbackImage,
      ...inferForeignerFlag(fallbackSummary)
    }
  } catch (_error) {
    return {
      image: fallbackImage,
      is_foreigner: false,
      country_hint: 'Unknown'
    }
  }
}

async function main() {
  if (!fs.existsSync(inputPath)) {
    console.error(`Input file not found: ${inputPath}`)
    process.exit(1)
  }

  const data = JSON.parse(fs.readFileSync(inputPath, 'utf8'))
  if (!Array.isArray(data)) {
    console.error('Input JSON must be an array of players')
    process.exit(1)
  }

  const enriched = []

  for (const player of data) {
    const resolved = await resolveImage(player.name)
    enriched.push({
      ...player,
      image: resolved.image,
      is_foreigner: resolved.is_foreigner,
      country_hint: resolved.country_hint
    })
    console.log(`Image resolved for ${player.name}`)

    await new Promise((resolve) => setTimeout(resolve, 120))
  }

  fs.writeFileSync(outputPath, JSON.stringify(enriched, null, 2))
  console.log(`Saved enriched players JSON to ${outputPath}`)
}

main()
