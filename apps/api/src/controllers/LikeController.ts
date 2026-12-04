import PostRepository from '../repositories/PostRepository.ts'
import LikeRepository from '../repositories/LikeRepository.ts'
import NotFoundError from '../exceptions/NotFoundError.ts'
import type { AuthenticatedRequest, Response } from '../utils/router.ts'

const findPost = async (postId: string) => {
  const post = await PostRepository.findById(Number(postId))

  if (!post) {
    throw new NotFoundError('Post not found')
  }

  return post
}

// Both actions are idempotent and answer with the post's like summary.
class LikeController {
  async store({ params, auth }: AuthenticatedRequest, response: Response) {
    const post = await findPost(params.post_id)

    await LikeRepository.like(post.id, auth.user.id)

    const summaries = await LikeRepository.summarize([post.id], auth.user.id)

    return response.json(summaries.get(post.id))
  }

  async destroy({ params, auth }: AuthenticatedRequest, response: Response) {
    const post = await findPost(params.post_id)

    await LikeRepository.unlike(post.id, auth.user.id)

    const summaries = await LikeRepository.summarize([post.id], auth.user.id)

    return response.json(summaries.get(post.id))
  }
}

export default new LikeController()
