// MBR — Controle Logístico: pilar implantado, resultados do fechamento de fretes do mês e visão executiva do mapa de entregas.
// Mesmas regras do Painel Logístico (indicadoresLogistica, zonas do TMS, zonas de SP por polígono/CEP e oportunidades).
import { indicadoresLogistica, type Envio, type FixoPJ, type TrechoPJ } from "../logistica";
import { oportunidades, ZONA_ROTULO, zonaEnvio, type Zona } from "../tms";
import { agruparPorUf, distanciaKm, UF_CENTRO, ZONAS_SP, zonaSpDoEnvio, zonaSpPorCep, type ZonaSP } from "../geo-entregas";
import { fetchAll } from "../fetch-all";
import { supabase } from "@/integrations/supabase/client";
import ufsGeo from "../geo/br-ufs.json";
import zonasGeo from "../geo/sp-zonas.json";
import { mesAnterior } from "./formato";

const sb = supabase as any;
type Indicadores = ReturnType<typeof indicadoresLogistica>;
export type EnvioMapa = Envio & { lat?: number | null; lng?: number | null; cep?: string | null; cidade?: string | null; zona?: string | null };

/** Frentes do pilar, com a data em que cada uma entrou em produção (histórico de entregas do Stock Savvy). */
export const MODULOS_LOGISTICA = [
  { id: "painel", frente: "Painel Logístico + fechamento de fretes", entrega: "Custo por natureza (venda, compra, interno), modal e centro de custo; PJ por km e fixo; transferências Pará ↔ SP", desde: "18/11/2026" },
  { id: "cotacao", frente: "Solicitações e 3 cotações por destino", entrega: "Cotação automática pelas tabelas, estimativa de mercado por IA, Melhor Envio e pedido de cotação por e-mail", desde: "18/11/2026" },
  { id: "executivo", frente: "Visão executiva da cotação", entrega: "Calculadora de custo real da carga e aprovação da diretoria antes de contratar", desde: "20/11/2026" },
  { id: "followup", frente: "Follow-up e portal do prestador", entrega: "Ordem de serviço com status, comprovante e itinerário com rota mais curta saindo da fábrica", desde: "18/11/2026" },
  { id: "cadastros", frente: "Cadastros e perfil de entrega", entrega: "Prestadores, tabelas de frete, embalagem térmica e perfil de carga (chocolate = carga sensível)", desde: "18/11/2026" },
  { id: "mapa", frente: "Mapa de entregas", entrega: "Brasil por estado e zonas de São Paulo, um ponto por entrega geolocalizada pelo CEP", desde: "18/11/2026" },
] as const;

export type UsoTms = {
  prestadores: number; tabelas: number; clientes: number;
  solicitacoes: number; solicitacoesMes: number; cotacoes: number; estimativasIa: number;
  analises: Record<string, number>; ordens: Record<string, number>; itinerarios: number;
};
export type ZonaSpResumo = { id: ZonaSP; nome: string; cor: string; n: number; custo: number };
export type DadosLogistica = {
  mes: string;
  k: Indicadores; kAnt: Indicadores | null;
  serie: { mes: string; venda: number; compra: number; interno: number; pj: number; total: number; envios: number }[];
  primeiroMes: string | null; historicoEnvios: number;
  uso: UsoTms;
  mapa: {
    total: number; geo: number; custo: number;
    porUf: { uf: string; n: number; custo: number }[];
    porRegiao: { zona: Zona; nome: string; n: number; custo: number }[];
    zonasSp: ZonaSpResumo[];
    pontos: { lat: number; lng: number; zona: ZonaSP | null }[];
    /** Coordenadas descartadas: centro genérico da cidade (sem CEP) ou ponto longe do CEP da capital. */
    corrigir: number;
    imgBrasil: string | null; imgSp: string | null;
  };
  oportunidades: { titulo: string; valor: number; acao: string }[];
  /** Trechos do PJ do mês com valor igual ao km (R$ 1/km): o valor do km não veio da planilha. */
  alertaPJ: { trechos: number; total: number; km: number; valor: number; contrato: number } | null;
};
/** Contrato do PJ: R$ 4/km em ativações e R$ 2/km nas demais áreas. */
export const valorKmContrato = (cc: string | null | undefined) => (/ATIVA/i.test(String(cc ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "")) ? 4 : 2);

