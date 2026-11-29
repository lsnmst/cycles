import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { uploadFiles, addVideoUrl, removeMedia, type Col } from '@/lib/media'
import { useOnline } from '@/lib/cache'
import { useOutbox, queueFiles, discard, type Entry, type Op } from '@/lib/outbox'

function Pending({ e }: { e: Entry }) {
  const op = e.op as Extract<Op, { t: 'media' }>
  const [url, setUrl] = useState('')
  useEffect(() => { const u = URL.createObjectURL(op.blob); setUrl(u); return () => URL.revokeObjectURL(u) }, [e.key])
  if (!url) return null
  return <div className="opacity-80">
    {op.kind === 'photo'
      ? <img src={url} className="max-h-56 rounded-md border" />
      : <video src={url} controls preload="metadata" className="max-h-56 rounded-md border" />}
    <div className={'text-xs ' + (e.error ? 'text-red-700' : 'm')}>{e.error ? 'Errore: ' + e.error : 'In attesa di caricamento'}</div>
    <Button variant="ghost" size="sm" onClick={() => discard(e.key)}>Elimina</Button>
  </div>
}

export function MediaBlock({ col, id }: { col: Col; id: string }) {
  const online = useOnline()
  const { list, synced } = useOutbox()
  const [rows, setRows] = useState<any[]>([]), [urls, setUrls] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false), [link, setLink] = useState(''), [err, setErr] = useState(''), [nonce, setNonce] = useState(0)
  const viaQueue = col === 'note_id'
  const queued = viaQueue ? list.filter(e => e.op.t === 'media' && e.op.noteId === id) : []

  const load = async () => {
    const { data } = await supabase.from('note_media').select('*').eq(col, id).order('created_at')
    const r = data ?? []; setRows(r)
    const paths = r.filter(m => m.path).map(m => m.path)
    if (!paths.length) return setUrls({})
    const { data: s } = await supabase.storage.from('media').createSignedUrls(paths, 3600)
    setUrls(Object.fromEntries((s ?? []).map((x: any) => [x.path, x.signedUrl])))
  }
  useEffect(() => { if (online) load() }, [id, online, synced])

  const onFiles = async (files: File[]) => {
    if (!files.length) return
    setBusy(true); setErr('')
    try { viaQueue ? await queueFiles(files, id) : await uploadFiles(files, col, id) } catch (x: any) { setErr(x.message) }
    setBusy(false); setNonce(n => n + 1)
    if (!viaQueue) load()
  }

  if (!online && !viaQueue) return null

  return <div className="my-2">
    <div className="flex flex-wrap gap-3">
      {online && rows.map(m => <div key={m.id}>
        {m.kind === 'photo' && urls[m.path] && <a href={urls[m.path]} target="_blank"><img src={urls[m.path]} loading="lazy" className="max-h-56 rounded-md border" /></a>}
        {m.kind === 'video' && urls[m.path] && <video src={urls[m.path]} controls preload="metadata" className="max-h-56 rounded-md border" />}
        {m.kind === 'video_url' && <a href={m.url} target="_blank">Video: {m.url}</a>}
        <div><Button variant="ghost" size="sm" onClick={() => removeMedia(m).then(load)}>Elimina</Button></div>
      </div>)}
      {queued.map(e => <Pending key={e.key} e={e} />)}
    </div>
    {!online && <p className="m text-xs">Offline: le foto già caricate si vedranno con la connessione.</p>}
    <div className="grid gap-2 max-w-md mt-2">
      <Input key={nonce} type="file" multiple accept="image/*,video/*" disabled={busy} onChange={e => onFiles([...(e.target.files ?? [])])} />
      {online && <div className="flex gap-2"><Input placeholder="oppure link a un video" value={link} onChange={e => setLink(e.target.value)} />
        <Button variant="outline" size="sm" onClick={() => link && addVideoUrl(link, col, id).then(() => { setLink(''); load() })}>Aggiungi link</Button></div>}
      <span className="m">{busy ? 'Caricamento…' : err}</span>
    </div>
  </div>
}