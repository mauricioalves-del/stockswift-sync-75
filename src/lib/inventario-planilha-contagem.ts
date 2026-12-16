// Planilha de contagem às cegas: a equipe sem aparelho conta no papel/Excel e a contagem é importada depois.
// Nunca leva saldo do sistema. Aba 1 = lista da dupla; aba 2 = itens achados fisicamente fora da lista.

export const ABA_CONTAGEM = "Contagem";
export const ABA_FORA = "Fora da lista";
export const CAB_CONTAGEM = ["SKU", "Produto", "UM", "Grupo", "Família", "Lote", "Quantidade contada", "Local no estoque", "Observação"];
export const CAB_FORA = ["SKU", "Produto", "UM", "Lote", "Quantidade contada", "Local no estoque", "Observação"];

export type ItemLista = { id: string; codigo_produto: string; descricao: string; lote: string; grupo: string | null; unidade: string | null };
export type Lancamento = { id: string; sku: string; descricao: string; lote: string; qtd: number; local: string; obs: string };
export type ForaLista = { sku: string; descricao: string; lote: string; qtd: number; local: string; obs: string };
export type LeituraPlanilha = { lancamentos: Lancamento[]; fora: ForaLista[]; avisos: string[]; emBranco: number };

type Celula = string | number | null;

/** Linhas da aba "Contagem": mesma ordem da tela, quantidade em branco (contagem cega). */
export function linhasContagemCega(itens: ItemLista[], familia: (sku: string) => string | undefined = () => undefined): Celula[][] {
  return [CAB_CONTAGEM, ...itens.map((i) => [i.codigo_produto, i.descricao, i.unidade ?? "", i.grupo ?? "", familia(i.codigo_produto) ?? "", i.lote ?? "", null, null, null])];
}

/** Aba "Fora da lista": só o cabeçalho e linhas vazias para preencher à mão. */
export function linhasForaDaLista(vazias = 40): Celula[][] {
  return [CAB_FORA, ...Array.from({ length: vazias }, () => CAB_FORA.map(() => null))];
}

const txt = (v: unknown) => (v == null ? "" : String(v).trim());
const semAcento = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
/** Código como texto: Excel pode devolver número (perde zeros) ou "123.0". */
const codigo = (v: unknown) => txt(v).replace(/^="?|"$/g, "").replace(/\.0+$/, "");
const semZeros = (s: string) => s.replace(/^0+/, "").toUpperCase();
const chave = (sku: string, lote: string) => `${sku.toUpperCase()}|${lote.toUpperCase()}`;
const chaveSolta = (sku: string, lote: string) => `${semZeros(sku)}|${semZeros(lote)}`;

/** Quantidade em formato brasileiro ou numérico; null = em branco; NaN = inválida. */
export function lerQuantidade(v: unknown): number | null {
  if (v == null || txt(v) === "") return null;
  if (typeof v === "number") return v;
  let s = txt(v).replace(/\s/g, "");
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  return /^\d+(\.\d+)?$/.test(s) ? Number(s) : NaN;
}

function colunas(cab: unknown[]) {
  const n = cab.map((c) => semAcento(txt(c)));
  const acha = (...nomes: string[]) => n.findIndex((c) => nomes.some((x) => c === x || c.startsWith(x)));
  return { sku: acha("sku", "codproduto", "codigo", "idproduto"), desc: acha("produto", "descricao"), lote: acha("lote", "idlote"), qtd: acha("quantidadecontada", "quantidade", "qtd", "contado", "contagem"), local: acha("localnoestoque", "local", "endereco"), obs: acha("observacao", "obs") };
}

/**
 * Lê as duas abas e casa cada linha preenchida com a lista da dupla (SKU + lote).
 * O que não está na lista vira "fora da lista". Linhas sem quantidade são ignoradas (seguem pendentes).
 */
export function lerPlanilhaContagem(abas: { nome: string; linhas: unknown[][] }[], itens: ItemLista[]): LeituraPlanilha {
  const exato = new Map<string, ItemLista>(), solto = new Map<string, ItemLista | null>();
  for (const i of itens) {
    exato.set(chave(i.codigo_produto, i.lote ?? ""), i);
    const k = chaveSolta(i.codigo_produto, i.lote ?? ""); solto.set(k, solto.has(k) ? null : i); // null = ambíguo
  }
  const descSku = new Map(itens.map((i) => [semZeros(i.codigo_produto), i]));
  const lanc = new Map<string, Lancamento>(), fora = new Map<string, ForaLista>(), avisos: string[] = []; let emBranco = 0;
  const junta = (a: string, b: string) => (a && b && a !== b ? `${a} · ${b}` : a || b);
  for (const aba of abas) {
    const [cab, ...resto] = aba.linhas; if (!cab) continue;
    const c = colunas(cab);
    if (c.sku < 0 || c.qtd < 0) { avisos.push(`Aba "${aba.nome}": faltam as colunas SKU e Quantidade contada.`); continue; }
    resto.forEach((r, n) => {
      const sku = codigo(r[c.sku]); if (!sku) return;
      const lote = c.lote >= 0 ? codigo(r[c.lote]) : "", qtd = lerQuantidade(r[c.qtd]), onde = `Aba "${aba.nome}", linha ${n + 2} (${sku}${lote ? ` · ${lote}` : ""})`;
      if (qtd == null) { emBranco++; return; }
      if (!(qtd >= 0)) { avisos.push(`${onde}: quantidade inválida "${txt(r[c.qtd])}".`); return; }
      const local = c.local >= 0 ? txt(r[c.local]) : "", obs = c.obs >= 0 ? txt(r[c.obs]) : "";
      const item = exato.get(chave(sku, lote)) ?? solto.get(chaveSolta(sku, lote)) ?? null;
      if (item) {
        const a = lanc.get(item.id);
        if (a) { avisos.push(`${onde}: lote repetido na planilha — quantidades somadas.`); a.qtd += qtd; a.local = junta(a.local, local); a.obs = junta(a.obs, obs); }
        else lanc.set(item.id, { id: item.id, sku: item.codigo_produto, descricao: item.descricao, lote: item.lote ?? "", qtd, local, obs });
        return;
      }
      const conhecido = descSku.get(semZeros(sku)), skuFinal = conhecido?.codigo_produto ?? sku, k = chave(skuFinal, lote), a = fora.get(k);
      if (a) { avisos.push(`${onde}: item repetido na planilha — quantidades somadas.`); a.qtd += qtd; a.local = junta(a.local, local); a.obs = junta(a.obs, obs); }
      else fora.set(k, { sku: skuFinal, descricao: conhecido?.descricao ?? (c.desc >= 0 ? txt(r[c.desc]) : ""), lote, qtd, local, obs });
    });
  }
  return { lancamentos: [...lanc.values()], fora: [...fora.values()], avisos, emBranco };
}
