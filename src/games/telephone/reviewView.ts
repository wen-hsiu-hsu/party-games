import type { ReviewPage } from './game'
import type { ReviewMsg } from './protocol'

/**
 * What a player has of the chain the host is showing. `pages` is keyed by page index, oldest first, and never holds one past `page`.
 * `term` and `seq` are those of the newest message folded in; they decide where the screen is.
 */
export type ReviewView = {
  chain: number
  total: number
  pageCount: number
  page: number
  term: number
  seq: number
  pages: ReadonlyMap<number, ReviewPage>
}

/**
 * Folds one `review` message into what the player already has (`null` before the first one).
 * The same chain keeps its earlier pages and drops any after the new page; another chain starts over.
 * A message older than what the screen shows (a big page travels in parts, and a small one sent after it can overtake it)
 * never moves the screen. It only fills in a page of the same chain that is missing before the current one.
 */
export function foldReview(view: ReviewView | null, msg: ReviewMsg): ReviewView {
  if (view && (msg.term < view.term || (msg.term === view.term && msg.seq < view.seq))) {
    if (msg.chain !== view.chain || msg.page >= view.page || view.pages.has(msg.page)) return view
    const pages = [...view.pages, [msg.page, msg.content] as const].sort((a, b) => a[0] - b[0])
    return { ...view, pages: new Map(pages) }
  }
  const kept = view?.chain === msg.chain ? [...view.pages].filter(([page]) => page < msg.page) : []
  const { chain, total, pageCount, page, term, seq } = msg
  return { chain, total, pageCount, page, term, seq, pages: new Map([...kept, [page, msg.content]]) }
}
