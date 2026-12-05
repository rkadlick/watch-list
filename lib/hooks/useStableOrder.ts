import { useMemo, useRef } from "react";

/**
 * Keeps the order of `items` stable while the user works in a view, so an
 * edit that changes an item's sort key (e.g. marking an episode under
 * "Recently updated") doesn't yank the card to the top mid-scroll.
 *
 * The order captured when `resetKey` last changed is reused: items already
 * seen keep their relative order, while items new since then take their
 * place from the fresh sort. Change `resetKey` (list, sort, filter, tab) to
 * re-sort for real.
 */
export function useStableOrder<T extends { _id: string }>(
  items: T[] | undefined,
  resetKey: string
): T[] | undefined {
  const frozen = useRef<{ key: string; rank: Map<string, number> } | null>(null);

  return useMemo(() => {
    if (!items) return undefined;

    if (!frozen.current || frozen.current.key !== resetKey) {
      frozen.current = {
        key: resetKey,
        rank: new Map(items.map((item, i) => [item._id, i])),
      };
      return items;
    }

    const { rank } = frozen.current;
    // Known items, in their frozen order, fill the slots known items occupy
    // in the fresh sort; new items stay where the fresh sort put them.
    const known = items
      .filter((item) => rank.has(item._id))
      .sort((a, b) => rank.get(a._id)! - rank.get(b._id)!);
    let next = 0;
    return items.map((item) => (rank.has(item._id) ? known[next++] : item));
  }, [items, resetKey]);
}
