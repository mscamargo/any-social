import db from '../database/connection.ts'
import timestamp from '../database/timestamp.ts'
import UserRepository, { type User } from './UserRepository.ts'
import CommentRepository, { type Comment } from './CommentRepository.ts'
import type { Page } from '../utils/pagination.ts'

// A row of the posts table, as node:sqlite returns it
type PostRow = { id: number; text: string; user_id: number; created_at: string; updated_at: string }

export type Post = { id: number; text: string; userId: number; createdAt: Date; updatedAt: Date }

// What findByIdWithOwnerAndComments and list add to a post
export type PostWithRelations = Post & { owner?: User | null; comments?: Comment[] }

const toPost = (row: PostRow): Post => ({
  id: row.id,
  text: row.text,
  userId: row.user_id,
  createdAt: new Date(row.created_at),
  updatedAt: new Date(row.updated_at)
})

class PostRepository {
  async findById(id: number) {
    const row = db.prepare('SELECT * FROM posts WHERE id = ?').get(id) as PostRow | undefined

    return row ? toPost(row) : null
  }

  // The post comes with its owner and its comments (without their owners).
  async findByIdWithOwnerAndComments(id: number) {
    const post = await this.findById(id)

    if (!post) {
      return null
    }

    const [owner, comments] = await Promise.all([
      UserRepository.findById(post.userId),
      CommentRepository.findByPost(post.id)
    ])

    return { ...post, owner, comments }
  }

  // Newest first, one page at a time. Each post comes with its owner, loaded
  // in one extra query.
  async list(page: Page) {
    return this.pageWithOwners('', {}, page)
  }

  // The posts of userId and of the users it follows, newest first, with
  // their owners.
  async timeline(userId: number, page: Page) {
    return this.pageWithOwners(
      '(user_id = :user OR user_id IN (SELECT followee_id FROM follows WHERE follower_id = :user))',
      { user: userId },
      page
    )
  }

  // The posts of userId, newest first, with their owner.
  async byUser(userId: number, page: Page) {
    return this.pageWithOwners('user_id = :user', { user: userId }, page)
  }

  // The posts userId likes, most recent like first, with their owners and
  // when the like was made. Like pageWithOwners, it returns one post more
  // than the page holds.
  async likedBy(userId: number, page: Page) {
    const conditions = ['likes.user_id = :user']
    const params: Record<string, number | string> = { user: userId, limit: page.limit + 1 }

    if (page.after) {
      conditions.push('(likes.created_at < :createdAt OR (likes.created_at = :createdAt AND likes.post_id < :id))')
      params.createdAt = page.after.createdAt
      params.id = page.after.id
    }

    const rows = db
      .prepare(
        `SELECT posts.*, likes.created_at AS liked_at
         FROM likes JOIN posts ON posts.id = likes.post_id
         WHERE ${conditions.join(' AND ')}
         ORDER BY likes.created_at DESC, likes.post_id DESC
         LIMIT :limit`
      )
      .all(params) as (PostRow & { liked_at: string })[]

    const posts = await this.withOwners(rows)

    return posts.map((post, index) => ({ ...post, likedAt: new Date(rows[index].liked_at) }))
  }

  // The posts matching where, newest first, that come after page.after. It
  // returns one post more than the page holds, so the caller can tell whether
  // there's a next page (see paginate()).
  private async pageWithOwners(where: string, params: Record<string, number | string>, page: Page) {
    const conditions = where ? [where] : []

    if (page.after) {
      conditions.push('(created_at < :createdAt OR (created_at = :createdAt AND id < :id))')
      params = { ...params, createdAt: page.after.createdAt, id: page.after.id }
    }

    const rows = db
      .prepare(
        `SELECT * FROM posts
         ${conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''}
         ORDER BY created_at DESC, id DESC
         LIMIT :limit`
      )
      .all({ ...params, limit: page.limit + 1 }) as PostRow[]

    return this.withOwners(rows)
  }

  private async withOwners(rows: PostRow[]) {
    const posts = rows.map(toPost)
    const owners = await UserRepository.findByIds([...new Set(posts.map(({ userId }) => userId))])
    const ownersById = new Map(owners.map(owner => [owner.id, owner]))

    return posts.map(post => ({ ...post, owner: ownersById.get(post.userId) }))
  }

  // createdAt is only passed by tests that need posts at a given date.
  async create({ text, userId, createdAt }: { text: string; userId: number; createdAt?: Date }) {
    const now = timestamp()

    const row = db
      .prepare(
        `INSERT INTO posts (text, user_id, created_at, updated_at)
         VALUES (?, ?, ?, ?)
         RETURNING *`
      )
      .get(text, userId, createdAt ? timestamp(createdAt) : now, now) as PostRow

    return toPost(row)
  }

  async update(id: number, { text }: { text: string }) {
    const row = db
      .prepare('UPDATE posts SET text = ?, updated_at = ? WHERE id = ? RETURNING *')
      .get(text, timestamp(), id) as PostRow

    return toPost(row)
  }

  async remove(id: number) {
    return db.prepare('DELETE FROM posts WHERE id = ?').run(id).changes
  }
}

export default new PostRepository()
