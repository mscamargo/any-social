import db from '../database/connection.ts'
import timestamp from '../database/timestamp.ts'

// What the posts in a response say about their likes
export type LikeSummary = { likeCount: number; liked: boolean }

class LikeRepository {
  // Liking a post twice keeps the first like. createdAt is only passed by
  // tests that need likes at a given date.
  async like(postId: number, userId: number, createdAt?: Date) {
    db.prepare('INSERT OR IGNORE INTO likes (post_id, user_id, created_at) VALUES (?, ?, ?)').run(
      postId,
      userId,
      timestamp(createdAt)
    )
  }

  async unlike(postId: number, userId: number) {
    return db.prepare('DELETE FROM likes WHERE post_id = ? AND user_id = ?').run(postId, userId).changes
  }

  // The like count of each post, and whether userId liked it, in one query.
  // Posts without likes are in the map too.
  async summarize(postIds: number[], userId: number) {
    const summaries = new Map<number, LikeSummary>(postIds.map(id => [id, { likeCount: 0, liked: false }]))

    if (postIds.length === 0) {
      return summaries
    }

    const rows = db
      .prepare(
        `SELECT post_id, COUNT(*) AS like_count, MAX(user_id = ?) AS liked
         FROM likes
         WHERE post_id IN (SELECT value FROM json_each(?))
         GROUP BY post_id`
      )
      .all(userId, JSON.stringify(postIds)) as { post_id: number; like_count: number; liked: number }[]

    for (const row of rows) {
      summaries.set(row.post_id, { likeCount: row.like_count, liked: row.liked === 1 })
    }

    return summaries
  }
}

export default new LikeRepository()
