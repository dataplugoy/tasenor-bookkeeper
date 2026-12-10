import { AssetInfo, log, parseLynxInstruments } from '@tasenor/common'
import { KnexDatabase } from './DB'

/**
 * Check if the per-company database has the `asset` table (migration 0011).
 */
export async function hasAssetTable(db: KnexDatabase): Promise<boolean> {
  return db.schema.hasTable('asset')
}

/**
 * The source of the names entered by a user. Automatic sources never overwrite these.
 */
export const MANUAL_ASSET_SOURCE = 'manual'

/**
 * Insert or update asset information. The latest information for the same type and ticker wins,
 * except that a name entered manually is kept when the new information comes from an automatic source.
 */
export async function saveAssetInfo(db: KnexDatabase, infos: AssetInfo[]): Promise<number> {
  if (!infos.length || !await hasAssetTable(db)) {
    return 0
  }
  const toRow = (info: AssetInfo) => ({
    type: info.type,
    ticker: info.ticker.substring(0, 64),
    name: info.name.substring(0, 256),
    exchange: info.exchange ? info.exchange.substring(0, 32) : null,
    isin: info.isin ? info.isin.substring(0, 32) : null,
    source: info.source ? info.source.substring(0, 32) : null,
    updated: new Date()
  })
  // The same ticker twice in one statement is an error in PostgreSQL: the last one wins.
  const unique: Record<string, ReturnType<typeof toRow>> = {}
  for (const info of infos) {
    unique[`${info.type}:${info.ticker}`] = toRow(info)
  }
  const rows = Object.values(unique)
  const manual = rows.filter(r => r.source === MANUAL_ASSET_SOURCE)
  const automatic = rows.filter(r => r.source !== MANUAL_ASSET_SOURCE)
  if (manual.length) {
    await db('asset').insert(manual).onConflict(['type', 'ticker']).merge(['name', 'exchange', 'isin', 'source', 'updated'])
  }
  if (automatic.length) {
    await db('asset').insert(automatic).onConflict(['type', 'ticker']).merge(['name', 'exchange', 'isin', 'source', 'updated'])
      .whereRaw('asset.source IS DISTINCT FROM ?', [MANUAL_ASSET_SOURCE])
  }
  return rows.length
}

/**
 * Get all asset information stored for the company.
 */
export async function getAssetInfo(db: KnexDatabase): Promise<AssetInfo[]> {
  if (!await hasAssetTable(db)) {
    return []
  }
  return db('asset').select('type', 'ticker', 'name', 'exchange', 'isin', 'source').orderBy(['type', 'ticker'])
}

/**
 * Remove the stored information of an asset. Returns true if it existed.
 */
export async function deleteAssetInfo(db: KnexDatabase, type: string, ticker: string): Promise<boolean> {
  if (!await hasAssetTable(db)) {
    return false
  }
  return (await db('asset').where({ type, ticker }).delete()) > 0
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
