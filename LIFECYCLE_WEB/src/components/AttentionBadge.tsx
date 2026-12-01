import './AttentionBadge.css'

export default function AttentionBadge({ count }: { count: number }) {
  return count > 0 ? <span className="attention-badge" aria-hidden="true">{count}</span> : null
}
