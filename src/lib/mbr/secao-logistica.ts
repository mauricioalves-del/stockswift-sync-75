// MBR — Seção 4: Controle Logístico (pilar implantado, fechamento de fretes do mês, onde está o custo, mapa de entregas e oportunidades).
import { ALTURA, COR, LARGURA, MARGEM, fmtMoeda, fmtNum, fmtPct, nomeMes, rotuloMes } from "./formato";
import { badge, cabecalho, caixaLeitura, graficoBarrasH, graficoEmpilhado, linhaKpis, listaMarcadores, novoSlide, retangulo, slideAberturaSecao, tabela, texto, type Celula, type Kpi, type Pptx, type Slide } from "./kit";
import { MODULOS_LOGISTICA, type DadosLogistica } from "./logistica";

const LC = LARGURA - 2 * MARGEM;
export const ITENS_LOGISTICA = ["Pilar Controle Logístico implantado", "Resultados do mês — fechamento de fretes", "Onde está o custo", "Mapa de entregas — visão executiva", "Oportunidades de redução e próximos passos"];
export const DESCRICAO_LOGISTICA = "Pilar implantado em novembro: custo de transporte, cotação e follow-up das entregas — com o fechamento de fretes do mês e o mapa de entregas.";
const NAT: Record<string, string> = { venda: "Venda (last mile)", compra: "Compra (suprimentos)", interno: "Interno (remessas)" };
const COR_NAT = { venda: "34436C", compra: "D98E04", interno: "2E7D6B", pj: "9B5DE5" };
const mesCurto = (mes: string) => nomeMes(mes).split(" ")[0].toLowerCase();
const soma = (o: Record<string, number>) => Object.values(o).reduce((a, b) => a + b, 0);

function indisponivel(s: Slide, titulo: string, mesLabel: string, pag: number) {
  cabecalho(s, titulo, mesLabel, pag);
  caixaLeitura(s, MARGEM, 1.7, LC, 1.3, "Controle Logístico indisponível", "Não foi possível ler o pilar Controle Logístico (o acesso é restrito a administradores). Gere o MBR com um usuário administrador para preencher esta seção.", { corRotulo: COR.ATENCAO });
}
/** Variação contra o mês anterior em texto curto ("+12% vs. out"), com cor pelo sentido (menor custo é melhor). */
function vsAnterior(atual: number | null | undefined, anterior: number | null | undefined, mesAnt: string, menorMelhor = true): Pick<Kpi, "contexto" | "corContexto"> {
  if (atual == null || anterior == null || !anterior) return { contexto: anterior === 0 ? `${mesAnt}: sem custo` : "sem mês anterior", corContexto: COR.SEM_DADO };
  const v = ((atual - anterior) / Math.abs(anterior)) * 100, bom = menorMelhor ? v <= 0 : v >= 0;
  return { contexto: `${v > 0 ? "+" : ""}${fmtNum(v, 0)}% vs. ${mesAnt}`, corContexto: Math.abs(v) < 1 ? COR.CINZA_TEXTO : bom ? COR.SUCESSO : COR.ERRO };
}

export function slideAberturaLogistica(p: Pptx, mesLabel: string, pag: number, total: number) {
  slideAberturaSecao(p, mesLabel, pag, 4, total, "Controle Logístico", DESCRICAO_LOGISTICA, ITENS_LOGISTICA);
}

