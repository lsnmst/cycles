import { useEffect, useRef } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'

type R = Record<string, any>
const PALETTE = ['#2f5d3a', '#d1495b', '#00798c', '#edae49', '#6a4c93', '#e07a5f', '#3d405b', '#81b29a', '#b5179e', '#577590']
const GREY = '#8a8a8a'
const islandColor = (islands: R[], id?: string | null) => {
  const k = islands.findIndex(i => i.id === id)
  return k < 0 ? GREY : PALETTE[k % PALETTE.length]
}

export function PlacesMap({ places, islands, onPick, pick }: {
  places: R[]; islands: R[]
  onPick?: (lat: number, lng: number) => void
  pick?: { lat: number; lng: number } | null
}) {
  const el = useRef<HTMLDivElement>(null)
  const map = useRef<L.Map>(), layer = useRef<L.LayerGroup>(), pin = useRef<L.CircleMarker>()
  const fitted = useRef(false)
  const pickRef = useRef(onPick); pickRef.current = onPick

  useEffect(() => {
    const m = L.map(el.current!, { scrollWheelZoom: false }).setView([42, 12.5], 5)
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19, crossOrigin: true,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(m)
    layer.current = L.layerGroup().addTo(m)
    m.on('click', (e: L.LeafletMouseEvent) => pickRef.current?.(+e.latlng.lat.toFixed(6), +e.latlng.lng.toFixed(6)))
    map.current = m
    return () => { m.remove(); map.current = undefined }
  }, [])

  useEffect(() => {
    const m = map.current, g = layer.current; if (!m || !g) return
    g.clearLayers()
    const pts: L.LatLngTuple[] = []
    for (const p of places) {
      if (p.lat == null || p.lng == null || !isFinite(+p.lat) || !isFinite(+p.lng)) continue
      const ll: L.LatLngTuple = [+p.lat, +p.lng]; pts.push(ll)
      const box = document.createElement('div')
      const b = document.createElement('b'); b.textContent = p.title; box.append(b)
      const isl = islands.find(i => i.id === p.island_id)
      if (isl) { const s = document.createElement('div'); s.textContent = isl.name; s.style.color = '#666'; box.append(s) }
      const go = document.createElement('a'); go.href = '#/luoghi'; go.textContent = '   Vai alla scheda'
      go.onclick = ev => { ev.preventDefault(); document.getElementById('luogo-' + p.id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }) }
      box.append(go)
      L.circleMarker(ll, { radius: 8, weight: 2, color: '#fff', fillColor: islandColor(islands, p.island_id), fillOpacity: 0.95 })
        .bindPopup(box).bindTooltip(p.title).addTo(g)
    }
    if (!fitted.current && pts.length) {
      m.fitBounds(L.latLngBounds(pts), { padding: [30, 30], maxZoom: 16 })
      fitted.current = true
    }
  }, [places, islands])

  useEffect(() => {
    const m = map.current; if (!m) return
    pin.current?.remove(); pin.current = undefined
    if (pick && isFinite(pick.lat) && isFinite(pick.lng))
      pin.current = L.circleMarker([pick.lat, pick.lng], { radius: 10, color: '#d1495b', weight: 3, fillOpacity: 0 }).addTo(m)
  }, [pick?.lat, pick?.lng])

  const used = islands.filter(i => places.some(p => p.island_id === i.id))
  const dot = (c: string) => <span className="inline-block h-3 w-3 rounded-full border border-black/10" style={{ background: c }} />
  return <div className="my-3">
    <div ref={el} className="relative z-0 h-80 w-full rounded-md border" />
    <div className="flex flex-wrap gap-x-3 gap-y-1 text-sm mt-2">
      {used.map(i => <span key={i.id} className="inline-flex items-center gap-1">{dot(islandColor(islands, i.id))}{i.name}</span>)}
      {places.some(p => !p.island_id) && <span className="inline-flex items-center gap-1">{dot(GREY)}senza isola</span>}
    </div>
    {onPick && <p className="m text-xs">Tocca la mappa per mettere le coordinate del nuovo luogo.</p>}
  </div>
}