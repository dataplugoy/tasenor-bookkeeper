const { updateAssetInfoFromImports } = require('@tasenor/common-node')

/**
 * Names and identifiers of tradeable assets, per company.
 *
 * Importers fill this from their source files, and reports use it before the global ticker lists of
 * the TickerData plugin. Already uploaded Lynx statements are scanned here once, so that the assets
 * imported before this table existed get their names too.
 */
exports.up = async function(knex) {
  await knex.schema.createTable('asset', function (table) {
    table.increments('id')
    table.string('type', 16).notNullable()
    table.string('ticker', 64).notNullable()
    table.string('name', 256).notNullable()
    table.string('exchange', 32)
    table.string('isin', 32)
    // Where the name came from, e.g. "Lynx" or "manual".
    table.string('source', 32)
    table.timestamp('updated').notNullable().defaultTo(knex.fn.now())

    table.unique(['type', 'ticker'])
  })

  // Backfill from already uploaded import files.
  await updateAssetInfoFromImports(knex)
}

exports.down = async function(knex) {
  await knex.schema.dropTable('asset')
}
