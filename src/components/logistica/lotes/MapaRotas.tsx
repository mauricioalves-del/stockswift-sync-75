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

/** status da parada no acompanhamento: ENTREGUE (verde), NAO_ENTREGUE (vermelho), PARCIAL (âmbar); sem status = cor da rota. */
export type RotaMapa = { id: string; ordem: number; geometria: any; paradas: { seq: number; lat: number; lng: number; rotulo: string; status?: "ENTREGUE" | "NAO_ENTREGUE" | "PARCIAL" | null }[] };
export type VeiculoMapa = { lat: number; lng: number; rotulo: string; ordem: number; trilha?: [number, number][] };
const COR_STATUS = { ENTREGUE: "#16a34a", NAO_ENTREGUE: "#dc2626", PARCIAL: "#f59e0b" } as const;
export function MapaRotas({ origem, rotas, soltos, veiculos = [], altura = "h-[420px]" }: { origem: { lat: number; lng: number; nome?: string } | null; rotas: RotaMapa[]; soltos: { lat: number; lng: number; rotulo: string }[]; veiculos?: VeiculoMapa[]; altura?: string }) {
  const div = useRef<HTMLDivElement>(null); const mapa = useRef<any>(null); const camada = useRef<any>(null); const [erro, setErro] = useState(false);
  const enquadrado = useRef(""); // reenquadra só quando muda o conjunto de rotas (o acompanhamento atualiza sem pular o mapa)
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
        r.paradas.forEach((p) => L.circleMarker([p.lat, p.lng], { radius: p.status ? 7 : 6, color: p.status ? cor : "#fff", weight: p.status ? 2 : 1, fillColor: p.status ? COR_STATUS[p.status] : cor, fillOpacity: 1 })
          .bindTooltip(`Rota ${r.ordem} · ${p.seq}. ${p.rotulo}${p.status === "ENTREGUE" ? " · entregue" : p.status === "NAO_ENTREGUE" ? " · não entregue" : p.status === "PARCIAL" ? " · parcial" : ""}`).addTo(g));
      });
      soltos.forEach((p) => L.circleMarker([p.lat, p.lng], { radius: 5, color: "#64748b", weight: 1, fillColor: "#cbd5e1", fillOpacity: 1 }).bindTooltip(`Sem rota · ${p.rotulo}`).addTo(g));
      if (origem) L.circleMarker([origem.lat, origem.lng], { radius: 9, color: "#0f172a", weight: 2, fillColor: "#facc15", fillOpacity: 1 }).bindTooltip(origem.nome ?? "Fábrica").addTo(g);
      // carros em rota: trilha percorrida (tracejada) e posição atual
      veiculos.forEach((v) => {
        const cor = CORES_ROTA[(v.ordem - 1) % CORES_ROTA.length];
        if (v.trilha && v.trilha.length > 1) L.polyline(v.trilha, { color: cor, weight: 4, opacity: 0.9, dashArray: "6 6" }).addTo(g);
        L.marker([v.lat, v.lng], { icon: L.divIcon({ className: "", iconSize: [30, 30], iconAnchor: [15, 15], html: `<div style="width:30px;height:30px;border-radius:50%;background:${cor};border:3px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center;color:#fff;font:700 12px system-ui">${v.ordem}</div>` }), zIndexOffset: 1000 })
          .bindTooltip(v.rotulo).addTo(g);
      });
      const chave = rotas.map((r) => r.id).join(",");
      if (enquadrado.current !== chave) { enquadrado.current = chave; const b = g.getBounds(); if (b.isValid()) mapa.current.fitBounds(b.pad(0.05)); else if (origem) mapa.current.setView([origem.lat, origem.lng], 11); }
    }).catch(() => setErro(true));
    return () => { vivo = false; };
  }, [origem, rotas, soltos, veiculos]);
  useEffect(() => () => { mapa.current?.remove(); mapa.current = null; }, []);
  if (erro) return <p className="rounded-md border border-dashed p-4 text-center text-xs text-muted-foreground">Mapa indisponível no momento.</p>;
  return <div ref={div} className={`${altura} w-full overflow-hidden rounded-lg border`} />;
}
