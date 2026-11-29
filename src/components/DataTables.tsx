import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { fetchRows, peek, rowsKey } from '@/lib/cache'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

type T = { id: string; title: string; headers: string[]; cells: string[][] }
type Owner = 'island_id' | 'species_id'

// "12,50" e "1.234,56" → numero; testo → null
export const num = (v: string) => {
    let s = v.trim().replace(/\s|€/g, '')
    if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.')
    return s !== '' && !isNaN(+s) ? +s : null
}

function Cell({ value, onChange, bold }: { value: string; onChange: (v: string) => void; bold?: boolean }) {
    const ref = useRef<HTMLTextAreaElement>(null)
    useLayoutEffect(() => {
        const el = ref.current; if (!el) return
        const fit = () => { el.style.height = 'auto'; el.style.height = el.scrollHeight + 2 + 'px' }
        fit()
        let w = el.offsetWidth
        const ro = new ResizeObserver(() => { if (el.offsetWidth !== w) { w = el.offsetWidth; fit() } })
        ro.observe(el); return () => ro.disconnect()
    }, [value])
    return <textarea ref={ref} rows={1} value={value} onChange={e => onChange(e.target.value)}
        style={{ minHeight: 0, width: '11rem', margin: 0, border: '1px solid var(--color-input, #d4d4d4)' }}
        className={'block resize-none overflow-hidden rounded-lg bg-transparent px-2 py-1 text-sm leading-snug outline-none focus-visible:ring-3 focus-visible:ring-ring/50' + (bold ? ' font-semibold' : '')} />
}

function TableItem({ t, onDeleted }: { t: T; onDeleted: () => void }) {
    const [saved, setSaved] = useState(t)
    const [title, setTitle] = useState(t.title), [cols, setCols] = useState<string[]>(t.headers), [rows, setRows] = useState<string[][]>(t.cells)
    const [msg, setMsg] = useState('')
    useEffect(() => { setSaved(t); setTitle(t.title); setCols(t.headers); setRows(t.cells) }, [t.id])
    const dirty = JSON.stringify([title, cols, rows]) !== JSON.stringify([saved.title, saved.headers, saved.cells])

    const setCell = (i: number, j: number, v: string) => setRows(rows.map((r, k) => k === i ? cols.map((_, c) => c === j ? v : r[c] ?? '') : r))
    const addRow = () => setRows([...rows, cols.map(() => '')])
    const delRow = (i: number) => { if (rows[i].some(Boolean) && !confirm('Eliminare questa riga?')) return; setRows(rows.filter((_, k) => k !== i)) }
    const addCol = () => { setCols([...cols, 'Colonna ' + (cols.length + 1)]); setRows(rows.map(r => [...r, ''])) }
    const delCol = (j: number) => {
        if (rows.some(r => r[j]) && !confirm(`Eliminare la colonna «${cols[j]}» e i suoi valori?`)) return
        setCols(cols.filter((_, k) => k !== j)); setRows(rows.map(r => r.filter((_, k) => k !== j)))
    }
    const save = async () => {
        if (!title.trim()) return setMsg('Il titolo è obbligatorio.')
        if (!navigator.onLine) return setMsg('Sei offline: la tabella non è stata salvata.')
        const v = { title: title.trim(), headers: cols, cells: rows }
        const { error } = await supabase.from('data_tables').update(v).eq('id', t.id)
        if (error) return setMsg(error.message)
        setSaved({ ...t, ...v }); setMsg('Salvato.')
    }
    const del = async () => {
        if (!confirm(`Eliminare la tabella «${saved.title}»?`)) return
        const { error } = await supabase.from('data_tables').delete().eq('id', t.id)
        if (error) return alert(error.message)
        onDeleted()
    }

    const totals = cols.map((_, j) => {
        const v = rows.map(r => (r[j] ?? '').trim()).filter(Boolean)
        const n = v.map(num)
        return v.length && n.every(x => x !== null) ? n.reduce((a, b) => a! + b!, 0)! : null
    })
    const x = (title: string, f: () => void) => <button type="button" className="m text-xs hover:text-red-700 px-1" title={title} onClick={f}>×</button>

    return <div className="my-6 tabella">
        <Input value={title} onChange={e => { setTitle(e.target.value); setMsg('') }} className="font-bold max-w-md" />
        <div className="overflow-x-auto my-2">
            <table className="w-full border-separate border-spacing-1">
                <thead><tr>
                    {cols.map((c, j) => <th key={j} style={{ padding: 0, verticalAlign: 'top' }}><div className="flex items-start">
                        <Cell bold value={c} onChange={v => setCols(cols.map((y, k) => k === j ? v : y))} />
                        {x('Elimina colonna', () => delCol(j))}</div></th>)}
                    <th style={{ padding: 0, width: '1.5rem' }} />
                </tr></thead>
                <tbody>{rows.map((r, i) => <tr key={i}>
                    {cols.map((_, j) => <td key={j} style={{ padding: 0, verticalAlign: 'top' }}><Cell value={r[j] ?? ''} onChange={v => setCell(i, j, v)} /></td>)}
                    <td style={{ padding: 0, verticalAlign: 'top' }}>{x('Elimina riga', () => delRow(i))}</td>                </tr>)}</tbody>
                {totals.some(v => v !== null) && <tfoot><tr>
                    {totals.map((v, j) => <td key={j} className="px-2 text-sm font-semibold">{v !== null ? v.toLocaleString('it-IT', { maximumFractionDigits: 2 }) : j === 0 ? 'Totale' : ''}</td>)}
                    <td />
                </tr></tfoot>}
            </table>
        </div>
        <div className="flex flex-wrap gap-2 items-center">
            <Button variant="outline" size="sm" onClick={addRow}>+ Riga</Button>
            <Button variant="outline" size="sm" onClick={addCol}>+ Colonna</Button>
            <Button size="sm" variant="outline" onClick={save}>Salva tabella</Button>
            <span className="m text-sm">{dirty ? 'Modifiche non salvate' : msg}</span>
            <Button variant="ghost" size="sm" className="ml-auto" onClick={del}>Elimina tabella</Button>
        </div>
    </div>
}

export function DataTables({ col, id }: { col: Owner; id: string }) {
    const [list, setList] = useState<T[]>([]), [title, setTitle] = useState('')
    const load = async () => {
        const hit = await peek<T[]>(rowsKey('*', 'data_tables', col, id))
        if (hit) setList(hit)
        try { setList(await fetchRows('*', 'data_tables', col, id) as T[]) } catch (e: any) { console.error('[data_tables]', e.message) }
    }
    useEffect(() => { load() }, [id])
    const create = async (e: React.FormEvent) => {
        e.preventDefault()
        const t = title.trim(); if (!t) return
        if (!navigator.onLine) return alert('Sei offline: per ora le modifiche richiedono la connessione.')
        const { error } = await supabase.from('data_tables').insert({ [col]: id, title: t, headers: ['Voce', 'Valore'], cells: [['', '']] })
        if (error) return alert(error.message)
        setTitle(''); load()
    }
    return <>
        {list.map(t => <TableItem key={t.id} t={t} onDeleted={load} />)}
        <form className="flex gap-2 items-center max-w-xl mt-2" onSubmit={create}>
            <Input placeholder="Titolo nuova tabella (es. Costi 2026)" value={title} onChange={e => setTitle(e.target.value)} />
            <Button type="submit" variant="outline" size="sm">Crea tabella</Button>
        </form>
    </>
}