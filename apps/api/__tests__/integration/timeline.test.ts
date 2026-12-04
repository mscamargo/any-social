import { describe, it, beforeEach } from 'node:test'
import assert from 'node:assert/strict'

import request from '../utils/request.ts'
import truncateTables from '../utils/truncate-tables.ts'
import { createUser, createPost } from '../utils/factories.ts'
import * as jwt from '../../src/utils/jwt.ts'
import FollowRepository from '../../src/repositories/FollowRepository.ts'
import LikeRepository from '../../src/repositories/LikeRepository.ts'

const ids = (body: { id: number }[]) => body.map(({ id }) => id)

describe('Timeline Resource', () => {
  beforeEach(async () => {
    await truncateTables()
  })

  describe('GET /timeline', () => {
    it("should list the user's posts and the posts of the users they follow, newest first", async () => {
      const [user, followee, stranger] = [await createUser(), await createUser(), await createUser()]
      await FollowRepository.follow(user.id, followee.id)

      const oldest = await createPost({ userId: followee.id, createdAt: new Date('2026-01-01T00:00:00Z') })
      const own = await createPost({ userId: user.id, createdAt: new Date('2026-01-02T00:00:00Z') })
      await createPost({ userId: stranger.id, createdAt: new Date('2026-01-03T00:00:00Z') })
      const newest = await createPost({ userId: followee.id, createdAt: new Date('2026-01-04T00:00:00Z') })

      const response = await request('GET', '/timeline', { token: jwt.generate(user) })

      assert.strictEqual(response.status, 200)
      assert.deepStrictEqual(ids(response.body), [newest.id, own.id, oldest.id])
      assert.strictEqual(response.body[0].owner.id, followee.id)
      assert.strictEqual(response.body[1].owner.id, user.id)
    })

    it('should not list the posts of users that follow the user', async () => {
      const [user, follower] = [await createUser(), await createUser()]
      await FollowRepository.follow(follower.id, user.id)
      await createPost({ userId: follower.id })

      const response = await request('GET', '/timeline', { token: jwt.generate(user) })

      assert.deepStrictEqual(response.body, [])
    })

    it('should stop listing the posts of a user after unfollowing them', async () => {
      const [user, followee] = [await createUser(), await createUser()]
      await FollowRepository.follow(user.id, followee.id)
      await createPost({ userId: followee.id })
      await FollowRepository.unfollow(user.id, followee.id)

      const response = await request('GET', '/timeline', { token: jwt.generate(user) })

      assert.deepStrictEqual(response.body, [])
    })

    it('should include the like count and whether the user likes each post', async () => {
      const [user, followee] = [await createUser(), await createUser()]
      await FollowRepository.follow(user.id, followee.id)
      const post = await createPost({ userId: followee.id })
      await LikeRepository.like(post.id, user.id)
      await LikeRepository.like(post.id, followee.id)

      const response = await request('GET', '/timeline', { token: jwt.generate(user) })

      assert.strictEqual(response.body[0].likeCount, 2)
      assert.strictEqual(response.body[0].liked, true)
    })

    it('should not list the timeline if not authenticated', async () => {
      const response = await request('GET', '/timeline')

      assert.strictEqual(response.status, 401)
    })
  })
})
