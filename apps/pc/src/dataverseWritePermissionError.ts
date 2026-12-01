export function isDataverseWritePermissionDenied(error: unknown, pluginMessage?: string, remainingDepth = 5): boolean {
  if (typeof error === 'string') {
    return Boolean(pluginMessage && error.includes(pluginMessage))
      || /\b(?:access\s+denied|insufficient\s+privileges?|missing\s+prv\w+\s+privilege|does\s+not\s+have\s+(?:\w+Access\s+right|sufficient\s+privileges?))/i.test(error)
  }
  if (remainingDepth === 0 || error === null || typeof error !== 'object') return false
  const {status, statusCode, code, message, response, data, cause, innererror, error: nestedError} = error as Record<string, unknown>
  if (status === 403 || status === '403' || statusCode === 403 || statusCode === '403') return true
  // PrivilegeDenied と unManagedIdsAccessDenied は、テーブル権限と行へのアクセス拒否を表す。
  if ((typeof code === 'number' || typeof code === 'string') && /^(?:0x80040220|0x80048306|-2147220960|-2147187962)$/i.test(String(code))) return true
  return [message, response, data, cause, innererror, nestedError].some(value => isDataverseWritePermissionDenied(value, pluginMessage, remainingDepth - 1))
}
