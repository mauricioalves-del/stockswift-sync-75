// Relatório gerencial do inventário auditado (padrão visual do MBR): capa, resumo executivo, fluxo auditado,
// divergências identificadas e solucionadas, conciliação contagem × fechamento oficial, padronização histórica,
// uma página por inventário e pendências. Gerado 100% dos dados do Stock Savvy.
import PptxGenJS from "pptxgenjs";
import { ALTURA, COR, LARGURA, MARGEM, fmtMoeda, fmtNum, fmtPct } from "./mbr/formato";
import { cabecalho, caixaLeitura, fundo, graficoBarrasH, linhaKpis, listaMarcadores, novoSlide, tabela, texto, type Celula } from "./mbr/kit";
import { ETAPAS, ETAPAS_RESOLVIDAS, type Etapa, type LinhaSku, type ResumoInventario } from "./inventario-auditado";

export type BlocoInventario = { inv: { numero: number; titulo: string; almoxarifado: string; data_geracao: string; finalizado_em: string | null; justificativa_finalizacao?: string | null; fluxo_auditado?: boolean }; linhas: LinhaSku[]; resumo: ResumoInventario };

const corta = (t: string, n: number) => (t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t);
const dataBR = (d: string | null | undefined) => (d ? new Date(d).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "—");
const sinal = (v: number | null) => (v == null ? "—" : `${v > 0 ? "+" : ""}${fmtNum(v, Math.abs(v) < 10 && v % 1 ? 2 : 0)}`);

/** Soma o resumo de vários inventários (visão consolidada). */
export function consolidar(blocos: BlocoInventario[]) {
  const linhas = blocos.flatMap((b) => b.linhas);
  const soma = (f: (r: ResumoInventario) => number) => blocos.reduce((s, b) => s + f(b.resumo), 0);
  const comFinal = linhas.filter((l) => l.diferenca != null);
  const etapas: Partial<Record<Etapa, number>> = {}; for (const l of linhas) etapas[l.etapa] = (etapas[l.etapa] ?? 0) + 1;
  const categorias: Record<string, number> = {}; for (const l of linhas) categorias[l.categoria] = (categorias[l.categoria] ?? 0) + 1;
  return {
    linhas, etapas, categorias, skus: linhas.length,
    acuracia: comFinal.length ? Math.round((comFinal.filter((l) => Math.abs(l.diferenca!) < 0.0001).length / comFinal.length) * 1000) / 10 : null,
    confirmadas: soma((r) => r.confirmadas), terceira: soma((r) => r.terceira), forcados: soma((r) => r.forcados), pendentes: soma((r) => r.pendentes),
    c2Rep: soma((r) => r.c2Replicados), c3Rep: soma((r) => r.c3Replicados), valorLiquido: Math.round(soma((r) => r.valorLiquido) * 100) / 100, valorAbsoluto: Math.round(soma((r) => r.valorAbsoluto) * 100) / 100,
    difFech: soma((r) => r.difFechamento), divAbertas: soma((r) => r.divAbertas), divResolvidas: soma((r) => r.divResolvidas), ajustes: soma((r) => r.ajustesAdmin), faturados: soma((r) => r.faturados),
    divergentes: linhas.filter((l) => l.diferenca != null && Math.abs(l.diferenca) >= 0.0001).length,
  };
}

