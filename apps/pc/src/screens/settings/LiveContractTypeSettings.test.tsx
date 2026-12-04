import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { LiveContractTypeSettings } from './LiveContractTypeSettings'
import type { ContractTypeManagementApi } from '../../contractTypeManagement'

const api: ContractTypeManagementApi = {
  list: async () => [],
  create: async () => ({id: ''}),
  rename: async () => {},
  retire: async () => {},
  restore: async () => {},
  reorder: async () => {},
}

describe('契約種類の設定（2026-12-04：ボタンが出るのに保存で失敗する状態をなくす）', () => {
  it('管理者でなければ追加の入力欄を出さず、管理者に依頼する案内を出す', () => {
    const html = renderToStaticMarkup(<LiveContractTypeSettings api={api}/>)
    expect(html).not.toContain('>追加<')
    expect(html).toContain('システム管理者に依頼してください')
  })

  it('管理者には追加の入力欄を出す', () => {
    const html = renderToStaticMarkup(<LiveContractTypeSettings api={api} canEdit/>)
    expect(html).toContain('追加')
    expect(html).not.toContain('システム管理者に依頼してください')
  })
})
