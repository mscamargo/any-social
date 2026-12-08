import { describe, it, beforeEach } from 'node:test'
import assert from 'node:assert/strict'

import request from '../utils/request.ts'
import truncateTables from '../utils/truncate-tables.ts'
import { createUser, createPost, createComment } from '../utils/factories.ts'
import { assertMatchesSpec } from '../utils/openapi.ts'
import * as jwt from '../../src/utils/jwt.ts'
import LikeRepository from '../../src/repositories/LikeRepository.ts'
import type { User } from '../../src/repositories/UserRepository.ts'
import type { Post } from '../../src/repositories/PostRepository.ts'
import type { Comment } from '../../src/repositories/CommentRepository.ts'

// Timestamps change on every write, so the contract only pins their type:
// typed() swaps each createdAt/updatedAt in a body for its typeof.
const timestamps = {
  createdAt: 'string',
  updatedAt: 'string'
}

const typed = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(typed)
  if (!value || typeof value !== 'object') return value

  return Object.fromEntries(
    Object.entries(value).map(([key, field]) => [key, key in timestamps ? typeof field : typed(field)])
  )
}

// Asserts that a created resource got a numeric id and returns the rest.
const withoutId = ({ id, ...rest }: Record<string, unknown>) => {
  assert.strictEqual(typeof id, 'number')

  return rest
}

const userShape = (user: User) => ({
  id: user.id,
  username: user.username,
  email: user.email,
  title: user.title,
  ...timestamps
})

const postShape = (post: Post, extra = {}) => ({
  id: post.id,
  text: post.text,
  userId: post.userId,
  ...timestamps,
  ...extra
})

const commentShape = (comment: Comment, extra = {}) => ({
  id: comment.id,
  text: comment.text,
  postId: comment.postId,
  userId: comment.userId,
  ...timestamps,
  ...extra
})

