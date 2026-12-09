import { expect, test } from '@jest/globals'
import { capitalizeAssetName, parseLynxInstruments, splitCsvLine } from '../src'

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
    { type: 'stock', ticker: 'AHH PRA', name: 'Armada Hoffler Propertie', exchange: 'NYSE', isin: 'US04208T2078', source: 'Lynx' },
    { type: 'stock', ticker: 'CBLDQ', name: 'CBL & Asstes PRPTS, 7.375% Dep Shares Cumul Red PFD Stock', exchange: 'VALUE', isin: 'US1248306052', source: 'Lynx' },
    { type: 'stock', ticker: 'MDV', name: 'Modiv Industrial Inc', exchange: 'NYSE', isin: 'US60784B1017', source: 'Lynx' },
  ])
})

test('Capitalize asset names', () => {
  expect(capitalizeAssetName('HEALTHCARE TRUST OF AME-CL A')).toBe('Healthcare Trust of Ame-CL A')
  expect(capitalizeAssetName('MACERICH CO/THE')).toBe('Macerich Co/The')
  expect(capitalizeAssetName('SBA COMMUNICATIONS CORP')).toBe('SBA Communications Corp')
  expect(capitalizeAssetName('PEI 6 7/8 PERP PFD')).toBe('PEI 6 7/8 Perp PFD')
  expect(capitalizeAssetName('MONMOUTH REIT')).toBe('Monmouth REIT')
  expect(capitalizeAssetName('TALLINNA SADAM AS')).toBe('Tallinna Sadam AS')
  expect(capitalizeAssetName('URSTADT BIDDLE - CLASS A')).toBe('Urstadt Biddle - Class A')
  expect(capitalizeAssetName('THE O\'REILLY CO')).toBe('The O\'Reilly Co')
  expect(capitalizeAssetName('NAKED BRAND GROUP LTD')).toBe('Naked Brand Group Ltd')
  expect(capitalizeAssetName('FIRST INDUSTRIAL REALTY TR')).toBe('First Industrial Realty Tr')
  expect(capitalizeAssetName('INDEPENDENCE REALTY TRUST IN')).toBe('Independence Realty Trust In')
  expect(capitalizeAssetName('Nordea Bank Abp')).toBe('Nordea Bank Abp')
  expect(capitalizeAssetName('SPDR S&P 500 ESG ETF')).toBe('SPDR S&P 500 ESG ETF')
})
