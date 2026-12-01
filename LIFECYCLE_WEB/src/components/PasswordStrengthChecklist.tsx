import { getPasswordChecks } from '@/utils/passwordStrength'

export default function PasswordStrengthChecklist({ password, id }: { password: string; id?: string }) {
  const checks = getPasswordChecks(password)
  const passedCount = checks.filter((check) => check.met).length
  const level = password.length === 0 ? 0 : passedCount === checks.length ? 3 : passedCount >= 3 ? 2 : 1
  const tone = level === 3 ? 'strong' : level === 2 ? 'medium' : level === 1 ? 'weak' : 'empty'
  const label = level === 3 ? 'Strong' : level === 2 ? 'Medium' : level === 1 ? 'Weak' : 'Not started'

  return (
    <section id={id} className={`password-strength-card is-${tone}`} aria-live="polite">
      <div className="password-strength-heading">
        <strong>Password strength</strong>
        <span>{label}</span>
      </div>
      <div
        className="password-strength-track"
        role="meter"
        aria-label="Password strength"
        aria-valuemin={0}
        aria-valuemax={checks.length}
        aria-valuenow={passedCount}
        aria-valuetext={`${label}: ${passedCount} of ${checks.length} checks met`}
      >
        {[1, 2, 3].map((segment) => (
          <span key={segment} className={`password-strength-segment${segment <= level ? ' is-active' : ''}`} />
        ))}
      </div>
      <ul className="password-requirements">
        {checks.map((check) => (
          <li key={check.id} className={check.met ? 'is-met' : ''}>
            <span className="password-requirement-icon" aria-hidden="true">{check.met ? '\u2713' : '\u00d7'}</span>
            <span>{check.label}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}
