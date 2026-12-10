import { observer } from 'mobx-react'
import { AdditionalTransferInfo, Asset, Currency, StockBookkeeping, StockChangeData, StockChangeDelta, StockValueData, haveCursor, isStockChangeDelta, isStockChangeFixed, strRound, num } from '@tasenor/common'
import { Money } from '@tasenor/common-ui'
import { Box, TableCell, TableRow } from '@mui/material'
import React, { Fragment } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import Settings from '../Stores/Settings'
import EntryModel from '../Models/EntryModel'
import TextEdit from './TextEdit'
import { runInAction } from 'mobx'

/**
 * View the stock situation and changes for the given transaction.
 */
export type TransactionStockProps = {
  settings: Settings
  stock: StockBookkeeping
  tx: EntryModel
  index: number
}

// TODO: Currently there is only stock changes that are editable, but this concept should be expanded further to allow editing any value.
export const TransactionStock = observer((props: TransactionStockProps): JSX.Element => {

  const { stock, settings, tx, index } = props
  const currency = settings.get('currency') as Currency
  const { t } = useTranslation()
  const cursor = haveCursor()

  if (!tx.data || !tx.data.stock) {
    return <></>
  }
  const info: AdditionalTransferInfo = tx.data
  const changedAssets = stock.changedAssets(tx.data as StockChangeData)

  const totals: Partial<Record<Asset, number>> = changedAssets.reduce((prev, cur) => ({ ...prev, [cur]: stock.total(cur) }), {})
  const values: Partial<Record<Asset, number>> = changedAssets.reduce((prev, cur) => ({ ...prev, [cur]: stock.value(cur) }), {})

  const ret: JSX.Element[] = []
  let title: string | undefined
  if (tx.open && isStockChangeDelta(info)) {
    ret.push(<EmptyStockChange key={'start'}/>)
    let lineNo = tx.document.entries.length
    Object.entries(info.stock.change).forEach((c) => {
      const [name, { value, amount }] = c as [Asset, StockValueData]
      ret.push(<TransactionStockChange
        key={`change-${name}`}
        asset={name}
        value={value}
        amount={amount}
        currency={currency}
        tx={tx}
        selectedColumn={cursor.index === index && cursor.row === lineNo ? cursor.column : null}
      />)
      lineNo++
    })
    ret.push(<EmptyStockChange key={'end'}/>)
  }

  if (isStockChangeFixed(info)) {
    title = t('Initial values for assets:')
  }
  ret.push(<TransactionStockTotal key={tx.id + '-stock'} title={title} totals={totals} values={values} currency={currency}/>)

  return <>{ret}</>
})

export interface TransactionStockTotalProps {
  values: Partial<Record<Asset, number>>
  totals: Partial<Record<Asset, number>>
  currency: Currency
  title?: string
}

export const TransactionStockTotal = observer((props: TransactionStockTotalProps): JSX.Element => {
  const { totals, values, currency, title } = props

  return (
    <TableRow>
      <TableCell variant="footer"/>
      <TableCell variant="footer" />
      <TableCell variant="footer"/>
      <TableCell colSpan={4} variant="footer">
        {title && <Box>{title}</Box>}
        <Trans>abbrev-Total</Trans>&nbsp;
        {
          Object.entries(totals).map(([asset, amount]) =>
            <Fragment key={asset}>
              {strRound(amount as number)} x {asset}
              {' '}
              {amount ? <>(<Money currency={currency} cents={values[asset] / (amount as number)}/>&nbsp;/&nbsp;{asset})</> : ''}
              &nbsp;&nbsp;
            </Fragment>
          )
        }
      </TableCell>
    </TableRow>
  )
})

export interface TransactionStockChangeProps {
  asset: Asset
  value: number
  amount: number
  currency: Currency
  tx: EntryModel
  selectedColumn: number | null
}

