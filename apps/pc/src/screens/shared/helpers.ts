import {type PartnerDirectoryItem} from '../../partnerDirectory'
import {type ContactDirectoryItem} from '../../contactDirectory'

export function contactDirectoryStateClass(status: ContactDirectoryItem['status']) {
  return status === '在籍' ? 'active' : status === '休職' ? 'paused' : status === '退職' ? 'ended' : 'unconfirmed'
}

export function directoryTradingStateClass(status: PartnerDirectoryItem['tradingStatus']) {
  return status === '取引中' ? 'active' : status === '休止中' ? 'paused' : status === '終了' ? 'ended' : 'unconfirmed'
}

export function formatDirectoryDate(value?: string) {
  return value ? value.slice(0, 10) : '—'
}
