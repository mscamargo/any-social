import validate from '../utils/validate.ts'

class LikeValidator {
  // Liking and unliking only take the post's ID
  post() {
    return validate({
      params: {
        post_id: { type: 'number', required: true }
      }
    })
  }
}

export default new LikeValidator()
