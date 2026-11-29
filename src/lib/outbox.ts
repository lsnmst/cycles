import { useEffect, useState } from 'react'
import { createStore, del, entries, set } from 'idb-keyval'
import { supabase } from './supabase'
import { prepare, purgeMedia } from './media'

type R = Record<string, any>
export type Op =
    | { t: 'note_insert'; row: { id: string; island_id: string; body: string; on_date: string } }
    | { t: 'note_update'; id: string; patch: { body?: string; on_date?: string } }
    | { t: 'note_delete'; id: string }
    | { t: 'media'; id: string; noteId: string; kind: 'photo' | 'video'; blob: Blob; ext: string }
export type Entry = { key: string; op: Op; error?: string }

const store = createStore('cycles-outbox', 'ops')
let list: Entry[] = [], busy = false, again = false, inflight: string | null = null, synced = 0, timer: any
const subs = new Set<() => void>()
const emit = () => subs.forEach(f => f())

const ready = entries(store).then(es => {
    list = es.map(([k, v]: any) => ({ key: String(k), ...v })).sort((a, b) => a.key.localeCompare(b.key))
}).catch(() => { })

const newKey = () => `${Date.now()}-${crypto.randomUUID().slice(0, 8)}`
const put = (e: Entry) => set(e.key, { op: e.op, error: e.error }, store)
const drop = async (key: string) => { await del(key, store); list = list.filter(e => e.key !== key) }
const noteOf = (o: Op) => o.t === 'note_insert' ? o.row.id : o.t === 'media' ? o.noteId : o.id

export async function enqueue(op: Op) {
    await ready
    if (op.t === 'note_update') { // nota non ancora inviata: aggiorno direttamente l'inserimento
        const ins = list.find(e => e.op.t === 'note_insert' && e.op.row.id === op.id && e.key !== inflight && !e.error)
        if (ins && ins.op.t === 'note_insert') { Object.assign(ins.op.row, op.patch); await put(ins); emit(); return flush() }
    }
    if (op.t === 'note_delete') { // tolgo dalla coda tutto ciò che riguarda la nota
        const rel = list.filter(e => e.key !== inflight && noteOf(e.op) === op.id)
        const localOnly = rel.some(e => e.op.t === 'note_insert')
        for (const e of rel) await drop(e.key)
        if (localOnly) return emit()
    }
    const e: Entry = { key: newKey(), op }
    list.push(e); await put(e); emit(); flush()
}

export async function queueFiles(files: File[], noteId: string) {
    const errs: string[] = []
    for (const f of files) {
        try { await enqueue({ t: 'media', id: crypto.randomUUID(), noteId, ...(await prepare(f)) }) }
        catch (x: any) { errs.push(x.message) }
    }
    if (errs.length) throw new Error(errs.join('\n'))
}

const chk = (r: { error: any }) => { if (r.error) throw r.error }
async function run(op: Op) {
    if (op.t === 'note_insert') return chk(await supabase.from('notes').upsert(op.row))
    if (op.t === 'note_update') return chk(await supabase.from('notes').update(op.patch).eq('id', op.id))
    if (op.t === 'note_delete') { await purgeMedia('note_id', [op.id]); return chk(await supabase.from('notes').delete().eq('id', op.id)) }
    const path = `notes/${op.noteId}/${op.id}.${op.ext}`
    const up = await supabase.storage.from('media').upload(path, op.blob, { contentType: op.blob.type, upsert: true })
    if (up.error) throw up.error
    chk(await supabase.from('note_media').upsert({ id: op.id, note_id: op.noteId, kind: op.kind, path }))
}
const transient = (x: any) => !navigator.onLine || x?.code === 'PGRST301' || x?.status === 401 ||
    /fetch|network|load failed|timeout|jwt/i.test(String(x?.message ?? x))

export async function flush() {
    await ready
    if (busy) { again = true; return }
    if (!navigator.onLine || !list.some(e => !e.error)) return
    busy = true; emit()
    try {
        for (const e of [...list]) {
            if (e.error || !list.includes(e)) continue
            inflight = e.key
            try { await run(e.op); await drop(e.key); synced++ }
            catch (x: any) {
                if (transient(x)) { clearTimeout(timer); timer = setTimeout(flush, 20000); again = false; break }
                e.error = x?.message ?? String(x); await put(e)
            }
            emit()
        }
    } finally {
        inflight = null; busy = false; emit()
        if (again) { again = false; flush() }
    }
}

export async function retry(key: string) {
    const e = list.find(x => x.key === key); if (!e) return
    delete e.error; await put(e); emit(); flush()
}
export async function discard(key: string) { await drop(key); emit() }
export const pendingCount = () => list.filter(e => !e.error).length
export const describe = (o: Op) =>
    ({ note_insert: 'nuova nota', note_update: 'modifica nota', note_delete: 'eliminazione nota', media: 'foto/video' })[o.t]

// le note del server con sopra le modifiche ancora in coda
export function withPending(notes: R[], islandId: string) {
    let out = [...notes]
    for (const { op, error } of list) {
        if (op.t === 'note_insert' && op.row.island_id === islandId && !out.some(n => n.id === op.row.id))
            out.push({ ...op.row, _pending: !error, _error: error })
        else if (op.t === 'note_update') out = out.map(n => n.id === op.id ? { ...n, ...op.patch, _pending: true } : n)
        else if (op.t === 'note_delete') out = out.filter(n => n.id !== op.id)
    }
    return out.sort((a, b) => String(a.on_date).localeCompare(String(b.on_date)))
}

export function useOutbox() {
    const [, force] = useState(0)
    useEffect(() => {
        const f = () => force(n => n + 1)
        subs.add(f); ready.then(f)
        return () => { subs.delete(f) }
    }, [])
    return { list, busy, synced }
}

addEventListener('online', () => flush())
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') flush() })
navigator.storage?.persist?.().catch(() => { })
ready.then(() => { emit(); flush() })