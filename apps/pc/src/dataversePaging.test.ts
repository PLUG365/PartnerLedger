import { describe, expect, it, vi } from 'vitest'
import { LIST_PAGE_SIZE, onListTruncated, pageOptions, retrieveAllPages } from './dataversePaging'

describe('一覧の続きのページを最後まで読む', () => {
  it('続きがある限りたどり、全ページの行をつなげて返す', async () => {
    const fetchPage = vi.fn(async (skipToken?: string) => skipToken === undefined
      ? {success: true, data: [1, 2], skipToken: 'p2'}
      : skipToken === 'p2' ? {success: true, data: [3], skipToken: 'p3'} : {success: true, data: [4]})
    await expect(retrieveAllPages('一覧', fetchPage)).resolves.toEqual({success: true, data: [1, 2, 3, 4], truncated: false})
    expect(fetchPage.mock.calls.map(call => call[0])).toEqual([undefined, 'p2', 'p3'])
  })

  it('途中のページで失敗したら、読めた分だけを成功として返さない', async () => {
    const error = new Error('offline')
    const result = await retrieveAllPages('一覧', async skipToken => skipToken ? {success: false, error} : {success: true, data: [1], skipToken: 'p2'})
    expect(result).toEqual({success: false, data: [], error, truncated: false})
  })

  it('同じ続きが返り続けるときは、無限にたどらず失敗にする', async () => {
    const fetchPage = vi.fn(async () => ({success: true, data: [1], skipToken: 'same'}))
    const result = await retrieveAllPages('一覧', fetchPage)
    expect(result.success).toBe(false)
    expect(fetchPage).toHaveBeenCalledTimes(2)
  })

  it('上限に達して続きがあるときは打ち切り、知らせる', async () => {
    const listener = vi.fn()
    const off = onListTruncated(listener)
    let page = 0
    const result = await retrieveAllPages('取引先リスト', async () => ({success: true, data: [1, 2, 3], skipToken: `p${++page}`}), 5)
    off()
    expect(result).toEqual({success: true, data: [1, 2, 3, 1, 2], truncated: true})
    expect(listener).toHaveBeenCalledWith('取引先リスト')
  })

  it('最後のページで上限を超えても、続きが無ければ全件返して知らせない', async () => {
    const listener = vi.fn()
    const off = onListTruncated(listener)
    const result = await retrieveAllPages('一覧', async skipToken => skipToken ? {success: true, data: [4, 5, 6]} : {success: true, data: [1, 2, 3], skipToken: 'p2'}, 5)
    off()
    expect(result).toEqual({success: true, data: [1, 2, 3, 4, 5, 6], truncated: false})
    expect(listener).not.toHaveBeenCalled()
  })

  it('問い合わせの条件はそのままに、ページの件数と続きの指定だけを足す', () => {
    expect(pageOptions({filter: 'statecode eq 0'}, undefined)).toEqual({filter: 'statecode eq 0', maxPageSize: LIST_PAGE_SIZE})
    expect(pageOptions({filter: 'statecode eq 0'}, 'next')).toEqual({filter: 'statecode eq 0', maxPageSize: LIST_PAGE_SIZE, skipToken: 'next'})
  })
})
