/** Spelregels: kaarten, uitslag, microfoon en prijsuitreiking. */

// Twee kaartenreeksen, elk met het vraagteken. Daarnaast kan iedereen een eigen getal invullen.
// zuiver: echte Fibonacci t/m 55. afgerond: de veelgebruikte variant die na 13 doorgaat met 20, 30, 50.
export type DeckKind = 'zuiver' | 'afgerond'
export const DECKS: Record<DeckKind, string[]> = {
  zuiver: ['0', '1', '2', '3', '5', '8', '13', '21', '34', '55', '?'],
  afgerond: ['0', '1', '2', '3', '5', '8', '13', '20', '30', '50', '?'],
}
export const deckOf = (kind?: string | null): string[] => DECKS[kind === 'afgerond' ? 'afgerond' : 'zuiver']
const numsOf = (deck: string[]) => deck.filter((v) => v !== '?').map(Number)

/** Eigen getal: 0 t/m 999, eventueel met één decimaal (2,5). Opgeslagen met een punt, hooguit 3 tekens. */
export function parseCustom(input: string): string | null {
  const t = input.trim().replace(',', '.')
  if (!/^\d{1,3}(\.\d)?$/.test(t)) return null
  const n = Number(t)
  if (!Number.isFinite(n) || n < 0 || n > 999) return null
  const v = String(n) // "05" -> "5", "2.0" -> "2"
  return v.length <= 3 ? v : null
}
/** Zo tonen we een stem: met een komma, zoals we in Nederland gewend zijn. */
export const showValue = (v: string) => v.replace('.', ',')
export const MAX_PLAYERS = 12

export const pick = <T>(list: T[]): T => list[Math.floor(Math.random() * list.length)]

export interface Summary {
  avg: number
  median: number
  near: string
  consensus: boolean
}

/** Gemiddelde, mediaan en de kaart die het dichtst bij het gemiddelde ligt (bij gelijkspel de hogere). */
export function summarize(votes: Record<string, string>, deck: string[] = DECKS.zuiver): Summary | null {
  const vals = Object.values(votes)
    .filter((v) => v !== '?')
    .map(Number)
    .sort((a, b) => a - b)
  if (!vals.length) return null
  const avg = vals.reduce((s, n) => s + n, 0) / vals.length
  // Mediaan: de middelste waarde van de gesorteerde stemmen. Bij een even aantal zijn er twee
  // middelste; dan nemen we de hoogste, zodat de mediaan altijd een echte kaart is
  // (en bij twee spelers niet vanzelf gelijk is aan het gemiddelde).
  const mid = Math.floor(vals.length / 2)
  const median = vals[mid]
  const near = numsOf(deck).reduce((best, n) =>
    Math.abs(n - avg) < Math.abs(best - avg) || (Math.abs(n - avg) === Math.abs(best - avg) && n > best) ? n : best,
  )
  const consensus = vals.length > 1 && vals.every((n) => n === vals[0])
  return { avg, median, near: String(consensus ? vals[0] : near), consensus }
}

/**
 * Wie krijgt een microfoontje?
 * 1. Niemand bij consensus of als laag en hoog één kaart uit elkaar liggen.
 * 2. Elke kant (laag, hoog) hooguit één microfoon.
 * 3. De grootste groep hoeft niet uit te leggen.
 * 4. Zijn beide kanten de grootste groep (twee kampen), dan krijgt elke kant een woordvoerder.
 */
/** Vaste 'willekeurige' keuze op basis van een zaadje, zodat elk toestel dezelfde woordvoerder kiest. */
function pickSeeded<T>(list: T[], seed: string): T {
  let h = 2166136261
  for (const ch of seed) h = Math.imul(h ^ ch.charCodeAt(0), 16777619)
  return list[(h >>> 0) % list.length]
}

