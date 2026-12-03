import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { LiveContractReadSection } from './LiveContractReadSection'

const base = {partnerId: '22222222-2222-4222-8222-222222222222', autoRenew: false}

describe('契約一覧の期限表示', () => {
  it('締結済みの契約で、過ぎた期限と30日以内の期限を目立たせる', () => {
    const html = renderToStaticMarkup(<LiveContractReadSection today={new Date(2026, 11, 3)} approvalPolicyState={{status: 'ready', policy: undefined} as never} state={{status: 'ready', contracts: [
      {...base, id: '11111111-1111-4111-8111-111111111111', name: '秘密保持契約', status: '締結済み', endDate: '2026-12-15', noticeDate: '2026-12-01', decisionDate: '2026-12-05'},
      {...base, id: '11111111-1111-4111-8111-111111111112', name: '終わった契約', status: '終了', endDate: '2026-06-30'},
      {...base, id: '11111111-1111-4111-8111-111111111113', name: '先の契約', status: '締結済み', endDate: '2027-09-30'},
    ]}}/>)
    expect(html).toContain('解約通知期限を過ぎています')
    expect(html).toContain('更新判断期限まであと2日')
    expect(html).toContain('契約終了日まであと12日')
    expect(html).not.toContain('契約終了日を過ぎています')
    expect((html.match(/期限のお知らせ/g) ?? []).length).toBe(1)
  })
})