const fimMes = (m: string) => { const [a, b] = m.split("-").map(Number); return `${m}-${String(new Date(a, b, 0).getDate()).padStart(2, "0")}`; };
const custoEnvio = (e: Envio) => e.frete + e.isopor + e.gelox + e.seguro;
const CENTRO_SP: [number, number] = [-23.5505, -46.6333];
/** Coordenada confiável? Sem CEP no centro genérico de SP = geocodificação da cidade, não do endereço;
 *  CEP da Grande SP com ponto a mais de 80 km = geocodificação errada (vale o CEP). */
export function coordenadaConfiavel(e: { lat?: number | null; lng?: number | null; cep?: string | null }) {
  if (e.lat == null || e.lng == null) return false;
  const cep = String(e.cep ?? "").replace(/\D/g, "");
  if (!cep && Math.abs(e.lat - CENTRO_SP[0]) < 0.002 && Math.abs(e.lng - CENTRO_SP[1]) < 0.002) return false;
  const z = zonaSpPorCep(cep);
  if (z && z !== "interior" && distanciaKm(CENTRO_SP, [e.lat, e.lng]) > 80) return false;
  return true;
}
export const POLIGONOS_SP = (zonasGeo as any).features.map((f: any) => ({ zona: f.properties.zona, geometry: f.geometry }));

/** Indicadores, série mensal, regiões e mapa do mês, a partir das mesmas linhas que o Painel Logístico lê. */
export function montarLogistica(envios: EnvioMapa[], trechos: TrechoPJ[], fixos: FixoPJ[], uso: UsoTms, mes: string): DadosLogistica {
  const de = `${mes}-01`, ate = fimMes(mes), ant = mesAnterior(mes);
  const k = indicadoresLogistica(envios, trechos, fixos, de, ate);
  const temAnt = envios.some((e) => e.data.startsWith(ant)) || trechos.some((t) => t.data.startsWith(ant));
  const kAnt = temAnt ? indicadoresLogistica(envios, trechos, fixos, `${ant}-01`, fimMes(ant)) : null;
  const meses = [...new Set([...envios.map((e) => e.data.slice(0, 7)), ...trechos.map((t) => t.data.slice(0, 7))])].filter((m) => m <= mes).sort();
  const serie = meses.slice(-12).map((m) => {
    const x = indicadoresLogistica(envios, trechos, fixos, `${m}-01`, fimMes(m));
    const n = (nat: string) => x.porNatureza.find((p) => p.k === nat)?.valor ?? 0;
    const venda = Math.round(n("venda")), compra = Math.round(n("compra")), interno = Math.round(n("interno")), pj = Math.round(x.kmPJ + x.fixoPJ);
    return { mes: m, venda, compra, interno, pj, total: venda + compra + interno + pj, envios: x.qtdEnvios };
  });
  const doMes = envios.filter((e) => e.data >= de && e.data <= ate);
  const regiao = new Map<Zona, { n: number; custo: number }>();
  for (const e of doMes) {
    let z = zonaEnvio(e as any);
    // Pará ↔ SP só é transferência quando tem peso (LATAM); entrega a cliente no Pará conta como outro estado
    if ((z === "para_sp" || z === "sp_para") && !e.kg) z = "fora_estado";
    const a = regiao.get(z) ?? { n: 0, custo: 0 }; a.n++; a.custo += custoEnvio(e); regiao.set(z, a);
  }
  const tMes = trechos.filter((t) => t.data >= de && t.data <= ate);
  const iguais = tMes.filter((t) => (t.km ?? 0) > 0 && Math.abs(t.valor - (t.km ?? 0)) < 0.005);
  const zsp = new Map<ZonaSP, { n: number; custo: number }>(); const pontos: DadosLogistica["mapa"]["pontos"] = []; let corrigir = 0;
  for (const e0 of doMes) {
    const ok = coordenadaConfiavel(e0); if (!ok && e0.lat != null && e0.lng != null) corrigir++;
    const e = ok ? e0 : { ...e0, lat: null, lng: null };
    const sp = (e.uf ?? "SP").toUpperCase() === "SP";
    const z = sp ? zonaSpDoEnvio({ ...e, custo: custoEnvio(e) } as any, POLIGONOS_SP) : null;
    if (z) { const a = zsp.get(z) ?? { n: 0, custo: 0 }; a.n++; a.custo += custoEnvio(e); zsp.set(z, a); }
    if (e.lat != null && e.lng != null) pontos.push({ lat: Number(e.lat), lng: Number(e.lng), zona: z });
  }
  return {
    mes, k, kAnt, serie, primeiroMes: meses[0] ?? null, historicoEnvios: envios.filter((e) => e.data <= ate).length, uso,
    mapa: {
      total: doMes.length, geo: pontos.length, custo: doMes.reduce((s, e) => s + custoEnvio(e), 0),
      porUf: agruparPorUf(doMes.map((e) => ({ data: e.data, cliente: e.cliente, uf: e.uf, custo: custoEnvio(e) }))),
      porRegiao: (Object.keys(ZONA_ROTULO) as Zona[]).filter((z) => regiao.get(z)).map((z) => ({ zona: z, nome: ZONA_ROTULO[z], ...regiao.get(z)! })),
      zonasSp: ZONAS_SP.map((z) => ({ id: z.id, nome: z.nome, cor: z.cor, ...(zsp.get(z.id) ?? { n: 0, custo: 0 }) })).filter((z) => z.n),
      pontos, corrigir, imgBrasil: null, imgSp: null,
    },
    oportunidades: oportunidades(doMes, k.pj.residencia),
    alertaPJ: iguais.length >= Math.max(3, tMes.length * 0.5) ? {
      trechos: iguais.length, total: tMes.length, km: iguais.reduce((s, t) => s + (t.km ?? 0), 0), valor: iguais.reduce((s, t) => s + t.valor, 0),
      contrato: Math.round(iguais.reduce((s, t) => s + (t.km ?? 0) * valorKmContrato(t.cc), 0)),
    } : null,
  };
}

