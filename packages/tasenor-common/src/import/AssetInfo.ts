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
    const name = values.Description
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
