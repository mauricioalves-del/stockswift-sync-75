// Rateio do custo de cada rota própria pelas entregas. O custo da rota (combustível, desgaste, motorista, pedágio,
// extras — ou km × tarifa do Nelson) é dividido entre as paradas e, dentro da parada, entre os pedidos do endereço.
//  - DISTANCIA (padrão): cada parada pesa a distância de ida e volta da fábrica até ela — quem está mais longe paga mais.
//  - IGUAL: todas as entregas da rota pagam o mesmo.
// Os centavos são acertados para a soma das entregas bater exatamente com o custo da rota.
import { agruparParadas, haversineKm } from "./rota-propria";

export type MetodoRateio = "DISTANCIA" | "IGUAL";
export const ROT_RATEIO: Record<MetodoRateio, string> = { DISTANCIA: "Pela distância da fábrica (ida e volta)", IGUAL: "Igual por entrega" };
export type Componente = { chave: string; rotulo: string; valor: number };
export type RateioItem = { id: string; parada: number; pedidosNaParada: number; kmIdaVolta: number | null; peso: number; partes: Record<string, number>; total: number };

const r2 = (v: number) => Math.round(v * 100) / 100;
/** Divide `total` pelos pesos em centavos exatos (maior resto recebe o centavo que sobra). */
export function dividirCentavos(total: number, pesos: number[]): number[] {
  const cents = Math.round(total * 100); const soma = pesos.reduce((a, b) => a + b, 0);
  if (!pesos.length) return [];
  const brutos = pesos.map((p) => (soma > 0 ? (cents * p) / soma : cents / pesos.length));
  const base = brutos.map(Math.floor); let resto = cents - base.reduce((a, b) => a + b, 0);
  const ordem = brutos.map((b, i) => ({ i, f: b - Math.floor(b) })).sort((a, b) => b.f - a.f);
  for (let k = 0; resto > 0 && k < ordem.length; k++, resto--) base[ordem[k].i]++;
  return base.map((c) => c / 100);
}

/** Rateia os componentes de custo de uma rota entre as suas entregas (na ordem de visita). */
export function ratearRota(itens: { id: string; lat: number | string | null; lng: number | string | null }[], origem: { lat: number; lng: number } | null, componentes: Componente[], metodo: MetodoRateio = "DISTANCIA"): RateioItem[] {
  if (!itens.length) return [];
  const comPos = itens.filter((i) => i.lat != null && i.lng != null) as { id: string; lat: number | string; lng: number | string }[];
  const grupos = agruparParadas(comPos); const paradaDe = new Map<string, { n: number; qtd: number; km: number }>();
  grupos.forEach((g, k) => { const km = origem ? 2 * haversineKm(origem, g) : 0; for (const i of g.itens) paradaDe.set(i.id, { n: k + 1, qtd: g.itens.length, km }); });
  // peso de cada entrega: distância da parada dividida pelos pedidos dela (mínimo de 1 km para ninguém sair de graça)
  const pesos = itens.map((i) => { const p = paradaDe.get(i.id); if (metodo === "IGUAL" || !p || !origem) return 1; return Math.max(1, p.km) / p.qtd; });
  const somaPeso = pesos.reduce((a, b) => a + b, 0);
  const porComp = componentes.map((c) => dividirCentavos(c.valor, pesos));
  return itens.map((i, k) => {
    const p = paradaDe.get(i.id); const partes: Record<string, number> = {};
    componentes.forEach((c, j) => { partes[c.chave] = porComp[j][k]; });
    return { id: i.id, parada: p?.n ?? 0, pedidosNaParada: p?.qtd ?? 1, kmIdaVolta: p && origem ? r2(p.km) : null, peso: somaPeso ? pesos[k] / somaPeso : 0, partes, total: r2(Object.values(partes).reduce((a, b) => a + b, 0)) };
  });
}
