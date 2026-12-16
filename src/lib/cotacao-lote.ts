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
export function precoCobrar(preco: number | null | undefined, p: Partial<ParametrosLote> | null | undefined, extra = 0): number | null {
  if (preco == null || !(preco > 0)) return null;
  const v = preco * (1 + (Number(p?.margem_pct) || 0) / 100) + (extra > 0 ? extra : 0);
  return Number(p?.arredondar) ? Math.ceil(v - 1e-9) : Math.round(v * 100) / 100;
}

/** Item do catálogo do lote: o que vai na entrega (kit, caixa…), com valor da mercadoria, peso e medidas por volume. */
export type ItemCatalogo = { id: string; nome: string; valor: number; peso_kg: number; volumes: number; altura: number; largura: number; comprimento: number;
  isopor?: number; gelox?: number }; // isopor: 1 = vai em caixa de isopor; gelox: unidades de Gelo-X por volume

/** Embalagem térmica do lote: caixa de isopor (medidas externas, peso e custo) e Gelo-X (peso e custo por unidade).
 *  Aumentam peso/cubagem da cotação real; o custo pode ser repassado no frete cobrado. */
export type Termico = { isopor_altura: number; isopor_largura: number; isopor_comprimento: number; isopor_peso_kg: number; isopor_custo: number; gelox_peso_kg: number; gelox_custo: number; repassar: number };
export const TERMICO_PADRAO: Termico = { isopor_altura: 30, isopor_largura: 35, isopor_comprimento: 45, isopor_peso_kg: 0.4, isopor_custo: 0, gelox_peso_kg: 0.5, gelox_custo: 0, repassar: 0 };
export const CAMPOS_TERMICO: [keyof Termico, string][] = [
  ["isopor_altura", "Isopor · altura externa (cm)"], ["isopor_largura", "Isopor · largura (cm)"], ["isopor_comprimento", "Isopor · comprimento (cm)"],
  ["isopor_peso_kg", "Isopor · peso (kg)"], ["isopor_custo", "Isopor · custo (R$/caixa)"], ["gelox_peso_kg", "Gelo-X · peso (kg/unid.)"], ["gelox_custo", "Gelo-X · custo (R$/unid.)"],
];
export function lerTermico(v: Record<string, unknown> | null | undefined): Termico {
  const out = { ...TERMICO_PADRAO };
  for (const k of Object.keys(TERMICO_PADRAO) as (keyof Termico)[]) { const n = Number(String(v?.[k] ?? "").replace(",", ".")); if (String(v?.[k] ?? "").trim() !== "" && Number.isFinite(n) && n >= 0) out[k] = n; }
  return out;
}
export type CampoItem = "valor" | "peso_kg" | "volumes" | "altura" | "largura" | "comprimento";
export const CAMPOS_ITEM: [CampoItem, string][] = [
  ["valor", "Valor da mercadoria (R$/item)"], ["peso_kg", "Peso por volume (kg)"], ["volumes", "Volumes por item"],
  ["altura", "Altura (cm)"], ["largura", "Largura (cm)"], ["comprimento", "Comprimento (cm)"],
];
const idItem = (nome: string) => sem(nome).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "item";
/** Item novo com as medidas padrão do lote. */
export function novoItem(nome: string, base: Partial<ParametrosLote> = {}, usados: string[] = []): ItemCatalogo {
  const p = { ...PARAMETROS_PADRAO, ...base };
  let id = idItem(nome), k = 2; while (usados.includes(id)) id = `${idItem(nome)}-${k++}`;
  return { id, nome: nome.trim() || "Item", valor: p.valor_declarado, peso_kg: p.peso_kg, volumes: p.volumes, altura: p.altura, largura: p.largura, comprimento: p.comprimento };
}
/** Catálogo do lote (parametros.itens). Lotes antigos, sem catálogo, viram um item "Padrão" com os parâmetros do lote. */
export function catalogoDoLote(par: Record<string, any> | null | undefined): ItemCatalogo[] {
  const p = lerParametros(par ?? {});
  const lista = Array.isArray(par?.itens) ? par!.itens : [];
  const out: ItemCatalogo[] = [];
  for (const x of lista) {
    if (!x || typeof x !== "object") continue;
    const it = novoItem(String(x.nome ?? x.id ?? "Item"), p, out.map((o) => o.id));
    if (x.id && !out.some((o) => o.id === String(x.id))) it.id = String(x.id);
    for (const [k] of CAMPOS_ITEM) { const n = Number(String(x[k] ?? "").replace(",", ".")); if (Number.isFinite(n) && n > 0) it[k] = n; }
    it.isopor = Number(x.isopor) ? 1 : 0; it.gelox = Math.max(0, Math.round(Number(String(x.gelox ?? 0).replace(",", ".")) || 0));
    out.push(it);
  }
  return out.length ? out : [{ ...novoItem("Padrão", p), id: "padrao" }];
}
/** Volumes, peso total e valor da mercadoria de uma entrega: item do catálogo × quantidade; peso, volumes e valor
 *  vindos da planilha (por pedido) têm prioridade. */
