// src/Client/src/v2/ui/useFeedbackLink.ts
// 「感想を送る」を出すか（api/feedback.ts の fetchFeedbackLink）。分かるまでは出さない（hidden）。
import { useEffect, useState } from 'react'
import { fetchFeedbackLink, type FeedbackLink } from '../../api/feedback'

export function useFeedbackLink(): FeedbackLink {
  const [link, setLink] = useState<FeedbackLink>('hidden')
  useEffect(() => {
    let cancelled = false
    void fetchFeedbackLink().then(value => { if (!cancelled) setLink(value) })
    return () => { cancelled = true }
  }, [])
  return link
}
