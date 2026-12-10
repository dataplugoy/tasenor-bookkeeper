import express, { NextFunction, Request, Response } from 'express'
import { AssetInfo } from '@tasenor/common'
import { MANUAL_ASSET_SOURCE, deleteAssetInfo, getAssetInfo, saveAssetInfo } from '@tasenor/common-node'
import catalog from '../lib/catalog'
import knex from '../lib/knex'

const router = express.Router()

const handle = (fn: (req: Request, res: Response) => Promise<unknown>) => (req: Request, res: Response, next: NextFunction) => {
  fn(req, res).catch(next)
}

const ASSET_TYPES = ['stock', 'crypto']

/**
 * Check one asset information record. Returns an error message or null if it is valid.
 */
function invalid(info: Partial<AssetInfo>): string | null {
  if (!info || typeof info !== 'object') {
    return 'Asset information must be an object.'
  }
  if (!ASSET_TYPES.includes(info.type as string)) {
    return `Asset type must be one of ${ASSET_TYPES.join(', ')}.`
  }
  if (typeof info.ticker !== 'string' || !info.ticker.trim() || info.ticker.length > 64) {
    return 'Asset ticker must be a non-empty string of at most 64 characters.'
  }
  if (typeof info.name !== 'string' || !info.name.trim() || info.name.length > 256) {
    return 'Asset name must be a non-empty string of at most 256 characters.'
  }
  for (const field of ['exchange', 'isin', 'source']) {
    if (info[field] !== undefined && info[field] !== null && (typeof info[field] !== 'string' || info[field].length > 32)) {
      return `Asset ${field} must be a string of at most 32 characters.`
    }
  }
  return null
}

/**
 * List names and identifiers of all assets known for the company.
 */
router.get('/',
  handle(async (req, res) => {
    res.send(await getAssetInfo(await knex.db(res.locals.user, res.locals.db)))
  })
)

/**
 * Find names for the given assets the same way as the asset report does: first from the company's
 * own asset table, then from the global ticker lists. Body is a list of `{ type, ticker }`. The answer
 * maps `type:ticker` to `{ name, source }`, or to null if no name is known. Source is `list` for names
 * from the ticker lists.
 */
router.post('/lookup',
  handle(async (req, res) => {
    const queries = req.body
    if (!(queries instanceof Array) || queries.length > 1000) {
      return res.status(400).send({ message: 'Body must be a list of at most 1000 assets.' })
    }
    const db = await knex.db(res.locals.user, res.locals.db)
    const known: Record<string, { name: string, source: string | null }> = {}
    for (const info of await getAssetInfo(db)) {
      known[`${info.type}:${info.ticker}`] = { name: info.name, source: info.source || null }
    }
    const result: Record<string, { name: string, source: string | null } | null> = {}
    for (const query of queries) {
      if (!query || !ASSET_TYPES.includes(query.type) || typeof query.ticker !== 'string' || !query.ticker) {
        continue
      }
      const key = `${query.type}:${query.ticker}`
      if (known[key]) {
        result[key] = known[key]
        continue
      }
      const tickers = await catalog.queryBackend<{ name: string }[]>('ticker', key)
      result[key] = tickers && tickers instanceof Array && tickers.length ? { name: tickers[0].name, source: 'list' } : null
    }
    res.send(result)
  })
)

/**
 * Save asset information from an automatic source, like an import service. Body is a list of
 * asset information records with `source` set. Names entered manually are kept as they are.
 */
router.post('/',
  handle(async (req, res) => {
    const infos = req.body
    if (!(infos instanceof Array)) {
      return res.status(400).send({ message: 'Body must be a list of asset information.' })
    }
    for (const info of infos) {
      const error = invalid(info) || (!info.source ? 'Asset source is required.' : null)
      if (error) {
        return res.status(400).send({ message: error })
      }
    }
    const count = await saveAssetInfo(await knex.db(res.locals.user, res.locals.db), infos.map(info => ({
      ...info,
      ticker: info.ticker.trim(),
      name: info.name.trim()
    })))
    res.send({ count })
  })
)

/**
 * Set the name of an asset manually. Body is `{ name, exchange?, isin? }`.
 */
router.put('/:type/:ticker',
  handle(async (req, res) => {
    const info: AssetInfo = {
      type: req.params.type as AssetInfo['type'],
      ticker: req.params.ticker,
      name: typeof req.body.name === 'string' ? req.body.name.trim() : req.body.name,
      exchange: req.body.exchange || null,
      isin: req.body.isin || null,
      source: MANUAL_ASSET_SOURCE
    }
    const error = invalid(info)
    if (error) {
      return res.status(400).send({ message: error })
    }
    await saveAssetInfo(await knex.db(res.locals.user, res.locals.db), [info])
    res.send(info)
  })
)

/**
 * Remove the stored information of an asset. Removing an asset not stored is not an error.
 */
router.delete('/:type/:ticker',
  handle(async (req, res) => {
    await deleteAssetInfo(await knex.db(res.locals.user, res.locals.db), req.params.type, req.params.ticker)
    res.sendStatus(204)
  })
)

export default router
