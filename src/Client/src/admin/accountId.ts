/** 管理対象の判定だけで大小文字を無視し、通信にはログイン時の表記を使う。 */
export function adminAccountId(id: string | null | undefined): string | null {
  return id?.toLowerCase() === 'test' ? id : null
}
