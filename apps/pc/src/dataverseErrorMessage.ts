/**
 * Power Apps SDK は、Dataverse が返したエラー本文（JSON文字列）をそのまま error.message に入れる。
 * 日本語は `同…` の形でエスケープされたままなので、サーバーの文言で判定するには JSON を読み直す必要がある
 * （2026-12-01、DevTest の実機で確認。前に「Create failed: 」のような文が付く場合もある）。
 * 元の文に、取り出した error.message を足して返す。JSON でなければ元の文のまま返す。
 */
export function withDataverseErrorMessage(text: string): string {
  const start = text.indexOf('{')
  if (start < 0) return text
  try {
    const parsed: unknown = JSON.parse(text.slice(start))
    const inner = parsed && typeof parsed === 'object' ? (parsed as {error?: {message?: unknown}}).error?.message : undefined
    return typeof inner === 'string' && inner ? `${text} ${inner}` : text
  } catch {
    return text
  }
}
