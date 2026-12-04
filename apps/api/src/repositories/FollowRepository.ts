import db from '../database/connection.ts'
import timestamp from '../database/timestamp.ts'
import UserRepository, { type User } from './UserRepository.ts'
import type { Page } from '../utils/pagination.ts'

// What a user's profile says about who follows whom
export type FollowSummary = { followerCount: number; followingCount: number; following: boolean }

// A user in a list of followers or followees, with when the follow was made
export type FollowedUser = { user: User; followedAt: Date }

class FollowRepository {
  // Following a user twice keeps the first follow. createdAt is only passed
  // by tests that need follows at a given date.
  async follow(followerId: number, followeeId: number, createdAt?: Date) {
    db.prepare('INSERT OR IGNORE INTO follows (follower_id, followee_id, created_at) VALUES (?, ?, ?)').run(
      followerId,
      followeeId,
      timestamp(createdAt)
    )
  }

  async unfollow(followerId: number, followeeId: number) {
    return db.prepare('DELETE FROM follows WHERE follower_id = ? AND followee_id = ?').run(followerId, followeeId)
      .changes
  }

  // How many users follow userId and how many it follows, and whether
  // viewerId follows it, in one query.
  async summarize(userId: number, viewerId: number): Promise<FollowSummary> {
    const row = db
      .prepare(
        `SELECT
           (SELECT COUNT(*) FROM follows WHERE followee_id = :user) AS follower_count,
           (SELECT COUNT(*) FROM follows WHERE follower_id = :user) AS following_count,
           EXISTS (SELECT 1 FROM follows WHERE follower_id = :viewer AND followee_id = :user) AS following`
      )
      .get({ user: userId, viewer: viewerId }) as { follower_count: number; following_count: number; following: number }

    return {
      followerCount: row.follower_count,
      followingCount: row.following_count,
      following: row.following === 1
    }
  }

  // The users who follow userId (followers) or whom it follows (following),
  // most recent follow first, one page at a time. It returns one user more
  // than the page holds, so the caller can tell whether there's a next page
  // (see paginate()).
  async list(userId: number, direction: 'followers' | 'following', page: Page): Promise<FollowedUser[]> {
    // The column fixed to userId and the one holding the listed users; both
    // come from this fixed choice, never from the caller.
    const [fixed, listed] = direction === 'followers' ? ['followee_id', 'follower_id'] : ['follower_id', 'followee_id']
    const conditions = [`${fixed} = :user`]
    const params: Record<string, number | string> = { user: userId, limit: page.limit + 1 }

    if (page.after) {
      conditions.push(`(created_at < :createdAt OR (created_at = :createdAt AND ${listed} < :id))`)
      params.createdAt = page.after.createdAt
      params.id = page.after.id
    }

    const rows = db
      .prepare(
        `SELECT ${listed} AS user_id, created_at FROM follows
         WHERE ${conditions.join(' AND ')}
         ORDER BY created_at DESC, ${listed} DESC
         LIMIT :limit`
      )
      .all(params) as { user_id: number; created_at: string }[]

    const users = new Map((await UserRepository.findByIds(rows.map(row => row.user_id))).map(user => [user.id, user]))

    return rows.map(row => ({ user: users.get(row.user_id) as User, followedAt: new Date(row.created_at) }))
  }

  // Which of userIds viewerId follows
  async followedAmong(viewerId: number, userIds: number[]) {
    const rows = db
      .prepare(
        'SELECT followee_id FROM follows WHERE follower_id = ? AND followee_id IN (SELECT value FROM json_each(?))'
      )
      .all(viewerId, JSON.stringify(userIds)) as { followee_id: number }[]

    return new Set(rows.map(row => row.followee_id))
  }
}

export default new FollowRepository()
