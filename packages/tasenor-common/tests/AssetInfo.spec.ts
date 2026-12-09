import { expect, test } from '@jest/globals'
import { parseLynxInstruments, splitCsvLine } from '../src'

test('Split CSV line with quotes', () => {
  expect(splitCsvLine('a,"b, c",d')).toEqual(['a', 'b, c', 'd'])
  expect(splitCsvLine('a,"say ""hi""",')).toEqual(['a', 'say "hi"', ''])
})

test('Parse Lynx instrument information', () => {
  const text = '\uFEFFStatement,Header,Field Name,Field Value\n' +
    'Trades,Data,Order,Stocks,USD,AHH PRA,2021-01-04\n' +
    'Financial Instrument Information,Header,Asset Category,Symbol,Description,Conid,Security ID,Listing Exch,Multiplier,Type,Code\r\n' +
    'Financial Instrument Information,Data,Stocks,AHH PRA,ARMADA HOFFLER PROPERTIE,371248010,US04208T2078,NYSE,1,PUBLIC,\r\n' +
    'Financial Instrument Information,Data,Stocks,CBLDQ,"CBL & ASSTES PRPTS, 7.375% DEP SHARES CUMUL RED PFD STOCK",32917675,US1248306052,VALUE,1,PUBLIC,\n' +
    'Financial Instrument Information,Header,Asset Category,Symbol,Description,Conid,Security ID,Underlying,Listing Exch,Multiplier,Type,Code\n' +
    'Financial Instrument Information,Data,Stocks,MDV,MODIV INDUSTRIAL INC,543663083,US60784B1017,MDV,NYSE,1,REIT,\n' +
    'Financial Instrument Information,Data,Options,X 1,SOMETHING,1,,X,CBOE,100,,\n'

  expect(parseLynxInstruments(text)).toEqual([
    { type: 'stock', ticker: 'AHH PRA', name: 'ARMADA HOFFLER PROPERTIE', exchange: 'NYSE', isin: 'US04208T2078', source: 'Lynx' },
    { type: 'stock', ticker: 'CBLDQ', name: 'CBL & ASSTES PRPTS, 7.375% DEP SHARES CUMUL RED PFD STOCK', exchange: 'VALUE', isin: 'US1248306052', source: 'Lynx' },
    { type: 'stock', ticker: 'MDV', name: 'MODIV INDUSTRIAL INC', exchange: 'NYSE', isin: 'US60784B1017', source: 'Lynx' },
  ])
})
