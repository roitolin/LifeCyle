const PASSWORD_SYMBOLS = "!@#$%^&*()_+-=[]{};'\\:\"|<>?,./`~"
const PASSWORD_REQUIREMENTS = [
  { id: 'length', label: 'At least 8 characters', test: (value: string) => value.length >= 8 },
  { id: 'lowercase', label: 'One lowercase letter (a-z)', test: (value: string) => /[a-z]/.test(value) },
  { id: 'uppercase', label: 'One uppercase letter (A-Z)', test: (value: string) => /[A-Z]/.test(value) },
  { id: 'number', label: 'One number (0-9)', test: (value: string) => /[0-9]/.test(value) },
  { id: 'symbol', label: 'One special character (!@#$...)', test: (value: string) => Array.from(value).some((character) => PASSWORD_SYMBOLS.includes(character)) },
] as const

export function getPasswordChecks(value: string) {
  return PASSWORD_REQUIREMENTS.map((requirement) => ({
    id: requirement.id,
    label: requirement.label,
    met: requirement.test(value),
  }))
}

export function isStrongPassword(value: string): boolean {
  return PASSWORD_REQUIREMENTS.every((requirement) => requirement.test(value))
}
