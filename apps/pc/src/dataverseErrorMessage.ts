/**
 * Power Apps SDK は、Dataverse が返したエラー本文（JSON文字列）をそのまま error.message に入れる。
 * 日本語は `同…` の形でエスケープされたままなので、サーバーの文言で判定するには JSON を読み直す必要がある
 * （2026-12-01、DevTest の実機で確認。前に「Create failed: 」のような文が付く場合もある）。
 * 元の文に、取り出した error.message を足して返す。JSON でなければ元の文のまま返す。
 */
export function withDataverseErrorMessage(text: string): string {
  const parts = [text]
  const start = text.indexOf('{')
  if (start >= 0) {
    try {
      const parsed: unknown = JSON.parse(text.slice(start))
      const inner = parsed && typeof parsed === 'object' ? (parsed as {error?: {message?: unknown}}).error?.message : undefined
      if (typeof inner === 'string' && inner) parts.push(inner)
    } catch {
      // JSONとして読めない場合も、下の \u の読み替えは行う。
    }
  }
  // 端末（iPhone の Power Apps アプリなど）によって入れ物の形が違っても、\uXXXX のまま埋まっている文を読めるようにする。
  if (/\\u[0-9a-fA-F]{4}/.test(text)) parts.push(decodeUnicodeEscapes(text))
  return parts.join(' ')
}

function decodeUnicodeEscapes(text: string): string {
  return text.replace(/\\+u([0-9a-fA-F]{4})/g, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)))
}

/**
 * エラーの入れ物全体（入れ子の配列・オブジェクトを含む）を文字列にして、サーバーの文言を探せるようにする。
 * SDK の版や端末で error.message 以外に本文が入る場合の予備。
 */
export function dataverseErrorSearchText(error: unknown): string {
  if (typeof error === 'string') return withDataverseErrorMessage(error)
  const message = error instanceof Error ? error.message : ''
  let serialized = ''
  try {
    serialized = JSON.stringify(error, (_key, value: unknown) => value instanceof Error ? {message: value.message, cause: (value as {cause?: unknown}).cause} : value) ?? ''
  } catch {
    serialized = ''
  }
  return [message, serialized].filter(Boolean).map(withDataverseErrorMessage).join(' ')
}