describe('Response contract', () => {
  let user: User, post: Post, comment: Comment, token: string

  beforeEach(async () => {
    await truncateTables()

    user = await createUser()
    post = await createPost({ userId: user.id })
    comment = await createComment({ postId: post.id, userId: user.id })

    token = jwt.generate(user)
  })

  const send = (method: string, url: string, body?: unknown) => request(method, url, { token, body })

  describe('users', () => {
    it('POST /users', async () => {
      const response = await request('POST', '/users', {
        body: {
          username: 'newuser',
          email: 'newuser@email.com',
          title: 'New user',
          password: 'secret123'
        }
      })

      assert.strictEqual(response.status, 201)
      assertMatchesSpec('POST', '/users', response)
      assert.deepStrictEqual(typed(withoutId(response.body)), {
        username: 'newuser',
        email: 'newuser@email.com',
        title: 'New user',
        ...timestamps
      })
    })

    it('POST /login', async () => {
      const password = 'secret123'
      const loginUser = await createUser({
        username: 'loginuser',
        email: 'login@email.com',
        password
      })

      const response = await request('POST', '/login', {
        body: { email: loginUser.email, password }
      })

      const { token, ...body } = response.body

      assert.strictEqual(response.status, 200)
      assertMatchesSpec('POST', '/login', response)
      assert.strictEqual(typeof token, 'string')
      assert.deepStrictEqual(typed(body), userShape(loginUser))
    })

    it('GET /users', async () => {
      const response = await send('GET', '/users')

      assert.strictEqual(response.status, 200)
      assertMatchesSpec('GET', '/users', response)
      assert.deepStrictEqual(typed(response.body), [{ ...userShape(user), following: false }])
    })

    it('GET /users/:id', async () => {
      const response = await send('GET', `/users/${user.id}`)

      assert.strictEqual(response.status, 200)
      assertMatchesSpec('GET', '/users/{id}', response)
      assert.deepStrictEqual(typed(response.body), {
        ...userShape(user),
        followerCount: 0,
        followingCount: 0,
        following: false
      })
    })

    it('PUT /users/:id', async () => {
      const response = await send('PUT', `/users/${user.id}`, { title: 'Updated' })

      assert.strictEqual(response.status, 200)
      assertMatchesSpec('PUT', '/users/{id}', response)
      assert.deepStrictEqual(typed(response.body), { ...userShape(user), title: 'Updated' })
    })
  })

  describe('posts', () => {
    it('GET /posts', async () => {
      const response = await send('GET', '/posts')

      assert.strictEqual(response.status, 200)
      assertMatchesSpec('GET', '/posts', response)
      assert.deepStrictEqual(typed(response.body), [
        postShape(post, { likeCount: 0, liked: false, commentCount: 1, owner: userShape(user) })
      ])
    })

    it('GET /users/:id/posts', async () => {
      const response = await send('GET', `/users/${user.id}/posts`)

      assert.strictEqual(response.status, 200)
      assertMatchesSpec('GET', '/users/{id}/posts', response)
      assert.deepStrictEqual(typed(response.body), [
        postShape(post, { likeCount: 0, liked: false, commentCount: 1, owner: userShape(user) })
      ])
    })

    it('GET /users/:id/likes', async () => {
      await LikeRepository.like(post.id, user.id)

      const response = await send('GET', `/users/${user.id}/likes`)

      assert.strictEqual(response.status, 200)
      assertMatchesSpec('GET', '/users/{id}/likes', response)
      assert.deepStrictEqual(typed(response.body), [
        postShape(post, { likeCount: 1, liked: true, commentCount: 1, owner: userShape(user) })
      ])
    })

    it('GET /timeline', async () => {
      const response = await send('GET', '/timeline')

      assert.strictEqual(response.status, 200)
      assertMatchesSpec('GET', '/timeline', response)
      assert.deepStrictEqual(typed(response.body), [
        postShape(post, { likeCount: 0, liked: false, commentCount: 1, owner: userShape(user) })
      ])
    })

    it('POST /posts', async () => {
      const response = await send('POST', '/posts', { text: 'New post' })

      assert.strictEqual(response.status, 201)
      assertMatchesSpec('POST', '/posts', response)
      assert.deepStrictEqual(typed(withoutId(response.body)), {
        text: 'New post',
        userId: user.id,
        ...timestamps
      })
    })

    it('GET /posts/:id', async () => {
      const response = await send('GET', `/posts/${post.id}`)

      assert.strictEqual(response.status, 200)
      assertMatchesSpec('GET', '/posts/{id}', response)
      assert.deepStrictEqual(
        typed(response.body),
        postShape(post, {
          likeCount: 0,
          liked: false,
          commentCount: 1,
          owner: userShape(user),
          comments: [commentShape(comment)]
        })
      )
    })

    it('PUT /posts/:id', async () => {
      const response = await send('PUT', `/posts/${post.id}`, { text: 'Edited post' })

      assert.strictEqual(response.status, 200)
      assertMatchesSpec('PUT', '/posts/{id}', response)
      assert.deepStrictEqual(typed(response.body), postShape(post, { text: 'Edited post' }))
    })
  })

  describe('comments', () => {
    it('GET /posts/:post_id/comments', async () => {
      const response = await send('GET', `/posts/${post.id}/comments`)

      assert.strictEqual(response.status, 200)
      assertMatchesSpec('GET', '/posts/{post_id}/comments', response)
      assert.deepStrictEqual(typed(response.body), [commentShape(comment, { owner: userShape(user) })])
    })

    it('POST /posts/:post_id/comments', async () => {
      const response = await send('POST', `/posts/${post.id}/comments`, { text: 'New comment' })

      assert.strictEqual(response.status, 201)
      assertMatchesSpec('POST', '/posts/{post_id}/comments', response)
      assert.deepStrictEqual(typed(withoutId(response.body)), {
        text: 'New comment',
        postId: post.id,
        userId: user.id,
        ...timestamps
      })
    })

    it('PUT /posts/:post_id/comments/:id', async () => {
      const response = await send('PUT', `/posts/${post.id}/comments/${comment.id}`, { text: 'Edited comment' })

      assert.strictEqual(response.status, 200)
      assertMatchesSpec('PUT', '/posts/{post_id}/comments/{id}', response)
      assert.deepStrictEqual(typed(response.body), commentShape(comment, { text: 'Edited comment' }))
    })
  })
  describe('likes', () => {
    it('PUT /posts/:post_id/like', async () => {
      const response = await send('PUT', `/posts/${post.id}/like`)

      assert.strictEqual(response.status, 200)
      assertMatchesSpec('PUT', '/posts/{post_id}/like', response)
      assert.deepStrictEqual(response.body, { likeCount: 1, liked: true })
    })

    it('DELETE /posts/:post_id/like', async () => {
      const response = await send('DELETE', `/posts/${post.id}/like`)

      assert.strictEqual(response.status, 200)
      assertMatchesSpec('DELETE', '/posts/{post_id}/like', response)
      assert.deepStrictEqual(response.body, { likeCount: 0, liked: false })
    })
  })
  describe('follows', () => {
    let other: User

    beforeEach(async () => {
      other = await createUser()
    })

    it('PUT /users/:id/follow', async () => {
      const response = await send('PUT', `/users/${other.id}/follow`)

      assert.strictEqual(response.status, 200)
      assertMatchesSpec('PUT', '/users/{id}/follow', response)
      assert.deepStrictEqual(response.body, { followerCount: 1, followingCount: 0, following: true })
    })

    it('DELETE /users/:id/follow', async () => {
      const response = await send('DELETE', `/users/${other.id}/follow`)

      assert.strictEqual(response.status, 200)
      assertMatchesSpec('DELETE', '/users/{id}/follow', response)
      assert.deepStrictEqual(response.body, { followerCount: 0, followingCount: 0, following: false })
    })
  })
})
