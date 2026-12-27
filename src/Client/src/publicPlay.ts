import { adminAccountId } from './admin/accountId'

// share.ps1 で配る Vite 本番ビルド。開発サーバーでは従来どおり。
export const publicPlay = () => import.meta.env.PROD
export function showAuto(accountId: string | null | undefined) {
  return !publicPlay() || adminAccountId(accountId) !== null
}
