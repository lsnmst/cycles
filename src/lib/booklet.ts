import {
  AlignmentType, Document, ExternalHyperlink, Footer, HeadingLevel, ImageRun, Packer, PageNumber,
  Paragraph, ShadingType, Table, TableCell, TableOfContents, TableRow, TextRun, WidthType,
} from 'docx'
import { supabase } from './supabase'
import { num } from '@/components/DataTables'
import { allRows } from './cache'

type R = Record<string, any>
const T = ['islands', 'notes', 'note_media', 'species', 'species_facts', 'island_species', 'species_calendar', 'places', 'data_tables']
const MESI = ['G', 'F', 'M', 'A', 'M', 'G', 'L', 'A', 'S', 'O', 'N', 'D']
const ATT = ['semina', 'trapianto', 'potatura', 'fioritura', 'raccolta', 'talea', 'divisione', 'innesto']
const COL: R = {
  semina: 'D2FB85', trapianto: '82FFFF', potatura: 'C9B6FF', fioritura: 'FCA0D8',
  raccolta: 'F4FF52', talea: 'FFC27A', divisione: 'E0C9A6', innesto: 'FF9B9B',
}
const MAXW = 400, MAXH = 380 // px, adatti alla pagina A5
const GREEN = '2F5D3A', GREY = '666666'

const day = (s: string) => new Date(s + 'T12:00').toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric' })
const run = (text: string, o: R = {}) => new TextRun({ text, ...o })
const H = (level: 1 | 2 | 3 | 4, t: string | TextRun[], pageBreakBefore = false) => new Paragraph({
  heading: [HeadingLevel.HEADING_1, HeadingLevel.HEADING_2, HeadingLevel.HEADING_3, HeadingLevel.HEADING_4][level - 1],
  pageBreakBefore, children: typeof t === 'string' ? [run(t)] : t,
})
const text = (s?: string | null, o: R = {}) =>
  (s ?? '').trim() ? s!.trim().split('\n').map(l => new Paragraph({ children: [run(l, o)] })) : []
const link = (url: string, label = url) => new ExternalHyperlink({ link: url, children: [run(label, { style: 'Hyperlink' })] })
const bullet = (children: (TextRun | ExternalHyperlink)[]) => new Paragraph({ bullet: { level: 0 }, children })
const cell = (t: string, o: { bold?: boolean; fill?: string; w?: number; center?: boolean } = {}) => new TableCell({
  width: o.w ? { size: o.w, type: WidthType.PERCENTAGE } : undefined,
  shading: o.fill ? { type: ShadingType.CLEAR, fill: o.fill, color: 'auto' } : undefined,
  margins: { top: 30, bottom: 30, left: 70, right: 70 },
  children: (t || ' ').split('\n').map(l => new Paragraph({
    alignment: o.center ? AlignmentType.CENTER : undefined, spacing: { after: 0 },
    children: [run(l, { bold: o.bold, size: 17 })],
  })),
})
const gap = () => new Paragraph({ spacing: { after: 120 }, children: [] })

