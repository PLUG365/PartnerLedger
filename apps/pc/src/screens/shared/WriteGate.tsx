import type {ReactNode} from 'react'
import {Text} from '@astryxdesign/core/Text'
import {useRecordWritePermission} from '../../dataverseRecordAccess'
import {PermissionNotice} from './PermissionNotice'

/**
 * 対象の行を編集できる人にだけ中身（ボタンなど）を出す。できない人には理由と相談先を出す（2026-12-04）。
 * 画面の判定は案内のためで、拒否するのはサーバー。
 */
export function WriteGate({userId, entity, recordId, deniedText, requireAppendTo = false, children}: {
  userId?: string
  /** 申請や子レコードを紐づける操作なら、関連付けの権限も要る */
  requireAppendTo?: boolean
  entity: 'pl_partner' | 'pl_contact' | 'pl_contract'
  recordId: string
  deniedText: string
  children: ReactNode
}) {
  const {access, canAppendTo, retry} = useRecordWritePermission(userId, entity, recordId)
  if (access === 'write' && (!requireAppendTo || canAppendTo)) return <>{children}</>
  if (access === 'write') return <Text type="supporting" color="secondary">この取引先に紐づける権限がありません。システム管理者に確認してください。</Text>
  if (access === 'read-only') return <Text type="supporting" color="secondary">{deniedText}</Text>
  if (access === 'checking') return <Text type="supporting" role="status">権限を確認しています…</Text>
  return <PermissionNotice message="権限を確認できませんでした。" onRetry={retry}/>
}
