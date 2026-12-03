import { describe, expect, it, vi } from 'vitest'
import { buildContractTypeCreateRecord, ContractTypeManagementError, createContractTypeManagementApi, moveContractType, nextContractTypeDisplayOrder, parseContractTypeAdminItems } from './contractTypeManagement'

const firstId = '11111111-1111-4111-8111-111111111111'
const secondId = '22222222-2222-4222-8222-222222222222'

describe('契約種類マスタ管理の標準CRUD契約', () => {
  it('Active／非Activeを状態付きで並べ、重複IDは拒否する', () => {
    expect(parseContractTypeAdminItems([
      {pl_contracttypeid: secondId, pl_name: '廃止済み契約', pl_selectable: false, statecode: 1, statuscode: 2},
      {pl_contracttypeid: firstId, pl_name: '基本取引契約', pl_displayorder: 10, pl_selectable: true, statecode: 0, statuscode: 1},
    ])).toEqual([
      {id: firstId, name: '基本取引契約', displayOrder: 10, lifecycleCode: undefined, selectable: true, state: 'Active'},
      {id: secondId, name: '廃止済み契約', displayOrder: undefined, lifecycleCode: undefined, selectable: false, state: 'Inactive'},
    ])
    expect(() => parseContractTypeAdminItems([
      {pl_contracttypeid: firstId, pl_name: 'A', pl_selectable: true, statecode: 0, statuscode: 1},
      {pl_contracttypeid: firstId, pl_name: 'B', pl_selectable: true, statecode: 0, statuscode: 1},
    ])).toThrow(/重複/)
  })

  it('不正な状態組合せ・選択可否・名前をfail-closedで拒否する', () => {
    const valid = {pl_contracttypeid: firstId, pl_name: '基本取引契約', pl_selectable: true, statecode: 0, statuscode: 1}
    expect(() => parseContractTypeAdminItems([{...valid, statecode: 1}])).toThrow(ContractTypeManagementError)
    expect(() => parseContractTypeAdminItems([{...valid, statuscode: 2}])).toThrow(ContractTypeManagementError)
    expect(() => parseContractTypeAdminItems([{...valid, pl_selectable: 'true'}])).toThrow(ContractTypeManagementError)
    expect(() => buildContractTypeCreateRecord({name: ' '})).toThrow(/契約種類名/)
    expect(() => buildContractTypeCreateRecord({name: 'x'.repeat(201)})).toThrow(/200文字以内/)
    expect(() => buildContractTypeCreateRecord({name: '契約', displayOrder: -1})).toThrow(/0以上/)
  })

  it('Create payloadは業務列だけで、権威列を含めない', () => {
    expect(buildContractTypeCreateRecord({name: '秘密保持契約', displayOrder: 30, lifecycleCode: 'v1'})).toEqual({
      pl_name: '秘密保持契約',
      pl_displayorder: 30,
      pl_lifecyclecode: 'v1',
      pl_selectable: true,
    })
  })

  it('追加・名称変更・廃止は標準CRUDの最小payloadへ変換する', async () => {
    const create = vi.fn(async () => ({success: true, data: {pl_contracttypeid: secondId}}))
    const update = vi.fn(async () => ({success: true, data: {}}))
    const api = createContractTypeManagementApi({
      list: async () => ({success: true, data: []}),
      create,
      update,
    })
    await expect(api.create({name: '業務委託契約', displayOrder: 20})).resolves.toEqual({id: secondId})
    await api.rename(firstId, '基本契約')
    await api.retire(firstId)
    expect(create).toHaveBeenCalledWith({pl_name: '業務委託契約', pl_displayorder: 20, pl_selectable: true})
    expect(update).toHaveBeenNthCalledWith(1, firstId, {pl_name: '基本契約'})
    expect(update).toHaveBeenNthCalledWith(2, firstId, {statecode: 1, statuscode: 2, pl_selectable: false})
  })

  it('廃止した種類を戻すと、有効・選択可にして指定の表示順（末尾）に置く', async () => {
    const update = vi.fn(async () => ({success: true, data: {}}))
    const api = createContractTypeManagementApi({list: async () => ({success: true, data: []}), create: async () => ({success: true, data: {}}), update})
    await api.restore(firstId, 40)
    expect(update).toHaveBeenCalledWith(firstId, {statecode: 0, statuscode: 1, pl_selectable: true, pl_displayorder: 40})
    const rejected = createContractTypeManagementApi({list: async () => ({success: true, data: []}), create: async () => ({success: true, data: {}}), update: async () => ({success: false, data: {}})})
    await expect(rejected.restore(firstId, 40)).rejects.toMatchObject({code: 'operation-rejected'})
  })

  it('並べ替えは10刻みに振り直し、値が変わる行だけ表示順を更新する', async () => {
    const thirdId = '33333333-3333-4333-8333-333333333333'
    const item = (id: string, displayOrder?: number) => ({id, name: id, displayOrder, selectable: true, state: 'Active' as const})
    const update = vi.fn(async () => ({success: true, data: {}}))
    const api = createContractTypeManagementApi({list: async () => ({success: true, data: []}), create: vi.fn(), update})

    // 表示順が未設定の行も、並びどおりに振られる
    await api.reorder([item(secondId), item(firstId, 10), item(thirdId, 30)])
    expect(update.mock.calls).toEqual([
      [secondId, {pl_displayorder: 10}],
      [firstId, {pl_displayorder: 20}],
    ])

    update.mockClear()
    await api.reorder([item(firstId, 10), item(secondId, 20)])
    expect(update).not.toHaveBeenCalled()
  })

  it('並べ替えの途中で拒否されたら、その先は書かずに失敗を返す', async () => {
    const thirdId = '33333333-3333-4333-8333-333333333333'
    const item = (id: string) => ({id, name: id, selectable: true, state: 'Active' as const})
    const update = vi.fn(async () => ({success: false, data: {}}))
    const api = createContractTypeManagementApi({list: async () => ({success: true, data: []}), create: vi.fn(), update})
    await expect(api.reorder([item(firstId), item(secondId), item(thirdId)])).rejects.toMatchObject({code: 'operation-rejected'})
    expect(update).toHaveBeenCalledTimes(1)
  })

  it('上下の移動は隣と入れ替え、端では動かさない', () => {
    expect(moveContractType(['a', 'b', 'c'], 1, -1)).toEqual(['b', 'a', 'c'])
    expect(moveContractType(['a', 'b', 'c'], 1, 1)).toEqual(['a', 'c', 'b'])
    expect(moveContractType(['a', 'b', 'c'], 0, -1)).toEqual(['a', 'b', 'c'])
    expect(moveContractType(['a', 'b', 'c'], 2, 1)).toEqual(['a', 'b', 'c'])
  })

  it('追加する種類は有効な種類の最後の表示順の次（10刻み）に置く', () => {
    const item = (displayOrder: number | undefined, state: 'Active' | 'Inactive' = 'Active') => ({id: firstId, name: 'x', displayOrder, selectable: state === 'Active', state})
    expect(nextContractTypeDisplayOrder([])).toBe(10)
    expect(nextContractTypeDisplayOrder([item(undefined), item(undefined)])).toBe(10)
    expect(nextContractTypeDisplayOrder([item(10), item(20)])).toBe(30)
    expect(nextContractTypeDisplayOrder([item(15)])).toBe(20)
    expect(nextContractTypeDisplayOrder([item(10), item(90, 'Inactive')])).toBe(20)
  })

  it('権限拒否・通信失敗・不正Create結果を成功扱いにしない', async () => {
    const rejected = createContractTypeManagementApi({
      list: async () => ({success: false, data: []}),
      create: async () => ({success: false, data: {}}),
      update: async () => ({success: false, data: {}}),
    })
    await expect(rejected.list()).rejects.toMatchObject({code: 'operation-rejected'})
    await expect(rejected.create({name: '契約'})).rejects.toMatchObject({code: 'operation-rejected'})
    await expect(rejected.rename(firstId, '契約')).rejects.toMatchObject({code: 'operation-rejected'})
    await expect(rejected.retire(firstId)).rejects.toMatchObject({code: 'operation-rejected'})

    const broken = createContractTypeManagementApi({
      list: async () => { throw new Error('network') },
      create: async () => ({success: true, data: {}}),
      update: async () => ({success: true, data: {}}),
    })
    await expect(broken.list()).rejects.toMatchObject({code: 'transport-error'})
    await expect(broken.create({name: '契約'})).rejects.toMatchObject({code: 'invalid-response'})
  })
})