// ---------- mapas (SVG para o slide; no navegador vira PNG) ----------
type Geo = { type: "Polygon" | "MultiPolygon"; coordinates: any };
const aneis = (g: Geo): number[][][] => (g.type === "Polygon" ? g.coordinates : g.coordinates.flat(1));
/** Só o contorno externo de cada polígono (os furos das zonas são frestas de quadra e viram pontilhado no slide). */
const externos = (g: Geo): Geo => ({ type: "MultiPolygon", coordinates: (g.type === "Polygon" ? [g.coordinates] : g.coordinates).map((p: any) => [p[0]]) });
type Caixa = { minLng: number; maxLng: number; minLat: number; maxLat: number };
function caixaDe(geos: Geo[]): Caixa {
  const c = { minLng: Infinity, maxLng: -Infinity, minLat: Infinity, maxLat: -Infinity };
  for (const g of geos) for (const r of aneis(g)) for (const [x, y] of r) { c.minLng = Math.min(c.minLng, x); c.maxLng = Math.max(c.maxLng, x); c.minLat = Math.min(c.minLat, y); c.maxLat = Math.max(c.maxLat, y); }
  return c;
}
/** Projeção equirretangular corrigida pela latitude média, centralizada na área útil. */
function projecao(c: Caixa, W: number, H: number, pad: number) {
  const kx = Math.cos((((c.minLat + c.maxLat) / 2) * Math.PI) / 180);
  const larg = (c.maxLng - c.minLng) * kx, alt = c.maxLat - c.minLat;
  const s = Math.min((W - 2 * pad) / larg, (H - 2 * pad) / alt);
  const ox = (W - larg * s) / 2, oy = (H - alt * s) / 2;
  return (lng: number, lat: number): [number, number] => [ox + (lng - c.minLng) * kx * s, oy + (c.maxLat - lat) * s];
}
const caminho = (g: Geo, pr: (lng: number, lat: number) => [number, number]) =>
  aneis(g).map((r) => "M" + r.map(([x, y]) => pr(x, y).map((v) => v.toFixed(1)).join(",")).join("L") + "Z").join("");
const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
function hslHex(h: number, s: number, l: number) {
  s /= 100; l /= 100; const a = s * Math.min(l, 1 - l);
  const f = (n: number) => { const k = (n + h / 30) % 12; return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, "0"); };
  return `#${f(0)}${f(8)}${f(4)}`;
}
/** Mesma escala de azul do mapa da tela (intensidade = raiz do volume relativo). */
export const corVolume = (t: number) => (t <= 0 ? "#eef2f7" : hslHex(222, 35 + 40 * t, 88 - 52 * t));
const MAR = "#cfe3f1", FONTE_SVG = "Arial, Helvetica, sans-serif";
function pilula(x: number, y: number, t: string, tam: number, cor = "#0f172a") {
  const w = t.length * tam * 0.58 + tam * 0.9, h = tam * 1.5;
  return `<g><rect x="${(x - w / 2).toFixed(1)}" y="${(y - h / 2).toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx="${(h / 2).toFixed(1)}" fill="#ffffff" fill-opacity="0.95" stroke="#0f172a" stroke-opacity="0.18"/><text x="${x.toFixed(1)}" y="${(y + tam * 0.36).toFixed(1)}" font-family="${FONTE_SVG}" font-size="${tam}" font-weight="700" fill="${cor}" text-anchor="middle">${esc(t)}</text></g>`;
}

