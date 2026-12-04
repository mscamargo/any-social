import { describe, it, beforeEach } from 'node:test'
import assert from 'node:assert/strict'

import request from '../utils/request.ts'
import truncateTables from '../utils/truncate-tables.ts'
import { createUser, createPost } from '../utils/factories.ts'
import * as jwt from '../../src/utils/jwt.ts'
import LikeRepository from '../../src/repositories/LikeRepository.ts'

const ids = (body: { id: number }[]) => body.map(({ id }) => id)

describe('User posts Resource', () => {
  beforeEach(async () => {
    await truncateTables()
  })

  describe('GET /users/:id/posts', () => {
    it("should list only the user's posts, newest first", async () => {
      const [viewer, author] = [await createUser(), await createUser()]

      const oldest = await createPost({ userId: author.id, createdAt: new Date('2026-01-01T00:00:00Z') })
      await createPost({ userId: viewer.id, createdAt: new Date('2026-01-02T00:00:00Z') })
      const newest = await createPost({ userId: author.id, createdAt: new Date('2026-01-03T00:00:00Z') })

      const response = await request('GET', `/users/${author.id}/posts`, { token: jwt.generate(viewer) })

      assert.strictEqual(response.status, 200)
      assert.deepStrictEqual(ids(response.body), [newest.id, oldest.id])
      assert.strictEqual(response.body[0].owner.id, author.id)
    })

    it('should return an empty list for a user without posts', async () => {
      const [viewer, author] = [await createUser(), await createUser()]

      const response = await request('GET', `/users/${author.id}/posts`, { token: jwt.generate(viewer) })

      assert.strictEqual(response.status, 200)
      assert.deepStrictEqual(response.body, [])
    })

    it('should include the like count and whether the viewer likes each post', async () => {
      const [viewer, author] = [await createUser(), await createUser()]
      const post = await createPost({ userId: author.id })
      await LikeRepository.like(post.id, viewer.id)
      await LikeRepository.like(post.id, author.id)

      const response = await request('GET', `/users/${author.id}/posts`, { token: jwt.generate(viewer) })

      assert.strictEqual(response.body[0].likeCount, 2)
      assert.strictEqual(response.body[0].liked, true)
    })

    it('should return 404 if the user does not exist', async () => {
      const viewer = await createUser()

      const response = await request('GET', '/users/999999/posts', { token: jwt.generate(viewer) })

      assert.strictEqual(response.status, 404)
      assert.deepStrictEqual(response.body, { message: 'User not found' })
    })

    it('should return 400 if the user ID is not a number', async () => {
      const viewer = await createUser()

      const response = await request('GET', '/users/abc/posts', { token: jwt.generate(viewer) })

      assert.strictEqual(response.status, 400)
    })

    it('should not list the posts if not authenticated', async () => {
      const author = await createUser()

      const response = await request('GET', `/users/${author.id}/posts`)

      assert.strictEqual(response.status, 401)
    })
  })
})