// ---------- 1 · Pilar implantado ----------
export function statusModulos(d: DadosLogistica) {
  const u = d.uso, ord = soma(u.ordens), ordAtivas = ord - (u.ordens.cancelada ?? 0), an = soma(u.analises);
  const st = (ok: boolean, adocao = false) => (ok ? { t: "Em operação", cor: COR.SUCESSO } : adocao ? { t: "Em adoção", cor: COR.ATENCAO } : { t: "Implantado", cor: COR.INFO });
  const uso: Record<string, { uso: string; st: { t: string; cor: string } }> = {
    painel: { uso: `${fmtNum(d.k.qtdEnvios)} envios e ${fmtNum(d.k.pj.km)} km do PJ no fechamento do mês`, st: st(d.k.qtdEnvios > 0) },
    cotacao: { uso: `${fmtNum(u.solicitacoesMes)} solicitação(ões) no mês · ${fmtNum(u.cotacoes)} cotações · ${fmtNum(u.estimativasIa)} estimativas da IA`, st: st(u.solicitacoesMes >= Math.max(1, d.k.qtdEnvios * 0.5), u.solicitacoes > 0) },
    executivo: { uso: an ? `${fmtNum(an)} análise(s) de custo — ${fmtNum(u.analises.aprovada ?? 0)} aprovada(s) pela diretoria` : "Sem análise enviada no mês", st: st((u.analises.aprovada ?? 0) > 0, an > 0) },
    followup: { uso: `${fmtNum(ord)} ordem(ns) de serviço${u.ordens.cancelada ? ` (${fmtNum(u.ordens.cancelada)} cancelada)` : ""} · ${fmtNum(u.itinerarios)} itinerário(s) no portal`, st: st(ordAtivas > 0, ord > 0 || u.itinerarios > 0) },
    cadastros: { uso: `${fmtNum(u.prestadores)} prestadores ativos · ${fmtNum(u.tabelas)} tabelas de frete · ${fmtNum(u.clientes)} cliente(s)`, st: st(u.prestadores > 0 && u.tabelas > 0) },
    mapa: { uso: `${fmtNum(d.mapa.geo)} de ${fmtNum(d.mapa.total)} entregas do mês no mapa`, st: st(d.mapa.geo > 0) },
  };
  return MODULOS_LOGISTICA.map((m) => ({ ...m, ...uso[m.id] }));
}
export function slideLogPilar(p: Pptx, mesLabel: string, pag: number, d: DadosLogistica | null) {
  const s = novoSlide(p);
  if (!d) return indisponivel(s, "Pilar Controle Logístico", mesLabel, pag);
  const M = statusModulos(d), op = M.filter((m) => m.st.t === "Em operação").length;
  cabecalho(s, `Pilar Controle Logístico implantado: ${M.length} frentes no ar, ${op} já em operação no mês`, mesLabel, pag, "O que entrou em produção no Stock Savvy para custo, cotação e acompanhamento das entregas — e o uso de cada frente no mês.");
  linhaKpis(s, 1.62, [
    { valor: fmtNum(d.historicoEnvios), rotulo: "Envios no histórico", contexto: d.primeiroMes ? `importados desde ${rotuloMes(d.primeiroMes).toLowerCase()}` : null, corContexto: COR.CINZA_TEXTO },
    { valor: fmtNum(d.uso.prestadores), rotulo: "Prestadores ativos" },
    { valor: fmtNum(d.uso.tabelas), rotulo: "Tabelas de frete" },
    { valor: `${fmtNum(d.mapa.geo)}/${fmtNum(d.mapa.total)}`, rotulo: "Entregas do mês no mapa", cor: d.mapa.total && d.mapa.geo / d.mapa.total >= 0.9 ? COR.SUCESSO : COR.ATENCAO },
    { valor: fmtNum(d.uso.cotacoes), rotulo: "Cotações registradas", cor: d.uso.cotacoes ? COR.AZUL_INSTITUCIONAL : COR.SEM_DADO },
  ], 0.7);
  const linhas: Celula[][] = M.map((m) => [{ t: m.frente, negrito: true, cor: COR.AZUL_INSTITUCIONAL }, m.entrega, m.desde, m.uso, { t: m.st.t, negrito: true, cor: m.st.cor }]);
  tabela(s, MARGEM, 2.5, LC, 3.2, ["Frente", "O que entrega", "No ar desde", `Uso em ${mesCurto(d.mes)}`, "Status"], linhas, { larguras: [2.5, 4.4, 1.15, 3.2, 1.08], tamanho: 10 });
  const sol = d.uso.solicitacoesMes, env = d.k.qtdEnvios;
  caixaLeitura(s, MARGEM, 5.85, LC, 1.05, "Leitura", sol >= env * 0.5
    ? `O fechamento de fretes e o fluxo de cotação já rodam pelo Stock Savvy: ${fmtNum(sol)} solicitações para ${fmtNum(env)} envios no mês.`
    : `O fechamento de fretes já roda inteiro pelo Stock Savvy (envios, PJ e transferências). O fluxo solicitação → 3 cotações → ordem de serviço está em adoção: ${fmtNum(sol)} solicitação(ões) para ${fmtNum(env)} envios no mês.`, { tamanho: 11.5 });
}

