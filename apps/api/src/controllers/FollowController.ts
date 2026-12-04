import UserRepository from '../repositories/UserRepository.ts'
import FollowRepository from '../repositories/FollowRepository.ts'
import UserNotFoundError from '../exceptions/UserNotFoundError.ts'
import ForbiddenError from '../exceptions/ForbiddenError.ts'
import * as UserSerializer from '../serializers/UserSerializer.ts'
import type { AuthenticatedRequest, Response } from '../utils/router.ts'
import { parsePage, paginate } from '../utils/pagination.ts'

const findUser = async (id: string) => {
  const user = await UserRepository.findById(Number(id))

  if (!user) {
    throw new UserNotFoundError()
  }

  return user
}

// Both actions are idempotent and answer with the followed user's follow
// summary.
class FollowController {
  async store({ params, auth }: AuthenticatedRequest, response: Response) {
    const user = await findUser(params.id)

    if (user.id === auth.user.id) {
      throw new ForbiddenError('You cannot follow yourself')
    }

    await FollowRepository.follow(auth.user.id, user.id)

    return response.json(await FollowRepository.summarize(user.id, auth.user.id))
  }

  async destroy({ params, auth }: AuthenticatedRequest, response: Response) {
    const user = await findUser(params.id)

    await FollowRepository.unfollow(auth.user.id, user.id)

    return response.json(await FollowRepository.summarize(user.id, auth.user.id))
  }

  // The users who follow the user, most recent follow first
  async followers(request: AuthenticatedRequest, response: Response) {
    return FollowController.list('followers', request, response)
  }

  // The users the user follows, most recent follow first
  async following(request: AuthenticatedRequest, response: Response) {
    return FollowController.list('following', request, response)
  }

  // Answers with one page of users, each with whether the logged-in user
  // follows them
  private static async list(direction: 'followers' | 'following', request: AuthenticatedRequest, response: Response) {
    const page = parsePage(request)
    const user = await findUser(request.params.id)
    const rows = await FollowRepository.list(user.id, direction, page)
    const shown = paginate(rows, page, request, response, ({ user, followedAt }) => ({
      createdAt: followedAt,
      id: user.id
    }))
    const followed = await FollowRepository.followedAmong(
      request.auth.user.id,
      shown.map(({ user }) => user.id)
    )

    return response.json(
      shown.map(({ user }) => ({ ...UserSerializer.serialize(user), following: followed.has(user.id) }))
    )
  }
}

export default new FollowController()
