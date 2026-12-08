import UserRepository from '../repositories/UserRepository.ts'
import FollowRepository from '../repositories/FollowRepository.ts'
import * as UserSerializer from '../serializers/UserSerializer.ts'
import UserNotFoundError from '../exceptions/UserNotFoundError.ts'
import ForbiddenError from '../exceptions/ForbiddenError.ts'
import type { AuthenticatedRequest, Request, Response } from '../utils/router.ts'
import { parsePage, paginate } from '../utils/pagination.ts'
import type { StoreUserBody, UpdateUserBody } from '../validators/UserValidator.ts'

class UserController {
  // One page of users, newest first, each with whether the logged-in user
  // follows them. ?q= keeps the users whose username contains it.
  async index(request: AuthenticatedRequest, response: Response) {
    const page = parsePage(request)
    const search = new URL(request.url, 'http://localhost').searchParams.get('q')?.trim()
    const users = paginate(await UserRepository.list(page, search), page, request, response)
    const followed = await FollowRepository.followedAmong(
      request.auth.user.id,
      users.map(user => user.id)
    )

    return response.json(users.map(user => ({ ...UserSerializer.serialize(user), following: followed.has(user.id) })))
  }

  async store({ body }: Request<StoreUserBody>, response: Response) {
    const user = await UserRepository.create(body)

    return response.status(201).json(UserSerializer.serialize(user))
  }

  async show({ params, auth }: AuthenticatedRequest, response: Response) {
    const user = await UserRepository.findById(Number(params.id))

    if (!user) {
      throw new UserNotFoundError()
    }

    const follows = await FollowRepository.summarize(user.id, auth.user.id)

    return response.json({ ...UserSerializer.serialize(user), ...follows })
  }

  async update({ params, body, auth }: AuthenticatedRequest<UpdateUserBody>, response: Response) {
    if (auth.user.id !== Number(params.id)) {
      throw new ForbiddenError()
    }

    const user = await UserRepository.findById(Number(params.id))

    if (!user) {
      throw new UserNotFoundError()
    }

    const { username, email, password, title } = body

    const updated = await UserRepository.update(user.id, { username, email, password, title })

    return response.json(UserSerializer.serialize(updated))
  }

  async destroy({ params, auth }: AuthenticatedRequest, response: Response) {
    if (auth.user.id !== Number(params.id)) {
      throw new ForbiddenError()
    }
    const user = await UserRepository.findById(Number(params.id))

    if (!user) {
      throw new UserNotFoundError()
    }

    await UserRepository.remove(user.id)

    return response.status(204).json()
  }
}

export default new UserController()