export async function exportBooklet() {
  const d: Record<string, R[]> = {}
  for (const t of T) {
    const { data, error } = await allRows(t)
    if (error) throw error
    d[t] = data ?? []
  }
  const spById = new Map(d.species.map(s => [s.id, s]))
  const islById = new Map(d.islands.map(i => [i.id, i]))
  const byName = (a: R, b: R) => String(a.common_name ?? '').localeCompare(String(b.common_name ?? ''))
  const byCreated = (a: R, b: R) => String(a.created_at ?? '').localeCompare(String(b.created_at ?? ''))

  const pic = async (path: string) => {
    const { data } = await supabase.storage.from('media').download(path)
    if (!data) return null
    const bmp = await createImageBitmap(data)
    const k = Math.min(1, MAXW / bmp.width, MAXH / bmp.height)
    const width = Math.round(bmp.width * k), height = Math.round(bmp.height * k); bmp.close()
    return new Paragraph({
      alignment: AlignmentType.CENTER, spacing: { before: 80, after: 80 },
      children: [new ImageRun({ type: path.toLowerCase().endsWith('.png') ? 'png' : 'jpg', data: await data.arrayBuffer(), transformation: { width, height } })],
    })
  }
  const media = async (col: string, id: string) => {
    const out: Paragraph[] = []
    for (const m of d.note_media.filter(m => m[col] === id).sort((a, b) => (a.position ?? 0) - (b.position ?? 0))) {
      if (m.kind === 'photo' && m.path) { const p = await pic(m.path).catch(() => null); if (p) out.push(p) }
      else if (m.kind === 'video_url' && m.url) out.push(new Paragraph({ children: [run('Video: '), link(m.url)] }))
      else if (m.kind === 'video') out.push(new Paragraph({ children: [run('Video salvato nel bucket media: ' + m.path, { italics: true, color: GREY })] }))
      if (m.caption) out.push(new Paragraph({ alignment: AlignmentType.CENTER, children: [run(m.caption, { italics: true, size: 17 })] }))
    }
    return out
  }
  const dataTable = (t: R) => {
    const h: string[] = t.headers ?? [], c: string[][] = t.cells ?? []
    if (!h.length) return []
    const tot = h.map((_, j) => {
      const v = c.map(r => (r[j] ?? '').trim()).filter(Boolean), n = v.map(num)
      return v.length && n.every(x => x !== null) ? (n as number[]).reduce((a, b) => a + b, 0) : null
    })
    const rows = [
      new TableRow({ tableHeader: true, children: h.map(x => cell(x, { bold: true, fill: 'EEF3EC' })) }),
      ...c.map(r => new TableRow({ cantSplit: true, children: h.map((_, j) => cell(r[j] ?? '')) })),
    ]
    if (tot.some(x => x !== null)) rows.push(new TableRow({
      children: tot.map((x, j) => cell(x !== null ? x.toLocaleString('it-IT', { maximumFractionDigits: 2 }) : j === 0 ? 'Totale' : '', { bold: true })),
    }))
    return [H(4, t.title), new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows }), gap()]
  }
  const tables = (col: string, id: string) => d.data_tables.filter(t => t[col] === id).sort(byCreated).flatMap(dataTable)
  const calendar = (sid: string) => {
    const cal = d.species_calendar.filter(c => c.species_id === sid)
    const acts = ATT.filter(a => cal.some(c => c.activity === a))
    if (!acts.length) return []
    const has = (a: string, m: number) => cal.some(c => c.activity === a && c.month === m)
    return [H(3, 'Calendario'), new Table({
      width: { size: 100, type: WidthType.PERCENTAGE }, rows: [
        new TableRow({ tableHeader: true, children: [cell('', { w: 22 }), ...MESI.map(m => cell(m, { bold: true, w: 6.5, center: true }))] }),
        ...acts.map(a => new TableRow({ children: [cell(a, { w: 22 }), ...MESI.map((_, k) => cell('', { w: 6.5, fill: has(a, k + 1) ? COL[a] : undefined }))] })),
      ],
    }), gap()]
  }

  const body: (Paragraph | Table | TableOfContents)[] = [
    new Paragraph({ spacing: { before: 2600 }, alignment: AlignmentType.CENTER, children: [run('Giornale delle cure agricole', { size: 44, bold: true, color: GREEN })] }),
    new Paragraph({ alignment: AlignmentType.CENTER, children: [run('e quaderno di bordo di una memoria corta', { size: 26, italics: true })] }),
    new Paragraph({ spacing: { before: 1400 }, alignment: AlignmentType.CENTER, children: [run(day(new Date().toISOString().slice(0, 10)), { color: GREY })] }),
    new Paragraph({ pageBreakBefore: true, children: [run('Indice', { bold: true, size: 32, color: GREEN })] }),
    new TableOfContents('Indice', { hyperlink: true, headingStyleRange: '1-2' }),
  ]

  // Isole
  body.push(H(1, 'Le isole', true))
  for (const i of [...d.islands].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))) {
    body.push(H(2, i.name, true), ...text(i.location_text, { italics: true, color: GREY }), ...text(i.description))
    const sp = d.island_species.filter(x => x.island_id === i.id)
    if (sp.length) {
      body.push(H(3, 'Specie'))
      for (const role of [...new Set(sp.map(x => x.role || 'senza ruolo'))].sort()) {
        body.push(new Paragraph({ keepNext: true, spacing: { before: 80, after: 40 }, children: [run(role, { bold: true })] }))
        sp.filter(x => (x.role || 'senza ruolo') === role).map(x => spById.get(x.species_id)).filter((s): s is R => !!s).sort(byName)
          .forEach(s => body.push(bullet([run((s.common_name ?? '') + '  '), run(s.scientific_name, { italics: true, color: GREY })])))
      }
    }
    const tb = tables('island_id', i.id)
    if (tb.length) body.push(H(3, 'Tabelle'), ...tb)
    const pl = d.places.filter(p => p.island_id === i.id)
    if (pl.length) body.push(H(3, 'Luoghi'), ...pl.map(p => bullet([run(p.title)])))
    const ns = d.notes.filter(n => n.island_id === i.id).sort((a, b) => String(a.on_date).localeCompare(String(b.on_date)))
    if (ns.length) {
      body.push(H(3, 'Diario'))
      for (const n of ns) body.push(H(4, day(n.on_date)), ...text(n.body), ...await media('note_id', n.id))
    }
  }

  // Archivio botanico
  body.push(H(1, 'Archivio botanico', true))
  for (const s of [...d.species].sort(byName)) {
    body.push(H(2, [run(s.common_name || s.scientific_name), run('   ' + s.scientific_name, { italics: true, bold: false, size: 22, color: GREY })]))
    const isl = d.island_species.filter(x => x.species_id === s.id && islById.has(x.island_id))
    if (isl.length) body.push(new Paragraph({ children: [run('Isole: ', { bold: true }), run(isl.map(x => islById.get(x.island_id)!.name + (x.role ? ` (${x.role})` : '')).join(', '))] }))
    body.push(...calendar(s.id))
    if ((s.notes ?? '').trim()) body.push(H(3, 'Note generali'), ...text(s.notes))
    const ph = await media('species_id', s.id)
    if (ph.length) body.push(H(3, 'Foto per riconoscimento'), ...ph)
    const fs = d.species_facts.filter(f => f.species_id === s.id).sort(byCreated)
    if (fs.length) {
      body.push(H(3, 'Cose che scopro'))
      for (const f of fs) body.push(H(4, f.title), ...text(f.body), ...await media('fact_id', f.id))
    }
    const tb = tables('species_id', s.id)
    if (tb.length) body.push(H(3, 'Tabelle'), ...tb)
  }

  // Luoghi
  if (d.places.length) {
    body.push(H(1, 'Luoghi', true))
    for (const p of [...d.places].sort(byCreated)) {
      const isl = p.island_id ? islById.get(p.island_id)?.name : null
      body.push(H(2, p.title), new Paragraph({
        children: [...(isl ? [run(isl + ' · ', { italics: true, color: GREY })] : []),
        link(`https://www.openstreetmap.org/?mlat=${p.lat}&mlon=${p.lng}#map=16/${p.lat}/${p.lng}`, `${p.lat}, ${p.lng}`)],
      }), ...text(p.body), ...await media('place_id', p.id))
    }
  }

  const pageNo = new Footer({ children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ children: [PageNumber.CURRENT], size: 16, color: '888888' })] })] })
  const doc = new Document({
    creator: 'Cycles of Care', title: 'Giornale delle cure agricole',
    features: { updateFields: true },
    styles: {
      default: {
        document: { run: { font: 'Georgia', size: 20, color: '1C1C1A' }, paragraph: { spacing: { after: 100, line: 276 } } },
        heading1: { run: { font: 'Georgia', size: 36, bold: true, color: GREEN }, paragraph: { spacing: { after: 240 } } },
        heading2: { run: { font: 'Georgia', size: 28, bold: true, color: GREEN }, paragraph: { spacing: { before: 280, after: 120 }, keepNext: true } },
        heading3: { run: { font: 'Georgia', size: 22, bold: true }, paragraph: { spacing: { before: 220, after: 80 }, keepNext: true } },
        heading4: { run: { font: 'Georgia', size: 20, bold: true, italics: true, color: GREY }, paragraph: { spacing: { before: 160, after: 60 }, keepNext: true } },
      },
    },
    sections: [{
      properties: {
        titlePage: true,
        page: { size: { width: 8391, height: 11906 }, margin: { top: 1134, bottom: 1134, left: 1021, right: 1021 } }, // A5
      },
      footers: { default: pageNo, first: new Footer({ children: [] }) },
      children: body,
    }],
  })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(await Packer.toBlob(doc))
  a.download = `cycles-of-care-libretto-${new Date().toISOString().slice(0, 10)}.docx`
  a.click()
}