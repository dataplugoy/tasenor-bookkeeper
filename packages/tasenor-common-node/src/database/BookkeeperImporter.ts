import glob from 'fast-glob'
import path from 'path'
import fs from 'fs'
import { system } from '..'
import { log, BookkeeperConfig, DirectoryPath, Hostname, ProcessedTsvFileData, TarFilePath, TextFilePath, TsvFilePath, error, FilePath, JsonFilePath, Value, ID, ProcessModelDetailedData, ProcessFileModelData, ProcessStepModelData, DatabaseName } from '@tasenor/common'
import { DB, KnexDatabase } from './DB'
import { hasAssetTable, saveAssetInfo, updateAssetInfoFromImports } from './Assets'

/**
 * Implementation of the database backup file reading.
 */
export class BookkeeperImporter {

  VERSION: number | null = null

  // Mapping from document numbers to database ID resulting from import.
  documentIdMap: Record<number, ID>

  // Mapping from period IDs and document numbers to database ID, since numbers repeat in each period.
  documentIdMapByPeriod: Record<number, Record<number, ID>> = {}

  // Date ranges of the imported periods.
  periodRanges: { id: ID, start: string, end: string }[] = []

  /**
   * Read in a TSV-file and construct list of objects.
   * @param file Path to the TSV-file.
   * @returns List of objects using texts in header line as keys.
   */
  async readTsv(file: TsvFilePath): Promise<ProcessedTsvFileData> {
    log(`Reading ${file}.`)
    const content = fs.readFileSync(file).toString('utf-8').trim()
    const lines = content.split('\n').map(s => s.split('\t'))
    const headers = lines[0]
    headers[0] = headers[0].replace(/^#\s+/, '')
    const objects: Record<string, string>[] = []
    for (let i = 1; i < lines.length; i++) {
      const obj = {}
      for (let j = 0; j < headers.length; j++) {
        obj[headers[j]] = lines[i][j] || ''
      }
      objects.push(obj)
    }
    return objects
  }

  /**
   * Read in a JSON-file and construct saved value.
   * @param file Path to the JSON-file.
   * @returns Saved value.
   */
  async readJson<T = Value>(file: TsvFilePath): Promise<T> {
    log(`Reading ${file}.`)
    const content = fs.readFileSync(file).toString('utf-8')
    return JSON.parse(content) as T
  }

  /**
   * Read the version number from the file.
   * @param file Path to the version file.
   */
  setVersion(file: TextFilePath): void {
    this.VERSION = JSON.parse(fs.readFileSync(file).toString('utf-8'))
    log(`Found file format version ${this.VERSION}.`)
  }

  /**
   * Read the account information from the tsv file.
   * @param file A tsv file to read.
   */
  async readAccountTsv(file: TsvFilePath): Promise<Record<string, unknown>[]> {
    const match = /([a-z][a-z])-([A-Z][A-Z][A-Z])\.tsv$/.exec(file)
    if (!match) {
      throw new Error(`File name ${file} has not correct format.`)
    }
    const entries: Record<string, unknown>[] = []
    const [, language, currency] = match
    const accounts = await this.readTsv(file)
    let headings: Record<string, unknown>[] = []
    for (const account of accounts) {

      if (account.text !== '') {
        const code = (!account.code
          ? null
          : (
              // Allow numeric VAT as well.
              /^\d+(\.\d+)$/.test(account.code) ? account.code : account.code.replace(/^_+/, '')
            ))
        let data: Record<string, unknown>
        try {
          data = account.data === undefined || account.data === '' ? {} : JSON.parse(account.data)
        } catch (err) {
          throw new Error(`Parsing account data failed: ${account.data}.`)
        }
        if (code !== null) {
          data.code = code
        }

        // Version 1.
        if (this.VERSION === 1) {
          const flags = new Set(account.flags ? account.flags.split(' ') : [])
          if (flags.has('FAVOURITE')) {
            data.favourite = true
          }
        }

        const entry = {
          language,
          currency,
          number: account['number / title'],
          name: account.text,
          type: account.type,
          data
        }
        if (headings.length) {
          for (const heading of headings) {
            heading.number = entry.number
            entries.push(heading)
          }
          headings = []
        }
        entries.push(entry)
      } else {
        const spaces = /^(_*)/.exec(account['number / title'])
        const entry = {
          text: account['number / title'].replace(/^_+/, ''),
          number: null,
          level: spaces ? spaces[1].length : 0
        }
        headings.push(entry)
      }
    }
    return entries
  }

  /**
   * Read the account information in to the database.
   * @param db Database connection.
   * @param files A list of files to read.
   */
  async setAccounts(db: KnexDatabase, files: TsvFilePath[]): Promise<void> {
    let count = 0
    for (const file of files) {
      const accounts = await this.readAccountTsv(file)
      for (const entry of accounts) {
        if (entry.text) {
          await db('heading').insert(entry).catch(err => {
            error(`Failed to insert a heading ${JSON.stringify(entry)}`)
            throw err
          })
        } else {
          await db('account').insert(entry).catch(err => {
            error(`Failed to insert an account ${JSON.stringify(entry)}`)
            throw err
          })
        }
        count++
      }
    }
    log(`Inserted ${count} rows to the database.`)
  }

  /**
   * Read the period information in to the database.
   * @param db Database connection.
   * @param file Path to the period file.
   */
  async setPeriods(db, file: TsvFilePath): Promise<void> {
    log(`Reading period file ${file}.`)
    let count = 0
    const periods = await this.readTsv(file)
    for (const period of periods) {
      const entry = {
        start_date: period.start,
        end_date: period.end,
        locked: period.flags === 'LOCKED'
      }
      await db('period').insert(entry)
      count++
    }
    log(`Inserted ${count} rows to the database.`)
  }

  /**
   * Read and store all documents and entries found from the TSV-file.
   * @param db Database connection.
   * @param file Path to the transaction file.
   * @param conf Database configuration.
   */
  async setEntries(db: KnexDatabase, file: TsvFilePath, conf: BookkeeperConfig): Promise<void> {
    log(`Reading entry file ${file}.`)
    let count = 0
    const periods = await db('period').select('id', 'start_date', 'end_date').orderBy('start_date')
    this.periodRanges = periods.map(p => ({ id: p.id, start: this.dateStr(p.start_date), end: this.dateStr(p.end_date) }))
    const periodMap = {}
    const accounts = await db('account').select('id', 'number').where({ language: conf.language })
    const accountMap = accounts.reduce((prev, cur) => ({ [cur.number]: cur.id, ...prev }), {})

    let n = 1
    for (const period of periods) {
      periodMap[n++] = period.id
    }
    const data = await this.readTsv(file)
    let periodId, docId, rowNumber
    for (const line of data) {
      // Period line.
      const check = /^Period (\d+)/.exec(line.number)
      if (check) {
        periodId = periodMap[parseInt(check[1])]
        if (!periodId) {
          throw Error(`Inconsistent periods. Cannot find period number ${n}.`)
        }
        continue
      }
      // Document line.
      if (line.number !== '') {
        const entry = {
          period_id: periodId,
          number: parseInt(line.number),
          date: line['date / account']
        }
        docId = (await db('document').insert(entry).returning('id'))[0].id
        this.documentIdMap[entry.number] = docId
        this.documentIdMapByPeriod[periodId] = this.documentIdMapByPeriod[periodId] || {}
        this.documentIdMapByPeriod[periodId][entry.number] = docId
        count++
        rowNumber = 1
        continue
      }
      // Entry line.
      if (!accountMap[line['date / account']]) {
        throw Error(`Inconsistent accounts. Cannot account find number ${line['date / account']}.`)
      }
      const amount = parseFloat(line.amount)
      const data: Record<string, unknown> = {}

      // Version 1.
      if (this.VERSION === 1) {
        const flags = new Set(line.flags.split(' '))
        if (flags.has('VAT_IGNORE') || flags.has('VAT_RECONCILED')) {
          if (flags.has('VAT_IGNORE')) {
            data.VAT = { ignore: true }
          }
          if (flags.has('VAT_RECONCILED')) {
            data.VAT = { ...(data.VAT || {}), reconciled: true }
          }
        }
      // Version 2.
      } else if ((this.VERSION || 0) >= 2) {
        Object.assign(data, JSON.parse(line.data))
      }

      const entry = {
        document_id: docId,
        account_id: accountMap[line['date / account']],
        debit: !(amount < 0),
        amount: Math.abs(amount),
        description: line.text,
        row_number: rowNumber,
        data
      }
      rowNumber++
      await db('entry').insert(entry).catch(err => {
        error(`Failed to insert an entry ${JSON.stringify(entry)}`)
        throw err
      })
      count++
    }
    log(`Inserted ${count} rows to the database.`)
  }

  /**
   * Set the configuration for database.
   * @param db Database connection.
   * @param name Name of the database to update.
   * @param conf Database configuration.
   */
  async setConfig(db: KnexDatabase, config: BookkeeperConfig): Promise<void> {
    log('Saving configuration.')
    // Transform deep structures to dot-names.
    const transform = (config: object, prefix = ''): object => {
      const ret = {}
      Object.keys(config).forEach(k => {
        if (config[k] !== null && typeof config[k] === 'object' && config[k].length === undefined) {
          Object.assign(ret, transform(config[k], `${prefix}${k}.`))
        } else {
          ret[`${prefix}${k}`] = config[k]
        }
      })
      return ret
    }
    // Save all.
    for (const [k, v] of Object.entries(transform(config))) {
      await db('settings').insert({ name: k, value: JSON.stringify(v) })
    }
  }

  /**
   * Read in tag data and files from the backup.
   * @param db Database connection.
   * @param file Path to the tag file. Also its directory is assumed where images can be found.
   */
  async setTags(db: KnexDatabase, file: TsvFilePath): Promise<void> {
    log(`Reading tag file ${file}.`)
    const picPath = path.dirname(file)
    let count = 0
    const tags = await this.readTsv(file)
    for (const tag of tags) {
      // Picture paths and the files come from the backup, so do not let them point outside of it, also via symlinks.
      const picFile = path.resolve(picPath, tag.picture)
      const realDir = fs.realpathSync(picPath) + path.sep
      if (!picFile.startsWith(path.resolve(picPath) + path.sep) || !fs.realpathSync(picFile).startsWith(realDir)) {
        throw new Error(`Invalid picture path ${JSON.stringify(tag.picture)} for tag ${tag.tag}.`)
      }
      const pic = fs.readFileSync(picFile)
      const entry = {
        tag: tag.tag,
        name: tag.name,
        mime: tag.mime,
        picture: pic,
        type: tag.type,
        order: tag.order
      }
      await db('tags').insert(entry)
      count++
    }
    log(`Inserted ${count} rows to the database.`)
  }

  /**
   * Read in importers.
   * @param db Database connection.
   * @param file Path to the importers file.
   */
  async setImporters(db: KnexDatabase, configPath: JsonFilePath, importPaths: JsonFilePath[]): Promise<void> {
    const config = await this.readJson(configPath)
    const name = path.basename(path.dirname(configPath))
    const importer = await db('importers').insert({ name, config }).returning('id')
    const importerId = importer[0].id
    for (const importPath of importPaths) {
      const process: Partial<ProcessModelDetailedData> = await this.readJson(importPath)

      const files: ProcessFileModelData[] = process.files || []
      const steps: ProcessStepModelData[] = process.steps || []
      const segmentData = process.segments || {}

      delete process.files
      delete process.steps
      delete process.segments

      process.ownerId = importerId

      const inserted = await db('processes').insert(process).returning('id')
      const processId = inserted[0].id

      for (const file of files) {
        await db('process_files').insert({ processId, ...file })
      }

      for (const step of steps) {
        await db('process_steps').insert({ processId, ...step })
      }

      if (segmentData) {
        for (const segmentId of Object.keys(segmentData)) {
          // Newer backups have the document date, older ones only the number.
          const doc = segmentData[segmentId]
          const documentId = typeof doc === 'object'
            ? this.documentId(doc.number, doc.date)
            : this.documentId(doc, process.config?.firstDate as string | undefined)
          await db('segment_document').insert({
            segment_id: segmentId,
            process_id: processId,
            importer_id: importerId,
            document_id: documentId
          })
        }
      }
    }
  }

  /**
   * Ensure that an extracted backup has no symbolic links, which could point to files outside of the backup.
   * @param dir Directory to check recursively.
   */
  checkNoLinks(dir: string): void {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const entryPath = path.join(dir, entry.name)
      if (entry.isSymbolicLink()) {
        throw new Error(`Backup contains a symbolic link ${entry.name}, which is not allowed.`)
      }
      if (entry.isDirectory()) {
        this.checkNoLinks(entryPath)
      }
    }
  }

