// Pedágios da rota própria: cruza o traçado da rota (GeoJSON LineString, [lng, lat]) com as praças cadastradas e
// devolve as praças pagas, na ordem da rota. Uma praça tem várias cabines (uma por faixa/sentido): só conta a cabine a
// poucos metros do traçado — o sentido certo — e cabines vizinhas da mesma praça contam uma vez só.
import type { TipoVeiculo } from "./terceiros";

export type Praca = { id?: string; osm_id: string | null; nome: string; operador?: string | null; lat: number; lng: number; valor_carro: number | null; valor_moto: number | null; ativo?: boolean };
/** `frac`: posição da praça no trajeto (0 = saída da fábrica, 1 = chegada de volta); `volta`: depois da última entrega. */
export type PracaNaRota = { osm_id: string | null; nome: string; operador: string | null; lat: number; lng: number; frac?: number; volta?: boolean };

const R = 6371000;
const rad = (x: number) => (x * Math.PI) / 180;
/** Distância (m) de um ponto a um segmento, em projeção local (precisa para trechos curtos). */
export function distSegmentoM(p: { lat: number; lng: number }, a: [number, number], b: [number, number]) {
  const k = Math.cos(rad(p.lat));
  const ax = rad(a[0] - p.lng) * k * R, ay = rad(a[1] - p.lat) * R, bx = rad(b[0] - p.lng) * k * R, by = rad(b[1] - p.lat) * R;
  const dx = bx - ax, dy = by - ay; const l2 = dx * dx + dy * dy;
  const t = l2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l2)) : 0;
  return { d: Math.hypot(ax + t * dx, ay + t * dy), t };
}
const segM = (a: [number, number], b: [number, number]) => { const k = Math.cos(rad((a[1] + b[1]) / 2)); return Math.hypot(rad(b[0] - a[0]) * k * R, rad(b[1] - a[1]) * R); };

export function caixaDe(coords: [number, number][], margemGraus = 0.01) {
  let s = 90, w = 180, n = -90, e = -180;
  for (const [lng, lat] of coords) { if (lat < s) s = lat; if (lat > n) n = lat; if (lng < w) w = lng; if (lng > e) e = lng; }
  return { s: s - margemGraus, w: w - margemGraus, n: n + margemGraus, e: e + margemGraus };
}

/** Praças cruzadas pelo traçado: cabine a até `raioM` do caminho; cabines a menos de `juntarM` (ao longo da rota) viram uma praça. */
export function pracasNaRota(coords: [number, number][], pracas: Praca[], raioM = 35, juntarM = 600): PracaNaRota[] {
  if (coords.length < 2 || !pracas.length) return [];
  const bb = caixaDe(coords, 0.005);
  const cand = pracas.filter((p) => p.ativo !== false && p.lat >= bb.s && p.lat <= bb.n && p.lng >= bb.w && p.lng <= bb.e);
  if (!cand.length) return [];
  // distância acumulada ao longo da rota, para ordenar e juntar cabines
  const acc: number[] = [0]; for (let i = 1; i < coords.length; i++) acc[i] = acc[i - 1] + segM(coords[i - 1], coords[i]);
  const achados: { p: Praca; pos: number }[] = [];
  for (const p of cand) {
    // a rota pode passar pela mesma cabine mais de uma vez (ida e volta pela mesma pista): conta cada passagem
    let ultimo = -Infinity;
    for (let i = 1; i < coords.length; i++) {
      const { d, t } = distSegmentoM(p, coords[i - 1], coords[i]);
      if (d <= raioM) { const pos = acc[i - 1] + t * (acc[i] - acc[i - 1]); if (pos - ultimo > juntarM) { achados.push({ p, pos }); ultimo = pos; } }
    }
  }
  achados.sort((a, b) => a.pos - b.pos);
  const out: { p: Praca; pos: number }[] = [];
  for (const a of achados) {
    const prev = out[out.length - 1];
    if (prev && a.pos - prev.pos < juntarM && (prev.p.operador ?? "") === (a.p.operador ?? "")) { if ((a.p.valor_carro ?? 0) > (prev.p.valor_carro ?? 0)) prev.p = a.p; continue; }
    out.push({ ...a });
  }
  const tot = acc[acc.length - 1] || 1;
  return out.map(({ p, pos }) => ({ osm_id: p.osm_id, nome: p.nome, operador: p.operador ?? null, lat: p.lat, lng: p.lng, frac: Math.round((pos / tot) * 1000) / 1000 }));
}

/** Pedágio de um veículo: carro/utilitário = tarifa de carro; van (2 eixos, rodagem dupla) = 2×; moto = tarifa de moto. */
export const fatorPedagio = (tipo: TipoVeiculo | "NELSON") => (tipo === "VAN" ? 2 : 1);
export function valorPedagios(lista: readonly PracaNaRota[], tabela: readonly Praca[], tipo: TipoVeiculo | "NELSON" = "CARRO") {
  let total = 0, semValor = 0;
  const itens = lista.map((x) => {
    const p = tabela.find((t) => (x.osm_id && t.osm_id === x.osm_id) || (!x.osm_id && t.nome === x.nome && t.lat === x.lat));
    const v = p == null ? null : p.ativo === false ? 0 : tipo === "MOTO" ? p.valor_moto : p.valor_carro != null ? p.valor_carro * fatorPedagio(tipo) : null;
    if (v == null) semValor++; else total += v;
    return { ...x, valor: v };
  });
  return { total: Math.round(total * 100) / 100, semValor, itens };
}

/** Lê o retorno do Overpass (toll_booth / toll_gantry) no formato da tabela; valor de "charge" quando o mapa informa. */
export function pracasDoOverpass(elements: any[]): Praca[] {
  const out: Praca[] = [];
  for (const e of elements ?? []) {
    const lat = e.lat ?? e.center?.lat, lng = e.lon ?? e.center?.lon; if (lat == null || lng == null) continue;
    const t = e.tags ?? {}; const ch = String(t.charge ?? "");
    const vc = ch.match(/([\d.]+)\s*BRL\/motorcar/); const vm = ch.match(/([\d.]+)\s*BRL\/motorcycle/);
    const operador = t.operator ? String(t.operator).replace(/^CCR /, "") : null;
    out.push({ osm_id: `${e.type ?? "node"}/${e.id}`, nome: String(t.name || operador || "Pedágio"), operador, lat: +lat, lng: +lng, valor_carro: vc ? +vc[1] : null, valor_moto: vm ? +vm[1] : null });
  }
  return out;
}
