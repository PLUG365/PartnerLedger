/** テスト用：DevTest の実機で SDK が error.message に入れていた形（JSON本文、日本語は \u エスケープ）を作る。 */
export function sdkDataverseErrorMessage(message: string): string {
  return JSON.stringify({error: {code: '0x80040265', message}})
    .replace(/[^\x20-\x7e]/g, char => `\\u${char.charCodeAt(0).toString(16).padStart(4, '0')}`)
}
