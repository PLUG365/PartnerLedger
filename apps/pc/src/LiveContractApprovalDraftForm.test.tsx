import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { LiveContractApprovalDraftForm } from './LiveContractApprovalDraftForm'
import type { StandardApprovalWriteApi } from './standardApprovalTransitionApi'

const partner = {id: '22222222-2222-4222-8222-222222222222', name: 'デモ商事'} as Parameters<typeof LiveContractApprovalDraftForm>[0]['partner']
const contract = {
  id: '11111111-1111-4111-8111-111111111111',
  name: '基本取引契約',
  partnerId: partner.id,
  status: '締結済み' as const,
  autoRenew: true,
}

describe('契約の更新・終了判断の申請フォーム', () => {
  it('契約名の欄は今の契約名で始まり、申請名を契約名として送らない', () => {
    const html = renderToStaticMarkup(<LiveContractApprovalDraftForm partner={partner} contract={contract} api={{} as StandardApprovalWriteApi} onCancel={() => {}}/>)
    expect(html).toContain('契約名')
    expect(html).not.toContain('申請名')
    expect(html).toContain('value="基本取引契約"')
    expect(html).not.toContain('基本取引契約 更新・終了判断')
  })
})