export function micsFor(votes: Record<string, string>, seed = '', deck: string[] = DECKS.zuiver): string[] {
  const entries = Object.entries(votes).filter(([, v]) => v !== '?')
  if (entries.length < 2) return []
  const values = entries.map(([, v]) => v)
  const low = values.reduce((a, b) => (Number(b) < Number(a) ? b : a))
  const high = values.reduce((a, b) => (Number(b) > Number(a) ? b : a))
  // Liggen laag en hoog naast elkaar op de kaartenreeks (er zit geen kaart tussen), dan is het geen discussie
  const between = numsOf(deck).filter((n) => n > Number(low) && n < Number(high)).length
  if (between === 0) return []
  const groups: Record<string, string[]> = {}
  for (const [who, v] of entries) (groups[v] ||= []).push(who)
  const biggest = Math.max(...Object.values(groups).map((g) => g.length))
  const lowBig = groups[low].length === biggest
  const highBig = groups[high].length === biggest
  const sides = lowBig && highBig ? [low, high] : [low, high].filter((v) => groups[v].length < biggest)
  return sides.map((v) => pickSeeded([...groups[v]].sort(), seed + v))
}

export interface HistoryRound {
  at: number
  votes: Record<string, { name: string; value: string }>
  times?: Record<string, number>
  near?: string | null
  consensus?: boolean
}

export interface Award {
  icon: string
  title: string
  who: string
  why: string
}

const listNames = (raw: string[]) => {
  const list = [...raw].sort((a, b) => (a === 'Jij' ? -1 : b === 'Jij' ? 1 : 0))
  return list.length === 1 ? list[0] : `${list.slice(0, -1).join(', ')} en ${list[list.length - 1]}`
}

/** Titels op basis van alle gespeelde rondes. Een titel gaat naar hooguit twee mensen. */
export function awards(history: HistoryRound[], meId: string, fmt: (n: number) => string): Award[] {
  const rounds = history.length
  const names: Record<string, string> = {}
  const count: Record<string, { mind: number; low: number; high: number; unsure: number; time: number[] }> = {}
  const get = (id: string) => (count[id] ||= { mind: 0, low: 0, high: 0, unsure: 0, time: [] })
  for (const r of history) {
    const votes = r.votes ?? {}
    for (const [id, v] of Object.entries(votes)) {
      names[id] = v.name
      const c = get(id)
      if (v.value === '?') c.unsure++
    }
    for (const [id, t] of Object.entries(r.times ?? {})) if (votes[id]) get(id).time.push(t)
    const nums = Object.entries(votes).filter(([, v]) => v.value !== '?')
    if (!nums.length) continue
    const vals = nums.map(([, v]) => Number(v.value))
    const min = Math.min(...vals)
    const max = Math.max(...vals)
    for (const [id, v] of nums) {
      if (r.near && v.value === r.near) get(id).mind++
      if (max > min && Number(v.value) === min) get(id).low++
      if (max > min && Number(v.value) === max) get(id).high++
    }
  }
  const ids = Object.keys(count)
  const label = (id: string) => (id === meId ? 'Jij' : names[id] ?? 'Iemand')
  const best = (key: 'mind' | 'low' | 'high' | 'unsure'): [string[], number] | null => {
    const top = Math.max(0, ...ids.map((id) => count[id][key]))
    const who = ids.filter((id) => count[id][key] === top)
    return top >= 1 && who.length <= 2 ? [who, top] : null
  }
  const out: Award[] = []
  const mind = best('mind')
  if (mind) out.push({ icon: '🔮', title: 'Gedachtelezer', who: listNames(mind[0].map(label)), why: `zat ${mind[1]} van de ${rounds} keer precies op de uitkomst` })
  const low = best('low')
  if (low) out.push({ icon: '🌈', title: 'Optimist', who: listNames(low[0].map(label)), why: `stemde ${low[1]} keer het laagst` })
  const high = best('high')
  if (high) out.push({ icon: '⛈️', title: 'Doemdenker', who: listNames(high[0].map(label)), why: `stemde ${high[1]} keer het hoogst` })
  const avgTime = (id: string) => (count[id].time.length ? count[id].time.reduce((a, b) => a + b, 0) / count[id].time.length : Infinity)
  const fastest = ids.filter((id) => isFinite(avgTime(id))).sort((a, b) => avgTime(a) - avgTime(b))[0]
  if (fastest) out.push({ icon: '⚡', title: 'Snelste vinger', who: label(fastest), why: `koos gemiddeld binnen ${fmt(avgTime(fastest) / 1000)} seconden` })
  const unsure = best('unsure')
  if (unsure) out.push({ icon: '🤷', title: 'Twijfelaar', who: listNames(unsure[0].map(label)), why: `trok ${unsure[1]} keer het vraagteken` })
  return out
}
