// 見た目の確認用（開発専用）：@microsoft/power-apps/app の getContext の代わり。架空の利用者を返す。
import { PREVIEW_USER_ID } from './fixtures'

export async function getContext() {
  return {
    user: { fullName: '確認 太郎', userPrincipalName: 'preview.user@example.invalid', objectId: '00000000-0000-4000-8000-0000000000aa' },
    app: { appId: 'preview', environmentId: 'preview' },
    host: { sessionId: 'preview' },
    previewSystemUserId: PREVIEW_USER_ID,
  }
}
