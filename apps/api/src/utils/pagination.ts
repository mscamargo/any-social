import ValidationError, { type ValidationDetail } from '../exceptions/ValidationError.ts'
import timestamp from '../database/timestamp.ts'
import type { Request, Response } from './router.ts'

export const DEFAULT_LIMIT = 20
export const MAX_LIMIT = 100

// Where a page starts: after the item with this time and ID (lists are
// ordered by that time, then the ID, newest first)
export type Cursor = { createdAt: string; id: number }

export type Page = { limit: number; after?: Cursor }

// Cursors are opaque to clients: base64url of [createdAt, id]
const encode = ({ createdAt, id }: { createdAt: Date; id: number }) =>
  Buffer.from(JSON.stringify([timestamp(createdAt), id])).toString('base64url')

const decode = (value: string): Cursor | null => {
  try {
    const [createdAt, id] = JSON.parse(Buffer.from(value, 'base64url').toString('utf8'))

    return typeof createdAt === 'string' && Number.isSafeInteger(id) ? { createdAt, id } : null
  } catch {
    return null
  }
}

// Reads ?limit= and ?cursor= from the request's query string
export const parsePage = (request: Request): Page => {
  const query = new URL(request.url, 'http://localhost').searchParams
  const errors: ValidationDetail[] = []
  const page: Page = { limit: DEFAULT_LIMIT }

  const limit = query.get('limit')
  if (limit !== null) {
    if (/^\d+$/.test(limit) && Number(limit) >= 1 && Number(limit) <= MAX_LIMIT) {
      page.limit = Number(limit)
    } else {
      errors.push({ message: `"limit" must be a whole number from 1 to ${MAX_LIMIT}`, field: 'limit' })
    }
  }

  const cursor = query.get('cursor')
  if (cursor !== null) {
    const after = decode(cursor)

    if (after) {
      page.after = after
    } else {
      errors.push({ message: '"cursor" is invalid', field: 'cursor' })
    }
  }

  if (errors.length) {
    throw new ValidationError(errors)
  }

  return page
}

// Repositories fetch one row more than the page holds, to tell whether
// there's a next page. This trims that row and, when there is one, points
// the Link header at the next page (RFC 8288). cursorOf gives the time and
// ID the list is ordered by; it defaults to the item's own.
export const paginate = <T>(
  items: T[],
  page: Page,
  request: Request,
  response: Response,
  cursorOf: (item: T) => { createdAt: Date; id: number } = item => item as { createdAt: Date; id: number }
) => {
  if (items.length <= page.limit) {
    return items
  }

  const shown = items.slice(0, page.limit)
  // The next page keeps the request's other parameters, such as a search
  const url = new URL(request.url, 'http://localhost')
  url.searchParams.delete('limit')
  url.searchParams.delete('cursor')
  url.searchParams.append('limit', String(page.limit))
  url.searchParams.append('cursor', encode(cursorOf(shown[shown.length - 1])))

  response.setHeader('Link', `<${url.pathname}${url.search}>; rel="next"`)

  return shown
}
