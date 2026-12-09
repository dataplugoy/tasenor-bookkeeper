import React from 'react'
import { useTranslation } from 'react-i18next'
import { IconButton as MuiIconButton, SvgIcon, SvgIconProps } from '@mui/material'
import { HelpOutline, AccountBalance, StarRate, AttachMoney, CreditCard, LocalGroceryStore, AddShoppingCart, PersonAdd, Print, CloudDownload, FormatIndentDecrease, LocalOffer, Lock, LockOpen, AttachFile, Functions, Event, Sort, Delete, Storage, CloudUpload, ZoomIn, ZoomOut, Visibility, VisibilityOff, PlaylistAdd, DeleteSweep, Build, Extension, Refresh, Add, AddCircleOutline, Settings, ShowChartTwoTone, Pageview, ExpandMore, ExpandLess, CloudUploadTwoTone, CloudDownloadTwoTone, Update, AddCardOutlined, SwapVert } from '@mui/icons-material'
import { haveCursor, Cursor } from '@tasenor/common'

/**
 * Construct an icon showing a month number in a rounded box.
 */
const monthIcon = (month: number) => {
  const MonthIcon = (props: SvgIconProps) => (
    <SvgIcon {...props}>
      <rect x="2.5" y="2.5" width="19" height="19" rx="3" fill="none" stroke="currentColor" strokeWidth="2"/>
      <text
        x="12"
        y="12.5"
        textAnchor="middle"
        dominantBaseline="central"
        fill="currentColor"
        fontFamily="Arial, Helvetica, sans-serif"
        fontWeight="bold"
        fontSize={month < 10 ? 13 : 11}
        letterSpacing={month < 10 ? 0 : -0.5}>{month}</text>
    </SvgIcon>
  )
  MonthIcon.displayName = `MonthIcon${month}`
  return MonthIcon
}

const ICONS = {
  'add-entry': PlaylistAdd,
  'add-data': AddCardOutlined,
  'add-tx': Add,
  'calendar-plus': Event,
  'credit-card': CreditCard,
  'delete-entry': DeleteSweep,
  'delete-tx': Delete,
  'hide-all': VisibilityOff,
  'shopping-cart': LocalGroceryStore,
  'show-all': Visibility,
  'sort-up': Sort,
  'user-plus': PersonAdd,
  'zoom-in': ZoomIn,
  'zoom-out': ZoomOut,
  build: Build,
  compact: FormatIndentDecrease,
  database: Storage,
  download: CloudDownload,
  less: ExpandLess,
  lock: Lock,
  load: CloudDownloadTwoTone,
  money: AttachMoney,
  more: ExpandMore,
  new: AddCircleOutline,
  paperclip: AttachFile,
  plugin: Extension,
  print: Print,
  profit: ShowChartTwoTone,
  month1: monthIcon(1),
  month2: monthIcon(2),
  quarter1: monthIcon(3),
  month4: monthIcon(4),
  month5: monthIcon(5),
  quarter2: monthIcon(6),
  month7: monthIcon(7),
  month8: monthIcon(8),
  quarter3: monthIcon(9),
  month10: monthIcon(10),
  month11: monthIcon(11),
  quarter4: monthIcon(12),
  refresh: Refresh,
  save: CloudUploadTwoTone,
  sales: AddShoppingCart,
  savings: AccountBalance,
  settings: Settings,
  star: StarRate,
  summarize: Functions,
  swap: SwapVert,
  tag: LocalOffer,
  trash: Delete,
  unknown: HelpOutline,
  unlock: LockOpen,
  update: Update,
  upload: CloudUpload,
  view: Pageview
}

export interface IconButtonProps {
  onClick?: (e: MouseEvent) => void
  id: string
  icon: string
  title: string
  shortcut?: string
  toggle?: boolean
  pressKey?: string
  disabled?: boolean
}

/**
 * A standard icon button for tool box line.
 */
export const IconButton = (props: IconButtonProps) => {

  const cursor: Cursor = haveCursor()
  const { t } = useTranslation()
  const { disabled, title, pressKey, onClick, icon, shortcut, toggle, id } = props
  let color: 'inherit' | 'secondary' | 'default' | 'primary' | 'error' | 'info' | 'success' | 'warning' | undefined = 'primary'
  let className = 'IconButton'
  if (toggle !== undefined) {
    color = toggle ? 'secondary' : undefined
    className += toggle ? ' toggle-on' : 'toggle-off'
  }
  const Icon = icon in ICONS ? ICONS[icon] : ICONS.unknown
  const handleClick = (e) => {
    if (!disabled) {
      if (pressKey) {
        cursor.handle(pressKey)
      }
      if (onClick) {
        onClick(e)
      }
    }
  }

  return (
    <MuiIconButton
      id={id}
      data-cy={`icon-${title}`}
      className={className}
      color={color}
      title={t('icon-' + title) + (shortcut ? ` (Ctrl + ${shortcut})` : '')}
      disabled={disabled}
      onClick={(e) => handleClick(e)}>
        <Icon style={{ fontSize: 24 }}/>
    </MuiIconButton>
  )
}
