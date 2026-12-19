interface ErrorLike {
  readonly code?: unknown
  readonly message?: unknown
}

export const isFileNotFoundError = (error: unknown): boolean => {
  if (!error || typeof error !== 'object') {
    return false
  }
  const { code, message } = error as ErrorLike
  if (code === 'ENOENT') {
    return true
  }
  return typeof message === 'string' && message.includes('File not found')
}
