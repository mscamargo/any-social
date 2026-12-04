import { describe, it, beforeEach } from 'node:test'
import assert from 'node:assert/strict'

import request from '../utils/request.ts'
import truncateTables from '../utils/truncate-tables.ts'
import { createUser } from '../utils/factories.ts'
import db from '../../src/database/connection.ts'
import * as jwt from '../../src/utils/jwt.ts'
import UserRepository from '../../src/repositories/UserRepository.ts'
import FollowRepository from '../../src/repositories/FollowRepository.ts'

describe('Follows Resource', () => {
  beforeEach(async () => {
    await truncateTables()
  })

  describe('PUT /users/:id/follow', () => {
    it('should follow a user', async () => {
      const [fan, star] = [await createUser(), await createUser()]

      const response = await request('PUT', `/users/${star.id}/follow`, { token: jwt.generate(fan) })

      assert.strictEqual(response.status, 200)
      assert.deepStrictEqual(response.body, { followerCount: 1, followingCount: 0, following: true })
    })

    it('should count a follow only once', async () => {
      const [fan, star] = [await createUser(), await createUser()]
      const token = jwt.generate(fan)

      await request('PUT', `/users/${star.id}/follow`, { token })
      const response = await request('PUT', `/users/${star.id}/follow`, { token })

      assert.strictEqual(response.status, 200)
      assert.deepStrictEqual(response.body, { followerCount: 1, followingCount: 0, following: true })
    })

    it("should count the user's other followers and followees", async () => {
      const [fan, star, other] = [await createUser(), await createUser(), await createUser()]
      await FollowRepository.follow(other.id, star.id)
      await FollowRepository.follow(star.id, other.id)

      const response = await request('PUT', `/users/${star.id}/follow`, { token: jwt.generate(fan) })

      assert.deepStrictEqual(response.body, { followerCount: 2, followingCount: 1, following: true })
    })

    it('should not let users follow themselves', async () => {
      const user = await createUser()

      const response = await request('PUT', `/users/${user.id}/follow`, { token: jwt.generate(user) })

      assert.strictEqual(response.status, 403)
      assert.deepStrictEqual(response.body, { message: 'You cannot follow yourself' })
    })

    it('should not follow a user that does not exist', async () => {
      const user = await createUser()

      const response = await request('PUT', '/users/9999/follow', { token: jwt.generate(user) })

      assert.strictEqual(response.status, 404)
      assert.deepStrictEqual(response.body, { message: 'User not found' })
    })

    it('should reject a user ID that is not a number', async () => {
      const user = await createUser()

      const response = await request('PUT', '/users/abc/follow', { token: jwt.generate(user) })

      assert.strictEqual(response.status, 400)
      assert.deepStrictEqual(response.body, {
        errors: [{ messages: ['"id" must be a number'], field: 'id' }]
      })
    })

    it('should not follow a user if not authenticated', async () => {
      const user = await createUser()

      const response = await request('PUT', `/users/${user.id}/follow`)

      assert.strictEqual(response.status, 401)
    })
  })

  describe('DELETE /users/:id/follow', () => {
    it('should unfollow a user', async () => {
      const [fan, star, other] = [await createUser(), await createUser(), await createUser()]
      await FollowRepository.follow(fan.id, star.id)
      await FollowRepository.follow(other.id, star.id)

      const response = await request('DELETE', `/users/${star.id}/follow`, { token: jwt.generate(fan) })

      assert.strictEqual(response.status, 200)
      assert.deepStrictEqual(response.body, { followerCount: 1, followingCount: 0, following: false })
    })

    it('should do nothing when the user is not followed', async () => {
      const [fan, star] = [await createUser(), await createUser()]

      const response = await request('DELETE', `/users/${star.id}/follow`, { token: jwt.generate(fan) })

      assert.strictEqual(response.status, 200)
      assert.deepStrictEqual(response.body, { followerCount: 0, followingCount: 0, following: false })
    })

    it('should not unfollow a user that does not exist', async () => {
      const user = await createUser()

      const response = await request('DELETE', '/users/9999/follow', { token: jwt.generate(user) })

      assert.strictEqual(response.status, 404)
      assert.deepStrictEqual(response.body, { message: 'User not found' })
    })
  })

  describe('users', () => {
    it("should show a user's follower and following counts and whether they are followed", async () => {
      const [viewer, star, other] = [await createUser(), await createUser(), await createUser()]
      await FollowRepository.follow(viewer.id, star.id)
      await FollowRepository.follow(other.id, star.id)
      await FollowRepository.follow(star.id, other.id)

      const token = jwt.generate(viewer)
      const followed = await request('GET', `/users/${star.id}`, { token })
      const notFollowed = await request('GET', `/users/${other.id}`, { token })

      assert.partialDeepStrictEqual(followed.body, {
        id: star.id,
        followerCount: 2,
        followingCount: 1,
        following: true
      })
      assert.partialDeepStrictEqual(notFollowed.body, {
        id: other.id,
        followerCount: 1,
        followingCount: 1,
        following: false
      })
    })

    it('should delete the follows of a deleted user', async () => {
      const [fan, star] = [await createUser(), await createUser()]
      await FollowRepository.follow(fan.id, star.id)
      await FollowRepository.follow(star.id, fan.id)

      await UserRepository.remove(star.id)

      const { count } = db.prepare('SELECT COUNT(*) AS count FROM follows').get() as { count: number }
      assert.strictEqual(count, 0)
    })
  })
})
