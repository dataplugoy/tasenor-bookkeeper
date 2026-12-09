import { AssetInfo, log, parseLynxInstruments } from '@tasenor/common'
import { KnexDatabase } from './DB'

/**
 * Check if the per-company database has the `asset` table (migration 0011).
 */
export async function hasAssetTable(db: KnexDatabase): Promise<boolean> {
  return db.schema.hasTable('asset')
}

/**
 * Insert or update asset information. The latest information for the same type and ticker wins.
 */
export async function saveAssetInfo(db: KnexDatabase, infos: AssetInfo[]): Promise<number> {
  if (!infos.length || !await hasAssetTable(db)) {
    return 0
  }
  const rows = infos.map(info => ({
    type: info.type,
    ticker: info.ticker.substring(0, 64),
    name: info.name.substring(0, 256),
    exchange: info.exchange ? info.exchange.substring(0, 32) : null,
    isin: info.isin ? info.isin.substring(0, 32) : null,
    source: info.source ? info.source.substring(0, 32) : null,
    updated: new Date()
  }))
  await db('asset').insert(rows).onConflict(['type', 'ticker']).merge(['name', 'exchange', 'isin', 'source', 'updated'])
  return rows.length
}

/**
 * Get all known asset names as a mapping from `type:ticker` to the name.
 */
export async function getAssetNames(db: KnexDatabase): Promise<Record<string, string>> {
  if (!await hasAssetTable(db)) {
    return {}
  }
  const names: Record<string, string> = {}
  for (const row of await db('asset').select('type', 'ticker', 'name')) {
    names[`${row.type}:${row.ticker}`] = row.name
  }
  return names
}

/**
 * Scan uploaded import files and collect asset information found from them.
 */
export async function collectAssetInfoFromImports(db: KnexDatabase): Promise<AssetInfo[]> {
  const found: Record<string, AssetInfo> = {}
  const files = await db('process_files').select('id', 'encoding', 'data').orderBy('id')
  for (const file of files) {
    if (!file.data) continue
    const text = file.encoding === 'base64' ? Buffer.from(file.data, 'base64').toString('utf-8') : file.data
    if (!text.includes('Financial Instrument Information,')) continue
    for (const info of parseLynxInstruments(text)) {
      found[`${info.type}:${info.ticker}`] = info
    }
  }
  return Object.values(found)
}

/**
 * Fill in asset information from all uploaded import files.
 */
export async function updateAssetInfoFromImports(db: KnexDatabase): Promise<number> {
  const count = await saveAssetInfo(db, await collectAssetInfoFromImports(db))
  if (count) {
    log(`Collected names for ${count} assets from uploaded import files.`)
  }
  return count
}
