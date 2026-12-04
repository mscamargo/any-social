import db from '../database/connection.ts'
import timestamp from '../database/timestamp.ts'

// What a user's profile says about who follows whom
export type FollowSummary = { followerCount: number; followingCount: number; following: boolean }

class FollowRepository {
  // Following a user twice keeps the first follow.
  async follow(followerId: number, followeeId: number) {
    db.prepare('INSERT OR IGNORE INTO follows (follower_id, followee_id, created_at) VALUES (?, ?, ?)').run(
      followerId,
      followeeId,
      timestamp()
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
}

export default new FollowRepository()