// ---------- 2 · Resultados do mês (fechamento de fretes) ----------
export function slideLogResultados(p: Pptx, mesLabel: string, pag: number, d: DadosLogistica | null) {
  const s = novoSlide(p);
  if (!d) return indisponivel(s, "Resultados do mês — fechamento de fretes", mesLabel, pag);
  const k = d.k, a = d.kAnt, ant = d.serie.at(-2)?.mes, ma = ant ? rotuloMes(ant).split("/")[0].toLowerCase() : "mês ant.";
  const dTot = a?.total ? ((k.total - a.total) / a.total) * 100 : null;
  cabecalho(s, `Fechamento de fretes de ${mesCurto(d.mes)}: ${fmtMoeda(k.total)} de custo logístico${dTot != null ? ` (${dTot > 0 ? "+" : ""}${fmtNum(dTot, 0)}% vs. ${ma})` : ""} em ${fmtNum(k.qtdEnvios)} envios`, mesLabel, pag, "Envios por natureza, PJ (km + fixo) e transferências Pará ↔ SP — mesmas regras do Painel Logístico.");
  const custoPJ = k.kmPJ + k.fixoPJ, custoPJAnt = a ? a.kmPJ + a.fixoPJ : null;
  linhaKpis(s, 1.62, [
    { valor: fmtMoeda(k.total), rotulo: "Custo logístico total", ...vsAnterior(k.total, a?.total, ma) },
    { valor: fmtNum(k.qtdEnvios), rotulo: `Envios · ${fmtNum(k.cortesias)} cortesia(s)`, ...vsAnterior(k.qtdEnvios, a?.qtdEnvios, ma, false), corContexto: COR.CINZA_TEXTO },
    { valor: fmtMoeda(k.custoMedioEntrega, 2), rotulo: "Custo médio por entrega (venda)", ...vsAnterior(k.custoMedioEntrega, a?.custoMedioEntrega, ma) },
    { valor: fmtMoeda(k.prejuizo), rotulo: "Resultado do frete de venda", cor: k.prejuizo < 0 ? COR.ERRO : COR.SUCESSO, contexto: `cobrado do cliente ${fmtMoeda(k.freteCobrado)}`, corContexto: COR.CINZA_TEXTO },
  ], 0.75);
  linhaKpis(s, 2.5, [
    { valor: fmtMoeda(custoPJ), rotulo: `PJ · ${fmtNum(k.pj.km)} km + fixo`, ...vsAnterior(custoPJ, custoPJAnt, ma) },
    { valor: fmtMoeda(k.pj.residencia), rotulo: `PJ · km saindo da residência (${fmtNum(k.pj.trechosResidencia)})`, cor: k.pj.residencia ? COR.ATENCAO : COR.SUCESSO, contexto: k.pj.residencia ? "ponto a renegociar" : "sem trechos", corContexto: COR.CINZA_TEXTO },
    { valor: fmtMoeda(k.transf.valor), rotulo: `Transferências Pará ↔ SP (${fmtNum(k.transf.qtd)})`, contexto: `${fmtNum(k.transf.kg)} kg transferidos`, corContexto: COR.CINZA_TEXTO },
    k.transf.qtd ? { valor: fmtMoeda(k.transf.porKg, 2), rotulo: "Custo por kg transferido", ...vsAnterior(k.transf.porKg, a?.transf.porKg, ma) } : { valor: "—", rotulo: "Custo por kg transferido", contexto: "sem transferência no mês", corContexto: COR.SEM_DADO },
  ], 0.75);
  const S = d.serie.slice(-9), cats = S.map((x) => rotuloMes(x.mes));
  texto(s, MARGEM, 3.42, 8.2, 0.26, "EVOLUÇÃO MENSAL DO CUSTO LOGÍSTICO POR NATUREZA (R$)", { tamanho: 10.5, negrito: true, cor: COR.VERDE_AMAZONIA });
  graficoEmpilhado(p, s, MARGEM, 3.7, 8.2, 3.3, cats, [
    { nome: NAT.venda, valores: S.map((x) => x.venda), cor: COR_NAT.venda }, { nome: NAT.compra, valores: S.map((x) => x.compra), cor: COR_NAT.compra },
    { nome: NAT.interno, valores: S.map((x) => x.interno), cor: COR_NAT.interno }, { nome: "PJ (km + fixo)", valores: S.map((x) => x.pj), cor: COR_NAT.pj },
  ], { totais: S.map((x) => x.total), formato: "#,##0", formatoTotais: '"R$ "#,##0' });
  const nat = k.porNatureza.map((x) => `${NAT[x.k] ?? x.k}: ${fmtMoeda(x.valor)} (${fmtPct(k.envios ? (100 * x.valor) / k.envios : null, 0)})`);
  const pjPct = k.total ? (100 * custoPJ) / k.total : 0, al = d.alertaPJ;
  caixaLeitura(s, 8.95, 3.42, LARGURA - MARGEM - 8.95, 3.58, al ? "Leitura do mês · conferir o PJ" : "Leitura do mês", [
    al ? `Atenção: ${fmtNum(al.trechos)} de ${fmtNum(al.total)} trechos do PJ vieram com valor igual ao km (${fmtMoeda(al.valor)} para ${fmtNum(al.km)} km). Pelo contrato (R$ 4/km em ativação, R$ 2/km nas demais) seriam ~${fmtMoeda(al.contrato)}; confirmar antes de apresentar.` : "",
    `O PJ (km + fixo) é ${fmtPct(pjPct, 0)} do custo logístico; os envios somam ${fmtMoeda(k.envios)}.`,
    nat.length ? `Envios por natureza — ${nat.join("; ")}.` : "",
    k.prejuizo < 0 ? `O frete de venda fechou em ${fmtMoeda(k.prejuizo)}: o cliente pagou ${fmtMoeda(k.freteCobrado)} de um custo maior — rever a política de cobrança do frete.` : `O frete de venda se pagou (resultado ${fmtMoeda(k.prejuizo)}).`,
  ].filter(Boolean).join(" "), { tamanho: al ? 10 : 10.5, corRotulo: al ? COR.ERRO : COR.VERDE_AMAZONIA });
}

