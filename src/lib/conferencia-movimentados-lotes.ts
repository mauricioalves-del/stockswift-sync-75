// Conferência de movimentados por lote: quando o SKU diverge (ou o conferente pede), a linha abre a sublista com todos
// os lotes da composição do produto no almoxarifado (estoque do sistema × WMS), cada um com endereço, sistema e contagem.
import { chaveSku } from "./farol-movimentados";

export type LoteConf = {
  chave: string;            // identificador estável da linha (lote do sistema ou "novo:<n>")
  lote: string;             // "" = sem lote
  validade: string | null;
  sistema: number;          // saldo do lote no sistema (0 para lote fora do sistema)
  endereco: string;         // endereço WMS (sugerido ou digitado)
  enderecosWms: string[];   // endereços onde o WMS tem o lote
  contagem: number | null;
  novo: boolean;            // lote encontrado fisicamente e fora do sistema
};

type Estoque = { id_produto: string; lote: string | null; quantidade: number | null; data_validade?: string | null };
type Posicao = { codigo_produto: string; lote: string | null; endereco: string; quantidade: number | null };

/** Lotes do SKU: tudo o que o sistema tem com saldo no almox, mais os lotes que só o WMS conhece. */
export function lotesDoSku(sku: string, estoque: readonly Estoque[], wms: readonly Posicao[]): LoteConf[] {
  const k = chaveSku(sku);
  const porLote = new Map<string, LoteConf>();
  for (const e of estoque) {
    if (chaveSku(e.id_produto) !== k) continue;
    const lote = String(e.lote ?? "").trim();
    const a = porLote.get(lote) ?? { chave: `sis:${lote}`, lote, validade: e.data_validade ?? null, sistema: 0, endereco: "", enderecosWms: [], contagem: null, novo: false };
    a.sistema = Math.round((a.sistema + (Number(e.quantidade) || 0)) * 10000) / 10000;
    if (!a.validade && e.data_validade) a.validade = e.data_validade;
    porLote.set(lote, a);
  }
  for (const p of wms) {
    if (chaveSku(p.codigo_produto) !== k) continue;
    const lote = String(p.lote ?? "").trim();
    const a = porLote.get(lote) ?? { chave: `sis:${lote}`, lote, validade: null, sistema: 0, endereco: "", enderecosWms: [], contagem: null, novo: false };
    if (p.endereco && !a.enderecosWms.includes(p.endereco)) a.enderecosWms.push(p.endereco);
    porLote.set(lote, a);
  }
  const out = [...porLote.values()].filter((l) => l.sistema !== 0 || l.enderecosWms.length);
  for (const l of out) l.endereco = l.enderecosWms[0] ?? "";
  // FEFO: validade mais curta primeiro; sem validade no fim.
  return out.sort((a, b) => (a.validade ?? "9999").localeCompare(b.validade ?? "9999") || a.lote.localeCompare(b.lote));
}

/** Lotes vindos da conferência gravada no servidor (ou de rascunho antigo) não têm chave/enderecosWms: completa os campos. */
export function normalizarLotes(raw: unknown): LoteConf[] | null {
  if (!Array.isArray(raw)) return null;
  const usadas = new Set<string>();
  return raw.filter((x) => x && typeof x === "object").map((x: any, i) => {
    const lote = String(x.lote ?? "").trim();
    const novo = !!x.novo;
    let chave = typeof x.chave === "string" && x.chave ? x.chave : novo ? `novo:${i}` : `sis:${lote}`;
    if (usadas.has(chave)) chave = `${chave}#${i}`;
    usadas.add(chave);
    const endereco = String(x.endereco ?? "");
    const ends = Array.isArray(x.enderecosWms) ? x.enderecosWms.map(String) : endereco ? [endereco] : [];
    const n = (v: unknown) => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
    return { chave, lote, validade: x.validade ?? null, sistema: n(x.sistema) ?? 0, endereco, enderecosWms: ends, contagem: n(x.contagem), novo };
  });
}

/** Soma da contagem por lote (null enquanto nenhum lote foi contado). */
export function totalLotes(lotes: readonly LoteConf[]): number | null {
  if (!lotes.some((l) => l.contagem !== null)) return null;
  return Math.round(lotes.reduce((s, l) => s + (l.contagem ?? 0), 0) * 10000) / 10000;
}

export const lotesPendentes = (lotes: readonly LoteConf[]) => lotes.filter((l) => l.contagem === null).length;

/** Lotes com diferença (contagem ≠ sistema), base das tratativas por lote. */
export function lotesDivergentes(lotes: readonly LoteConf[]) {
  return lotes.filter((l) => l.contagem !== null && Math.abs(l.contagem - l.sistema) > 1e-9)
    .map((l) => ({ lote: l.lote, endereco: l.endereco, sistema: l.sistema, contagem: l.contagem!, diferenca: Math.round((l.contagem! - l.sistema) * 10000) / 10000 }));
}

/** O endereço digitado ainda não existe no mapeamento do WMS do almoxarifado? */
export const enderecoNovo = (endereco: string, conhecidos: ReadonlySet<string>) => !!endereco.trim() && !conhecidos.has(endereco.trim().toUpperCase());

// Itens para a planilha de correção sistêmica de lote (mesma lógica do inventário: lotesParaCorrecao).
// Só SKUs contados lote a lote; lote não contado mantém o saldo do sistema para não ser zerado por engano.
export function itensCorrecaoLote(linhas: readonly { sku: string; descricao: string; lotes: readonly LoteConf[] | null }[]) {
  return linhas.filter((l) => l.lotes?.some((x) => x.contagem !== null)).flatMap((l) => l.lotes!.map((x) => ({
    codigo_produto: l.sku, descricao: l.descricao, lote: x.lote, qtd_sistema: x.sistema, qtd_contagem: x.contagem ?? x.sistema, qtd_recontagem: null, qtd_final: null,
  })));
}