export const TransactionStockChange = observer((props: TransactionStockChangeProps): JSX.Element => {

  const { asset, value, amount, currency, selectedColumn, tx } = props
  const name = asset ? tx.store.assetName(tx.db, tx.assetType, asset) : undefined

  return (
    <TableRow>
      <TableCell sx={{ border: 0 }} variant="footer"/>
      <TableCell colSpan={2} variant="footer" className={selectedColumn === 0 ? 'sub-selected' : ''}>
        <Trans>Asset value change:</Trans>
        {' '}
        {tx.dataEditColumn === 0 && selectedColumn === 0 ? <TransactionStockEdit selectedColumn={0} asset={asset} value={name ? name.name : ''} tx={tx}/> : <AssetName asset={asset} name={name}/>}
      </TableCell>
      <TableCell variant="footer" align="right" className={selectedColumn === 1 ? 'sub-selected' : ''}>
        {tx.dataEditColumn === 1 && selectedColumn === 1 ? <TransactionStockEdit selectedColumn={1} asset={asset} value={asset} tx={tx}/> : asset}
      </TableCell>
      <TableCell variant="footer" align="right" className={selectedColumn === 2 ? 'sub-selected' : ''}>
        {tx.dataEditColumn === 2 && selectedColumn === 2 ? <TransactionStockEdit selectedColumn={2} asset={asset} value={amount} tx={tx}/> : <>{amount >= 0 ? '+' : ''}{amount}</>}
      </TableCell>
      <TableCell variant="footer" align="right" className={selectedColumn === 3 ? 'sub-selected' : ''}>
        {tx.dataEditColumn === 3 && selectedColumn === 3 ? <TransactionStockEdit selectedColumn={3} asset={asset} value={value / 100} tx={tx}/> : <>{value >= 0 ? '+' : ''}<Money currency={currency} cents={value}/></>}
      </TableCell>
      <TableCell sx={{ border: 0 }} variant="footer"/>
    </TableRow>
  )
})

interface AssetNameProps {
  asset: Asset
  name: { name: string, source: string | null } | null | undefined
}

/**
 * Show the name of the asset, or highlight that it has no name.
 */
const AssetName = (props: AssetNameProps): JSX.Element => {
  const { asset, name } = props
  if (!asset || name === undefined) {
    return <></>
  }
  if (name === null) {
    return <Box component="span" sx={{ color: 'warning.main', fontStyle: 'italic' }}><Trans>(no name)</Trans></Box>
  }
  return <Box component="span" sx={{ fontWeight: 'normal' }}>{name.name}</Box>
}

export const EmptyStockChange = (): JSX.Element => {
  return (
    <TableRow>
      <TableCell colSpan={6} sx={{ border: 0, height: '0.5rem' }}></TableCell>
    </TableRow>
  )
}

export interface TransactionStockEditProps {
  value: string | number
  asset: Asset
  tx: EntryModel
  selectedColumn: number
}

export const TransactionStockEdit = observer((props: TransactionStockEditProps): JSX.Element => {
  const { asset, value, tx, selectedColumn } = props
  const { t } = useTranslation()
  const cursor = haveCursor()
  return <TextEdit
    value={`${value}`}
    target={tx}
    onCancel={() => tx.turnEditorOff(cursor)}
    validate={(value: string) => {
      if (selectedColumn === 0 && !asset) {
        return t('Enter the ticker first')
      }
      if (selectedColumn === 1 && !value.trim()) {
        return t('Ticker cannot be empty')
      }
      if (selectedColumn === 2 || selectedColumn === 3) {
        // Allow decimal comma and thousand separators like elsewhere in the UI.
        const out = num(value)
        if (isNaN(out)) {
          return t('Bad value')
        }
      }
    }}
    onComplete={async (newValue: string) => {
      if (selectedColumn === 0) {
        await tx.store.saveAssetName(tx.db, tx.assetType, asset, newValue)
        tx.turnEditorOff(cursor)
        return
      }
      if (selectedColumn === 1) {
        newValue = newValue.trim()
      }
      const delta: StockChangeDelta = tx.data as StockChangeDelta
      const change = delta.stock.change[asset] as StockValueData

      runInAction(() => {
        switch (selectedColumn) {
          case 1:
            delete delta.stock.change[asset]
            delta.stock.change[newValue] = change
            break
          case 2:
            change.amount = num(newValue)
            break
          case 3:
            change.value = Math.round(num(newValue) * 100)
            break
        }
      })

      await tx.save()
      tx.turnEditorOff(cursor)

      // Ask the name right away for a new ticker without one.
      if (selectedColumn === 1 && newValue !== asset && await tx.store.fetchAssetName(tx.db, tx.assetType, newValue) === null) {
        runInAction(() => {
          cursor.setCell(0, cursor.row)
          tx.turnEditorOn(cursor)
        })
      }
    }}
  />
})
