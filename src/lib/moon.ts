// Fasi lunari calcolate in locale (algoritmo di Jean Meeus, Astronomical Algorithms, cap. 49).
// Precisione di qualche minuto: nessuna API, funziona offline.

export type PhaseType = 'nuova' | 'primo quarto' | 'piena' | 'ultimo quarto'
export type PhaseEvent = { type: PhaseType; date: Date }

const RAD = Math.PI / 180
const SYN = 29.530588861
const TYPES: PhaseType[] = ['nuova', 'primo quarto', 'piena', 'ultimo quarto']
const jdToDate = (jd: number) => new Date((jd - 2440587.5) * 86400000)
const dateToJd = (d: Date) => d.getTime() / 86400000 + 2440587.5

function phaseJde(k: number) {
    const T = k / 1236.85, T2 = T * T, T3 = T2 * T
    const jde = 2451550.09766 + SYN * k + 0.00015437 * T2 - 0.00000015 * T3 + 0.00000000073 * T2 * T2
    const E = 1 - 0.002516 * T - 0.0000074 * T2
    const M = (2.5534 + 29.1053567 * k - 0.0000014 * T2 - 0.00000011 * T3) * RAD
    const Mp = (201.5643 + 385.81693528 * k + 0.0107582 * T2 + 0.00001238 * T3) * RAD
    const F = (160.7108 + 390.67050284 * k - 0.0016118 * T2 - 0.00000227 * T3) * RAD
    const Om = (124.7746 - 1.56375588 * k + 0.0020672 * T2 + 0.00000215 * T3) * RAD
    const s = Math.sin, c = Math.cos
    const q = Math.round((((k % 1) + 1) % 1) * 4) % 4
    let corr: number
    if (q === 0 || q === 2) {
        const [a, b, d, e] = q === 0 ? [-0.4072, 0.17241, 0.01608, 0.01039] : [-0.40614, 0.17302, 0.01614, 0.01043]
        const [f, g, h] = q === 0 ? [0.00739, -0.00514, 0.00208] : [0.00734, -0.00515, 0.00209]
        corr = a * s(Mp) + b * E * s(M) + d * s(2 * Mp) + e * s(2 * F) + f * E * s(Mp - M) + g * E * s(Mp + M)
            + h * E * E * s(2 * M) - 0.00111 * s(Mp - 2 * F) - 0.00057 * s(Mp + 2 * F) + 0.00056 * E * s(2 * Mp + M)
            - 0.00042 * s(3 * Mp) + 0.00042 * E * s(M + 2 * F) + 0.00038 * E * s(M - 2 * F) - 0.00024 * E * s(2 * Mp - M)
            - 0.00017 * s(Om) - 0.00007 * s(Mp + 2 * M) + 0.00004 * s(2 * Mp - 2 * F) + 0.00004 * s(3 * M)
    } else {
        corr = -0.62801 * s(Mp) + 0.17172 * E * s(M) - 0.01183 * E * s(Mp + M) + 0.00862 * s(2 * Mp)
            + 0.00804 * s(2 * F) + 0.00454 * E * s(Mp - M) + 0.00204 * E * E * s(2 * M) - 0.0018 * s(Mp - 2 * F)
            - 0.0007 * s(Mp + 2 * F) - 0.0004 * s(3 * Mp) - 0.00034 * E * s(2 * Mp - M) + 0.00032 * E * s(M + 2 * F)
            + 0.00032 * E * s(M - 2 * F) - 0.00028 * E * E * s(Mp + 2 * M) + 0.00027 * E * s(2 * Mp + M) - 0.00017 * s(Om)
        const W = 0.00306 - 0.00038 * E * c(M) + 0.00026 * c(Mp) - 0.00002 * c(Mp - M) + 0.00002 * c(Mp + M) + 0.00002 * c(2 * F)
        corr += q === 1 ? W : -W
    }
    return jde + corr - 69 / 86400 // TT → UT (ΔT ≈ 69 s)
}

/** Tutte le fasi principali tra due date. */
export function phasesBetween(from: Date, to: Date): PhaseEvent[] {
    const out: PhaseEvent[] = []
    let k = Math.floor((dateToJd(from) - 2451550.09766) / SYN) - 1
    for (; ; k += 0.25) {
        const d = jdToDate(phaseJde(k))
        if (d > to) break
        if (d >= from) out.push({ type: TYPES[Math.round((((k % 1) + 1) % 1) * 4) % 4], date: d })
    }
    return out
}

/** Età della luna come frazione del ciclo (0 = nuova, 0.5 = piena) e percentuale illuminata. */
export function moonAt(d: Date) {
    const around = phasesBetween(new Date(d.getTime() - 32 * 86400000), new Date(d.getTime() + 32 * 86400000)).filter(e => e.type === 'nuova')
    const prev = [...around].reverse().find(e => e.date <= d)!, next = around.find(e => e.date > d)!
    const f = (d.getTime() - prev.date.getTime()) / (next.date.getTime() - prev.date.getTime())
    return { f, lit: Math.round((1 - Math.cos(2 * Math.PI * f)) / 2 * 100), waxing: f < 0.5 }
}

export const EMOJI: Record<PhaseType, string> = { nuova: '🌑', 'primo quarto': '🌓', piena: '🌕', 'ultimo quarto': '🌗' }
export const emojiFor = (f: number) => ['🌑', '🌒', '🌓', '🌔', '🌕', '🌖', '🌗', '🌘'][Math.round(f * 8) % 8]