export function cargaEntrega(e: { item_id?: string | null; qtd?: number | string | null; peso_kg?: number | string | null; volumes?: number | string | null; valor?: number | string | null }, cat: ItemCatalogo[], term: Termico = TERMICO_PADRAO) {
  const n = (v: unknown) => { const x = Number(String(v ?? "").replace(",", ".")); return Number.isFinite(x) && x > 0 ? x : 0; };
  const item = cat.find((c) => c.id === e.item_id) ?? cat[0];
  const qtd = Math.max(1, n(e.qtd) || 1);
  const volumes = Math.max(1, Math.round(n(e.volumes) || item.volumes * qtd));
  const peso = Math.round(Math.max(0.1, n(e.peso_kg) || item.peso_kg * volumes) * 1000) / 1000;
  const valor = Math.round((n(e.valor) || item.valor * qtd) * 100) / 100;
  // embalagem térmica: o isopor vira a caixa externa (maior medida prevalece) e soma peso; Gelo-X soma peso por volume
  const iso = !!item.isopor, gx = Math.max(0, item.gelox ?? 0);
  const dims = iso ? { altura: Math.max(item.altura, term.isopor_altura), largura: Math.max(item.largura, term.isopor_largura), comprimento: Math.max(item.comprimento, term.isopor_comprimento) }
    : { altura: item.altura, largura: item.largura, comprimento: item.comprimento };
  const extraVol = (iso ? term.isopor_peso_kg : 0) + gx * term.gelox_peso_kg;
  const pesoTotal = Math.round((peso + extraVol * volumes) * 1000) / 1000;
  const custoTermico = Math.round(volumes * ((iso ? term.isopor_custo : 0) + gx * term.gelox_custo) * 100) / 100;
  return { item, qtd, volumes, peso: pesoTotal, peso_mercadoria: peso, valor, ...dims, custoTermico };
}

/** Grande São Paulo pelo CEP: capital e região metropolitana ficam na faixa 01000-000 a 09999-999. */
export const grandeSP = (cep: unknown) => { const d = String(cep ?? "").replace(/\D/g, "").padStart(8, "0"); return d.length === 8 && d >= "01000000" && d <= "09999999"; };

export type LinhaLote = {
  linha: number; cliente: string | null; pedido: string | null; endereco: string; numero: string | null; complemento: string | null;
  bairro: string | null; cidade: string | null; uf: string | null; cep: string; peso_kg: number | null; volumes: number | null; valor: number | null;
  item: string | null; qtd: number | null; telefone: string | null; email: string | null; documento: string | null; nf_chave: string | null; erros: string[];
};
export type Cotacao = { fonte: "MELHOR_ENVIO" | "LALAMOVE"; servico: string; transportadora: string; preco: number | null; prazo: number | null; distancia_km?: number | null; erro: string | null;
  prazo_min?: number | null; // prazo mínimo da faixa do Melhor Envio (o painel mostra a faixa)
  servico_id?: number | null; // id do serviço no Melhor Envio (necessário para gerar o pedido)
  api?: { [k: string]: number | string | null } | null }; // valores brutos do Melhor Envio (conferência)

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
      peso_kg: numero(pega(r, "Peso", "Peso (kg)", "Peso kg")), volumes: numero(pega(r, "Volumes", "Qtd volumes", "Caixas")), valor: numero(pega(r, "Valor", "Valor do pedido", "Valor NF")),
      telefone: txt(pega(r, "Telefone", "Celular", "Fone", "WhatsApp")), email: txt(pega(r, "Email", "E-mail")),
      documento: txt(pega(r, "CPF", "CNPJ", "CPF/CNPJ", "Documento")), nf_chave: txt(pega(r, "Chave NF", "Chave NF-e", "Chave da nota", "Chave")),
      item: txt(pega(r, "Item", "Produto", "Kit", "SKU", "Embalagem")), qtd: numero(pega(r, "Quantidade", "Qtd", "Qtde", "Qtd itens")), erros: [],
    };
    if (cep.length !== 8) l.erros.push("CEP inválido");
    if (!l.endereco) l.erros.push("sem endereço");
    if (uf && !UFS.has(uf)) l.erros.push("UF inválida");
    if (l.volumes != null && !(l.volumes > 0)) l.volumes = null;
    if (l.peso_kg != null && !(l.peso_kg > 0)) l.peso_kg = null;
    if (l.qtd != null && !(l.qtd > 0)) l.qtd = null;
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

