// Cotação em lote: regras puras (sem rede) — leitura da planilha de endereços, validação, melhor opção e resumo.

/** Padrões do lote: peso por volume, volumes e medidas da caixa, valor médio da mercadoria por entrega (seguro da cotação)
 *  e a regra do frete cobrado do cliente (margem % sobre o frete real e arredondamento para o real de cima). */
export type ParametrosLote = { peso_kg: number; volumes: number; altura: number; largura: number; comprimento: number; valor_declarado: number; margem_pct: number; arredondar: number };
export const PARAMETROS_PADRAO: ParametrosLote = { peso_kg: 1, volumes: 1, altura: 15, largura: 20, comprimento: 25, valor_declarado: 100, margem_pct: 0, arredondar: 0 };
export const ROT_PARAMETROS: [keyof ParametrosLote, string][] = [
  ["valor_declarado", "Valor médio da mercadoria por entrega (R$)"], ["peso_kg", "Peso por volume (kg)"], ["volumes", "Volumes por entrega"],
  ["altura", "Altura (cm)"], ["largura", "Largura (cm)"], ["comprimento", "Comprimento (cm)"], ["margem_pct", "Margem sobre o frete (%)"],
];
/** Lê os parâmetros digitados (vírgula decimal); vazio ou inválido volta ao padrão, margem e arredondamento aceitam zero. */
export function lerParametros(v: Record<string, unknown>): ParametrosLote {
  const out = { ...PARAMETROS_PADRAO };
  for (const k of Object.keys(PARAMETROS_PADRAO) as (keyof ParametrosLote)[]) {
    const n = Number(String(v[k] ?? "").replace(",", "."));
    if (String(v[k] ?? "").trim() === "" || !Number.isFinite(n) || n < 0) continue;
    if (n === 0 && k !== "margem_pct" && k !== "arredondar") continue;
    out[k] = n;
  }
  return out;
}
/** Frete a cobrar do cliente: frete real × (1 + margem) e, se pedido, arredondado para o real de cima. */
export function precoCobrar(preco: number | null | undefined, p: Partial<ParametrosLote> | null | undefined): number | null {
  if (preco == null || !(preco > 0)) return null;
  const v = preco * (1 + (Number(p?.margem_pct) || 0) / 100);
  return Number(p?.arredondar) ? Math.ceil(v - 1e-9) : Math.round(v * 100) / 100;
}

export type LinhaLote = {
  linha: number; cliente: string | null; pedido: string | null; endereco: string; numero: string | null; complemento: string | null;
  bairro: string | null; cidade: string | null; uf: string | null; cep: string; peso_kg: number | null; volumes: number | null; valor: number | null; erros: string[];
};
export type Cotacao = { fonte: "MELHOR_ENVIO" | "LALAMOVE"; servico: string; transportadora: string; preco: number | null; prazo: number | null; distancia_km?: number | null; erro: string | null };

const sem = (s: unknown) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase();
const txt = (v: unknown) => { const s = String(v ?? "").trim(); return s && s !== "0" ? s : null; };
const numero = (v: unknown) => {
  if (v == null || v === "") return null; if (typeof v === "number") return Number.isFinite(v) ? v : null;
  let s = String(v).replace(/R\$|\s/g, ""); if (/,\d{1,3}$/.test(s)) s = s.replace(/\./g, "").replace(",", "."); else s = s.replace(/,/g, "");
  const n = Number(s); return Number.isFinite(n) ? n : null;
};
/** CEP com 8 dígitos (a planilha costuma perder o zero à esquerda: 5382070 → 05382070). */
export const cepPlanilha = (v: unknown) => { const d = String(v ?? "").replace(/\D/g, ""); return d && d.length <= 8 ? d.padStart(8, "0") : d; };
const pega = (r: Record<string, unknown>, ...nomes: string[]) => {
  const ks = Object.keys(r); for (const n of nomes) { const k = ks.find((x) => sem(x) === sem(n)); if (k != null && r[k] != null && r[k] !== "") return r[k]; }
  return null;
};
const UFS = new Set("AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO".split(" "));

