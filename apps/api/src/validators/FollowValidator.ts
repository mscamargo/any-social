import validate from '../utils/validate.ts'

class FollowValidator {
  // Following and unfollowing only take the user's ID
  user() {
    return validate({
      params: {
        id: { type: 'number', required: true }
      }
    })
  }
}

export default new FollowValidator()