type Caixinha = { x: number; y: number; w: number; h: number };
const colide = (a: Caixinha, b: Caixinha) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
/** Posiciona rótulos sem sobreposição: tenta o ponto e deslocamentos ao redor, na ordem de prioridade recebida. */
function semSobrepor(itens: { x: number; y: number; t: string; tam: number; cor?: string }[]) {
  const ocupadas: Caixinha[] = [], out: string[] = [];
  for (const it of itens) {
    const w = it.t.length * it.tam * 0.58 + it.tam * 0.9, h = it.tam * 1.5, d = h + 4;
    const tentativas = [[0, 0], [0, d], [0, -d], [w * 0.6, 0], [-w * 0.6, 0], [w * 0.6, d], [-w * 0.6, d], [0, 2 * d], [w * 0.6, -d], [-w * 0.6, -d]];
    let pos = tentativas[0];
    for (const t of tentativas) { const c = { x: it.x + t[0] - w / 2, y: it.y + t[1] - h / 2, w, h }; if (!ocupadas.some((o) => colide(o, c))) { pos = t; break; } }
    ocupadas.push({ x: it.x + pos[0] - w / 2, y: it.y + pos[1] - h / 2, w, h });
    out.push(pilula(it.x + pos[0], it.y + pos[1], it.t, it.tam, it.cor));
  }
  return out.join("");
}