export function gerarRelatorioInventario(blocos: BlocoInventario[], o: { titulo: string; periodo: string; geradoEm?: Date }): PptxGenJS {
  const p = new PptxGenJS(); p.defineLayout({ name: "MBR", width: LARGURA, height: ALTURA }); p.layout = "MBR";
  const geradoEm = (o.geradoEm ?? new Date()).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });
  const c = consolidar(blocos); let pag = 1;
  const rotulo = `Inventário auditado · ${o.periodo}`;

  // 1. Capa
  { const s = p.addSlide(); fundo(s, COR.AZUL_INSTITUCIONAL);
    texto(s, 1, 2.2, 11.3, 0.3, "M Á G I O   ·   C H O C O L A T E S", { tamanho: 13, negrito: true, cor: COR.AZUL_CLARO });
    texto(s, 1, 2.6, 11.3, 0.4, "INVENTÁRIO AUDITADO · DOSSIÊ PARA A CONTABILIDADE", { tamanho: 14, negrito: true, cor: COR.VERDE_AMAZONIA });
    texto(s, 1, 3.05, 11.3, 1.1, o.titulo, { tamanho: 36, negrito: true, cor: COR.BRANCO });
    texto(s, 1, 4.1, 11.3, 0.9, blocos.map((b) => `#${b.inv.numero} ${b.inv.almoxarifado}`).join("  ·  "), { tamanho: 15, cor: COR.AZUL_CLARO });
    texto(s, 1, 6.55, 11.3, 0.4, `${o.periodo}  ·  Gerado automaticamente pelo Stock Savvy em ${geradoEm}`, { tamanho: 13, cor: COR.OFF_WHITE }); }

  // 2. Resumo executivo
  { const s = novoSlide(p); pag++;
    const titulo = c.pendentes ? `${c.pendentes} SKU(s) ainda sem resultado auditado — fechar antes da entrega` : `Inventário 100% auditado: ${fmtNum(c.skus)} SKUs com resultado rastreável`;
    cabecalho(s, titulo, rotulo, pag, `Acurácia por SKU ${fmtPct(c.acuracia)} · ${c.divergentes} SKUs com diferença final · impacto líquido ${fmtMoeda(c.valorLiquido, 2)}`);
    linhaKpis(s, 1.65, [
      { valor: fmtNum(c.skus), rotulo: "SKUs inventariados" },
      { valor: fmtPct(c.acuracia), rotulo: "Acurácia final (SKU)", cor: (c.acuracia ?? 0) >= 95 ? COR.SUCESSO : (c.acuracia ?? 0) >= 85 ? COR.ATENCAO : COR.ERRO },
      { valor: fmtNum(c.confirmadas), rotulo: "Divergência real (1ª = 2ª)", cor: COR.ERRO },
      { valor: fmtNum(c.terceira), rotulo: "Resolvidos na 3ª", cor: COR.INFO },
      { valor: fmtMoeda(c.valorLiquido, 0), rotulo: "Impacto líquido", cor: c.valorLiquido < 0 ? COR.ERRO : COR.SUCESSO },
      { valor: fmtMoeda(c.valorAbsoluto, 0), rotulo: "Diferença absoluta" },
    ], 0.95, 0.55, 22);
    tabela(s, MARGEM, 2.85, 8.1, 0.36 * (blocos.length + 1), ["Inv.", "Almox.", "SKUs", "Acur.", "1ª=2ª", "3ª", "Forç.", "Pend.", "Valor líq."],
      blocos.map((b) => [`#${b.inv.numero}`, corta(b.inv.almoxarifado, 18), fmtNum(b.resumo.skus), fmtPct(b.resumo.acuracia), fmtNum(b.resumo.confirmadas), fmtNum(b.resumo.terceira), fmtNum(b.resumo.forcados), { t: fmtNum(b.resumo.pendentes), cor: b.resumo.pendentes ? COR.ERRO : COR.SUCESSO, negrito: !!b.resumo.pendentes }, { t: fmtMoeda(b.resumo.valorLiquido, 0), cor: b.resumo.valorLiquido < 0 ? COR.ERRO : COR.CINZA_TEXTO }]),
      { larguras: [0.7, 1.9, 0.8, 0.9, 0.8, 0.7, 0.7, 0.7, 1.4], tamanho: 11 });
    caixaLeitura(s, 8.85, 2.85, LARGURA - MARGEM - 8.85, 4.1, "Leitura", [
      `Regra auditada: 1ª contagem cega; divergência fora da tolerância vai na hora para recontagem independente; 1ª = 2ª confirma diferença real; 1ª ≠ 2ª decide na 3ª contagem.`,
      c.c2Rep || c.c3Rep ? ` Histórico padronizado: ${c.c2Rep} lote(s) sem 2ª contagem tiveram a 2ª replicada da 1ª e ${c.c3Rep} SKU(s) com 1ª ≠ 2ª sem 3ª tiveram a 3ª replicada da decisão final registrada.` : "",
      c.difFech ? ` ${c.difFech} SKU(s) têm fechamento oficial diferente do inventário (ajustes posteriores) — justificados no anexo.` : c.linhas.some((l) => l.fechamentoQtd != null) ? " Fechamento oficial bate com o inventário nos SKUs conciliados." : " Fechamento oficial ainda não gerado.",
      c.divAbertas ? ` ${c.divAbertas} divergência(s) seguem abertas no Atlas para tratativa.` : "",
    ].join(""), { tamanho: 12 }); }

  // 3. Fluxo auditado (funil por etapa)
  { const s = novoSlide(p); pag++;
    cabecalho(s, "Como cada SKU chegou ao número final", rotulo, pag, "Etapa auditada por SKU (soma dos lotes) — todos os inventários do recorte");
    const ordem: Etapa[] = ["CONFORME", "DIVERGENCIA_CONFIRMADA", "RESOLVIDO_TERCEIRA", "FINAL_FORCADO", "AGUARDANDO_RECONTAGEM", "AGUARDANDO_TERCEIRA", "PENDENTE_CONTAGEM"];
    const usados = ordem.filter((e) => c.etapas[e]);
    graficoBarrasH(p, s, MARGEM, 1.7, 6.6, 4.9, usados.map((e) => ETAPAS[e].nome), "SKUs", usados.map((e) => c.etapas[e] ?? 0), { cores: usados.map((e) => ETAPAS_RESOLVIDAS.includes(e) ? (e === "CONFORME" ? COR.SUCESSO : e === "DIVERGENCIA_CONFIRMADA" ? COR.ERRO : e === "FINAL_FORCADO" ? COR.ATENCAO : COR.INFO) : COR.SEM_DADO), tamEixo: 11 });
    listaMarcadores(s, 7.4, 1.8, LARGURA - MARGEM - 7.4, 5, [
      "Conforme: 1ª contagem dentro da tolerância por SKU — aceita como final.",
      "Divergência real: duas equipes independentes chegaram ao mesmo total (1ª = 2ª); não há 3ª contagem.",
      "Resolvido na 3ª: 1ª ≠ 2ª; o responsável definido no planejamento (sem ter contado o SKU) fez a 3ª contagem.",
      "Final forçado: só o Administrador, com justificativa gravada na trilha de auditoria.",
      "Quem conta não reconta: a independência é verificada por pessoa no banco de dados.",
      "Somente o Administrador finaliza o inventário e gera o fechamento oficial.",
    ], COR.VERDE_AMAZONIA, 12.5); }

  // 4. Divergências identificadas e solucionadas (maiores valores)
  { const s = novoSlide(p); pag++;
    const div = c.linhas.filter((l) => l.diferenca != null && Math.abs(l.diferenca) >= 0.0001).sort((a, b) => Math.abs(b.valor ?? 0) - Math.abs(a.valor ?? 0));
    cabecalho(s, `${div.length} divergências identificadas — as maiores explicadas uma a uma`, rotulo, pag, "Ordenado pelo valor absoluto da diferença final (custo do inventário)");
    const top = div.slice(0, 13);
    tabela(s, MARGEM, 1.65, LARGURA - 2 * MARGEM, 0.37 * (top.length + 1), ["Inv.", "SKU", "Produto", "Sistema", "Final", "Dif.", "Valor", "Como foi resolvido"],
      top.map((l) => [`#${l.inventario}`, l.sku, corta(l.descricao, 30), fmtNum(l.sistema, 2), fmtNum(l.final ?? 0, 2), { t: sinal(l.diferenca), cor: (l.diferenca ?? 0) < 0 ? COR.ERRO : COR.INFO }, { t: fmtMoeda(l.valor, 0), cor: (l.valor ?? 0) < 0 ? COR.ERRO : COR.CINZA_TEXTO }, corta(l.categoria + (l.divergenciaStatus ? ` · Atlas: ${l.divergenciaStatus}` : ""), 56)]),
      { larguras: [0.6, 1.1, 2.7, 0.9, 0.9, 0.8, 1.0, 4.3], tamanho: 10 });
    if (div.length > top.length) texto(s, MARGEM, ALTURA - 0.55, 8, 0.25, `+ ${div.length - top.length} divergência(s) no Excel do dossiê (aba "Fluxo auditado por SKU").`, { tamanho: 10, italico: true }); }

  // 5. Conciliação contagem × fechamento e padronização
  { const s = novoSlide(p); pag++;
    const semFech = c.linhas.filter((l) => l.fechamentoQtd == null).length;
    cabecalho(s, c.difFech ? `${c.difFech} SKU(s) mudaram entre a contagem e o fechamento — todos justificados` : semFech === c.linhas.length ? "Fechamento oficial ainda não gerado para este recorte" : semFech ? `Contagem e fechamento batem; ${semFech} SKU(s) fora do fechamento oficial` : "Contagem e fechamento oficial batem SKU a SKU", rotulo, pag, "Categoria de justificativa da diferença final de cada SKU");
    const cats = Object.entries(c.categorias).sort((a, b) => b[1] - a[1]);
    graficoBarrasH(p, s, MARGEM, 1.7, 6.3, 4.6, cats.map(([k]) => k), "SKUs", cats.map(([, v]) => v), { cor: COR.AZUL_INSTITUCIONAL, tamEixo: 11 });
    const mudou = c.linhas.filter((l) => l.difFechamento != null && Math.abs(l.difFechamento) >= 0.0001).slice(0, 8);
    if (mudou.length) tabela(s, 7.1, 1.7, LARGURA - MARGEM - 7.1, 0.34 * (mudou.length + 1), ["Inv.", "SKU", "Inventário", "Fechamento", "Δ"], mudou.map((l) => [`#${l.inventario}`, l.sku, fmtNum(l.final ?? 0, 2), fmtNum(l.fechamentoQtd ?? 0, 2), sinal(l.difFechamento)]), { larguras: [0.6, 1.1, 1.1, 1.1, 0.8], tamanho: 10 });
    caixaLeitura(s, 7.1, mudou.length ? 1.9 + 0.34 * (mudou.length + 1) : 1.7, LARGURA - MARGEM - 7.1, 2.0, "Padronização do histórico", `Inventários anteriores ao fluxo auditado foram completados sem alterar quantidades: ${c.c2Rep} lote(s) sem recontagem receberam a 2ª = 1ª (divergência confirmada) e ${c.c3Rep} SKU(s) com 1ª ≠ 2ª sem 3ª receberam a 3ª = final registrado (regra anterior: contagem mais próxima do sistema). Tudo marcado como "replicado" e reversível.`, { tamanho: 11 }); }

  // 6. Uma página por inventário
  for (const b of blocos) {
    const s = novoSlide(p); pag++; const r = b.resumo;
    cabecalho(s, `#${b.inv.numero} ${b.inv.almoxarifado}: acurácia ${fmtPct(r.acuracia)} · ${fmtMoeda(r.valorLiquido, 0)} líquido`, rotulo, pag, `${corta(b.inv.titulo, 70)} · contado em ${dataBR(b.inv.data_geracao)} · finalizado em ${dataBR(b.inv.finalizado_em)}${b.inv.fluxo_auditado === false ? " · histórico padronizado" : ""}`);
    linhaKpis(s, 1.65, [
      { valor: fmtNum(r.skus), rotulo: "SKUs" }, { valor: fmtNum(r.semDiferenca), rotulo: "Sem diferença", cor: COR.SUCESSO },
      { valor: fmtNum(r.confirmadas), rotulo: "1ª = 2ª", cor: COR.ERRO }, { valor: fmtNum(r.terceira), rotulo: "Resolvidos na 3ª", cor: COR.INFO },
      { valor: fmtNum(r.forcados + r.pendentes), rotulo: "Forçados / pendentes", cor: r.forcados + r.pendentes ? COR.ATENCAO : COR.SUCESSO },
      { valor: fmtNum(r.divAbertas), rotulo: "Diverg. Atlas abertas", cor: r.divAbertas ? COR.ATENCAO : COR.SUCESSO },
    ], 0.9, 0.52, 22);
    const top = b.linhas.filter((l) => l.diferenca != null && Math.abs(l.diferenca) >= 0.0001).slice(0, 10);
    const cel = (l: LinhaSku): Celula[] => [l.sku, corta(l.descricao, 28), fmtNum(l.c1, 2), l.c2 == null ? "—" : fmtNum(l.c2, 2), l.c3 == null ? "—" : fmtNum(l.c3, 2), fmtNum(l.final ?? 0, 2), { t: fmtMoeda(l.valor, 0), cor: (l.valor ?? 0) < 0 ? COR.ERRO : COR.CINZA_TEXTO }, corta(l.categoria, 34)];
    if (top.length) tabela(s, MARGEM, 2.8, LARGURA - 2 * MARGEM, 0.36 * (top.length + 1), ["SKU", "Produto", "1ª", "2ª", "3ª", "Final", "Valor", "Justificativa"], top.map(cel), { larguras: [1.1, 3.0, 0.8, 0.8, 0.8, 0.9, 1.0, 3.4], tamanho: 10 });
    else texto(s, MARGEM, 3, 10, 0.4, "Sem diferenças finais neste inventário.", { tamanho: 14, cor: COR.SUCESSO, negrito: true });
    if (b.inv.justificativa_finalizacao) texto(s, MARGEM, ALTURA - 0.6, LARGURA - 2 * MARGEM, 0.3, `Justificativa da finalização: “${corta(b.inv.justificativa_finalizacao, 160)}”`, { tamanho: 10, italico: true });
  }

  // 7. Pendências e próximos passos para a entrega
  { const s = novoSlide(p); pag++;
    cabecalho(s, "O que falta para o dossiê ficar 100% fechado", rotulo, pag, "Pendências objetivas, por ordem de impacto na entrega");
    listaMarcadores(s, MARGEM, 1.75, LARGURA - 2 * MARGEM, 5.2, [
      c.pendentes ? `${c.pendentes} SKU(s) sem resultado auditado: concluir recontagem/3ª ou finalizar com justificativa (Administrador).` : "Todos os SKUs têm resultado auditado.",
      c.divAbertas ? `${c.divAbertas} divergência(s) do fechamento seguem "Aberta" no Atlas: registrar causa e solução (ou validar lotes) antes de 26/01.` : "Nenhuma divergência aberta no Atlas para o recorte.",
      c.difFech ? `${c.difFech} SKU(s) com fechamento oficial ≠ inventário: confirmar que o ajuste posterior (faturamento, correção de lote ou edição do Administrador) está assinado.` : "Fechamento oficial idêntico ao inventário.",
      c.ajustes ? `${c.ajustes} SKU(s) com ajuste manual do Administrador no final: anexar a evidência (histórico de alterações no Excel).` : "Nenhum ajuste manual no final.",
      c.c2Rep || c.c3Rep ? `Histórico padronizado (${c.c2Rep} 2ª e ${c.c3Rep} 3ª replicadas): comunicar à contabilidade que são registros completados, não contagens novas.` : "Sem replicação histórica no recorte.",
      "Assinaturas do fechamento no Atlas (Controle e Controladoria) para cada inventário.",
    ], COR.VERDE_AMAZONIA, 13); }
  return p;
}
