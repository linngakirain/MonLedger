function postgresErrorCode(error: unknown, code: string) {
  return (
    typeof error === 'object' &&
    error != null &&
    'code' in error &&
    error.code === code
  )
}

export function isUniqueViolation(error: unknown) {
  return postgresErrorCode(error, '23505')
}

export function isForeignKeyViolation(error: unknown) {
  return postgresErrorCode(error, '23503')
}
