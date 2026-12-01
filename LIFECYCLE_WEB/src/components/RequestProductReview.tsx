import { useEffect, useRef, useState, type FormEvent } from 'react'
import { supabase } from '@/lib/supabase'
import './RequestProductReview.css'

type RequestProductReviewProps = {
  productId: string
  shopId: string
  viewerId: string
  displayName?: string | null
  focusOnMount: boolean
}

export default function RequestProductReview({ productId, shopId, viewerId, displayName, focusOnMount }: RequestProductReviewProps) {
  const heading = useRef<HTMLHeadingElement>(null)
  const [productName, setProductName] = useState('')
  const [rating, setRating] = useState(0)
  const [feedback, setFeedback] = useState('')
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null)
  const productKey = `${shopId}:${productId}`
  const ratingId = `${productKey}_${viewerId}`

  useEffect(() => {
    let cancelled = false
    async function loadReview() {
      const [{ data: product }, { data: savedRating }] = await Promise.all([
        supabase.from('funeral_products').select('name').eq('id', productId).eq('shopId', shopId).eq('active', true).maybeSingle(),
        supabase.from('funeral_product_ratings').select('rating').eq('id', ratingId).maybeSingle(),
      ])
      if (cancelled || !product) return
      setRating(savedRating?.rating ?? 0)
      setProductName(product.name || 'Purchased product')
    }
    void loadReview()
    return () => { cancelled = true }
  }, [productId, shopId, ratingId])

  useEffect(() => {
    if (!focusOnMount || !productName) return
    heading.current?.focus({ preventScroll: true })
    heading.current?.parentElement?.scrollIntoView({ block: 'start' })
  }, [focusOnMount, productName])

  async function submitReview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!rating || saving) return
    setSaving(true)
    setMessage(null)
    let ratingSaved = false
    try {
      const { data: { user } } = await supabase.auth.getUser()
      if (user?.id !== viewerId) throw new Error('Session changed')
      const reviewer = {
        productKey,
        productId,
        shopId,
        userId: viewerId,
        userEmail: user.email ?? null,
        displayName: displayName && displayName !== user.email ? displayName : 'Customer',
      }
      const { error: ratingError } = await supabase.from('funeral_product_ratings').upsert({
        ...reviewer,
        id: ratingId,
        rating,
        updatedAt: new Date().toISOString(),
      })
      if (ratingError) throw ratingError
      ratingSaved = true

      if (feedback.trim()) {
        const { error: feedbackError } = await supabase.from('funeral_product_feedback').insert({
          ...reviewer,
          feedback: feedback.trim(),
          ratingSnapshot: rating,
        })
        if (feedbackError) throw feedbackError
        setFeedback('')
      }
      setMessage({ text: 'Your review was saved.' })
    } catch {
      setMessage({ text: ratingSaved ? 'Your rating was saved. Try submitting your comment again.' : 'Could not save your review. Try again.', error: true })
    } finally {
      setSaving(false)
    }
  }

  if (!productName) return null

  return (
    <section className="requests-product-review" id="product-review" aria-labelledby="product-review-title">
      <h3 id="product-review-title" ref={heading} tabIndex={-1}>Review product</h3>
      <p>{productName}</p>
      <form onSubmit={submitReview}>
        <fieldset disabled={saving}>
          <legend>Your rating</legend>
          <div className="requests-review-stars">
            {[1, 2, 3, 4, 5].map(value => (
              <label key={value} className={value <= rating ? 'is-filled' : undefined}>
                <input
                  type="radio"
                  name="product-rating"
                  value={value}
                  checked={rating === value}
                  onChange={() => setRating(value)}
                  aria-label={`${value} ${value === 1 ? 'star' : 'stars'}`}
                />
                <span aria-hidden="true">{value <= rating ? '\u2605' : '\u2606'}</span>
              </label>
            ))}
          </div>
          <label htmlFor="product-review-feedback">Comment (optional)</label>
          <textarea id="product-review-feedback" rows={3} value={feedback} onChange={event => setFeedback(event.target.value)} />
        </fieldset>
        <button type="submit" className="requests-submit-btn" disabled={saving || !rating}>
          {saving ? 'Saving…' : 'Save review'}
        </button>
        {message && <p className="requests-review-message" role={message.error ? 'alert' : 'status'}>{message.text}</p>}
      </form>
    </section>
  )
}
