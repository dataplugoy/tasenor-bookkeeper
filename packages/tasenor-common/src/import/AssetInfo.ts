/**
 * Descriptive information of a tradeable asset, stored per company in the `asset` table.
 *
 * Importers find this from their source files (for example the Lynx/IB instrument section),
 * so that reports can show a name for a ticker without a global ticker list knowing it.
 */
export interface AssetInfo {
  type: 'stock' | 'crypto'
  ticker: string
  name: string
  exchange?: string | null
  isin?: string | null
  source?: string | null
}

// Words kept in upper case when capitalizing names.
const UPPERCASE_WORDS = new Set([
  'ADR', 'ASA', 'BDC', 'ESG', 'ETF', 'ETN', 'LLC', 'OYJ', 'PLC', 'REIT', 'SPDR', 'USA'
])
// Short words that are capitalized normally. Other words of at most three letters are taken as abbreviations.
const SHORT_WORDS = new Set([
  'AIR', 'ALL', 'AME', 'AND', 'ART', 'BAY', 'BIG', 'BIO', 'CAP', 'CAR', 'CO', 'DEP', 'FOR', 'GAS', 'HUB', 'IN',
  'INC', 'LAB', 'LTD', 'MED', 'NEW', 'OF', 'OIL', 'ONE', 'PAY', 'RED', 'SUN', 'THE', 'TOP', 'TR', 'TWO', 'WAY'
])
// Words written in lower case unless they start the name.
const LOWERCASE_WORDS = new Set(['AND', 'FOR', 'OF', 'THE'])

/**
 * Convert a name written all in upper case, like `HEALTHCARE TRUST OF AME-CL A`, to a capitalized form
 * `Healthcare Trust of Ame-CL A`. Names having any lower case letters are returned as they are.
 *
 * Kept as they are: known acronyms, abbreviations of at most three letters (CBL, SBA) or without vowels (PFD),
 * single letters and words with digits.
 */
export function capitalizeAssetName(name: string): string {
  if (/[a-z]/.test(name) || !/[A-Z]/.test(name)) {
    return name
  }
  const part = (word: string, first: boolean): string => {
    if (!/^[A-Z][A-Z']*$/.test(word) || word.length === 1 || UPPERCASE_WORDS.has(word)) {
      return word
    }
    if (!SHORT_WORDS.has(word) && (!/[AEIOUY]/.test(word) || word.length <= 3)) {
      return word
    }
    if (!first && LOWERCASE_WORDS.has(word)) {
      return word.toLowerCase()
    }
    return word[0] + word.substring(1).toLowerCase().replace(/'([a-z])/g, (m, c) => `'${c.toUpperCase()}`)
  }
  let first = true
  return name.trim().replace(/\s+/g, ' ').split(' ').map(word => {
    // Handle compounds like `AME-CL` and `CO/THE` part by part.
    const pieces = word.split(/([-/])/)
    const result = pieces.map((p, i) => (p === '-' || p === '/') ? p : part(p, first || pieces[i - 1] === '/')).join('')
    first = false
    return result
  }).join(' ')
}

/**
 * Split one comma separated line honouring double quotes.
 */
export function splitCsvLine(line: string): string[] {
  const result: string[] = []
  let current = ''
  let quoted = false
  for (let i = 0; i < line.length; i++) {
    const c = line[i]
    if (quoted) {
      if (c === '"') {
        if (line[i + 1] === '"') {
          current += '"'
          i++
        } else {
          quoted = false
        }
      } else {
        current += c
      }
    } else if (c === '"') {
      quoted = true
    } else if (c === ',') {
      result.push(current)
      current = ''
    } else {
      current += c
    }
  }
  result.push(current)
  return result
}

/**
 * Collect instrument names from a Lynx (Interactive Brokers) activity statement CSV.
 *
 * The `Financial Instrument Information` section has its own header rows that vary by asset category,
 * so the columns are looked up by their header names.
 */
export function parseLynxInstruments(text: string): AssetInfo[] {
  const found: Record<string, AssetInfo> = {}
  let headers: string[] = []
  for (const raw of text.replace(/^\uFEFF/, '').split('\n')) {
    if (!raw.startsWith('Financial Instrument Information,')) {
      continue
    }
    const columns = splitCsvLine(raw.replace(/\r$/, ''))
    if (columns[1] === 'Header') {
      headers = columns
      continue
    }
    if (columns[1] !== 'Data' || !headers.length) {
      continue
    }
    const values: Record<string, string> = {}
    headers.forEach((h, i) => { values[h] = (columns[i] || '').trim() })
    const category = values['Asset Category']
    const type = category === 'Stocks' ? 'stock' : (category === 'Crypto' ? 'crypto' : null)
    const ticker = values.Symbol
    const name = capitalizeAssetName(values.Description || '')
    if (!type || !ticker || !name) {
      continue
    }
    found[`${type}:${ticker}`] = {
      type,
      ticker,
      name,
      exchange: values['Listing Exch'] || null,
      isin: values['Security ID'] || null,
      source: 'Lynx'
    }
  }
  return Object.values(found)
}
