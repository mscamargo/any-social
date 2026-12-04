import * as UserSerializer from './UserSerializer.ts'
import * as CommentSerializer from './CommentSerializer.ts'
import type { PostWithRelations } from '../repositories/PostRepository.ts'
import type { LikeSummary } from '../repositories/LikeRepository.ts'

// owner, comments and the like summary are only output when the post was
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
  liked
}: PostWithRelations & Partial<LikeSummary>) => ({
  id,
  text,
  userId,
  createdAt,
  updatedAt,
  ...(likeCount !== undefined && { likeCount, liked }),
  ...(owner && { owner: UserSerializer.serialize(owner) }),
  ...(comments && { comments: comments.map(CommentSerializer.serialize) })
})
