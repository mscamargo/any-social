import db from '../../src/database/connection.ts'

// Children before parents, so no delete trips a foreign key.
const TABLES = ['follows', 'likes', 'comments', 'posts', 'users']

export default () => {
  for (const table of TABLES) {
    db.exec(`DELETE FROM ${table}`)
  }
}