  /**
   * Convert a date from the database to YYYY-MM-DD string.
   */
  dateStr(date: string | Date): string {
    return date instanceof Date ? date.toISOString().substring(0, 10) : `${date}`.substring(0, 10)
  }

  /**
   * Find the database ID of an imported document.
   * @param number Document number.
   * @param date A date within the period of the document, if known.
   */
  documentId(number: number, date: string | undefined = undefined): ID | undefined {
    if (date) {
      const day = this.dateStr(date)
      const period = this.periodRanges.find(p => p.start <= day && day <= p.end)
      const ids = period ? this.documentIdMapByPeriod[period.id as number] : undefined
      if (ids && ids[number] !== undefined) {
        return ids[number]
      }
    }
    return this.documentIdMap[number]
  }

  /**
   * Remove all data from all tables.
   * @param db Database connection.
   */
  async clearEverything(db: KnexDatabase): Promise<void> {
    this.documentIdMap = {}
    this.documentIdMapByPeriod = {}
    this.periodRanges = []

    log('Deleting all existing data.')
    await db('entry').del()
    await db('document').del()
    await db('account').del()
    await db('heading').del()
    await db('period').del()
    await db('tags').del()
    await db('settings').del()
    if ((this.VERSION || 0) >= 3) {
      await db('importers').del()
      await db('process_files').del()
      await db('process_steps').del()
      await db('processes').del()
      await db('segment_document').del()
      if (await hasAssetTable(db)) {
        await db('asset').del()
      }
    }
  }

