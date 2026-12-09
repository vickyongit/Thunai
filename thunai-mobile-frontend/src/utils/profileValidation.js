export const PHONE_RE = /^\+?\d{10,15}$/
export const PASSWORD_RE = /^(?=.*[A-Za-z])(?=.*\d).{8,}$/

export const LANGUAGE_OPTIONS = [
  { value: 'en', label: 'English' },
  { value: 'ta', label: 'Tamil' },
]

export const GENDER_OPTIONS = [
  { value: '', label: 'Not specified' },
  { value: 'prefer_not_to_say', label: 'Prefer not to say' },
  { value: 'male', label: 'Male' },
  { value: 'female', label: 'Female' },
  { value: 'other', label: 'Other' },
]

export function createInitialProfileForm(user = null) {
  return {
    name: user?.name || '',
    phone: user?.phone || '',
    age: user?.age !== null && user?.age !== undefined ? String(user.age) : '',
    gender: user?.gender || '',
    language: user?.language === 'ta' ? 'ta' : 'en',
  }
}

export function validateProfileForm(form) {
  const errors = {}
  const name = String(form.name || '').trim()
  const phone = String(form.phone || '').trim()
  const ageStr = String(form.age || '').trim()

  if (!name || name.length < 2 || name.length > 60) {
    errors.name = 'Name must be 2–60 characters.'
  }

  if (phone && !PHONE_RE.test(phone)) {
    errors.phone = 'Phone must be 10–15 digits, optionally starting with +.'
  }

  if (ageStr) {
    const ageNum = Number(ageStr)
    if (!/^\d+$/.test(ageStr) || ageNum < 1 || ageNum > 120) {
      errors.age = 'Age must be between 1 and 120.'
    }
  }

  if (!['en', 'ta'].includes(form.language)) {
    errors.language = 'Select a supported language.'
  }

  return errors
}

export function buildProfilePayload(form) {
  const phone = String(form.phone || '').trim()
  const ageStr = String(form.age || '').trim()

  return {
    name: String(form.name || '').trim(),
    phone: phone || null,
    age: ageStr ? Number(ageStr) : null,
    gender: form.gender || null,
    language: form.language === 'ta' ? 'ta' : 'en',
  }
}

export function validateChangePasswordForm({ currentPassword, newPassword }) {
  const errors = {}
  if (!currentPassword) {
    errors.currentPassword = 'Current password is required.'
  }
  if (!newPassword) {
    errors.newPassword = 'New password is required.'
  } else if (!PASSWORD_RE.test(newPassword)) {
    errors.newPassword = 'Min 8 chars with at least 1 letter and 1 number.'
  }
  return errors
}
