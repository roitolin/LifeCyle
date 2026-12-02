export function computeAgeFromDates(birth: Date | null, passing: Date | null): number | null {
  if (!birth || !passing || !Number.isFinite(birth.getTime()) || !Number.isFinite(passing.getTime())) return null

  const beforeBirthday = passing.getMonth() < birth.getMonth()
    || (passing.getMonth() === birth.getMonth() && passing.getDate() < birth.getDate())
  const age = passing.getFullYear() - birth.getFullYear() - Number(beforeBirthday)
  return age >= 0 ? age : null
}

export function parseDeceasedAge(value: string): number | null {
  if (value.trim() === '') return null
  const age = Number(value)
  return Number.isSafeInteger(age) && age >= 0 ? age : null
}