  /**
   * Clear the given database and restore everything from the directory.
   * @param masterDb Master DB connection.
   * @param dbName Name of the database to use.
   * @param out The directory containing unpacked backup.
   * @param hostOverride If set, use this hostname instead of the one in database, when connecting to target DB.
   */
  async restore(masterDb: KnexDatabase, dbName: string, out: DirectoryPath, hostOverride: Hostname | null = null): Promise<void> {
    const userDb = await DB.get(masterDb, dbName as DatabaseName, hostOverride)
    return this.restoreUser(userDb, out)
  }

  async restoreUser(userDb: KnexDatabase, out: DirectoryPath): Promise<void> {

    this.setVersion(path.join(out, 'VERSION') as FilePath)
    const conf = JSON.parse(fs.readFileSync(path.join(out, 'settings.json')).toString('utf-8'))
    if (!conf.language) {
      throw new Error('Configuration does not have language.')
    }
    await this.clearEverything(userDb)
    await this.setConfig(userDb, conf)
    const files = glob.sync(path.join(out, 'accounts', '*.tsv'))
    await this.setAccounts(userDb, files as FilePath[])
    const periodsPath = path.join(out, 'periods.tsv') as FilePath
    await this.setPeriods(userDb, periodsPath)
    const entriesPath = path.join(out, 'entries.tsv') as FilePath
    await this.setEntries(userDb, entriesPath, conf)
    const tagsPath = path.join(out, 'tags.tsv') as FilePath
    await this.setTags(userDb, tagsPath)
    if ((this.VERSION || 0) >= 3) {
      const configPaths = glob.sync(path.join(out, 'importers', '*', 'config.json')) as FilePath[]
      for (const configPath of configPaths) {
        const importerName = path.basename(path.dirname(configPath))
        const imporPaths = glob.sync(path.join(out, 'importers', importerName, '[0-9][0-9][0-9][0-9]-*.json'))
        await this.setImporters(userDb, configPath, imporPaths as JsonFilePath[])
      }
      await this.setAssets(userDb, path.join(out, 'assets.tsv') as TsvFilePath)
    }
  }

