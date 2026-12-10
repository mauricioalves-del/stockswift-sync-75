// Rota própria (carro da Mágio) na Grande SP: regras puras do planejamento — dias úteis do período, agrupamento
// das entregas em rotas que cabem na jornada e distribuição das rotas nos dias. Sem rede (o servidor usa o OSRM
// para ordenar cada rota e medir km/tempo reais).

export type ConfigRota = {
  inicio: string;            // AAAA-MM-DD
  fim: string;               // AAAA-MM-DD
  dias_semana: number[];     // 0=dom … 6=sáb
  saida: string;             // HH:MM
  jornada_h: number;         // horas máximas por rota (saída → volta à fábrica)
  parada_min: number;        // minutos por entrega
  veiculos: number;          // carros por dia
  max_paradas: number;       // 0 = sem limite
  folga_transito_pct: number; // acréscimo sobre o tempo de direção do mapa
  distribuir: "regioes" | "cedo" | "equilibrar"; // regioes = Norte/Leste/Sul/Oeste + Interior; cedo = menos dias/km; equilibrar = espalha
};

/** Segunda a sexta da próxima semana a partir de uma data (AAAA-MM-DD). */
export function proximaSemana(hoje: string): { inicio: string; fim: string } {
  const d = new Date(`${hoje}T12:00:00Z`);
  const ate = ((8 - d.getUTCDay()) % 7) || 7; // dias até a próxima segunda
  const seg = new Date(d.getTime() + ate * 864e5); const sex = new Date(seg.getTime() + 4 * 864e5);
  return { inicio: seg.toISOString().slice(0, 10), fim: sex.toISOString().slice(0, 10) };
}

export const CONFIG_ROTA_PADRAO = (hoje: string): ConfigRota => ({
  ...proximaSemana(hoje), dias_semana: [1, 2, 3, 4, 5], saida: "08:00", jornada_h: 8, parada_min: 10, veiculos: 1, max_paradas: 0, folga_transito_pct: 40, distribuir: "regioes",
});

/** Lê a configuração salva/digitada, com limites sensatos. */
export function lerConfigRota(v: Partial<Record<keyof ConfigRota, unknown>> | null | undefined, hoje: string): ConfigRota {
  const p = CONFIG_ROTA_PADRAO(hoje); const o = v ?? {};
  const n = (x: unknown, d: number, min: number, max: number) => { const k = Number(String(x ?? "").replace(",", ".")); return Number.isFinite(k) && String(x ?? "").trim() !== "" ? Math.min(max, Math.max(min, k)) : d; };
  const data = (x: unknown, d: string) => (/^\d{4}-\d{2}-\d{2}$/.test(String(x ?? "")) ? String(x) : d);
  const dias = Array.isArray(o.dias_semana) ? [...new Set((o.dias_semana as unknown[]).map(Number).filter((x) => x >= 0 && x <= 6))].sort() : p.dias_semana;
  return {
    inicio: data(o.inicio, p.inicio), fim: data(o.fim, p.fim), dias_semana: dias.length ? dias : p.dias_semana,
    saida: /^\d{2}:\d{2}$/.test(String(o.saida ?? "")) ? String(o.saida) : p.saida,
    jornada_h: n(o.jornada_h, p.jornada_h, 1, 14), parada_min: n(o.parada_min, p.parada_min, 1, 120), veiculos: Math.round(n(o.veiculos, p.veiculos, 1, 10)),
    max_paradas: Math.round(n(o.max_paradas, p.max_paradas, 0, 200)), folga_transito_pct: n(o.folga_transito_pct, p.folga_transito_pct, 0, 200),
    distribuir: o.distribuir === "equilibrar" ? "equilibrar" : o.distribuir === "cedo" ? "cedo" : "regioes",
  };
}

/** Datas de entrega do período (só os dias da semana marcados). */
export function diasDoPeriodo(c: Pick<ConfigRota, "inicio" | "fim" | "dias_semana">): string[] {
  const out: string[] = []; let d = new Date(`${c.inicio}T12:00:00Z`); const fim = new Date(`${c.fim}T12:00:00Z`);
  for (let i = 0; d <= fim && i < 120; i++, d = new Date(d.getTime() + 864e5)) if (c.dias_semana.includes(d.getUTCDay())) out.push(d.toISOString().slice(0, 10));
  return out;
}

