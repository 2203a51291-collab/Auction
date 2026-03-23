import fs from 'node:fs'
import path from 'node:path'

const inputPath = process.argv[2] || path.resolve(process.cwd(), 'data', 'players.json')
const outputPath = process.argv[3] || path.resolve(process.cwd(), 'data', 'players.with-images.json')
const fallbackImage =
  'https://upload.wikimedia.org/wikipedia/commons/6/65/No-Image-Placeholder.svg'
const TARGET_SEASON = process.env.IMAGE_TARGET_SEASON || '2025'

function normalizeText(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function nameTokens(name) {
  return normalizeText(name).split(' ').filter(Boolean)
}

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

async function searchWikipediaTitles(query, limit = 10) {
  const searchUrl = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
    query
  )}&srlimit=${limit}&format=json&origin=*`

  const data = await fetchJson(searchUrl)
  return (data?.query?.search || []).map((row) => row.title).filter(Boolean)
}

async function searchWikipediaByQuery(query) {
  const url = `https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(
    query
  )}&gsrlimit=1&prop=pageimages|extracts&piprop=thumbnail&pithumbsize=800&exintro=1&explaintext=1&format=json&origin=*`

  const data = await fetchJson(url)
  const pages = Object.values(data?.query?.pages || {})
  const first = pages[0]
  if (!first) return null

  return {
    title: first.title || null,
    image: first.thumbnail?.source || null,
    extract: first.extract || ''
  }
}

async function searchCommonsImage(query) {
  const url = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(
    query
  )}&gsrnamespace=6&gsrlimit=1&prop=imageinfo&iiprop=url&format=json&origin=*`

  const data = await fetchJson(url)
  const pages = Object.values(data?.query?.pages || {})
  const first = pages[0]
  const imageUrl = first?.imageinfo?.[0]?.url || null

  return imageUrl
}

async function getWikidataImageByName(name) {
  const searchUrl = `https://www.wikidata.org/w/api.php?action=wbsearchentities&search=${encodeURIComponent(
    `${name} cricketer`
  )}&language=en&limit=8&format=json&origin=*`

  const searchData = await fetchJson(searchUrl)
  const results = searchData?.search || []
  if (!results.length) return null

  const normalizedName = normalizeText(name)
  const exact =
    results.find((item) => normalizeText(item.label) === normalizedName) ||
    results.find((item) => normalizeText(item.label).includes(normalizedName)) ||
    results[0]

  if (!exact?.id) return null

  const entityUrl = `https://www.wikidata.org/wiki/Special:EntityData/${exact.id}.json`
  const entityData = await fetchJson(entityUrl)
  const entity = entityData?.entities?.[exact.id]
  const imageClaim = entity?.claims?.P18?.[0]?.mainsnak?.datavalue?.value
  if (!imageClaim) return null

  const fileName = encodeURIComponent(imageClaim)
  return `https://commons.wikimedia.org/wiki/Special:FilePath/${fileName}?width=800`
}

function scoreCandidate(name, title, summary) {
  const normalizedName = normalizeText(name)
  const normalizedTitle = normalizeText(title)
  const description = String(summary?.description || '')
  const extract = String(summary?.extract || '')
  const normalizedInfo = normalizeText(`${description} ${extract}`)
  const tokens = nameTokens(name)

  let score = 0

  if (normalizedTitle === normalizedName) score += 120
  if (normalizedTitle.includes(normalizedName)) score += 60

  const matchedTokens = tokens.filter((token) => normalizedTitle.includes(token)).length
  score += matchedTokens * 10

  if (normalizedInfo.includes('cricketer')) score += 25
  if (normalizedInfo.includes('ipl')) score += 10
  if (summary?.thumbnail?.source) score += 30

  return score
}

async function resolveImage(name) {
  const searchQuery = `cricket player ${name} in IPL ${TARGET_SEASON}`

  try {
    // Strategy 1: find best-matching Wikipedia page using the requested query phrase.
    const candidateTitles = await searchWikipediaTitles(searchQuery, 10)
    let best = null

    for (const title of candidateTitles) {
      try {
        const summary = await getSummary(title)
        const score = scoreCandidate(name, title, summary)
        if (!best || score > best.score) {
          best = { score, summary }
        }
      } catch {
        // Ignore individual candidate failures
      }
    }

    if (best?.summary?.thumbnail?.source) {
      return {
        image: best.summary.thumbnail.source,
        ...inferForeignerFlag(best.summary)
      }
    }

    // Strategy 2: single-query Wikipedia generator fallback.
    const queried = await searchWikipediaByQuery(searchQuery)
    if (queried?.image) {
      return {
        image: queried.image,
        ...inferForeignerFlag({ extract: queried.extract, description: queried.title })
      }
    }

    const commonsImage = await searchCommonsImage(searchQuery)
    if (commonsImage) {
      return {
        image: commonsImage,
        is_foreigner: false,
        country_hint: 'Unknown'
      }
    }

    const directSummary = await getSummary(name)
    if (directSummary?.thumbnail?.source) {
      return {
        image: directSummary.thumbnail.source,
        ...inferForeignerFlag(directSummary)
      }
    }

    const title = await searchBestTitle(name)
    if (!title) {
      const wikidataImage = await getWikidataImageByName(name)
      return {
        image: wikidataImage || fallbackImage,
        is_foreigner: false,
        country_hint: 'Unknown'
      }
    }

    const fallbackSummary = await getSummary(title)
    if (fallbackSummary?.thumbnail?.source) {
      return {
        image: fallbackSummary.thumbnail.source,
        ...inferForeignerFlag(fallbackSummary)
      }
    }

    const wikidataImage = await getWikidataImageByName(name)
    return {
      image: wikidataImage || fallbackImage,
      ...inferForeignerFlag(fallbackSummary)
    }
  } catch (_error) {
    try {
      const wikidataImage = await getWikidataImageByName(name)
      if (wikidataImage) {
        return {
          image: wikidataImage,
          is_foreigner: false,
          country_hint: 'Unknown'
        }
      }
    } catch {
      // Ignore fallback failure
    }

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
    console.log(`Image resolved for ${player.name} using query: cricket player ${player.name} in IPL ${TARGET_SEASON}`)

    await new Promise((resolve) => setTimeout(resolve, 120))
  }

  fs.writeFileSync(outputPath, JSON.stringify(enriched, null, 2))
  console.log(`Saved enriched players JSON to ${outputPath}`)
}

main()
