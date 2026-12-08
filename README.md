# any-social
Simple RESTful API similar to Twitter: users write posts, comment on them, like them and follow each other

## Repository layout
This is a monorepo managed with [pnpm workspaces](https://pnpm.io/workspaces) and [Turborepo](https://turborepo.com/):

- `apps/api`: the REST API (`@any-social/api`)
- `apps/*`: other applications, such as a web front end
- `packages/*`: code shared between apps

Commands run from the repository root fan out to every workspace through Turbo:

- `pnpm dev`: start every app in development mode
- `pnpm typecheck`: type-check every workspace
- `pnpm test`: run every workspace's tests
- `pnpm lint` / `pnpm format`: run [Biome](https://biomejs.dev/) over the whole repository

Turbo caches `typecheck` and `test`, so running them again without changes replays the previous result. To run a command in a single workspace, use `pnpm --filter`, e.g. `pnpm --filter @any-social/api migrate`.

## Running this project
This project requires Node.js 24 or newer and pnpm. Both versions are pinned in `.tool-versions`, so with [mise](https://mise.jdx.dev/) installed, run `mise install` in the project folder to get them. The pnpm version is also pinned in the `packageManager` field of `package.json`.

1. Clone this repository
2. Run `apps/api/bin/setup`. It installs dependencies for the whole workspace, copies `apps/api/.env.example` to `apps/api/.env` (unless you already have one) and creates the schema
3. Run `pnpm dev` to start the development server (or `apps/api/bin/server` without auto-reload)

This project uses SQLite as its development and test database. The dev server stores data in `apps/api/database.sqlite`; set `DB_STORAGE` in `apps/api/.env` to use a different file.

The scripts in `apps/api/bin/` work from any directory and always run inside `apps/api`. The API's `start`, `dev`, `migrate` and `test` package scripts call them too (`pnpm --filter @any-social/api <script>`).

The `.env` file is loaded by Node itself (`--env-file-if-exists`), so it only applies when you go through the `bin/` scripts. Variables already set in your shell take precedence over `.env`.

Settings are read in `apps/api/src/config/env.ts`. An empty value counts as unset, and the server refuses to start when a value is invalid (e.g. a `PORT` that isn't a number). `SECRET_KEY` signs the auth tokens: outside production it falls back to a default, but with `NODE_ENV=production` the server won't start without one.

The code is TypeScript, run directly by Node: Node strips the type annotations as it loads each file, so there's no build step. That only works for TypeScript syntax that can simply be erased, so enums, namespaces and constructor parameter properties are out (`tsc` rejects them). Imports name the `.ts` file, as in `import db from './connection.ts'`. Node doesn't check the types; run `pnpm typecheck` (`tsc`) for that. CI runs it on every pull request.

The app talks to SQLite through Node's built-in [`node:sqlite`](https://nodejs.org/api/sqlite.html) module, so there's no database driver to install or compile.

Migrations are plain `.sql` files in `apps/api/src/database/migrations`, applied in file name order by `bin/migrate`, which records each one in the `migrations` table. A database migrated by Knex is picked up as is: the first `bin/migrate` copies its `knex_migrations` history into `migrations` and drops the Knex tables, without re-running anything. If you have a `database.sqlite` or `test.sqlite` created by the old Sequelize migrations, delete it (and run `bin/migrate` again for the dev database): the runner doesn't read Sequelize's migration history.

## Testing
_In this release, the tests were designed to run with the SQLite database_

- Run all tests: `pnpm test` (or `apps/api/bin/test`)
- Run some test files: `apps/api/bin/test __tests__/integration/posts.test.ts` (paths are relative to `apps/api`)

Tests use their own SQLite file, `apps/api/test.sqlite`, so they never touch your development data. `bin/test` resets that file's schema before every run (dropping every table and re-applying all migrations), so a run that failed and left it migrated doesn't break the next one.

`bin/test` doesn't load the `.env` file, so a `DB_STORAGE` set there for development doesn't apply to tests. To run tests against a different file, set it on the command line, e.g. `DB_STORAGE=other.sqlite pnpm test`. Turbo includes `DB_STORAGE` in the cache key, so changing it reruns the tests.

## Contributing
See [CONTRIBUTING.md](CONTRIBUTING.md) for the branch and pull request workflow. Commit messages follow [Conventional Commits](https://www.conventionalcommits.org/), e.g. `feat(api): add a health check endpoint`; a git hook and a CI job check them.

## Docs
The API is documented in [`apps/api/openapi.json`](apps/api/openapi.json), an [OpenAPI 3.1](https://spec.openapis.org/oas/v3.1.0) spec.

The API serves it with [Swagger UI](https://swagger.io/tools/swagger-ui/) at `/docs`, e.g. http://localhost:3000/docs with `pnpm dev`. No token is needed to open it. "Try it out" sends requests to the server you opened the page on; for private routes, get a token from `POST /login` and paste it into **Authorize**. Swagger UI comes from the `swagger-ui-dist` package, so the page works offline and loads nothing from a CDN. Its `@scarf/scarf` dependency, which reports installs, is kept from running through `allowBuilds` in `pnpm-workspace.yaml`.

To browse the spec without running the API, open it in the [Swagger Editor](https://editor.swagger.io/?url=https://raw.githubusercontent.com/mscamargo/any-social/master/apps/api/openapi.json) (that link shows the spec on `master`), or paste the file into any other OpenAPI viewer.

The tests keep the spec honest: `apps/api/__tests__/integration/openapi.test.ts` fails when a route in `apps/api/src/routes.ts` is missing from the spec (or the spec lists one that doesn't exist), and it and `response-contract.test.ts` check the responses they get against the schema the spec gives for their status code. The checker in `apps/api/__tests__/utils/openapi.ts` only understands the schema keywords the spec already uses (`type`, `properties`, `required`, `additionalProperties`, `items`, `format: date-time`, `minLength`, `maxLength` and local `$ref`s), so stick to those or extend it.

### Response format
All JSON response keys are camelCase:

- User: `id`, `username`, `email`, `title`, `createdAt`, `updatedAt` (`POST /login` adds `token`; `GET /users` adds `following`; `GET /users/:id` adds `followerCount`, `followingCount` and `following`; `GET /users/:id/followers` and `GET /users/:id/following` add `following`)
- Post: `id`, `text`, `userId`, `createdAt`, `updatedAt` (`GET /posts`, `GET /timeline`, `GET /users/:id/posts` and `GET /users/:id/likes` add `likeCount`, `liked`, `commentCount` and `owner`; `GET /posts/:id` adds `likeCount`, `liked`, `commentCount`, `owner` and `comments`)
- Users (`GET /users`): every user, newest first. `?q=` keeps the users whose username contains it, ignoring case (e.g. `?q=jan` finds `jane` and `Janet`), to search for people to follow. `following` says whether the logged-in user follows each of them
- Timeline (`GET /timeline`): the posts of the logged-in user and of the users they follow, newest first
- User posts (`GET /users/:id/posts`): the posts of one user, newest first, for their profile. `404` if the user doesn't exist
- User likes (`GET /users/:id/likes`): the posts the user likes, most recent like first, for the Likes tab of their profile. `404` if the user doesn't exist
- Followers (`GET /users/:id/followers`) and followees (`GET /users/:id/following`): the users who follow the user, or whom the user follows, most recent follow first. `following` says whether the logged-in user follows each of them. `404` if the user doesn't exist
- Pagination (`GET /users`, `GET /posts`, `GET /timeline`, `GET /users/:id/posts`, `GET /users/:id/likes`, `GET /users/:id/followers` and `GET /users/:id/following`): a page holds 20 items, or `?limit=` items (1 to 100). When there are more, the `Link` header gives the URL of the next page, e.g. `</timeline?limit=20&cursor=…>; rel="next"`, keeping other parameters such as `q`; the last page has no `Link` header. The cursor is opaque: follow the link instead of building it. An invalid `limit` or `cursor` is a `400`. The header is exposed to browsers through CORS
- Comment count: `commentCount`, the number of comments on the post
- Text length: the `text` of a post or a comment is 2 to 280 characters long. A longer one is a `400`
- Like summary (`PUT` and `DELETE /posts/:post_id/like`): `likeCount`, the number of users who like the post, and `liked`, whether the logged-in user does
- Follow summary (`PUT` and `DELETE /users/:id/follow`): `followerCount`, the number of users who follow the user, `followingCount`, the number of users they follow, and `following`, whether the logged-in user follows them. Users can't follow themselves (`403`)
- Comment: `id`, `text`, `postId`, `userId`, `createdAt`, `updatedAt` (`GET /posts/:post_id/comments` adds `owner`)

IDs are always numbers. URL parameters such as `:post_id` are unchanged.

### Breaking changes
The response format changed in a way that breaks existing clients:

- `user_id` is now `userId` and `post_id` is now `postId`.
- Posts no longer include the duplicate `UserId` key, and comments no longer include the duplicate `PostId` key.
- `POST /posts/:post_id/comments` returns `postId` as a number. It used to return `post_id` as a string (`"1"`).
