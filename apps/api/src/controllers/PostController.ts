import PostRepository, { type PostWithRelations } from '../repositories/PostRepository.ts'
import LikeRepository from '../repositories/LikeRepository.ts'
import * as PostSerializer from '../serializers/PostSerializer.ts'
import NotFoundError from '../exceptions/NotFoundError.ts'
import UserNotFoundError from '../exceptions/UserNotFoundError.ts'
import UserRepository from '../repositories/UserRepository.ts'
import ForbiddenError from '../exceptions/ForbiddenError.ts'
import type { AuthenticatedRequest, Response } from '../utils/router.ts'
import type { PostBody } from '../validators/PostValidator.ts'

class PostController {
  async index({ auth }: AuthenticatedRequest, response: Response) {
    return PostController.withLikes(await PostRepository.list(), auth.user.id, response)
  }

  // The posts of the logged-in user and of the users they follow
  async timeline({ auth }: AuthenticatedRequest, response: Response) {
    return PostController.withLikes(await PostRepository.timeline(auth.user.id), auth.user.id, response)
  }

  // The posts of one user, for their profile
  async byUser({ params, auth }: AuthenticatedRequest, response: Response) {
    const user = await UserRepository.findById(Number(params.id))

    if (!user) {
      throw new UserNotFoundError()
    }

    return PostController.withLikes(await PostRepository.byUser(user.id), auth.user.id, response)
  }

  private static async withLikes(posts: PostWithRelations[], viewerId: number, response: Response) {
    const likes = await LikeRepository.summarize(
      posts.map(({ id }) => id),
      viewerId
    )

    return response.json(posts.map(post => PostSerializer.serialize({ ...post, ...likes.get(post.id) })))
  }

  async store({ body, auth }: AuthenticatedRequest<PostBody>, response: Response) {
    const post = await PostRepository.create({ text: body.text, userId: auth.user.id })

    return response.status(201).json(PostSerializer.serialize(post))
  }

  async show({ params, auth }: AuthenticatedRequest, response: Response) {
    const post = await PostRepository.findByIdWithOwnerAndComments(Number(params.id))

    if (!post) {
      throw new NotFoundError()
    }

    const likes = await LikeRepository.summarize([post.id], auth.user.id)

    return response.json(PostSerializer.serialize({ ...post, ...likes.get(post.id) }))
  }

  async update({ params, body, auth }: AuthenticatedRequest<PostBody>, response: Response) {
    const post = await PostRepository.findById(Number(params.id))

    if (!post) {
      throw new NotFoundError()
    }

    if (auth.user.id !== post.userId) {
      throw new ForbiddenError()
    }

    const updated = await PostRepository.update(post.id, { text: body.text })

    return response.json(PostSerializer.serialize(updated))
  }

  async destroy({ params, auth }: AuthenticatedRequest, response: Response) {
    const post = await PostRepository.findById(Number(params.id))

    if (!post) {
      throw new NotFoundError()
    }

    if (auth.user.id !== post.userId) {
      throw new ForbiddenError()
    }

    await PostRepository.remove(post.id)

    return response.status(204).json()
  }
}

export default new PostController()
