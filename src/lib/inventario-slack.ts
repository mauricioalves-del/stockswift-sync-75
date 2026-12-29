// Trend do Slack com o resultado do inventário: cálculo da visão executiva e textos das mensagens.
// Mesma regra do Painel da gestão: resultado por SKU (soma dos lotes), quantidade final = final oficial, senão 1ª contagem.
// Acuracidade item a item = SKUs sem diferença ÷ SKUs avaliados.
// IAQ (ponderada por quantidade) = 1 − Σ|final − sistema| ÷ Σ|sistema|.
// IAP (ponderada por valor) = 1 − Σ|final − sistema| × custo ÷ Σ sistema × custo (só SKUs com custo).
// Valor divergente = Σ|final − sistema| × custo; impacto líquido = sobras − faltas.

export type ItemInv = {
  codigo_produto: string; descricao: string | null; lote: string | null; qtd_sistema: number | null;
  qtd_contagem: number | null; qtd_final: number | null; custo_unitario: number | null;
};
export type DivergenciaSku = { sku: string; descricao: string; sistema: number; final: number; dif: number; custo: number | null; valor: number | null; lotes: number };
export type ResumoInventario = {
  skus: number; skusAvaliados: number; skusPendentes: number; divergentes: number; lotes: number;
  item: number | null; iaq: number | null; iap: number | null;
  valorSistema: number; valorDivergente: number; falta: number; sobra: number; liquido: number; pctValor: number | null;
  semCusto: number; divergencias: DivergenciaSku[];
  /** De onde vieram os custos: fechamento oficial (quando existe) ou custo da lista do inventário. */
  fonteValores: string | null;
};

const EPS = 1e-6;

const nkSku = (s: string) => String(s ?? "").trim().replace(/^0+/, "");
/** Custo por SKU do fechamento oficial (base única de valores). */
export type CustosOficiais = { fechamentoId: number; custos: Map<string, number | null> };

export function resumirInventario(itens: ItemInv[], oficial?: CustosOficiais | null): ResumoInventario {
  const por = new Map<string, { descricao: string; sis: number; fin: number; custo: number | null; ok: boolean; lotes: number }>();
  for (const i of itens) {
    const a = por.get(i.codigo_produto) ?? { descricao: i.descricao ?? "", sis: 0, fin: 0, custo: null, ok: true, lotes: 0 };
    a.sis += Number(i.qtd_sistema) || 0;
    a.fin += Number(i.qtd_final ?? i.qtd_contagem ?? 0);
    if (a.custo == null && i.custo_unitario != null && Number(i.custo_unitario) > 0) a.custo = Number(i.custo_unitario);
    if (i.qtd_final == null && i.qtd_contagem == null) a.ok = false;
    if (!a.descricao && i.descricao) a.descricao = i.descricao;
    a.lotes++;
    por.set(i.codigo_produto, a);
  }
  let qs = 0, qd = 0, vs = 0, vd = 0, falta = 0, sobra = 0, semCusto = 0, certos = 0, avaliados = 0;
  const divergencias: DivergenciaSku[] = [];
  if (oficial) for (const [sku, a] of por) { if (!oficial.custos.has(nkSku(sku))) continue; const c = oficial.custos.get(nkSku(sku)); a.custo = c != null && c > 0 ? c : null; }
  for (const [sku, a] of por) {
    if (!a.ok) continue;
    avaliados++;
    const d = a.fin - a.sis;
    qs += Math.abs(a.sis); qd += Math.abs(d);
    if (a.custo != null) { vs += Math.abs(a.sis) * a.custo; vd += Math.abs(d) * a.custo; if (d < 0) falta += -d * a.custo; else sobra += d * a.custo; }
    else semCusto++;
    if (Math.abs(d) < EPS) { certos++; continue; }
    divergencias.push({ sku, descricao: a.descricao, sistema: a.sis, final: a.fin, dif: d, custo: a.custo, valor: a.custo == null ? null : d * a.custo, lotes: a.lotes });
  }
  divergencias.sort((x, y) => Math.abs(y.valor ?? 0) - Math.abs(x.valor ?? 0) || Math.abs(y.dif) - Math.abs(x.dif));
  return {
    skus: por.size, skusAvaliados: avaliados, skusPendentes: por.size - avaliados, divergentes: divergencias.length, lotes: itens.length,
    item: avaliados ? certos / avaliados : null,
    iaq: qs ? Math.max(0, 1 - qd / qs) : null,
    iap: vs ? Math.max(0, 1 - vd / vs) : null,
    valorSistema: vs, valorDivergente: vd, falta, sobra, liquido: sobra - falta, pctValor: vs ? vd / vs : null,
    semCusto, divergencias, fonteValores: oficial ? `fechamento oficial #${oficial.fechamentoId}` : null,
  };
}

