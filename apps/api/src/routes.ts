import Router from './utils/router.ts'

import authMiddleware from './middlewares/auth.ts'

import UserValidator from './validators/UserValidator.ts'
import PostValidator from './validators/PostValidator.ts'
import CommentValidator from './validators/CommentValidator.ts'
import LikeValidator from './validators/LikeValidator.ts'
import FollowValidator from './validators/FollowValidator.ts'

import AuthenticationController from './controllers/AuthenticationController.ts'
import UserController from './controllers/UserController.ts'
import PostController from './controllers/PostController.ts'
import CommentController from './controllers/CommentController.ts'
import LikeController from './controllers/LikeController.ts'
import FollowController from './controllers/FollowController.ts'

const routes = new Router()

/**
 * Public routes
 */
routes.post('/login', AuthenticationController.store)
routes.post('/users', UserValidator.store(), UserController.store)

/**
 * Private routes
 */
routes.use(authMiddleware)

// Users
routes.get('/users', UserController.index)
routes.get('/users/:id', UserController.show)
routes.put('/users/:id', UserValidator.update(), UserController.update)
routes.delete('/users/:id', UserValidator.delete(), UserController.destroy)

// Follows
routes.put('/users/:id/follow', FollowValidator.user(), FollowController.store)
routes.delete('/users/:id/follow', FollowValidator.user(), FollowController.destroy)
routes.get('/users/:id/followers', FollowValidator.user(), FollowController.followers)
routes.get('/users/:id/following', FollowValidator.user(), FollowController.following)

// A user's posts
routes.get('/users/:id/posts', UserValidator.posts(), PostController.byUser)

// The posts a user likes
routes.get('/users/:id/likes', UserValidator.posts(), PostController.likedByUser)

// Posts
routes.get('/posts', PostController.index)
routes.post('/posts', PostValidator.store(), PostController.store)

// Timeline
routes.get('/timeline', PostController.timeline)

routes.get('/posts/:id', PostController.show)
routes.put('/posts/:id', PostValidator.update(), PostController.update)
routes.delete('/posts/:id', PostValidator.delete(), PostController.destroy)

// Comments
routes.get('/posts/:post_id/comments', CommentController.index)
routes.post('/posts/:post_id/comments', CommentValidator.store(), CommentController.store)

routes.put('/posts/:post_id/comments/:id', CommentValidator.update(), CommentController.update)
routes.delete('/posts/:post_id/comments/:id', CommentValidator.delete(), CommentController.destroy)

// Likes
routes.put('/posts/:post_id/like', LikeValidator.post(), LikeController.store)
routes.delete('/posts/:post_id/like', LikeValidator.post(), LikeController.destroy)

export default routes