/** Modo de cotação do lote: CORREIOS (padrão — PAC/SEDEX/Mini Envios via Melhor Envio, como é feito hoje)
 *  ou GERAL (todas as transportadoras do Melhor Envio + Lalamove em SP, escolhendo o melhor valor). */
// SEDEX (padrão): chocolate não pode ficar dias em trânsito — usa o SEDEX sempre que os Correios atendem; senão, o Correios mais barato.
export type ModoCotacao = "SEDEX" | "CORREIOS" | "GERAL";
export const ROT_MODO: Record<ModoCotacao, string> = { SEDEX: "Correios · prioriza SEDEX (padrão)", CORREIOS: "Correios · mais barato", GERAL: "Geral — melhor valor" };
export const modoDoLote = (par: Record<string, any> | null | undefined): ModoCotacao => (par?.modo_cotacao === "GERAL" ? "GERAL" : par?.modo_cotacao === "CORREIOS" ? "CORREIOS" : "SEDEX");
export const ehSedex = (c: Pick<Cotacao, "fonte" | "transportadora" | "servico">) => ehCorreiosBase(c) && /sedex/i.test(c.servico);
const ehCorreiosBase = (c: Pick<Cotacao, "fonte" | "transportadora">) => c.fonte === "MELHOR_ENVIO" && /correios/i.test(c.transportadora);
export const ehCorreios = (c: Pick<Cotacao, "fonte" | "transportadora">) => c.fonte === "MELHOR_ENVIO" && /correios/i.test(c.transportadora);
/** Opções válidas no modo do lote, da mais barata para a mais cara. */
export function opcoesDoModo(cs: readonly Cotacao[] | null | undefined, modo: ModoCotacao): Cotacao[] {
  const ok = (cs ?? []).filter((c) => !c.erro && c.preco != null && c.preco > 0 && (modo === "GERAL" || ehCorreios(c))).sort((a, b) => a.preco! - b.preco! || (a.prazo ?? 99) - (b.prazo ?? 99));
  // SEDEX primeiro (o mais barato entre as variações de SEDEX), depois os demais Correios por preço
  return modo === "SEDEX" ? [...ok.filter(ehSedex), ...ok.filter((c) => !ehSedex(c))] : ok;
}
export const chaveOpcao = (c: Pick<Cotacao, "transportadora" | "servico">) => `${c.transportadora} · ${c.servico}`;
/** Escolha da entrega no modo do lote: mantém a escolha manual se ela continua válida; senão, a primeira do modo
 *  (SEDEX no padrão; a mais barata nos demais). */
