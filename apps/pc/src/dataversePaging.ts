/**
 * 一覧の取得で、続きのページ（skipToken）を最後までたどる。
 *
 * Power Apps SDK の getAll は1回で1ページ（maxPageSize 件）しか返さず、続きは skipToken で返す。
 * 1回だけ呼ぶと、件数が多いときに黙って切れる（2026-11-29、SDK のソースで確認）。
 * 一覧の検索・並べ替えは画面側で行っているため、全件を読んでから渡す。
 */

export type PagedOperationResult<T> = {
  success: boolean
  data?: T[]
  error?: unknown
  skipToken?: string
}

export type AllPagesResult<T> = {
  success: boolean
  data: T[]
  error?: unknown
  /** 上限で打ち切った。画面には「一部だけ表示」と知らせる。 */
  truncated: boolean
}

/** 1ページの件数（SDK の既定と同じ）。 */
export const LIST_PAGE_SIZE = 500
/** 1つの一覧で読む上限。超えたら打ち切って知らせる。 */
export const LIST_ROW_LIMIT = 5000

type TruncationListener = (label: string) => void
const truncationListeners = new Set<TruncationListener>()

/** 一覧が上限で打ち切られたときに呼ばれる。戻り値で登録を外す。 */
export function onListTruncated(listener: TruncationListener): () => void {
  truncationListeners.add(listener)
  return () => { truncationListeners.delete(listener) }
}

export async function retrieveAllPages<T>(
  label: string,
  fetchPage: (skipToken: string | undefined) => Promise<PagedOperationResult<T>>,
  limit = LIST_ROW_LIMIT,
): Promise<AllPagesResult<T>> {
  const rows: T[] = []
  const seenTokens = new Set<string>()
  let skipToken: string | undefined
  for (;;) {
    const page = await fetchPage(skipToken)
    if (!page.success) return {success: false, data: [], error: page.error, truncated: false}
    if (page.data !== undefined && !Array.isArray(page.data)) return {success: false, data: [], error: new Error(`${label}の応答形式が不正です。`), truncated: false}
    rows.push(...(page.data ?? []))
    skipToken = page.skipToken?.trim() || undefined
    if (!skipToken) return {success: true, data: rows, truncated: false}
    // 同じ続きが返り続けるときは、読み切れたことにせず失敗にする。
    if (seenTokens.has(skipToken)) return {success: false, data: [], error: new Error(`${label}の続きを読み込めませんでした。`), truncated: false}
    seenTokens.add(skipToken)
    if (rows.length >= limit) {
      for (const listener of truncationListeners) listener(label)
      return {success: true, data: rows.slice(0, limit), truncated: true}
    }
  }
}

/** 生成されたサービスの getAll に、ページの件数と続きの指定を足して呼ぶための形。 */
export function pageOptions<O extends object>(options: O, skipToken: string | undefined): O & {maxPageSize: number; skipToken?: string} {
  return {...options, maxPageSize: LIST_PAGE_SIZE, ...(skipToken ? {skipToken} : {})}
}
