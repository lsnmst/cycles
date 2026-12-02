import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { phasesBetween, moonAt, emojiFor, EMOJI } from '@/lib/moon'

const GIORNI = ['L', 'M', 'M', 'G', 'V', 'S', 'D']
const sameDay = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()

export function MoonCalendar() {
    const today = new Date()
    const [ym, setYm] = useState({ y: today.getFullYear(), m: today.getMonth() })
    const step = (d: number) => setYm(({ y, m }) => { const t = new Date(y, m + d, 1); return { y: t.getFullYear(), m: t.getMonth() } })

    const first = new Date(ym.y, ym.m, 1), last = new Date(ym.y, ym.m + 1, 0, 23, 59, 59)
    const events = phasesBetween(first, last)
    const days = Array.from({ length: last.getDate() }, (_, i) => {
        const d = new Date(ym.y, ym.m, i + 1, 12)
        const ev = events.find(e => sameDay(e.date, d))
        return { d, ev, ...moonAt(d) }
    })
    const lead = (first.getDay() + 6) % 7 // lunedì = 0
    const titolo = first.toLocaleDateString('it-IT', { month: 'long', year: 'numeric' })
    const isNow = ym.y === today.getFullYear() && ym.m === today.getMonth()
    const oggi = moonAt(today)

    return <section className="my-8 luna">
        <h2 className="flex flex-wrap items-center gap-1">
            <Button type="button" variant="ghost" size="sm" title="Mese precedente" onClick={() => step(-1)}>‹</Button>
            Calendario lunare | {titolo}
            <Button type="button" variant="ghost" size="sm" title="Mese successivo" onClick={() => step(1)}>›</Button>
            {!isNow && <Button type="button" variant="ghost" size="sm" onClick={() => setYm({ y: today.getFullYear(), m: today.getMonth() })}>torna a oggi</Button>}
        </h2>

        <div className="grid grid-cols-7 gap-1 max-w-md text-center text-sm my-2">
            {GIORNI.map((g, i) => <div key={i} className="m text-xs">{g}</div>)}
            {Array.from({ length: lead }, (_, i) => <div key={'v' + i} />)}
            {days.map(x => <div key={x.d.getDate()} title={`${x.waxing ? 'crescente' : 'calante'} · ${x.lit}%${x.ev ? ' · ' + x.ev.type : ''}`}
                className={'rounded-md py-1 ' + (sameDay(x.d, today) ? 'ring-2 ring-[#2f5d3a] ' : '') + (x.ev ? 'font-semibold' : '')}
                style={{ background: x.waxing ? '#f3f7ee' : '#f2f0f6' }}>
                <div className="text-xs">{x.d.getDate()}</div>
                <div className="text-lg leading-none">{x.ev ? EMOJI[x.ev.type] : emojiFor(x.f)}</div>
            </div>)}
        </div>

        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs m">
            <span className="inline-flex items-center gap-1"><span className="inline-block h-3 w-3 rounded-sm" style={{ background: '#f3f7ee' }} />crescente</span>
            <span className="inline-flex items-center gap-1"><span className="inline-block h-3 w-3 rounded-sm" style={{ background: '#f2f0f6' }} />calante</span>
        </div>

        {isNow && <p className="my-1"><br />Oggi: {emojiFor(oggi.f)} luna <b>{oggi.waxing ? 'crescente' : 'calante'}</b>, illuminata al {oggi.lit}%</p>}

        <ul className="my-2 text-sm">
            {events.map(e => <li key={e.date.toISOString()}>
                {EMOJI[e.type]} <b>Luna {e.type}</b>: {e.date.toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long' })}, ore {e.date.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })}
            </li>)}
        </ul>
    </section>
}