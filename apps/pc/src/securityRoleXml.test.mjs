import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../../')
const systemAdminRolePath = resolve(repositoryRoot, 'solutions/PartnerLedger/Roles/PL システム管理.xml')

describe('PL システム管理ロールの承認取消境界', () => {
  // 2026-12-04 利用者決定：管理者は中身をすべて閲覧できる（編集はしない）。9/26 の「提出版は読ませない」を上書き。
  it('申請の全件Read・取消用Writeを持ち、業務データと提出版は読むだけ', async () => {
    const xml = await readFile(systemAdminRolePath, 'utf8')
    const privileges = [...xml.matchAll(/<RolePrivilege name="([^"]+)" level="([^"]+)"\s*\/>/g)]
      .map(([, name, level]) => ({name, level}))
    const requestPrivileges = privileges.filter(privilege => privilege.name === 'prvReadpl_Request' || privilege.name === 'prvWritepl_Request')

    expect(requestPrivileges).toEqual([
      {name: 'prvReadpl_Request', level: 'Global'},
      {name: 'prvWritepl_Request', level: 'Global'},
    ])
    for (const table of ['pl_Partner', 'pl_Contact', 'pl_Contract', 'pl_SubmissionVersion']) {
      expect(privileges).toContainEqual({name: `prvRead${table}`, level: 'Global'})
      expect(privileges.map(privilege => privilege.name)).not.toContain(`prvWrite${table}`)
      expect(privileges.map(privilege => privilege.name)).not.toContain(`prvCreate${table}`)
    }
    // 2026-12-05 利用者決定：掲示板投稿の論理削除を管理者にも許可（本文編集はプラグインで拒否）。
    expect(privileges).toContainEqual({name: 'prvReadpl_BulletinPost', level: 'Global'})
    expect(privileges).toContainEqual({name: 'prvWritepl_BulletinPost', level: 'Global'})
    expect(privileges.map(privilege => privilege.name)).not.toContain('prvCreatepl_BulletinPost')
    // 2026-12-05 利用者決定：どの取引先でも共有を管理する例外を承認者から管理者へ移管。
    expect(privileges).toContainEqual({name: 'prvReadpl_PartnerShareSetting', level: 'Global'})
    expect(privileges).toContainEqual({name: 'prvCreatepl_PartnerShareSetting', level: 'Basic'})
    expect(privileges).toContainEqual({name: 'prvWritepl_PartnerShareSetting', level: 'Global'})
  })
})

describe('PL 承認ロールの閲覧範囲', () => {
  // 2026-12-04 利用者決定：承認者＝PL 承認を（直接またはチーム経由で）持つ人。
  // 2026-12-05 利用者決定：承認者は全件閲覧と承認判断に専念し、共有管理権限は持たない。
  it('取引先・担当者・契約・投稿・共有設定・申請・提出版を組織全体で読み、業務データも共有設定も書かない', async () => {
    const xml = await readFile(resolve(repositoryRoot, 'solutions/PartnerLedger/Roles/PL 承認.xml'), 'utf8')
    const privileges = [...xml.matchAll(/<RolePrivilege name="([^"]+)" level="([^"]+)"\s*\/>/g)]
      .map(([, name, level]) => ({name, level}))
    for (const table of ['pl_Partner', 'pl_Contact', 'pl_Contract', 'pl_BulletinPost', 'pl_PartnerShareSetting', 'pl_Request', 'pl_SubmissionVersion']) {
      expect(privileges, table).toContainEqual({name: `prvRead${table}`, level: 'Global'})
    }
    for (const table of ['pl_Partner', 'pl_Contact', 'pl_Contract', 'pl_BulletinPost', 'pl_PartnerShareSetting', 'pl_Request', 'pl_SubmissionVersion']) {
      expect(privileges.map(privilege => privilege.name)).not.toContain(`prvWrite${table}`)
      expect(privileges.map(privilege => privilege.name)).not.toContain(`prvCreate${table}`)
    }
    expect(privileges.map(privilege => privilege.name).filter(name => name.includes('SharePoint'))).toEqual([])
  })
})

describe('承認結果の標準Update境界', () => {
  it('通常利用者と承認者のRoleにApprovalLinkのWriteを付与しない', async () => {
    for (const roleName of ['PL 利用者', 'PL 承認']) {
      const xml = await readFile(resolve(repositoryRoot, `solutions/PartnerLedger/Roles/${roleName}.xml`), 'utf8')
      expect(xml).not.toMatch(/<RolePrivilege name="prvWritepl_ApprovalLink"\s/)
    }
  })
})

describe('人向けRoleの環境変数権限', () => {
  // 2026-09-26 Role方針③：承認系PluginのRun-asはシステム管理者なので、どの人向けRoleにも環境変数の権限は要らない。
  it('3つの人向けRoleのどれにも、環境変数の読取・変更権限を与えない', async () => {
    for (const roleName of ['PL システム管理', 'PL 利用者', 'PL 承認']) {
      const xml = await readFile(resolve(repositoryRoot, `solutions/PartnerLedger/Roles/${roleName}.xml`), 'utf8')
      expect(xml, roleName).not.toMatch(/<RolePrivilege name="prv(Read|Create|Write|Delete)EnvironmentVariable/)
    }
  })

  it('廃止した PL システム保守 のXMLが存在しない', () => {
    expect(existsSync(resolve(repositoryRoot, 'solutions/PartnerLedger/Roles/PL システム保守.xml'))).toBe(false)
  })
})
