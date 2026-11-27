import { useEffect, useRef, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { Button } from '@/components/ui/button'
import { uploadFiles, removeMedia, type Col } from '@/lib/media'
import { useOnline } from '@/lib/cache'

export function PhotoGallery({ col, id }: { col: Col; id: string }) {
    const online = useOnline()
    const ref = useRef<HTMLInputElement>(null)
    const [rows, setRows] = useState<any[]>([]), [urls, setUrls] = useState<Record<string, string>>({})
    const [open, setOpen] = useState<number | null>(null), [busy, setBusy] = useState(false), [err, setErr] = useState('')

    const load = async () => {
        const { data } = await supabase.from('note_media').select('*').eq(col, id).eq('kind', 'photo').order('created_at')
        const r = data ?? []; setRows(r)
        const paths = r.map((m: any) => m.path).filter(Boolean)
        if (!paths.length) return setUrls({})
        const { data: s } = await supabase.storage.from('media').createSignedUrls(paths, 3600)
        setUrls(Object.fromEntries((s ?? []).map((x: any) => [x.path, x.signedUrl])))
    }
    useEffect(() => { if (online) load() }, [id, online])

    const step = (d: number) => setOpen(i => i === null ? i : (i + d + rows.length) % rows.length)
    useEffect(() => {
        if (open === null) return
        const k = (e: KeyboardEvent) => {
            if (e.key === 'Escape') setOpen(null)
            if (e.key === 'ArrowRight') step(1)
            if (e.key === 'ArrowLeft') step(-1)
        }
        addEventListener('keydown', k); return () => removeEventListener('keydown', k)
    }, [open, rows.length])

    const onFiles = async (list: FileList | null) => {
        const files = [...(list ?? [])].filter(f => f.type.startsWith('image/'))
        if (ref.current) ref.current.value = ''
        if (!files.length) return setErr('Seleziona almeno un’immagine.')
        setBusy(true); setErr('')
        try { await uploadFiles(files, col, id) } catch (x: any) { setErr(x.message) }
        setBusy(false); load()
    }
    const del = async () => {
        if (open === null || !confirm('Eliminare questa foto?')) return
        await removeMedia(rows[open]); setOpen(null); load()
    }

    if (!online) return null
    return <>
        <div className="flex flex-wrap gap-2 my-2">
            {rows.map((m, i) => urls[m.path] && <button key={m.id} type="button" className="p-0 border-0" onClick={() => setOpen(i)}>
                <img src={urls[m.path]} loading="lazy" className="h-28 w-28 object-cover rounded-md border" />
            </button>)}
        </div>
        <input ref={ref} type="file" hidden multiple accept="image/*" onChange={e => onFiles(e.target.files)} />
        <Button variant="outline" size="sm" disabled={busy} onClick={() => ref.current?.click()}>{busy ? 'Caricamento…' : 'Aggiungi foto'}</Button>
        <span className="m text-sm"> {err}</span>

        {open !== null && rows[open] && urls[rows[open].path] && <div className="fixed inset-0 z-50 bg-black/85 flex flex-col items-center justify-center p-4" onClick={() => setOpen(null)}>
            <img src={urls[rows[open].path]} className="max-h-[80vh] max-w-full object-contain" onClick={e => e.stopPropagation()} />
            <div className="mt-3 flex flex-wrap gap-2 items-center text-white justify-center" onClick={e => e.stopPropagation()}>
                <Button variant="secondary" size="sm" onClick={() => step(-1)}>Precedente</Button>
                <span className="text-sm">{open + 1} / {rows.length}</span>
                <Button variant="secondary" size="sm" onClick={() => step(1)}>Successiva</Button>
                <Button variant="secondary" size="sm" onClick={del}>Elimina foto</Button>
                <Button variant="secondary" size="sm" onClick={() => setOpen(null)}>Chiudi</Button>
            </div>
        </div>}
    </>
}