export function escolherCotacao(cs: readonly Cotacao[] | null | undefined, modo: ModoCotacao, atual?: { escolha_manual?: boolean | null; escolha_fonte?: string | null; escolha_servico?: string | null }) {
  const ok = opcoesDoModo(cs, modo);
  const mesma = atual?.escolha_manual ? ok.find((c) => c.fonte === atual.escolha_fonte && chaveOpcao(c) === atual.escolha_servico) : undefined;
  const alvo = mesma ?? ok[0] ?? null;
  return {
    alvo, manual: !!mesma, status: alvo ? "COTADO" : "ERRO",
    campos: { escolha_fonte: alvo?.fonte ?? null, escolha_servico: alvo ? chaveOpcao(alvo) : null, escolha_preco: alvo?.preco ?? null, escolha_prazo: alvo?.prazo ?? null, escolha_manual: !!mesma },
    semOpcao: !alvo ? (modo !== "GERAL" && (cs ?? []).some((c) => !c.erro && c.preco) ? "Correios não atende este CEP — use a cotação Geral" : "Nenhuma opção de frete disponível para este CEP") : null,
  };
}

/** Resumo do lote pela opção escolhida de cada entrega. */
export function resumoLote(itens: readonly { uf: string | null; status: string; escolha_fonte: string | null; escolha_preco: number | null; modo?: string | null; rota_id?: string | null }[]) {
  const r = { entregas: itens.length, cotadas: 0, erros: 0, pendentes: 0, total: 0, sp: { n: 0, total: 0 }, fora: { n: 0, total: 0 }, porFonte: {} as Record<string, { n: number; total: number }>,
    rotaPropria: { n: 0, roteirizadas: 0, referencia: 0 } };
  for (const i of itens) {
    if (i.modo === "ROTA_PROPRIA") { r.rotaPropria.n++; if (i.rota_id) r.rotaPropria.roteirizadas++; if (i.escolha_preco != null) r.rotaPropria.referencia += Number(i.escolha_preco); continue; }
    if (i.status === "PENDENTE") { r.pendentes++; continue; }
    if (i.status === "ERRO" || i.escolha_preco == null) { r.erros++; continue; }
    r.cotadas++; const v = Number(i.escolha_preco); r.total += v;
    const g = cotaLalamove(i.uf) ? r.sp : r.fora; g.n++; g.total += v;
    const f = (r.porFonte[i.escolha_fonte ?? "—"] ??= { n: 0, total: 0 }); f.n++; f.total += v;
  }
  const arred = (n: number) => Math.round(n * 100) / 100;
  r.total = arred(r.total); r.rotaPropria.referencia = arred(r.rotaPropria.referencia); r.sp.total = arred(r.sp.total); r.fora.total = arred(r.fora.total);
  for (const f of Object.values(r.porFonte)) f.total = arred(f.total);
  return r;
}

/** Prazo como o painel do Melhor Envio mostra: faixa "1–3 d" quando o mínimo é menor que o máximo. */
export const prazoRot = (c: Pick<Cotacao, "prazo" | "prazo_min">) => (c.prazo ? `${c.prazo_min && c.prazo_min < c.prazo ? `${c.prazo_min}–${c.prazo}` : c.prazo} d` : "");

// ── Visão executiva: três grupos de entrega ──────────────────────────────────────────────────────────────────
// Fora do estado de SP · interior de SP (fora da Grande SP) · Grande SP (rota própria: Nelson ou motorista terceiro).
export type GrupoExec = "FORA_SP" | "INTERIOR_SP" | "GRANDE_SP";
export const ROT_GRUPO: Record<GrupoExec, string> = { FORA_SP: "Fora do estado de SP", INTERIOR_SP: "Interior de SP (fora da Grande SP)", GRANDE_SP: "Grande SP (rota própria)" };
/** Entrega no estado de SP (Grande SP ou interior): vai por rota própria; fora do estado segue nos Correios. */
export const estadoSP = (i: { uf?: string | null; cep?: string | null }) => { const uf = String(i.uf ?? "").trim().toUpperCase(); return grandeSP(i.cep) || uf === "SP" || (!uf && cepSP(i.cep)); };
const cepSP = (cep: unknown) => { const d = String(cep ?? "").replace(/\D/g, "").padStart(8, "0"); return d.length === 8 && d >= "01000000" && d <= "19999999"; };
/** Região de cada rota própria (id → GRANDE_SP | INTERIOR), para agrupar as entregas pela rota que as leva. */
export type RegiaoDasRotas = Record<string, string | null | undefined>;
export const regiaoDasRotas = (rotas: readonly { id: string; regiao?: string | null }[]): RegiaoDasRotas => Object.fromEntries(rotas.map((r) => [r.id, r.regiao ?? "GRANDE_SP"]));
/** Grupo da entrega. Entrega de rota própria já roteirizada fica no grupo da região da sua rota (como no painel da rota
 *  própria): uma parada do interior no caminho de uma rota da Grande SP conta na Grande SP, com o custo dessa rota. */
