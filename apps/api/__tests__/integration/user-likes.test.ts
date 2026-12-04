import { describe, it, beforeEach } from 'node:test'
import assert from 'node:assert/strict'

import request from '../utils/request.ts'
import truncateTables from '../utils/truncate-tables.ts'
import { createUser, createPost } from '../utils/factories.ts'
import * as jwt from '../../src/utils/jwt.ts'
import LikeRepository from '../../src/repositories/LikeRepository.ts'

const ids = (body: { id: number }[]) => body.map(({ id }) => id)

const nextLink = (link: string | null) => link?.match(/^<([^>]+)>; rel="next"$/)?.[1]

describe('User likes Resource', () => {
  beforeEach(async () => {
    await truncateTables()
  })

  describe('GET /users/:id/likes', () => {
    it('should list the posts the user likes, most recent like first', async () => {
      const [viewer, liker, author] = [await createUser(), await createUser(), await createUser()]

      // The posts' own dates run the other way, so the order comes from the likes
      const first = await createPost({ userId: author.id, createdAt: new Date('2026-01-03T00:00:00Z') })
      const second = await createPost({ userId: liker.id, createdAt: new Date('2026-01-02T00:00:00Z') })
      const notLiked = await createPost({ userId: author.id, createdAt: new Date('2026-01-01T00:00:00Z') })

      await LikeRepository.like(first.id, liker.id, new Date('2026-02-01T00:00:00Z'))
      await LikeRepository.like(second.id, liker.id, new Date('2026-02-02T00:00:00Z'))
      await LikeRepository.like(notLiked.id, viewer.id)

      const response = await request('GET', `/users/${liker.id}/likes`, { token: jwt.generate(viewer) })

      assert.strictEqual(response.status, 200)
      assert.deepStrictEqual(ids(response.body), [second.id, first.id])
      assert.strictEqual(response.body[1].owner.id, author.id)
      assert.strictEqual(response.body[0].likeCount, 1)
      assert.strictEqual(response.body[0].liked, false)
      assert.strictEqual(response.body[0].likedAt, undefined)
    })

    it('should page through the likes in order', async () => {
      const [viewer, author] = [await createUser(), await createUser()]
      const posts = []

      for (let day = 1; day <= 5; day++) {
        const post = await createPost({ userId: author.id })
        // Two likes share a date, so the post ID breaks the tie
        await LikeRepository.like(post.id, viewer.id, new Date(`2026-03-0${Math.min(day, 4)}T00:00:00Z`))
        posts.push(post)
      }

      const token = jwt.generate(viewer)
      const seen: number[] = []
      let url: string | undefined = `/users/${viewer.id}/likes?limit=2`

      while (url) {
        const response = await request('GET', url, { token })

        assert.strictEqual(response.status, 200)
        seen.push(...ids(response.body))
        url = nextLink(response.headers.get('link'))
      }

      assert.deepStrictEqual(seen, posts.map(({ id }) => id).reverse())
    })

    it('should return an empty list for a user who likes nothing', async () => {
      const viewer = await createUser()

      const response = await request('GET', `/users/${viewer.id}/likes`, { token: jwt.generate(viewer) })

      assert.strictEqual(response.status, 200)
      assert.deepStrictEqual(response.body, [])
    })

    it('should return 404 if the user does not exist', async () => {
      const viewer = await createUser()

      const response = await request('GET', '/users/999999/likes', { token: jwt.generate(viewer) })

      assert.strictEqual(response.status, 404)
      assert.deepStrictEqual(response.body, { message: 'User not found' })
    })

    it('should return 400 if the user ID is not a number', async () => {
      const viewer = await createUser()

      const response = await request('GET', '/users/abc/likes', { token: jwt.generate(viewer) })

      assert.strictEqual(response.status, 400)
    })

    it('should not list the likes if not authenticated', async () => {
      const user = await createUser()

      const response = await request('GET', `/users/${user.id}/likes`)

      assert.strictEqual(response.status, 401)
    })
  })
})