export const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
export const pct = (v: number | null) => (v == null ? "—" : `${(Math.round(v * 1000) / 10).toLocaleString("pt-BR", { minimumFractionDigits: 1 })}%`);
const qtd = (v: number) => (Math.round(v * 1000) / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 3 });
const sinal = (v: number, f: (n: number) => string) => (v > 0 ? `+${f(v)}` : v < 0 ? `−${f(-v)}` : f(0));
const farol = (v: number | null, meta = 0.98) => (v == null ? "⚪" : v >= meta ? "🟢" : v >= meta - 0.05 ? "🟡" : "🔴");

export function tituloTrendInventario(numero: number, inv: { numero: number; titulo: string; almoxarifado: string }): string {
  return `:clipboard: *Trend #${numero} · Resultado do Inventário #${inv.numero}* · ${inv.titulo} · ${inv.almoxarifado}`;
}

/** Visão executiva (1ª resposta da Trend). */
export function textoExecutivo(r: ResumoInventario, opts: { status: string; mencoes: string[]; observacao?: string | null; enviadoPor: string }): string {
  const l: string[] = [];
  l.push("*Visão executiva*");
  if (opts.observacao) l.push(`> ${opts.observacao.replace(/\n/g, "\n> ")}`);
  l.push(`${farol(r.item)} *Acuracidade item a item:* ${pct(r.item)}  _(${r.skusAvaliados - r.divergentes} de ${r.skusAvaliados} SKUs sem divergência)_`);
  l.push(`${farol(r.iaq)} *Acuracidade ponderada por quantidade (IAQ):* ${pct(r.iaq)}`);
  l.push(`${farol(r.iap)} *Acuracidade ponderada por valor (IAP):* ${pct(r.iap)}`);
  l.push(`:moneybag: *Valor divergente ponderado:* ${brl(r.valorDivergente)}  _(${pct(r.pctValor)} de ${brl(r.valorSistema)} em estoque)_`);
  if (r.fonteValores) l.push(`_Valores pelo custo do ${r.fonteValores}._`);
  l.push(`:small_red_triangle_down: Faltas ${brl(r.falta)}  ·  :small_red_triangle: Sobras ${brl(r.sobra)}  ·  *Impacto líquido ${sinal(r.liquido, brl)}*`);
  l.push(`SKUs avaliados: *${r.skusAvaliados}*  ·  divergentes: *${r.divergentes}*  ·  lotes na lista: ${r.lotes}`);
  if (r.skusPendentes) l.push(`:warning: ${r.skusPendentes} SKU(s) ainda sem contagem completa ficaram fora dos indicadores.`);
  if (r.semCusto) l.push(`_${r.semCusto} SKU(s) sem custo cadastrado: entram na acuracidade item a item e na IAQ, mas não nos valores._`);
  l.push(`Status do inventário: *${opts.status}*  ·  enviado por ${opts.enviadoPor}`);
  if (opts.mencoes.length) l.push(`*Aprovação do ajuste:* ${opts.mencoes.join(" ")}`);
  return l.join("\n");
}