export function grupoEntrega(i: { uf?: string | null; cep?: string | null; modo?: string | null; rota_id?: string | null }, rotas?: RegiaoDasRotas): GrupoExec {
  if (rotas && i.modo === "ROTA_PROPRIA" && i.rota_id && rotas[i.rota_id] !== undefined) return rotas[i.rota_id] === "INTERIOR" ? "INTERIOR_SP" : "GRANDE_SP";
  if (grandeSP(i.cep)) return "GRANDE_SP";
  const uf = String(i.uf ?? "").trim().toUpperCase();
  return uf === "SP" || (!uf && cepSP(i.cep)) ? "INTERIOR_SP" : "FORA_SP";
}
export type ResumoGrupo = {
  grupo: GrupoExec; entregas: number; transportadora: number; rotaPropria: number;
  cotadas: number; pendentes: number; erros: number; frete: number; cobrar: number; prazoMedio: number | null;
  servicos: Record<string, number>; pedidos: Record<string, number>; ufs: Record<string, number>;
  roteirizadas: number; referencia: number; cobrarPropria: number;
};
/** Resumo por grupo e por status (cotação, serviço e pedido). `cobrar` = valor a cobrar da entrega. */
export function visaoExecutiva(itens: readonly any[], cobrar: (i: any) => number | null, rotas?: RegiaoDasRotas): Record<GrupoExec, ResumoGrupo> {
  const novo = (g: GrupoExec): ResumoGrupo => ({ grupo: g, entregas: 0, transportadora: 0, rotaPropria: 0, cotadas: 0, pendentes: 0, erros: 0, frete: 0, cobrar: 0, prazoMedio: null, servicos: {}, pedidos: {}, ufs: {}, roteirizadas: 0, referencia: 0, cobrarPropria: 0 });
  const r: Record<GrupoExec, ResumoGrupo> = { FORA_SP: novo("FORA_SP"), INTERIOR_SP: novo("INTERIOR_SP"), GRANDE_SP: novo("GRANDE_SP") };
  const prazos: Record<GrupoExec, number[]> = { FORA_SP: [], INTERIOR_SP: [], GRANDE_SP: [] };
  for (const i of itens) {
    const g = grupoEntrega(i, rotas); const x = r[g]; x.entregas++;
    const uf = String(i.uf ?? "").toUpperCase() || "?"; x.ufs[uf] = (x.ufs[uf] ?? 0) + 1;
    if (i.modo === "ROTA_PROPRIA") { x.rotaPropria++; if (i.rota_id) x.roteirizadas++; if (i.escolha_preco != null) x.referencia += Number(i.escolha_preco); x.cobrarPropria += cobrar(i) ?? 0; continue; }
    x.transportadora++;
    if (i.status === "COTADO") x.cotadas++; else if (i.status === "ERRO") x.erros++; else x.pendentes++;
    if (i.status === "COTADO" && i.escolha_preco != null) {
      x.frete += Number(i.escolha_preco); x.cobrar += cobrar(i) ?? 0;
      if (i.escolha_prazo) prazos[g].push(Number(i.escolha_prazo));
      const s = String(i.escolha_servico ?? "—").replace(/^Correios · /, ""); x.servicos[s] = (x.servicos[s] ?? 0) + 1;
    }
    const p = i.me_status ?? "SEM_PEDIDO"; x.pedidos[p] = (x.pedidos[p] ?? 0) + 1;
  }
  for (const g of Object.keys(r) as GrupoExec[]) {
    const x = r[g]; x.frete = Math.round(x.frete * 100) / 100; x.cobrar = Math.round(x.cobrar * 100) / 100; x.referencia = Math.round(x.referencia * 100) / 100; x.cobrarPropria = Math.round(x.cobrarPropria * 100) / 100;
    x.prazoMedio = prazos[g].length ? Math.round((prazos[g].reduce((a, b) => a + b, 0) / prazos[g].length) * 10) / 10 : null;
  }
  return r;
}
