// Mapa das rotas próprias do lote (Leaflet via CDN): uma cor por rota, fábrica em destaque e entregas numeradas.
import { useEffect, useRef, useState } from "react";

const LEAFLET = "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/";
let carregando: Promise<any> | null = null;
function carregarLeaflet(): Promise<any> {
  const w = window as any; if (w.L) return Promise.resolve(w.L); if (carregando) return carregando;
  carregando = new Promise((ok, erro) => {
    const css = document.createElement("link"); css.rel = "stylesheet"; css.href = `${LEAFLET}leaflet.min.css`; document.head.appendChild(css);
    const s = document.createElement("script"); s.src = `${LEAFLET}leaflet.min.js`; s.onload = () => ok(w.L); s.onerror = erro; document.head.appendChild(s);
  });
  return carregando;
}
export const CORES_ROTA = ["#2563eb", "#dc2626", "#16a34a", "#9333ea", "#ea580c", "#0891b2", "#ca8a04", "#db2777", "#4f46e5", "#65a30d", "#0f766e", "#b91c1c"];

export type RotaMapa = { id: string; ordem: number; geometria: any; paradas: { seq: number; lat: number; lng: number; rotulo: string }[] };
export function MapaRotas({ origem, rotas, soltos }: { origem: { lat: number; lng: number; nome?: string } | null; rotas: RotaMapa[]; soltos: { lat: number; lng: number; rotulo: string }[] }) {
  const div = useRef<HTMLDivElement>(null); const mapa = useRef<any>(null); const camada = useRef<any>(null); const [erro, setErro] = useState(false);
  useEffect(() => {
    let vivo = true;
    carregarLeaflet().then((L) => {
      if (!vivo || !div.current) return;
      if (!mapa.current) { mapa.current = L.map(div.current, { scrollWheelZoom: false }); L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { attribution: "© OpenStreetMap", maxZoom: 18 }).addTo(mapa.current); }
      camada.current?.remove(); const g = L.featureGroup().addTo(mapa.current); camada.current = g;
      rotas.forEach((r) => {
        const cor = CORES_ROTA[(r.ordem - 1) % CORES_ROTA.length];
        const coords = r.geometria?.coordinates;
        if (Array.isArray(coords)) L.polyline(coords.map((c: number[]) => [c[1], c[0]]), { color: cor, weight: 3, opacity: 0.75 }).addTo(g);
        r.paradas.forEach((p) => L.circleMarker([p.lat, p.lng], { radius: 6, color: "#fff", weight: 1, fillColor: cor, fillOpacity: 1 }).bindTooltip(`Rota ${r.ordem} · ${p.seq}. ${p.rotulo}`).addTo(g));
      });
      soltos.forEach((p) => L.circleMarker([p.lat, p.lng], { radius: 5, color: "#64748b", weight: 1, fillColor: "#cbd5e1", fillOpacity: 1 }).bindTooltip(`Sem rota · ${p.rotulo}`).addTo(g));
      if (origem) L.circleMarker([origem.lat, origem.lng], { radius: 9, color: "#0f172a", weight: 2, fillColor: "#facc15", fillOpacity: 1 }).bindTooltip(origem.nome ?? "Fábrica").addTo(g);
      const b = g.getBounds(); if (b.isValid()) mapa.current.fitBounds(b.pad(0.05)); else if (origem) mapa.current.setView([origem.lat, origem.lng], 11);
    }).catch(() => setErro(true));
    return () => { vivo = false; };
  }, [origem, rotas, soltos]);
  useEffect(() => () => { mapa.current?.remove(); mapa.current = null; }, []);
  if (erro) return <p className="rounded-md border border-dashed p-4 text-center text-xs text-muted-foreground">Mapa indisponível no momento.</p>;
  return <div ref={div} className="h-[420px] w-full overflow-hidden rounded-lg border" />;
}
