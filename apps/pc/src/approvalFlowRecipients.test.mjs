import { readdirSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { approverListFilter } from './peopleDirectory'

const workflowsDir = resolve(dirname(fileURLToPath(import.meta.url)), '../../../solutions/PartnerLedger/Workflows')

describe('承認依頼の宛先とヘルプの承認者一覧（2026-12-04 決定）', () => {
  it('承認のフローは、ヘルプの承認者一覧と同じ条件で宛先を読む', () => {
    const file = readdirSync(workflowsDir).find(name => name.startsWith('PartnerLedger_ApprovalGroupBridge_v1-') && name.endsWith('.json'))
    expect(file).toBeDefined()
    const flow = JSON.parse(readFileSync(resolve(workflowsDir, file), 'utf8'))
    const listApprovers = flow.properties.definition.actions.Check_pending_approval_link.actions.List_approvers
    expect(listApprovers.inputs.parameters.entityName).toBe('systemusers')
    expect(listApprovers.inputs.parameters.$filter).toBe(approverListFilter())
  })
})
