import * as UserSerializer from './UserSerializer.ts'
import * as CommentSerializer from './CommentSerializer.ts'
import type { PostWithRelations } from '../repositories/PostRepository.ts'
import type { LikeSummary } from '../repositories/LikeRepository.ts'

// owner, comments, the like summary and commentCount are only output when the post was
// loaded with them.
export const serialize = ({
  id,
  text,
  userId,
  createdAt,
  updatedAt,
  owner,
  comments,
  likeCount,
  liked,
  commentCount
}: PostWithRelations & Partial<LikeSummary> & { commentCount?: number }) => ({
  id,
  text,
  userId,
  createdAt,
  updatedAt,
  ...(likeCount !== undefined && { likeCount, liked }),
  ...(commentCount !== undefined && { commentCount }),
  ...(owner && { owner: UserSerializer.serialize(owner) }),
  ...(comments && { comments: comments.map(CommentSerializer.serialize) })
})
