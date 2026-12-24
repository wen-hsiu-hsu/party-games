import type { ReviewPage } from './game'
import type { ReviewMsg } from './protocol'

/** What a player has of the chain the host is showing. `pages` is keyed by page index, oldest first, and never holds one past `page`. */
export type ReviewView = { chain: number; total: number; pageCount: number; page: number; pages: ReadonlyMap<number, ReviewPage> }

/**
 * Folds one `review` message into what the player already has (`null` before the first one).
 * The same chain keeps its earlier pages and drops any after the new page; another chain starts over.
 */
export function foldReview(view: ReviewView | null, msg: ReviewMsg): ReviewView {
  const kept = view?.chain === msg.chain ? [...view.pages].filter(([page]) => page < msg.page) : []
  const { chain, total, pageCount, page } = msg
  return { chain, total, pageCount, page, pages: new Map([...kept, [page, msg.content]]) }
}