// ---------- 3 · Onde está o custo ----------
export function slideLogCusto(p: Pptx, mesLabel: string, pag: number, d: DadosLogistica | null) {
  const s = novoSlide(p);
  if (!d) return indisponivel(s, "Onde está o custo logístico", mesLabel, pag);
  const k = d.k, topN = k.porNatureza[0], topM = k.porModal[0];
  cabecalho(s, topN && topM ? `${NAT[topN.k] ?? topN.k} concentra ${fmtPct(k.envios ? (100 * topN.valor) / k.envios : null, 0)} do custo dos envios; ${topM.k} é o principal modal` : "Onde está o custo logístico", mesLabel, pag, "Custo dos envios do mês por natureza, modal e centro de custo — e o PJ por área.");
  const w = (LC - 0.5) / 3;
  const bloco = (i: number, titulo: string, L: { k: string; valor: number }[], cor: string) => {
    const x = MARGEM + i * (w + 0.25), top = L.slice(0, 6);
    texto(s, x, 1.62, w, 0.26, titulo.toUpperCase(), { tamanho: 10.5, negrito: true, cor: COR.VERDE_AMAZONIA });
    if (!top.length) { texto(s, x, 2.0, w, 0.3, "Sem envios no mês.", { tamanho: 10, cor: COR.SEM_DADO }); return; }
    graficoBarrasH(p, s, x, 1.9, w, 3.0, top.map((l) => (l.k.length > 22 ? l.k.slice(0, 21) + "…" : l.k)), titulo, top.map((l) => Math.round(l.valor)), { cor, formato: '"R$ "#,##0', tamEixo: 9 });
  };
  bloco(0, "Por natureza", k.porNatureza.map((x) => ({ ...x, k: NAT[x.k] ?? x.k })), COR_NAT.venda);
  bloco(1, "Por modal", k.porModal, "0369A1");
  bloco(2, "Por centro de custo", k.porCC, "B45309");
  const area = k.pj.porArea.slice(0, 5);
  texto(s, MARGEM, 5.08, 6, 0.26, `PJ — VALOR EM KM POR ÁREA (${fmtNum(k.pj.km)} KM NO MÊS)`, { tamanho: 10.5, negrito: true, cor: COR.VERDE_AMAZONIA });
  if (area.length) tabela(s, MARGEM, 5.38, 6.2, Math.min(1.6, 0.27 * (area.length + 1)), ["Área", "Valor em km", "% do km"], area.map((a) => [a.k, fmtMoeda(a.valor), fmtPct(k.pj.valorKm ? (100 * a.valor) / k.pj.valorKm : null, 0)]), { larguras: [3, 1.6, 1.6], tamanho: 10 });
  else texto(s, MARGEM, 5.4, 6.2, 0.3, "Sem trechos do PJ no mês.", { tamanho: 10, cor: COR.SEM_DADO });
  const al = d.alertaPJ;
  caixaLeitura(s, 7.0, 5.08, LARGURA - MARGEM - 7.0, 1.85, al ? "Contrato do PJ · valor do km a conferir" : "Contrato do PJ", `Fixo de ${fmtMoeda(k.pj.fixo)} no mês + ${fmtMoeda(k.pj.valorKm)} em km${al ? ` (valor igual ao km em ${fmtNum(al.trechos)} trechos; pelo contrato ~${fmtMoeda(al.contrato)})` : ""}. ${k.pj.residencia ? `${fmtMoeda(k.pj.residencia)} vieram de ${fmtNum(k.pj.trechosResidencia)} trecho(s) saindo ou chegando na residência do prestador — contar o km a partir da fábrica ou fixar teto por trajeto.` : "Nenhum trecho saindo da residência do prestador no mês."}`, { tamanho: al ? 10 : 10.5, corRotulo: al ? COR.ERRO : COR.VERDE_AMAZONIA });
}