  /**
   * Read in asset names, or collect them from the restored import files for older backups.
   * @param db Database connection.
   * @param file Path to the asset file.
   */
  async setAssets(db: KnexDatabase, file: TsvFilePath): Promise<void> {
    if (!await hasAssetTable(db)) {
      return
    }
    if (!fs.existsSync(file)) {
      await updateAssetInfoFromImports(db)
      return
    }
    const assets = (await this.readTsv(file))
      .filter(a => (a.type === 'stock' || a.type === 'crypto') && a.ticker && a.name)
      .map(a => ({
        type: a.type as 'stock' | 'crypto',
        ticker: a.ticker,
        name: a.name,
        exchange: a.exchange || null,
        isin: a.isin || null,
        source: a.source || null
      }))
    const count = await saveAssetInfo(db, assets)
    log(`Inserted ${count} assets to the database.`)
  }

  /**
   * Clear the given database and restore everything from the directory.
   * @param masterDb Master DB connection.
   * @param dbName Name of the database to use.
   * @param out The directory containing unpacked backup.
   * @param hostOverride If set, use this hostname instead of the one in database, when connecting to target DB.
   */
  async run(masterDb: KnexDatabase, dbName: string, tarPath: TarFilePath, out: DirectoryPath, hostOverride: Hostname | null = null) {
    tarPath = path.resolve(tarPath) as FilePath
    if (!fs.existsSync(tarPath)) {
      throw new Error(`Backup ${tarPath} does not exist.`)
    }
    await system(`cd "${out}" && tar xf "${tarPath}"`)
    this.checkNoLinks(out)
    await this.restore(masterDb, dbName, out, hostOverride)
    await system(`rm -fr "${out}"`)
  }
}