/** Linhas da planilha → endereços do lote (colunas flexíveis: Endereço, Número, Complemento, Bairro, Cidade, UF, CEP, Cliente, Pedido, Peso, Volumes, Valor). */
export function prepararLote(rows: Record<string, unknown>[]): LinhaLote[] {
  return rows.map((r, i) => {
    const cep = cepPlanilha(pega(r, "CEP", "Cep destino"));
    const uf = (txt(pega(r, "UF", "Estado")) ?? "").toUpperCase() || null;
    const l: LinhaLote = {
      linha: i + 2, cliente: txt(pega(r, "Cliente", "Nome", "Destinatário", "Destinatario")), pedido: txt(pega(r, "Pedido", "Nº pedido", "NF", "Nota")),
      endereco: String(pega(r, "Endereço", "Endereco", "Logradouro", "Rua") ?? "").trim(), numero: txt(pega(r, "Número", "Numero", "Nº", "Nro")),
      complemento: txt(pega(r, "Complemento")), bairro: txt(pega(r, "Bairro")), cidade: txt(pega(r, "Cidade", "Município", "Municipio")), uf, cep,
      peso_kg: numero(pega(r, "Peso", "Peso (kg)", "Peso kg")), volumes: numero(pega(r, "Volumes", "Qtd volumes", "Caixas")), valor: numero(pega(r, "Valor", "Valor do pedido", "Valor NF")), erros: [],
    };
    if (cep.length !== 8) l.erros.push("CEP inválido");
    if (!l.endereco) l.erros.push("sem endereço");
    if (uf && !UFS.has(uf)) l.erros.push("UF inválida");
    if (l.volumes != null && !(l.volumes > 0)) l.volumes = null;
    if (l.peso_kg != null && !(l.peso_kg > 0)) l.peso_kg = null;
    return l;
  }).filter((l) => l.endereco || l.cep);
}

/** Lalamove só para entregas em SP (estado); Melhor Envio para todas. */
export const cotaLalamove = (uf: string | null | undefined) => String(uf ?? "").toUpperCase() === "SP";

/** Opção mais barata entre as cotações válidas. */
export function melhorOpcao(cs: readonly Cotacao[]): Cotacao | null {
  const ok = cs.filter((c) => !c.erro && c.preco != null && c.preco > 0);
  return ok.sort((a, b) => a.preco! - b.preco! || (a.prazo ?? 99) - (b.prazo ?? 99))[0] ?? null;
}

export const ROT_FONTE: Record<string, string> = { MELHOR_ENVIO: "Melhor Envio", LALAMOVE: "Lalamove" };

/** Resumo do lote pela opção escolhida de cada entrega. */
export function resumoLote(itens: readonly { uf: string | null; status: string; escolha_fonte: string | null; escolha_preco: number | null }[]) {
  const r = { entregas: itens.length, cotadas: 0, erros: 0, pendentes: 0, total: 0, sp: { n: 0, total: 0 }, fora: { n: 0, total: 0 }, porFonte: {} as Record<string, { n: number; total: number }> };
  for (const i of itens) {
    if (i.status === "PENDENTE") { r.pendentes++; continue; }
    if (i.status === "ERRO" || i.escolha_preco == null) { r.erros++; continue; }
    r.cotadas++; const v = Number(i.escolha_preco); r.total += v;
    const g = cotaLalamove(i.uf) ? r.sp : r.fora; g.n++; g.total += v;
    const f = (r.porFonte[i.escolha_fonte ?? "—"] ??= { n: 0, total: 0 }); f.n++; f.total += v;
  }
  const arred = (n: number) => Math.round(n * 100) / 100;
  r.total = arred(r.total); r.sp.total = arred(r.sp.total); r.fora.total = arred(r.fora.total);
  for (const f of Object.values(r.porFonte)) f.total = arred(f.total);
  return r;
}
