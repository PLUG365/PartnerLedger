import { describe, expect, it } from 'vitest'
import { withDataverseErrorMessage } from './dataverseErrorMessage'
import { sdkDataverseErrorMessage } from './dataverseErrorMessage.fixture'

describe('SDKのエラー本文からサーバーの文言を取り出す', () => {
  it('エスケープされたJSONから日本語のmessageを足す', () => {
    const raw = sdkDataverseErrorMessage('同じ会社名の取引先がすでに登録されています。')
    expect(raw).not.toContain('同じ会社名')
    expect(withDataverseErrorMessage(raw)).toContain('同じ会社名の取引先がすでに登録されています。')
  })

  it('前置きの文が付いていても読む', () => {
    expect(withDataverseErrorMessage(`Create failed: ${sdkDataverseErrorMessage('変更申請には対象の編集権限が必要です。')}`))
      .toContain('変更申請には対象の編集権限が必要です。')
  })

  it('JSONでない文はそのまま返す', () => {
    expect(withDataverseErrorMessage('network')).toBe('network')
    expect(withDataverseErrorMessage('broken {json')).toBe('broken {json')
  })
})
