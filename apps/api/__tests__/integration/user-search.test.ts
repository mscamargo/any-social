import { describe, it, beforeEach } from 'node:test'
import assert from 'node:assert/strict'

import request from '../utils/request.ts'
import truncateTables from '../utils/truncate-tables.ts'
import { createUser } from '../utils/factories.ts'
import { assertMatchesSpec } from '../utils/openapi.ts'
import * as jwt from '../../src/utils/jwt.ts'
import FollowRepository from '../../src/repositories/FollowRepository.ts'

const usernames = (body: { username: string }[]) => body.map(({ username }) => username)

// The URL in a Link header's rel="next" entry, if there is one
const nextLink = (link: string | null) => link?.match(/^<([^>]+)>; rel="next"$/)?.[1]

describe('User search', () => {
  beforeEach(async () => {
    await truncateTables()
  })

  describe('GET /users', () => {
    it('should list every user, newest first', async () => {
      const first = await createUser({ username: 'first' })
      await createUser({ username: 'second' })
      await createUser({ username: 'third' })

      const response = await request('GET', '/users', { token: jwt.generate(first) })

      assert.strictEqual(response.status, 200)
      assertMatchesSpec('GET', '/users', response)
      assert.deepStrictEqual(usernames(response.body), ['third', 'second', 'first'])
      assert.strictEqual(response.body[0].password, undefined)
    })

    it('should only list the users whose username contains q, ignoring case', async () => {
      const viewer = await createUser({ username: 'viewer' })
      await createUser({ username: 'jane' })
      await createUser({ username: 'Janet' })
      await createUser({ username: 'benjamin' })
      await createUser({ username: 'john' })

      const response = await request('GET', '/users?q=JAN', { token: jwt.generate(viewer) })

      assert.strictEqual(response.status, 200)
      assertMatchesSpec('GET', '/users', response)
      assert.deepStrictEqual(usernames(response.body), ['Janet', 'jane'])
    })

    it('should match % and _ in q as typed', async () => {
      const viewer = await createUser({ username: 'viewer' })
      await createUser({ username: 'a_b' })
      await createUser({ username: 'axb' })
      await createUser({ username: '100%' })

      const underscore = await request('GET', '/users?q=a_b', { token: jwt.generate(viewer) })
      const percent = await request('GET', `/users?q=${encodeURIComponent('%')}`, { token: jwt.generate(viewer) })

      assert.deepStrictEqual(usernames(underscore.body), ['a_b'])
      assert.deepStrictEqual(usernames(percent.body), ['100%'])
    })

    it('should list every user for an empty or blank q', async () => {
      const viewer = await createUser({ username: 'viewer' })
      await createUser({ username: 'jane' })

      const response = await request('GET', '/users?q=%20', { token: jwt.generate(viewer) })

      assert.deepStrictEqual(usernames(response.body), ['jane', 'viewer'])
    })

    it('should return an empty list when no username matches', async () => {
      const viewer = await createUser({ username: 'viewer' })

      const response = await request('GET', '/users?q=nobody', { token: jwt.generate(viewer) })

      assert.strictEqual(response.status, 200)
      assert.deepStrictEqual(response.body, [])
    })

    it('should say whether the logged-in user follows each user', async () => {
      const viewer = await createUser({ username: 'viewer' })
      const followed = await createUser({ username: 'followed' })
      await createUser({ username: 'unfollowed' })
      await FollowRepository.follow(viewer.id, followed.id)

      const response = await request('GET', '/users?q=followed', { token: jwt.generate(viewer) })

      assert.deepStrictEqual(
        response.body.map(({ username, following }: { username: string; following: boolean }) => [username, following]),
        [
          ['unfollowed', false],
          ['followed', true]
        ]
      )
    })

    it('should keep q in the link to the next page', async () => {
      const viewer = await createUser({ username: 'viewer' })
      for (const name of ['sam1', 'other', 'sam2', 'sam3']) {
        await createUser({ username: name })
      }
      const token = jwt.generate(viewer)

      const first = await request('GET', '/users?q=sam&limit=2', { token })
      const link = nextLink(first.headers.get('link')) as string

      assert.deepStrictEqual(usernames(first.body), ['sam3', 'sam2'])
      assert.match(link, /^\/users\?q=sam&limit=2&cursor=/)

      const second = await request('GET', link, { token })

      assertMatchesSpec('GET', '/users', second)
      assert.deepStrictEqual(usernames(second.body), ['sam1'])
      assert.strictEqual(second.headers.get('link'), null)
    })

    it('should reject an invalid limit', async () => {
      const viewer = await createUser()

      const response = await request('GET', '/users?limit=0', { token: jwt.generate(viewer) })

      assert.strictEqual(response.status, 400)
      assertMatchesSpec('GET', '/users', response)
    })
  })
})
