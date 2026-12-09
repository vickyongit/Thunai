const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/
const PASSWORD_RE = /^(?=.*[A-Za-z])(?=.*\d).{8,}$/

export function validateLoginForm({ email, password }) {
  const errors = {}
  const trimmedEmail = String(email || '').trim()

  if (!trimmedEmail) {
    errors.email = 'Email is required.'
  } else if (!EMAIL_RE.test(trimmedEmail)) {
    errors.email = 'Enter a valid email address.'
  }

  if (!password) {
    errors.password = 'Password is required.'
  }

  return errors
}

export function validateSignupForm({ name, email, password, termsAccepted }) {
  const errors = {}
  const trimmedName = String(name || '').trim()
  const trimmedEmail = String(email || '').trim()

  if (!trimmedName || trimmedName.length < 2 || trimmedName.length > 60) {
    errors.name = 'Name must be 2–60 characters.'
  }

  if (!trimmedEmail) {
    errors.email = 'Email is required.'
  } else if (!EMAIL_RE.test(trimmedEmail)) {
    errors.email = 'Enter a valid email address.'
  }

  if (!password) {
    errors.password = 'Password is required.'
  } else if (!PASSWORD_RE.test(password)) {
    errors.password = 'Password must be at least 8 characters with 1 letter and 1 number.'
  }

  if (!termsAccepted) {
    errors.termsAccepted = 'You must agree to the Terms of Service and Privacy Policy.'
  }

  return errors
}
