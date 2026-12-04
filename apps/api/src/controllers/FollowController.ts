import UserRepository from '../repositories/UserRepository.ts'
import FollowRepository from '../repositories/FollowRepository.ts'
import UserNotFoundError from '../exceptions/UserNotFoundError.ts'
import ForbiddenError from '../exceptions/ForbiddenError.ts'
import type { AuthenticatedRequest, Response } from '../utils/router.ts'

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
}

export default new FollowController()