/** Região da rota: Grande SP ou Interior (estado de SP fora da Grande SP). Rotas nunca misturam as duas. */
export type Regiao = "GRANDE_SP" | "INTERIOR";
export const ROT_REGIAO: Record<Regiao, string> = { GRANDE_SP: "Grande SP", INTERIOR: "Interior" };
export type PontoRota = { id: string; lat: number; lng: number; regiao?: Regiao };
/** Setor da rota: os 4 quadrantes da Grande SP em volta da fábrica e o Interior. */
export type Setor = "NORTE" | "LESTE" | "SUL" | "OESTE" | "INTERIOR";
export const ROT_SETOR: Record<Setor, string> = { NORTE: "Norte", LESTE: "Leste", SUL: "Sul", OESTE: "Oeste", INTERIOR: "Interior" };
/** Distância em linha reta (km). */
export function haversineKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const R = 6371, r = Math.PI / 180, dLat = (b.lat - a.lat) * r, dLng = (b.lng - a.lng) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}
const FATOR_RUA = 1.35, VEL_KMH = 24; // estimativa urbana para agrupar; o tempo real vem do mapa depois

/** Estimativa de minutos de uma rota (vizinho mais próximo, ida e volta à fábrica). */
export function estimarMinutos(pts: PontoRota[], origem: { lat: number; lng: number }, c: Pick<ConfigRota, "parada_min" | "folga_transito_pct">) {
  let km = 0, atual = origem; const resta = [...pts];
  while (resta.length) {
    let k = 0, best = Infinity; resta.forEach((p, i) => { const d = haversineKm(atual, p); if (d < best) { best = d; k = i; } });
    km += best; atual = resta.splice(k, 1)[0];
  }
  km += haversineKm(atual, origem);
  return (km * FATOR_RUA / VEL_KMH) * 60 * (1 + c.folga_transito_pct / 100) + pts.length * c.parada_min;
}

/** Ordena por ângulo em volta da fábrica, começando no maior "vazio" — assim cada fatia é uma região contígua. */
function porAngulo(pts: PontoRota[], origem: { lat: number; lng: number }) {
  const a = pts.map((p) => ({ p, ang: Math.atan2(p.lat - origem.lat, (p.lng - origem.lng) * Math.cos((origem.lat * Math.PI) / 180)) })).sort((x, y) => x.ang - y.ang);
  if (a.length < 2) return a.map((x) => x.p);
  let gap = -1, ini = 0;
  for (let i = 0; i < a.length; i++) { const prox = a[(i + 1) % a.length].ang + (i + 1 === a.length ? 2 * Math.PI : 0); const g = prox - a[i].ang; if (g > gap) { gap = g; ini = (i + 1) % a.length; } }
  return [...a.slice(ini), ...a.slice(0, ini)].map((x) => x.p);
}

/** Agrupa as entregas em rotas: varredura angular, fechando a rota quando passaria da jornada ou do limite de paradas.
 *  Com `alvo`, divide em exatamente `alvo` rotas de tamanho parecido (para espalhar no período). */
export function agruparRotas(pts: PontoRota[], origem: { lat: number; lng: number }, c: ConfigRota, alvo?: number): PontoRota[][] {
  if (!pts.length) return [];
  const seq = porAngulo(pts, origem);
  if (alvo && alvo > 0) {
    const k = Math.min(alvo, seq.length); const out: PontoRota[][] = [];
    for (let i = 0; i < k; i++) out.push(seq.slice(Math.round((i * seq.length) / k), Math.round(((i + 1) * seq.length) / k)));
    return out.filter((g) => g.length);
  }
  const lim = c.jornada_h * 60; const out: PontoRota[][] = []; let cur: PontoRota[] = [];
  for (const p of seq) {
    const teste = [...cur, p];
    if (cur.length && (estimarMinutos(teste, origem, c) > lim || (c.max_paradas > 0 && teste.length > c.max_paradas))) { out.push(cur); cur = [p]; }
    else cur = teste;
  }
  if (cur.length) out.push(cur);
  return out;
}

