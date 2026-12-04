import { describe, it, beforeEach } from 'node:test'
import assert from 'node:assert/strict'

import request from '../utils/request.ts'
import truncateTables from '../utils/truncate-tables.ts'
import { createUser, createMany } from '../utils/factories.ts'
import { assertMatchesSpec } from '../utils/openapi.ts'
import * as jwt from '../../src/utils/jwt.ts'
import FollowRepository from '../../src/repositories/FollowRepository.ts'
import UserRepository from '../../src/repositories/UserRepository.ts'

const ids = (body: { id: number }[]) => body.map(({ id }) => id)

// The URL in a Link header's rel="next" entry, if there is one
const nextLink = (link: string | null) => link?.match(/^<([^>]+)>; rel="next"$/)?.[1]

const at = (day: number) => new Date(`2026-01-${String(day).padStart(2, '0')}T00:00:00Z`)

describe('Follow lists', () => {
  beforeEach(async () => {
    await truncateTables()
  })

  describe('GET /users/:id/followers', () => {
    it("should list the user's followers, most recent follow first", async () => {
      const [star, early, late, other] = await createMany(createUser, 4)
      await FollowRepository.follow(early.id, star.id, at(1))
      await FollowRepository.follow(late.id, star.id, at(2))
      await FollowRepository.follow(star.id, other.id, at(3))

      const response = await request('GET', `/users/${star.id}/followers`, { token: jwt.generate(other) })

      assert.strictEqual(response.status, 200)
      assertMatchesSpec('GET', '/users/{id}/followers', response)
      assert.deepStrictEqual(ids(response.body), [late.id, early.id])
      assert.strictEqual(response.body[0].username, late.username)
      assert.strictEqual(response.body[0].password, undefined)
    })

    it('should say whether the logged-in user follows each follower', async () => {
      const [star, viewer, followed, unfollowed] = await createMany(createUser, 4)
      await FollowRepository.follow(followed.id, star.id, at(2))
      await FollowRepository.follow(unfollowed.id, star.id, at(1))
      await FollowRepository.follow(viewer.id, followed.id)

      const response = await request('GET', `/users/${star.id}/followers`, { token: jwt.generate(viewer) })

      assert.deepStrictEqual(
        response.body.map(({ id, following }: { id: number; following: boolean }) => [id, following]),
        [
          [followed.id, true],
          [unfollowed.id, false]
        ]
      )
    })

    it('should return an empty list for a user without followers', async () => {
      const [star, viewer] = await createMany(createUser, 2)

      const response = await request('GET', `/users/${star.id}/followers`, { token: jwt.generate(viewer) })

      assert.strictEqual(response.status, 200)
      assert.deepStrictEqual(response.body, [])
    })

    it('should walk every follower once, page by page', async () => {
      const [star, ...fans] = await createMany(createUser, 6)
      for (const fan of fans) {
        // Every follow at the same time, so the order falls back to the IDs
        await FollowRepository.follow(fan.id, star.id, at(1))
      }

      const token = jwt.generate(star)
      const pages: number[][] = []
      let next: string | undefined = `/users/${star.id}/followers?limit=2`

      while (next) {
        const response = await request('GET', next, { token })
        pages.push(ids(response.body))
        next = nextLink(response.headers.get('link'))
      }

      assert.deepStrictEqual(pages, [[fans[4].id, fans[3].id], [fans[2].id, fans[1].id], [fans[0].id]])
    })

    it('should drop a follower whose account is deleted', async () => {
      const [star, fan] = await createMany(createUser, 2)
      await FollowRepository.follow(fan.id, star.id)
      await UserRepository.remove(fan.id)

      const response = await request('GET', `/users/${star.id}/followers`, { token: jwt.generate(star) })

      assert.deepStrictEqual(response.body, [])
    })

    it('should return 404 if the user does not exist', async () => {
      const viewer = await createUser()

      const response = await request('GET', '/users/999999/followers', { token: jwt.generate(viewer) })

      assert.strictEqual(response.status, 404)
      assert.deepStrictEqual(response.body, { message: 'User not found' })
    })

    it('should return 400 if the user ID is not a number or the limit is invalid', async () => {
      const viewer = await createUser()
      const token = jwt.generate(viewer)

      assert.strictEqual((await request('GET', '/users/abc/followers', { token })).status, 400)
      assert.strictEqual((await request('GET', `/users/${viewer.id}/followers?limit=0`, { token })).status, 400)
    })

    it('should not list followers if not authenticated', async () => {
      const star = await createUser()

      const response = await request('GET', `/users/${star.id}/followers`)

      assert.strictEqual(response.status, 401)
    })
  })

  describe('GET /users/:id/following', () => {
    it('should list the users the user follows, most recent follow first', async () => {
      const [fan, first, second, other] = await createMany(createUser, 4)
      await FollowRepository.follow(fan.id, first.id, at(1))
      await FollowRepository.follow(fan.id, second.id, at(2))
      await FollowRepository.follow(other.id, fan.id, at(3))

      const response = await request('GET', `/users/${fan.id}/following`, { token: jwt.generate(fan) })

      assert.strictEqual(response.status, 200)
      assertMatchesSpec('GET', '/users/{id}/following', response)
      assert.deepStrictEqual(ids(response.body), [second.id, first.id])
      assert.ok(response.body.every(({ following }: { following: boolean }) => following))
    })

    it('should link to the next page', async () => {
      const [fan, ...stars] = await createMany(createUser, 4)
      for (const [day, star] of stars.entries()) {
        await FollowRepository.follow(fan.id, star.id, at(day + 1))
      }

      const token = jwt.generate(fan)
      const first = await request('GET', `/users/${fan.id}/following?limit=2`, { token })
      const link = nextLink(first.headers.get('link')) as string
      const second = await request('GET', link, { token })

      assert.match(link, new RegExp(`^/users/${fan.id}/following\\?limit=2&cursor=`))
      assert.deepStrictEqual(ids(first.body), [stars[2].id, stars[1].id])
      assert.deepStrictEqual(ids(second.body), [stars[0].id])
      assert.strictEqual(second.headers.get('link'), null)
    })

    it('should return 404 if the user does not exist', async () => {
      const viewer = await createUser()

      const response = await request('GET', '/users/999999/following', { token: jwt.generate(viewer) })

      assert.strictEqual(response.status, 404)
    })
  })
})