/** Divergências por SKU em blocos de até `tam` linhas (respostas seguintes da Trend). */
export function textosDivergencias(r: ResumoInventario, maxChars = 3200): string[] {
  if (!r.divergencias.length) return [":white_check_mark: *Nenhuma divergência:* todos os SKUs avaliados bateram com o sistema."];
  // Tabela em bloco de código (fonte fixa). Cada mensagem fica abaixo do limite do Slack (~4.000 caracteres):
  // acima disso o Slack quebra o texto e o bloco ``` deixa de ser reconhecido, saindo sem formatação.
  const cel = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + "…" : s.padEnd(n));
  const cab = `${"#".padStart(3)}  ${cel("SKU", 12)} ${cel("Produto", 34)} ${"Sistema".padStart(9)} ${"Final".padStart(9)} ${"Dif.".padStart(8)} ${"Valor".padStart(12)}`;
  const sep = "─".repeat(cab.length);
  const linhas = r.divergencias.map((d, i) =>
    `${String(i + 1).padStart(3)}  ${cel(d.sku, 12)} ${cel((d.descricao || "").replace(/\s+/g, " ").trim(), 34)} ${qtd(d.sistema).padStart(9)} ${qtd(d.final).padStart(9)} ${sinal(d.dif, qtd).padStart(8)} ${(d.valor == null ? "sem custo" : sinal(d.valor, brl)).padStart(12)}`);
  const grupos: string[][] = []; let atual: string[] = [], tam = 0;
  for (const l of linhas) {
    if (atual.length && tam + l.length + 1 > maxChars) { grupos.push(atual); atual = []; tam = 0; }
    atual.push(l); tam += l.length + 1;
  }
  if (atual.length) grupos.push(atual);
  return grupos.map((g, i) => {
    const titulo = i === 0
      ? `*Divergências por SKU (soma dos lotes)* · ${r.divergencias.length} SKU(s), ordenadas pelo valor${grupos.length > 1 ? ` · parte 1/${grupos.length}` : ""}`
      : `_Divergências — continuação ${i + 1}/${grupos.length}_`;
    return `${titulo}\n\`\`\`\n${cab}\n${sep}\n${g.join("\n")}\n\`\`\``;
  });
}

/** Mensagem de aprovação com os botões (abrem o app para o responsável confirmar com o login dele). */
export const PAPEL_FORMALIZACAO: Record<string, string> = {
  Diretor_Operacoes: "Diretor de Operações", Coordenador_Financeiro: "Coordenador Financeiro",
  Responsavel_Departamento: "Responsável pelo Departamento", Adicional: "Participante adicional",
};
export type LinhaFormalizacao = { papel: string; quem: string; decisao: "APROVADO" | "REPROVADO" | null; quando?: string | null };

const ICONE = (d: LinhaFormalizacao["decisao"]) => (d === "APROVADO" ? "✅" : d === "REPROVADO" ? "⛔" : "⏳");

/** Mensagem do fluxo de formalização: quem precisa aprovar, o status de cada um e os botões enquanto estiver aberto. */
export function blocosFormalizacao(url: string, r: ResumoInventario, linhas: LinhaFormalizacao[], final: "APROVADO" | "REPROVADO" | null) {
  const aprov = linhas.filter((l) => l.decisao === "APROVADO").length;
  const cab = final === "APROVADO" ? "✅ *Ajuste APROVADO* — formalização concluída"
    : final === "REPROVADO" ? "⛔ *Ajuste REPROVADO* — formalização encerrada"
    : `*Formalização do ajuste* · ${aprov} de ${linhas.length} aprovação(ões)`;
  const lista = linhas.map((l) => `${ICONE(l.decisao)} ${PAPEL_FORMALIZACAO[l.papel] ?? l.papel}: ${l.quem}${l.quando ? ` · ${l.quando}` : ""}`).join("\n");
  const texto = `${cab}\nAjuste de *${r.divergentes} SKU(s)* · valor divergente ${brl(r.valorDivergente)} · impacto líquido ${sinal(r.liquido, brl)}.\n${lista}`
    + (final ? "" : "\nCada responsável aprova ou reprova pelo botão: o app abre a tela de formalização e pede o login de quem decide.");
  const blocks: any[] = [{ type: "section", text: { type: "mrkdwn", text: texto } }];
  if (!final) blocks.push({ type: "actions", elements: [
    { type: "button", style: "primary", text: { type: "plain_text", text: "✅ Aprovar ajuste" }, url: `${url}?acao=aprovar`, action_id: "inv_aprovar" },
    { type: "button", style: "danger", text: { type: "plain_text", text: "⛔ Reprovar ajuste" }, url: `${url}?acao=reprovar`, action_id: "inv_reprovar" },
  ] });
  return { text: texto.replace(/\*/g, ""), blocks };
}

/** Resposta na Trend para cada decisão individual. */
export function textoDecisao(aprovado: boolean, quem: string, papel: string, quando: Date, comentario: string | null) {
  const data = quando.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
  return `${aprovado ? "✅" : "⛔"} ${quem} (${PAPEL_FORMALIZACAO[papel] ?? papel}) ${aprovado ? "*aprovou*" : "*reprovou*"} o ajuste em ${data}${comentario ? `\n> ${comentario.replace(/\n/g, "\n> ")}` : ""}`;
}