/** Plano completo: quantas rotas, e em que dia/carro cada uma sai. Rotas além da capacidade do período ficam sem dia. */
export function planejar(pts: PontoRota[], origem: { lat: number; lng: number }, c: ConfigRota) {
  const dias = diasDoPeriodo(c);
  const vagas = dias.flatMap((dia) => Array.from({ length: c.veiculos }, (_, v) => ({ dia, veiculo: v + 1 })));
  if (c.distribuir === "regioes") {
    // uma rota por setor (Norte, Leste, Sul, Oeste) e uma do Interior; cada rota ocupa um carro num dia
    const rs = rotasPorRegiao(pts, origem);
    const rotas = rs.map((r, i) => ({ ordem: i + 1, pontos: r.pontos, regiao: r.regiao, setor: r.setor as Setor | null, dia: vagas[i]?.dia ?? null, veiculo: vagas[i]?.veiculo ?? 1, estimativa_min: Math.round(estimarMinutos(r.pontos, origem, c)) }));
    return { dias, vagas: vagas.length, rotas, minimas: rs.length, cabe: rs.length <= vagas.length };
  }
  // Grande SP e Interior são planejados separados (uma rota nunca mistura as duas regiões)
  const regioes = (["GRANDE_SP", "INTERIOR"] as Regiao[]).map((r) => ({ r, pts: pts.filter((p) => (p.regiao ?? "GRANDE_SP") === r) })).filter((x) => x.pts.length);
  const minPor = regioes.map((x) => agruparRotas(x.pts, origem, c));
  const minimas = minPor.flat();
  const equilibrar = c.distribuir === "equilibrar" && vagas.length > minimas.length;
  const grupos: { g: PontoRota[]; regiao: Regiao }[] = regioes.flatMap((x, k) => {
    const alvo = equilibrar ? Math.min(x.pts.length, Math.max(minPor[k].length, Math.floor((vagas.length * x.pts.length) / pts.length))) : 0;
    return (alvo > minPor[k].length ? agruparRotas(x.pts, origem, c, alvo) : minPor[k]).map((g) => ({ g, regiao: x.r }));
  });
  // cada rota pega a próxima vaga (dia 1 carro 1, dia 1 carro 2…); rotas da mesma região ficam em sequência
  const rotas = grupos.map(({ g, regiao }, i) => ({ ordem: i + 1, pontos: g, regiao, setor: (regiao === "INTERIOR" ? "INTERIOR" : null) as Setor | null, dia: vagas[i]?.dia ?? null, veiculo: vagas[i]?.veiculo ?? 1, estimativa_min: Math.round(estimarMinutos(g, origem, c)) }));
  return { dias, vagas: vagas.length, rotas, minimas: minimas.length, cabe: grupos.length <= vagas.length };
}

/** HH:MM + minutos. */
export function somaHora(hhmm: string, min: number) {
  const [h, m] = hhmm.split(":").map(Number); const t = h * 60 + m + Math.round(min);
  return `${String(Math.floor(t / 60) % 24).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
}

/** Links do Google Maps em trechos (o link aceita até 9 paradas intermediárias). */
export function linksGoogleMaps(origem: { lat: number; lng: number }, paradas: { lat: number; lng: number }[], voltar = true) {
  const pts = voltar ? [...paradas, origem] : paradas; const out: string[] = []; let de = origem;
  for (let i = 0; i < pts.length; i += 10) {
    const bloco = pts.slice(i, i + 10); const ate = bloco[bloco.length - 1]; const meio = bloco.slice(0, -1);
    const f = (p: { lat: number; lng: number }) => `${p.lat.toFixed(6)},${p.lng.toFixed(6)}`;
    out.push(`https://www.google.com/maps/dir/?api=1&travelmode=driving&origin=${f(de)}&destination=${f(ate)}${meio.length ? `&waypoints=${encodeURIComponent(meio.map(f).join("|"))}` : ""}`);
    de = ate;
  }
  return out;
}

