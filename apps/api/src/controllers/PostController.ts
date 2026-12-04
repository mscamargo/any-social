import PostRepository, { type PostWithRelations } from '../repositories/PostRepository.ts'
import LikeRepository from '../repositories/LikeRepository.ts'
import CommentRepository from '../repositories/CommentRepository.ts'
import * as PostSerializer from '../serializers/PostSerializer.ts'
import NotFoundError from '../exceptions/NotFoundError.ts'
import UserNotFoundError from '../exceptions/UserNotFoundError.ts'
import UserRepository from '../repositories/UserRepository.ts'
import ForbiddenError from '../exceptions/ForbiddenError.ts'
import type { AuthenticatedRequest, Response } from '../utils/router.ts'
import type { PostBody } from '../validators/PostValidator.ts'
import { parsePage, paginate, type Page } from '../utils/pagination.ts'

class PostController {
  async index(request: AuthenticatedRequest, response: Response) {
    const page = parsePage(request)

    return PostController.respond(await PostRepository.list(page), page, request, response)
  }

  // The posts of the logged-in user and of the users they follow
  async timeline(request: AuthenticatedRequest, response: Response) {
    const page = parsePage(request)

    return PostController.respond(await PostRepository.timeline(request.auth.user.id, page), page, request, response)
  }

  // The posts of one user, for their profile
  async byUser(request: AuthenticatedRequest, response: Response) {
    const page = parsePage(request)
    const user = await UserRepository.findById(Number(request.params.id))

    if (!user) {
      throw new UserNotFoundError()
    }

    return PostController.respond(await PostRepository.byUser(user.id, page), page, request, response)
  }

  // The posts one user likes, most recent like first, for their profile
  async likedByUser(request: AuthenticatedRequest, response: Response) {
    const page = parsePage(request)
    const user = await UserRepository.findById(Number(request.params.id))

    if (!user) {
      throw new UserNotFoundError()
    }

    return PostController.respond(await PostRepository.likedBy(user.id, page), page, request, response, post => ({
      createdAt: post.likedAt,
      id: post.id
    }))
  }

  // Answers with one page of posts, each with its like count, whether the
  // logged-in user likes it and its comment count. cursorOf gives the time
  // and ID the list is ordered by (see paginate()).
  private static async respond<T extends PostWithRelations>(
    rows: T[],
    page: Page,
    request: AuthenticatedRequest,
    response: Response,
    cursorOf?: (post: T) => { createdAt: Date; id: number }
  ) {
    const viewerId = request.auth.user.id
    const posts = paginate(rows, page, request, response, cursorOf)
    const ids = posts.map(({ id }) => id)
    const [likes, commentCounts] = await Promise.all([
      LikeRepository.summarize(ids, viewerId),
      CommentRepository.countByPosts(ids)
    ])

    return response.json(
      posts.map(post =>
        PostSerializer.serialize({ ...post, ...likes.get(post.id), commentCount: commentCounts.get(post.id) })
      )
    )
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

    return response.json(
      PostSerializer.serialize({ ...post, ...likes.get(post.id), commentCount: post.comments.length })
    )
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
