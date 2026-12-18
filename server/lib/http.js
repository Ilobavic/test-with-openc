export class ApiError extends Error {
  constructor(status, message, details) {
    super(message)
    this.status = status
    this.details = details
  }
}

export function asyncHandler(fn) {
  return (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next)
}

/** Parse data with a Zod schema, throwing a 422 ApiError with readable details. */
export function parse(schema, data) {
  const result = schema.safeParse(data)
  if (!result.success) {
    const details = result.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message }))
    const err = new ApiError(422, details[0]?.message || 'Validation failed', details)
    throw err
  }
  return result.data
}

export function parseIdShape(id) {
  if (typeof id !== 'string' || !/^[a-z0-9]{10,40}$/i.test(id)) {
    throw new ApiError(404, 'Not found')
  }
  return id
}

/** Escape a user search term for Prisma `contains` (SQLite LIKE wildcards). */
export function like(q) {
  return String(q ?? '').replace(/[%_\\]/g, '\\$&').slice(0, 100)
}