/** Brasil por estado, cor pela quantidade de envios do mês e rótulo "UF · n" nos estados atendidos. */
export function svgBrasil(porUf: { uf: string; n: number }[], W = 900, H = 880) {
  const feats = (ufsGeo as any).features as { properties: { uf: string }; geometry: Geo }[];
  const pr = projecao(caixaDe(feats.map((f) => f.geometry)), W, H, 26);
  const n = new Map(porUf.map((x) => [x.uf, x.n])), max = Math.max(1, ...n.values());
  const estados = feats.map((f) => `<path d="${caminho(f.geometry, pr)}" fill="${corVolume(Math.sqrt((n.get(f.properties.uf) ?? 0) / max))}" fill-rule="evenodd" stroke="#ffffff" stroke-width="1.6"/>`).join("");
  const siglas = feats.filter((f) => !n.get(f.properties.uf) && UF_CENTRO[f.properties.uf]).map((f) => { const [x, y] = pr(UF_CENTRO[f.properties.uf][1], UF_CENTRO[f.properties.uf][0]); return `<text x="${x.toFixed(1)}" y="${(y + 5).toFixed(1)}" font-family="${FONTE_SVG}" font-size="14" fill="#64748b" text-anchor="middle">${f.properties.uf}</text>`; }).join("");
  // maior volume primeiro: o rótulo de SP fica no lugar e os vizinhos pequenos se deslocam
  const rotulos = semSobrepor([...n.entries()].filter(([uf]) => UF_CENTRO[uf]).sort((a, b) => b[1] - a[1]).map(([uf, v]) => { const [x, y] = pr(UF_CENTRO[uf][1], UF_CENTRO[uf][0]); return { x, y, t: `${uf} · ${v}`, tam: 19 }; }));
  const leg = [0.15, 0.35, 0.55, 0.75, 1].map((t, i) => `<rect x="${30 + i * 34}" y="${H - 46}" width="34" height="14" fill="${corVolume(Math.sqrt(t))}"/>`).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><rect width="${W}" height="${H}" rx="22" fill="${MAR}"/>${estados}${siglas}${rotulos}${leg}<text x="30" y="${H - 54}" font-family="${FONTE_SVG}" font-size="15" fill="#334155">Envios no mês por estado</text><text x="30" y="${H - 16}" font-family="${FONTE_SVG}" font-size="13" fill="#475569">menos</text><text x="200" y="${H - 16}" font-family="${FONTE_SVG}" font-size="13" fill="#475569" text-anchor="end">mais</text></svg>`;
}

/** Capital e região metropolitana, enquadradas nas entregas do mês: zonas coloridas e uma bolha por endereço
 *  (tamanho = nº de entregas no mesmo ponto). */
export function svgSaoPaulo(zonas: ZonaSpResumo[], pontos: { lat: number; lng: number; zona: ZonaSP | null }[], W = 900, H = 880) {
  const feats = (zonasGeo as any).features as { properties: { zona: ZonaSP }; geometry: Geo }[];
  const capital = caixaDe(feats.filter((f) => f.properties.zona !== "metropolitana").map((f) => f.geometry));
  const metro = caixaDe(feats.map((f) => f.geometry));
  const dentro = pontos.filter((p) => p.lng >= metro.minLng && p.lng <= metro.maxLng && p.lat >= metro.minLat && p.lat <= metro.maxLat);
  // enquadramento: entregas do mês (sem pontos isolados no interior), no mínimo um raio de ~8 km em torno do centro
  const base = dentro.length ? caixaDe([{ type: "Polygon", coordinates: [dentro.map((p) => [p.lng, p.lat])] }]) : capital;
  const cx = (base.minLng + base.maxLng) / 2, cy = (base.minLat + base.maxLat) / 2;
  const meiaL = Math.max((base.maxLng - base.minLng) / 2 * 1.3, 0.09), meiaA = Math.max((base.maxLat - base.minLat) / 2 * 1.3, 0.08);
  const pr = projecao({ minLng: cx - meiaL, maxLng: cx + meiaL, minLat: cy - meiaA, maxLat: cy + meiaA }, W, H, 30);
  const cor = Object.fromEntries(ZONAS_SP.map((z) => [z.id, z.cor])) as Record<ZonaSP, string>;
  const ordem = (z: ZonaSP) => (z === "metropolitana" ? 0 : 1);
  const areas = [...feats].sort((a, b) => ordem(a.properties.zona) - ordem(b.properties.zona)).map((f) => `<path d="${caminho(externos(f.geometry), pr)}" fill="${cor[f.properties.zona]}" fill-opacity="${f.properties.zona === "metropolitana" ? 0.14 : 0.24}" fill-rule="evenodd" stroke="${cor[f.properties.zona]}" stroke-width="2.5" stroke-opacity="0.8"/>`).join("");
  // agrupa entregas no mesmo endereço (≈ 100 m)
  const grupos = new Map<string, { lat: number; lng: number; zona: ZonaSP | null; n: number }>();
  for (const p of dentro) { const k = `${p.lat.toFixed(3)}|${p.lng.toFixed(3)}`; const g = grupos.get(k) ?? { ...p, n: 0 }; g.n++; grupos.set(k, g); }
  const bolhas = [...grupos.values()].sort((a, b) => b.n - a.n).map((g) => {
    const [x, y] = pr(g.lng, g.lat), r = 9 + 5 * Math.sqrt(g.n - 1), c = g.zona ? cor[g.zona] : "#111827";
    return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r.toFixed(1)}" fill="${c}" fill-opacity="0.92" stroke="#ffffff" stroke-width="3"/>${g.n > 1 ? `<text x="${x.toFixed(1)}" y="${(y + 6).toFixed(1)}" font-family="${FONTE_SVG}" font-size="${g.n > 9 ? 15 : 16}" font-weight="700" fill="#ffffff" text-anchor="middle">${g.n}</text>` : ""}`;
  }).join("");
  // nome de cada zona da capital no centro da sua caixa, quando cai dentro do enquadramento
  const nomes = feats.filter((f) => f.properties.zona !== "metropolitana").map((f) => { const c = caixaDe([f.geometry]); const [x, y] = pr((c.minLng + c.maxLng) / 2, (c.minLat + c.maxLat) / 2); return { x, y, id: f.properties.zona }; })
    .filter((p) => p.x > 60 && p.x < W - 60 && p.y > 30 && p.y < H - 30)
    .map((p) => `<text x="${p.x.toFixed(1)}" y="${p.y.toFixed(1)}" font-family="${FONTE_SVG}" font-size="26" font-weight="700" fill="${cor[p.id]}" fill-opacity="0.55" text-anchor="middle" letter-spacing="2">${esc(ZONAS_SP.find((z) => z.id === p.id)!.nome.replace("Zona ", "").toUpperCase())}</text>`).join("");
  const fora = pontos.filter((p) => p.zona && !dentro.includes(p)).length;
  const nota = fora ? `<text x="${W - 24}" y="${H - 22}" font-family="${FONTE_SVG}" font-size="15" fill="#475569" text-anchor="end">+ ${fora} entrega(s) de SP fora do recorte</text>` : "";
  void zonas;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><defs><clipPath id="c"><rect width="${W}" height="${H}" rx="22"/></clipPath></defs><g clip-path="url(#c)"><rect width="${W}" height="${H}" fill="#f1f5f9"/>${areas}${nomes}${bolhas}${nota}</g><rect width="${W}" height="${H}" rx="22" fill="none" stroke="#cbd5e1" stroke-width="2"/></svg>`;
}

/** No navegador: SVG → PNG (2×) para o PowerPoint; sem canvas (testes), devolve o próprio SVG. */
export async function imagemDoSvg(svg: string): Promise<string> {
  const svgData = `data:image/svg+xml;base64,${typeof btoa === "function" ? btoa(unescape(encodeURIComponent(svg))) : Buffer.from(svg).toString("base64")}`;
  if (typeof document === "undefined" || typeof Image === "undefined") return svgData;
  try {
    const W = Number(/width="(\d+)"/.exec(svg)?.[1] ?? 900), H = Number(/height="(\d+)"/.exec(svg)?.[1] ?? 880);
    const img = new Image(); img.src = svgData; await img.decode();
    const c = document.createElement("canvas"); c.width = W * 2; c.height = H * 2;
    const ctx = c.getContext("2d")!; ctx.scale(2, 2); ctx.drawImage(img, 0, 0, W, H);
    return c.toDataURL("image/png");
  } catch { return svgData; }
}

const num = (v: unknown) => (v == null ? null : Number(v));
async function contar(tabela: string, filtro?: (q: any) => any) {
  let q = sb.from(tabela).select("*", { count: "exact", head: true }); if (filtro) q = filtro(q);
  const { count, error } = await q; if (error) throw error; return count ?? 0;
}
async function porStatus(tabela: string) {
  const linhas = await fetchAll<any>((de, ate) => sb.from(tabela).select("status").range(de, ate));
  const m: Record<string, number> = {}; for (const l of linhas) m[l.status] = (m[l.status] ?? 0) + 1; return m;
}

/** Lê o pilar do banco (as mesmas tabelas do Painel Logístico) e desenha os mapas do mês. */
export async function carregarLogistica(mes: string): Promise<DadosLogistica> {
  const fim = fimMes(mes);
  const [envios, trechos, fixos, prestadores, tabelas, clientes, solicitacoes, solicitacoesMes, cotacoes, estimativasIa, itinerarios, analises, ordens] = await Promise.all([
    fetchAll<any>((de, ate) => sb.from("log_envios").select("data, pedido, valor_pedido, cliente, operacao, cc, natureza, modal, km, fora_sp, uf, origem_destino, kg, frete, isopor, gelox, seguro, cobrado, observacao, fonte, chave, lat, lng, cep, cidade, zona").lte("data", fim).order("data").range(de, ate)),
    fetchAll<any>((de, ate) => sb.from("log_trechos_pj").select("*").lte("data", fim).order("data").range(de, ate)),
    fetchAll<any>((de, ate) => sb.from("log_custos_fixos").select("prestador, mes, valor, rateio").range(de, ate)),
    contar("log_prestadores", (q) => q.eq("ativo", true)), contar("log_tabelas_frete", (q) => q.eq("ativo", true)), contar("log_clientes"),
    contar("log_solicitacoes"), contar("log_solicitacoes", (q) => q.gte("created_at", `${mes}-01T00:00:00-03:00`).lte("created_at", `${fim}T23:59:59-03:00`)),
    contar("log_cotacoes"), contar("log_estimativas_ia"), contar("log_itinerarios"), porStatus("log_analises_cotacao"), porStatus("log_ordens"),
  ]);
  const E: EnvioMapa[] = envios.map((e: any) => ({ ...e, frete: +e.frete, isopor: +e.isopor, gelox: +e.gelox, seguro: +e.seguro, cobrado: +e.cobrado, kg: num(e.kg), km: num(e.km), lat: num(e.lat), lng: num(e.lng) }));
  const d = montarLogistica(E, trechos.map((t: any) => ({ ...t, valor: +t.valor, km: num(t.km) })), fixos.map((f: any) => ({ ...f, valor: +f.valor })),
    { prestadores, tabelas, clientes, solicitacoes, solicitacoesMes, cotacoes, estimativasIa, itinerarios, analises, ordens }, mes);
  d.mapa.imgBrasil = await imagemDoSvg(svgBrasil(d.mapa.porUf));
  d.mapa.imgSp = await imagemDoSvg(svgSaoPaulo(d.mapa.zonasSp, d.mapa.pontos));
  return d;
}