// ---------- 4 · Mapa de entregas ----------
export function slideLogMapa(p: Pptx, mesLabel: string, pag: number, d: DadosLogistica | null) {
  const s = novoSlide(p);
  if (!d) return indisponivel(s, "Mapa de entregas", mesLabel, pag);
  const M = d.mapa, tot = M.total || 1, reg = new Map(M.porRegiao.map((r) => [r.zona, r]));
  const gsp = reg.get("grande_sp")?.n ?? 0, fora = (reg.get("interior_sp")?.n ?? 0) + (reg.get("fora_estado")?.n ?? 0);
  const capital = M.zonasSp.filter((z) => !["metropolitana", "interior", "sem_endereco"].includes(z.id)).sort((a, b) => b.n - a.n);
  const ufsFora = M.porUf.filter((u) => u.uf !== "SP");
  cabecalho(s, `Mapa de entregas: ${fmtPct((100 * gsp) / tot, 0)} na Grande SP${capital[0] ? `; ${capital[0].nome} lidera na capital` : ""}${ufsFora.length ? ` e ${ufsFora.length} outro(s) estado(s) atendido(s)` : ""}`, mesLabel, pag, `Cada entrega de ${mesCurto(d.mes)} no mapa: Brasil por estado e as zonas da capital com uma bolha por endereço.`);
  linhaKpis(s, 1.62, [
    { valor: fmtNum(M.total), rotulo: `Envios · ${fmtMoeda(M.custo)}`, contexto: `médio ${fmtMoeda(M.total ? M.custo / M.total : null, 2)}`, corContexto: COR.CINZA_TEXTO },
    { valor: fmtNum(gsp), rotulo: "Grande São Paulo", contexto: `${fmtPct((100 * gsp) / tot, 0)} dos envios`, corContexto: COR.CINZA_TEXTO },
    { valor: fmtNum(fora), rotulo: "Interior, litoral e outros estados", contexto: `${fmtPct((100 * fora) / tot, 0)} · capacidade de distribuição`, corContexto: COR.CINZA_TEXTO },
    { valor: fmtNum(d.k.transf.qtd), rotulo: "Transferências Pará ↔ SP", contexto: d.k.transf.qtd ? `${fmtNum(d.k.transf.kg)} kg` : "sem transferência no mês", corContexto: COR.CINZA_TEXTO },
  ], 0.72);
  const wMapa = 4.15, hMapa = wMapa * (880 / 900), yM = 2.5;
  const imagem = (x: number, dado: string | null, titulo: string) => {
    texto(s, x, yM - 0.02, wMapa, 0.24, titulo.toUpperCase(), { tamanho: 10, negrito: true, cor: COR.VERDE_AMAZONIA });
    if (dado) s.addImage({ data: dado, x, y: yM + 0.24, w: wMapa, h: hMapa - 0.24 });
    else { retangulo(s, x, yM + 0.24, wMapa, hMapa - 0.24, { fill: COR.CINZA_LINHA_PAR }); texto(s, x, yM + 1.8, wMapa, 0.3, "Mapa indisponível", { tamanho: 11, cor: COR.SEM_DADO, alinhamento: "center" }); }
  };
  imagem(MARGEM, M.imgBrasil, "Brasil · envios por estado");
  imagem(MARGEM + wMapa + 0.2, M.imgSp, "São Paulo · zonas da capital");
  const xP = MARGEM + 2 * (wMapa + 0.2), wP = LARGURA - MARGEM - xP;
  texto(s, xP, yM - 0.02, wP, 0.24, "ENVIOS POR ZONA (ESTADO DE SP)", { tamanho: 10, negrito: true, cor: COR.VERDE_AMAZONIA });
  const Z = M.zonasSp.slice(0, 8);
  const spTot = Z.reduce((a, z) => a + z.n, 0) || 1;
  tabela(s, xP, yM + 0.26, wP, Math.min(2.7, 0.3 * (Z.length + 1)), ["Zona", "Envios", "%", "Médio"], Z.map((z) => [{ t: `■ ${z.id === "sem_endereco" ? "Sem endereço (Grande SP)" : z.nome}`, cor: z.id === "sem_endereco" ? "64748B" : z.cor.replace("#", ""), negrito: true }, fmtNum(z.n), fmtPct((100 * z.n) / spTot, 0), fmtMoeda(z.n ? z.custo / z.n : null, 0)]), { larguras: [1.95, 0.85, 0.6, 0.85], tamanho: 9.5, margemV: 0.02 });
  const yU = yM + 0.4 + Math.min(2.7, 0.3 * (Z.length + 1));
  if (ufsFora.length) {
    texto(s, xP, yU, wP, 0.24, "FORA DE SÃO PAULO", { tamanho: 10, negrito: true, cor: COR.VERDE_AMAZONIA });
    texto(s, xP, yU + 0.26, wP, 0.6, ufsFora.slice(0, 8).map((u) => `${u.uf} ${fmtNum(u.n)} (${fmtMoeda(u.custo)})`).join(" · "), { tamanho: 10 });
  }
  const semEnd = M.zonasSp.find((z) => z.id === "sem_endereco")?.n ?? 0, semPonto = M.total - M.geo;
  if (semPonto) texto(s, MARGEM, ALTURA - 0.5, LC, 0.3, `Qualidade do endereço: ${fmtNum(semPonto)} entrega(s) sem coordenada confiável${M.corrigir ? ` (${fmtNum(M.corrigir)} com o ponto no centro genérico da cidade ou longe do CEP)` : ""} ficaram fora do mapa e foram classificadas pelo CEP${semEnd ? `; ${fmtNum(semEnd)} sem CEP aparecem como "Grande SP sem endereço"` : ""} — completar CEP e número no cadastro do cliente.`, { tamanho: 9, cor: COR.SEM_DADO });
}

