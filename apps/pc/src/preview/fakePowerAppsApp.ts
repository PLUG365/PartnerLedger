// 見た目の確認用（開発専用）：@microsoft/power-apps/app の getContext の代わり。架空の利用者を返す。
import { PREVIEW_USER_ID, PREVIEW_USER_OBJECT_ID } from './fixtures'

export async function getContext() {
  return {
    user: { fullName: '確認 太郎', userPrincipalName: 'preview.user@example.invalid', objectId: PREVIEW_USER_OBJECT_ID },
    app: { appId: 'preview', environmentId: 'preview' },
    host: { sessionId: 'preview' },
    previewSystemUserId: PREVIEW_USER_ID,
  }
}
