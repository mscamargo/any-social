import { describe, it, beforeEach } from 'node:test'
import assert from 'node:assert/strict'

import request from '../utils/request.ts'
import truncateTables from '../utils/truncate-tables.ts'
import { createUser, createPost, createMany } from '../utils/factories.ts'
import * as jwt from '../../src/utils/jwt.ts'
import type { User } from '../../src/repositories/UserRepository.ts'
import PostRepository from '../../src/repositories/PostRepository.ts'

const ids = (body: { id: number }[]) => body.map(({ id }) => id)

// The URL in a Link header's rel="next" entry, if there is one
const nextLink = (link: string | null) => link?.match(/^<([^>]+)>; rel="next"$/)?.[1]

// Follows the Link headers from path to the last page, collecting the IDs
const walk = async (path: string, token: string) => {
  const pages: number[][] = []
  let next: string | undefined = path

  while (next) {
    const response = await request('GET', next, { token })

    assert.strictEqual(response.status, 200)
    pages.push(ids(response.body))
    next = nextLink(response.headers.get('link'))
  }

  return pages
}

describe('Pagination of post lists', () => {
  let user: User, token: string

  beforeEach(async () => {
    await truncateTables()

    user = await createUser()
    token = jwt.generate(user)
  })

  for (const path of ['/posts', '/timeline', () => `/users/${user.id}/posts`]) {
    const name = typeof path === 'string' ? path : '/users/:id/posts'
    const url = () => (typeof path === 'string' ? path : path())

    describe(`GET ${name}`, () => {
      it('should return 20 posts by default and link to the next page', async () => {
        const posts = await createMany(createPost, 25, { userId: user.id })
        const newestFirst = ids(posts).reverse()

        const response = await request('GET', url(), { token })

        assert.deepStrictEqual(ids(response.body), newestFirst.slice(0, 20))
        assert.match(nextLink(response.headers.get('link')) as string, new RegExp(`^${url()}\\?limit=20&cursor=`))
      })

      it('should walk every post once, page by page, without a link on the last page', async () => {
        const posts = await createMany(createPost, 7, { userId: user.id })

        const pages = await walk(`${url()}?limit=3`, token)

        assert.deepStrictEqual(pages, [
          [posts[6].id, posts[5].id, posts[4].id],
          [posts[3].id, posts[2].id, posts[1].id],
          [posts[0].id]
        ])
      })

      it('should not link to a next page when the posts fit in one', async () => {
        await createMany(createPost, 3, { userId: user.id })

        const response = await request('GET', `${url()}?limit=3`, { token })

        assert.strictEqual(response.body.length, 3)
        assert.strictEqual(response.headers.get('link'), null)
      })

      it('should reject an invalid limit or cursor', async () => {
        for (const query of ['limit=0', 'limit=101', 'limit=abc', 'limit=2.5', 'cursor=nope']) {
          const response = await request('GET', `${url()}?${query}`, { token })
          const field = query.split('=')[0]

          assert.strictEqual(response.status, 400, query)
          assert.strictEqual(response.body.errors[0].field, field)
        }
      })
    })
  }

  it('should order posts created at the same time by ID across pages', async () => {
    const createdAt = new Date('2026-01-01T00:00:00Z')
    const posts = await createMany(createPost, 5, { userId: user.id, createdAt })

    const pages = await walk('/posts?limit=2', token)

    assert.deepStrictEqual(pages.flat(), ids(posts).reverse())
  })

  it('should keep paging after the post the cursor points at is deleted', async () => {
    const posts = await createMany(createPost, 4, { userId: user.id })

    const first = await request('GET', '/posts?limit=2', { token })
    await PostRepository.remove(posts[2].id)
    const second = await request('GET', nextLink(first.headers.get('link')) as string, { token })

    assert.deepStrictEqual(ids(second.body), [posts[1].id, posts[0].id])
  })

  it('should keep the order by creation date when it differs from the IDs', async () => {
    const newer = await createPost({ userId: user.id, createdAt: new Date('2026-01-02T00:00:00Z') })
    const older = await createPost({ userId: user.id, createdAt: new Date('2026-01-01T00:00:00Z') })

    const pages = await walk('/timeline?limit=1', token)

    assert.deepStrictEqual(pages, [[newer.id], [older.id]])
  })
})
