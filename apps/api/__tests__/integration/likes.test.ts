import { describe, it, beforeEach } from 'node:test'
import assert from 'node:assert/strict'

import request from '../utils/request.ts'
import truncateTables from '../utils/truncate-tables.ts'
import { createUser, createPost } from '../utils/factories.ts'
import db from '../../src/database/connection.ts'
import * as jwt from '../../src/utils/jwt.ts'
import PostRepository from '../../src/repositories/PostRepository.ts'
import LikeRepository from '../../src/repositories/LikeRepository.ts'

describe('Likes Resource', () => {
  beforeEach(async () => {
    await truncateTables()
  })

  describe('PUT /posts/:post_id/like', () => {
    it('should like a post', async () => {
      const user = await createUser()
      const post = await createPost({ userId: user.id })

      const response = await request('PUT', `/posts/${post.id}/like`, { token: jwt.generate(user) })

      assert.strictEqual(response.status, 200)
      assert.deepStrictEqual(response.body, { likeCount: 1, liked: true })
    })

    it('should count a like only once', async () => {
      const user = await createUser()
      const post = await createPost({ userId: user.id })
      const token = jwt.generate(user)

      await request('PUT', `/posts/${post.id}/like`, { token })
      const response = await request('PUT', `/posts/${post.id}/like`, { token })

      assert.strictEqual(response.status, 200)
      assert.deepStrictEqual(response.body, { likeCount: 1, liked: true })
    })

    it("should count other users' likes", async () => {
      const [author, fan] = [await createUser(), await createUser()]
      const post = await createPost({ userId: author.id })
      await LikeRepository.like(post.id, fan.id)

      const response = await request('PUT', `/posts/${post.id}/like`, { token: jwt.generate(author) })

      assert.deepStrictEqual(response.body, { likeCount: 2, liked: true })
    })

    it('should not like a post that does not exist', async () => {
      const user = await createUser()

      const response = await request('PUT', '/posts/9999/like', { token: jwt.generate(user) })

      assert.strictEqual(response.status, 404)
      assert.deepStrictEqual(response.body, { message: 'Post not found' })
    })

    it('should reject a post ID that is not a number', async () => {
      const user = await createUser()

      const response = await request('PUT', '/posts/abc/like', { token: jwt.generate(user) })

      assert.strictEqual(response.status, 400)
      assert.deepStrictEqual(response.body, {
        errors: [{ messages: ['"post_id" must be a number'], field: 'post_id' }]
      })
    })

    it('should not like a post if not authenticated', async () => {
      const user = await createUser()
      const post = await createPost({ userId: user.id })

      const response = await request('PUT', `/posts/${post.id}/like`)

      assert.strictEqual(response.status, 401)
    })
  })

  describe('DELETE /posts/:post_id/like', () => {
    it('should unlike a post', async () => {
      const [author, fan] = [await createUser(), await createUser()]
      const post = await createPost({ userId: author.id })
      await LikeRepository.like(post.id, author.id)
      await LikeRepository.like(post.id, fan.id)

      const response = await request('DELETE', `/posts/${post.id}/like`, { token: jwt.generate(fan) })

      assert.strictEqual(response.status, 200)
      assert.deepStrictEqual(response.body, { likeCount: 1, liked: false })
    })

    it('should do nothing when the post is not liked', async () => {
      const user = await createUser()
      const post = await createPost({ userId: user.id })

      const response = await request('DELETE', `/posts/${post.id}/like`, { token: jwt.generate(user) })

      assert.strictEqual(response.status, 200)
      assert.deepStrictEqual(response.body, { likeCount: 0, liked: false })
    })

    it('should not unlike a post that does not exist', async () => {
      const user = await createUser()

      const response = await request('DELETE', '/posts/9999/like', { token: jwt.generate(user) })

      assert.strictEqual(response.status, 404)
      assert.deepStrictEqual(response.body, { message: 'Post not found' })
    })
  })

  describe('posts', () => {
    it('should show the like count and whether the user likes each post', async () => {
      const [user, other] = [await createUser(), await createUser()]
      const liked = await createPost({ userId: user.id, createdAt: new Date('2026-01-02') })
      const notLiked = await createPost({ userId: user.id, createdAt: new Date('2026-01-01') })
      await LikeRepository.like(liked.id, user.id)
      await LikeRepository.like(liked.id, other.id)
      await LikeRepository.like(notLiked.id, other.id)

      const token = jwt.generate(user)
      const list = await request('GET', '/posts', { token })
      const show = await request('GET', `/posts/${notLiked.id}`, { token })

      assert.partialDeepStrictEqual(list.body, [
        { id: liked.id, likeCount: 2, liked: true },
        { id: notLiked.id, likeCount: 1, liked: false }
      ])
      assert.partialDeepStrictEqual(show.body, { id: notLiked.id, likeCount: 1, liked: false })
    })

    it('should delete the likes of a deleted post', async () => {
      const user = await createUser()
      const post = await createPost({ userId: user.id })
      await LikeRepository.like(post.id, user.id)

      await PostRepository.remove(post.id)

      const { count } = db.prepare('SELECT COUNT(*) AS count FROM likes').get() as { count: number }
      assert.strictEqual(count, 0)
    })
  })
})
