import type { DashboardSection } from '../state/prefs'

/** Sekcje zajmujące całą szerokość; pozostałe układane są w pary kolumn (7 + 5). */
const FULL: DashboardSection[] = ['summary', 'due', 'quickEntry', 'quick', 'reports']
/** Małe karty, które mogą stać jedna pod drugą w prawej kolumnie. */
const SMALL: DashboardSection[] = ['upcoming', 'budgets', 'goals', 'debts']

interface Block {
  full: boolean
  ids: DashboardSection[]
  right: DashboardSection[]
}

/** Układa widoczne sekcje w wiersze siatki według kolejności wybranej przez użytkownika. */
export function layoutBlocks(visible: DashboardSection[]): Block[] {
  const out: Block[] = []
  let i = 0
  while (i < visible.length) {
    const id = visible[i]
    if (FULL.includes(id)) {
      out.push({ full: true, ids: [id], right: [] })
      i++
      continue
    }
    const right: DashboardSection[] = []
    let j = i + 1
    if (j < visible.length && !FULL.includes(visible[j])) {
      right.push(visible[j])
      j++
      // Kolejne małe karty dokładamy pod spodem w prawej kolumnie.
      while (SMALL.includes(right[right.length - 1]) && j < visible.length && SMALL.includes(visible[j])) {
        right.push(visible[j])
        j++
      }
    }
    out.push({ full: false, ids: [id], right })
    i = j
  }
  return out
}