/** Quadrante do ponto em relação à fábrica (rumo: norte 315°–45°, leste 45°–135°, sul 135°–225°, oeste 225°–315°). */
export function setorDe(p: { lat: number; lng: number }, origem: { lat: number; lng: number }): Exclude<Setor, "INTERIOR"> {
  const ang = ((Math.atan2((p.lng - origem.lng) * Math.cos((origem.lat * Math.PI) / 180), p.lat - origem.lat) * 180) / Math.PI + 360) % 360;
  return ang < 45 || ang >= 315 ? "NORTE" : ang < 135 ? "LESTE" : ang < 225 ? "SUL" : "OESTE";
}
/** Ordem por vizinho mais próximo saindo da fábrica, e km da volta completa (linha reta; só para comparar alternativas). */
function vizinho(pts: PontoRota[], origem: { lat: number; lng: number }) {
  const out: PontoRota[] = []; const resta = [...pts]; let atual: { lat: number; lng: number } = origem;
  while (resta.length) { let k = 0, best = Infinity; resta.forEach((p, i) => { const d = haversineKm(atual, p); if (d < best) { best = d; k = i; } }); atual = resta.splice(k, 1)[0]; out.push(atual as PontoRota); }
  return out;
}
export function kmVolta(seq: { lat: number; lng: number }[], origem: { lat: number; lng: number }) {
  let km = 0, a = origem; for (const p of seq) { km += haversineKm(a, p); a = p; } return seq.length ? km + haversineKm(a, origem) : 0;
}
/** Menor desvio (km) para encaixar o ponto numa rota já ordenada. */
export function desvioInsercao(seq: { lat: number; lng: number }[], p: { lat: number; lng: number }, origem: { lat: number; lng: number }) {
  const c = [origem, ...seq, origem]; let best = Infinity;
  for (let i = 0; i < c.length - 1; i++) best = Math.min(best, haversineKm(c[i], p) + haversineKm(p, c[i + 1]) - haversineKm(c[i], c[i + 1]));
  return best;
}
/** Rotas por região: Grande SP em 4 rotas (Norte, Leste, Sul, Oeste) e o Interior numa rota só (um dia). Entrega do
 *  interior que sai mais barata encaixada numa rota da Grande SP (desvio menor que a economia na rota do interior) vai
 *  junto com ela. */
export function rotasPorRegiao(pts: PontoRota[], origem: { lat: number; lng: number }) {
  const set: Record<Exclude<Setor, "INTERIOR">, PontoRota[]> = { NORTE: [], LESTE: [], SUL: [], OESTE: [] };
  for (const p of pts) if (p.regiao !== "INTERIOR") set[setorDe(p, origem)].push(p);
  let interior = pts.filter((p) => p.regiao === "INTERIOR");
  for (;;) {
    let melhor: { p: PontoRota; s: Exclude<Setor, "INTERIOR">; ganho: number } | null = null;
    const kmInt = kmVolta(vizinho(interior, origem), origem);
    for (const p of interior) {
      const econ = kmInt - kmVolta(vizinho(interior.filter((x) => x !== p), origem), origem);
      for (const s of Object.keys(set) as Exclude<Setor, "INTERIOR">[]) {
        if (!set[s].length) continue;
        const ganho = econ - desvioInsercao(vizinho(set[s], origem), p, origem);
        if (ganho > 0 && (!melhor || ganho > melhor.ganho)) melhor = { p, s, ganho };
      }
    }
    if (!melhor) break;
    set[melhor.s].push(melhor.p); interior = interior.filter((x) => x !== melhor!.p);
  }
  const out: { setor: Setor; regiao: Regiao; pontos: PontoRota[] }[] = (Object.keys(set) as Exclude<Setor, "INTERIOR">[]).filter((s) => set[s].length).map((s) => ({ setor: s, regiao: "GRANDE_SP" as Regiao, pontos: set[s] }));
  if (interior.length) out.push({ setor: "INTERIOR", regiao: "INTERIOR", pontos: interior });
  return out;
}