// ---------- 5 · Oportunidades e próximos passos ----------
export function proximosPassosLogistica(d: DadosLogistica): string[] {
  const k = d.k, out: string[] = [];
  if (d.alertaPJ) out.push(`Conferir o km do PJ de ${mesCurto(d.mes)}: ${fmtNum(d.alertaPJ.trechos)} trechos com valor igual ao km — corrigir o valor (contrato ~${fmtMoeda(d.alertaPJ.contrato)}) ou zerar se o km já está pago na NF de ajuda de custo/reembolso.`);
  if (d.uso.solicitacoesMes < k.qtdEnvios * 0.5) out.push(`Fazer toda entrega nova passar por solicitação → 3 cotações → ordem de serviço (no mês: ${fmtNum(d.uso.solicitacoesMes)} solicitação(ões) para ${fmtNum(k.qtdEnvios)} envios).`);
  if ((d.uso.analises.aprovada ?? 0) === 0) out.push("Usar a visão executiva (calculadora de custo real) para a diretoria aprovar fretes acima da tabela antes da contratação.");
  if (k.prejuizo < 0) out.push(`Rever a cobrança do frete de venda: resultado de ${fmtMoeda(k.prejuizo)} no mês (cobrado ${fmtMoeda(k.freteCobrado)}).`);
  if (k.pj.residencia > 0) out.push(`Renegociar o km do PJ que sai da residência (${fmtMoeda(k.pj.residencia)} no mês): contar a partir da fábrica ou teto por trajeto.`);
  const semPonto = d.mapa.total - d.mapa.geo;
  if (semPonto) out.push(`Completar CEP e número dos clientes: ${fmtNum(semPonto)} entrega(s) do mês sem endereço preciso no mapa.`);
  out.push("Concluir o fechamento de fretes até o 5º dia útil para o MBR sair com o mês completo.");
  return out;
}
export function slideLogOportunidades(p: Pptx, mesLabel: string, pag: number, d: DadosLogistica | null) {
  const s = novoSlide(p);
  if (!d) return indisponivel(s, "Oportunidades de redução de custo logístico", mesLabel, pag);
  const O = d.oportunidades, pot = O.reduce((a, o) => a + o.valor, 0);
  cabecalho(s, O.length ? `Oportunidades de redução: potencial de ~${fmtMoeda(pot)} sobre o custo de ${mesCurto(d.mes)} em ${O.length} frentes` : "Oportunidades de redução de custo logístico", mesLabel, pag, "Frentes calculadas pelo Painel Logístico a partir dos envios do mês; potenciais são metas iniciais, recalculadas com as cotações reais.");
  const hT = O.length ? Math.min(2.6, 0.38 * (O.length + 1)) : 0.9;
  if (O.length) tabela(s, MARGEM, 1.62, LC, hT, ["Frente", "Potencial", "Ação"], O.map((o) => [{ t: o.titulo, negrito: true }, { t: `~${fmtMoeda(o.valor)}`, negrito: true, cor: COR.SUCESSO }, o.acao]), { larguras: [4.0, 1.2, 7.13], tamanho: 10 });
  else caixaLeitura(s, MARGEM, 1.62, LC, 0.9, "Sem oportunidades no mês", "Os envios do mês não acionaram nenhuma frente de redução.", { corRotulo: COR.SUCESSO });
  const y = 1.62 + hT + 0.25, h = ALTURA - 0.45 - y;
  retangulo(s, MARGEM, y, LC, h, { fill: COR.OFF_WHITE, raio: 0.06 });
  texto(s, MARGEM + 0.2, y + 0.12, LC - 0.4, 0.26, "PRÓXIMOS PASSOS DO PILAR", { tamanho: 11, negrito: true, cor: COR.VERDE_AMAZONIA });
  badge(s, LARGURA - MARGEM - 2.3, y + 0.1, 2.1, 0.28, "Decisão final: gestor", COR.AZUL_INSTITUCIONAL);
  listaMarcadores(s, MARGEM + 0.2, y + 0.48, LC - 0.4, h - 0.55, proximosPassosLogistica(d), COR.VERDE_AMAZONIA, 11, 0.2);
}
